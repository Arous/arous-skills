# Report composition guide

## Reading path and evidence

- Lead with a verdict and two or three reasons, not a tool inventory.
- Give each panel one question: system boundary, request path, policy gate, cost, tradeoff, or next action.
- Separate measured values from estimates and sample data. Include units, time range, sources, and assumptions in captions.
- Use charts for quantities; use schematics for branching and enforcement. A table wins when relationships add no information.

## Archify composition checklist

Use the installed Archify `references/explainer-authoring.md` for exact candidate/frontmatter/block syntax; this guide constrains composition rather than maintaining a second renderer schema.

| Content | Composition rule |
|---|---|
| Verdict | Conclusion first, short reasons, explicit scope |
| Native diagrams | At most four on the page; split detail into prose or another artifact |
| Wide branch/policy schematic | Full row, `span=12`; preserve readable labels |
| Comparable quantitative charts | Two `span=6` panels with matching scales where meaningful |
| Summary ERD | At most three entities; label any omitted schema detail |
| Operators and paths | Backtick-escape `<=`, `->`, file paths, and code-like identifiers |
| Images | Embedded data URLs, descriptive `alt`, useful `figcaption` |
| Tables and steps | Concise cells; stable panel/block IDs for feedback |

Retain the **Paired policy-evaluation traces** states: pass, fail, skipped, not reached. Align corresponding gates and identify the first divergence. Use warm-neutral paper, orthogonal routes on a 4px grid, and sparse semantic color; color alone must not carry the outcome.

## Sharp CJK screenshots

Use a Chromium context at 2x device scale. Wait for `document.fonts.ready`, images, and animation completion before capturing the chart/figure rather than the entire browser page. Verify an installed CJK font actually supplies the text. Embed the PNG at half its pixel dimensions or smaller without shrinking labels below reading size. Inspect the image at its final panel width, including light/dark surrounding surfaces.

## Browser acceptance

Collect `pageerror` and console messages of type `error` from navigation onward. Any error is a failing gate, including those from the original report; diagnose ownership without suppressing it.

Compute visible diagram fit failures in the page:

```js
const visible_cannot_fit = [...document.querySelectorAll('.diagram-fit-status')]
  .filter(el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden')
  .filter(el => /cannot.fit|cannot fit|无法|不能|맞지|수 없/i.test(el.textContent))
  .map(el => el.closest('[data-block-type]')?.id || el.textContent.trim());
```

Require `visible_cannot_fit=[]`; inspect all visible status messages too if a renderer uses another locale or fit-status attribute. This check is not proof that all text fits: inspect captures and horizontal overflow at desktop and narrow widths.

Exercise right-click → Save on three target types, reload → numbered pins, badge → edit/Delete, and Copy → clipboard text. Keep Shift+right-click native. Verify viewport clamping near screen edges, Cmd/Ctrl+Enter, Esc, and native Export/Style/Theme/diagram-modal controls. Comments should survive reload in the same browser profile; a fresh profile or another path is a different storage scope.
