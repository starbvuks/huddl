// What the user does on the board: give a job to somebody else, put it before another, say it differently, add one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Thread } from '../src/thread.mjs';
import { Rooms } from '../src/rooms.mjs';
import { Work } from '../src/work.mjs';
import { board } from '../src/board.mjs';
const wait = ms => new Promise(r => setTimeout(r, ms)),
  until = async f => {
    for (let i = 0; i < 400 && !f(); i++) await wait(5);
    assert.ok(f(), String(f));
  },
  never = () => new Promise(() => {});
function desk(t, { reply = never, seats = {} } = {}) {
  const threads = new Map(),
    sent = [];
  let work;
  const agentFor = () => ({
      fresh: true,
      abort() {},
      reset() {},
      async turn(p) {
        this.fresh = false;
        return (await reply(p)) ?? 'PASS';
      },
    }),
    all = ['Ann', 'Bob', 'Cy'].map(n => ({
      id: n.toLowerCase(),
      name: n,
      soul: n.toLowerCase(),
      provider: n.toLowerCase(),
      model: 'm',
      ...seats[n.toLowerCase()],
    })),
    rooms = new Rooms({ threads, create: () => {}, catalog: () => [], work: () => work });
  work = new Work({ rooms });
  const main = new Thread({
    id: 'main-thread',
    defaults: { title: 'T', seats: all, depth: 0, mode: 'open', hands: false, folder: '' },
    agentFor,
    emit: (type, d) => sent.push([type, JSON.parse(JSON.stringify(d))]),
    save() {},
    settleMs: 2,
    graceMs: 30,
    top: () => rooms.top(main),
    work,
    rested: r => rooms.rested(r),
    present: () => Date.now(),
  });
  threads.set(main.id, main);
  t.after(() => main.halt());
  const put = (id, o = {}) =>
      work.save(main, {
        id,
        title: `Job ${id}`,
        state: 'open',
        by: null,
        from: null,
        room: main.id,
        rounds: 0,
        made: new Date().toISOString(),
        ...o,
      }),
    job = id => main.jobs.find(j => j.id === id);
  return { main, work, put, job, sent, act: b => board(work, main, b) };
}
test('a job somebody is at goes to another person, with all that was noted, and the change is told once', async t => {
  const h = desk(t);
  h.put('a1', { state: 'doing', by: 'ann', began: new Date().toISOString(), log: ['Half of it stands'], minutes: 9 });
  h.act({ action: 'give', id: 'a1', to: 'bob' });
  await until(() => h.job('a1').state === 'doing' && h.job('a1').by === 'bob');
  const j = h.job('a1');
  assert.deepEqual(j.log, ['Half of it stands']);
  assert.deepEqual(j.had, ['ann']);
  assert.equal(j.why, 'You chose Bob for it');
  assert.deepEqual(
    h.main.passes.map(p => [p.from, p.to, p.note]),
    [['ann', 'bob', 'You chose Bob for it']],
  );
  assert.equal(h.sent.filter(([k, d]) => k === 'job' && d.pass).length, 1);
  assert.equal(h.main.detail().passes.length, 1);
});
test('it goes to nobody who is not here, and not while it is being checked', t => {
  const h = desk(t, { seats: { cy: { muted: true } } });
  h.put('a1', { state: 'doing', by: 'ann' });
  h.put('a2', { state: 'check', by: 'ann', checker: 'bob' });
  assert.throws(() => h.act({ action: 'give', id: 'a1', to: 'cy' }), /not listening/);
  assert.throws(() => h.act({ action: 'give', id: 'a1', to: 'zed' }), /not in this thread/);
  assert.throws(() => h.act({ action: 'give', id: 'a2', to: 'bob' }), /being checked/);
  assert.throws(() => h.act({ action: 'give', id: 'nope', to: 'bob' }), /not on the list/);
  assert.equal(h.job('a1').by, 'ann');
});
test('what is waiting starts in the order the user gave it', async t => {
  const h = desk(t, { seats: { bob: { muted: true }, cy: { muted: true } } });
  for (const id of ['a1', 'a2', 'a3']) h.put(id);
  h.act({ action: 'order', ids: ['a3', 'a1', 'a3', 'gone'] });
  assert.deepEqual(
    ['a1', 'a2', 'a3'].map(id => h.job(id).rank),
    [2, undefined, 1],
  );
  h.work.deal(h.main);
  await until(() => h.job('a3').by === 'ann');
  assert.equal(h.job('a1').by, null, 'one at a time');
  assert.throws(() => h.act({ action: 'order', ids: [] }), /Nothing there/);
});
test('new words change a job nobody began, and reach whoever is at it', t => {
  const h = desk(t);
  h.put('a1');
  h.put('a2', { state: 'doing', by: 'ann', words: 'old' });
  h.act({ action: 'words', id: 'a1', title: '  A better\nname ' });
  assert.equal(h.job('a1').title, 'A better name');
  assert.equal(h.job('a1').tips, undefined);
  h.act({ action: 'words', id: 'a2', title: 'Job a2', words: 'Blue, not red' });
  assert.match(h.job('a2').tips, /counts now: Job a2\nBlue, not red/);
  assert.equal(h.job('a2').words, 'Blue, not red');
  assert.throws(() => h.act({ action: 'words', id: 'a1', title: ' ' }), /few words/);
});
test('a card the user adds is a job like any other, and only once', async t => {
  const h = desk(t);
  h.act({ action: 'add', title: 'Try it on a phone', to: 'cy' });
  const j = h.main.jobs[0];
  assert.deepEqual([j.added, j.for, j.named, j.words], [true, 'cy', true, 'Try it on a phone']);
  await until(() => h.job(j.id).by === 'cy');
  assert.throws(() => h.act({ action: 'add', title: 'Try it on a phone' }), /already/);
  assert.throws(() => h.act({ action: 'add', title: '' }), /few words/);
});
test('pausing and going on still works the same way, and nothing starts in a stopped thread', t => {
  const h = desk(t);
  h.put('a1', { state: 'doing', by: 'ann' });
  h.act({ action: 'pause', id: 'a1' });
  assert.equal(h.job('a1').state, 'paused');
  h.main.edit({ stopped: true });
  h.act({ action: 'give', id: 'a1', to: 'bob' });
  assert.deepEqual([h.job('a1').state, h.job('a1').for, h.job('a1').resumeState], ['open', 'bob', undefined]);
});
test('a card that only sounds like another one is welcome, the same words twice are not', t => {
  const h = desk(t);
  h.act({ action: 'add', title: 'Empty states' });
  h.act({ action: 'add', title: 'Check the wording of the empty states' });
  assert.equal(h.main.jobs.length, 2);
  assert.throws(() => h.act({ action: 'add', title: 'empty states.' }), /already/);
});
