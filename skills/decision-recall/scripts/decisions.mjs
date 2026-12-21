#!/usr/bin/env node
// Validate and recall reusable human decisions from an append-only JSONL ledger. Node builtins only.
// Recall output is advisory: it never authorizes anything and always requires explicit confirmation.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const STATUSES = new Set(['confirmed', 'candidate']);
const OPS = ['supersedes', 'revokes', 'demotes'];
const DAY = 86400000;
const isDecision = (e) => e.revokes === undefined && e.demotes === undefined;
const time = (v) => Date.parse(v ?? '');
const scopeKey = (s) => JSON.stringify([s?.topic ?? null, s?.area ?? null]);
const sourceKey = (channel, ref) => JSON.stringify([channel ?? null, ref]);

export function parseLedger(text) {
  const entries = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return;
    try { entries.push(JSON.parse(trimmed)); } catch (error) { throw new Error(`line ${i + 1}: ${error.message}`); }
  });
  return entries;
}

function checkOperations(e, id, index, firstIndex, entries, errors) {
  const ops = OPS.filter((f) => e[f] !== undefined);
  if (ops.length > 1) errors.push(`'${id}': only one of ${OPS.join(', ')} per entry (found ${ops.join(', ')})`);
  for (const f of ops) {
    const ref = e[f];
    const at = firstIndex.get(ref);
    const target = entries[at];
    if (ref === id) { errors.push(`'${id}': ${f} refers to itself`); continue; }
    if (target === undefined) { errors.push(`'${id}': ${f} refers to unknown id '${ref}'`); continue; }
    // Append-only: a reference must point to an earlier line that is not newer in time. This also rules out cycles.
    if (at > index || time(target.decidedAt) > time(e.decidedAt)) { errors.push(`'${id}': ${f} must reference an earlier entry, '${ref}' is later`); continue; }
    if (!isDecision(target)) errors.push(`'${id}': ${f} must reference a decision, '${ref}' is an operation entry`);
    else if (f === 'supersedes' && scopeKey(target.scope) !== scopeKey(e.scope)) errors.push(`'${id}': supersedes '${ref}' across topic or area; record a new decision instead`);
  }
}

export function validateLedger(entries) {
  const errors = [];
  const warnings = [];
  const firstIndex = new Map();
  entries.forEach((e, i) => { if (typeof e?.id === 'string' && !firstIndex.has(e.id)) firstIndex.set(e.id, i); });
  const seen = new Set();
  const sources = new Map();
  entries.forEach((e, i) => {
    const id = typeof e?.id === 'string' && e.id ? e.id : null;
    if (!id) { errors.push(`entry ${i + 1}: missing string id`); return; }
    if (seen.has(id)) errors.push(`duplicate id '${id}'`);
    seen.add(id);
    if (!STATUSES.has(e.status)) errors.push(`'${id}': status must be confirmed or candidate, got '${e.status}'`);
    if (Number.isNaN(time(e.decidedAt))) errors.push(`'${id}': decidedAt must be an ISO timestamp`);
    checkOperations(e, id, i, firstIndex, entries, errors);
    if (!isDecision(e)) {
      if (e.choice !== undefined || e.scope !== undefined) errors.push(`'${id}': revoke or demote entries must not carry a scope or choice`);
      return;
    }
    if (typeof e.scope?.topic !== 'string' || !e.scope.topic) errors.push(`'${id}': scope.topic is required`);
    if (e.scope?.area !== undefined && (typeof e.scope.area !== 'string' || !e.scope.area)) errors.push(`'${id}': scope.area must be a non-empty string when present`);
    if (e.choice === undefined) errors.push(`'${id}': choice is required`);
    if (e.validUntil !== undefined && Number.isNaN(time(e.validUntil))) errors.push(`'${id}': validUntil must be an ISO timestamp`);
    else if (e.validUntil !== undefined && time(e.validUntil) <= time(e.decidedAt)) errors.push(`'${id}': validUntil must be after decidedAt`);
    if (e.scope?.class === 'policy' && e.validUntil === undefined) errors.push(`'${id}': policy-class decisions need validUntil`);
    if (e.trust === undefined) warnings.push(`'${id}': no trust level; treated as L0 (manual only)`);
    else if (/^L[2-9]$/.test(e.trust)) errors.push(`'${id}': trust ${e.trust} (silence as approval) is not supported`);
    else if (e.trust !== 'L0' && e.trust !== 'L1') errors.push(`'${id}': trust must be L0 or L1`);
    if (e.sourceRef !== undefined && e.status === 'confirmed') {
      if (e.channel === undefined) warnings.push(`'${id}': sourceRef without channel; coverage matches it only against answers without a channel`);
      const key = sourceKey(e.channel, e.sourceRef);
      if (sources.has(key)) warnings.push(`'${id}': source '${e.sourceRef}' on channel '${e.channel ?? ''}' already recorded by '${sources.get(key)}'`);
      else sources.set(key, id);
    }
  });
  return { errors, warnings };
}

