import test from 'node:test';
import assert from 'node:assert/strict';
import {
  beside,
  drop,
  even,
  fits,
  ids,
  insert,
  MOST,
  need,
  next,
  places,
  pull,
  replace,
  shape,
  shapeOf,
  shapes,
  squeeze,
  swap,
  tidy,
  without,
} from '../public/tiles.js';

const row = (...kids) => ({
    dir: 'row',
    kids: kids.map(k => (typeof k === 'string' ? { id: k } : k)),
    size: kids.map(() => 1 / kids.length),
  }),
  col = (...k) => ({ ...row(...k), dir: 'col' }),
  W = 1200,
  H = 800;
const say = t =>
    !t ? '' : (t.id ?? `${t.dir === 'row' ? '(' : '['}${t.kids.map(say).join(' ')}${t.dir === 'row' ? ')' : ']'}`),
  at = (t, w = W, h = H) =>
    Object.fromEntries(places(t, w, h).panes.map(p => [p.id, [p.x, p.y, p.w, p.h].map(Math.round)]));

test('whatever was saved comes out whole', () => {
  for (const v of [
    null,
    undefined,
    3,
    'x',
    [],
    {},
    { dir: 'row' },
    { dir: 'row', kids: [] },
    { kids: [{}, { id: '' }, { id: 7 }] },
  ])
    assert.equal(tidy(v), null, JSON.stringify(v));
  assert.equal(say(tidy(row('a', 'a', 'b'))), '(a b)');
  assert.equal(say(tidy(row('a', row('b', col('c', 'd'))))), '(a b [c d])');
  assert.equal(ids(tidy(row('a', 'b', 'c', 'd', 'e'))).length, MOST);
  assert.equal(say(tidy(row('a', 'b'), id => id !== 'b')), 'a');
  const t = tidy({ dir: 'row', kids: [{ id: 'a' }, { id: 'b' }], size: [-1, 'x'] });
  assert.deepEqual(t.size, [0.5, 0.5]);
  assert.deepEqual(tidy({ dir: 'row', kids: [{ id: 'a' }, { id: 'b' }], size: [3, 1] }).size, [0.75, 0.25]);
  let deep = { id: 'z' };
  for (let i = 0; i < 50; i++) deep = { dir: i % 2 ? 'row' : 'col', kids: [deep, { id: `k${i}` }] };
  assert.ok(ids(tidy(deep)).length <= MOST);
});
test('a thread goes beside another, beside all of them, or takes a place', () => {
  assert.equal(say(insert({ id: 'a' }, 'a', 'right', 'b')), '(a b)');
  assert.equal(say(insert({ id: 'a' }, 'a', 'top', 'b')), '[b a]');
  assert.equal(say(insert(row('a', 'b'), 'b', 'bottom', 'c')), '(a [b c])');
  const three = insert(row('a', 'b'), 'a', 'right', 'c');
  assert.equal(say(three), '(a c b)');
  assert.deepEqual(three.size, [0.25, 0.25, 0.5]);
  assert.equal(say(insert(row('a', 'b'), null, 'bottom', 'c')), '[(a b) c]');
  assert.deepEqual(
    insert(row('a', 'b'), null, 'left', 'c').size.map(s => +s.toFixed(3)),
    [0.333, 0.333, 0.333],
  );
  assert.equal(say(insert(row('a', 'b'), 'b', 'right', 'a')), '(b a)');
  assert.equal(say(insert(row('a', 'b'), 'a', 'left', 'a')), '(a b)');
  assert.equal(say(replace(row('a', 'b'), 'a', 'c')), '(c b)');
  assert.equal(say(replace(row('a', 'b'), 'a', 'b')), '(b a)');
  assert.equal(say(swap(row('a', col('b', 'c')), 'a', 'c')), '(c [b a])');
});
test('a thread that goes leaves no hole', () => {
  assert.equal(say(without(row('a', col('b', 'c')), 'b')), '(a c)');
  assert.equal(say(without(row('a', 'b'), 'a')), 'b');
  assert.equal(without(row('a', 'b'), 'a', 'b'), null);
  const t = without({ dir: 'row', kids: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], size: [0.2, 0.3, 0.5] }, 'a');
  assert.deepEqual(
    t.size.map(s => +s.toFixed(3)),
    [0.375, 0.625],
  );
});
test('panes fill the window exactly and never get smaller than they can be used', () => {
  assert.deepEqual(at(row('a', col('b', 'c'))), {
    a: [0, 0, 600, 800],
    b: [600, 0, 600, 400],
    c: [600, 400, 600, 400],
  });
  assert.deepEqual(need(row('a', col('b', 'c'))), { w: 528, h: 472 });
  const thin = { ...row('a', 'b', 'c'), size: [0.9, 0.05, 0.05] },
    p = places(thin, 1000, 800).panes;
  assert.ok(p.every(x => x.w >= 263.9));
  assert.ok(Math.abs(p.reduce((n, x) => n + x.w, 0) - 1000) < 0.01);
  assert.equal(fits(row('a', 'b'), 527, 800), false);
  assert.equal(fits(row('a', 'b'), 528, 800), true);
  assert.equal(fits(col('a', 'b'), 900, 471), false);
});
test('a line is pulled as far as both sides allow, settles in the middle, and evens out', () => {
  const t = row('a', 'b', 'c'),
    [bar] = places(t, W, H).bars;
  assert.equal(bar.dir, 'row');
  assert.equal(at(pull(t, bar, 500)).a[2], 500);
  assert.equal(at(pull(t, bar, 500)).c[2], 400);
  assert.equal(at(pull(t, bar, 10)).a[2], 264);
  assert.equal(at(pull(t, bar, 9999)).b[2], 264);
  assert.equal(at(pull(t, bar, 397)).a[2], 400);
  const inner = row('a', col('b', 'c')),
    low = places(inner, W, H).bars.find(b => b.dir === 'col'),
    odd = pull(inner, low, 300);
  assert.deepEqual(at(odd).b, [600, 0, 600, 300]);
  assert.deepEqual(at(even(odd, low.path)), at(inner));
  assert.deepEqual(at(even({ ...odd, size: [0.3, 0.7] })), at(inner));
});
test('the arrows find the neighbour you would point at', () => {
  const t = row('a', col('b', 'c'));
  assert.equal(next(t, 'a', 'right'), 'b');
  assert.equal(next(t, 'b', 'bottom'), 'c');
  assert.equal(next(t, 'c', 'left'), 'a');
  assert.equal(next(t, 'a', 'left'), null);
  assert.equal(next(t, 'a', 'top'), null);
  assert.equal(next(t, 'gone', 'top'), null);
  const g = shape('grid', ['a', 'b', 'c', 'd']);
  assert.equal(next(g, 'd', 'top'), 'b');
  assert.equal(next(g, 'd', 'left'), 'c');
});
test('ready-made arrangements keep the order and are recognised again', () => {
  const l = ['a', 'b', 'c', 'd'];
  for (const n of [2, 3, 4])
    for (const k of shapes(n)) {
      const t = shape(k, l.slice(0, n));
      assert.deepEqual(ids(t), l.slice(0, n), k);
      assert.equal(shapeOf(t), k);
    }
  assert.equal(shapeOf({ id: 'a' }), null);
  assert.equal(shapeOf(row(col('a', 'b'), 'c')), null);
  assert.deepEqual(shapes(1), []);
});
test('the spot you are shown is the spot it gets', () => {
  const one = { id: 'a' },
    r = drop(one, 'b', 1100, 400, W, H);
  assert.equal(say(r.tree), '(a b)');
  assert.equal(r.how, 'right');
  assert.deepEqual([r.box.x, r.box.w], [600, 600]);
  assert.equal(say(drop(one, 'b', 600, 780, W, H).tree), '[a b]');
  assert.equal(drop(one, 'b', 600, 400, W, H).how, 'in');
  assert.equal(drop(one, 'a', 600, 400, W, H), null);
  assert.equal(drop(one, 'b', -5, 400, W, H), null);
  const two = row('a', 'b');
  assert.equal(say(drop(two, 'c', 300, 795, W, H).tree), '[(a b) c]');
  assert.equal(say(drop(two, 'c', 300, 700, W, H).tree), '([a c] b)'); // the very edge means under all of them
  for (const [x, y] of [
    [3, 400],
    [900, 3],
    [900, 500],
    [1190, 780],
    [640, 300],
  ]) {
    const d = drop(two, 'c', x, y, W, H);
    assert.deepEqual(
      d.box,
      places(d.tree, W, H).panes.find(p => p.id === 'c'),
    );
  }
});
test('a pane that is moved changes places or goes to a side, and nothing is offered that changes nothing', () => {
  const two = row('a', 'b');
  assert.equal(drop(two, 'a', 900, 400, W, H).how, 'swap');
  assert.equal(say(drop(two, 'a', 900, 400, W, H).tree), '(b a)');
  assert.equal(say(drop(two, 'a', 900, 700, W, H).tree), '[b a]');
  assert.equal(drop(two, 'a', 300, 400, W, H), null);
  assert.equal(drop(two, 'a', 620, 400, W, H).how, 'swap'); // left of b is where a already is
});
test('four is the most, and a side without room is not offered', () => {
  const g = shape('grid', ['a', 'b', 'c', 'd']);
  for (const [x, y] of [
    [5, 5],
    [300, 200],
    [1190, 790],
  ])
    assert.equal(drop(g, 'e', x, y, W, H).how, 'in');
  assert.equal(ids(drop(g, 'd', 20, 200, W, H).tree).length, 4);
  assert.equal(drop({ id: 'a' }, 'b', 480, 300, 500, 600).how, 'in');
  assert.equal(drop({ id: 'a' }, 'b', 250, 590, 500, 600).how, 'bottom');
});
test('open beside looks for room', () => {
  assert.equal(say(beside({ id: 'a' }, 'a', 'b', W, H)), '(a b)');
  assert.equal(say(beside({ id: 'a' }, 'a', 'b', 500, 900)), '[a b]');
  assert.equal(say(beside(row('a', 'b'), 'a', 'c', W, H)), '([a c] b)');
  assert.equal(say(beside({ id: 'a' }, 'a', 'b', 400, 400)), '(a b)');
  let t = { id: 'a' };
  for (const id of ['b', 'c', 'd']) {
    t = beside(t, ids(t).at(-1), id, W, H);
    assert.ok(fits(t, W, H));
  }
  assert.equal(ids(t).length, 4);
});

test('with one pane in sight the outer parts add a thread and the middle takes its place', () => {
  const t = shape('columns', ['a', 'b']);
  const left = squeeze(t, 'b', 'n', 50, 400, 600),
    right = squeeze(t, 'b', 'n', 380, 400, 600),
    mid = squeeze(t, 'b', 'n', 200, 400, 600);
  assert.deepEqual([left.how, ids(left.tree)], ['left', ['a', 'n', 'b']]);
  assert.deepEqual([right.how, ids(right.tree)], ['right', ['a', 'b', 'n']]);
  assert.deepEqual([mid.how, ids(mid.tree)], ['in', ['a', 'n']]);
  assert.equal(squeeze(t, 'b', 'b', 50, 400, 600), null);
});

test('with one pane in sight a full window or a missing side only offers its place', () => {
  const t = shape('grid', ['a', 'b', 'c', 'd']);
  assert.equal(squeeze(t, 'b', 'n', 10, 400, 600).how, 'in');
  assert.deepEqual(ids(squeeze(t, 'b', 'd', 10, 400, 600).tree), ['a', 'd', 'c', 'b']);
  assert.equal(squeeze(shape('columns', ['a', 'b']), 'b', 'n', 10, 400, 600, false).how, 'in');
});
