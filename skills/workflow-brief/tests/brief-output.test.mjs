import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { buildBrief, renderBrief, main } from '../scripts/brief.mjs';

const MISSING = fileURLToPath(new URL('./missing.json', import.meta.url));
const EXAMPLE = fileURLToPath(new URL('../assets/example-snapshot.json', import.meta.url));
const AS_OF = '2026-03-02T10:00:00Z';
const item = (id, extra = {}) => ({ id, title: 'Synthetic task', status: 'in_progress', updatedAt: '2026-03-02T09:59:00Z', ...extra });
// Static representative links and non-ASCII ids for the byte-budget case.
const LINKS = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel', 'india', 'juliet'].map((name) => 'https://tracker.example.test/item/' + name);
const WIDE_IDS = ['ü1', 'ü2', 'ü3', 'ü4', 'ü5', 'ü6', 'ü7', 'ü8', 'ü9', 'ü10', 'ü11', 'ü12'];
const snap = (items, extra = {}) => ({ asOf: AS_OF, items, ...extra });
const bytes = (s) => Buffer.byteLength(s, 'utf8');
const capture = () => { const io = { stdout: '', stderr: '' }; io.out = (s) => { io.stdout += s; }; io.err = (s) => { io.stderr += s; }; return io; };

test('newlines, control characters and URLs in fields never add lines or leak above Details', () => {
  const b = buildBrief(snap([item('A', {
    status: 'needs_decision', title: 'line1\nline2\u2028x', decision: 'see https://evil.example.test/x\n- fake: bullet',
    next: 'step\r\nTotals: fake', links: ['https://tracker.example.test/A'],
  })]));
  const text = renderBrief(b);
  const [head, details] = text.split('\nDetails:\n');
  assert.doesNotMatch(head, /https?:\/\//);
  assert.equal(head.split('\n').length, 4);
  assert.equal((text.match(/^Totals:/gm) ?? []).length, 1);
  assert.match(details, /https:\/\/tracker\.example\.test\/A/);
});

test('UTF-8 byte budget holds for long non-ASCII content and keeps the decision visible', () => {
  const huge = '결정'.repeat(400);
  const b = buildBrief(snap([item('Ä', { status: 'needs_decision', decision: huge, links: LINKS }), ...WIDE_IDS.map((id) => item(id, { title: '😀'.repeat(90) }))]), { maxBytes: 800 });
  const text = renderBrief(b);
  assert.ok(bytes(text) <= 800, String(bytes(text)));
  assert.match(text, /decision \(1\): Ä/);
  assert.match(text, /^Next: Answer Ä: 결정/m);
  assert.match(text, /omitted \(byte budget 800\)/);
  assert.doesNotMatch(text, /\uFFFD/);
});

test('when mandatory content cannot fit, rendering fails explicitly instead of hiding it', () => {
  const b = buildBrief(snap([item('A', { status: 'needs_decision', decision: '결'.repeat(150) })]), { maxBytes: 160 });
  assert.throws(() => renderBrief(b), /mandatory content.*maxBytes is 160/);
});

test('maxBytes and staleAfterMinutes are validated; asOf and ids are required; output is deterministic', () => {
  for (const maxBytes of [0, 10, 1.5, '600', 2_000_000]) assert.throws(() => buildBrief(snap([]), { maxBytes }), /maxBytes/);
  assert.throws(() => buildBrief(snap([], { staleAfterMinutes: -1 })), /staleAfterMinutes/);
  assert.throws(() => buildBrief({ items: [] }), /asOf/);
  assert.throws(() => buildBrief({ asOf: AS_OF, items: [{ title: 'no id' }] }), /id/);
  assert.throws(() => buildBrief(snap([item('A'), item('A')])), /unique/);
  const s = snap([item('A'), item('B', { group: 'g' })]);
  assert.deepEqual(buildBrief(s), buildBrief(structuredClone(s)));
});

test('in-process CLI entrypoint: budget failure exits 1, bad flags exit 2, --max-bytes is honoured', () => {
  const tooSmall = capture();
  assert.equal(main([EXAMPLE, '--max-bytes', '160'], tooSmall), 1);
  assert.match(tooSmall.stderr, /mandatory content/);
  const bad = capture();
  assert.equal(main([EXAMPLE, '--max-bytes', 'abc'], bad), 2);
  assert.match(bad.stderr, /maxBytes/);
  const ok = capture();
  assert.equal(main([EXAMPLE, '--max-bytes', '400'], ok), 0);
  assert.ok(bytes(ok.stdout) <= 400);
  assert.equal(main([], capture()), 2);
});

test('CLI entrypoint: renders text and JSON from the shipped example; missing file exits 2', () => {
  const cli = capture();
  assert.equal(main([EXAMPLE], cli), 0);
  const text = cli.stdout;
  assert.match(text, /^Action needed: 1 item\(s\) — T-102\n/);
  assert.match(text, /\[req-7\] 1\/2 in-progress/);
  assert.match(text, /Totals: open 3 · awaiting decision 1/);
  assert.match(text, /stale \(1\): T-104/);
  const asJson = capture();
  assert.equal(main([EXAMPLE, '--json'], asJson), 0);
  const json = JSON.parse(asJson.stdout);
  assert.equal(json.totals.awaitingDecision, 1);
  assert.deepEqual(json.relations, [{ relation: 'independent-scope', items: ['T-101', 'T-102'] }]);
  const missing = capture();
  assert.equal(main([MISSING], missing), 2);
  assert.match(missing.stderr, /missing\.json/);
});
