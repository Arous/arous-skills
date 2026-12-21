import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { analyze, validateSnapshot, main, LIMITS } from '../scripts/triage.mjs';

const BEFORE = fileURLToPath(new URL('../assets/example-before.json', import.meta.url));
const AFTER = fileURLToPath(new URL('../assets/example-after.json', import.meta.url));
const MISSING = fileURLToPath(new URL('../assets/missing.json', import.meta.url));
const asset = (path) => JSON.parse(readFileSync(path, 'utf8'));
const T = (s) => new Date(Date.parse('2026-12-22T01:00:00Z') + s * 1000).toISOString().replace('.000', '');
const tm = (o = {}) => ({ running: false, phase: 'idle', bytesCopied: null, percentRaw: -1, ...o });
const smp = (i, o = {}) => ({ t: T(i * 10), cpuPct: 10, fseventsdCpuPct: 1, compressedPages: 100, swapOuts: 10, swapUsedMb: 0, pressure: 1, agents: {}, tm: tm(), ...o });
const snap = (n = 3, o = {}, so = (i) => ({})) => ({
  schema: 1, capturedAt: T(n * 10), env: { arch: 'arm64', osMajor: 15, ncpu: 8, memGb: 16 },
  samples: Array.from({ length: n }, (_, i) => smp(i, so(i))), latestBackupAt: '2026-12-21T22:00:00Z',
  disk: { freePct: 50, destFreePct: 50 }, exclusion: [], unknown: [], ...o,
});
const status = (r, id) => r.findings.find((f) => f.id === id).status;
const io = () => { const o = { out: '', err: '' }; return { o, out: (s) => { o.out += s; }, err: (s) => { o.err += s; } }; };

test('normal: healthy snapshot is ok everywhere and the example pair completes with one variable', () => {
  const r = analyze(snap());
  assert.deepEqual(r.findings.map((f) => f.status), ['ok', 'ok', 'ok', 'ok']);
  const c = analyze(asset(BEFORE), asset(AFTER));
  assert.equal(c.timeMachine.outcome, 'completed');
  assert.equal(c.comparison.variable, 'exclude-cache');
  assert.equal(c.comparison.delta.fseventsdMeanCpuPct, -38);
});

test('boundary: fseventsd threshold equality is not over; too few samples is insufficient, never ok', () => {
  const at = (v) => status(analyze(snap(3, {}, () => ({ fseventsdCpuPct: v }))), 'fseventsd');
  assert.equal(at(LIMITS.fseventsdCpu), 'ok');
  assert.equal(at(LIMITS.fseventsdCpu + 0.1), 'elevated');
  assert.equal(status(analyze(snap(LIMITS.minSamples - 1, {}, () => ({ fseventsdCpuPct: 99 }))), 'fseventsd'), 'insufficient');
  assert.equal(status(analyze(snap(3, {}, () => ({ fseventsdCpuPct: null }))), 'fseventsd'), 'unknown');
  const two = snap(3, {}, (i) => ({ fseventsdCpuPct: i === 0 ? 1 : 90 }));
  assert.equal(status(analyze(two), 'fseventsd'), 'elevated'); // ratio 2/3 >= 0.6
});

test('boundary: disk 10 percent is ok, below is elevated; swap reset and null are unknown, not zero', () => {
  assert.equal(status(analyze(snap(3, { disk: { freePct: 10, destFreePct: 50 } })), 'disk'), 'ok');
  assert.equal(status(analyze(snap(3, { disk: { freePct: 50, destFreePct: 9.9 } })), 'disk'), 'elevated');
  assert.equal(status(analyze(snap(3, { disk: { freePct: null, destFreePct: 50 } })), 'disk'), 'unknown');
  assert.equal(status(analyze(snap(3, {}, (i) => ({ swapOuts: 100 - i }))), 'memory'), 'unknown');
  assert.equal(status(analyze(snap(3, {}, (i) => ({ swapOuts: 10 + i }))), 'memory'), 'elevated');
  assert.equal(status(analyze(snap(3, {}, () => ({ pressure: null, swapOuts: null }))), 'memory'), 'unknown');
});

test('agents: instances are a per-sample maximum, low activity needs enough samples, idle is never confirmed', () => {
  const a = (cpu) => ({ claude: { instances: 2, cpuPct: cpu, rssKb: 1 } });
  const low = analyze(snap(3, {}, () => ({ agents: a(0.5) }))).agents;
  assert.equal(low.labels.claude.instances, 2); // not 6
  assert.equal(low.lowActivityInstances, 2);
  assert.equal(low.idleConfirmed, false);
  assert.equal(analyze(snap(3, {}, (i) => ({ agents: a(i === 2 ? 1 : 0.5) }))).agents.labels.claude.lowActivity, false); // 1 is not below 1
  assert.equal(analyze(snap(2, {}, () => ({ agents: a(0) }))).agents.labels.claude.lowActivity, null);
  assert.equal(analyze(snap(3, {}, () => ({ agents: null }))).agents.status, 'unknown');
});

