import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBrief, renderBrief, MAX_PAIR_GROUP } from '../scripts/brief.mjs';

const AS_OF = '2026-03-02T10:00:00Z';
const item = (id, extra = {}) => ({ id, title: 'Synthetic task', status: 'in_progress', updatedAt: '2026-03-02T09:59:00Z', ...extra });
// Static representative ids: 26 letters is one more than MAX_PAIR_GROUP; 12 phonetic names overflow the 5-line body.
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z'];
const NAMES = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel', 'india', 'juliet', 'kilo', 'lima'];
const snap = (items, extra = {}) => ({ asOf: AS_OF, items, ...extra });
const exc = (brief, type) => brief.exceptions.find((e) => e.type === type);
const pair = (brief, a, b) => brief.relations.find((r) => r.items && r.items.includes(a) && r.items.includes(b));

test('groups items by explicit key and reports k/n', () => {
  const b = buildBrief(snap([item('A', { group: 'g1', status: 'done' }), item('B', { group: 'g1' })]));
  assert.deepEqual(b.groups, [{ key: 'g1', keySource: 'explicit', items: ['A', 'B'], done: 1, canceled: 0, total: 2, state: 'in-progress' }]);
});

test('automation-origin items are never grouped, even with a group key', () => {
  const b = buildBrief(snap([item('A', { group: 'g1' }), item('B', { group: 'g1', origin: 'automation' })]));
  const g = b.groups.find((x) => x.items.includes('B'));
  assert.deepEqual([g.items, g.keySource, g.key], [['B'], 'none', null]);
});

test('items without a readable group key stay ungrouped and cannot collide with a group name', () => {
  const b = buildBrief(snap([item('A'), item('B', { group: '   ' })]));
  assert.ok(b.groups.every((g) => g.keySource === 'none' && g.key === null && g.items.length === 1));
  const clash = buildBrief(snap([item('A'), item('B', { group: 'A' })]));
  assert.deepEqual(clash.groups.map((g) => [g.key, g.items]), [[null, ['A']], ['A', ['B']]]);
});

test('free-text notes never produce a relation: same group defaults to undeclared', () => {
  const b = buildBrief(snap([item('A', { group: 'g', notes: 'independent of B' }), item('B', { group: 'g', notes: 'depends on nothing' })]));
  assert.equal(pair(b, 'A', 'B').relation, 'undeclared');
});

test('structured disjoint scopes give independent-scope; prefix overlap or one-sided scope stays undeclared', () => {
  const b = buildBrief(snap([
    item('A', { group: 'g', scope: { allow: ['web/'] } }), item('B', { group: 'g', scope: { allow: ['api/'] } }),
    item('C', { group: 'g', scope: { allow: ['web/app/'] } }), item('D', { group: 'g' }),
  ]));
  assert.equal(pair(b, 'A', 'B').relation, 'independent-scope');
  assert.equal(pair(b, 'A', 'C').relation, 'undeclared');
  assert.equal(pair(b, 'B', 'C').relation, 'independent-scope');
  assert.equal(pair(b, 'A', 'D').relation, 'undeclared');
});

test('dependsOn gives a directed after relation; unknown targets are reported by name', () => {
  const b = buildBrief(snap([item('A', { group: 'g' }), item('B', { group: 'g', dependsOn: ['A', 'Z', 'A'] })]));
  assert.deepEqual(b.relations.filter((r) => r.relation === 'after'), [{ relation: 'after', item: 'B', after: 'A' }]);
  assert.equal(pair(b, 'A', 'B'), undefined);
  assert.match(renderBrief(b), /relation: B runs after A/);
  assert.deepEqual(exc(b, 'missing-dependency').items, ['B']);
  assert.match(exc(b, 'missing-dependency').detail, /B depends on unknown Z/);
  assert.throws(() => buildBrief(snap([item('A', { dependsOn: 'B' })])), /dependsOn/);
});

test('dependency cycles, including self-dependency and items behind a cycle, are reported', () => {
  const b = buildBrief(snap([item('A', { dependsOn: ['B'] }), item('B', { dependsOn: ['A'] }), item('C', { dependsOn: ['A'] }), item('S', { dependsOn: ['S'] }), item('F')]));
  assert.deepEqual(exc(b, 'dependency-cycle').items, ['A', 'B', 'C', 'S']);
});

test('large groups skip pairwise relations instead of growing quadratically', () => {
  assert.equal(LETTERS.length, MAX_PAIR_GROUP + 1);
  const many = LETTERS.map((id) => item(id, { group: 'big' }));
  const b = buildBrief(snap(many));
  assert.deepEqual(b.relations, [{ relation: 'not-evaluated', group: 'big', size: MAX_PAIR_GROUP + 1 }]);
  const small = buildBrief(snap(many.slice(0, MAX_PAIR_GROUP)));
  assert.equal(small.relations.length, (MAX_PAIR_GROUP * (MAX_PAIR_GROUP - 1)) / 2);
});

