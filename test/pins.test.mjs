// What stands at the top of a thread: who may put it there, how long it stays, and what never leaves a private chat.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Thread } from '../src/thread.mjs';
import { EACH, Pins, forGuest, untilOf } from '../src/pins.mjs';
import { detail } from '../src/guests.mjs';
import { Desk } from '../src/desk.mjs';
const wait = ms => new Promise(r => setTimeout(r, ms)),
  at = s => new Date(s).getTime(),
  HOUR = 3_600_000;
function house(t, { reply = () => 'PASS' } = {}) {
  const threads = new Map(),
    clock = { now: at('2026-12-29T10:00') },
    pins = new Pins({ threads, now: () => clock.now }),
    sent = [],
    saved = new Map(),
    heard = [];
  const open = (id, meta = {}, events = []) => {
    const own = [...events];
    saved.set(id, own);
    const x = new Thread({
      id,
      events,
      pins,
      settleMs: 5,
      graceMs: 20,
      againMs: 1,
      defaults: {
        title: id,
        seats: ['Ann', 'Bob'].map(name => ({
          id: name.toLowerCase(),
          name,
          soul: name,
          provider: 'claude',
          model: 'm',
        })),
        depth: 1,
        ...meta,
      },
      top: () => threads.get(x?.meta.room?.from ?? events.find(e => e.room)?.room.from) ?? x,
      save: (_, e) => own.push(JSON.parse(JSON.stringify(e))),
      emit: (type, d) => sent.push([type, d]),
      agentFor: s => ({
        fresh: true,
        reset() {},
        abort() {},
        async turn(p) {
          this.fresh = false;
          heard.push([s.id, p]);
          return reply(s.id, p, x);
        },
      }),
    });
    threads.set(id, x);
    return x;
  };
  t.after(() => {
    for (const x of threads.values()) x.halt();
  });
  return {
    open,
    pins,
    clock,
    sent,
    saved,
    heard,
    threads,
    quiet: async x => {
      for (let i = 0, calm = 0; i < 400 && calm < 6; i++) {
        await wait(5);
        calm = x.summary().busy ? 0 : calm + 1;
      }
    },
  };
}
const job = (id, state = 'doing', o = {}) => ({
  id,
  title: `Job ${id}`,
  state,
  by: 'Ann',
  made: '2026-12-29T09:00:00Z',
  at: '2026-12-29T09:00:00Z',
  ...o,
});

