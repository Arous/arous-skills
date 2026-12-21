#!/usr/bin/env node
// Build a 60-second status brief from a work-item snapshot. Node builtins only.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { LIMITS, clean, clip, bodyText, idList, exceptionLine, relationLine, linkLine, renderBrief, BriefBudgetError } from './brief-text.mjs';

export { renderBrief, BriefBudgetError };
const OPEN = new Set(['queued', 'in_progress', 'needs_decision', 'blocked']);
const TERMINAL = new Set(['done', 'canceled']);
export const MAX_PAIR_GROUP = 25; // pairwise scope relations are only evaluated for groups up to this size

const isOpen = (it) => !TERMINAL.has(it.status); // unknown statuses count as open (safe side)
const normSource = (s) => s.trim().toLowerCase().replace(/\/+$/, '');
const overlaps = (a, b) => a.some((x) => b.some((y) => x.startsWith(y) || y.startsWith(x)));
const allow = (it) => (Array.isArray(it.scope?.allow) && it.scope.allow.length ? it.scope.allow.map(String) : null);
const pairKey = (a, b) => JSON.stringify([a, b].sort());

function validate(snapshot, opts) {
  if (!snapshot || Number.isNaN(Date.parse(snapshot.asOf ?? ''))) throw new Error('snapshot.asOf must be an ISO timestamp');
  if (!Array.isArray(snapshot.items)) throw new Error('snapshot.items must be an array');
  const ids = new Set();
  snapshot.items.forEach((it, i) => {
    if (typeof it?.id !== 'string' || !clean(it.id)) throw new Error(`items[${i}] needs a non-empty string id`);
    if (ids.has(it.id)) throw new Error(`item ids must be unique ('${clip(clean(it.id), 40)}' repeats)`);
    ids.add(it.id);
    if (it.dependsOn !== undefined && !(Array.isArray(it.dependsOn) && it.dependsOn.every((d) => typeof d === 'string'))) throw new Error(`items[${i}].dependsOn must be a list of ids`);
  });
  const maxBytes = opts.maxBytes ?? snapshot.maxBytes ?? 1536;
  if (!Number.isInteger(maxBytes) || maxBytes < LIMITS.minBytes || maxBytes > LIMITS.maxBytes) throw new Error(`maxBytes must be an integer from ${LIMITS.minBytes} to ${LIMITS.maxBytes}`);
  const stale = opts.staleAfterMinutes ?? snapshot.staleAfterMinutes ?? 1440;
  if (!(Number.isFinite(stale) && stale > 0)) throw new Error('staleAfterMinutes must be a positive number');
  return { maxBytes, staleMs: stale * 60000 };
}

function groupItems(items) {
  const groups = [];
  const byKey = new Map();
  for (const it of items) {
    const key = typeof it.group === 'string' ? it.group.trim() : '';
    if (!key || it.origin === 'automation') { groups.push({ key: null, keySource: 'none', members: [it] }); continue; }
    if (!byKey.has(key)) { const g = { key, keySource: 'explicit', members: [] }; byKey.set(key, g); groups.push(g); }
    byKey.get(key).members.push(it);
  }
  return groups.map(({ key, keySource, members }) => {
    const done = members.filter((m) => m.status === 'done').length;
    const canceled = members.filter((m) => m.status === 'canceled').length;
    let state = 'in-progress';
    if (members.every((m) => TERMINAL.has(m.status))) state = done === members.length ? 'complete' : canceled === members.length ? 'canceled' : 'partial';
    return { key, keySource, items: members.map((m) => m.id), done, canceled, total: members.length, state };
  });
}

