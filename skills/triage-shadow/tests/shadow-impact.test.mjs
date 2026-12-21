import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignArm, evaluate } from '../scripts/shadow.mjs';

// Static ids whose arm under seed exp-1 / holdoutPercent 20 is pinned by the first test.
const SHADOW = ['case-0', 'case-1', 'case-3', 'case-4', 'case-5', 'case-7'];
const HOLDOUT = ['case-2', 'case-6', 'case-11', 'case-18'];
const config = (extra = {}) => ({
  labels: ['small', 'medium', 'large'], ordinal: true, abstainBelow: 0.6, seed: 'exp-1', holdoutPercent: 20,
  minSample: 3, minAccuracy: 0.7, maxUnderRate: 0.25,
  economics: { savedMinPerHit: 10, reworkMinPerMiss: 25, costMinPerCall: 0.1 },
  protectedGates: ['required-review', 'owner-approval'],
  routes: { small: {}, medium: {}, large: {} },
  stage: 'advisory', impactTolerance: 0.05, ...extra,
});
const HARM = 'treated failure rate exceeds holdout by 1';
const outcome = (id, failed, actual = 'small') => ({ id, actual, failed });
const harmOutcomes = [...SHADOW.slice(0, 3).map((id) => outcome(id, true)), ...HOLDOUT.slice(0, 3).map((id) => outcome(id, false))];
const predict = (ids, predicted = 'small') => ids.map((id) => ({ id, predicted, confidence: 0.9 }));

test('static fixture ids sit in the arm they claim', () => {
  assert.ok(SHADOW.every((id) => assignArm(id, config()) === 'shadow'));
  assert.ok(HOLDOUT.every((id) => assignArm(id, config()) === 'holdout'));
});

test('known harm reverts even when no prediction was logged at all', () => {
  const r = evaluate({ config: config(), predictions: [], outcomes: harmOutcomes });
  assert.deepEqual([r.counts.answered, r.impact.treatedN, r.impact.holdoutN, r.verdict], [0, 3, 3, 'revert-to-off']);
  assert.deepEqual(r.reasons, [HARM]);
});

test('known harm takes precedence over thin labels and failed scoring thresholds', () => {
  const thin = evaluate({ config: config({ minLabelPrecision: 0.6, minLabelSample: 3 }), predictions: predict(SHADOW.slice(0, 3)), outcomes: harmOutcomes });
  assert.deepEqual([thin.verdict, thin.reasons], ['revert-to-off', [HARM]]);
  const wrong = evaluate({ config: config(), predictions: predict(SHADOW.slice(0, 3), 'large'), outcomes: harmOutcomes });
  assert.equal(wrong.accuracy, 0);
  assert.deepEqual([wrong.verdict, wrong.reasons], ['revert-to-off', [HARM]]);
});

test('known harm reverts while other outcomes are pending, unresolved or conflicting', () => {
  const r = evaluate({
    config: config(),
    predictions: predict(SHADOW.slice(0, 5)),
    outcomes: [...harmOutcomes, outcome('case-18', undefined), outcome('case-4', true), outcome('case-4', false)],
  });
  assert.deepEqual([r.counts.pending, r.counts.conflictingOutcomes, r.impact.treatedUnresolved, r.impact.holdoutUnresolved, r.complete], [2, 1, 2, 1, false]);
  assert.deepEqual([r.verdict, r.reasons], ['revert-to-off', [HARM]]);
});

test('harm is not judged below minSample known outcomes per arm, and thin impact never keeps advisory', () => {
  const thinTreated = evaluate({ config: config(), predictions: [], outcomes: [outcome('case-0', true), outcome('case-1', true), ...HOLDOUT.slice(0, 3).map((id) => outcome(id, false))] });
  assert.deepEqual([thinTreated.impact.treatedN, thinTreated.verdict], [2, 'insufficient-data']);
  const scored = predict(SHADOW.slice(0, 3));
  const thinHoldout = evaluate({ config: config(), predictions: scored, outcomes: [...SHADOW.slice(0, 3).map((id) => outcome(id, true)), outcome('case-2', false), outcome('case-6', false)] });
  assert.deepEqual([thinHoldout.impact.holdoutN, thinHoldout.verdict, thinHoldout.reasons], [2, 'insufficient-data', ['impact arms below minSample (treated 3, holdout 2)']]);
});

test('partial data never affirmatively keeps advisory, and harm within tolerance is not a revert', () => {
  const settled = [...SHADOW.slice(0, 3).map((id) => outcome(id, false)), ...HOLDOUT.slice(0, 3).map((id) => outcome(id, false))];
  const partial = evaluate({ config: config(), predictions: predict(SHADOW.slice(0, 4)), outcomes: settled });
  assert.deepEqual([partial.counts.pending, partial.complete, partial.verdict], [1, false, 'insufficient-data']);
  const unlabeled = evaluate({ config: config(), predictions: predict(SHADOW.slice(0, 3)), outcomes: [...settled, outcome('case-11', undefined)] });
  assert.deepEqual([unlabeled.impact.holdoutUnresolved, unlabeled.verdict], [1, 'insufficient-data']);
  const full = evaluate({ config: config(), predictions: predict(SHADOW.slice(0, 3)), outcomes: settled });
  assert.deepEqual([full.complete, full.verdict], [true, 'keep-advisory']);
  const tolerated = evaluate({ config: config({ impactTolerance: 1 }), predictions: [], outcomes: harmOutcomes });
  assert.equal(tolerated.verdict, 'insufficient-data');
});