test('Time Machine: copy, thinning and success stay distinct; no progress estimate is ever produced', () => {
  const run = (phase, o = {}) => (i) => ({ tm: tm({ running: true, phase, bytesCopied: 100 + i, percentRaw: 0.99, ...o }) });
  assert.equal(analyze(snap(3, {}, run('copying'))).timeMachine.outcome, 'copying'); // 99 percent raw is not completion
  assert.equal(analyze(snap(3, {}, run('copying', { bytesCopied: 5 }))).timeMachine.outcome, 'no-observed-progress');
  assert.equal(analyze(snap(2, {}, run('copying', { bytesCopied: 5 }))).timeMachine.outcome, 'copying');
  assert.equal(analyze(snap(3, {}, run('thinning', { bytesCopied: 5 }))).timeMachine.outcome, 'thinning');
  assert.equal(analyze(snap(3, {}, run('finalizing'))).timeMachine.outcome, 'finalizing');
  const before = snap(3);
  const adv = (o, so) => ({ ...snap(3, { variable: 'one-change', capturedAt: T(70), ...o }, so), samples: Array.from({ length: 3 }, (_, i) => ({ ...smp(0), t: T(40 + i * 10), ...(so ? so(i) : {}) })) });
  assert.equal(analyze(before, adv({ latestBackupAt: '2026-12-22T00:30:00Z' })).timeMachine.outcome, 'completed');
  assert.equal(analyze(before, adv({})).timeMachine.outcome, 'idle-no-new-backup');
  assert.equal(analyze(before, adv({ latestBackupAt: null })).timeMachine.outcome, 'unknown');
  assert.equal(analyze(before, adv({ latestBackupAt: '2026-12-22T00:30:00Z' }, run('thinning'))).timeMachine.outcome, 'thinning'); // newer backup, still thinning: not success
  assert.equal(analyze(snap(3, {}, () => ({ tm: null }))).timeMachine.outcome, 'unknown');
  assert.doesNotMatch(JSON.stringify(analyze(snap(3, {}, run('copying')))), /eta|remaining|extrapol/i);
});

test('Time Machine: bytes that advance mid-window and return to the first value are not no-observed-progress', () => {
  const at = (vals) => analyze(snap(vals.length, {}, (i) => ({ tm: tm({ running: true, phase: 'copying', bytesCopied: vals[i], percentRaw: 0.5 }) }))).timeMachine.outcome;
  assert.equal(at([100, 200, 100]), 'copying');
  assert.equal(at([100, 100, 200, 100]), 'copying');
  assert.equal(at([100, 100, 90]), 'copying'); // a drop is movement too
  assert.equal(at([100, 100, 100]), 'no-observed-progress');
  assert.equal(at([100, 100, null]), 'copying');
});

test('missing fseventsd data is unknown, not ok, and omp is a recognised agent', () => {
  assert.equal(status(analyze(snap(3, {}, () => ({ fseventsdCpuPct: null }))), 'fseventsd'), 'unknown');
  const r = analyze(snap(3, {}, () => ({ agents: { omp: { instances: 1, cpuPct: 0.2, rssKb: 1 } } })));
  assert.equal(r.agents.labels.omp.instances, 1);
  assert.equal(r.agents.labels.omp.lowActivity, true);
  assert.equal(r.agents.idleConfirmed, false);
});

test('memory: ok needs normal pressure and a usable swap delta; resets and known warnings are handled first', () => {
  const mem = (so, pressure = 1) => analyze(snap(so.length, {}, (i) => ({ swapOuts: so[i], pressure: Array.isArray(pressure) ? pressure[i] : pressure }))).findings.find((f) => f.id === 'memory');
  assert.equal(mem([10, 10, 10]).status, 'ok');
  assert.equal(mem([10]).status, 'unknown'); // one counter is not a delta
  assert.equal(mem([10, null, null]).status, 'unknown');
  assert.equal(mem([null, 10, 10]).status, 'ok'); // two valid counters are enough
  assert.equal(mem([10, 11, 11]).status, 'elevated');
  const reset = mem([10, 50, 20]); // ends above where it began, but dropped mid-window
  assert.equal(reset.evidence.swapOutDelta, null);
  assert.equal(reset.status, 'unknown');
  assert.equal(mem([10, 50, 20], 2).status, 'elevated'); // known warning pressure wins over an unusable delta
  assert.equal(mem([null, null, null], 4).status, 'elevated');
  assert.equal(mem([10, 10, 10], [2, 1, 1]).status, 'elevated');
  assert.equal(mem([10, 10, 10], null).status, 'unknown');
});

