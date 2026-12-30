// The board of the canvas: where things lie, what is drawn, and that nothing moves by itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MOST,
  around,
  columns,
  dims,
  fitted,
  held,
  large,
  plan,
  sight,
  sizeOf,
  toward,
  zoomed,
} from '../public/frames.js';
import { sizeOf as served } from '../src/frames.mjs';

const T = n => new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString();
const page = (id, route, w, n, of = 'a', more = {}) => ({
  id,
  auto: true,
  kind: 'page',
  page: { at: 'x', route },
  w,
  h: w < 600 ? 1700 : 1000,
  made: T(n),
  at: T(n),
  of: { id: of, title: of },
  ...more,
});
const cross = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const many = n =>
  Array.from({ length: n }, (_, i) => page(`s${i}`, `/${i >> 1}`, i % 2 ? 390 : 1280, i, `job ${i % 5}`));

test('nothing lies on top of something else, however many columns fit', () => {
  for (const cols of [1, 2, 3]) {
    const l = [...plan(many(60), cols).at.values()];
    assert.equal(l.length, 60);
    for (const [i, a] of l.entries())
      for (const b of l.slice(i + 1)) assert.ok(!cross(a, b), `${JSON.stringify(a)} ${JSON.stringify(b)}`);
  }
});
test('as many columns as show everything best, and they stay when little is gained', () => {
  assert.equal(columns(many(60), 380, 900), 1);
  const n = columns(many(60), 1000, 900),
    z = c => fitted(plan(many(60), c).all, 1000, 900).z;
  assert.ok(n > 2 && z(n) > z(2));
  assert.equal(columns(many(61), 1000, 900, n), n);
  assert.equal(columns([], 1000, 900), 2);
  for (const c of [2, 3, 5, 8]) assert.equal(plan(many(60), c).at.size, 60);
});
test('the widths of one page stand next to each other, the wide one first', () => {
  const { at } = plan([page('phone', '/', 390, 1), page('other', '/bread', 1280, 2), page('desk', '/', 1280, 3)]);
  assert.equal(at.get('desk').y, at.get('phone').y);
  assert.ok(at.get('desk').x < at.get('phone').x);
  assert.ok(at.get('phone').x < at.get('other').x || at.get('phone').y < at.get('other').y);
  for (const w of [390, 768, 1280]) assert.equal(sizeOf(w), served(w));
});
test('what was moved by hand stays there, and nothing else shifts', () => {
  const l = many(12),
    was = plan(l).at,
    now = plan(l.map(s => (s.id === 's4' ? { ...s, x: 200, y: -90 } : s))).at;
  for (const [id, p] of was)
    assert.deepEqual([now.get(id).x - p.x, now.get(id).y - p.y], id === 's4' ? [200, -90] : [0, 0]);
  assert.equal(now.get('s4').put, true);
});
test('a new version and a new piece of work leave the others where they were', () => {
  const l = many(12),
    was = plan(l).at,
    now = plan([
      ...l.map(s => (s.id === 's3' ? { ...s, at: T(900), rev: 4 } : s)),
      page('late', '/late', 1280, 901, 'job 9'),
    ]).at;
  for (const [id, p] of was) assert.deepEqual(now.get(id), p);
});
test('only what is in sight is drawn', () => {
  const { at, all } = plan(many(60)),
    one = at.get('s0'),
    near = sight(at, { x: one.x, y: one.y, z: 1 }, 600, 500);
  assert.ok(near.includes('s0') && near.length < 8);
  assert.equal(sight(at, fitted(all, 1200, 900), 1200, 900).length, 60);
  assert.equal(large(400), false);
  assert.equal(large(400, 2), true);
});
test('zooming keeps what is under the pointer there, within limits', () => {
  const v = { x: 40, y: 90, z: 0.5 },
    n = zoomed(v, 1.3, 210, 330);
  assert.ok(
    Math.abs(v.x + 210 / v.z - (n.x + 210 / n.z)) < 1e-9 && Math.abs(v.y + 330 / v.z - (n.y + 330 / n.z)) < 1e-9,
  );
  assert.equal(held(99), MOST);
  assert.ok(held(0) > 0);
});
test('the arrow keys go to the neighbour', () => {
  const { at } = plan(
    [page('desk', '/', 1280, 1), page('phone', '/', 390, 2), page('low', '/x', 1280, 3), page('low2', '/y', 1280, 4)],
    1,
  );
  assert.equal(toward(at, 'desk', 1, 0), 'phone');
  assert.equal(toward(at, 'phone', -1, 0), 'desk');
  assert.equal(toward(at, 'desk', 0, 1), 'low');
});
test('an empty board and something very long are fine', () => {
  assert.equal(plan([]).all, null);
  assert.ok(fitted(null, 300, 300).z > 0);
  assert.equal(around([]), null);
  assert.ok(dims(page('l', '/', 1280, 1, 'a', { h: 9000 })).h < 800);
});
