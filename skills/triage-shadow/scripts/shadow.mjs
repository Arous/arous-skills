#!/usr/bin/env node
// Score a closed-label routing classifier in shadow mode against a deterministic holdout. Node builtins only.
// The highest stage this tool can ever recommend is "advisory"; it never routes or skips work by itself.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const MAX_STAGE = 'advisory';
const raw = (a, b) => (b ? a / b : null); // decisions use raw ratios; only reported values are rounded
const round3 = (v) => (v === null ? null : Math.round(v * 1000) / 1000);
const isUnit = (v) => typeof v === 'number' && v >= 0 && v <= 1;
const isName = (v) => typeof v === 'string' && v.trim() !== '';
const isNameList = (v) => Array.isArray(v) && v.every(isName);
const GATE_ERROR = /would skip or merge protected gate/;

export function assignArm(id, { seed, holdoutPercent }) {
  const bucket = parseInt(createHash('sha256').update(`${seed}:${id}`).digest('hex').slice(0, 8), 16) / 0x100000000;
  return bucket * 100 < holdoutPercent ? 'holdout' : 'shadow';
}

export function validateConfig(c) {
  const errors = [];
  const labels = Array.isArray(c?.labels) ? c.labels : [];
  if (!labels.length || !isNameList(labels) || new Set(labels).size !== labels.length) errors.push('labels must be a non-empty list of unique strings');
  if (!isNameList(c?.protectedGates) || new Set(c.protectedGates).size !== c.protectedGates.length) errors.push('protectedGates must be a list of unique gate names (use [] only when no gate is protected)');
  const gates = new Set(isNameList(c?.protectedGates) ? c.protectedGates : []);
  if (c?.routes !== undefined && (typeof c.routes !== 'object' || c.routes === null || Array.isArray(c.routes))) errors.push('routes must be an object keyed by label');
  for (const [label, route] of Object.entries(c?.routes ?? {})) {
    if (!labels.includes(label)) errors.push(`route '${label}' is not a label`);
    for (const field of ['skipGates', 'mergeStages']) {
      const list = route?.[field] ?? [];
      if (!isNameList(list)) { errors.push(`route '${label}' ${field} must be a list of names`); continue; }
      for (const gate of list) if (gates.has(gate)) errors.push(`route '${label}' would skip or merge protected gate '${gate}'`);
    }
  }
  if (!isName(c?.seed)) errors.push('seed must be a non-empty string');
  if (!(typeof c?.holdoutPercent === 'number' && c.holdoutPercent > 0 && c.holdoutPercent < 100)) errors.push('holdoutPercent must be a number between 0 and 100 (exclusive)');
  if (c?.minPrecision !== undefined) errors.push('minPrecision is ambiguous; use minAccuracy (overall) and/or minLabelPrecision with minLabelSample (per label)');
  for (const k of ['abstainBelow', 'minAccuracy', 'minLabelPrecision', 'maxUnderRate', 'impactTolerance']) if (c?.[k] !== undefined && !isUnit(c[k])) errors.push(`${k} must be between 0 and 1`);
  for (const k of ['minSample', 'minLabelSample']) if ((k === 'minSample' || c?.[k] !== undefined) && !(Number.isInteger(c?.[k]) && c[k] > 0)) errors.push(`${k} must be a positive integer`);
  for (const k of ['savedMinPerHit', 'reworkMinPerMiss', 'costMinPerCall']) if (!(Number.isFinite(c?.economics?.[k]) && c.economics[k] >= 0)) errors.push(`economics.${k} must be a non-negative number`);
  if (c?.ordinal !== undefined && typeof c.ordinal !== 'boolean') errors.push('ordinal must be true or false');
  if (c?.maxUnderRate !== undefined && c?.ordinal !== true) errors.push('maxUnderRate needs ordinal: true (under-prediction is only defined for ordered labels)');
  if (!['shadow', 'advisory'].includes(c?.stage ?? 'shadow')) errors.push(`stage must be shadow or advisory (never beyond ${MAX_STAGE})`);
  return errors;
}

// One record per id, keeping only the listed fields. Identical repeats are dropped;
// conflicting repeats exclude the id instead of picking a winner.
function dedupe(rows, name, fields) {
  const byId = new Map();
  const conflicted = new Set();
  let duplicates = 0;
  rows.forEach((r, i) => {
    if (!isName(r?.id)) throw new Error(`${name}[${i}] needs a non-empty string id`);
    const record = Object.fromEntries(fields.map((f) => [f, r[f] ?? null]));
    const body = JSON.stringify(record);
    if (!byId.has(r.id)) byId.set(r.id, { body, record });
    else if (byId.get(r.id).body === body) duplicates += 1;
    else conflicted.add(r.id);
  });
  for (const id of conflicted) byId.delete(id);
  return { records: new Map([...byId].map(([id, v]) => [id, v.record])), duplicates, conflicted };
}

