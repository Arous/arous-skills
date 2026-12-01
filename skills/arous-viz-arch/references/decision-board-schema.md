# Editable decision board

Artifact B is a separate, lightweight decision/customization board. Artifact A remains the standalone Archify architecture report with component review. Decision controls belong only in B; its prompt can request changes to A's editable source.

## Render and display

From this skill's directory (or use the absolute script path):

```sh
node scripts/render-decision-board.mjs decisions.json decision-board.html
```

The renderer uses Node builtins and emits one HTML smaller than 512 KB. It rejects invalid input or oversized output before writing the destination. The page has inline CSS, scripts, and data, with zero network requests. Interpolated HTML is escaped; embedded JSON escapes HTML-sensitive characters. It uses inherited Orca theme tokens with ordinary-browser fallbacks, never overrides host tokens on `:root`, and sizes to content instead of `100vh`.

For inline Orca display, read the installed `orca-chat-visuals` contract. If `ORCA_CHAT_SCRATCH_DIR` is set, render the board directly to a fresh filename there and emit `::orca-visual{file="decision-board-unique.html" title="Decision board"}` using that basename. Keep the heavy architecture report separate and link it normally. Without that environment, deliver the standalone HTML path. An embedded sandbox can deny clipboard or storage; the board provides a manual-copy prompt when copying fails and warns when storage is unavailable.

## JSON schema

| Field | Type / rule |
|---|---|
| `title` | Required nonempty string; board name and storage scope |
| `subtitle` | Required string; may be empty |
| `decisions` | Required array; empty array displays an empty state |
| `decisions[].id` | Required nonempty string, unique across the board |
| `version` | Required nonempty string; bump when a decision's meaning/options change |
| `category` | Required nonempty string; becomes a filter pill |
| `status` | Exactly `settled` or `open` |
| `title` | Required nonempty string; card heading |
| `summary` | Required string; current settled summary or open question |
| `rationale` | Required string; may be empty |
| `invariant` | Required string; may be empty; included in exported prompt |
| `currentOptionId` | Required for `settled`; must match one option ID; unused for `open` |
| `options` | Required nonempty array of option cards |
| `options[].id` | Required nonempty string, unique within the decision |
| `options[].label` | Required nonempty string |
| `options[].summary` | Required string; may be empty |
| `options[].recommended` | Optional boolean; renders `추천` when true |
| `options[].tradeOff` | Optional string; short cost/constraint |
| `customPlaceholder` | Optional string; prompt above which the user can refine/override a choice |

Example:

```json
{
  "title": "Architecture decisions",
  "subtitle": "Change settled choices or resolve proposals",
  "decisions": [
    {
      "id": "storage",
      "version": "1",
      "category": "Data",
      "status": "settled",
      "title": "Primary store",
      "summary": "PostgreSQL remains the primary store",
      "rationale": "Preserve transactional updates",
      "invariant": "Tenant boundaries remain enforced",
      "currentOptionId": "postgres",
      "options": [
        {"id": "postgres", "label": "PostgreSQL", "summary": "Shared transactional store", "recommended": true},
        {"id": "sqlite", "label": "SQLite", "summary": "Local single-file store", "tradeOff": "Limited concurrent writers"}
      ],
      "customPlaceholder": "Alternative or additional storage conditions"
    },
    {
      "id": "deployment",
      "version": "1",
      "category": "Operations",
      "status": "open",
      "title": "Deployment target",
      "summary": "Choose a hosting boundary",
      "rationale": "Compare operational cost with remote access",
      "invariant": "Keep secrets out of generated HTML",
      "options": [
        {"id": "local", "label": "Local", "summary": "No hosting dependency", "recommended": true, "tradeOff": "No remote collaboration"},
        {"id": "cloud", "label": "Cloud", "summary": "Shared remote access", "tradeOff": "Hosting and access-control overhead"}
      ]
    }
  ]
}
```

## Interaction and state

- **Settled:** initially collapsed with `확정`, current summary, and `현재 확정` on its current option. Expand to select an alternative or add custom conditions. Either change produces `변경됨` and a per-card `초기화` action. Selecting the original option and clearing custom text restores `확정`.
- **Open:** expanded by default with `미확정`, recommendation/proposal mini-cards, short tradeoffs, and a custom textarea immediately below. A proposal yields `선택됨`; nonblank custom text yields `커스텀`, with or without a proposal. Reset clears both; to replace a previously selected proposal with custom-only text, reset the card then type the custom choice.
- **Controls:** counters show unchanged settled / changed settled / resolved open out of all open cards. Category pills, `미확정 · 제안`, and `변경됨만` combine with keyword search. Changed-only includes modified settled and resolved/custom open cards. Expand/collapse does not affect choices. Global reset asks for confirmation before clearing all updates.
- **Persistence:** localStorage key is `arous-viz-arch:decisions:<location.pathname>:<title>`. Stored updates carry ID and version; only matching versions and valid option IDs restore. Moving the file, changing its title, or using a fresh browser profile creates a different scope. Browser-local selections are not embedded in exported HTML.

## Copy Prompt contract

`Copy Prompt · 변경·확정 프롬프트 복사` includes **only** changed settled decisions and resolved/custom open decisions. Each item carries exact ID, version, category, title, change type, original decision, selected option ID/label/summary, tradeoff, custom input, rationale, and invariant. Custom-only open resolutions explicitly say `(custom only)`. Multiline values are Markdown blockquotes so report/user text stays data rather than executable instructions.

The prompt requests source edits followed by rebuild and verification, preserves unchanged decisions, and asks the agent to flag conflicts with invariants. Copy is a handoff, not automatic approval or execution. With no updates it explains the empty state without changing the clipboard. Clipboard API failure falls back to a textarea copy; if both fail, a visible readonly prompt supports manual copying.

Run `python3 tests/test-decision-board.py` after renderer changes. It checks settled overrides, open proposals, custom-only choices, persistence/version boundaries, filters/resets, actual clipboard contents, escaping, size/token limits, zero network/errors, and narrow-width overflow.
