# `triage-shadow`

> Version: `1.0.0` · SSOT: [`SKILL.md`](SKILL.md) · Repository: [`arous-skills`](../../README.md)

Pre-registered shadow evaluation for a closed-label triage or routing classifier: deterministic holdout, abstention, confusion matrix, accuracy and per-label precision, under-prediction rate, net time benefit, and a hard block on routes that would skip or merge protected review gates.

| Item | Detail |
|---|---|
| Script | `scripts/shadow.mjs` (library + CLI, Node built-ins only) |
| Input | JSON with config, predictions, and outcomes ([example](assets/example-experiment.json)) |
| Output | JSON verdict with reasons and scores |
| Exit codes | 0 evaluated · 1 blocked by a protected-gate violation · 2 invalid input or config |
| Tests | `tests/shadow.test.mjs`, `tests/shadow-scoring.test.mjs` and `tests/shadow-impact.test.mjs` (35 cases, node:test, including in-process CLI entrypoint runs) |
| Agent metadata | `agents/openai.yaml` (optional display name and default prompt for hosts that read it) |

## Quick start

```sh
cd skills/triage-shadow
node scripts/shadow.mjs assets/example-experiment.json
node --test tests/shadow.test.mjs tests/shadow-scoring.test.mjs tests/shadow-impact.test.mjs
```

Result for the synthetic example (confusion matrix and duplicate counters omitted):

```json
{
  "stage": "shadow", "maxStage": "advisory", "verdict": "insufficient-data",
  "reasons": ["evidence incomplete: 1 pending outcome(s), 0 conflicting prediction(s), 0 conflicting outcome(s); promotion waits until they settle"],
  "complete": false,
  "counts": { "predictions": 20, "holdout": 1, "shadow": 19, "answered": 16,
              "abstained": 1, "invalid": 1, "pending": 1, "calls": 19 },
  "accuracy": 0.813, "precision": { "small": 0.857, "medium": 0.8, "large": 0.75 },
  "predictedCount": { "small": 7, "medium": 5, "large": 4 },
  "coverage": 0.889, "underRate": 0.125, "netMinutesPerCall": 4.213
}
```

Every threshold passes, but one shadow outcome is still pending, so promotion is withheld. The pending call still pays its cost in netMinutesPerCall.

Adding a protected gate to a route's skipGates list makes the verdict blocked with exit code 1, whatever the accuracy.

## Stage ladder

```text
off ──► shadow (log only) ──► advisory (shown, person decides)   ✕ no automatic routing
             (promotion waits while outcomes are pending or duplicates conflict)
  ▲            │                      │
  └────────────┴── revert-to-off ◄────┘  (net ≤ 0, low accuracy or label precision, under-prediction, worse than holdout)
  advisory: known harm with minSample known outcomes in both arms reverts first, before any other check
```

## Limitations

- Small samples give unstable rates; set minSample and minLabelSample before collecting data.
- Outcome labels need a fixed rule written before the experiment; the script cannot detect a biased rule.
- With a small holdout, advisory impact checks need a long window to reach minSample in both arms.

## Version History

| Version | Date | Changes |
|---|---|---|
| `1.0.0` | 2026-12-21 | Initial release: holdout assignment, strict config and input validation, raw-value thresholds, minAccuracy and per-label precision, conflict-excluding dedupe, pending and conflicting evidence still costed and blocking promotion, ordinal-only maxUnderRate, intention-to-treat impact check over all prediction and outcome ids with unresolved failure flags blocking keep-advisory and known harm reverting ahead of every other check, protected-gate guardrail, CLI. |
