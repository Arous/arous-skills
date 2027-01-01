# arous-skills

Reusable AI agent skills built following the [Agent Skills specification](https://agentskills.io/).

## Skills

| Skill | Version | Description | Docs |
|---|---|---|---|
| `arous-viz-arch` | `1.0.1` | Architecture HTML reports (`archify` + `diagram-design` + `ztd-charts`) with offline right-click component review and separate editable decision boards (`< 512 KB`) | [README](skills/arous-viz-arch/README.md) · [SKILL.md](skills/arous-viz-arch/SKILL.md) |
| `weekly-radar` | `1.0.0` | One scored weekly paper snapshot → Korean reading radar: deep ≥85 / read 70–<85 / watch 50–<70, version dedup, scoring-status rows, ≤5 picks, ≤36m15s | [README](skills/weekly-radar/README.md) · [SKILL.md](skills/weekly-radar/SKILL.md) |
| `paper-5min` | `1.0.0` | One paper → layered Korean 15s/1m/2m/5m brief with located evidence (result, baseline, conditions, locator), 2-minute stop rule | [README](skills/paper-5min/README.md) · [SKILL.md](skills/paper-5min/SKILL.md) |
| `fusion-brief` | `1.0.0` | ≥2 independent sources on one question → tagged `[논문]`/`[2차 자료]`/`[제안]`/`[미검증]` brief without blending incompatible metrics, plus a falsifiable next experiment | [README](skills/fusion-brief/README.md) · [SKILL.md](skills/fusion-brief/SKILL.md) |
| `recall` | `1.0.0` | Research-paper notes only → one evidence-grounded question, graded after the human answers; due items first, retry suggested a week later, no auto scheduling | [README](skills/recall/README.md) · [SKILL.md](skills/recall/SKILL.md) |
| `decision-recall` | `1.0.0` | Append-only ledger of explicit human decisions recalled as prefill suggestions with scope, supersession, expiry, and conflicts; never grants approval | [README](skills/decision-recall/README.md) · [SKILL.md](skills/decision-recall/SKILL.md) |
| `triage-shadow` | `1.0.0` | Shadow evaluation of a closed-label routing classifier with deterministic holdout, abstention, net benefit, and protected review-gate guardrails | [README](skills/triage-shadow/README.md) · [SKILL.md](skills/triage-shadow/SKILL.md) |
| `workflow-brief` | `1.0.0` | 60-second multi-item status brief: done/total, declared relations only, next action, stale/duplicate/partial/reopened exceptions | [README](skills/workflow-brief/README.md) · [SKILL.md](skills/workflow-brief/SKILL.md) |
| `workflow-metrics` | `1.0.0` | Interval time (union vs sum), wait split, rework, session-deduped tokens, and measured/estimated/unknown cost per item and group | [README](skills/workflow-metrics/README.md) · [SKILL.md](skills/workflow-metrics/SKILL.md) |
| `mac-resource-triage` | `1.0.0` | Read-only short-sample macOS triage: fseventsd, swap/compression, CPU, low-activity agents counted once, Time Machine copy vs thinning vs completed (no ETA), disk/exclusion risk, one-variable before/after | [README](skills/mac-resource-triage/README.md) · [SKILL.md](skills/mac-resource-triage/SKILL.md) |
| `stitch-m3-mapping` | `1.0.1` | Stitch MCP / `DESIGN.md` → `m3.material.io` 1:1 mapping with explicit Greenfield (pure M3) and Brownfield (existing-style adapter) modes plus offline token-leak audit | [README](skills/stitch-m3-mapping/README.md) · [SKILL.md](skills/stitch-m3-mapping/SKILL.md) |
| `design-prototype-frame` | `1.0.1` | Interactive HTML UI prototypes with strict device-frame isolation, external SVG leader-line metadata, Orca `::orca-visual` compatibility, and offline static auditor (`< 512 KB`, zero external URLs / `100vh`) | [README](skills/design-prototype-frame/README.md) · [SKILL.md](skills/design-prototype-frame/SKILL.md) |
| `wrong-yes-audit` | `1.0.0` | Read-only adversarial audit for false-pass ("wrong yes") bugs across 5 attack surfaces, paired with fault planting and offline soundness ledger validator | [README](skills/wrong-yes-audit/README.md) · [SKILL.md](skills/wrong-yes-audit/SKILL.md) |

### Preview · `arous-viz-arch` (`v1.0.1`)

`arous-viz-arch` separates the architecture reading report (**Artifact A**, injected with right-click component comments & top-right `Copy`) from the interactive customization board (**Artifact B**, settled overrides + open proposals + custom conditions). Full walkthrough and all four live captures are in [`skills/arous-viz-arch/README.md`](skills/arous-viz-arch/README.md).

| Artifact A · Component Review & `Copy (2)` | Artifact B · Editable Decision Board |
|---|---|
| ![Artifact A component comment popover and Copy button preview](skills/arous-viz-arch/assets/preview-report-feedback.png) | ![Artifact B separate editable decision card board preview](skills/arous-viz-arch/assets/preview-decision-board.png) |

## Versioning

Each skill tracks semantic versioning (`MAJOR.MINOR.PATCH`) with [`skills/<name>/SKILL.md`](skills/arous-viz-arch/SKILL.md) `metadata.version` as the single source of truth, kept in sync across this root table and each skill's `README.md` (`Version: \`x.y.z\`` + `Version History`).

Run `node scripts/check-skill-versions.mjs` before opening a PR to catch any version drift automatically.

## Layout

```text
arous-skills/
├── README.md
├── .gitignore
├── scripts/
│   └── check-skill-versions.mjs
└── skills/
    └── <skill-name>/
        ├── README.md
        ├── SKILL.md
        ├── assets/
        ├── references/
        ├── scripts/
        └── tests/
```

## Authoring Conventions

- **`## Habits to drop` table**: pair common default LLM mistakes with the skill's exact rule so negative transfer is blocked before execution.
- **`## Troubleshooting` table**: map concrete errors or symptoms to one-line fixes.
- **Planted-fault negative tests**: every scripted skill or repo gate should include at least one negative test that injects a real violation and asserts a nonzero exit code.

## Checks

Use the dynamic gate script (discovers all skills and tests under `skills/` and `tests/` automatically):

```sh
node scripts/devloop.mjs --landing   # Fast gate; prints SKIPPED (landing): ... on the final line
node scripts/devloop.mjs --full      # Full gate including Python Playwright UI tests and SkillEvaluator Tier 1
```

Manual equivalents with Node.js 20+ and Python Playwright Chromium installed:

```sh
node scripts/check-skill-versions.mjs
node --test tests/*.test.mjs
/opt/homebrew/bin/python3 skills/arous-viz-arch/tests/test-feedback-ui.py
/opt/homebrew/bin/python3 skills/arous-viz-arch/tests/test-decision-board.py
node --test skills/decision-recall/tests/*.test.mjs skills/triage-shadow/tests/*.test.mjs skills/workflow-brief/tests/*.test.mjs skills/workflow-metrics/tests/*.test.mjs skills/mac-resource-triage/tests/*.test.mjs skills/stitch-m3-mapping/tests/*.test.mjs skills/design-prototype-frame/tests/*.test.mjs
uvx --python 3.13 --from skillevaluator skillevaluator validate ./skills/arous-viz-arch --tiers 1
uvx --python 3.13 --from skillevaluator skillevaluator harness-check ./skills/arous-viz-arch
```

Use `python3` instead of the Homebrew path on other platforms. The feedback test includes a standalone synthetic fixture; optionally append `/path/to/archify-report.html` to also exercise a real report. Both browser tests use temporary files; neither modifies the source report.

The four paper-reading skills are instruction-only and installable one folder at a time. Their behavior is checked by running each skill on the synthetic inputs in `skills/<name>/tests/acceptance-cases.md`; SkillEvaluator Tier 1 covers static structure only.