// Linear-time relations: explicit after-edges, Kahn peel for cycles, bounded pairwise scope checks.
function relationsFor(items, groups, exceptions) {
  const byId = new Map(items.map((it) => [it.id, it]));
  const relations = [];
  const edgePairs = new Set();
  const indegree = new Map(items.map((it) => [it.id, 0]));
  const dependents = new Map();
  for (const it of items) {
    const deps = [...new Set(it.dependsOn ?? [])];
    const missing = deps.filter((d) => !byId.has(d));
    if (missing.length) exceptions.push({ type: 'missing-dependency', items: [it.id], detail: `${clean(it.id)} depends on unknown ${idList(missing)}` });
    for (const d of deps.filter((x) => byId.has(x))) {
      relations.push({ relation: 'after', item: it.id, after: d });
      edgePairs.add(pairKey(it.id, d));
      indegree.set(it.id, indegree.get(it.id) + 1);
      dependents.set(d, [...(dependents.get(d) ?? []), it.id]);
    }
  }
  const queue = [...indegree].filter(([, n]) => n === 0).map(([id]) => id);
  for (let i = 0; i < queue.length; i += 1) {
    for (const next of dependents.get(queue[i]) ?? []) {
      indegree.set(next, indegree.get(next) - 1);
      if (indegree.get(next) === 0) queue.push(next);
    }
  }
  const stuck = items.filter((it) => indegree.get(it.id) > 0).map((it) => it.id);
  if (stuck.length) exceptions.push({ type: 'dependency-cycle', items: stuck, detail: 'in or behind a dependency cycle; order cannot be derived' });
  for (const g of groups) {
    if (g.items.length > MAX_PAIR_GROUP) { relations.push({ relation: 'not-evaluated', group: g.key, size: g.items.length }); continue; }
    for (let i = 0; i < g.items.length; i += 1) {
      for (let j = i + 1; j < g.items.length; j += 1) {
        const [a, b] = [g.items[i], g.items[j]];
        if (edgePairs.has(pairKey(a, b))) continue;
        const sa = allow(byId.get(a));
        const sb = allow(byId.get(b));
        relations.push({ relation: sa && sb && !overlaps(sa, sb) ? 'independent-scope' : 'undeclared', items: [a, b] });
      }
    }
  }
  return relations;
}

function findExceptions(items, groups, asOfMs, staleMs, exceptions) {
  const push = (type, list, detail) => { if (list.length) exceptions.push({ type, items: list.map((it) => it.id), detail }); };
  push('decision', items.filter((it) => it.status === 'needs_decision'), 'waiting for your decision');
  push('blocked', items.filter((it) => it.status === 'blocked'), 'blocked');
  push('unknown-status', items.filter((it) => !OPEN.has(it.status) && !TERMINAL.has(it.status)), 'status not recognised; treated as open');
  push('stale', items.filter((it) => {
    if (!isOpen(it)) return false;
    const t = Date.parse(it.updatedAt ?? '');
    return Number.isNaN(t) || asOfMs - t > staleMs;
  }), `no update within ${Math.round(staleMs / 60000)} min (or no update time)`);
  const bySource = new Map();
  for (const it of items.filter((x) => isOpen(x) && typeof x.source === 'string' && x.source.trim())) {
    const k = normSource(it.source);
    bySource.set(k, [...(bySource.get(k) ?? []), it]);
  }
  for (const dupes of bySource.values()) push('duplicate', dupes.length > 1 ? dupes : [], 'open items share one source');
  push('reopened', items.filter((it) => it.reopened === true || it.reopenCount > 0), 'reopened after completion');
  const byId = new Map(items.map((it) => [it.id, it]));
  const partial = groups.filter((g) => g.state === 'partial').flatMap((g) => g.items.map((id) => byId.get(id)).filter((it) => it.status === 'canceled'));
  push('partial', partial, 'group finished with canceled members; merged work is not rolled back');
}

