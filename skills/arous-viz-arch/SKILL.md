---
name: arous-viz-arch
description: Use for architecture, flow, and policy one-page HTML reports with charts, component review, and separate editable decision/proposal boards.
compatibility: Requires Node.js 20+, ztd-charts-cli, the archify and diagram-design skills, and Playwright Chromium. Initial chart tooling may need npm access; the injected feedback UI has no external dependencies and runs offline over file URLs.
allowed-tools: Read Write Edit Bash(node:*) Bash(npx:*) Bash(python3:*)
metadata:
  author: arous
  version: "1.0.1"
  tags: architecture, reports, decisions
---

# Architecture, flow, and policy reports

## Purpose

Deliver two complementary artifacts: **A**, a standalone architecture report with right-click review; **B**, a separate lightweight decision/customization card board. Keep decision controls out of A. Keep quantitative claims source-backed; identify illustrative data.

## Prerequisites

Install the companion chart/diagram/Archify skills plus Node.js 20+; browser QA also needs Python 3 and Playwright Chromium. Initial chart setup may use npm access. The shipped scripts require no npm dependencies or API keys.

| Script | Input → output |
|---|---|
| `scripts/inject-feedback-ui.mjs` | Authorized local HTML → same file with review UI |
| `scripts/render-decision-board.mjs` | Decision JSON → separate standalone board HTML |

## Instructions

### Artifact A: architecture report

1. **Compose the reading path.** Read [Report composition guide](references/report-composition-guide.md) before writing the candidate. Set the audience, decision, source evidence, and one-line conclusion; map each panel to one reader question. Resolve the installed `archify`, `ztd-charts`, and `diagram-design` skill locations and follow their authoring contracts. Stop with a concrete missing-tool report if a required renderer is unavailable.
2. **Render quantitative charts with `ztd-charts`.** Choose encodings from the data, label units and sources, and highlight one series. Run:
   ```sh
   npx -y ztd-charts-cli@0.13.1 validate chart.json
   npx -y ztd-charts-cli@0.13.1 render chart.json --theme light --out chart.html
   ```
   Open the generated chart preview in Playwright Chromium with `device_scale_factor=2` (JS: `deviceScaleFactor: 2`), wait for font loading and the completed chart animation, then screenshot the chart element as PNG. Inspect CJK glyphs, ticks, legends, and highlight placement at the final embedded size. Use installed CJK fonts; increasing raster resolution alone cannot fix missing glyphs.
3. **Draw branch/policy schematics with `diagram-design`.** Load its semantic-pattern and flowchart references; use **Paired policy-evaluation traces** when comparing two rule executions. Align corresponding gates, distinguish pass/fail/skipped/not-reached, and mark the first divergence. Use light warm-neutral paper, restrained semantic accents, orthogonal connectors, and a 4px layout grid. Capture at 2x after fonts load; keep a readable caption and alt text when embedding the resulting image.
4. **Compile the page.** Write the candidate Markdown using the installed Archify explainer syntax. Use at most four native diagrams, `span=12` for wide schematics, `span=6` for twin charts, and at most three entities per summary ERD. Put operators and paths in backticks. Run the installed CLI (substitute its absolute executable path if not on `PATH`):
   ```sh
   archify finalize explainer candidate.archify.md report.html --writing warn --json
   ```
   Resolve failing gates and inspect writing warnings. Confirm images are embedded and the HTML has no runtime network dependency. Preserve the editable candidate and source specs alongside the report when requested.
5. **Attach feedback.** Resolve this skill's directory, then run from it or substitute the absolute script path:
   ```sh
   node scripts/inject-feedback-ui.mjs /absolute/path/to/report.html
   ```
   Re-run after every Archify rebuild; injection replaces its own marked payload. Read [Feedback prompt format](references/feedback-prompt-format.md) when testing targets, storage, or prompt export. Only inject user-authorized local UTF-8 reports; optional UTF-8 BOM and bytes outside the payload are preserved, and non-UTF-8 files are rejected without modification. Comments remain browser-local and may contain sensitive report excerpts; review them before sharing the copied prompt.
6. **Verify the delivered bytes.** Open the injected HTML in Playwright Chromium. Require zero console/page errors and `visible_cannot_fit=[]` using the composition guide's visibility check. Add comments on an SVG node, two distinct table cells, and an image; confirm cells have distinct selectors and column/header labels. Reload, confirm pins persist, then click **Copy** next to **Export** and inspect every location and comment in the clipboard. Check native Export, Style, Theme, and diagram modal controls still work. Inspect light and dark screenshots plus a narrow viewport for clipped labels, pins, and popovers. If clipboard/storage permissions are blocked, report the visible limitation rather than claiming persistence or copying succeeded.

### Artifact B: decision and customization board

Read [Decision board schema](references/decision-board-schema.md) before authoring the decision input JSON. Include settled decisions with their current option and open questions with selectable proposals, rationale, invariants, and custom-input prompts. From this skill's directory, run:

```sh
node scripts/render-decision-board.mjs decisions.json decision-board.html
```

The renderer fills the [static board template](assets/decision-board.html) and inlines the [browser runtime](scripts/decision-board-runtime.js); package both with the script.

Settled cards allow alternative options and custom conditions; open cards begin expanded with recommendations and custom input. The separate board persists choices locally and exports changed settled plus resolved/custom open decisions through **Copy Prompt**. Keep each decision's stable ID and bump its version when its meaning changes.

For inline Orca use, follow `orca-chat-visuals` and render a fresh board filename into `ORCA_CHAT_SCRATCH_DIR`; otherwise link the standalone board. Verify <512 KB, zero network/console/page errors, no host-token overrides, settled and open custom edits, persistence, and exact clipboard prompt contents. Deliver A and B separately.

## Examples

“Compare two spoiler-prevention policies as a one-page report, and let me revise the current storage decision.” Produce A with aligned policy traces and right-click review; produce B with a settled storage card, alternative options, and custom conditions. Export each artifact's own feedback prompt without mixing their controls.

## Regression check

For changes to either script, install Playwright and Chromium in the test environment, then run from this skill's directory:

```sh
python3 -m pip install playwright
python3 -m playwright install chromium
python3 tests/test-feedback-ui.py
python3 tests/test-feedback-ui.py /path/to/existing-report.html
python3 tests/test-decision-board.py
```

The feedback test runs standalone with a built-in synthetic Archify-shaped fixture. Optionally pass an existing Archify HTML with native SVG nodes/edges, tables, an image, steps, a callout, and a checklist; the test copies it and leaves the source untouched. Both modes exercise permanent regressions for embedded body/marker literals and independent cell/header/row comments. Deliver both verified artifact paths and the report's conclusion; distinguish automated checks from actual screenshot inspection.

## Limitations

Feedback and decisions persist in the same browser profile/path, not inside exported HTML. Rebuilt report selectors can become stale. Inline sandboxes may block clipboard or localStorage; the architecture report is intentionally separate from the inline board.

## Troubleshooting

| Error | Cause | Solution |
|---|---|---|
| Renderer unavailable | Companion tool missing | Resolve the installed skill executable; report the missing dependency before claiming delivery |
| Clipboard/storage blocked | Browser or sandbox permission | Use the board's manual-copy field; copy report feedback in a browser that permits clipboard writes; preserve current-tab feedback before closing |
| Visible fit failure or clipped text | Diagram density, width, or missing font | Simplify the panel or widen its span, install the needed CJK font, regenerate and rerun browser QA |
