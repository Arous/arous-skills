---
name: workflow-metrics
description: Use when measuring where time and money went in a multi-stage or parallel workflow, keeping unknown cost and time visible instead of zero.
compatibility: Requires Node.js 20+. The bundled scripts use only Node built-ins, make no network calls, and read a local JSON file of segments and usage rows.
allowed-tools: Read Write Bash(node:*)
metadata:
  author: arous
  version: "1.0.0"
  tags: metrics, cost, workflow
---

# Workflow metrics

## Purpose

Compute honest time, wait, rework, token, and cost figures per item, per group, and for unattributed usage from interval records. Unknown values stay unknown instead of becoming zero, different cost bases are never added together, and every partial figure is flagged.

## When to use

- Reporting how long an item or a batch of parallel items took and where the time went.
- Checking whether a target such as ten times faster or half the cost is measurable from the data you have.
- Not for live status (use workflow-brief) or for evaluating a classifier (use triage-shadow).

## Prerequisites

Node.js 20 or newer. No packages, credentials, or network access.

## Scripts

| Script | Input | Output |
|---|---|---|
| `scripts/metrics.mjs` | Input JSON path, optional `--json` | Markdown tables with warnings and footnotes, or JSON |
| `scripts/metrics-lib.mjs` | Imported by the CLI | Interval math, usage accumulation, quality rounds, Markdown |

Exit codes: 0 success, 2 invalid input or usage.

## Input

One JSON object with three lists; see [the example](assets/example-segments.json).

| List | Fields |
|---|---|
| segments | item and kind required (`work`, `review`, `wait`, `gate`, `queue`); id, group, stage, start, end, round (reviews), rework true (fix passes), sessionId |
| usage | sessionId; rowId for dedupe; inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens; costUsd with costBasis `measured`, `estimated`, or `unknown` |
| reviews | item, round, verdict, thresholdVersion, findings (critical, high, medium, low) |

Label each segment from a structured source such as a task type or stage field. If you infer a stage from prose, say so in your report.

## Instructions

1. Export segments and usage rows from your own records into the input file.
2. From this skill's directory run `node scripts/metrics.mjs segments.json`, or add `--json` for every field.
3. Report the tables with every warning and footnote. Call out rows whose complete column says `partial`.
4. On exit 2, fix the export; do not drop rows silently to make it pass.

## Definitions

- spanMin is last end minus first start; activeMin is the union of intervals; idleMin is span minus active; workerMin sums work and review durations, so it can exceed elapsed time when work runs in parallel.
- waitMin takes the union of all wait, gate, and queue intervals, so overlapping waits are not double counted, and splits it by overlap with work or review in the same item into onPath and parallel. This is a time calculation only: overlap does not prove a wait caused no delay, and no overlap does not prove it did. byKind still sums each kind on its own.
- reworkMin counts reviews with round above 1 plus segments flagged rework. The first required review is not rework.
- Groups use the union across member items for span and active time and add up worker time, tokens, and cost.
- Cost columns measuredUsd, estimatedUsd, unknownTokens and unpricedRows are separate and have no total. USD is summed unrounded and rounded once at output, so sub-micro costs survive.

## Completeness rules

- timeComplete is false when any segment lacks a valid interval. A kind, stage, item, or group whose segments are all untimed reports null (rendered `unknown`), never zero.
- costComplete is true only when the item has usage rows, every row is priced, and every work or review segment links to a session that this item owns and that has rows. A segment without a sessionId never matches rows without one, and a shared session pays only its owning item, so the other item stays incomplete. No usage or unpriced rows with zero tokens also make it false. A group is cost-complete only if all its items are.

## Dedupe and attribution rules

- Each session is counted once, for the earliest validly timed segment. Segments with a missing or invalid interval are excluded from ownership entirely; extra links raise `shared-session`. A session linked only to such segments has no owner: its usage stays unattributed and raises `untimed-session`.
- Row ids compare as strings, so 1 and "1" are the same row. Identical repeats raise `duplicate-row`; repeats with different content keep the first and raise `conflicting-duplicate-row`; rows without rowId cannot be deduplicated and raise `unkeyed-rows`.
- Duplicate segment ids are dropped with `duplicate-segment`. Usage whose session links to no segment goes to the unattributed bucket and is never spread across items.
- Review rounds with different threshold versions raise `threshold-mismatch`; compare quality only within one version.

## Examples

Input: [assets/example-segments.json](assets/example-segments.json). Command: `node scripts/metrics.mjs assets/example-segments.json`. Output tables:

```text
| W-1 | req-9 | 90 | 86 | 82 | 4 | 0 | 26% | 1112600 | USD 0.11 | USD 0.42 | 1071000 | partial |
| W-2 | req-9 | 62 | 62 | 57 | 5 | 20 | 0% | 91400 | USD 0.05 | unknown | 86000 | partial |
| req-9 | W-1, W-2 | 90 | 89 | 139 | 1204000 | USD 0.16 | USD 0.42 | 1157000 | partial |
Unattributed usage: 1 rows, 15900 tokens (not spread across items).
| 1 | 15900 | unknown | unknown | 15900 |
```

The group worker time (139 min) exceeds its elapsed time (90 min) because the items ran in parallel. Rows are partial because most tokens have no price. The unattributed table keeps measured, estimated and unpriced tokens in separate columns: `unknown` means no rows of that basis, while `USD 0` is an explicit zero cost.

## Limitations

- Accuracy depends on the export; missing timestamps or lost links cannot be recovered.
- Stage roles are whatever the input says.
- The script does not price tokens; supply costUsd with an honest costBasis.
- Clock skew between sources can create false overlaps; use one clock where possible.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Exit 2 naming a segment | Add the missing item or use a supported kind |
| Everything partial | Link work and review segments to sessions and price the usage rows |
| `group-conflict` warning | An item's segments disagree on group; the first is kept |

## Regression check

Run `node --test tests/metrics.test.mjs tests/metrics-cost.test.mjs` from this skill's directory.
