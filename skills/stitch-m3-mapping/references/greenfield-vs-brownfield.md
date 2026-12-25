# Greenfield vs Brownfield Mapping Playbook

Choose the workflow based on whether the repository already owns an established visual design system.

## 1. Side-by-side comparison

| Dimension | Greenfield (Pure M3) | Brownfield (Preserve Existing Style) |
|---|---|---|
| **Target repository** | New app/prototype, or explicit full M3 migration | Existing product with Tailwind/shadcn, custom CSS vars, MUI/Chakra/AntD, or brand tokens |
| **Source of visual values** | `m3.material.io` token system (`--md-sys-*`, M3 shape & type scale) | Existing repository tokens and UI primitives |
| **Mapping pipeline** | `Stitch → M3 token → M3 component` | `Stitch → M3 semantic role → Existing token / Existing component` |
| **What is borrowed from M3** | Full visual + structural + state specification | Structural role hierarchy, `on-*` contrast pairing, elevation order, state-layer discipline |
| **Global CSS policy** | Define `--md-ref-*` / `--md-sys-*` once in dedicated token file (`/* m3-token-definitions */`) | Do **not** modify global `:root`, `html`, `body`, or `*` with `--md-sys-*` overrides |
| **Component policy** | Use official M3 variants (`@material/web`, Compose `material3`, Flutter M3, or M3 CSS primitives) | Reuse existing repo components (`Button`, `Card`, `Dialog`, etc.) first |
| **Verification gate** | `audit --mode greenfield` (0 hardcoded literals, 0 arbitrary radii) | `audit --mode brownfield` (0 unscoped M3 leaks, 0 global overrides) + clean `git diff` on existing theme files |

---

## 2. Greenfield playbook (Pure M3)

1. **Create an M3-locked `DESIGN.md`.** Declare color seed/roles, typography scale, shape corners, and spacing grid explicitly so Stitch generates consistent screens instead of generic neon gradients.
2. **Isolate token definitions.** Put all raw hex values and base palette scales exclusively inside one token file named `m3-tokens.css` or `*.tokens.css` (and include `/* m3-token-definitions */` at the top).
3. **Build consumers with semantic roles only.** Feature stylesheets and components reference `--md-sys-*` (or `MaterialTheme.colorScheme` / `Theme.of(context).colorScheme`), never raw `#RRGGBB`, `rgba(...)`, or arbitrary pixel radii like `13px`.
4. **Support light & dark schemes from day one.** Swapping `--md-sys-color-*` values under `[data-theme="dark"]` or `@media (prefers-color-scheme: dark)` inside the token file updates every component automatically.
5. **Run the audit:** `node scripts/audit-m3-mapping.mjs audit <src> --mode greenfield`.

---

## 3. Brownfield playbook (Preserve existing style)

Applying raw M3 1:1 mapping to an existing styled codebase causes visual clashes (unexpected purple/tonal palettes, overly rounded corners, font drift, global reset breakage). Use the three preservation strategies below in order of preference.

### Strategy 1: Reverse-extract existing tokens into `DESIGN.md` (before Stitch generation)

If you are still creating screens in Stitch for an existing app, feed the repo's real visual identity to Stitch first:

1. Read existing theme files (`tailwind.config.*`, `tokens.css`, `globals.css`, `components.json`, font imports).
2. Document actual brand primary/secondary colors, surface colors, border radius tokens, typography scale, and spacing unit in `DESIGN.md`.
3. Prompt Stitch to generate new screens **using that `DESIGN.md`**, keeping layout inspiration from M3 while honoring existing brand aesthetics.

### Strategy 2: Semantic-role adapter (default when translating Stitch screens)

Borrow M3's **role contract**, not its default Google appearance:

```text
Stitch button (filled accent, 12px radius, bold label)
  → M3 semantic role: primary / on-primary / shape-medium / label-large
  → Existing repo token: var(--brand-primary) / var(--brand-on-primary) / var(--radius-md)
  → Existing repo component: <Button variant="primary">
```

Example CSS adapter (no `--md-sys-*` leaked into feature code):

```css
.feature-card {
  background: var(--surface-card);
  color: var(--text-primary);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
}

.feature-card__action {
  background: var(--brand-primary);
  color: var(--brand-on-primary);
  border-radius: var(--radius-sm);
}
```

Example Tailwind mapping rule:
- Map `primary` → `bg-primary text-primary-foreground` (existing theme key)
- Map `surfaceContainerLow` → `bg-muted` or `bg-card`
- Map `outlineVariant` → `border-border`
- Avoid arbitrary Tailwind bracket values like `bg-[#6750A4]` or `rounded-[13px]`

### Strategy 3: Scoped M3 isolation (opt-in gradual migration)

Only when the user explicitly wants an isolated new route or widget to render true Material Design 3 inside an existing styled app:

1. Do **not** touch global `:root`, `html`, `body`, or `*` selectors.
2. Wrap all M3 tokens and rules inside an explicit scope container (`.m3-scope` or `[data-m3-scope]`):

```css
.m3-scope {
  --md-sys-color-primary: #6750a4;
  --md-sys-color-on-primary: #ffffff;
  --md-sys-color-surface: #fef7ff;
  --md-sys-color-on-surface: #1d1b20;
}

.m3-scope .cta-button {
  background: var(--md-sys-color-primary);
  color: var(--md-sys-color-on-primary);
}
```

3. Note: Keep literal hex values inside the dedicated scoped token file (`*.tokens.css` or `/* m3-token-definitions */`) if you want clean separation between token definitions and component rules. `audit-m3-mapping.mjs` recognizes `.m3-scope` and `[data-m3-scope]` blocks and permits `--md-sys-*` inside them during brownfield audits.

---

## 4. Pre-merge diff guard checklist (Brownfield)

Before finalizing any brownfield mapping change:

- [ ] `node scripts/audit-m3-mapping.mjs detect <project-dir>` was executed before editing.
- [ ] `node scripts/audit-m3-mapping.mjs audit <target> --mode brownfield` exits with code `0`.
- [ ] `git diff` confirms zero unintended edits to existing global stylesheets (`globals.css`, `index.css`, `tailwind.config.*`, `tokens.css`).
- [ ] Existing shared components were reused rather than duplicated with parallel M3 versions.
- [ ] Every non-mappable Stitch element is recorded in the Exceptions table.
