# Material Design 3 (`m3.material.io`) 1:1 Mapping Matrix

Reference specification for translating Google Stitch screen elements (`DESIGN.md` / Stitch MCP) into Material Design 3 tokens and components.

## 1. Three-tier token architecture

M3 organizes design decisions into three strict layers. Never skip tiers by hardcoding reference palettes directly into components.

| Tier | Prefix | Purpose | Example |
|---|---|---|---|
| **Reference** (`ref`) | `--md-ref-*` | Raw palette values, font families, base scales | `--md-ref-palette-primary40` |
| **System** (`sys`) | `--md-sys-*` | Semantic roles (theme-aware, light/dark swappable) | `--md-sys-color-primary`, `--md-sys-typescale-title-medium-font` |
| **Component** (`comp`) | `--md-comp-*` | Component-scoped bindings referencing `sys` tokens | `--md-filled-button-container-color` |

## 2. Color roles

Always pair container/surface roles with their matching `on-*` role to preserve contrast invariants.

| Stitch visual concept | M3 system color role | Web CSS custom property | Purpose |
|---|---|---|---|
| Primary CTA / active accent | `primary` | `--md-sys-color-primary` | High-emphasis fills, active indicators |
| Text/icon on primary | `onPrimary` | `--md-sys-color-on-primary` | Foreground paired with `primary` |
| Soft primary highlight / chip | `primaryContainer` | `--md-sys-color-primary-container` | Tonal buttons, selected chips, FAB container |
| Text/icon on primary container | `onPrimaryContainer` | `--md-sys-color-on-primary-container` | Foreground paired with `primaryContainer` |
| Secondary emphasis | `secondary` / `secondaryContainer` | `--md-sys-color-secondary` | Less prominent controls and filter accents |
| Tertiary complementary accent | `tertiary` / `tertiaryContainer` | `--md-sys-color-tertiary` | Balanced contrast accents |
| Error / destructive | `error` / `errorContainer` | `--md-sys-color-error` | Validation failures, destructive actions |
| Page background | `surface` | `--md-sys-color-surface` | Default viewport canvas |
| Primary readable foreground | `onSurface` | `--md-sys-color-on-surface` | Headings, body copy, standard icons |
| Secondary readable foreground | `onSurfaceVariant` | `--md-sys-color-on-surface-variant` | Helper text, captions, inactive icons |
| Flat recessed surface | `surfaceContainerLowest` | `--md-sys-color-surface-container-lowest` | Lowest emphasis card/panel |
| Subtle elevated panel | `surfaceContainerLow` | `--md-sys-color-surface-container-low` | Outlined/elevated cards, sidebars |
| Standard container | `surfaceContainer` | `--md-sys-color-surface-container` | Navigation bars, grouped panels |
| Raised surface | `surfaceContainerHigh` | `--md-sys-color-surface-container-high` | Dialogs, sheets, menus |
| Topmost raised surface | `surfaceContainerHighest` | `--md-sys-color-surface-container-highest` | Search bars, tooltips, switch tracks |
| Hairline divider / strong border | `outlineVariant` / `outline` | `--md-sys-color-outline-variant` / `--md-sys-color-outline` | Subtle rules vs interactive input borders |
| Modal backdrop | `scrim` | `--md-sys-color-scrim` | Backdrop behind modals and drawers |
| Inverse toast / snackbar | `inverseSurface` / `inverseOnSurface` | `--md-sys-color-inverse-surface` | Snackbar and high-contrast popovers |

## 3. Typography scale

Map every text node to one of the 15 M3 scale slots (`role × size`). Avoid ad-hoc font-size/line-height pairs in component styles.

| Role | Size | Typical use | Default size / line-height | Weight |
|---|---|---|---|---|
| **Display** | Large / Medium / Small | Hero titles, splash metrics | `57/64` · `45/52` · `36/44` px | 400 |
| **Headline** | Large / Medium / Small | Section headers, modal titles | `32/40` · `28/36` · `24/32` px | 400 |
| **Title** | Large / Medium / Small | Top app bar, card headers, tabs | `22/28` · `16/24` · `14/20` px | 400–500 |
| **Body** | Large / Medium / Small | Paragraphs, descriptions, table cells | `16/24` · `14/20` · `12/16` px | 400 |
| **Label** | Large / Medium / Small | Buttons, badges, nav labels, chips | `14/20` · `12/16` · `11/16` px | 500 |

