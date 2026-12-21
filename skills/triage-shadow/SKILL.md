---
name: triage-shadow
description: Use when trialling a triage or routing classifier before trusting it; scores logged predictions against a holdout with review-gate guardrails.
compatibility: Requires Node.js 20+. The bundled script uses only Node built-ins, makes no network calls, and reads a local JSON experiment file. It never calls a classifier.
allowed-tools: Read Write Bash(node:*)
metadata:
  author: arous
  version: "1.0.0"
  tags: experiments, routing, evaluation
---

# Triage shadow experiment

## Purpose

Decide from evidence whether a routing classifier may move from off to shadow to advisory. Predictions are logged but not acted on; this skill scores them against outcomes known afterwards and returns a verdict. The ceiling is advisory: a person still makes every routing choice.

## When to use

- You want a model or heuristic to pre-label incoming work (for example small, medium, large) and need to know whether it helps.
- You already show advisory labels and need to check they do not make outcomes worse than an untouched holdout.
- Not for scoring free-form text, and never to merge or skip review gates.

## Prerequisites

Node.js 20 or newer. No packages, credentials, or network access. Hashing uses the built-in crypto module.

## Scripts

| Script | Input | Output |
|---|---|---|
| `scripts/shadow.mjs` | Experiment JSON path | JSON verdict, reasons, counts, confusion matrix, scores |

Exit codes: 0 evaluated, 1 blocked by a protected-gate violation, 2 invalid input or config.

## Experiment file

One JSON object with config, predictions, and outcomes; see [the example](assets/example-experiment.json).

| Config field | Meaning |
|---|---|
| labels, ordinal | Closed list of label names. ordinal is optional and must be true or false; when true, order labels from easiest to hardest |
| seed, holdoutPercent | Deterministic SHA-256 arm assignment; fix both before collecting data |
| abstainBelow | Predictions with lower or missing confidence abstain |
| minSample | Minimum scored predictions before any promotion |
| minAccuracy | Overall share of correct answered predictions |
| minLabelPrecision, minLabelSample | Optional per-label precision. When set, every label needs at least minLabelSample predictions (default minSample) before promotion; a label never predicted stays insufficient-data, never approved |
| maxUnderRate, impactTolerance | Pre-registered limits for under-prediction and advisory harm. maxUnderRate is rejected unless ordinal is true, because under-prediction needs ordered labels |
| economics | savedMinPerHit, reworkMinPerMiss, costMinPerCall in minutes, all non-negative |
| protectedGates, routes | Gate names no route may skip or merge, and per label the lists skipGates and mergeStages |
| stage | `shadow` or `advisory` |

Predictions need id, predicted, and confidence between 0 and 1. Outcomes need id and actual (the label assigned after the work finished), plus optional failed for post-merge failures or reopens. Assign actual with a rule written before the experiment, never from attributes the routing itself changes.

## Instructions

1. Write the config before collecting data and do not change thresholds afterwards.
2. Log predictions without showing them (stage shadow) and collect outcomes as items finish.
3. From this skill's directory run `node scripts/shadow.mjs experiment.json`.
4. Report the verdict, reasons, the complete flag, counts, confusion matrix, and the net-benefit formula (hits × saved − misses × rework − calls × cost) / calls, where calls counts every shadow-arm prediction, including pending ones and ids excluded as conflicting.

## Verdicts

| Verdict | Meaning |
|---|---|
| `blocked` | A route would skip or merge a protected gate. Fix the routes; no score is trusted |
| `insufficient-data` | Fewer scored predictions, labelled samples, or impact outcomes than required, or evidence still incomplete (pending outcomes or conflicting duplicates). Keep collecting or fix the logs |
| `revert-to-off` | Net benefit not positive, accuracy or a label precision below its minimum, too much under-prediction, or advisory failing more than holdout beyond tolerance |
| `eligible-for-advisory` | Shadow thresholds met; promotion still needs an explicit owner decision |
| `keep-advisory` | Advisory arm within tolerance of the holdout |

