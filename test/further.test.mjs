import test from 'node:test';
import assert from 'node:assert/strict';
import { Thread } from '../src/thread.mjs';
import { Rooms, soul } from '../src/rooms.mjs';
import { Work } from '../src/work.mjs';
import { Drive } from '../src/drive.mjs';
import { Further } from '../src/further.mjs';
const wait = ms => new Promise(r => setTimeout(r, ms)),
  until = async f => {
    for (let i = 0; i < 600 && !f(); i++) await wait(5);
    assert.ok(f(), String(f));
  };
function room(t, turn, meta = {}) {
  const threads = new Map(),
    log = [],
    shut = [];
  let work, main;
  const rooms = new Rooms({ threads, create() {}, catalog: () => [], work: () => work });
  const me = id => soul(main, main.seat(id)),
    copies = {
      whole: async () => true,
      make: async (root, _title, id) => ({
        root,
        path: `/copies/${id}`,
        branch: `feat/${id}`,
        from: 'main',
        base: 'b',
      }),
      state: async () => ({ loose: '', ahead: 1 }),
      meet: async () => ({ files: [] }),
      changed: async () => [],
      clash: async () => [],
      bring: async c => {
        shut.push(['bring', c.path]);
        return { ok: true, commit: 'c1' };
      },
      drop: async c => {
        shut.push(['drop', c.path]);
        return { ok: true };
      },
      tidy: async () => {},
      head: async () => 'h',
    };
  work = new Work({ rooms, quickMs: 8000, copies });
  work.further = new Further({ work });
  const seats = ['Ann', 'Bob', 'Cy'].map(n => ({ id: n.toLowerCase(), name: n, provider: n, model: 'm' })),
    agentFor = s => ({
      fresh: true,
      abort() {},
      reset() {},
      turn: async p => {
        log.push([s.id, p]);
        return (await turn?.(s.id, p, { main, work, log })) ?? 'PASS';
      },
    });
  main = new Thread({
    id: 'main-thread',
    defaults: { title: 'T', seats, depth: 0, mode: 'open', hands: true, files: true, ...meta },
    agentFor,
    emit() {},
    save() {},
    settleMs: 2,
    graceMs: 20,
    top: () => main,
    work,
    rested() {},
    present: () => Date.now(),
    driver: new Drive({ work, answerMs: 60, further: work.further }),
  });
  threads.set(main.id, main);
  t.after(() => main.halt());
  return { me, main, work, log, shut, bets: () => work.jobs(main).filter(j => j.bet !== undefined) };
}
const done = (h, title, minutes, by = 'ann') => {
  const now = Date.now(),
    at = x => new Date(x).toISOString();
  return h.work.save(h.main, {
    id: Math.random().toString(36).slice(2, 6),
    title,
    state: 'done',
    by: h.me(by),
    commit: 'c',
    room: h.main.id,
    made: at(now - minutes * 60_000),
    began: at(now - minutes * 60_000),
    landed: at(now + 5),
  });
};
test('after real work somebody who did not build it takes it one step further, once', async t => {
  const h = room(t, null, { folder: '/shop' });
  h.main.say('Build the shop page.');
  done(h, 'The shop page', 20);
  await until(() => h.bets().length === 1);
  await until(() => h.log.some(([, p]) => /allowed to be daring/.test(p)));
  const j = h.bets()[0];
  assert.match(j.title, /^One step further: The shop page/);
  assert.notEqual(j.by ?? j.for, h.me('ann'));
  assert.match(j.brief, /Build the shop page/);
  await wait(150);
  assert.equal(h.bets().length, 1);
});
test('small things and threads that want none of it are left as they are', async t => {
  const a = room(t);
  a.main.say('Fix the typo.');
  done(a, 'The typo', 1);
  const b = room(t, null, { further: false });
  b.main.say('Build the shop page.');
  done(b, 'The shop page', 20);
  await wait(400);
  assert.equal(a.bets().length + b.bets().length, 0);
});
test('without a copy of its own it does not begin', async t => {
  const h = room(t, null, { folder: '/shop' });
  h.work.copies.make = async () => null;
  h.main.say('Build the shop page.');
  done(h, 'The shop page', 20);
  await until(() => h.bets().length === 1 && h.bets()[0].state === 'dropped');
  await wait(60);
  assert.ok(!h.log.some(([, p]) => /allowed to be daring/.test(p)));
});
test('it is shown, not brought in, until the user takes it', async t => {
  const h = room(t);
  const job = id => h.work.jobs(h.main).find(j => j.id === id),
    bet = id =>
      h.work.save(h.main, {
        id,
        title: 'One step further: x',
        state: 'doing',
        by: h.me('bob'),
        bet: true,
        room: h.main.id,
        brief: 'b',
        copy: { root: '/shop', path: `/copies/${id}`, branch: 'feat/x', from: 'main', base: 'b' },
        made: new Date().toISOString(),
      });
  bet('b1');
  const said = await h.work.tool(h.main, 'bob', {
    action: 'done',
    id: 'b1',
    result: 'The page fills itself in.',
    proof: 'none: looks',
  });
  assert.match(said, /Take this one step further/);
  assert.equal(job('b1').state, 'offered');
  assert.equal(h.shut.length, 0);
  assert.ok(!h.work.live(h.main).length);
  await assert.rejects(h.work.tool(h.main, 'ann', { action: 'take', id: 'b1' }), /made that/);
  await h.work.tool(h.main, 'bob', { action: 'take', id: 'b1' });
  assert.notEqual(job('b1').state, 'offered');
  assert.equal(job('b1').bet, false);
  bet('b2');
  await h.work.tool(h.main, 'bob', {
    action: 'done',
    id: 'b2',
    result: 'The page fills itself in.',
    proof: 'none: looks',
  });
  await h.work.tool(h.main, 'bob', { action: 'drop', id: 'b2', why: 'They left it.' });
  assert.equal(job('b2').state, 'dropped');
  assert.ok(!h.shut.some(([a, p]) => a === 'bring' && p === '/copies/b2'));
});
test('the two answers act at once and wake nobody else', async t => {
  const h = room(t),
    job = id => h.work.jobs(h.main).find(j => j.id === id),
    card = 'You can now do x.\n```ask\n? Take this one step further?\n- Take it\n- Leave it\n```';
  const offer = async id => {
    h.work.save(h.main, {
      id,
      title: 'One step further: x',
      state: 'doing',
      by: h.me('bob'),
      bet: true,
      room: h.main.id,
      brief: 'b',
      copy: { root: '/shop', path: `/copies/${id}`, branch: 'feat/x', from: 'main', base: 'b' },
      made: new Date().toISOString(),
    });
    await h.work.tool(h.main, 'bob', { action: 'done', id, result: 'The page fills itself in.', proof: 'none: looks' });
    return h.main.add('bob', card);
  };
  const a = await offer('b1');
  assert.equal(h.work.further.answer(h.main, a.n, ['Maybe later']), null);
  await h.work.further.answer(h.main, a.n, ['Leave it']).done;
  assert.equal(job('b1').state, 'dropped');
  assert.equal(h.log.length, 0);
  const b = await offer('b2');
  await h.work.further.answer(h.main, b.n, ['Take it']).done;
  assert.notEqual(job('b2').state, 'offered');
  await wait(60);
  assert.ok(h.log.some(([id, p]) => id === 'bob' && /The user took/.test(p)));
  assert.equal(h.work.further.answer(h.main, b.n, ['Take it']), null);
});
