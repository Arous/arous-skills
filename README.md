# arous-skills

Reusable AI agent skills built following the [Agent Skills specification](https://agentskills.io/).

## Skills

| Skill | Version | Description | Docs |
|---|---|---|---|
| `arous-viz-arch` | `1.0.1` | Architecture HTML reports (`archify` + `diagram-design` + `ztd-charts`) with offline right-click component review and separate editable decision boards (`< 512 KB`) | [README](skills/arous-viz-arch/README.md) · [SKILL.md](skills/arous-viz-arch/SKILL.md) |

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

## Checks

With Node.js and Python Playwright Chromium installed:

```sh
node scripts/check-skill-versions.mjs
/opt/homebrew/bin/python3 skills/arous-viz-arch/tests/test-feedback-ui.py
/opt/homebrew/bin/python3 skills/arous-viz-arch/tests/test-decision-board.py
uvx --python 3.13 --from skillevaluator skillevaluator validate ./skills/arous-viz-arch --tiers 1
uvx --python 3.13 --from skillevaluator skillevaluator harness-check ./skills/arous-viz-arch
```

Use `python3` instead of the Homebrew path on other platforms. The feedback test includes a standalone synthetic fixture; optionally append `/path/to/archify-report.html` to also exercise a real report. Both browser tests use temporary files; neither modifies the source report.
