---
name: stitch-m3-mapping
description: Use when mapping Google Stitch screens (MCP / DESIGN.md) 1:1 to m3.material.io in Greenfield (pure M3) or Brownfield (existing-style) projects.
compatibility: Requires Node.js 20+ for the bundled read-only audit script (Node built-ins only, no network, no writes). Stitch screen fetching requires a configured Stitch MCP server in the host agent.
allowed-tools: Read Grep Glob Bash(node:*)
metadata:
  author: arous
  version: "1.0.1"
  tags: design-system, material-design-3, stitch, mcp, frontend, greenfield, brownfield
---

# Stitch to Material Design 3 (`m3.material.io`) 1:1 Mapping

## Purpose

Translate Google Stitch UI screens (`DESIGN.md` / Stitch MCP) into production UI code with strict 1:1 mapping to Material Design 3 (`m3.material.io`) specifications. Eliminate arbitrary hardcoded "AI slop" styling while explicitly branching between **Greenfield** (pure M3 adoption) and **Brownfield** (existing-style preservation via semantic-role adaptation).

## When to use

- Converting Stitch mockups into code (Web CSS/Tailwind, `@material/web`, Flutter, or Jetpack Compose) with strict token and component parity.
- Enforcing `m3.material.io` color roles, type scale, shape corners, surface containers, and state layers across multi-screen interfaces.
- Integrating Stitch-generated screens into an existing styled repository without overwriting brand colors, typography, or global stylesheets.

Do **not** use this skill for pure backend tasks, non-UI refactors, or bespoke art-direction projects where the team intentionally rejects systematic design tokens.

## Prerequisites

- **Node.js 20+** for the offline, read-only `scripts/audit-m3-mapping.mjs` helper (Node built-ins only; no network calls, no file writes).
- **Stitch MCP** configured in the host agent (for example `https://stitch.googleapis.com/mcp` or a local MCP bridge) when fetching live screens from Google Stitch. If MCP is unavailable, offline mapping and auditing still work from a local `DESIGN.md` or exported screen spec.

## Instructions

### Mode selection: Greenfield vs Brownfield

Always run mode detection **before** writing or modifying UI code:

```sh
node scripts/audit-m3-mapping.mjs detect <project-dir>
```

| Detected mode | Criteria | Default strategy |
|---|---|---|
| `greenfield` | No established theme/token system found, or the user explicitly requests pure Material Design 3 adoption | Pure M3 1:1 token and component mapping (`--md-sys-*`, `MaterialTheme.colorScheme`, etc.) |
| `brownfield` | Existing `tailwind.config.*`, `components.json` (shadcn/ui), UI library dependencies, non-M3 CSS custom property theme (`:root`), `DESIGN.md`, or theme files detected | Preserve existing brand styles via extract-first + semantic-role adapter (`Stitch → M3 Role → existing token/component`) |

**Safety gate:** Never overwrite existing global stylesheets or silently convert a detected `brownfield` repository into pure M3 without explicit user confirmation. When detection signals are ambiguous, state the detected signals and confirm the intended mode before editing files.

### Greenfield workflow (Pure M3 1:1 mapping)

Use this workflow for new projects or repositories explicitly adopting Material Design 3 as the single source of truth. Follow [references/m3-mapping-matrix.md](references/m3-mapping-matrix.md) for exact token tables.

1. **Preflight Stitch input.** Verify Stitch MCP connectivity and fetch the target screen layout and `DESIGN.md` metadata. If MCP is not configured, read the user-supplied local `DESIGN.md` or screen spec and note that live fetch was skipped.
2. **Establish the 3-tier M3 token baseline.** Place token definitions in a dedicated token file (`m3-tokens.css` or `*.tokens.css` with header marker `/* m3-token-definitions */`) using `md.ref.*` → `md.sys.*` → `md.comp.*` layering.
3. **Map every Stitch element 1:1 to `m3.material.io`.**
   - **Colors:** Map hex fills strictly to color roles (`primary`, `on-primary`, `primary-container`, `surface`, `surface-container-*`, `outline`, etc.).
   - **Typography:** Map text nodes to the M3 Type Scale (`Display`, `Headline`, `Title`, `Body`, `Label` × `Large`/`Medium`/`Small`).
   - **Shape & spacing:** Map radii to M3 shape tokens (`None` 0dp through `Full`) and spacing to the 4dp/8dp grid.
   - **Elevation & states:** Map surfaces to tonal `surface-container` tiers and apply standard state-layer opacities (`hover` 8%, `focus` 10%, `pressed` 10%, `dragged` 16%, disabled 12%/38%).
   - **Components:** Map buttons, cards, dialogs, and navigation directly to official M3 variants for the target stack.
