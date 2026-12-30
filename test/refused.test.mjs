import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Providers } from '../src/providers.mjs';
import { Thread } from '../src/thread.mjs';
import { Rooms, soul } from '../src/rooms.mjs';
import { Work } from '../src/work.mjs';
// Kimi's app says "the user rejected it" for every no, also for one that Huddl gave.
async function asks(t, answer) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'refused-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const rpc = new Providers(path.join(dir, 'empty')).all.kimi,
    sent = [],
    turn = {
      seat: { permit: async () => answer },
      calls: new Map(),
      held: 0,
      text: '',
      beat() {},
      over() {},
      stop() {},
      resolve() {
        turn.done = turn.text;
      },
      reject(e) {
        turn.done = e;
      },
    };
  rpc.turns.set('s', turn);
  rpc.call = async (_, p) => {
    sent.push(p.prompt[0].text);
    if (sent.length === 1) {
      const r = await rpc.refuse({
        id: 1,
        method: 'session/request_permission',
        params: {
          sessionId: 's',
          toolCall: { toolCallId: 'c', title: 'Bash', kind: 'execute', rawInput: { command: 'npm test' } },
          options: [
            { kind: 'allow_once', optionId: 'yes' },
            { kind: 'reject_once', optionId: 'no' },
          ],
        },
      });
      assert.equal(r.result.outcome.optionId, 'no');
      turn.text = 'The user declined it.';
    } else turn.text = 'I go on over there.';
    return { stopReason: 'end_turn' };
  };
  await rpc.prompt('s', 'Run the tests.', turn, {}, []);
  return { sent, turn };
}
test('a no from Huddl is told as what it is, before anything is said about it', async t => {
  const { sent, turn } = await asks(t, { yes: false, rule: true, say: 'Your hands are in "Main".' });
  assert.equal(sent.length, 2);
  assert.match(sent[1], /Your hands are in "Main"/);
  assert.match(sent[1], /came from Huddl/);
  assert.equal(turn.done, 'I go on over there.');
});
test('a no from the user stays a no from the user', async t => {
  const { sent, turn } = await asks(t, { yes: false, say: 'The user said no.' });
  assert.equal(sent.length, 1);
  assert.equal(turn.done, 'The user declined it.');
});
test('a job resumed from another room goes on where it lives, and whoever did it is told so', async t => {
  const threads = new Map();
  let work;
  const rooms = new Rooms({ threads, create() {}, catalog: () => [], work: () => work });
  work = new Work({ rooms, quickMs: 8000 });
  const spoke = [];
  const make = (id, room) => {
    const th = new Thread({
      id,
      defaults: {
        title: id === 'main-thread' ? 'Main' : 'Side',
        seats: [{ id: 'ann', name: 'Ann', provider: 'a', model: 'm', soul: 'ann-soul' }],
        depth: 0,
        mode: 'open',
        hands: true,
        files: true,
        ...(room ? { room } : {}),
      },
      agentFor: () => ({
        fresh: true,
        abort() {},
        reset() {},
        turn: async () => {
          spoke.push(id);
          return 'PASS';
        },
      }),
      emit() {},
      save() {},
      settleMs: 2,
      graceMs: 20,
      top: x => threads.get('main-thread') ?? x,
      work,
      rested() {},
      present: () => Date.now(),
    });
    threads.set(id, th);
    t.after(() => th.halt());
    return th;
  };
  const main = make('main-thread'),
    side = make('side-thread', { from: 'main-thread', by: 'ann-soul' }),
    me = soul(main, main.seat('ann'));
  assert.equal(me, soul(side, side.seat('ann')));
  work.save(main, {
    id: 'j1',
    title: 'Do the ride',
    state: 'paused',
    resumeState: 'doing',
    by: me,
    room: main.id,
    made: new Date().toISOString(),
  });
  const said = await work.tool(side, 'ann', { action: 'resume', id: 'j1' });
  assert.match(said, /goes on in "Main"/);
  assert.match(said, /do not pause it/);
  assert.equal(work.jobs(main).find(j => j.id === 'j1').state, 'doing');
  for (let i = 0; i < 200 && !spoke.includes('main-thread'); i++) await new Promise(r => setTimeout(r, 5));
  assert.ok(spoke.includes('main-thread'));
});