function summary(items, exceptions, totals) {
  const needs = exceptions.filter((e) => e.type === 'decision' || e.type === 'blocked').flatMap((e) => e.items);
  const total = items.length;
  if (needs.length) {
    const first = items.find((it) => it.status === 'needs_decision') ?? items.find((it) => it.id === needs[0]);
    const more = needs.length > 1 ? ` (+${needs.length - 1} more needing you)` : '';
    const ask = first.status === 'needs_decision' ? `Answer ${clean(first.id)}: ${clean(first.decision ?? first.title ?? 'decision needed')}` : `Unblock ${clean(first.id)}`;
    return { verdict: 'action-needed', headline: `Action needed: ${needs.length} item(s) — ${idList(needs)}`, next: `${ask}${more}` };
  }
  if (!total) return { verdict: 'idle', headline: 'Idle: no items in snapshot', next: 'No open work' };
  if (totals.open) {
    const warn = exceptions.length ? ` — check ${exceptions.length} exception(s)` : ' — nothing needed from you';
    return { verdict: 'in-progress', headline: `${totals.done}/${total} done${warn}`, next: 'Nothing needed now; next brief when an item finishes or needs you' };
  }
  if (totals.canceled === total) return { verdict: 'canceled', headline: `All canceled: ${total} item(s)`, next: 'Nothing running; every item was canceled' };
  if (totals.canceled) {
    const ids = items.filter((it) => it.status === 'canceled').map((it) => it.id);
    return { verdict: 'partial', headline: `Finished with cancellations: ${totals.done} done, ${totals.canceled} canceled`, next: `Check canceled item(s) ${idList(ids)}; finished work is not rolled back automatically` };
  }
  return { verdict: 'all-done', headline: `All done: ${totals.done}/${total}`, next: 'No open work' };
}

function groupLine(g, byId) {
  const first = byId.get(g.items[0]);
  const label = g.keySource === 'explicit' ? `[${clean(g.key)}] ${g.done}/${g.total} ${g.state}` : `${clean(first.id)} ${clean(first.status)}: ${clean(first.title)}`;
  const next = g.items.map((id) => byId.get(id)).find((it) => isOpen(it) && it.next);
  const suffix = next ? ` → next: ${clean(next.next)}` : '';
  return bodyText(label + suffix, LIMITS.line);
}

export function buildBrief(snapshot, opts = {}) {
  const { maxBytes, staleMs } = validate(snapshot, opts);
  const items = snapshot.items;
  const groups = groupItems(items);
  const exceptions = [];
  const relations = relationsFor(items, groups, exceptions);
  findExceptions(items, groups, Date.parse(snapshot.asOf), staleMs, exceptions);
  const totals = {
    open: items.filter(isOpen).length,
    awaitingDecision: items.filter((it) => it.status === 'needs_decision').length,
    done: items.filter((it) => it.status === 'done').length,
    canceled: items.filter((it) => it.status === 'canceled').length,
  };
  const s = summary(items, exceptions, totals);
  const byId = new Map(items.map((it) => [it.id, it]));
  const groupLines = groups.map((g) => groupLine(g, byId));
  const lines = groupLines.length > LIMITS.maxLines
    ? [...groupLines.slice(0, LIMITS.maxLines - 1), `+${groupLines.length - (LIMITS.maxLines - 1)} more groups (see details or --json)`]
    : groupLines;
  const critical = exceptions.filter((e) => e.type === 'decision' || e.type === 'blocked').map(exceptionLine);
  const other = [...exceptions.filter((e) => e.type !== 'decision' && e.type !== 'blocked').map(exceptionLine), ...relations.map((r) => relationLine(r, MAX_PAIR_GROUP))];
  const links = items.flatMap((it) => [it.source, ...(Array.isArray(it.links) ? it.links : [])].filter(Boolean)
    .map((u) => linkLine(it.id, u)));
  return {
    asOf: snapshot.asOf, verdict: s.verdict, headline: bodyText(s.headline, LIMITS.headline), next: bodyText(s.next, LIMITS.next),
    groups, relations, exceptions, totals, lines,
    detailSections: { critical, other, links }, maxBytes,
  };
}

export function main(argv, io = { out: (s) => process.stdout.write(s), err: (s) => process.stderr.write(s) }) {
  const file = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--max-bytes');
  if (!file) { io.err('usage: brief.mjs <snapshot.json> [--json] [--max-bytes N]\n'); return 2; }
  try {
    const mb = argv.indexOf('--max-bytes');
    const brief = buildBrief(JSON.parse(readFileSync(file, 'utf8')), mb >= 0 ? { maxBytes: Number(argv[mb + 1]) } : {});
    io.out(argv.includes('--json') ? `${JSON.stringify(brief, null, 2)}\n` : renderBrief(brief));
    return 0;
  } catch (error) {
    io.err(`brief: ${file}: ${error.message}\n`);
    return error instanceof BriefBudgetError ? 1 : 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