test('stale open items are flagged; recent and terminal ones are not; missing timestamps are stale', () => {
  const b = buildBrief(snap([
    item('OLD', { updatedAt: '2026-03-01T09:00:00Z' }), item('NEW'),
    item('DONE', { status: 'done', updatedAt: '2026-02-01T00:00:00Z' }), item('NOTIME', { updatedAt: undefined }),
  ], { staleAfterMinutes: 60 }));
  assert.deepEqual(exc(b, 'stale').items.sort(), ['NOTIME', 'OLD']);
});

test('open items sharing a normalized source are duplicate candidates; terminal ones are ignored', () => {
  const b = buildBrief(snap([
    item('A', { source: 'https://forms.example.test/req/42/' }), item('B', { source: 'HTTPS://forms.example.test/req/42' }),
    item('C', { status: 'done', source: 'https://forms.example.test/req/42' }),
  ]));
  assert.deepEqual(exc(b, 'duplicate').items, ['A', 'B']);
});

test('done plus canceled is partial everywhere: group, verdict, headline and next', () => {
  const b = buildBrief(snap([item('A', { group: 'g', status: 'done' }), item('B', { group: 'g', status: 'canceled' })]));
  assert.equal(b.groups[0].state, 'partial');
  assert.deepEqual(exc(b, 'partial').items, ['B']);
  assert.equal(b.verdict, 'partial');
  assert.match(b.headline, /^Finished with cancellations: 1 done, 1 canceled/);
  assert.match(b.next, /canceled item\(s\) B/);
});

test('all canceled is never reported as done', () => {
  const b = buildBrief(snap([item('A', { group: 'g', status: 'canceled' }), item('B', { status: 'canceled' })]));
  assert.equal(b.groups[0].state, 'canceled');
  assert.equal(b.verdict, 'canceled');
  assert.match(b.headline, /^All canceled: 2 item/);
  assert.doesNotMatch(b.headline, /done/i);
  assert.doesNotMatch(b.next, /done/i);
});

test('all-done groups are complete and the verdict is all-done; empty snapshots are idle', () => {
  const b = buildBrief(snap([item('A', { group: 'g', status: 'done' }), item('B', { group: 'g', status: 'done' })]));
  assert.deepEqual([b.groups[0].state, b.verdict], ['complete', 'all-done']);
  assert.match(b.headline, /^All done: 2\/2/);
  assert.equal(buildBrief(snap([])).verdict, 'idle');
});

test('reopened items are surfaced', () => {
  assert.deepEqual(exc(buildBrief(snap([item('A', { reopened: true })])), 'reopened').items, ['A']);
});

test('pending decisions make the verdict action-needed and drive next', () => {
  const b = buildBrief(snap([item('A', { status: 'needs_decision', decision: 'Pick retry window' }), item('B', { status: 'blocked' })]));
  assert.equal(b.verdict, 'action-needed');
  assert.match(b.headline, /^Action needed: 2 item\(s\) — A, B/);
  assert.equal(b.next, 'Answer A: Pick retry window (+1 more needing you)');
  assert.equal(b.totals.awaitingDecision, 1);
});

test('without exceptions the headline says nothing is needed', () => {
  const b = buildBrief(snap([item('A', { status: 'done', group: 'g' }), item('B', { group: 'g' })]));
  assert.equal(b.verdict, 'in-progress');
  assert.match(b.headline, /^1\/2 done — nothing needed from you/);
});

test('unknown statuses are reported and counted as open (safe side)', () => {
  const b = buildBrief(snap([item('A', { status: 'mystery' })]));
  assert.deepEqual(exc(b, 'unknown-status').items, ['A']);
  assert.equal(b.totals.open, 1);
});

test('totals count every item across groups', () => {
  const b = buildBrief(snap([
    item('A', { status: 'done' }), item('B', { status: 'canceled' }), item('C', { status: 'blocked' }),
    item('D', { status: 'needs_decision' }), item('E', { status: 'queued' }),
  ]));
  assert.deepEqual(b.totals, { open: 3, awaitingDecision: 1, done: 1, canceled: 1 });
  assert.deepEqual(exc(b, 'blocked').items, ['C']);
});

test('headline <= 60 code points and body <= 5 lines with overflow summarized', () => {
  const many = NAMES.map((name) => item(name.toUpperCase(), { group: 'group-with-a-long-name-' + name, title: 'x'.repeat(80) }));
  const b = buildBrief(snap(many));
  assert.ok(Array.from(b.headline).length <= 60, b.headline);
  assert.equal(b.lines.length, 5);
  assert.match(b.lines.at(-1), /^\+8 more groups/);
});
