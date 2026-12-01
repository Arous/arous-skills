# arous-skills

Reusable AI agent skills built following the [Agent Skills specification](https://agentskills.io/).

## Skills

| Skill | Description | Path |
|---|---|---|
| `arous-viz-arch` | Separate architecture HTML reports with component review and editable decision boards with settled overrides, open proposals, custom conditions, and agent prompt export | [`skills/arous-viz-arch/`](skills/arous-viz-arch/SKILL.md) |

## Layout

```text
arous-skills/
├── README.md
├── .gitignore
└── skills/
    └── <skill-name>/
        ├── SKILL.md
        ├── references/
        ├── scripts/
        └── tests/
```

## Checks

With Node.js and Python Playwright Chromium installed:

```sh
/opt/homebrew/bin/python3 skills/arous-viz-arch/tests/test-feedback-ui.py
/opt/homebrew/bin/python3 skills/arous-viz-arch/tests/test-decision-board.py
uvx --python 3.13 --from skillevaluator skillevaluator validate ./skills/arous-viz-arch --tiers 1
uvx --python 3.13 --from skillevaluator skillevaluator harness-check ./skills/arous-viz-arch
```

Use `python3` instead of the Homebrew path on other platforms. The feedback test includes a standalone synthetic fixture; optionally append `/path/to/archify-report.html` to also exercise a real report. Both browser tests use temporary files; neither modifies the source report.
