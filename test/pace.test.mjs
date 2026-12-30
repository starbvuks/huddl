import test from 'node:test';
import assert from 'node:assert/strict';
import { Thread } from '../src/thread.mjs';
import { Rooms, soul } from '../src/rooms.mjs';
import { Work } from '../src/work.mjs';
const ago = m => new Date(Date.now() - m * 60_000).toISOString();
function room(t) {
  const threads = new Map(),
    said = [];
  let work, main;
  const rooms = new Rooms({ threads, create() {}, catalog: () => [], work: () => work });
  work = new Work({ rooms });
  main = new Thread({
    id: 'main-thread',
    defaults: {
      title: 'T',
      seats: ['Ann', 'Bob', 'Cy'].map(n => ({ id: n.toLowerCase(), name: n, provider: n, model: 'm' })),
      depth: 0,
      mode: 'open',
      hands: true,
      files: true,
    },
    agentFor: () => ({ fresh: true, abort() {}, reset() {}, turn: async () => 'PASS' }),
    emit() {},
    save() {},
    top: () => main,
    work,
    rested() {},
    present: () => Date.now(),
  });
  threads.set(main.id, main);
  main.whisper = (id, text) => said.push([id, text]);
  t.after(() => main.halt());
  return {
    main,
    work,
    said,
    job: (who, title, began, x = {}) =>
      work.save(main, {
        id: title,
        title,
        state: 'doing',
        by: soul(main, main.seat(who)),
        room: main.id,
        made: ago(began),
        began: ago(began),
        ...x,
      }),
  };
}
test('whoever takes longer than expected hears it once, and at twice that somebody free helps', t => {
  const h = room(t);
  h.job('ann', 'Search', 11, { minutes: 10, log: ['The index is there.'] });
  h.work.save(h.main, { id: 'w', title: 'Filters', state: 'open', after: ['Search'], made: ago(11) });
  h.work.pace(h.main);
  h.work.pace(h.main);
  assert.equal(h.said.length, 1);
  assert.equal(h.said[0][0], 'ann');
  assert.match(h.said[0][1], /has taken 11 minutes, and you said 10\. "Filters" waits for it/);
  assert.match(h.said[0][1], /Bob and Cy are free/);
  h.work.save(h.main, { ...h.work.jobs(h.main).find(j => j.id === 'Search'), began: ago(21) });
  h.work.pace(h.main);
  h.work.pace(h.main);
  assert.equal(h.said.length, 3);
  assert.equal(h.said[1][0], 'ann');
  assert.notEqual(h.said[2][0], 'ann');
  assert.match(h.said[2][1], /Look over their shoulder/);
  assert.match(h.said[2][1], /The index is there/);
});
test('what a job usually takes comes from the last ones, and nobody is hurried before that', t => {
  const h = room(t);
  assert.equal(h.work.usual(h.main), 12);
  for (const [i, m] of [4, 20, 22, 24, 90].entries())
    h.job('bob', `d${i}`, 100, { state: 'done', landed: ago(100 - m) });
  assert.equal(h.work.usual(h.main), 22);
  h.job('ann', 'Search', 15);
  h.work.pace(h.main);
  assert.equal(h.said.length, 0);
});
