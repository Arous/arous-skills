import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { parseLedger, validateLedger, recall, coverage, main } from '../scripts/decisions.mjs';

const ANSWERS = fileURLToPath(new URL('../assets/example-answers.json', import.meta.url));
const LEDGER = fileURLToPath(new URL('../assets/example-ledger.jsonl', import.meta.url));
const AT = '2026-03-01T00:00:00Z';
// Synthetic decision days: January 2026 at 09:00 UTC.
const day = (n) => new Date(Date.UTC(2026, 0, n, 9)).toISOString();
const d = (id, n, extra = {}) => ({
  id, status: 'confirmed', decidedAt: day(n), trust: 'L1',
  scope: { class: 'technical', topic: 'retry-policy' }, choice: `choice-${id}`, ...extra,
});
const op = (id, n, extra) => ({ id, status: 'confirmed', decidedAt: day(n), ...extra });
const ids = (list) => list.map((x) => x.id);
const errs = (entries) => validateLedger(entries).errors.join('\n');
const capture = () => { const io = { stdout: '', stderr: '' }; io.out = (s) => { io.stdout += s; }; io.err = (s) => { io.stderr += s; }; return io; };

test('the fixture day helper yields fixed ISO timestamps', () => {
  assert.deepEqual([day(1), day(31)], ['2026-01-01T09:00:00.000Z', '2026-01-31T09:00:00.000Z']);
});

test('parseLedger skips blanks and comments and reports the bad line number', () => {
  assert.equal(parseLedger('# c\n\n{"id":"A"}\n').length, 1);
  assert.throws(() => parseLedger('{"id":"A"}\n{oops\n'), /line 2/);
});

test('validateLedger accepts a well-formed ledger', () => {
  assert.deepEqual(validateLedger([d('A', 1), d('B', 2, { supersedes: 'A' }), op('R', 3, { revokes: 'B' })]).errors, []);
});

test('validateLedger rejects duplicate ids, unknown or forward references and bad status', () => {
  const text = errs([d('A', 1), d('A', 2), d('B', 3, { supersedes: 'Z' }), d('C', 1, { supersedes: 'B' }), d('E', 4, { status: 'maybe' }), op('F', 5, { revokes: 'F' })]);
  assert.match(text, /duplicate id 'A'/);
  assert.match(text, /'B'.*unknown.*'Z'/);
  assert.match(text, /'C'.*earlier/);
  assert.match(text, /'E'.*status/);
  assert.match(text, /'F'.*itself/);
});

test('same-time cycles and references to later lines are rejected even with equal timestamps', () => {
  const text = errs([d('A', 1, { supersedes: 'B' }), d('B', 1, { supersedes: 'A' })]);
  assert.match(text, /'A'.*earlier entry, 'B' is later/);
  assert.doesNotMatch(text, /'B'.*earlier/);
  assert.match(errs([op('R', 1, { revokes: 'A' }), d('A', 1)]), /'R'.*earlier/);
});

test('supersession across topic or area, multi-operation entries and operations on operations are rejected', () => {
  assert.match(errs([d('A', 1), d('B', 2, { supersedes: 'A', scope: { class: 'technical', topic: 'other' } })]), /'B'.*across topic or area/);
  assert.match(errs([d('A', 1), d('B', 2, { supersedes: 'A', scope: { class: 'technical', topic: 'retry-policy', area: 'web' } })]), /'B'.*across topic or area/);
  assert.match(errs([d('A', 1), d('B', 2), op('M', 3, { revokes: 'A', demotes: 'B' })]), /'M'.*only one of/);
  assert.match(errs([d('A', 1), op('R', 2, { revokes: 'A' }), op('S', 3, { revokes: 'R' })]), /'S'.*must reference a decision/);
  assert.match(errs([d('A', 1), { ...d('R', 2), revokes: 'A' }]), /'R'.*must not carry a scope or choice/);
});

test('policy decisions need validUntil, expiry must follow decidedAt, and silent-approval trust is refused', () => {
  const text = errs([d('P', 1, { scope: { class: 'policy', topic: 'x' } }), d('S', 2, { trust: 'L2' }), d('X', 3, { validUntil: '2026-01-02T00:00:00Z' }), d('Y', 4, { validUntil: 'soon' })]);
  assert.match(text, /'P'.*validUntil/);
  assert.match(text, /'S'.*L2.*not supported/);
  assert.match(text, /'X'.*validUntil must be after decidedAt/);
  assert.match(text, /'Y'.*validUntil must be an ISO/);
  assert.match(validateLedger([d('W', 1, { trust: undefined })]).warnings.join('\n'), /'W'.*trust/);
});

