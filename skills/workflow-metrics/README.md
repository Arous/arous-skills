# `workflow-metrics`

> Version: `1.0.0` · SSOT: [`SKILL.md`](SKILL.md) · Repository: [`arous-skills`](../../README.md)

Interval-based time, wait, rework, token, cost, and review-quality metrics per item, per group, and for unattributed usage, with measurement gaps kept visible.

| Item | Detail |
|---|---|
| Scripts | `scripts/metrics.mjs` (library + CLI) and `scripts/metrics-lib.mjs` (interval math, usage, Markdown), Node built-ins only |
| Input | JSON with segments, usage, and reviews lists ([example](assets/example-segments.json)) |
| Output | Markdown tables with warnings and footnotes, or `--json` |
| Exit codes | 0 ok · 2 invalid input |
| Tests | `tests/metrics.test.mjs` and `tests/metrics-cost.test.mjs` (23 cases, node:test, including in-process CLI entrypoint runs) |
| Agent metadata | `agents/openai.yaml` (optional display name and default prompt for hosts that read it) |

## Quick start

```sh
cd skills/workflow-metrics
node scripts/metrics.mjs assets/example-segments.json
node scripts/metrics.mjs assets/example-segments.json --json
node --test tests/metrics.test.mjs tests/metrics-cost.test.mjs
```

Output for the synthetic example (tables only):

```text
| item | group | span min | active min | worker min | wait on-path | wait parallel¹ | rework | tokens | measured | estimated | unpriced tokens | complete |
| W-1 | req-9 | 90 | 86 | 82 | 4 | 0 | 26% | 1112600 | USD 0.11 | USD 0.42 | 1071000 | partial |
| W-2 | req-9 | 62 | 62 | 57 | 5 | 20 | 0% | 91400 | USD 0.05 | unknown | 86000 | partial |

| group | items | span min | active min | worker min | tokens | measured | estimated | unpriced tokens | complete |
| req-9 | W-1, W-2 | 90 | 89 | 139 | 1204000 | USD 0.16 | USD 0.42 | 1157000 | partial |

Unattributed usage: 1 rows, 15900 tokens (not spread across items).

| unattributed rows | tokens | measured | estimated | unpriced tokens |
| 1 | 15900 | unknown | unknown | 15900 |
```

The group worker time (139 min) exceeds its elapsed time (90 min) because the two items ran in parallel. Rows are partial because most tokens have no price.

## Key formulas

| Measure | Formula |
|---|---|
| Elapsed (activeMin) | Length of the union of intervals; null when nothing is timed |
| Worker time | Sum of work and review durations |
| Wait split | Union of wait, gate and queue time, split by overlap with same-item work into parallel and onPath (a time calculation, not causal proof) |
| Rework | Reviews with round above 1 plus segments flagged rework |
| Cost | measuredUsd, estimatedUsd, unknownTokens, unpricedRows; never summed, USD rounded once at output |
| costComplete | Usage rows exist, every row priced, every work or review segment linked to a session this item owns that has rows |
| Session owner | Earliest validly timed segment; sessions linked only to untimed segments stay unattributed |

## Limitations

- Accuracy depends on the interval export; missing timestamps or lost links cannot be recovered.
- Stage roles are whatever the input says.
- It does not price tokens. Supply costUsd with an honest costBasis.

## Version History

| Version | Date | Changes |
|---|---|---|
| `1.0.0` | 2026-12-21 | Initial release: union vs sum timing, wait split over merged waits, rework, session ownership by valid time only (untimed-only sessions stay unattributed), stable row dedupe, unrounded cost columns with strict completeness, null for unknown time, quality rounds, Markdown unattributed cost columns, CLI. |
