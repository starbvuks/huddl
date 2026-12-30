import test from 'node:test';
import assert from 'node:assert/strict';
import { given } from './source.mjs';
import { beat, fit, lasted, tall, SPAN } from '../public/beat.js';

const NOW = Date.parse('2026-06-01T12:00:00Z'),
  MIN = 60_000,
  iso = t => new Date(t).toISOString();
let id = 0;
const act = (by, end, o = {}) => ({
  id: `a${id++}`,
  by,
  kind: 'run',
  title: 'npm test',
  state: 'done',
  ms: 2000,
  at: iso(end - 2000),
  began: iso(end - 2000),
  ...o,
});
const room = o => ({
  seats: [
    { id: 'a', name: 'Ann' },
    { id: 'b', name: 'Ben' },
    { id: 'c', name: 'Cy' },
  ],
  acts: [],
  jobs: [],
  messages: [],
  live: [],
  ...o,
});
const of = (b, id) => b.people.find(p => p.id === id);

test('it counts the steps, files and jobs of the last ten minutes and nothing older', () => {
  const b = beat(
    room({
      live: [{ id: 'a', state: 'thinking', since: NOW - 5000 }],
      acts: [
        act('a', NOW - SPAN - 1),
        act('a', NOW - 9 * MIN),
        act('b', NOW - MIN, { kind: 'file', title: 'x.js' }),
        act('b', NOW - 2 * MIN, { kind: 'file', title: 'x.js' }),
        act('b', NOW - MIN, { kind: 'file', title: 'y.js', state: 'failed' }),
      ],
      jobs: [
        { id: 1, state: 'done', landed: iso(NOW - 11 * MIN) },
        { id: 2, state: 'done', landed: iso(NOW - MIN) },
        { id: 3, state: 'open' },
        { id: 4, state: 'paused' },
        { id: 5, state: 'doing' },
        { id: 6, state: 'check' },
        { id: 7, state: 'dropped' },
      ],
    }),
    NOW,
  );
  assert.deepEqual([b.steps, b.files, b.landed, b.working], [4, 1, 1, 1]);
  assert.deepEqual(
    Object.values(b.flow).map(l => l.length),
    [2, 1, 1, 2],
  );
});
test('a long step counts when it ends, not when it began', () => {
  const b = beat(
    room({
      live: [{ id: 'a', state: 'thinking', since: NOW }],
      acts: [act('a', 0, { at: iso(NOW - 40 * MIN), began: iso(NOW - 40 * MIN), ms: 39 * MIN })],
    }),
    NOW,
  );
  assert.equal(b.steps, 1);
  assert.equal(of(b, 'a').last, NOW - MIN);
});
test('when nobody works it says since when, and the numbers do not fade away', () => {
  const c = room({
      acts: [act('a', NOW - 60 * MIN), act('a', NOW - 65 * MIN), act('b', NOW - 80 * MIN)],
      messages: [
        { n: 1, from: 'user', at: iso(NOW - MIN) },
        { n: 2, from: 'b', at: iso(NOW - 58 * MIN) },
      ],
    }),
    b = beat(c, NOW);
  assert.equal(b.working, 0);
  assert.equal(b.last, NOW - 58 * MIN);
  assert.equal(b.steps, 2);
  assert.deepEqual(beat(c, NOW + 60 * MIN).steps, 2);
  assert.equal(of(b, 'c').last, 0);
});
test('waiting for a yes is not working, and a running step beats thinking', () => {
  const b = beat(
    room({
      live: [
        { id: 'a', state: 'thinking', since: NOW - 9000 },
        { id: 'b', state: 'thinking', since: NOW - 9000 },
      ],
      acts: [
        act('a', NOW, { state: 'waiting' }),
        act('b', NOW, { state: 'running', ms: undefined, began: iso(NOW - 4000) }),
        act('b', NOW, { state: 'running', ms: undefined, began: iso(NOW - 3000) }),
      ],
    }),
    NOW,
  );
  assert.equal(of(b, 'a').now.kind, 'ask');
  assert.equal(b.held, 1);
  assert.equal(b.working, 1);
  assert.equal(of(b, 'b').now.from, NOW - 3000);
  assert.equal(of(b, 'b').more, 1);
});
test('what is not a step of work is left out: your own changes, what they remember, what you said no to, what a restart cut off', () => {
  const b = beat(
    room({
      acts: [
        act('user', NOW),
        act('a', NOW, { was: 'You' }),
        act('a', NOW, { kind: 'memory' }),
        act('a', NOW, { state: 'denied' }),
        act('a', NOW, { state: 'lost' }),
      ],
    }),
    NOW,
  );
  assert.deepEqual([b.steps, b.last], [0, 0]);
});
test('thinking is timed from the last finished step', () =>
  assert.equal(
    of(
      beat(room({ live: [{ id: 'a', state: 'thinking', since: NOW - 5 * MIN }], acts: [act('a', NOW - 8000)] }), NOW),
      'a',
    ).now.from,
    NOW - 8000,
  ));
test('the strip keeps the newest that fit and marks a pause', () => {
  const l = [act('a', NOW - 5 * MIN), act('a', NOW - 10_000), act('a', NOW - 5000)];
  assert.deepEqual(
    fit(l, 100).map(x => x.apart),
    [false, true, false],
  );
  assert.deepEqual(
    fit(l, 12).map(x => x.act),
    l.slice(1).slice(-1),
  );
  assert.equal(fit(l, 14)[0].apart, false);
  assert.deepEqual(fit(l, 0), []);
  assert.deepEqual(fit([], 100), []);
});
test('times and heights', () => {
  assert.deepEqual([900, 59_999, 61_000, 3_720_000].map(lasted), ['0s', '59s', '1m 01s', '1h 02m']);
  assert.ok(tall(0) === 3 && tall(1e4) < tall(6e4) && tall(1e9) === 14);
});
test('counting 2000 steps of 8 people is quick', () => {
  const c = room({
    seats: [...'abcdefgh'].map(id => ({ id, name: id })),
    live: [{ id: 'a', state: 'thinking', since: NOW }],
    acts: Array.from({ length: 2000 }, (_, i) => act('abcdefgh'[i % 8], NOW - i * 290)),
  });
  for (let i = 0; i < 40; i++) beat(c, NOW);
  const t = [];
  for (let i = 0; i < 40; i++) {
    const s = performance.now();
    beat(c, NOW);
    t.push(performance.now() - s);
  }
  assert.ok(t.sort((a, b) => a - b)[20] < 8, `${t[20]} ms`);
});
test('the page is given both files', async () => {
  for (const f of ['beat.js', 'pulse.js']) assert.equal((await given(f))?.code, 200, f);
});
