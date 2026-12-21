import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeMetrics, renderMarkdown } from '../scripts/metrics.mjs';

// Synthetic clock times on one fixed day; null stays null (missing time).
const t = (hhmm) => {
  if (!hhmm) return hhmm;
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(Date.UTC(2026, 2, 2, h, m)).toISOString();
};
const seg = (item, kind, from, to, extra = {}) => ({ item, stage: extra.stage ?? kind, kind, start: t(from), end: t(to), ...extra });
const row = (sessionId, inputTokens, extra = {}) => ({ sessionId, inputTokens, outputTokens: 0, costBasis: 'unknown', ...extra });
const types = (m) => m.warnings.map((w) => w.type);

test('a session shared by segments is counted once and duplicate usage rows are dropped', () => {
  const m = computeMetrics({
    segments: [seg('A', 'work', '10:00', '10:10', { sessionId: 'S' }), seg('B', 'work', '10:20', '10:30', { sessionId: 'S' })],
    usage: [row('S', 100, { rowId: 'r1', outputTokens: 10 }), row('S', 100, { rowId: 'r1', outputTokens: 10 }), row('S', 50, { rowId: 'r2' })],
  });
  assert.deepEqual([m.items.A.tokens.total, m.items.B.tokens.total], [160, 0]);
  assert.ok(types(m).includes('shared-session') && types(m).includes('duplicate-row'));
});

test('row ids dedupe by stable string identity; conflicting duplicates keep the first and warn; unkeyed rows warn', () => {
  const m = computeMetrics({
    segments: [seg('A', 'work', '10:00', '10:10', { sessionId: 7 })],
    usage: [row('7', 10, { rowId: 1 }), row(7, 10, { rowId: '1' }), row('7', 99, { rowId: '1' }), row('7', 5), row('7', 5)],
  });
  assert.equal(m.items.A.tokens.total, 20);
  assert.deepEqual(types(m), ['duplicate-row', 'conflicting-duplicate-row', 'unkeyed-rows']);
});

test('an untimed or invalid segment never takes session ownership from a timed one', () => {
  const m = computeMetrics({
    segments: [seg('BAD', 'work', '11:00', '10:00', { sessionId: 'S' }), seg('NOTIME', 'work', null, null, { sessionId: 'S' }), seg('GOOD', 'work', '10:30', '10:40', { sessionId: 'S' })],
    usage: [row('S', 40, { rowId: 'x' })],
  });
  assert.deepEqual([m.items.GOOD.tokens.total, m.items.BAD.tokens.total, m.items.NOTIME.tokens.total], [40, 0, 0]);
});

test('a session linked only to missing or invalid intervals is never owned: its usage stays unattributed', () => {
  const m = computeMetrics({
    segments: [seg('NOTIME', 'work', null, null, { sessionId: 'S1' }), seg('BAD', 'work', '11:00', '10:00', { sessionId: 'S2' }), seg('HALF', 'review', '10:00', null, { sessionId: 'S2' })],
    usage: [row('S1', 40, { rowId: 'a', costUsd: 0.4, costBasis: 'measured' }), row('S2', 7, { rowId: 'b' })],
  });
  assert.deepEqual([m.items.NOTIME.tokens.total, m.items.BAD.tokens.total, m.items.HALF.tokens.total], [0, 0, 0]);
  assert.deepEqual([m.items.NOTIME.usageRows, m.items.NOTIME.costComplete, m.items.BAD.uncostedSegments], [0, false, 1]);
  assert.deepEqual([m.unattributed.rows, m.unattributed.tokens.total, m.unattributed.cost.measuredUsd, m.unattributed.cost.unknownTokens], [2, 47, 0.4, 7]);
  assert.deepEqual(m.warnings.filter((w) => w.type === 'untimed-session'), [
    { type: 'untimed-session', sessionId: 'S1', items: ['NOTIME'], note: 'only untimed segments link this session, so its usage stays unattributed' },
    { type: 'untimed-session', sessionId: 'S2', items: ['BAD', 'HALF'], note: 'only untimed segments link this session, so its usage stays unattributed' },
  ]);
});

test('measured, estimated and unknown cost stay separate; tiny costs are not rounded away per row', () => {
  const m = computeMetrics({
    segments: [
      seg('C', 'work', '10:00', '10:10', { sessionId: 'S1' }), seg('C', 'work', '10:10', '10:20', { sessionId: 'S2' }),
      seg('C', 'work', '10:20', '10:30', { sessionId: 'S3' }), seg('C', 'work', '10:30', '10:40', { sessionId: 'S4' }),
      seg('D', 'work', '10:00', '10:10', { sessionId: 'S5' }), seg('E', 'work', '10:00', '10:10', { sessionId: 'S6' }),
    ],
    usage: [
      row('S1', 100, { costUsd: 1.5, costBasis: 'measured' }), row('S2', 200, { costUsd: 2, costBasis: 'estimated' }),
      row('S3', 1000), row('S4', 5, { costBasis: 'measured' }), row('S5', 7, { costBasis: undefined }),
      ...Array.from({ length: 10 }, () => row('S6', 1, { costUsd: 4e-7, costBasis: 'measured' })),
    ],
  });
  assert.deepEqual(m.items.C.cost, { measuredUsd: 1.5, estimatedUsd: 2, unknownTokens: 1005, unpricedRows: 2 });
  assert.deepEqual(m.items.D.cost, { measuredUsd: null, estimatedUsd: null, unknownTokens: 7, unpricedRows: 1 });
  assert.equal(m.items.E.cost.measuredUsd, 0.000004);
  assert.deepEqual([m.items.C.costComplete, m.items.E.costComplete], [false, true]);
});

