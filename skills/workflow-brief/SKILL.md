---
name: workflow-brief
description: Use when asked for one short status across several parallel work items, tickets, agent tasks, or PRs, with next action and exceptions.
compatibility: Requires Node.js 20+. The bundled scripts use only Node built-ins, make no network calls, and read a local JSON snapshot.
allowed-tools: Read Write Bash(node:*)
metadata:
  author: arous
  version: "1.0.0"
  tags: status, reporting, workflow
---

# Workflow brief

## Purpose

Turn a snapshot of many in-flight items into a brief a person can read in about a minute: verdict first, done and total per group, how items relate, the one next action, and every exception that needs attention. Rendering is read-only and deterministic.

## When to use

- Several items came from one request and the owner wants one combined status.
- A status message is too long, lacks a next action, or hides open work elsewhere.
- Not for historical time or cost analysis (use workflow-metrics) or for recalling past decisions (use decision-recall).

## Prerequisites

Node.js 20 or newer. No packages, credentials, or network access.

## Scripts

| Script | Input | Output |
|---|---|---|
| `scripts/brief.mjs` | Snapshot JSON path, optional `--json` and `--max-bytes N` | Text brief on stdout, or JSON |
| `scripts/brief-text.mjs` | Imported by the CLI | Text cleaning and the byte-budget renderer |

Exit codes: 0 success, 1 mandatory content does not fit the byte budget, 2 invalid input or usage.

## Input

A JSON object with `asOf` (ISO time of the snapshot, required) and an `items` list. Gather it from your tracker or agent runtime; never invent values the source does not provide. Per item:

| Field | Meaning |
|---|---|
| id (required) | Unique string id |
| status (required) | `queued`, `in_progress`, `needs_decision`, `blocked`, `done`, or `canceled`. Anything else is reported and treated as open |
| group | Explicit request or batch key. Missing or blank means ungrouped |
| origin | `automation` items are never grouped with human requests |
| dependsOn | List of prerequisite ids, declared explicitly |
| scope | Object whose allow list holds the path prefixes the item may touch |
| updatedAt, source, links, next, decision, reopened, title | Freshness, origin reference, URLs, next step, pending question, reopen flag, label |

Optional top-level `staleAfterMinutes` (default 1440) and `maxBytes` (integer 160 to 1000000, default 1536). See [the example snapshot](assets/example-snapshot.json).

## Instructions

1. Build the snapshot from source records and save it, using the source timestamp as `asOf`.
2. From this skill's directory run `node scripts/brief.mjs snapshot.json`. Add `--json` for structured output or `--max-bytes 1024` for a tighter budget.
3. Deliver the text as is: headline first, body lines, `Next:`, `Totals:`, then `Details:`.
4. If the verdict is `action-needed`, point the reader to where the decision is answered. Never answer or approve on their behalf.
5. On exit 1, either raise the budget or report that the brief cannot fit; do not trim the decision yourself.

## Output format

- Verdicts: `action-needed`, `in-progress`, `partial` (finished with cancellations), `canceled` (everything canceled), `all-done`, `idle`. Only an all-done snapshot is called done.
- Headline at most 60 code points; body at most 5 lines with `+N more groups`; next action at most 160 code points.
- Every field is cleaned: newlines and control characters collapse to spaces and URLs above `Details:` become `[link]`, so input text cannot add lines or fake a totals line.
- The byte budget counts UTF-8 bytes. Links are dropped first, then other details, then the body. Decision and blocked lines are never dropped; if they still do not fit, the CLI exits 1 with an explicit message.

## Relation rules

- Grouping only from explicit keys. Ungrouped and automation items get a null key, so an item id never collides with a group name.
- Same request is not dependency. `after` comes only from dependsOn and reads "B runs after A". `independent-scope` needs non-overlapping allow prefixes on both items. Everything else is `undeclared`; free-text notes are never parsed.
- Dependency cycles, including self-dependency and items waiting behind a cycle, are reported as `dependency-cycle`; unknown targets as `missing-dependency`.
- Pairwise scope checks run only for groups of up to 25 items; larger groups report `not-evaluated` instead of quadratic output.

## Examples

Input: [assets/example-snapshot.json](assets/example-snapshot.json). Command: `node scripts/brief.mjs assets/example-snapshot.json`. Output:

```text
Action needed: 1 item(s) — T-102
[req-7] 1/2 in-progress
T-103 in_progress: Nightly dependency audit
T-104 in_progress: Update onboarding copy → next: copy review
Next: Answer T-102: Choose 429 retry window
Totals: open 3 · awaiting decision 1 · as of 2026-03-02T10:00:00Z
Details:
- decision (1): T-102 — waiting for your decision
- stale (1): T-104 — no update within 120 min (or no update time)
- relation: T-101 independent-scope T-102
- T-101: https://tracker.example.test/T-101
- T-102: https://tracker.example.test/T-102
- T-104: https://forms.example.test/req/42
```

## Limitations

- Renders only what the snapshot says; it does not query trackers, so freshness is the caller's job.
- Duplicate detection compares normalized source strings only.
- Clipping is by code point, so a combined emoji sequence may be cut between its parts.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Exit 2 mentioning asOf, id, dependsOn, maxBytes | Fix that field in the snapshot |
| Exit 1, mandatory content | Raise `--max-bytes` or shorten the decision text at the source |
| Everything shows `undeclared` | Add dependsOn or scope allow lists at the source; the script never guesses |

## Regression check

Run `node --test tests/brief.test.mjs tests/brief-output.test.mjs` from this skill's directory.
