import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assignArm, validateConfig, evaluate, main } from '../scripts/shadow.mjs';

const MISSING = fileURLToPath(new URL('./missing.json', import.meta.url));
const EXAMPLE = fileURLToPath(new URL('../assets/example-experiment.json', import.meta.url));
// Static ids whose arm under seed exp-1 / holdoutPercent 20 is pinned by the first test.
const SHADOW = ['case-0', 'case-1', 'case-3', 'case-4', 'case-5', 'case-7'];
const HOLDOUT = ['case-2', 'case-6', 'case-11', 'case-18'];
const config = (extra = {}) => ({
  labels: ['small', 'medium', 'large'], ordinal: true, abstainBelow: 0.6, seed: 'exp-1', holdoutPercent: 20,
  minSample: 4, minAccuracy: 0.7, maxUnderRate: 0.25,
  economics: { savedMinPerHit: 10, reworkMinPerMiss: 25, costMinPerCall: 0.1 },
  protectedGates: ['required-review', 'owner-approval'],
  routes: { small: { skipGates: [], mergeStages: ['design', 'implement'] }, medium: {}, large: {} },
  stage: 'shadow', impactTolerance: 0.05, ...extra,
});
const capture = () => { const io = { stdout: '', stderr: '' }; io.out = (s) => { io.stdout += s; }; io.err = (s) => { io.stderr += s; }; return io; };

test('static fixture ids sit in the arm they claim; assignment is deterministic and seed-dependent', () => {
  const cfg = config();
  assert.deepEqual(SHADOW.map((id) => assignArm(id, cfg)), ['shadow', 'shadow', 'shadow', 'shadow', 'shadow', 'shadow']);
  assert.deepEqual(HOLDOUT.map((id) => assignArm(id, cfg)), ['holdout', 'holdout', 'holdout', 'holdout']);
  assert.equal(assignArm('case-2', cfg), assignArm('case-2', config()));
  const reseeded = config({ seed: 'exp-2' });
  assert.ok([...SHADOW, ...HOLDOUT].some((id) => assignArm(id, reseeded) !== assignArm(id, cfg)));
});

test('assignArm lands close to holdoutPercent over a fixed id range', () => {
  const ids = Array.from({ length: 2000 }, (_, i) => String(i)); // ids '0' to '1999'
  const share = ids.filter((id) => assignArm(id, config()) === 'holdout').length / ids.length;
  assert.ok(share > 0.17 && share < 0.23, String(share));
});

test('validateConfig refuses routes that skip or merge a protected gate and unknown route labels', () => {
  const text = validateConfig(config({ routes: { small: { skipGates: ['required-review'] }, medium: { mergeStages: ['owner-approval', 'implement'] }, tiny: {} } })).join('\n');
  assert.match(text, /'small'.*required-review/);
  assert.match(text, /'medium'.*owner-approval/);
  assert.match(text, /'tiny'.*not a label/);
  assert.deepEqual(validateConfig(config()), []);
  assert.match(validateConfig(config({ protectedGates: undefined })).join('\n'), /protectedGates/);
});

test('validateConfig checks gate names, list types, economics, thresholds and the ambiguous minPrecision key', () => {
  const text = validateConfig(config({
    protectedGates: ['required-review', '', 'required-review'], routes: { small: { skipGates: 'required-review' }, medium: { mergeStages: [42] } },
    economics: { savedMinPerHit: 10, reworkMinPerMiss: -1, costMinPerCall: 0 }, minPrecision: 0.8, abstainBelow: 1.5, minLabelSample: 0,
  })).join('\n');
  for (const re of [/protectedGates/, /'small' skipGates must be a list/, /'medium' mergeStages must be a list/, /reworkMinPerMiss must be a non-negative/, /minPrecision is ambiguous/, /abstainBelow/, /minLabelSample/]) assert.match(text, re);
  assert.throws(() => evaluate({ config: config(), predictions: [{ predicted: 'small', confidence: 0.9 }] }), /predictions\[0\] needs a non-empty string id/);
});