export function recall(entries, { topic, area = null, at, reconfirmWithinDays = 14 } = {}) {
  const atMs = time(at);
  if (!topic) throw new Error('recall needs a topic');
  if (Number.isNaN(atMs)) throw new Error('recall needs --at as an ISO timestamp');
  const { errors } = validateLedger(entries);
  if (errors.length) throw new Error(`ledger has ${errors.length} validation error(s); run validate first`);
  const visible = entries.filter((e) => time(e.decidedAt) <= atMs);
  const byId = new Map(visible.map((e) => [e.id, e]));
  const supersededBy = new Map();
  const revoked = new Set();
  const demotedBy = new Map();
  for (const e of visible) {
    const confirmed = e.status === 'confirmed';
    if (confirmed && e.supersedes) supersededBy.set(e.supersedes, e.id);
    if (confirmed && e.revokes) revoked.add(e.revokes);
    // Unconfirmed revocations and any demotion only remove the prefill (safe side).
    const demoteTarget = e.demotes ?? (!confirmed ? e.revokes : undefined);
    if (demoteTarget) demotedBy.set(demoteTarget, [...(demotedBy.get(demoteTarget) ?? []), e.id]);
  }
  const matching = visible.filter((e) => isDecision(e) && e.scope.topic === topic && (e.scope.area === undefined || e.scope.area === area));
  const candidates = matching.filter((e) => e.status === 'candidate').map((e) => ({ id: e.id, choice: e.choice, decidedAt: e.decidedAt, supersedes: e.supersedes ?? null }));
  const live = matching.filter((e) => e.status === 'confirmed' && !supersededBy.has(e.id) && !revoked.has(e.id));
  const expired = live.filter((e) => e.validUntil !== undefined && time(e.validUntil) <= atMs).map((e) => e.id);
  const active = live.filter((e) => !expired.includes(e.id));
  const reconfirm = active.filter((e) => e.validUntil !== undefined && time(e.validUntil) - atMs <= reconfirmWithinDays * DAY).map((e) => e.id);

  const conflicts = [];
  const inConflict = new Map();
  const byScope = new Map();
  for (const e of active) byScope.set(scopeKey(e.scope), [...(byScope.get(scopeKey(e.scope)) ?? []), e]);
  for (const list of byScope.values()) {
    if (new Set(list.map((e) => JSON.stringify(e.choice))).size < 2) continue;
    const [first, ...rest] = [...list].sort((a, b) => time(a.decidedAt) - time(b.decidedAt));
    conflicts.push({ topic, area: first.scope.area ?? null, effective: first.id, others: rest.map((e) => e.id), resolved: false });
    for (const e of list) inConflict.set(e.id, list.filter((x) => x !== e).map((x) => x.id));
  }

  const history = (e) => {
    const out = [];
    for (let cur = e.supersedes; cur && byId.has(cur) && !out.includes(cur); cur = byId.get(cur).supersedes) out.push(cur);
    return out;
  };
  // Prefill at most one suggestion: the most specific, and only when no conflict is open anywhere in the result.
  const suggestions = [...active]
    .sort((a, b) => (b.scope.area !== undefined) - (a.scope.area !== undefined) || time(a.decidedAt) - time(b.decidedAt))
    .map((e, rank) => {
      const manualOnly = e.trust !== 'L1';
      const demoted = demotedBy.get(e.id) ?? [];
      const conflictsWith = inConflict.get(e.id) ?? [];
      return {
        id: e.id, choice: e.choice, scope: e.scope, decidedAt: e.decidedAt, validUntil: e.validUntil ?? null,
        rationale: e.rationale ?? null, counterConditions: e.counterConditions ?? [], history: history(e),
        trust: e.trust ?? null, manualOnly, prefill: rank === 0 && !conflicts.length && !manualOnly && !demoted.length,
        demotedBy: demoted, conflictsWith,
      };
    });
  return { authorizes: false, requiresExplicitConfirmation: true, query: { topic, area, at }, suggestions, conflicts, candidates, expired, reconfirm };
}