test('costComplete is false with no usage, missing sessions, or unpriced zero-token rows', () => {
  const m = computeMetrics({
    segments: [
      seg('NOUSE', 'work', '10:00', '10:10', { sessionId: 'N' }), seg('NOSESS', 'work', '10:00', '10:10'),
      seg('ZERO', 'work', '10:00', '10:10', { sessionId: 'Z' }), seg('HALF', 'work', '10:00', '10:10', { sessionId: 'H' }),
      seg('HALF', 'review', '10:10', '10:20'), seg('WAITONLY', 'wait', '10:00', '10:10'),
    ],
    usage: [row('Z', 0), row('H', 3, { costUsd: 0.01, costBasis: 'measured' })],
  });
  for (const id of ['NOUSE', 'NOSESS', 'ZERO', 'HALF', 'WAITONLY']) assert.equal(m.items[id].costComplete, false, id);
  const loose = computeMetrics({
    segments: [seg('NOID', 'work', '10:00', '10:10'), seg('OWNER', 'work', '10:00', '10:10', { sessionId: 'S' }), seg('SECOND', 'work', '10:20', '10:30', { sessionId: 'S' })],
    usage: [row(undefined, 5, { rowId: 'u1', costUsd: 0.01, costBasis: 'measured' }), row('S', 9, { rowId: 'u2', costUsd: 0.02, costBasis: 'measured' })],
  });
  assert.deepEqual([loose.items.NOID.costComplete, loose.items.NOID.uncostedSegments, loose.unattributed.rows], [false, 1, 1]);
  assert.deepEqual([loose.items.OWNER.costComplete, loose.items.SECOND.costComplete, loose.items.SECOND.uncostedSegments], [true, false, 1]);
  assert.equal(m.items.ZERO.cost.unpricedRows, 1);
  assert.equal(m.items.HALF.uncostedSegments, 1);
});

test('usage rows without a linked segment land in unattributed, not in any item', () => {
  const m = computeMetrics({ segments: [seg('A', 'work', '10:00', '10:10', { sessionId: 'S1' })], usage: [row('ORPHAN', 40, { outputTokens: 2 })] });
  assert.equal(m.items.A.tokens.total, 0);
  assert.deepEqual([m.unattributed.tokens.total, m.unattributed.cost.unknownTokens, m.unattributed.rows], [42, 42, 1]);
});

test('group tokens add up across items and stay partial when any item is uncosted', () => {
  const m = computeMetrics({
    segments: [seg('A', 'work', '10:00', '10:30', { group: 'G', sessionId: 'S1' }), seg('B', 'work', '10:15', '10:45', { group: 'G', sessionId: 'S2' })],
    usage: [row('S1', 10, { outputTokens: 1, cacheReadTokens: 100 }), row('S2', 20, { outputTokens: 2, cacheWriteTokens: 5 })],
  });
  assert.equal(m.groups.G.tokens.total, 138);
  assert.equal(m.groups.G.tokens.total, m.items.A.tokens.total + m.items.B.tokens.total);
  assert.equal(m.groups.G.costComplete, false);
});

test('markdown renders unknown cost as "unknown", never as 0 or NaN', () => {
  const md = renderMarkdown(computeMetrics({ segments: [seg('K', 'work', '10:00', '10:45', { sessionId: 'S' })], usage: [row('S', 9, { outputTokens: 1 })] }));
  assert.match(md, /^\| item \|/m);
  assert.match(md, /\| K \| — \| 45 \| 45 \| 45 \| 0 \| 0 \| 0% \| 10 \| unknown \| unknown \| 10 \| partial \|/);
  assert.doesNotMatch(md, /NaN|USD 0\b/);
  assert.doesNotMatch(md, /Unattributed usage/);
});

test('markdown shows unattributed measured, estimated and unpriced tokens as separate columns, keeping explicit zero apart from missing', () => {
  const segments = [seg('A', 'work', '10:00', '10:10', { sessionId: 'S1' })];
  const zero = renderMarkdown(computeMetrics({ segments, usage: [
    row('ORPHAN-1', 10, { rowId: 'a', costUsd: 0, costBasis: 'measured' }), row('ORPHAN-2', 20, { rowId: 'b', costUsd: 0.25, costBasis: 'estimated' }), row('ORPHAN-3', 30, { rowId: 'c' }),
  ] }));
  assert.match(zero, /Unattributed usage: 3 rows, 60 tokens/);
  assert.match(zero, /^\| unattributed rows \| tokens \| measured \| estimated \| unpriced tokens \|$/m);
  assert.match(zero, /^\| 3 \| 60 \| USD 0 \| USD 0\.25 \| 30 \|$/m);
  const missing = renderMarkdown(computeMetrics({ segments, usage: [row('ORPHAN-1', 42, { rowId: 'a' })] }));
  assert.match(missing, /^\| 1 \| 42 \| unknown \| unknown \| 42 \|$/m);
  const priced = renderMarkdown(computeMetrics({ segments, usage: [row('ORPHAN-1', 5, { rowId: 'a', costUsd: 0.5, costBasis: 'measured' })] }));
  assert.match(priced, /^\| 1 \| 5 \| USD 0\.5 \| unknown \| 0 \|$/m);
});
