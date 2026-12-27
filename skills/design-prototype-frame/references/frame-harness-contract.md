# Device-Frame Harness & SVG Leader-Line Contract

Reusable implementation pattern for standalone HTML design prototypes that work identically in Orca inline embeds (`::orca-visual`) and standalone desktop/mobile browsers.

## 1. Flush Outer Shell (No `100vh`, No `html`/`body` Framing)

```css
html, body { margin: 0; padding: 0; background: transparent; color: var(--foreground, #171717); font-family: var(--font-sans, system-ui, -apple-system, sans-serif); }
.proto-stage { position: relative; padding: 14px 12px 24px; background: var(--background, #f6f7f9); }
```

- Never define `100vh`, `max-width`, side padding, or centering directly on `html` or `body`.
- Scope mockup theme tokens (`[data-theme="dark"]`, `[data-theme="light"]`, `[data-theme="paper"]`) strictly onto `.pa-device` (or `[data-device-frame]`).

## 2. Logical `1440×900` Desktop & Centered `375×812` Mobile Frames

```html
<div class="proto-stage" data-viewport="desktop">
  <div class="proto-toolbar" data-harness><!-- viewport / theme / annotation toggle --></div>
  <div class="proto-board">
    <aside class="proto-notes proto-notes-left" data-annotations>
      <div class="proto-note" data-target="anchor-id">...</div>
    </aside>
    <div class="device-scale-box">
      <div class="pa-device" data-device-frame>
        <!-- ONLY REAL TARGET UI HERE -->
      </div>
    </div>
    <aside class="proto-notes proto-notes-right" data-annotations>
      <div class="proto-note" data-target="anchor-id-2">...</div>
    </aside>
    <svg class="proto-leaders" aria-hidden="true"></svg>
  </div>
</div>
```

- **Desktop**: Give `.pa-device` fixed logical `width: 1440px; height: 900px; transform-origin: top left;` and scale it dynamically to fit `.device-scale-box` (adjusting `.device-scale-box` width/height to `1440 * scale × 900 * scale`). Convert pointer coordinates back via `(clientX - rect.left) / scale`.
- **Mobile**: Give `.pa-device` fixed `width: 375px; height: 812px;` centered inside the middle grid column (`margin: 0 auto`).

## 3. Clamped SVG Leader Lines (Zero Slashing / Zero Orphans)

When positioning SVG `<path>` connectors between each `.proto-note[data-target]` card and its target element inside `.pa-device`:

1. Read bounding boxes relative to `.proto-board` (`getBoundingClientRect()`).
2. **Suppress hidden anchors**: if the target element has `width < 2 || height < 2` or is inside a `display: none` branch for the current tab/viewport, hide the matching annotation card (`hidden` / `display: none`) and skip its SVG path (prevents stray `(0, 0)` lines and orphan cards).
3. **Nearest-edge attachment**: attach the line from the note card's facing edge (`right` edge for left-column notes, `left` edge for right-column notes, `bottom`/`top` for top/bottom rows) to the **nearest** edge of the target anchor—never slash across unrelated inner chrome or panels.
4. **Viewport clamping**: clamp anchor Y coordinates inside the visible `.pa-device` frame bounds when an anchor scrolls off-screen inside a scrollable inner container.
5. Recompute leader lines on `ResizeObserver`, scroll inside `.pa-device`, viewport switch, theme switch, tab switch, and drawer open/close.

## 4. Device-Frame Leak Checklist

Keep these **out** of `.pa-device`:
- Raw SQLite/Postgres table names (unless the product itself is a DB admin console)
- Design mapping tables, wireframe legends, PR slice labels, or "모바일 카드 / 데스크톱 표" copy
- Viewport switcher, theme switcher (unless the real app has one), or annotation toggle buttons