export function coverage(entries, answers) {
  const keys = [...new Map(answers.filter((a) => a?.ref).map((a) => [sourceKey(a.channel, a.ref), a])).values()];
  const recordedKeys = new Set(entries.filter((e) => e.status === 'confirmed' && e.sourceRef !== undefined).map((e) => sourceKey(e.channel, e.sourceRef)));
  const missing = keys.filter((a) => !recordedKeys.has(sourceKey(a.channel, a.ref))).map((a) => ({ channel: a.channel ?? null, ref: a.ref }));
  const recorded = keys.length - missing.length;
  return { answered: keys.length, recorded, ratio: keys.length ? Math.round((recorded / keys.length) * 1000) / 1000 : null, missing };
}

const USAGE = `usage:
  decisions.mjs validate <ledger.jsonl>
  decisions.mjs recall <ledger.jsonl> --topic <topic> --at <ISO time> [--area <area>] [--reconfirm-days N]
  decisions.mjs coverage <ledger.jsonl> --answers <answers.json>`;

export function main(argv, io = { out: (s) => process.stdout.write(s), err: (s) => process.stderr.write(s) }) {
  const [cmd, file, ...rest] = argv;
  const opt = (name) => { const i = rest.indexOf(name); return i >= 0 ? rest[i + 1] : undefined; };
  const fail = (msg) => { io.err(`decisions: ${msg}\n${USAGE}\n`); return 2; };
  if (!['validate', 'recall', 'coverage'].includes(cmd) || !file) return fail('missing command or ledger path');
  let entries;
  try { entries = parseLedger(readFileSync(file, 'utf8')); } catch (error) { return fail(`${file}: ${error.message}`); }
  const { errors, warnings } = validateLedger(entries);
  if (cmd === 'validate') {
    for (const w of warnings) io.err(`WARN ${w}\n`);
    for (const e of errors) io.err(`ERROR ${e}\n`);
    if (!errors.length) io.out(`OK ${entries.length} entries\n`);
    return errors.length ? 1 : 0;
  }
  if (errors.length) { for (const e of errors) io.err(`ERROR ${e}\n`); return 1; }
  let result;
  try {
    if (cmd === 'recall') {
      if (!opt('--topic') || !opt('--at')) return fail('recall needs --topic and --at');
      const days = opt('--reconfirm-days');
      result = recall(entries, { topic: opt('--topic'), area: opt('--area') ?? null, at: opt('--at'), ...(days ? { reconfirmWithinDays: Number(days) } : {}) });
    } else {
      if (!opt('--answers')) return fail('coverage needs --answers');
      result = coverage(entries, JSON.parse(readFileSync(opt('--answers'), 'utf8')));
    }
  } catch (error) { return fail(error.message); }
  io.out(`${JSON.stringify(result, null, 2)}\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
