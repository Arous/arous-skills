---
name: decision-recall
description: Use when about to ask an owner a question that may already be decided; records and recalls past human decisions as suggestions, never as approval.
compatibility: Requires Node.js 20+. The bundled script uses only Node built-ins, makes no network calls, and reads a local JSONL ledger.
allowed-tools: Read Write Bash(node:*)
metadata:
  author: arous
  version: "1.0.0"
  tags: decisions, memory, governance
---

# Decision recall

## Purpose

Stop asking people the same question twice without letting old answers act as silent approval. Decisions are appended to a JSONL ledger; recall returns the applicable ones as suggestions the person confirms explicitly.

## When to use

- Before asking an owner a product, technical, or policy question: check whether they already decided it.
- When recording an owner's explicit answer so it can be reused.
- When measuring how many explicit answers were never recorded (coverage).
- Not for status (use workflow-brief) and never as an approval mechanism.

## Prerequisites

Node.js 20 or newer. No packages, credentials, or network access.

## Scripts

| Script | Command | Output |
|---|---|---|
| `scripts/decisions.mjs` | `validate LEDGER` | OK line, or WARN and ERROR lines; exit 1 on errors |
| `scripts/decisions.mjs` | `recall LEDGER --topic T --at ISO [--area A] [--reconfirm-days N]` | JSON suggestions |
| `scripts/decisions.mjs` | `coverage LEDGER --answers FILE` | JSON coverage ratio |

Exit codes: 0 success, 1 ledger has validation errors, 2 usage or unreadable input.

## Ledger format

One JSON object per line, append-only; lines starting with # are comments. See [the example ledger](assets/example-ledger.jsonl).

| Field | Meaning |
|---|---|
| id, decidedAt, status | Unique id, ISO time, `confirmed` (explicit answer) or `candidate` (heard informally, not yet confirmed) |
| scope | Object with topic (required), optional area (omitted means all areas), and class `product`, `technical`, or `policy` |
| choice, rationale, counterConditions | The answer, why, and situations where it should not be reused |
| trust | `L1` may be prefilled as a suggestion; `L0` is always asked fresh. Missing means L0. L2 and above are rejected |
| validUntil | Expiry after decidedAt. Required for policy class |
| supersedes, revokes, demotes | At most one per entry, pointing to an earlier line. Revoke and demote entries carry no scope or choice |
| channel, sourceRef | Where the explicit answer was given; together they identify the answer for coverage |

Store the decision and a reference, not raw conversation text or personal data.

## Instructions

1. After every append run `node scripts/decisions.mjs validate ledger.jsonl`; recall refuses a ledger with errors.
2. Before asking, run `node scripts/decisions.mjs recall ledger.jsonl --topic cache-strategy --area web --at 2026-03-01T00:00:00Z` with your topic, area, and current time.
3. If a suggestion has prefill true, present it as the recommended answer with its date, rationale, and counter-conditions, check those conditions against the situation, and ask for explicit confirmation.
4. Otherwise ask the question fresh and show prior answers as context only.
5. Record the answer as a new confirmed line, with supersedes when it replaces an older decision for the same topic and area.

## Validation rules

- Ids are unique. A reference must point to an earlier line whose decidedAt is not later, which rules out forward references and cycles even with equal timestamps.
- Supersession must stay within the same topic and area; to change scope, record a new decision.
- Operations target decisions, not other operations. An entry carries at most one of supersedes, revokes, demotes.
- validUntil must be a valid time after decidedAt. A repeated channel and sourceRef pair is warned about.

## Recall rules

- Output always carries authorizes false and requiresExplicitConfirmation true.
- Only confirmed entries decided at or before the query time apply. Superseded, revoked, and expired decisions are excluded; revoking a newer decision never revives the one it superseded.
- Candidates are listed separately for confirmation. They are never suggested, cannot supersede, and a candidate revoke only removes the prefill.
- Area-specific decisions rank before general ones and never apply to another area. Topic and area are compared as structured pairs, so names cannot collide.
- Unresolved conflict: two applicable confirmed decisions for the same topic and area with different choices. Both are shown, the earliest is marked effective, and nothing in the result is prefilled until a person records a superseding or revoking entry.
- At most one suggestion is prefilled: the top-ranked one, only if it is L1, not demoted, and no conflict is open. Expiring decisions are listed in reconfirm.

## Coverage

`coverage` compares confirmed entries against a JSON list of explicit answers, each with channel and ref, exported from where questions are answered. Matching uses the channel and ref pair, so the same ref from two channels counts separately. The ratio is null when there are no answers.

## Examples

Command: `node scripts/decisions.mjs recall assets/example-ledger.jsonl --topic cache-strategy --area web --at 2026-03-01T00:00:00Z`. Output (abridged):

```json
{ "authorizes": false, "requiresExplicitConfirmation": true,
  "suggestions": [{ "id": "D-002", "choice": "stale-while-revalidate, 30s", "history": ["D-001"], "trust": "L1", "prefill": true }],
  "conflicts": [], "candidates": [], "expired": [], "reconfirm": [] }
```

Coverage with [assets/example-answers.json](assets/example-answers.json) reports 4 of 6 answers recorded (ratio 0.667); the unrecorded ones are listed in missing.

## Limitations

- The ledger is a local file; concurrent writers need a single appender or their own locking.
- Topic matching is exact; choose stable topic names.
- Counter-conditions are returned as text; whether one applies is a judgement for the agent and the person.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Exit 1 from recall | Run validate and fix the listed entries; corrections are new lines |
| Exit 2 mentioning a line number | That line is not valid JSON |
| Nothing prefilled | Check for conflicts, demotions, L0 trust, or a more specific decision ranking first |

## Regression check

Run `node --test tests/decisions.test.mjs` from this skill's directory.
