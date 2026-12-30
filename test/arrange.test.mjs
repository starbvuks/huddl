import test from 'node:test';
import assert from 'node:assert/strict';
import { arrange, byHand, moved, tidy } from '../public/arrange.js';

const now = Date.parse('2026-05-10T12:00:00Z'),
  ago = h => new Date(now - h * 3600_000).toISOString(),
  T = (id, folder, h, more = {}) => ({ id, title: id, folder, at: ago(h), made: ago(h + 100), ...more });
const all = [
    T('a', '~/one', 1),
    T('b', '~/two', 2),
    T('c', '~/one', 3),
    T('d', '', 1),
    T('e', '', 26),
    T('f', '', 400),
    T('g', '~/two', 5, { pinned: true }),
  ],
  see = (look, list = all) =>
    arrange([...list], tidy(look), now).map(p => `${p.name}: ${p.list.map(t => t.id).join(' ')}`);
test('threads are grouped by project, by day or not at all, and sorted as chosen', () => {
  assert.deepEqual(see(), ['Pinned: g', 'one: a c', 'two: b', 'Today: d', 'Yesterday: e', 'Earlier: f']);
  assert.deepEqual(see({ by: 'date' }), ['Pinned: g', 'Today: a d b c', 'Yesterday: e', 'Earlier: f']);
  assert.deepEqual(see({ by: 'none', sort: 'name' }), ['Pinned: g', 'Threads: a b c d e f']);
  assert.deepEqual(
    see({ sort: 'made' }, [T('x', '~/one', 5, { made: ago(1) }), T('y', '~/one', 1, { made: ago(9) })]),
    ['one: x y'],
  );
});
test('groups, names and an order of your own win, and what is new comes on top', () => {
  const look = {
    groups: [{ id: 'k1', name: 'Launch' }],
    put: { a: 'k1', e: 'k1', g: 'k1', b: 'gone' },
    names: { '~/two': 'Second' },
    order: ['p:~/two', 'g:k1'],
  };
  assert.deepEqual(see(look), ['Pinned: g', 'one: c', 'Second: b', 'Launch: a e', 'Today: d', 'Earlier: f']);
  assert.deepEqual(see({ rows: { 'p:~/one': ['c', 'a'] } })[1], 'one: c a');
  assert.deepEqual(see({ rows: { 'p:~/one': ['c', 'a'] } }, [...all, T('n', '~/one', 0)])[1], 'one: n c a');
  assert.equal(see({ groups: [{ id: 'k2', name: 'Empty' }] })[1], 'Empty: '); // a group that was just made is there to put things into
  assert.deepEqual(moved(['a', 'b', 'c'], 'c', 'a'), ['c', 'a', 'b']);
  assert.deepEqual(moved(['a', 'b', 'c'], 'a', null), ['b', 'c', 'a']);
  assert.deepEqual(
    byHand(['x', 'y'], [], k => k),
    ['x', 'y'],
  );
});
test('whatever arrives, the saved arrangement is whole', () => {
  for (const bad of [
    null,
    'x',
    [],
    {
      by: 'evil',
      sort: 1,
      groups: 'no',
      put: [],
      names: { a: 5 },
      order: [1, null, 'a', 'a'],
      fold: {},
      rows: { k: 'x' },
    },
  ]) {
    const l = tidy(bad);
    assert.equal(l.by, 'project');
    assert.deepEqual([l.groups, l.fold, l.rows, l.put, l.names], [[], [], {}, {}, {}]);
    arrange([...all], l, now);
  }
  assert.deepEqual(tidy({ order: ['a', 'a', 3] }).order, ['a']);
  const l = tidy({
    groups: [
      { id: 'ok', name: ' A ' },
      { id: '<b>', name: 'x' },
    ],
    put: { t: 'ok', u: 'none' },
    dms: false,
  });
  assert.deepEqual([l.groups, l.put, l.dms], [[{ id: 'ok', name: 'A' }], { t: 'ok' }, false]);
  assert.deepEqual(tidy(JSON.parse(JSON.stringify(l))), l);
});
test('what needs the user can come first, whatever the order, and never leaves its part', () => {
  const l = tidy({ first: true, show: 10, rows: { 'p:~/one': ['a', 'c'] } }),
    needs = t => (t.id === 'c' || t.id === 'f' ? 2 : t.id === 'g' ? 1 : 0);
  assert.equal(l.show, 10);
  assert.deepEqual(
    arrange([...all], l, now, needs).map(p => `${p.name}: ${p.list.map(t => t.id).join(' ')}`)[1],
    'one: c a',
  );
  assert.deepEqual(
    arrange([...all], tidy({ rows: l.rows }), now, needs).map(p => p.list.map(t => t.id).join(' '))[1],
    'a c',
  );
  for (const bad of [{ show: 4 }, { show: '5' }, null]) assert.equal(tidy(bad).show, 5);
  assert.equal(tidy({ first: 'yes' }).first, false);
  assert.equal(tidy({ show: 0 }).show, 0);
});
