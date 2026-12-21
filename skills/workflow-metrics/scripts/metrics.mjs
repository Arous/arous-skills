#!/usr/bin/env node
// Per-stage and cumulative time, wait, rework, token and cost metrics. Node builtins only.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { length, overlap, emptyUsage, addUsage, mergeUsage, finalizeCost, quality, renderMarkdown } from './metrics-lib.mjs';

export { renderMarkdown };
const KINDS = ['work', 'review', 'wait', 'gate', 'queue'];
const EFFORT = new Set(['work', 'review']);
const WAITS = new Set(['wait', 'gate', 'queue']);
export const NOTES = [
  'activeMin is the union of segment intervals; workerMin is their sum and can exceed elapsed time when work runs in parallel. null means no timed segment.',
  'waitMin splits the union of wait, gate and queue time by overlap with work or review in the same item. It is a time calculation, not proof that the wait caused or avoided delay.',
  'Costs are reported in separate columns and are never added together; an empty measured or estimated column (null in JSON, unknown in Markdown) means no rows of that basis, not zero. costComplete needs usage rows for every work and review segment and a price on every row.',
];
const dict = () => Object.create(null);
const toMin = (ms) => (ms === null ? null : Math.round(ms / 600) / 100);
const spanOf = (iv) => (iv.length ? Math.max(...iv.map((x) => x[1])) - Math.min(...iv.map((x) => x[0])) : null);
const sessionKey = (v) => (v === undefined || v === null ? null : String(v));
// Identity for duplicate detection: ids compared as strings, field order ignored.
const canonicalRow = (row) => JSON.stringify(Object.entries({ ...row, rowId: String(row.rowId), sessionId: sessionKey(row.sessionId) }).sort(([a], [b]) => (a < b ? -1 : 1)));

function validate(input) {
  if (!input || !Array.isArray(input.segments)) throw new Error('input.segments must be an array');
  input.segments.forEach((s, i) => {
    if (typeof s?.item !== 'string' || !s.item) throw new Error(`segments[${i}] needs an item`);
    if (!KINDS.includes(s.kind)) throw new Error(`segments[${i}] has unknown kind '${s.kind}' (expected ${KINDS.join('|')})`);
  });
  if (input.usage !== undefined && !Array.isArray(input.usage)) throw new Error('input.usage must be an array');
}

function collect(input, warnings) {
  const raw = dict();
  const seenSeg = new Set();
  input.segments.forEach((s, order) => {
    if (s.id !== undefined) {
      const key = String(s.id);
      if (seenSeg.has(key)) { warnings.push({ type: 'duplicate-segment', segment: key }); return; }
      seenSeg.add(key);
    }
    const r = (raw[s.item] ??= { group: s.group ?? null, segs: [], all: [] });
    if (s.group && r.group && s.group !== r.group) warnings.push({ type: 'group-conflict', item: s.item, kept: r.group, ignored: s.group });
    r.group ??= s.group ?? null;
    const start = Date.parse(s.start ?? '');
    const end = Date.parse(s.end ?? '');
    let timed = null;
    if (Number.isNaN(start) || Number.isNaN(end)) warnings.push({ type: 'missing-time', segment: s.id ?? order, item: s.item });
    else if (end < start) warnings.push({ type: 'invalid-interval', segment: s.id ?? order, item: s.item });
    else timed = { s: start, e: end, d: end - start };
    const seg = { ...s, order, timed };
    r.all.push(seg);
    if (timed) r.segs.push(seg);
  });
  return raw;
}

// Each session is counted once, for the earliest validly timed segment. Segments with a missing or
// invalid interval are excluded entirely: a session linked only to them has no owner, so its usage stays unattributed.
function sessionOwners(raw, warnings) {
  const linked = Object.values(raw).flatMap((r) => r.all).filter((s) => sessionKey(s.sessionId) !== null);
  const timed = linked.filter((s) => s.timed).sort((a, b) => a.timed.s - b.timed.s || a.order - b.order);
  const owner = new Map();
  for (const s of timed) {
    const key = sessionKey(s.sessionId);
    if (!owner.has(key)) owner.set(key, s.item);
    else warnings.push({ type: 'shared-session', sessionId: key, countedFor: owner.get(key), alsoLinkedTo: s.item });
  }
  const orphaned = new Map();
  for (const s of linked) {
    const key = sessionKey(s.sessionId);
    if (s.timed) continue;
    if (owner.has(key)) { warnings.push({ type: 'shared-session', sessionId: key, countedFor: owner.get(key), alsoLinkedTo: s.item }); continue; }
    const items = orphaned.get(key) ?? [];
    if (!items.includes(s.item)) items.push(s.item);
    orphaned.set(key, items);
  }
  for (const [sessionId, items] of orphaned) warnings.push({ type: 'untimed-session', sessionId, items, note: 'only untimed segments link this session, so its usage stays unattributed' });
  return owner;
}

