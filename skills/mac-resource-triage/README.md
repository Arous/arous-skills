# `mac-resource-triage`

> Version: `1.0.0` · SSOT: [`SKILL.md`](SKILL.md) · Repository: [`arous-skills`](../../README.md)

Read-only, short-sample macOS triage: fseventsd load, memory compression and swap, CPU, low-activity agent processes counted once, Time Machine phase and completion, disk and backup-exclusion risk, and one-variable before/after comparison. It never changes the system, never needs elevated privileges, and never extrapolates backup progress.

| Item | Detail |
|---|---|
| Scripts | `scripts/collect.mjs` (snapshot) and `scripts/triage.mjs` (analysis), plus small modules (`snapshot`, `findings`, `backup`, `queries`, `parse`); Node built-ins only |
| Input / output | Sanitized snapshot JSON ([before](assets/example-before.json), [after](assets/example-after.json), synthetic) → findings JSON |
| Exit codes | `triage.mjs`: 0 analyzed · 2 invalid input. `collect.mjs`: 0 collected · 2 bad arguments or failed privacy validation |
| Tests | `tests/triage.test.mjs`, `tests/collect.test.mjs`, `tests/parse.test.mjs` (node:test) |

## Quick start

```sh
cd skills/mac-resource-triage
node scripts/collect.mjs --samples 1 > /tmp/before.json   # fast smoke check; 3 or more samples for findings
node scripts/triage.mjs assets/example-before.json assets/example-after.json
node --test tests/triage.test.mjs tests/collect.test.mjs tests/parse.test.mjs
```

Install by copying this folder yourself, for example `cp -R skills/mac-resource-triage ~/.claude/skills/`. Nothing here installs itself.

## Limitations

- Short samples only; thresholds are fixed heuristics, not a long-term verdict.
- Low activity is not confirmed idle; agents are matched by fixed process names.
- Values needing permission stay `unknown`.

## Version History

| Version | Date | Changes |
|---|---|---|
| `1.0.0` | 2026-12-22 | Initial release: allowlisted read-only collector, strict privacy-validating snapshot schema, short-sample findings, per-sample agent dedupe with root rollup over exact executable names (`omp` first), unparseable or missing `ps` data kept null and unknown instead of zero, copy/thinning/completed distinction without progress extrapolation (any byte movement in the window blocks no-observed-progress), one-variable time-ordered comparison. |
