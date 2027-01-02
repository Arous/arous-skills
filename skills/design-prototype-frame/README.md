# design-prototype-frame

Version: `1.0.2`

Standardizes interactive HTML design prototypes with strict device-frame isolation: **real target UI inside the frame**, **metadata annotations outside with clamped SVG leader lines**, and **zero-dependency offline auditing** compatible with Orca inline visuals (`::orca-visual`).

## Usage

```sh
node skills/design-prototype-frame/scripts/audit-prototype.mjs path/to/prototype.html
node skills/design-prototype-frame/scripts/audit-prototype.mjs path/to/prototype.html --strict-no-select --forbid-in-device "paper_references|citation_spans"
node skills/design-prototype-frame/scripts/audit-prototype.mjs path/to/prototype.html --json
```

## Layout

- `SKILL.md` — 5-contract workflow and invocation guide
- `references/frame-harness-contract.md` — reusable HTML/CSS/SVG device-frame & leader-line pattern
- `scripts/audit-prototype.mjs` — offline read-only static auditor (Node.js 20+, zero dependencies)
- `assets/example-prototype.html` — minimal valid self-contained isolated prototype fixture
- `tests/audit-prototype.test.mjs` — offline `node --test` verification suite

## Checks

```sh
node --test skills/design-prototype-frame/tests/*.test.mjs
```

## Version History

| Version | Date | Summary |
|---|---|---|
| `1.0.2` | `2027-01-02` | Replaced `.exec()` loops with `.matchAll()`, removed false-positive `fetch(` label/doc triggers, added `assets/example-prototype.html`, `## Examples`, and `## Troubleshooting` for clean SkillSpector Tier 1 `12/12` compliance. |
| `1.0.1` | `2027-01-02` | Added `## Habits to drop` negative-transfer table for device-frame isolation and Orca inline embed hygiene. |
| `1.0.0` | `2026-12-27` | Initial release: 5-contract device-frame isolation spec, SVG leader-line harness reference, offline auditor CLI, and unit tests. |