function itemMetrics(r) {
  const ivOf = (list) => list.map((x) => [x.timed.s, x.timed.e]);
  const iv = ivOf(r.segs);
  const effortIv = ivOf(r.segs.filter((x) => EFFORT.has(x.kind)));
  const waitIv = ivOf(r.segs.filter((x) => WAITS.has(x.kind)));
  const sumBy = (field) => {
    const out = dict();
    for (const x of r.all) {
      const k = field === 'stage' ? x.stage ?? x.kind : x.kind;
      if (!(k in out)) out[k] = null; // a chunk with only untimed segments stays unknown, not zero
      if (x.timed) out[k] = (out[k] ?? 0) + x.timed.d;
    }
    return out;
  };
  const kinds = sumBy('kind');
  const stages = sumBy('stage');
  const timedEffort = r.segs.filter((x) => EFFORT.has(x.kind));
  const worker = timedEffort.length ? timedEffort.reduce((s, x) => s + x.timed.d, 0) : (r.all.some((x) => EFFORT.has(x.kind)) ? null : 0);
  const rework = timedEffort.filter((x) => x.rework === true || (x.kind === 'review' && x.round > 1)).reduce((s, x) => s + x.timed.d, 0);
  const anyWait = r.all.some((x) => WAITS.has(x.kind));
  const waitTotal = waitIv.length ? length(waitIv) : null; // union, so overlapping waits are not double counted
  const parallel = waitIv.length ? overlap(waitIv, effortIv) : null;
  const span = spanOf(iv);
  const unknown = r.all.length - r.segs.length;
  return {
    group: r.group, spanMin: toMin(span), activeMin: toMin(iv.length ? length(iv) : null), idleMin: toMin(span === null ? null : span - length(iv)),
    workerMin: toMin(worker),
    byKind: Object.fromEntries(KINDS.map((k) => [k, k in kinds ? toMin(kinds[k]) : 0])),
    byStage: Object.fromEntries(Object.entries(stages).map(([k, v]) => [k, toMin(v)])),
    waitMin: anyWait ? { onPath: toMin(waitTotal === null ? null : waitTotal - parallel), parallel: toMin(parallel) } : { onPath: 0, parallel: 0 },
    reworkMin: toMin(worker === null ? null : rework), reworkShare: worker ? Math.round((rework / worker) * 1000) / 1000 : null,
    unknownTimeSegments: unknown, timeComplete: unknown === 0,
  };
}

export function computeMetrics(input) {
  validate(input);
  const warnings = [];
  const raw = collect(input, warnings);
  const owner = sessionOwners(raw, warnings);
  const items = dict();
  const usageByItem = dict();
  for (const [id, r] of Object.entries(raw)) { items[id] = itemMetrics(r); usageByItem[id] = emptyUsage(); }
  const unattributed = emptyUsage();
  const rowsBySession = new Map();
  const seenRows = new Map();
  let unkeyed = 0;
  for (const row of input.usage ?? []) {
    if (row.rowId === undefined || row.rowId === null) unkeyed += 1;
    else {
      const key = String(row.rowId);
      const body = canonicalRow(row);
      if (seenRows.has(key)) { warnings.push({ type: seenRows.get(key) === body ? 'duplicate-row' : 'conflicting-duplicate-row', rowId: key }); continue; }
      seenRows.set(key, body);
    }
    const session = sessionKey(row.sessionId);
    if (session !== null) rowsBySession.set(session, (rowsBySession.get(session) ?? 0) + 1);
    addUsage(session !== null && owner.has(session) ? usageByItem[owner.get(session)] : unattributed, row);
  }
  if (unkeyed) warnings.push({ type: 'unkeyed-rows', count: unkeyed, note: 'rows without rowId cannot be deduplicated' });
  const groups = dict();
  for (const [id, m] of Object.entries(items)) {
    const u = usageByItem[id];
    // A work or review segment is costed only by a session it owns that has usage rows:
    // no session id never matches session-less rows, and a shared session pays only its owner.
    const costed = (x) => { const k = sessionKey(x.sessionId); return k !== null && owner.get(k) === id && rowsBySession.has(k); };
    const uncosted = raw[id].all.filter((x) => EFFORT.has(x.kind) && !costed(x)).length;
    Object.assign(m, { tokens: u.tokens, cost: finalizeCost(u.cost), usageRows: u.rows, uncostedSegments: uncosted });
    m.costComplete = u.rows > 0 && u.cost.unpricedRows === 0 && uncosted === 0;
    if (!m.group) continue;
    const g = (groups[m.group] ??= { items: [], iv: [], worker: null, usage: emptyUsage(), unknown: 0, costComplete: true });
    g.items.push(id);
    g.iv.push(...raw[id].segs.map((x) => [x.timed.s, x.timed.e]));
    const w = raw[id].segs.filter((x) => EFFORT.has(x.kind));
    if (w.length) g.worker = (g.worker ?? 0) + w.reduce((s, x) => s + x.timed.d, 0);
    g.unknown += m.unknownTimeSegments;
    g.costComplete &&= m.costComplete;
    mergeUsage(g.usage, u);
  }
  for (const [key, g] of Object.entries(groups)) {
    groups[key] = {
      items: g.items, spanMin: toMin(spanOf(g.iv)), activeMin: toMin(g.iv.length ? length(g.iv) : null), workerMin: toMin(g.worker),
      tokens: g.usage.tokens, cost: finalizeCost(g.usage.cost), unknownTimeSegments: g.unknown, timeComplete: g.unknown === 0, costComplete: g.costComplete,
    };
  }
  const un = { tokens: unattributed.tokens, cost: finalizeCost(unattributed.cost), rows: unattributed.rows };
  return { items, groups, unattributed: un, quality: quality(input.reviews ?? [], warnings), warnings, notes: NOTES };
}

export function main(argv, io = { out: (s) => process.stdout.write(s), err: (s) => process.stderr.write(s) }) {
  const file = argv.find((a) => !a.startsWith('--'));
  if (!file) { io.err('usage: metrics.mjs <segments.json> [--json]\n'); return 2; }
  let m;
  try { m = computeMetrics(JSON.parse(readFileSync(file, 'utf8'))); } catch (error) { io.err(`metrics: ${file}: ${error.message}\n`); return 2; }
  io.out(argv.includes('--json') ? `${JSON.stringify(m, null, 2)}\n` : renderMarkdown(m));
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