No verdict routes work automatically.

## Scoring rules

- Holdout predictions are never scored. Impact uses intention-to-treat over every unique id in predictions or outcomes, in its assigned arm, including holdout outcomes with no logged prediction. An id is known only when its outcome has a boolean failed flag; an id with no outcome, a missing or non-boolean failed flag, or conflicting duplicates is unresolved and reported per arm as treatedUnresolved and holdoutUnresolved.
- Labels outside the closed list, or confidence outside 0 to 1, are invalid. Missing or unknown outcomes are pending.
- Pending predictions are not scored, but they still count as calls and pay costMinPerCall. Coverage uses settled calls only (answered, abstained, invalid).
- complete is false while any shadow outcome is pending, any prediction or outcome id has conflicting duplicates, or (at stage advisory) any impact outcome is unresolved in either arm. An incomplete run can still revert to off, but never becomes eligible-for-advisory or keep-advisory.
- Verdict order: protected-gate block first; then, at stage advisory only, known harm (treated failure rate above holdout by more than impactTolerance, with at least minSample known outcomes in both arms) reverts to off ahead of every other check, even with no predictions, too few scored predictions, thin labels, failed scoring thresholds, or pending, unresolved or conflicting outcomes. After that come minSample on scored predictions, scoring thresholds, label samples, and completeness.
- Harm is never judged while either arm has fewer than minSample known outcomes. keep-advisory needs both arms at minSample, no harm beyond tolerance, and complete evidence; partial data never keeps advisory.
- Under-prediction (predicted easier than actual) is tracked separately because it sends hard work down a light path.
- Identical duplicate ids count once. Duplicates that disagree exclude that id entirely instead of picking a winner; a conflicting shadow-arm prediction still counts as a call.
- Thresholds compare raw values; only the reported numbers are rounded to three decimals.

## Examples

Command: `node scripts/shadow.mjs assets/example-experiment.json`. Output (abridged):

```json
{ "stage": "shadow", "maxStage": "advisory", "verdict": "insufficient-data",
  "reasons": ["evidence incomplete: 1 pending outcome(s), 0 conflicting prediction(s), 0 conflicting outcome(s); promotion waits until they settle"],
  "complete": false,
  "counts": { "predictions": 20, "holdout": 1, "shadow": 19, "answered": 16, "abstained": 1, "invalid": 1, "pending": 1, "calls": 19 },
  "accuracy": 0.813, "precision": { "small": 0.857, "medium": 0.8, "large": 0.75 },
  "predictedCount": { "small": 7, "medium": 5, "large": 4 },
  "coverage": 0.889, "underRate": 0.125, "netMinutesPerCall": 4.213 }
```

The synthetic example passes every threshold, but one shadow prediction has no outcome yet, so promotion is withheld. The pending call still costs its 0.05 minutes, which is why net per call is 4.213 over 19 calls rather than 4.45 over the 18 settled ones. Once that outcome is logged and the thresholds still hold, the verdict becomes eligible-for-advisory.

Adding a protected gate to a route's skipGates list makes the verdict blocked with exit 1, whatever the accuracy.

## Limitations

- Small samples give unstable rates; treat insufficient-data as final for that window.
- The script cannot detect a biased outcome labelling rule.
- A small holdout needs a long window before both impact arms reach minSample.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Exit 2 naming minPrecision | Rename it to minAccuracy, or use minLabelPrecision with minLabelSample |
| Exit 2 naming skipGates or mergeStages | Use a list of names, not a single string |
| Many conflicting duplicates | Fix the logging so each id gets one prediction and one outcome |
| Exit 2 naming maxUnderRate | Set ordinal to true for ordered labels, or remove maxUnderRate |
| insufficient-data with evidence incomplete | Wait for pending outcomes or resolve conflicting duplicates, then rerun |

## Regression check

Run `node --test tests/shadow.test.mjs tests/shadow-scoring.test.mjs tests/shadow-impact.test.mjs` from this skill's directory.
