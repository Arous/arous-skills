import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { computeMetrics, renderMarkdown, main } from '../scripts/metrics.mjs';

const MISSING = fileURLToPath(new URL('./missing.json', import.meta.url));
const EXAMPLE = fileURLToPath(new URL('../assets/example-segments.json', import.meta.url));
// Synthetic clock times on one fixed day; null stays null (missing time).
const t = (hhmm) => {
  if (!hhmm) return hhmm;
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(Date.UTC(2026, 2, 2, h, m)).toISOString();
};
const seg = (item, kind, from, to, extra = {}) => ({ item, stage: extra.stage ?? kind, kind, start: t(from), end: t(to), ...extra });
const types = (m) => m.warnings.map((w) => w.type);
const capture = () => { const io = { stdout: '', stderr: '' }; io.out = (s) => { io.stdout += s; }; io.err = (s) => { io.stderr += s; }; return io; };

test('the fixture clock yields fixed ISO timestamps', () => {
  assert.deepEqual([t('10:00'), t('09:05'), t(null)], ['2026-03-02T10:00:00.000Z', '2026-03-02T09:05:00.000Z', null]);
});

test('active time is the union of overlapping intervals; worker time is their sum', () => {
  const x = computeMetrics({ segments: [seg('X', 'work', '10:00', '10:30'), seg('X', 'work', '10:15', '10:45')] }).items.X;
  assert.deepEqual([x.spanMin, x.activeMin, x.workerMin, x.idleMin], [45, 45, 60, 0]);
});

test('gaps between segments are idle time inside the span', () => {
  const y = computeMetrics({ segments: [seg('Y', 'work', '10:00', '10:10'), seg('Y', 'review', '10:20', '10:30')] }).items.Y;
  assert.deepEqual([y.spanMin, y.activeMin, y.idleMin, y.workerMin, y.byKind.work, y.byKind.review], [30, 20, 10, 20, 10, 10]);
});

test('waits overlapping work are parallel; the rest is on the critical path (time calculation only)', () => {
  const m = computeMetrics({ segments: [seg('Z', 'gate', '10:00', '10:30'), seg('Z', 'work', '10:10', '10:20')] });
  assert.deepEqual(m.items.Z.waitMin, { onPath: 20, parallel: 10 });
  assert.deepEqual([m.items.Z.byKind.gate, m.items.Z.workerMin], [30, 10]);
  assert.ok(m.notes.some((x) => /time calculation, not proof/.test(x)));
});

test('overlapping waits are merged before the split, so wall time is not double counted', () => {
  const m = computeMetrics({ segments: [
    seg('W', 'gate', '10:00', '10:30'), seg('W', 'queue', '10:10', '10:40'), seg('W', 'work', '10:20', '10:25'),
  ] });
  assert.deepEqual(m.items.W.waitMin, { onPath: 35, parallel: 5 });
  assert.equal(m.items.W.byKind.gate + m.items.W.byKind.queue, 60);
});

test('rework counts re-reviews and flagged fixes but not the first required review', () => {
  const r = computeMetrics({ segments: [
    seg('R', 'work', '10:00', '11:00', { stage: 'implement' }), seg('R', 'review', '11:00', '11:20', { round: 1 }),
    seg('R', 'work', '11:20', '11:40', { stage: 'fix', rework: true }), seg('R', 'review', '11:40', '11:50', { round: 2 }),
  ] }).items.R;
  assert.deepEqual([r.workerMin, r.reworkMin, r.reworkShare, r.byStage.implement, r.byStage.fix], [110, 30, 0.273, 60, 20]);
});

test('group elapsed uses the union across items while worker time adds up', () => {
  const m = computeMetrics({ segments: [seg('A', 'work', '10:00', '10:30', { group: 'G' }), seg('B', 'work', '10:15', '10:45', { group: 'G' })] });
  const g = m.groups.G;
  assert.deepEqual([g.items, g.spanMin, g.activeMin, g.workerMin], [['A', 'B'], 45, 45, 60]);
});

