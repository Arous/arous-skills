# wrong-yes-audit

Version: `1.0.1`

Read-only adversarial audit workflow for catching **false passes ("wrong yes" bugs)** across verification gates, tests, caches, and contracts — paired with an offline zero-dependency soundness ledger validator (`scripts/ledger.mjs`).

## Usage

```sh
node skills/wrong-yes-audit/scripts/ledger.mjs skills/wrong-yes-audit/assets/example-ledger.json
node skills/wrong-yes-audit/scripts/ledger.mjs path/to/ledger.json --format json
node skills/wrong-yes-audit/scripts/ledger.mjs path/to/ledger.json --fail-on-open
```

## Layout

- `SKILL.md` — audit workflow, 5 attack surfaces, `Habits to drop`, and troubleshooting
- `references/attack-surfaces.md` — concrete fault-planting probes and regression-proof standards
- `scripts/ledger.mjs` — offline read-only ledger validator (Node.js 20+, zero dependencies)
- `assets/example-ledger.json` — valid synthetic soundness ledger example
- `tests/ledger.test.mjs` — offline `node --test` suite covering happy path and planted faults

## Checks

```sh
node --test skills/wrong-yes-audit/tests/*.test.mjs
```

## Version History

| Version | Date | Summary |
|---|---|---|
| `1.0.1` | `2027-01-02` | Normalized finding IDs with `.trim()` before duplicate checks in `scripts/ledger.mjs` and added trimmed-duplicate regression test. |
| `1.0.0` | `2027-01-02` | Initial release: 5-surface wrong-yes audit protocol, `Habits to drop` table, offline `scripts/ledger.mjs` validator, synthetic example, and `node:test` suite. |
