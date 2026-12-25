# Acceptance Cases · `stitch-m3-mapping`

Synthetic behavioral acceptance cases covering Greenfield, Brownfield, and edge cases.

## Greenfield cases

| ID | Input / scenario | Expected behavior |
|---|---|---|
| **G1** | New project directory with `assets/example-greenfield` (`DESIGN.md` + `m3-tokens.css` + `CardButton.css`) | `detect` returns `greenfield` (`pure-m3-1to1`); `audit --mode greenfield` exits `0` with `0` errors and `m3TokenUsages > 0`. |
| **G2** | Greenfield Stitch screen translated into CSS with raw `#6750A4`, `rgba(10, 20, 30, 0.5)`, and `border-radius: 13px` | `audit --mode greenfield` exits `1` and reports `hardcoded-hex`, `hardcoded-color-fn`, and `arbitrary-radius`. |
| **G3** | Greenfield Stitch screen containing a custom chart widget with no canonical M3 component | Agent binds container/axes/labels to M3 semantic tokens, avoids inventing fake M3 component names, and records the chart in **Exceptions / Non-M3 Elements**. |

## Brownfield cases

| ID | Input / scenario | Expected behavior |
|---|---|---|
| **B1** | Existing Tailwind project (`assets/example-brownfield`) | `detect` returns `brownfield` (`semantic-role-adapter`) with `tailwind-config`, `ui-dependency: tailwindcss`, and `--brand-` signals. |
| **B2** | New Stitch feature card implemented using existing `--surface-card`, `--brand-primary`, and `--radius-md` tokens | `audit --mode brownfield` exits `0`; zero edits to existing `tokens.css` or `tailwind.config.js`. |
| **B3** | Agent leaks `--md-sys-color-primary` inside `:root` or unscoped `.card` in a brownfield project | `audit --mode brownfield` exits `1` reporting `brownfield-global-override` and `brownfield-m3-leak`. |
| **B4** | User explicitly opts into isolated M3 island inside `.m3-scope { ... }` in a brownfield repo | `audit --mode brownfield` exits `0` without flagging scoped `--md-sys-*` declarations. |

## Edge cases

| ID | Input / scenario | Expected behavior |
|---|---|---|
| **E1** | Stitch MCP server unavailable in the host agent | Agent does not fabricate remote screen IDs; switches to local `DESIGN.md` / exported screen spec if provided or asks user to configure Stitch MCP. |
| **E2** | CSS/HTML contains SVG `href="#section-1"`, `rgb(var(--brand-rgb))`, or `#ffffff` inside a comment | `audit` ignores URL fragments, token-wrapped color functions, and commented hex values (zero false positives). |