function score(cfg, preds, outs, counts) {
  const { labels } = cfg;
  const confusion = Object.fromEntries(labels.map((p) => [p, Object.fromEntries(labels.map((a) => [a, 0]))]));
  let hits = 0; let under = 0;
  for (const [id, p] of preds) {
    const arm = assignArm(id, cfg);
    counts.predictions += 1;
    counts[arm] += 1;
    if (arm === 'holdout') continue;
    const actual = outs.get(id)?.actual;
    if (!labels.includes(actual)) { counts.pending += 1; continue; }
    const conf = p.confidence;
    if (!labels.includes(p.predicted) || (conf !== undefined && conf !== null && !isUnit(conf))) { counts.invalid += 1; continue; }
    if (conf === undefined || conf === null || conf < (cfg.abstainBelow ?? 0)) { counts.abstained += 1; continue; }
    counts.answered += 1;
    confusion[p.predicted][actual] += 1;
    if (p.predicted === actual) hits += 1;
    if (cfg.ordinal && labels.indexOf(p.predicted) < labels.indexOf(actual)) under += 1;
  }
  return { confusion, hits, under };
}

// Intention-to-treat over every unique id seen in predictions or outcomes (conflicting ones included), in its assigned arm.
// An id counts as known only with a boolean failed flag; no outcome, a missing or non-boolean flag, or a conflict leaves it unresolved.
function impact(cfg, ids, outs) {
  const armStats = (name) => {
    const armIds = ids.filter((id) => assignArm(id, cfg) === name);
    const known = armIds.filter((id) => typeof outs.get(id)?.failed === 'boolean');
    return { n: known.length, unresolved: armIds.length - known.length, rate: raw(known.filter((id) => outs.get(id).failed).length, known.length) };
  };
  const t = armStats('shadow');
  const h = armStats('holdout');
  return {
    treatedN: t.n, holdoutN: h.n, treatedUnresolved: t.unresolved, holdoutUnresolved: h.unresolved,
    treatedFailureRate: t.rate, holdoutFailureRate: h.rate, delta: t.rate === null || h.rate === null ? null : t.rate - h.rate,
  };
}