test('until when is read the way it is said, and what makes no sense is refused', () => {
  const now = at('2026-12-29T10:00'),
    u = s => {
      const x = untilOf(s, now, id => (id === 'ab12' || !id ? { id: 'ab12', title: 'The shop' } : null));
      return x?.at ? +new Date(x.at) : x;
    };
  assert.equal(u('2h'), now + 2 * HOUR);
  assert.equal(u('for 30 minutes'), now + HOUR / 2);
  assert.equal(u('until tonight'), at('2026-12-29T23:59:59'));
  assert.equal(u('tomorrow'), at('2026-12-30T23:59:59'));
  assert.equal(u('18:30'), at('2026-12-29T18:30'));
  assert.equal(u('09:00'), at('2026-12-30T09:00'));
  assert.equal(u('2027-01-02'), at('2027-01-02T23:59'));
  assert.equal(u('2027-01-02 08:00'), at('2027-01-02T08:00'));
  for (const s of ['good', 'for good', 'Always', 'forever']) assert.equal(u(s), null, s);
  for (const s of ['job', 'job ab12', 'until this job is in', 'until the job is done'])
    assert.deepEqual(u(s), { job: 'ab12', title: 'The shop' }, s);
  for (const s of ['', undefined, 'soon', '2020-01-01', 'job zzzz', '900d', '0h', '25:00'])
    assert.throws(() => u(s), Error, String(s));
});
test('the user pins anything, once, and takes it down again; it survives a restart', async t => {
  const h = house(t),
    x = h.open('a');
  x.add('ann', '## The plan\n**Three** parts', { files: [{ id: 'f1', name: 'shot.png', type: 'image/png', size: 1 }] });
  x.job(job('ab12'));
  x.sheet({ id: 's1', title: 'Home', html: '<b>x</b>', notes: [], at: '2026-12-29T09:00:00Z' });
  x.note('user', { kind: 'idea', text: 'Sell tea' });
  const p = await h.pins.add(x, 'user', { kind: 'message', n: 1 });
  assert.deepEqual([p.title, p.by, p.until], ['The plan', 'user', null]);
  for (const a of [
    { kind: 'file', n: 1, ref: 'f1' },
    { kind: 'job', ref: 'ab12' },
    { kind: 'sheet', ref: 's1' },
    { kind: 'idea', ref: x.board[0].id },
    { kind: 'link', ref: 'http://127.0.0.1:5173/a' },
  ])
    await h.pins.add(x, 'user', a);
  await h.pins.add(x, 'user', { kind: 'message', n: 1, until: 'tonight' });
  assert.equal(x.pins.length, 6);
  assert.ok(x.pins.find(q => q.kind === 'message').until.at);
  assert.equal(h.open('b', {}, h.saved.get('a')).pins.length, 6);
  h.pins.change(x, p.id, { do: 'drop' });
  assert.equal(x.pins.length, 5);
  assert.equal(h.sent.at(-1)[0], 'pins');
  for (const a of [
    { kind: 'message', n: 9 },
    { kind: 'file', n: 1, ref: 'zz' },
    { kind: 'job', ref: 'nope' },
    { kind: 'link', ref: 'javascript:alert(1)' },
    { kind: 'link', ref: 'https://me:secret@a.com' },
    { kind: 'zz' },
  ])
    await assert.rejects(h.pins.add(x, 'user', a), JSON.stringify(a));
});
test('time that is over, a job that is in and a thing that is gone take their pins along', async t => {
  const h = house(t),
    x = h.open('a');
  x.add('user', 'one');
  x.add('ann', 'two');
  x.job(job('ab12'));
  x.job(job('cd34'));
  x.sheet({ id: 's1', title: 'Home', html: 'x', notes: [], at: '' });
  await h.pins.add(x, 'user', { kind: 'message', n: 1, until: '2h' });
  await h.pins.add(x, 'ann', { kind: 'message', n: 2, why: 'x', until: 'job ab12' });
  await h.pins.add(x, 'user', { kind: 'sheet', ref: 's1' });
  await h.pins.add(x, 'user', { kind: 'job', ref: 'cd34' });
  h.clock.now += HOUR;
  h.pins.tidy(x);
  assert.equal(x.pins.length, 4);
  h.clock.now += HOUR;
  h.pins.tidy(x);
  assert.equal(x.pins.length, 3);
  x.job(job('ab12', 'done'));
  assert.deepEqual(
    x.pins.map(p => p.kind),
    ['sheet', 'job'],
  );
  x.sheet({ id: 's1', title: 'Home', html: 'x', notes: [], at: '', gone: true });
  x.job(job('cd34', 'done'));
  assert.deepEqual(
    x.pins.map(p => p.kind),
    ['job'],
    'a job that is done can stay in sight',
  );
  x.job(job('cd34', 'dropped'));
  assert.equal(x.pins.length, 0);
  await h.pins.add(x, 'user', { kind: 'message', n: 2 });
  x.rewind(2);
  assert.equal(x.pins.length, 0);
});
test('somebody here has a few of their own, says why, and leaves the others alone', async t => {
  const h = house(t),
    x = h.open('a');
  for (let i = 1; i < 7; i++) x.add('user', `m${i}`);
  const p = (by, a) => h.pins.tool(x, by, a),
    add = (n, o = {}) => p('ann', { action: 'add', what: `#${n}`, why: 'You asked for it', until: 'good', ...o });
  assert.match(await add(1), /Pinned "m1".*for good/);
  await assert.rejects(add(2, { why: '' }), /Say why/);
  await assert.rejects(add(2, { until: undefined }), /until when/i);
  await add(2);
  await add(3);
  assert.equal(EACH, 3);
  await assert.rejects(add(4), /3 up already/);
  const [one] = x.pins;
  await assert.rejects(p('bob', { action: 'drop', id: one.id }), /Ann's/);
  await assert.rejects(p('bob', { action: 'add', what: '#1', why: 'x', until: '1h' }), /already, by Ann/);
  assert.match(await p('ann', { action: 'change', id: one.id, until: '2h' }), /until/);
  assert.match(await p('ann', { action: 'drop', id: x.pins[1].id }), /down/);
  h.pins.change(x, x.pins[0].id, { do: 'drop' });
  assert.match(await add(4), /Pinned/);
  const down = [1, 2, 3].find(
    n => !x.pins.some(q => q.n === n) && x.unpinned.size && [...x.unpinned].some(k => k.endsWith(` ${n}`)),
  );
  await assert.rejects(add(down), /took that down/);
  h.pins.change(x, x.pins[0].id, { do: 'keep' });
  await assert.rejects(p('ann', { action: 'drop', id: x.pins.find(q => q.held).id }), /chose to keep/);
  const mine = await h.pins.add(x, 'user', { kind: 'message', n: 6 });
  await assert.rejects(p('ann', { action: 'drop', id: mine.id }), /the user's/);
});
test('the message they are writing goes up when it is there, and everyone knows what is pinned', async t => {
  const h = house(t, {
      reply: async (id, p, x) => {
        if (id === 'ann' && /shop\?/.test(p) && !x.pins.length) {
          await h.pins.tool(x, 'ann', { action: 'add', what: 'this', why: 'How to open it', until: 'tonight' });
          return 'The shop runs at http://127.0.0.1:5173.';
        }
        return 'PASS';
      },
    }),
    x = h.open('a');
  x.say('@Ann the shop?');
  await h.quiet(x);
  assert.equal(x.pins.length, 1);
  assert.equal(x.pins[0].n, x.messages.find(m => m.from === 'ann').n);
  x.say('@Bob and you?');
  await h.quiet(x);
  assert.ok(
    h.heard.some(([id, p]) => id === 'bob' && /Pinned at the top[\s\S]*by Ann, until[\s\S]*How to open it/.test(p)),
  );
  const n = h.heard.length;
  x.say('@Bob more?');
  await h.quiet(x);
  assert.doesNotMatch(
    h.heard.slice(n).find(([id]) => id === 'bob')[1],
    /Pinned at the top/,
    'said again only when it changed',
  );
});
test('what a room of work pins for the user stands in the main chat; other rooms keep their own', async t => {
  const h = house(t),
    main = h.open('main'),
    work = h.open('w', { room: { from: 'main', work: { n: 1 } } }),
    pair = h.open('p', { room: { from: 'main' } });
  main.add('user', 'build it');
  main.job(job('ab12'));
  work.add('user', 'build it');
  pair.add('ann', 'secret');
  await h.pins.tool(work, 'ann', { action: 'add', what: 'job ab12', why: 'x', until: 'good' });
  assert.equal(main.pins.length, 1);
  assert.equal(work.pins.length, 0);
  await h.pins.tool(pair, 'ann', { action: 'add', what: '#1', why: 'x', until: 'good' });
  assert.equal(pair.pins.length, 1);
  assert.equal(main.pins.length, 1);
  work.run.get('ann').busy = true;
  await h.pins.tool(work, 'ann', { action: 'add', what: 'this', why: 'It is ready', until: '1h' });
  const said = work.add('ann', 'It is built.');
  await h.pins.posted(work, 'ann', said);
  assert.equal(work.pins.length, 1);
  const copy = main.add('ann', 'It is built.', { room: 'w', was: said.n });
  await h.pins.passed(work, said, main, copy);
  assert.equal(work.pins.length, 0);
  assert.deepEqual([main.pins[1].n, main.pins[1].why], [copy.n, 'It is ready']);
});
test('nothing from a private chat is pinned anywhere else', async t => {
  const h = house(t),
    main = h.open('main'),
    dm = h.open('dm', { side: 'main', dm: 'Ann' });
  dm.commit({ t: 'report', id: 'r1', title: 'Private', summary: 's', by: 'ann', text: 'x' });
  await assert.rejects(h.pins.add(main, 'user', { kind: 'report', ref: 'r1', in: 'dm' }), /private/);
  await assert.rejects(h.pins.add(main, 'user', { kind: 'report', ref: 'r1' }), /not here/);
  h.pins.made = {
    list: async () => [{ type: 'file', id: 'x', thread: 'dm', private: true, folder: '/x', title: 'y' }],
    file: async () => '/x/y',
  };
  await assert.rejects(h.pins.add(main, 'user', { kind: 'made', ref: 'x' }), /private/);
  await h.pins.add(dm, 'user', { kind: 'report', ref: 'r1' });
  assert.equal(dm.pins.length, 1);
  assert.equal(main.pins.length, 0);
});
test('only files of this project can be pinned, and never one with keys', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'huddl-pins-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(path.join(dir, 'plan.md'), 'x');
  await writeFile(path.join(dir, '.env'), 'x');
  const h = house(t),
    x = h.open('a', { folder: dir, files: true });
  assert.equal((await h.pins.add(x, 'user', { kind: 'path', ref: path.join(dir, 'plan.md') })).title, 'plan.md');
  await assert.rejects(h.pins.add(x, 'user', { kind: 'path', ref: path.join(dir, '.env') }), /keys/);
  await assert.rejects(h.pins.add(x, 'user', { kind: 'path', ref: process.execPath }), /outside/);
  x.edit({ files: false });
  await assert.rejects(h.pins.add(x, 'user', { kind: 'path', ref: path.join(dir, 'plan.md') }), /turned off/);
});
test('a guest sees the pins but no jobs, paths, addresses or rooms, and no steps', () => {
  const pin = (kind, o = {}) => ({
      id: kind,
      kind,
      title: `t-${kind}`,
      why: 'w',
      by: 'ann',
      soul: 'S',
      name: 'Ann',
      at: '',
      until: null,
      ...o,
    }),
    pins = [
      pin('message', { n: 1, until: { job: 'ab12', title: 'Hidden job' } }),
      pin('path', { ref: '/Users/me/x' }),
      pin('job', { ref: 'ab12' }),
      pin('link', { ref: 'http://127.0.0.1:1' }),
      pin('report', { ref: 'r', in: 'room' }),
      pin('report', { ref: 'r2' }),
    ];
  assert.deepEqual(
    forGuest(pins).map(p => p.kind),
    ['message', 'report'],
  );
  const d = detail(
    {
      id: 'a',
      seats: [],
      reports: [],
      messages: [],
      live: [],
      board: [],
      reactions: [],
      pins,
      trace: [{ id: 'x', last: [{ t: 'rm x' }] }],
      did: { n: 1 },
    },
    {},
  );
  assert.deepEqual(d.trace, []);
  assert.doesNotMatch(JSON.stringify(d), /Hidden job|ab12|Users|127\.0|rm x|soul/);
});
test('the tool is there in a thread, answers, and says what is wrong', async t => {
  const h = house(t),
    x = h.open('a', { hands: false }),
    d = new Desk({ data: '/tmp/none', port: 1, neo: () => null, cua: { kill() {} }, thread: () => x, pins: h.pins }),
    token = d.door('a', 'ann').split('/').pop(),
    call = async (method, params) => (await d.serve(token, { id: 1, method, params })).body.result;
  x.add('user', 'hello there');
  assert.ok((await call('tools/list')).tools.some(y => y.name === 'pin'));
  const ok = await call('tools/call', {
    name: 'pin',
    arguments: { action: 'add', what: '#1', why: 'It matters', until: 'good' },
  });
  assert.match(ok.content[0].text, /Pinned "hello there"/);
  assert.equal(
    (
      await call('tools/call', {
        name: 'pin',
        arguments: { action: 'add', what: 'the thing', why: 'x', until: 'good' },
      })
    ).isError,
    true,
  );
  assert.equal((await call('tools/call', { name: 'pin', arguments: {} })).isError, true);
});
