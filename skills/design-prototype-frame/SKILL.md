---
name: design-prototype-frame
description: Use when creating, reviewing, or auditing standalone HTML UI/UX design prototypes (desktop or mobile) that isolate real UI inside device frames and place metadata annotations outside with SVG leader lines.
compatibility: Requires Node.js 20+ for the bundled offline read-only audit script (Node built-ins only, no network, no writes). Optional browser verification uses Playwright.
allowed-tools: Read Grep Glob Bash(node:*)
metadata:
  author: arous
  version: "1.0.2"
  tags: design-prototype, ui-ux, device-frame, svg-annotations, orca-visual, audit
---

# Design Prototype Frame Isolation

## Purpose

Keep interactive HTML design prototypes strictly separated from specification metadata. Inside the device frame, users inspect **only** the real UI that will ship; outside the frame, reviewers inspect DB mappings, invariants, shortcut rules, and design rationale anchored via clamped SVG leader lines.

## When to use

- Creating interactive desktop (`1440×900`) or mobile (`375×812`) HTML prototypes during design-loop / brainstorming stages.
- Embedding prototypes inline in Orca chats (`::orca-visual`) and opening them standalone in a browser.
- Auditing an existing prototype HTML file for metadata leaks, external requests, `100vh` bugs, `< 512 KB` budget, or missing device-frame isolation.

Do **not** use this skill for production app UI code or pure backend/architecture Markdown specs.

## 5-Contract Workflow

1. **Single self-contained HTML (`< 512 KB`)**: inline CSS, JS, SVG, and data URIs only. Zero external `http(s)://` resource loads, CDN links, or remote fonts/images.
2. **Device-frame isolation & SVG leader-line metadata**:
   - Mark the frame root with `.pa-device` or `[data-device-frame]` (`id` or `class`).
   - Render desktop at logical `1440×900` inside a proportional scale wrapper; center mobile (`375×812`) horizontally.
   - Keep zero raw DB table names, spec banners, comparison tables, or prototype harness buttons inside the device frame.
   - Place annotation cards **outside** the frame nearest their anchor element and draw clamped SVG leader lines (suppressing cards whose anchor is hidden in the active viewport/tab). See [references/frame-harness-contract.md](references/frame-harness-contract.md).
3. **Flush Orca inline embed (`::orca-visual`)**: no `100vh` CSS declarations, no `max-width`, side padding, or centering on `html`/`body`. Use host theme tokens with fallbacks on the outer harness; scope mockup themes strictly inside the device frame.
4. **Cumulative `SPEC.md`**: maintain `## Decisions`, `## Delta Log`, and `## Open Questions` alongside the HTML prototype.
5. **Path & worktree isolation**: keep Stage 1 prototypes inside a dedicated design-proposals slug directory without mixing production code edits.

## Offline Static Audit

Run the bundled zero-dependency Node 20+ auditor before delivery:

```sh
node scripts/audit-prototype.mjs assets/example-prototype.html
```

Optional flags: `--strict-no-select`, `--forbid-in-device <regex>`, and `--json`.

Exit code `0` means all static contracts passed:
- File size `< 512 KB` (`524288` bytes)
- Zero external resource URLs (`src=`, `href=`, CSS `url()`, `@import`, `fetch` calls)
- Zero `100vh` declarations (ignoring CSS comments)
- Flush `html`/`body` (no `max-width` or horizontal `padding`)
- Device-frame marker (`.pa-device` / `[data-device-frame]`) and external annotation/SVG layer present
- Zero forbidden metadata/table patterns inside the device-frame markup (when `--forbid-in-device` is provided, plus heuristic harness checks)
- Zero native `<select>` elements when `--strict-no-select` is enabled

Pair this static check with a headless Playwright smoke test at `1440×900` and `375×812` confirming zero console/page/network errors, zero horizontal overflow, clean leader-line bounding boxes, and working interactive controls.

## Habits to drop

| Default LLM habit | Skill rule |
|---|---|
| Placing DB table names, spec notes, or harness buttons inside `.pa-device` | Render only shippable target UI inside `.pa-device` / `[data-device-frame]`; keep metadata outside |
| Using `100vh` for full-screen prototype containers | Use explicit pixel heights or content flow so Orca `::orca-visual` embeds never clip or loop |
| Loading CDN fonts, icon kits, or external images | Keep the prototype self-contained (`< 512 KB`, inline SVG/data URIs only, zero external URLs) |
| Applying `max-width`, side padding, or centering on `html`/`body` | Keep `html`/`body` flush; center only the device frame wrapper |
| Leaving SVG leader lines visible for hidden tabs or collapsed anchors | Hide or recompute annotation cards and clamped leader lines when their anchor is inactive |

## Examples

```sh
node scripts/audit-prototype.mjs assets/example-prototype.html --strict-no-select --json
```

Expected: exit code `0` with `ok: true`, `device_frames: 1`, and `errors: 0`.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `size-limit` error | Inline smaller SVG assets and remove unused CSS/JS so total bytes stay below `524288` |
| `external-url` error | Replace CDN links, remote fonts, or external images with inline SVG or data URIs |
| `no-100vh` or `flush-root` error | Remove `100vh` declarations and `max-width` / horizontal padding from `html` and `body` |
| `device-meta-leak` error | Move DB identifiers, spec notes, and harness controls outside `.pa-device` / `[data-device-frame]` |
| `external-annotations` error | Add an annotation container and `<svg>` leader-line layer outside the device frame |
