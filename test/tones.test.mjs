// The colours people wear: enough of them, none that looks switched off, all told apart, and your own.
import assert from 'node:assert/strict';
import test from 'node:test';
import { clean } from '../src/me.mjs';
import {
  MOST_PEOPLE,
  NAMES,
  PATTERNS,
  TONES,
  dress,
  hex,
  lch,
  nextTone,
  paint,
  pattern,
  tone,
} from '../public/tones.js';

const lab = c => {
    const [l, k, h] = lch(c),
      r = (h * Math.PI) / 180;
    return [l, k * Math.cos(r), k * Math.sin(r)];
  },
  apart = (a, b) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i])),
  light = c => {
    const [r, g, b] = [1, 3, 5]
      .map(i => Number.parseInt(c.slice(i, i + 2), 16) / 255)
      .map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  },
  ratio = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);

test('a full room has no grey in it and no two people alike', () => {
  const all = Array.from({ length: MOST_PEOPLE }, (_, i) => paint(i));
  assert.equal(new Set(NAMES).size, TONES.length);
  assert.ok(TONES.length >= MOST_PEOPLE);
  for (const [i, a] of all.entries()) {
    assert.ok(lch(a)[1] > 0.08, `${NAMES[i]} is close to grey`);
    for (const b of all.slice(0, i)) assert.ok(apart(a, b) > 0.1, `${a} and ${b} look alike`);
  }
});
test('the picture on a tile can be made out on every colour, also on one of your own', () => {
  const own = Array.from({ length: 36 }, (_, i) => [0.4, 0.6, 0.69, 0.71, 0.85].map(l => hex(l, 0.17, i * 10))).flat();
  for (const c of [...TONES.map(t => t[1]), ...own, '#000000', '#ffffff', '#808080']) {
    const [l, , h] = lch(c);
    assert.ok(ratio(c, hex(l < 0.7 ? 1 : 0.2, l < 0.7 ? 0 : 0.015, h)) >= 2.5, `the mark on ${c}`);
  }
});
test('a colour is a place in the list or a code, and nothing else', () => {
  assert.equal(tone(3), 3);
  assert.equal(tone('#AABBCC'), '#aabbcc');
  for (const bad of [-1, 1.5, 1e9, 'red', '#abc', '#aabbcc;', null, undefined, {}]) assert.equal(tone(bad), undefined);
  assert.equal(paint('url(x)', 2), TONES[2][1]);
  assert.match(paint(40), /^#[0-9a-f]{6}$/);
  assert.notEqual(paint(40), paint(41));
  assert.equal(clean({ color: '#12AB34' }).color, '#12ab34');
  assert.equal(clean({ color: 'blue' }).color, undefined);
  assert.equal(clean({ color: null }, { color: 2 }).color, undefined);
});
test('the numbers of a colour go there and back', () => {
  for (const [, c] of TONES) assert.ok(apart(hex(...lch(c)), c) < 0.01, c);
});
test('Claude is orange, and a newcomer gets a colour nobody wears', () => {
  assert.equal(nextTone([], 'claude'), 0);
  assert.equal(nextTone([{ color: 4 }], 'codex'), 1);
  const room = [];
  for (let i = 0; i < 20; i++) room.push({ color: nextTone(room, ['claude', 'codex', 'mine'][i % 3]) });
  assert.equal(new Set(room.map(p => p.color)).size, 20);
  assert.equal(nextTone([{}, {}], 'claude'), 2 + 3, 'somebody without a colour wears the one of their place');
});
test('a pattern dresses everyone, and Standard takes it off again', () => {
  const room = ['claude', 'codex', 'cursor', 'kimi', 'claude'].map((provider, i) => ({ id: `s${i}`, provider }));
  for (const [name, stops] of PATTERNS) {
    const l = dress(room, name).map(p => p.color);
    assert.equal(new Set(l).size, room.length, name);
    if (stops) assert.ok(l.every(c => /^#[0-9a-f]{6}$/.test(c)));
  }
  assert.deepEqual(
    dress(dress(room, 'Ocean'), 'Standard').map(p => p.color),
    [0, 1, 2, 3, 5],
  );
  assert.equal(pattern('Sunset', 1).length, 1);
  assert.equal(pattern('nothing', 3), null);
});