4. **Log exceptions explicitly.** Do not invent silent one-off overrides for elements lacking an official M3 equivalent (complex charts, canvas editors, bespoke data grids). Record them in the **Exceptions / Non-M3 Elements** table with justification and fallback tokens.
5. **Verify with the offline audit script.** Run:
   ```sh
   node scripts/audit-m3-mapping.mjs audit <target-path> --mode greenfield
   ```
   Require exit code `0` (zero hardcoded hex/color-fn literals and zero arbitrary pixel radii outside token definition files).

### Brownfield workflow (Existing-style preservation)

Use this workflow when a repository already has an established visual system (Tailwind/shadcn, custom CSS variables, MUI/Chakra/AntD, etc.). Follow [references/greenfield-vs-brownfield.md](references/greenfield-vs-brownfield.md) for full adapter patterns.

1. **Extract existing tokens and primitives first.** Inventory existing CSS custom properties (`--brand-*`, `--color-*`, `--surface-*`, etc.), Tailwind theme extensions, font declarations, and reusable UI components (`Button`, `Card`, `Dialog`, `Input`). If generating new screens in Stitch, sync those existing tokens into `DESIGN.md` before fetching layouts.
2. **Apply the semantic-role adapter (default).** Translate along the chain `Stitch element → M3 semantic role (contrast pairing, surface tier, interactive state accessibility) → existing project token & component`. Reuse existing UI primitives rather than introducing parallel M3 components.
3. **Avoid global M3 bleed.** Do **not** declare or consume raw `--md-sys-*` / `--md-ref-*` tokens in unscoped component stylesheets or inject resets into global `:root`, `html`, `body`, or `*` blocks.
4. **Optional scoped M3 isolation.** Only when the user explicitly requests pure M3 on an isolated new route or widget inside a brownfield repo, confine all M3 tokens and rules inside an explicit scope container (`.m3-scope` or `[data-m3-scope]`, or a CSS Module) so existing routes remain untouched.
5. **Verify with the audit script and diff guard.** Run:
   ```sh
   node scripts/audit-m3-mapping.mjs audit <target-path> --mode brownfield
   ```
   Confirm exit code `0`, then inspect `git diff` to verify zero unintended changes to existing global stylesheets or unrelated theme files.

## Scripts

| Script | Command | Exit codes |
|---|---|---|
| `scripts/audit-m3-mapping.mjs` | `node scripts/audit-m3-mapping.mjs detect <dir> [--format json\|text]` | `0` detected · `2` invalid arguments or unreadable directory |
| `scripts/audit-m3-mapping.mjs` | `node scripts/audit-m3-mapping.mjs audit <target> --mode <greenfield\|brownfield> [--allow-prefix <prefix>] [--format json\|text]` | `0` pass (0 errors) · `1` violations found · `2` invalid arguments or unreadable path |

The script uses only `node:fs/promises`, `node:path`, and `node:url`. It performs zero writes, zero network access, and zero subprocess execution. Files named `tokens.css`, `theme.css`, `m3-tokens.css`, `*.tokens.css`, or containing `/* m3-token-definitions */` are treated as token-definition files and exempted from hardcoded color/radius literal checks (brownfield global-override checks still apply).

## Output contract

After completing a mapping task, report four concise sections:

1. **Mode & detection signals** — Chosen mode (`greenfield` or `brownfield`), detected signals, and whether pure M3, adapter mapping, or `.m3-scope` isolation was applied.
2. **1:1 mapping table** — Stitch element → M3 semantic role → emitted token/component (or existing repo token in brownfield mode).
3. **Exceptions / non-M3 elements** — Any component or visual property without a clean 1:1 equivalent, with rationale and fallback token.
4. **Audit result & diff guard** — Exact `audit-m3-mapping.mjs` exit code, summary counts, and (for brownfield) confirmation that existing global styles have no unintended diff.

## Examples

Run against the bundled synthetic fixtures:

```sh
node scripts/audit-m3-mapping.mjs detect assets/example-greenfield
# Expected: mode=greenfield, exit 0

node scripts/audit-m3-mapping.mjs detect assets/example-brownfield
# Expected: mode=brownfield (tailwind.config.js, tailwindcss, --brand-*), exit 0

node scripts/audit-m3-mapping.mjs audit assets/example-greenfield --mode greenfield
# Expected: 0 errors, exit 0 (M3 token usage detected)

node scripts/audit-m3-mapping.mjs audit assets/example-brownfield --mode brownfield
# Expected: 0 errors, exit 0 (no unscoped --md-sys-* or global overrides)
```

## Limitations

- Static auditing cannot render a live browser, measure actual computed layout parity, or mathematically verify rendered WCAG contrast ratios across themes.
- Stitch MCP authentication, project listing, and remote screen generation are handled by the host agent outside the bundled script.

## Habits to drop

| Default LLM habit | Skill rule |
|---|---|
| Skipping `detect` and emitting `--md-sys-*` directly in Tailwind/shadcn repos | Always run `audit-m3-mapping.mjs detect <project-dir>` first and preserve existing styles in `brownfield` mode |
| Hardcoding hex colors or arbitrary pixel radii inside component CSS | Route visual values through `*.tokens.css` (greenfield) or existing project tokens (brownfield) |
| Injecting M3 resets or variables into global `:root`, `html`, `body`, or `*` | Keep brownfield M3 tokens strictly inside `.m3-scope` / `[data-m3-scope]` when explicitly requested |
| Inventing silent one-off overrides for non-M3 widgets | Log every non-standard component in the **Exceptions / Non-M3 Elements** table with fallback tokens |
| Claiming visual parity from static script exit `0` alone | Pair `audit-m3-mapping.mjs` with rendered screenshot/browser QA for contrast and layout parity |
- Complex data visualizations, rich-text editors, and custom canvas widgets have no canonical 1:1 M3 component and require documented exceptions.
- Detection skips `node_modules`, `.git`, `dist`, `build`, `.next`, and `coverage`, and bounds traversal depth/file counts on very large monorepos.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Stitch MCP tools unavailable | Remote Stitch MCP server not configured or missing auth in host agent | Work from a local exported `DESIGN.md` / screen spec, or ask the user to configure Stitch MCP in the host settings |
| Brownfield repo detected as `greenfield` | Theme tokens live outside standard files or use unusual filenames | Pass `--mode brownfield` explicitly and list the actual token files during extract-first inventory |
| Greenfield repo detected as `brownfield` | Starter template includes unused `tailwind.config.*` or placeholder CSS variables | Confirm with the user whether to preserve the starter theme (`brownfield`) or explicitly switch to pure M3 (`greenfield`) |
| False-positive hardcoded hex/rgb in token file | Token definitions placed in a file not matching default exemptions | Rename to `*.tokens.css` / `m3-tokens.css` or add `/* m3-token-definitions */` at the top of the token file |
| `brownfield-m3-leak` on an intentional M3 island | `--md-sys-*` rules sit outside a scope container | Wrap them inside `.m3-scope { ... }` or `[data-m3-scope] { ... }`, or pass `--allow-prefix --md-` when the repo explicitly permits M3 prefixes |

## Regression check

Run the bundled unit and CLI test suite from this skill's directory:

```sh
node --test tests/audit-m3-mapping.test.mjs
```

Behavioral acceptance cases for both modes and edge cases: [tests/acceptance-cases.md](tests/acceptance-cases.md).
