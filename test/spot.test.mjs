import assert from 'node:assert/strict';
import test from 'node:test';
import { spot } from '../public/spot.js';

const win = { W: 1280, H: 800, w: 220, h: 300, feed: { left: 256, width: 640 } },
  box = (left, top, width = 0, height = 0) => ({ left, top, width, height, right: left + width, bottom: top + height });

test('a right-click opens its menu where the pointer is, also in the panel on the right and at the edges', () => {
  for (const [x, y] of [
    [40, 130],
    [600, 300],
    [960, 200],
  ]) {
    const at = spot({ a: box(x, y), ...win });
    assert.deepEqual([at.left, at.top], [x, y + 6], `${x}, ${y}`);
  }
  const edge = spot({ a: box(1270, 790), ...win });
  assert.ok(edge.left + win.w <= 1270 && edge.top + win.h <= 790, 'towards the inside, still at the pointer');
  assert.ok(edge.left > 1000 && edge.top > 450);
});
test('a button has it below, or above when there is no room', () => {
  assert.equal(spot({ a: box(300, 100, 80, 30), ...win }).top, 136);
  assert.equal(spot({ a: box(300, 700, 80, 30), ...win }).top, 394);
  assert.equal(spot({ a: box(300, 100, 80, 30), end: true, ...win }).left, 160);
});
test('only without anything to hang on, or as a window of its own, it is in the middle of the chat', () => {
  for (const how of [{ gone: true }, { mid: true }])
    assert.deepEqual(
      [spot({ a: box(0, 0), ...how, ...win }).left, spot({ a: box(0, 0), ...how, ...win }).top],
      [466, 104],
    );
  assert.equal(spot({ a: box(0, 0), gone: true, ...win, feed: null }).left, 530);
});
