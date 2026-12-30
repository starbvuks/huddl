// What the user lined up: it waits its turn, keeps its order, can be changed, and is still there after a restart.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Queue } from '../src/queue.mjs';
function house() {
  const said = [],
    sent = [],
    t = {
      id: 't',
      meta: {},
      messages: [],
      on: false,
      work: { moving: () => t.jobs },
      jobs: [],
      commit: e => Object.assign(t.meta, structuredClone(e)),
      send: (k, d) => sent.push([k, d]),
      active: () => t.on,
      stopped: () => !!t.halted,
      heard: () => ['a', 'b'],
    };
  const queue = new Queue({
    rooms: { threads: new Map([['t', t]]) },
    every: 0,
    say: (_x, b) => {
      said.push(b.text);
      t.messages.push({ from: 'user', text: b.text });
      t.on = true;
    },
  });
  return { t, queue, said, sent };
}
test('with nothing going on it goes out at once, otherwise it waits and they go one at a time', () => {
  const { t, queue, said, sent } = house();
  assert.equal(queue.put(t, { text: 'one' }), true);
  assert.equal(queue.put(t, { text: 'two' }), false);
  assert.equal(queue.put(t, { text: 'three' }), false);
  assert.deepEqual(said, ['one']);
  assert.equal(sent.at(-1)[1].queue.length, 2);
  queue.beat();
  assert.deepEqual(said, ['one']);
  t.on = false;
  queue.beat();
  queue.beat();
  assert.deepEqual(said, ['one', 'two']);
  t.on = false;
  queue.beat();
  assert.deepEqual(said, ['one', 'two', 'three']);
  assert.deepEqual(t.meta.queue, []);
});
test('it waits for work that is being made, and in a thread that never stops talking for everybody to have answered', () => {
  const { t, queue, said } = house();
  queue.put(t, { text: 'one' });
  queue.put(t, { text: 'two' });
  t.messages.push({ from: 'a' });
  queue.beat();
  assert.equal(said.length, 1);
  t.messages.push({ from: 'b' });
  t.jobs = [{}];
  queue.beat();
  assert.equal(said.length, 1);
  t.jobs = [];
  queue.beat();
  assert.equal(said.length, 2);
});
test('a stopped thread keeps it, and it can be changed, moved, sent now or taken out', () => {
  const { t, queue, said } = house();
  queue.put(t, { text: 'one' });
  for (const text of ['two', 'three', 'four']) queue.put(t, { text });
  t.on = false;
  t.halted = true;
  queue.beat();
  assert.equal(said.length, 1);
  const [two, three, four] = t.meta.queue;
  queue.edit(t, two.id, 'two, better');
  queue.move(t, four.id, 0);
  queue.drop(t, three.id);
  assert.deepEqual(
    t.meta.queue.map(q => q.text),
    ['four', 'two, better'],
  );
  queue.now(t, two.id);
  assert.equal(said.at(-1), 'two, better');
  assert.throws(() => queue.now(t, two.id));
  assert.throws(() => queue.put(t, { text: ' ' }));
});
