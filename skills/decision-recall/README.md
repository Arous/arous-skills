# `decision-recall`

> Version: `1.0.0` · SSOT: [`SKILL.md`](SKILL.md) · Repository: [`arous-skills`](../../README.md)

An append-only ledger of explicit human decisions, recalled as prefill suggestions with scope, supersession, revocation, expiry, and conflicts surfaced. A recall never grants approval.

| Item | Detail |
|---|---|
| Script | `scripts/decisions.mjs` (library + CLI with validate, recall, coverage), Node built-ins only |
| Input | JSONL ledger ([example](assets/example-ledger.jsonl)); answers list with channel and ref for coverage ([example](assets/example-answers.json)) |
| Output | Validation lines or JSON |
| Exit codes | 0 ok · 1 ledger has validation errors · 2 usage or unreadable input |
| Tests | `tests/decisions.test.mjs` (20 cases, node:test, including in-process CLI entrypoint runs) |
| Agent metadata | `agents/openai.yaml` (optional display name and default prompt for hosts that read it) |

## Quick start

```sh
cd skills/decision-recall
node scripts/decisions.mjs validate assets/example-ledger.jsonl
node scripts/decisions.mjs recall assets/example-ledger.jsonl --topic cache-strategy --area web --at 2026-03-01T00:00:00Z
node scripts/decisions.mjs coverage assets/example-ledger.jsonl --answers assets/example-answers.json
node --test tests/decisions.test.mjs
```

Recall output for the synthetic example (abridged):

```json
{
  "authorizes": false,
  "requiresExplicitConfirmation": true,
  "suggestions": [
    { "id": "D-002", "choice": "stale-while-revalidate, 30s", "history": ["D-001"],
      "counterConditions": ["pricing or inventory pages"], "trust": "L1", "prefill": true }
  ],
  "conflicts": [], "candidates": [], "expired": [], "reconfirm": []
}
```

D-003 (an unconfirmed candidate for the api area) does not apply to web. Recalling release-approval returns D-004 with manualOnly true and prefill false. Coverage reports 4 of 6 answers recorded: the same ref on a different channel counts as a separate answer.

## Trust and prefill

| Case | Behaviour |
|---|---|
| L0 or missing trust | Always asked fresh; prior answers are context only |
| L1, top-ranked, no open conflict, not demoted | Prefilled as the recommendation; the person still confirms |
| Any unresolved conflict in the result | Nothing is prefilled until a person records a superseding or revoking entry |
| L2 and above | Rejected by validate; silence is never approval |

## Limitations

- The ledger is a local file; concurrent writers need a single appender or their own locking.
- Topic matching is exact string equality. Choose stable topic names.
- Counter-conditions are returned as text; whether one applies is a judgement for the agent and the person.

## Version History

| Version | Date | Changes |
|---|---|---|
| `1.0.0` | 2026-12-21 | Initial release: append-only validation (earlier-line references, same-scope supersession, single operation, expiry), recall with conflict-safe single prefill, channel-scoped coverage, CLI. |
