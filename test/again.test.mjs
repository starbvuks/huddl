// Taking a message back, and carrying on somewhere else from one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Thread } from '../src/thread.mjs';

const make = (events, log) =>
  new Thread({
    id: 't',
    events,
    defaults: { seats: [{ id: 'a', name: 'Ada', provider: 'claude', model: 'm' }], hands: false, files: false },
    agentFor: () => {
      log.agents++;
      return {
        turn: () => new Promise(() => {}),
        abort() {
          log.aborts++;
        },
        reset() {
          log.resets++;
        },
      };
    },
    emit: t => log.sent.push(t),
    save: (_id, e) => log.saved.push(e),
  });
const talk = [
  { t: 'meta', title: 'x' },
  { t: 'msg', n: 1, from: 'user', text: 'one', at: '1' },
  { t: 'msg', n: 2, from: 'a', text: 'two', at: '2' },
  { t: 'board', op: 'add', item: { id: 'i1', n: 2, kind: 'idea', text: 'k' } },
  { t: 'msg', n: 3, from: 'user', text: 'three', at: '3' },
  { t: 'msg', n: 4, from: 'a', text: 'four', at: '4' },
  { t: 'board', op: 'add', item: { id: 'i2', n: 4, kind: 'idea', text: 'gone' } },
  { t: 'react', n: 4, by: 'user', kind: 'agree' },
  { t: 'act', id: 'x1', kind: 'file', state: 'done', after: 4, by: 'a', at: '4' },
  { t: 'act', id: 'x2', kind: 'run', state: 'done', after: 4, by: 'a', at: '4' },
  { t: 'story', text: 'old', upto: 4 },
  {
    t: 'mem',
    upto: 4,
    add: [
      { id: 'm1', from: [2], text: 'a' },
      { id: 'm2', from: [2, 4], text: 'b' },
    ],
  },
];

test('going back takes out the message and what followed, keeps the file, and starts everyone fresh', () => {
  const log = { agents: 0, aborts: 0, resets: 0, sent: [], saved: [] },
    t = make(talk, log),
    agents = log.agents;
  t.rewind(3);
  assert.deepEqual(
    t.messages.map(m => m.n),
    [1, 2],
  );
  assert.deepEqual(
    t.board.map(i => i.id),
    ['i1'],
  );
  assert.equal(t.reactions.length, 0);
  assert.deepEqual(
    t.acts.map(a => [a.id, a.after]),
    [['x1', 2]],
    'a file that is still changed stays in sight',
  );
  assert.equal(t.story, null);
  assert.deepEqual(
    t.mem.items.map(i => i.id),
    ['m1'],
  );
  assert.equal(t.mem.upto, 2);
  assert.equal(log.resets, 1);
  assert.equal(log.agents, agents + 1);
  assert.ok(log.sent.includes('reload'));
  assert.deepEqual(log.saved.at(-1), { t: 'cut', n: 3 });
  assert.equal(t.add('user', 'again').n, 3);
  const back = make([...talk, ...log.saved], { ...log, sent: [], saved: [] });
  assert.deepEqual(
    back.messages.map(m => m.text),
    ['one', 'two', 'again'],
    'the same after a restart',
  );
});