test('missing timestamps are counted as unknown; all-unknown chunks are null, never zero', () => {
  const m = computeMetrics({ segments: [seg('U', 'work', '10:00', '10:30'), seg('U', 'review', '10:40', null), seg('ALL', 'work', null, null, { group: 'G2' }), seg('ALL', 'gate', null, null)] });
  assert.deepEqual([m.items.U.unknownTimeSegments, m.items.U.activeMin, m.items.U.timeComplete, m.items.U.byKind.review], [1, 30, false, null]);
  const all = m.items.ALL;
  assert.deepEqual([all.spanMin, all.activeMin, all.idleMin, all.workerMin, all.reworkMin, all.byKind.work, all.waitMin.onPath, all.byStage.gate], [null, null, null, null, null, null, null, null]);
  assert.deepEqual([m.groups.G2.spanMin, m.groups.G2.workerMin, m.groups.G2.timeComplete], [null, null, false]);
  assert.ok(types(m).includes('missing-time'));
  assert.match(renderMarkdown(m), /\| ALL \| G2 \| unknown \| unknown \| unknown \|/);
});

test('intervals that end before they start are rejected; duplicate segment ids are dropped', () => {
  const m = computeMetrics({ segments: [
    seg('V', 'work', '10:30', '10:00', { id: 'v1' }), seg('V', 'work', '11:00', '11:10', { id: 'v2' }),
    seg('V', 'work', '12:00', '12:30', { id: 'dup' }), seg('V', 'work', '13:00', '13:30', { id: 'dup' }),
  ] });
  assert.equal(m.items.V.workerMin, 40);
  assert.ok(types(m).includes('invalid-interval') && types(m).includes('duplicate-segment'));
});

test('quality rounds report the final verdict and flag threshold-version mismatches', () => {
  const q = computeMetrics({
    segments: [seg('Q', 'review', '10:00', '10:10')],
    reviews: [
      { item: 'Q', round: 2, verdict: 'pass', thresholdVersion: 'v2', findings: { critical: 0, high: 0, medium: 0, low: 3 } },
      { item: 'Q', round: 1, verdict: 'fail', thresholdVersion: 'v1', findings: { critical: 0, high: 1, medium: 2, low: 4 } },
    ],
  });
  assert.deepEqual([q.quality.Q.reviewRounds, q.quality.Q.finalVerdict, q.quality.Q.rounds.map((r) => r.round), q.quality.Q.thresholdMismatch], [2, 'pass', [1, 2], true]);
  assert.ok(types(q).includes('threshold-mismatch'));
});

test('input validation rejects segments without item or kind, and non-array usage', () => {
  assert.throws(() => computeMetrics({ segments: [{ id: 'x', kind: 'work' }] }), /item/);
  assert.throws(() => computeMetrics({ segments: [{ id: 'x', item: 'A', kind: 'nap' }] }), /kind/);
  assert.throws(() => computeMetrics({ segments: [], usage: {} }), /usage/);
});

test('in-process CLI entrypoint returns 0 with JSON and 2 on bad input', () => {
  const ok = capture();
  assert.equal(main([EXAMPLE, '--json'], ok), 0);
  assert.equal(JSON.parse(ok.stdout).items['W-1'].workerMin, 82);
  const bad = capture();
  assert.equal(main([MISSING], bad), 2);
  assert.match(bad.stderr, /missing\.json/);
  assert.equal(main([], capture()), 2);
});

test('CLI entrypoint: markdown by default and exact JSON figures for the shipped example', () => {
  const cli = capture();
  assert.equal(main([EXAMPLE], cli), 0);
  const md = cli.stdout;
  assert.match(md, /^\| item \|/m);
  assert.match(md, /time calculation, not proof/);
  assert.match(md, /Unattributed usage: 1 rows, 15900 tokens/);
  assert.match(md, /^\| 1 \| 15900 \| unknown \| unknown \| 15900 \|$/m);
  const asJson = capture();
  assert.equal(main([EXAMPLE, '--json'], asJson), 0);
  const json = JSON.parse(asJson.stdout);
  const w1 = json.items['W-1'];
  assert.deepEqual([w1.spanMin, w1.activeMin, w1.workerMin, w1.reworkMin], [90, 86, 82, 21]);
  assert.deepEqual(json.items['W-2'].waitMin, { onPath: 5, parallel: 20 });
  assert.deepEqual(w1.cost, { measuredUsd: 0.11, estimatedUsd: 0.42, unknownTokens: 1071000, unpricedRows: 2 });
  assert.deepEqual([json.groups['req-9'].spanMin, json.groups['req-9'].workerMin, json.groups['req-9'].cost.measuredUsd], [90, 139, 0.16]);
  assert.equal(main([MISSING], capture()), 2);
});