test('recall never authorizes, requires explicit confirmation, and refuses invalid ledgers', () => {
  const r = recall([d('A', 1)], { topic: 'retry-policy', at: AT });
  assert.deepEqual([r.authorizes, r.requiresExplicitConfirmation, ids(r.suggestions), r.suggestions[0].prefill], [false, true, ['A'], true]);
  assert.throws(() => recall([d('A', 1, { supersedes: 'B' }), d('B', 1, { supersedes: 'A' })], { topic: 'retry-policy', at: AT }), /validation error/);
});

test('supersession chains return only the newest decision with its history', () => {
  const r = recall([d('A', 1), d('B', 2, { supersedes: 'A' }), d('C', 3, { supersedes: 'B' })], { topic: 'retry-policy', at: AT });
  assert.deepEqual([ids(r.suggestions), r.suggestions[0].history], [['C'], ['B', 'A']]);
});

test('expired decisions are excluded; soon-to-expire ones are flagged for reconfirmation', () => {
  const r = recall([
    d('OLD', 1, { validUntil: '2026-02-01T00:00:00Z' }),
    d('SOON', 2, { validUntil: '2026-03-05T00:00:00Z', scope: { class: 'technical', topic: 'retry-policy', area: 'api' } }),
  ], { topic: 'retry-policy', area: 'api', at: AT });
  assert.deepEqual([ids(r.suggestions), r.expired, r.reconfirm], [['SOON'], ['OLD'], ['SOON']]);
});

test('candidates are listed for confirmation but never suggested or allowed to supersede', () => {
  const r = recall([d('A', 1), d('B', 2, { status: 'candidate', supersedes: 'A' })], { topic: 'retry-policy', at: AT });
  assert.deepEqual([ids(r.suggestions), ids(r.candidates), r.candidates[0].supersedes], [['A'], ['B'], 'A']);
});

test('conflicting confirmed decisions are both shown, earliest effective, nothing prefilled anywhere', () => {
  const r = recall([d('A', 1), d('B', 2), d('GEN', 3, { scope: { class: 'technical', topic: 'retry-policy', area: 'web' } })], { topic: 'retry-policy', area: 'web', at: AT });
  assert.deepEqual(r.conflicts, [{ topic: 'retry-policy', area: null, effective: 'A', others: ['B'], resolved: false }]);
  assert.deepEqual(ids(r.suggestions), ['GEN', 'A', 'B']);
  assert.ok(r.suggestions.every((s) => s.prefill === false));
});

test('identical choices are not a conflict; topic and area strings cannot collide', () => {
  assert.deepEqual(recall([d('A', 1, { choice: 'same' }), d('B', 2, { choice: 'same' })], { topic: 'retry-policy', at: AT }).conflicts, []);
  const keys = recall([d('K1', 1, { scope: { class: 'technical', topic: 'a', area: 'b|c' } }), d('K2', 2, { scope: { class: 'technical', topic: 'a|b', area: 'c' } })], { topic: 'a', area: 'b|c', at: AT });
  assert.deepEqual([ids(keys.suggestions), keys.conflicts], [['K1'], []]);
});

test('area-specific decisions apply only to their area; only the most specific one may be prefilled', () => {
  const entries = [d('GEN', 1), d('WEB', 2, { scope: { class: 'technical', topic: 'retry-policy', area: 'web' } })];
  const web = recall(entries, { topic: 'retry-policy', area: 'web', at: AT });
  assert.deepEqual([ids(web.suggestions), web.suggestions.map((s) => s.prefill), web.conflicts], [['WEB', 'GEN'], [true, false], []]);
  assert.deepEqual(ids(recall(entries, { topic: 'retry-policy', area: 'api', at: AT }).suggestions), ['GEN']);
});

test('L0 decisions and decisions without trust are manual-only and never prefilled', () => {
  const r = recall([d('A', 1, { trust: 'L0' })], { topic: 'retry-policy', at: AT });
  assert.deepEqual([r.suggestions[0].manualOnly, r.suggestions[0].prefill], [true, false]);
  assert.equal(recall([d('B', 1, { trust: undefined })], { topic: 'retry-policy', at: AT }).suggestions[0].prefill, false);
});

