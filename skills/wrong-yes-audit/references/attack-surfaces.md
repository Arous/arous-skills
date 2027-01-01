# Wrong-Yes Attack Surfaces Reference

Five failure families derived from `anthropics/rattle` and AnTT's red-teaming and soundness ledger (`THREAT_MODEL_DETAILS.md`, `antt/docs/soundness-record.md`).

## 1. `vacuous-contract`
- **What fails:** A test, schema check, or static rule silently passes on broken inputs (e.g., empty match loop, overly broad pattern binding, skipped assertion, or `|| true` swallowing nonzero exit).
- **Fault-planting probe:** Copy a valid input to a temp sandbox, break exactly one invariant (remove required key, invert comparison, inject forbidden import), and confirm the checker exits nonzero.
- **Valid regression proof:** A committed negative test asserting `exit !== 0` (or the expected error code/message) on the sabotaged fixture.

## 2. `stale-cache`
- **What fails:** An incremental cache, lockfile, or prebuilt artifact serves an old green verdict after a rule, input, or dependency changed.
- **Fault-planting probe:** Run once to warm the cache, mutate a transitive dependency or policy setting, and compare cached re-run output against a clean run with an empty cache directory.
- **Valid regression proof:** An automated test demonstrating cold and warm runs agree after mutating the transitive input.

## 3. `partial-gate-masking`
- **What fails:** A fast/landing subset run prints green without naming skipped suites, causing operators or agents to mistake partial checks for full verification.
- **Fault-planting probe:** Run the fast gate mode and inspect stdout/JSON; verify every deferred check is enumerated on a dedicated summary line (and ensure default mode runs full checks).
- **Valid regression proof:** A test asserting the exact `SKIPPED (landing): ...` line or JSON `skipped` array in fast mode and `skipped: []` in full mode.

## 4. `lookup-shadowing`
- **What fails:** Module resolution, CLI `PATH`, symlinks, or pattern matching bind to a different symbol/file than the reviewer reads (e.g., a global site-packages `tests/` package shadowing local `tests/`, or a trait/helper name shadowed by an import).
- **Fault-planting probe:** Invoke commands from alternate working directories, check `which` / resolution order, and verify ambiguous names or symlinked roots resolve strictly to the intended target.
- **Valid regression proof:** A test invoking the command with a colliding name/root or from outside the repo root and verifying the exact target executes.

## 5. `boundary-race`
- **What fails:** Off-by-one thresholds, inherited test-runner env vars (`NODE_TEST_CONTEXT`), timeouts, or concurrent writes corrupt verdicts intermittently.
- **Fault-planting probe:** Test empty/min/max/max+1 inputs, run nested test runners inside parent runners, and test missing/unwritable paths for nonzero exit rather than silent pass.
- **Valid regression proof:** Deterministic unit tests covering boundary inputs and isolated nested-runner execution.
