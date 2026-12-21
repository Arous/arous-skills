import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignArm, evaluate } from '../scripts/shadow.mjs';

// Static ids whose arm under seed exp-1 / holdoutPercent 20 is pinned by the first test.
const SHADOW = ['case-0', 'case-1', 'case-3', 'case-4', 'case-5', 'case-7', 'case-8', 'case-9', 'case-10', 'case-12', 'case-13', 'case-14'];
const HOLDOUT = ['case-2', 'case-6', 'case-11', 'case-18'];
const config = (extra = {}) => ({
  labels: ['small', 'medium', 'large'], ordinal: true, abstainBelow: 0.6, seed: 'exp-1', holdoutPercent: 20,
  minSample: 4, minAccuracy: 0.7, maxUnderRate: 0.25,
  economics: { savedMinPerHit: 10, reworkMinPerMiss: 25, costMinPerCall: 0.1 },
  protectedGates: ['required-review', 'owner-approval'],
  routes: { small: { skipGates: [], mergeStages: ['design', 'implement'] }, medium: {}, large: {} },
  stage: 'shadow', impactTolerance: 0.05, ...extra,
});
const ECON = { savedMinPerHit: 30, reworkMinPerMiss: 1, costMinPerCall: 0 };
const EIGHT_HITS = [['small', 'small'], ['medium', 'medium'], ['large', 'large'], ['small', 'small'], ['medium', 'medium'], ['large', 'large'], ['small', 'small'], ['medium', 'medium']];
// rows: [predicted, actual, confidence]; confidence defaults to 0.9 only when omitted; a null actual logs no outcome
const run = (rows, cfg = config(), ids = SHADOW) => {
  assert.ok(rows.length <= ids.length, 'add more static ids');
  return evaluate({
    config: cfg,
    predictions: rows.map(([p, , c], i) => ({ id: ids[i], predicted: p, confidence: c === undefined ? 0.9 : c })),
    outcomes: rows.flatMap(([, a], i) => (a ? [{ id: ids[i], actual: a }] : [])),
  });
};

test('static fixture ids sit in the arm they claim', () => {
  assert.ok(SHADOW.every((id) => assignArm(id, config()) === 'shadow'));
  assert.ok(HOLDOUT.every((id) => assignArm(id, config()) === 'holdout'));
});

test('labels outside the closed set and confidence outside [0,1] are invalid and kept out of the confusion matrix', () => {
  const r = run([['small', 'small'], ['huge', 'large'], ['medium', 'medium'], ['small', 'small', 1.4], ['small', 'small', -0.1], ['small', 'small', '0.9']]);
  assert.deepEqual([r.counts.invalid, r.counts.answered, r.confusion.huge], [4, 2, undefined]);
});

test('low or missing confidence abstains', () => {
  const r = run([['small', 'small', 0.59], ['small', 'small', null], ['small', 'small', 0.6]]);
  assert.deepEqual([r.counts.abstained, r.counts.answered, r.coverage], [2, 1, 0.333]);
});

test('holdout items are never scored', () => {
  const r = run([['small', 'large'], ['small', 'large']], config(), HOLDOUT);
  assert.deepEqual([r.counts.holdout, r.counts.answered, r.counts.calls], [2, 0, 0]);
});

test('confusion matrix, accuracy and per-label precision are exact', () => {
  const r = run([['small', 'small'], ['small', 'medium'], ['medium', 'medium'], ['large', 'large'], ['large', 'medium']]);
  assert.deepEqual(r.confusion.small, { small: 1, medium: 1, large: 0 });
  assert.deepEqual(r.confusion.large, { small: 0, medium: 1, large: 1 });
  assert.equal(r.accuracy, 0.6);
  assert.deepEqual(r.precision, { small: 0.5, medium: 1, large: 0.5 });
  assert.deepEqual(r.predictedCount, { small: 2, medium: 1, large: 2 });
});

test('under-prediction (predicted easier than actual) is tracked for ordinal labels only', () => {
  assert.equal(run([['small', 'large'], ['small', 'small'], ['large', 'small'], ['medium', 'medium']]).underRate, 0.25);
  assert.equal(run([['small', 'large'], ['small', 'small']], config({ ordinal: false, maxUnderRate: undefined })).underRate, null);
});

test('too few scored outcomes give insufficient-data, never a promotion', () => {
  assert.equal(run([['small', 'small'], ['medium', 'medium'], ['large', 'large']]).verdict, 'insufficient-data');
});

test('negative net benefit reverts to off', () => {
  const r = run([['small', 'small'], ['small', 'large'], ['medium', 'large'], ['medium', 'medium'], ['large', 'small']]);
  assert.ok(r.netMinutesPerCall < 0);
  assert.equal(r.verdict, 'revert-to-off');
});

test('too many under-predictions revert even when net benefit is positive', () => {
  const rows = [['small', 'small'], ['small', 'small'], ['small', 'small'], ['small', 'small'], ['small', 'small'], ['small', 'small'], ['small', 'large'], ['small', 'medium']];
  const r = run(rows, config({ maxUnderRate: 0.1, economics: ECON }));
  assert.ok(r.netMinutesPerCall > 0);
  assert.equal(r.verdict, 'revert-to-off');
  assert.ok(r.reasons.some((x) => /under/.test(x)));
});