export function evaluate({ config: cfg, predictions = [], outcomes = [] }) {
  const errors = validateConfig(cfg);
  const gateErrors = errors.filter((e) => GATE_ERROR.test(e));
  if (errors.length > gateErrors.length) throw new Error(errors.filter((e) => !GATE_ERROR.test(e)).join('; '));
  const counts = { predictions: 0, holdout: 0, shadow: 0, answered: 0, abstained: 0, invalid: 0, pending: 0, calls: 0, duplicatePredictions: 0, conflictingPredictions: 0, duplicateOutcomes: 0, conflictingOutcomes: 0 };
  const predDedupe = dedupe(predictions, 'predictions', ['predicted', 'confidence']);
  const outDedupe = dedupe(outcomes, 'outcomes', ['actual', 'failed']);
  Object.assign(counts, { duplicatePredictions: predDedupe.duplicates, conflictingPredictions: predDedupe.conflicted.size, duplicateOutcomes: outDedupe.duplicates, conflictingOutcomes: outDedupe.conflicted.size });
  const preds = predDedupe.records;
  const outs = outDedupe.records;
  const { confusion, hits, under } = score(cfg, preds, outs, counts);
  const { answered, abstained, invalid, pending } = counts;
  // Every shadow-arm prediction cost a call, including pending ones and ids excluded for conflicting duplicates.
  const conflictedCalls = [...predDedupe.conflicted].filter((id) => assignArm(id, cfg) === 'shadow').length;
  const settled = answered + abstained + invalid;
  const calls = settled + pending + conflictedCalls;
  counts.calls = calls;
  const e = cfg.economics;
  const m = {
    accuracy: raw(hits, answered),
    coverage: raw(answered, settled),
    underRate: cfg.ordinal ? raw(under, answered) : null,
    net: calls ? (hits * e.savedMinPerHit - (answered - hits) * e.reworkMinPerMiss - calls * e.costMinPerCall) / calls : null,
  };
  const allIds = [...new Set([...preds.keys(), ...predDedupe.conflicted, ...outs.keys(), ...outDedupe.conflicted])];
  const imp = (cfg.stage ?? 'shadow') === 'advisory' ? impact(cfg, allIds, outs) : undefined;
  const unresolvedImpact = imp ? imp.treatedUnresolved + imp.holdoutUnresolved : 0;
  const complete = pending === 0 && counts.conflictingPredictions === 0 && counts.conflictingOutcomes === 0 && unresolvedImpact === 0;
  const predictedCount = Object.fromEntries(cfg.labels.map((l) => [l, Object.values(confusion[l]).reduce((s, v) => s + v, 0)]));
  const precision = Object.fromEntries(cfg.labels.map((l) => [l, raw(confusion[l][l], predictedCount[l])]));
  const result = {
    stage: cfg.stage ?? 'shadow', maxStage: MAX_STAGE, verdict: null, reasons: [], complete, counts, confusion,
    accuracy: round3(m.accuracy), precision: Object.fromEntries(Object.entries(precision).map(([k, v]) => [k, round3(v)])), predictedCount,
    coverage: round3(m.coverage), underRate: round3(m.underRate), netMinutesPerCall: round3(m.net),
    ...(imp ? { impact: { ...imp, treatedFailureRate: round3(imp.treatedFailureRate), holdoutFailureRate: round3(imp.holdoutFailureRate), delta: round3(imp.delta) } } : {}),
  };
  const decide = (verdict, ...reasons) => Object.assign(result, { verdict, reasons });
  if (gateErrors.length) return decide('blocked', ...gateErrors);
  // Advisory only: once both arms have minSample known outcomes, known harm beyond tolerance reverts before any
  // scoring, sample, label or completeness check, even with no predictions and other outcomes unresolved.
  const enough = imp !== undefined && imp.treatedN >= cfg.minSample && imp.holdoutN >= cfg.minSample;
  if (enough && imp.delta > (cfg.impactTolerance ?? 0)) return decide('revert-to-off', `treated failure rate exceeds holdout by ${result.impact.delta}`);
  if (answered < cfg.minSample) return decide('insufficient-data', `answered ${answered} < minSample ${cfg.minSample}`);
  const thin = cfg.minLabelPrecision === undefined ? [] : cfg.labels.filter((l) => predictedCount[l] < (cfg.minLabelSample ?? cfg.minSample)); // unobserved labels are never approved
  const reasons = [];
  if (m.net <= 0) reasons.push(`net minutes per call ${result.netMinutesPerCall} <= 0`);
  if (cfg.minAccuracy !== undefined && m.accuracy < cfg.minAccuracy) reasons.push(`accuracy ${result.accuracy} < minAccuracy ${cfg.minAccuracy}`);
  if (cfg.minLabelPrecision !== undefined) {
    for (const l of cfg.labels) if (!thin.includes(l) && precision[l] !== null && precision[l] < cfg.minLabelPrecision) reasons.push(`precision for '${l}' ${result.precision[l]} < minLabelPrecision ${cfg.minLabelPrecision}`);
  }
  if (cfg.maxUnderRate !== undefined && m.underRate !== null && m.underRate > cfg.maxUnderRate) reasons.push(`under-prediction rate ${result.underRate} > maxUnderRate ${cfg.maxUnderRate}`);
  if (reasons.length) return decide('revert-to-off', ...reasons);
  if (thin.length) return decide('insufficient-data', `labels below minLabelSample: ${thin.join(', ')}`);
  const unresolvedText = imp ? `; impact outcomes unresolved: treated ${imp.treatedUnresolved}, holdout ${imp.holdoutUnresolved}` : '';
  const incomplete = `evidence incomplete: ${pending} pending outcome(s), ${counts.conflictingPredictions} conflicting prediction(s), ${counts.conflictingOutcomes} conflicting outcome(s)${unresolvedText}; promotion waits until they settle`;
  if (result.stage === 'shadow') return complete ? decide('eligible-for-advisory', 'shadow thresholds met; promotion to advisory still needs an explicit owner decision') : decide('insufficient-data', incomplete);
  // Partial data never keeps advisory.
  if (!complete) return decide('insufficient-data', incomplete);
  if (!enough) return decide('insufficient-data', `impact arms below minSample (treated ${imp.treatedN}, holdout ${imp.holdoutN})`);
  return decide('keep-advisory', 'advisory arm is within impact tolerance of the holdout');
}

export function main(argv, io = { out: (s) => process.stdout.write(s), err: (s) => process.stderr.write(s) }) {
  const file = argv.find((a) => !a.startsWith('--'));
  if (!file) { io.err('usage: shadow.mjs <experiment.json>   # { config, predictions, outcomes }\n'); return 2; }
  let result;
  try { result = evaluate(JSON.parse(readFileSync(file, 'utf8'))); } catch (error) { io.err(`shadow: ${file}: ${error.message}\n`); return 2; }
  io.out(`${JSON.stringify(result, null, 2)}\n`);
  return result.verdict === 'blocked' ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
