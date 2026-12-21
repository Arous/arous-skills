# `workflow-brief`

> Version: `1.0.0` · SSOT: [`SKILL.md`](SKILL.md) · Repository: [`arous-skills`](../../README.md)

A 60-second status brief across many parallel work items: verdict first, done and total per group, declared relations only, one next action, and the exceptions a reader must not miss, inside a UTF-8 byte budget.

| Item | Detail |
|---|---|
| Scripts | `scripts/brief.mjs` (library + CLI) and `scripts/brief-text.mjs` (cleaning and budgeted rendering), Node built-ins only |
| Input | JSON snapshot with asOf and items ([example](assets/example-snapshot.json)) |
| Output | Text brief (headline ≤ 60 code points, ≤ 5 body lines, next, totals, details) or `--json` |
| Exit codes | 0 ok · 1 mandatory content does not fit the byte budget · 2 invalid input |
| Tests | `tests/brief.test.mjs` and `tests/brief-output.test.mjs` (25 cases, node:test, including in-process CLI entrypoint runs) |
| Agent metadata | `agents/openai.yaml` (optional display name and default prompt for hosts that read it) |

## Quick start

```sh
cd skills/workflow-brief
node scripts/brief.mjs assets/example-snapshot.json
node scripts/brief.mjs assets/example-snapshot.json --max-bytes 400
node --test tests/brief.test.mjs tests/brief-output.test.mjs
```

Output for the synthetic example:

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

T-103 carries the same group key but is an automation item, so it stays separate. T-101 and T-102 are independent only because both declare non-overlapping allow prefixes in their scope.

## Design choices

- **Unknown is never grouped or related.** Missing keys mean singletons with a null key; missing structure means `undeclared`, never independent.
- **Only all-done is done.** Done plus canceled is `partial`; all canceled is `canceled`.
- **Directed dependencies.** `after` reads "B runs after A"; cycles and unknown targets are exceptions. Pairwise scope checks stop at 25 items per group.
- **Decisions survive the budget.** Links go first, then other details, then the body; if the headline, next action, totals and decision lines still do not fit, the CLI fails with exit 1.
- **Text cannot forge structure.** Newlines and control characters collapse; URLs above Details become `[link]`.
- **No clock reads.** asOf is required, so the same snapshot renders the same brief.

## Limitations

- Renders the snapshot as given; it does not query trackers.
- Duplicate detection compares normalized source strings only.
- Relations come only from dependsOn and scope allow lists.

## Version History

| Version | Date | Changes |
|---|---|---|
| `1.0.0` | 2026-12-21 | Initial release: grouped brief, directed relations with cycle detection, exception set, partial and canceled verdicts, cleaned fields, UTF-8 byte budget with explicit failure, CLI. |