test('thresholds use raw values: 2/3 accuracy fails minAccuracy 0.667 although it displays as 0.667', () => {
  const rows = [['small', 'small'], ['small', 'small'], ['medium', 'medium'], ['medium', 'medium'], ['large', 'large'], ['large', 'large'], ['large', 'medium'], ['large', 'medium'], ['large', 'medium']];
  const r = run(rows, config({ minAccuracy: 0.667, maxUnderRate: 1, economics: ECON }));
  assert.equal(r.accuracy, 0.667);
  assert.equal(r.verdict, 'revert-to-off');
  assert.ok(r.reasons.some((x) => /minAccuracy/.test(x)));
});

test('per-label precision is enforced only for labels with enough predictions', () => {
  const good = [['small', 'small'], ['small', 'small'], ['small', 'small'], ['small', 'small'], ['small', 'small'], ['small', 'small']];
  const weak = run([...good, ['large', 'medium'], ['large', 'medium'], ['large', 'large']], config({ minAccuracy: 0.5, maxUnderRate: 1, minLabelPrecision: 0.6, minLabelSample: 3, economics: ECON }));
  assert.equal(weak.verdict, 'revert-to-off');
  assert.ok(weak.reasons.some((x) => /precision for 'large' 0.333/.test(x)));
  const thin = run([...good, ['large', 'large']], config({ minAccuracy: 0.5, minLabelPrecision: 0.6, minLabelSample: 3, economics: ECON }));
  assert.equal(thin.verdict, 'insufficient-data');
  assert.match(thin.reasons[0], /labels below minLabelSample: medium, large/);
  const unobserved = run([...good, ['large', 'large'], ['large', 'large'], ['large', 'large']], config({ minAccuracy: 0.5, minLabelPrecision: 0.6, minLabelSample: 3, economics: ECON }));
  assert.deepEqual([unobserved.predictedCount.medium, unobserved.verdict], [0, 'insufficient-data']);
  assert.match(unobserved.reasons[0], /labels below minLabelSample: medium$/);
});

test('a good settled shadow run is eligible for advisory only; advisory is the ceiling', () => {
  const r = run(EIGHT_HITS);
  assert.deepEqual([r.verdict, r.maxStage, r.complete, r.counts.calls], ['eligible-for-advisory', 'advisory', true, 8]);
});

test('pending outcomes are unscored but still cost a call, mark the run incomplete and withhold promotion', () => {
  const r = run([...EIGHT_HITS, ['small', null], ['large', null, 0.2]]);
  assert.deepEqual([r.counts.pending, r.counts.answered, r.counts.calls, r.complete], [2, 8, 10, false]);
  assert.equal(r.netMinutesPerCall, 7.9); // (8 × 10 − 10 calls × 0.1) / 10, not (80 − 0.8) / 8
  assert.equal(r.coverage, 1); // coverage is over settled calls only
  assert.equal(r.verdict, 'insufficient-data');
  assert.deepEqual(r.reasons, ['evidence incomplete: 2 pending outcome(s), 0 conflicting prediction(s), 0 conflicting outcome(s); promotion waits until they settle']);
});

test('pending call cost alone can turn net benefit negative and revert', () => {
  const pending = [['small', null], ['small', null], ['small', null], ['small', null]];
  const r = run([...EIGHT_HITS, ...pending], config({ economics: { savedMinPerHit: 1, reworkMinPerMiss: 1, costMinPerCall: 0.9 } }));
  assert.equal(r.netMinutesPerCall, -0.233); // (8 − 12 × 0.9) / 12
  assert.equal(r.verdict, 'revert-to-off');
});

test('identical duplicates count once; conflicting duplicates are excluded, still cost a call, and withhold promotion', () => {
  const [a, b, c] = SHADOW;
  const r = evaluate({
    config: config({ minSample: 1 }),
    predictions: [{ id: a, predicted: 'small', confidence: 0.9 }, { id: a, predicted: 'small', confidence: 0.9 }, { id: b, predicted: 'small', confidence: 0.9 }, { id: b, predicted: 'large', confidence: 0.9 }, { id: c, predicted: 'small', confidence: 0.9 }],
    outcomes: [{ id: a, actual: 'small' }, { id: a, actual: 'small' }, { id: b, actual: 'small' }, { id: c, actual: 'small' }, { id: c, actual: 'large' }],
  });
  assert.deepEqual([r.counts.duplicatePredictions, r.counts.conflictingPredictions, r.counts.duplicateOutcomes, r.counts.conflictingOutcomes], [1, 1, 1, 1]);
  assert.deepEqual([r.counts.predictions, r.counts.answered, r.counts.pending, r.counts.calls], [2, 1, 1, 3]);
  assert.deepEqual([r.complete, r.verdict], [false, 'insufficient-data']);
  assert.match(r.reasons[0], /1 pending outcome\(s\), 1 conflicting prediction\(s\), 1 conflicting outcome\(s\)/);
});

test('a conflicting prediction blocks promotion even when every settled call is correct', () => {
  const ids = SHADOW.slice(0, 9);
  const r = evaluate({
    config: config(),
    predictions: [...EIGHT_HITS.map(([p], i) => ({ id: ids[i], predicted: p, confidence: 0.9 })), { id: ids[8], predicted: 'small', confidence: 0.9 }, { id: ids[8], predicted: 'large', confidence: 0.9 }],
    outcomes: [...EIGHT_HITS.map(([, a], i) => ({ id: ids[i], actual: a })), { id: ids[8], actual: 'small' }],
  });
  assert.deepEqual([r.counts.answered, r.counts.calls, r.counts.conflictingPredictions, r.accuracy], [8, 9, 1, 1]);
  assert.equal(r.verdict, 'insufficient-data');
});