test('ordinal must be a boolean, and maxUnderRate is only accepted with ordinal true', () => {
  assert.match(validateConfig(config({ ordinal: 'yes' })).join('\n'), /ordinal must be true or false/);
  assert.match(validateConfig(config({ ordinal: 1 })).join('\n'), /ordinal must be true or false/);
  assert.match(validateConfig(config({ ordinal: false })).join('\n'), /maxUnderRate needs ordinal: true/);
  assert.match(validateConfig(config({ ordinal: undefined })).join('\n'), /maxUnderRate needs ordinal: true/);
  assert.deepEqual(validateConfig(config({ ordinal: false, maxUnderRate: undefined })), []);
  assert.deepEqual(validateConfig(config({ ordinal: undefined, maxUnderRate: undefined })), []);
  assert.throws(() => evaluate({ config: config({ ordinal: false }) }), /maxUnderRate needs ordinal: true/);
});

test('a protected-gate violation blocks evaluation even with perfect predictions', () => {
  const r = evaluate({
    config: config({ routes: { small: { skipGates: ['required-review'] } } }),
    predictions: SHADOW.map((id) => ({ id, predicted: 'small', confidence: 0.9 })),
    outcomes: SHADOW.map((id) => ({ id, actual: 'small' })),
  });
  assert.deepEqual([r.verdict, r.maxStage, r.counts.answered], ['blocked', 'advisory', 6]);
});

test('advisory stage compares failure rates against the holdout arm, including holdout outcomes with no prediction', () => {
  const cfg = config({ stage: 'advisory', minSample: 3 });
  const treated = SHADOW.slice(0, 4);
  const preds = treated.map((id) => ({ id, predicted: 'small', confidence: 0.9 }));
  const outcomes = (badTreated) => [
    ...treated.map((id, i) => ({ id, actual: 'small', failed: i < badTreated })),
    ...HOLDOUT.map((id, i) => ({ id, actual: 'small', failed: i < 1 })),
  ];
  const worse = evaluate({ config: cfg, predictions: preds, outcomes: outcomes(3) });
  assert.equal(worse.verdict, 'revert-to-off');
  assert.deepEqual([worse.impact.treatedN, worse.impact.holdoutN, worse.impact.treatedFailureRate, worse.impact.holdoutFailureRate], [4, 4, 0.75, 0.25]);
  assert.equal(worse.counts.holdout, 0);
  assert.equal(evaluate({ config: cfg, predictions: preds, outcomes: outcomes(1) }).verdict, 'keep-advisory');
});

test('advisory keep is withheld while a holdout outcome is in conflict', () => {
  const treated = SHADOW.slice(0, 4);
  const r = evaluate({
    config: config({ stage: 'advisory', minSample: 3 }),
    predictions: treated.map((id) => ({ id, predicted: 'small', confidence: 0.9 })),
    outcomes: [
      ...treated.map((id) => ({ id, actual: 'small', failed: false })),
      ...HOLDOUT.map((id) => ({ id, actual: 'small', failed: false })),
      { id: 'case-2', actual: 'small', failed: true },
    ],
  });
  assert.deepEqual([r.counts.conflictingOutcomes, r.complete, r.verdict], [1, false, 'insufficient-data']);
  assert.match(r.reasons.join('\n'), /1 conflicting outcome/);
});

// Advisory fixture: 4 settled shadow and 4 settled holdout outcomes, plus optional extra rows.
const advisory = ({ badTreated = 0, minSample = 3, extraPredictions = [], extraOutcomes = [] } = {}) => {
  const treated = SHADOW.slice(0, 4);
  return evaluate({
    config: config({ stage: 'advisory', minSample }),
    predictions: [...treated.map((id) => ({ id, predicted: 'small', confidence: 0.9 })), ...extraPredictions],
    outcomes: [
      ...treated.map((id, i) => ({ id, actual: 'small', failed: i < badTreated })),
      ...HOLDOUT.map((id, i) => ({ id, actual: 'small', failed: i < 1 })),
      ...extraOutcomes,
    ],
  });
};

test('a treated outcome with a valid label but missing or invalid failed flag blocks keep-advisory', () => {
  for (const failed of [undefined, 'yes', null]) {
    const r = advisory({ extraPredictions: [{ id: 'case-5', predicted: 'small', confidence: 0.9 }], extraOutcomes: [{ id: 'case-5', actual: 'small', failed }] });
    assert.deepEqual([r.counts.pending, r.counts.answered], [0, 5]);
    assert.deepEqual([r.impact.treatedN, r.impact.treatedUnresolved, r.impact.holdoutUnresolved, r.complete, r.verdict], [4, 1, 0, false, 'insufficient-data'], String(failed));
    assert.match(r.reasons[0], /impact outcomes unresolved: treated 1, holdout 0/);
  }
});