## 4. Shape scale (corner radius)

Allowed M3 corner-radius tokens (aligned to `audit-m3-mapping.mjs` shape checks):

| Token | Value | Typical component |
|---|---|---|
| `None` | `0px` | Full-bleed banners, sharp dividers |
| `ExtraSmall` | `4px` | Text fields (top corners), tooltips, snackbars |
| `Small` | `8px` | Chips, small buttons, menu popovers |
| `Medium` | `12px` | Cards, standard controls |
| `Large` | `16px` | Large cards, FABs, navigation drawers |
| `ExtraLarge` | `28px` | Dialogs, bottom sheets, extra-large FABs |
| `Full` | `9999px` / `50%` | Pill buttons, avatars, switches, badges |

## 5. Elevation, spacing, and state layers

- **Spatial grid:** Use multiples of `4dp/4px` (preferred major increments `8px`, `12px`, `16px`, `24px`, `32px`).
- **Elevation:** Prefer tonal separation (`surfaceContainerLowest` → `surfaceContainerHighest`) paired with M3 shadow levels `0`–`5`.
- **State layer opacities** (overlay applied using the content/`on-*` color):

| State | Opacity |
|---|---|
| `hover` | `8%` (`0.08`) |
| `focus` | `10%` (`0.10`) |
| `pressed` | `10%` (`0.10`) |
| `dragged` | `16%` (`0.16`) |
| `disabled` container | `12%` (`0.12`) |
| `disabled` content | `38%` (`0.38`) |

## 6. Component 1:1 parity across target stacks

| Stitch / M3 component | Web (`@material/web`) | Web (CSS / Tailwind adapter) | Flutter (`material.dart`) | Jetpack Compose (`material3`) |
|---|---|---|---|---|
| Filled button | `<md-filled-button>` | `<button class="btn-filled">` | `FilledButton` | `Button` |
| Tonal button | `<md-filled-tonal-button>` | `<button class="btn-tonal">` | `FilledButton.tonal` | `FilledTonalButton` |
| Elevated button | `<md-elevated-button>` | `<button class="btn-elevated">` | `ElevatedButton` | `ElevatedButton` |
| Outlined button | `<md-outlined-button>` | `<button class="btn-outlined">` | `OutlinedButton` | `OutlinedButton` |
| Text button | `<md-text-button>` | `<button class="btn-text">` | `TextButton` | `TextButton` |
| Card | Surface container `div`/`article` | `.card` (flat/outlined/elevated) | `Card` / `Card.filled` / `Card.outlined` | `Card` / `ElevatedCard` / `OutlinedCard` |
| Text field | `<md-outlined-text-field>` / `<md-filled-text-field>` | `<input>` + label/supporting slot | `TextField` / `TextFormField` | `OutlinedTextField` / `TextField` |
| Dialog | `<md-dialog>` | `<dialog>` with `surface-container-high` | `AlertDialog` | `AlertDialog` |
| Navigation bar | `<nav>` (bottom bar) | Mobile bottom bar (`surface-container`) | `NavigationBar` | `NavigationBar` |
| Navigation rail | `<nav>` (compact rail) | Vertical rail (`surface`) | `NavigationRail` | `NavigationRail` |
| Navigation drawer | `<nav>` (side drawer) | Side panel (`surface-container-low`) | `NavigationDrawer` | `ModalNavigationDrawer` |
| Chip | `<md-assist-chip>` / `<md-filter-chip>` | `.chip` (`shape-small`) | `FilterChip` / `AssistChip` | `FilterChip` / `AssistChip` |
| Switch / Checkbox | `<md-switch>` / `<md-checkbox>` | Native input + accessible states | `Switch` / `Checkbox` | `Switch` / `Checkbox` |

## 7. Exception protocol (non-M3 elements)

When Stitch produces an element with no canonical 1:1 M3 component (for example, bespoke charts, timeline canvases, rich code editors, or brand hero illustrations):

1. Do **not** fake an M3 component name or scatter hardcoded hex values to match the screenshot.
2. Bind container background, borders, text, and focus rings to valid semantic tokens (`surface-container*`, `outline-variant`, `on-surface`, etc.).
3. Record the element in the output **Exceptions / Non-M3 Elements** table with: Stitch element name, reason no 1:1 M3 component exists, fallback tokens used, and owner/follow-up note.
