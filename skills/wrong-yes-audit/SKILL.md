---
name: wrong-yes-audit
description: Use when auditing verification gates, tests, caches, or contracts for false passes ("wrong yes" bugs) using read-only inspection, fault planting, and a validated soundness ledger.
compatibility: Requires Node.js 20+ for the bundled offline read-only ledger validator (Node built-ins only, no network, no writes, no subprocesses).
allowed-tools: Read Grep Glob Bash(node:*)
metadata:
  author: arous
  version: "1.0.1"
  tags: audit, verification, red-team, soundness, testing
---

# Wrong-Yes Audit

## Purpose

Hunt for **false passes ("wrong yes")** — cases where a test, gate, contract, cache, or review check reports green even though the underlying invariant is broken. Inspired by adversarial red-teaming and soundness-ledger practices from `anthropics/rattle`, this skill separates **read-only discovery**, **fault-planting reproduction**, and **evidence-backed ledger validation**.

## When to use

- Auditing CI scripts, pre-commit gates, custom linters, or skill verification helpers that could silently report status `0`.
- Checking caching, incremental build, or index-reuse paths for stale-pass bugs.
- Reviewing PRs or agent-authored changes for weakened assertions, partial-gate masking, or shadowed symbol lookup.
- Maintaining a structured soundness ledger tracking `open`, `fixed` (with `regression_test`), and `accepted-risk` (with `rationale`) findings alongside `untested_surfaces`.

Do **not** use this skill to modify production code directly during an audit pass, or to replace functional end-to-end tests.

## Prerequisites

Node.js 20 or newer. `scripts/ledger.mjs` uses only `node:fs/promises` and `node:path` (zero external dependencies, zero writes, zero network calls, zero subprocesses).

## Attack surfaces

| Surface ID | Failure mode | Primary probe |
|---|---|---|
| `vacuous-contract` | Weak/deleted assertions, missing negative cases, or checks that always return status `0` | Plant a minimal violating input and verify the gate exits nonzero |
| `stale-cache` | Reusing stale cached verdicts/artifacts after source, config, or axiom edits | Re-run with cold cache / fresh temp directory and diff the verdicts |
| `partial-gate-masking` | Fast/subset runs presented as full green without listing skipped checks | Inspect stdout/JSON exit path for explicit `SKIPPED:` disclosure |
| `lookup-shadowing` | Name, import, path, or flag shadowing resolving to a different target than read | Check resolution order across duplicate names, symlinks, and global packages |
| `boundary-race` | Off-by-one boundaries, timeouts, inherited env vars, or concurrent writes | Fuzz empty/boundary inputs and check env isolation across nested runners |

See [references/attack-surfaces.md](references/attack-surfaces.md) for concrete probes and regression-proof criteria.

## Habits to drop

| Default LLM habit | Audit rule |
|---|---|
| Reading happy-path tests and concluding "looks well tested" | Actively try to construct a minimal broken input that still returns status `0` |
| Marking a finding `fixed` after editing code with no negative test | Require a concrete `regression_test` path/name that fails without the fix |
| Leaving uninspected subsystems silent in the audit report | List every unexamined area explicitly in `untested_surfaces` |
| Accepting a `--landing` or subset run log as a full pass | Require explicit disclosure of every skipped check on the output |
| Editing target code mid-audit to "clean up" findings | Keep discovery strictly read-only; apply fixes in a separate verified slice |

## Instructions

1. **Scope and read-only audit.** Define `audit_target` and enumerate the exact 5 attack surfaces. Inspect code, configs, caches, and test runners read-only without modifying the target repository.
2. **Design and run fault-planting probes.** In isolated temporary sandboxes (never mutating live state), inject minimal defects for each reachable surface and record whether the gate catches them (nonzero exit) or emits a wrong yes (status `0`).
3. **Record findings in a ledger JSON.** Document every confirmed wrong yes (with exact `repro`) and explicitly list every uninspected area in `untested_surfaces`.
4. **Validate the ledger.** Run:
   ```sh
   node scripts/ledger.mjs assets/example-ledger.json --format text
   node scripts/ledger.mjs assets/example-ledger.json --format json --fail-on-open
   ```
   Require exit code `0` (or exit code `1` under `--fail-on-open` when open items intentionally remain).
5. **Close findings with regression proof.** Only transition a finding to `fixed` once a named `regression_test` exists and fails against the unfixed code; only transition to `accepted-risk` with an explicit human-reviewed `rationale`.

## Scripts

| Script | Command | Exit codes |
|---|---|---|
| `scripts/ledger.mjs` | `node scripts/ledger.mjs assets/example-ledger.json` (optional `--format text` or `--format json`, `--fail-on-open`) | `0` valid (and no open items if `--fail-on-open`) · `1` semantic soundness violation or open item under `--fail-on-open` · `2` invalid CLI args, unreadable file, or invalid schema/enum |

## Output contract

Report four concise sections:
1. **Target & scope** — `audit_target`, `audited_at`, and explicit `untested_surfaces`.
2. **Findings by surface & severity** — each `id`, `surface`, `severity`, `status`, and minimal `repro`.
3. **Ledger validation result** — exact `scripts/ledger.mjs` exit code and counts (`open`, `fixed`, `accepted-risk`).
4. **Next actions** — minimal regression tests needed for `open` items.

## Examples

```sh
node scripts/ledger.mjs assets/example-ledger.json
# Expected: exit 0 (1 fixed with regression_test, 1 open, explicit untested_surfaces)

node scripts/ledger.mjs assets/example-ledger.json --fail-on-open
# Expected: exit 1 (1 open finding)
```

## Limitations

- `scripts/ledger.mjs` validates ledger completeness and soundness rules; it does not execute target test suites or automatically discover bugs.
- Absence of findings only covers tested probes and does not prove soundness of `untested_surfaces`.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Exit code `2` naming `untested_surfaces` | Provide an array (use `[]` only when all 5 surfaces were actively probed) |
| Exit code `2` naming invalid `surface` / `severity` / `status` | Use the closed enum values listed above |
| Exit code `1` reporting `fixed` missing `regression_test` | Add the concrete test path/name that catches the bug, or keep status `open` |
| Exit code `1` reporting `accepted-risk` missing `rationale` | Document why the risk is accepted, or keep status `open` |
| Exit code `1` reporting duplicate finding `id` | Give each finding a unique identifier (e.g., `WY-001`, `WY-002`) |