test('holdout ids with no outcome or no failed flag are unresolved (intention-to-treat over predictions and outcomes)', () => {
  assert.equal(assignArm('case-23', config()), 'holdout');
  const noOutcome = advisory({ extraPredictions: [{ id: 'case-23', predicted: 'small', confidence: 0.9 }] });
  assert.deepEqual([noOutcome.impact.holdoutN, noOutcome.impact.holdoutUnresolved, noOutcome.complete, noOutcome.verdict], [4, 1, false, 'insufficient-data']);
  const noFlag = advisory({ extraOutcomes: [{ id: 'case-23', actual: 'small' }] });
  assert.deepEqual([noFlag.impact.holdoutUnresolved, noFlag.verdict], [1, 'insufficient-data']);
  const treatedNoOutcome = advisory({ extraOutcomes: [{ id: 'case-5', actual: 'small' }] });
  assert.deepEqual([treatedNoOutcome.impact.treatedUnresolved, treatedNoOutcome.verdict], [1, 'insufficient-data']);
});

test('known harm still reverts while other impact outcomes are unresolved; minSample still gates both', () => {
  const unresolved = { extraOutcomes: [{ id: 'case-23', actual: 'small' }] };
  const worse = advisory({ badTreated: 3, ...unresolved });
  assert.deepEqual([worse.impact.holdoutUnresolved, worse.complete, worse.verdict], [1, false, 'revert-to-off']);
  const thin = advisory({ badTreated: 3, minSample: 5, extraPredictions: [{ id: 'case-5', predicted: 'small', confidence: 0.9 }], extraOutcomes: [{ id: 'case-5', actual: 'small', failed: true }] });
  assert.deepEqual([thin.complete, thin.verdict, thin.reasons[0]], [true, 'insufficient-data', 'impact arms below minSample (treated 5, holdout 4)']);
  const settled = advisory({ extraOutcomes: [{ id: 'case-23', actual: 'small', failed: false }] });
  assert.deepEqual([settled.impact.treatedUnresolved, settled.impact.holdoutUnresolved, settled.complete, settled.verdict], [0, 0, true, 'keep-advisory']);
});

test('in-process CLI entrypoint: a protected-gate route exits 1 with a blocked verdict; bad input exits 2', () => {
  const dir = mkdtempSync(join(tmpdir(), 'triage-shadow-'));
  try {
    const blocked = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
    blocked.config.routes.small.skipGates = ['security-review'];
    writeFileSync(join(dir, 'blocked.json'), JSON.stringify(blocked));
    const io = capture();
    assert.equal(main([join(dir, 'blocked.json')], io), 1);
    assert.equal(JSON.parse(io.stdout).verdict, 'blocked');
    const bad = capture();
    assert.equal(main([join(dir, 'missing.json')], bad), 2);
    assert.match(bad.stderr, /missing\.json/);
    assert.equal(main([], capture()), 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI entrypoint: the shipped example withholds promotion while one outcome is pending', () => {
  const cli = capture();
  assert.equal(main([EXAMPLE], cli), 0);
  const out = JSON.parse(cli.stdout);
  assert.deepEqual([out.verdict, out.maxStage, out.complete], ['insufficient-data', 'advisory', false]);
  assert.deepEqual(out.reasons, ['evidence incomplete: 1 pending outcome(s), 0 conflicting prediction(s), 0 conflicting outcome(s); promotion waits until they settle']);
  assert.deepEqual([out.counts.predictions, out.counts.holdout, out.counts.shadow, out.counts.answered, out.counts.abstained, out.counts.invalid, out.counts.pending, out.counts.calls], [20, 1, 19, 16, 1, 1, 1, 19]);
  assert.deepEqual([out.accuracy, out.underRate, out.coverage, out.netMinutesPerCall, out.precision], [0.813, 0.125, 0.889, 4.213, { small: 0.857, medium: 0.8, large: 0.75 }]);
  assert.equal(main([MISSING], capture()), 2);
});