test('revocations remove a decision without reviving what it superseded; demotions keep it visible without prefill', () => {
  assert.deepEqual(recall([d('A', 1), op('R', 2, { revokes: 'A' })], { topic: 'retry-policy', at: AT }).suggestions, []);
  assert.deepEqual(recall([d('A', 1), d('B', 2, { supersedes: 'A' }), op('R', 3, { revokes: 'B' })], { topic: 'retry-policy', at: AT }).suggestions, []);
  const dem = recall([d('A', 1), op('X', 2, { status: 'candidate', demotes: 'A', reason: 'incident' })], { topic: 'retry-policy', at: AT });
  assert.deepEqual([dem.suggestions[0].prefill, dem.suggestions[0].demotedBy], [false, ['X']]);
  const soft = recall([d('A', 1), op('Y', 2, { status: 'candidate', revokes: 'A' })], { topic: 'retry-policy', at: AT });
  assert.deepEqual([ids(soft.suggestions), soft.suggestions[0].prefill], [['A'], false]);
});

test('decisions made after the query time are ignored', () => {
  const r = recall([d('A', 1), d('LATER', 1, { decidedAt: '2026-04-01T00:00:00Z', supersedes: 'A' })], { topic: 'retry-policy', at: AT });
  assert.deepEqual(ids(r.suggestions), ['A']);
});

test('coverage matches answers by channel and ref; unknown without answers', () => {
  const entries = [d('A', 1, { channel: 'form', sourceRef: 'ask-1' }), d('B', 2, { channel: 'form', sourceRef: 'ask-2', status: 'candidate' })];
  assert.deepEqual(coverage(entries, [{ channel: 'form', ref: 'ask-1' }, { channel: 'chat', ref: 'ask-1' }, { channel: 'form', ref: 'ask-2' }, { channel: 'form', ref: 'ask-1' }]), {
    answered: 3, recorded: 1, ratio: 0.333, missing: [{ channel: 'chat', ref: 'ask-1' }, { channel: 'form', ref: 'ask-2' }],
  });
  assert.equal(coverage(entries, []).ratio, null);
  assert.match(validateLedger([...entries, d('C', 3, { channel: 'form', sourceRef: 'ask-1' })]).warnings.join('\n'), /'C'.*already recorded by 'A'/);
});

test('in-process CLI entrypoint: validate exit codes and usage errors', () => {
  const ok = capture();
  assert.equal(main(['validate', LEDGER], ok), 0);
  assert.equal(ok.stdout, 'OK 5 entries\n');
  const usage = capture();
  assert.equal(main(['recall', LEDGER], usage), 2);
  assert.match(usage.stderr, /--topic/);
  assert.equal(main(['nope'], capture()), 2);
});

test('CLI entrypoint: validate, recall and coverage on the shipped example', () => {
  const ok = capture();
  assert.equal(main(['validate', LEDGER], ok), 0, ok.stderr);
  const recalled = capture();
  assert.equal(main(['recall', LEDGER, '--topic', 'cache-strategy', '--area', 'web', '--at', '2026-03-01T00:00:00Z'], recalled), 0);
  const out = JSON.parse(recalled.stdout);
  assert.deepEqual([ids(out.suggestions), out.suggestions[0].history, out.suggestions[0].prefill, out.authorizes], [['D-002'], ['D-001'], true, false]);
  const policyRun = capture();
  assert.equal(main(['recall', LEDGER, '--topic', 'release-approval', '--at', '2026-03-01T00:00:00Z'], policyRun), 0);
  const policy = JSON.parse(policyRun.stdout);
  assert.deepEqual([policy.suggestions[0].manualOnly, policy.suggestions[0].prefill], [true, false]);
  const covRun = capture();
  assert.equal(main(['coverage', LEDGER, '--answers', ANSWERS], covRun), 0);
  assert.deepEqual(JSON.parse(covRun.stdout), { answered: 6, recorded: 4, ratio: 0.667, missing: [{ channel: 'review-hub', ref: 'ask-11' }, { channel: 'formal-answer', ref: 'ask-21' }] });
  assert.equal(main(['recall', LEDGER], capture()), 2);
});