test('disk: a known low side is elevated even if the other is unknown; otherwise any unknown side is unknown', () => {
  const disk = (freePct, destFreePct) => status(analyze(snap(3, { disk: { freePct, destFreePct } })), 'disk');
  assert.equal(disk(5, null), 'elevated');
  assert.equal(disk(null, 5), 'elevated');
  assert.equal(disk(50, null), 'unknown');
  assert.equal(disk(null, 50), 'unknown');
  assert.equal(disk(null, null), 'unknown');
  assert.equal(disk(10, 10), 'ok');
  assert.equal(disk(50, 9.9), 'elevated');
});

test('agents: fewer than 3 readable samples nulls the low-activity count and its comparison delta', () => {
  const a = { claude: { instances: 2, cpuPct: 0.1, rssKb: 1 } };
  const some = (n, readable) => snap(n, {}, (i) => ({ agents: i < readable ? a : null }));
  assert.equal(analyze(some(3, 2)).agents.lowActivityInstances, null);
  assert.equal(analyze(some(4, 2)).agents.lowActivityInstances, null);
  assert.equal(analyze(some(4, 3)).agents.lowActivityInstances, 2);
  const later = (n, readable) => ({ ...some(n, readable), variable: 'one-change', capturedAt: T(200), samples: some(n, readable).samples.map((x, i) => ({ ...x, t: T(100 + i * 10) })) });
  assert.equal(analyze(some(3, 3), later(3, 2)).comparison.delta.lowActivityAgentInstances, null);
  assert.equal(analyze(some(3, 2), later(3, 3)).comparison.delta.lowActivityAgentInstances, null);
  assert.equal(analyze(some(3, 3), later(3, 3)).comparison.delta.lowActivityAgentInstances, 0);
});

test('comparison: one variable, same environment, and after must start later than before ended', () => {
  const before = snap(3);
  const after = (o, so) => ({ ...snap(3, { variable: 'v1', capturedAt: T(70), ...o }), samples: Array.from({ length: 3 }, (_, i) => ({ ...smp(0), t: T(40 + i * 10) })) });
  assert.equal(analyze(before, after({})).comparison.variable, 'v1');
  assert.throws(() => analyze(before, after({ variable: undefined })), /after\.variable must name/);
  assert.throws(() => analyze(before, after({ variable: 'a,b' })), /variable must be one token/);
  assert.throws(() => analyze(before, after({ env: { ...before.env, ncpu: 4 } })), /more than one variable/);
  const early = { ...after({}), samples: [smp(2), smp(3), smp(4)].map((x, i) => ({ ...x, t: T(10 + i * 10) })), capturedAt: T(50) };
  assert.throws(() => analyze(before, early), /strictly later/);
  assert.throws(() => analyze(snap(3, { capturedAt: T(5) })), /must not precede/);
  assert.throws(() => analyze(snap(3, {}, (i) => ({ t: T(10) }))), /strictly later than the previous/);
});

test('privacy: paths, emails, PID keys, raw text and unknown fields are rejected without echoing the value', () => {
  const bad = [
    snap(3, { variable: '/Users/someone/x' }), snap(3, { exclusion: [{ label: 'me@example.com', excluded: true }] }),
    snap(3, {}, () => ({ agents: { claude: { instances: 1, cpuPct: 0, rssKb: 1, pid: 42 } } })), snap(3, { log: 'raw line' }),
    snap(3, {}, () => ({ agents: { 'private-tool': { instances: 1, cpuPct: 0, rssKb: 1 } } })), snap(3, { unknown: [{ field: 'x', reason: '/Volumes/secret' }] }),
  ];
  for (const b of bad) {
    const errs = validateSnapshot(b).join(' ');
    assert.ok(errs.length > 0);
    assert.doesNotMatch(errs, /someone|example\.com|secret|raw line|private-tool|42/);
  }
});

test('CLI: example runs with exit 0; missing file, bad JSON, bad flag and arity exit 2', () => {
  let h = io();
  assert.equal(main([BEFORE, AFTER], h), 0);
  assert.equal(JSON.parse(h.o.out).timeMachine.outcome, 'completed');
  for (const argv of [[MISSING], [fileURLToPath(import.meta.url)], ['--config', BEFORE], []]) { h = io(); assert.equal(main(argv, h), 2); assert.match(h.o.err, /^triage:|usage/); }
});
