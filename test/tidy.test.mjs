import test from 'node:test';
import assert from 'node:assert/strict';
import { extra, set, spell, unused } from '../src/tidy.mjs';

const now = Date.parse('2026-05-10T12:00:00Z'),
  day = n => new Date(now - n * 864e5).toISOString(),
  T = (meta = {}, summary = {}, more = {}) => ({
    meta: { created: day(60), ...meta },
    summary: { at: day(40), ...summary },
    ...more,
  });
test('only threads nobody needs any more are put away', () => {
  assert.equal(unused([T()], 30, now).length, 1);
  assert.equal(unused([T()], 0, now).length, 0);
  assert.equal(unused([T()], 90, now).length, 0);
  for (const m of [
    { pinned: true },
    { archived: true },
    { room: {} },
    { side: 'x' },
    { dm: 'x' },
    { guest: {} },
    { own: { branch: 'b' } },
    { back: day(2) },
  ])
    assert.equal(unused([T(m)], 30, now).length, 0, JSON.stringify(m));
  for (const s of [{ busy: true }, { asks: 1 }, { cards: 1 }, { at: day(3) }])
    assert.equal(unused([T({}, s)], 30, now).length, 0, JSON.stringify(s));
  for (const x of [{ planned: 1 }, { working: true }]) assert.equal(unused([T({}, {}, x)], 30, now).length, 0);
});
test('only known settings with values that fit are kept', () => {
  assert.deepEqual(
    extra({ tidy: 30, roomDays: 0, naming: false, pair: false, builder: 'claude', access: 'yolo', x: 1 }),
    { tidy: 30, roomDays: 0, naming: false, pair: false, builder: 'claude' },
  );
  assert.deepEqual(extra({ tidy: '30', roomDays: -1, naming: 'x', builder: '<b>' }), {});
  assert.deepEqual(extra(null), {});
  assert.equal(set({}, 'roomDays'), 2);
  assert.equal(set({ roomDays: 0 }, 'roomDays'), 0);
  assert.equal(spell(2), 'two days');
  assert.equal(spell(7), 'a week');
});
