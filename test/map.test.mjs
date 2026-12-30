// What the map is drawn from: real things only, capped, on demand, and nothing private.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Thread } from '../src/thread.mjs';
import { Rooms } from '../src/rooms.mjs';
import { BEATS, ROWS, SLICES, STROKES, mapOf, reelOf, runOf, slices } from '../src/map.mjs';

const T0 = Date.parse('2026-12-29T10:00:00Z'),
  ms = m => T0 + m * 60_000,
  iso = m => new Date(ms(m)).toISOString();
const seat = (id, more = {}) => ({
  id,
  soul: `s-${id}`,
  name: id[0].toUpperCase() + id.slice(1),
  provider: 'claude',
  model: 'm',
  ...more,
});
const say = (n, from, m, text, more = {}) => ({ t: 'msg', n, from, at: iso(m), text, ...more });
const act = (id, by, m, more = {}) => ({
  t: 'act',
  id,
  by,
  after: 1,
  at: iso(m),
  began: iso(m),
  ms: 1000,
  state: 'done',
  kind: 'run',
  title: `echo ${id}`,
  why: '',
  detail: '',
  out: '',
  ...more,
});
const job = (id, state, m, more = {}) => ({
  t: 'job',
  id,
  title: `Job ${id}`,
  words: '',
  n: 1,
  made: iso(0),
  by: state === 'open' ? null : 's-ann',
  state,
  at: iso(m),
  rounds: 0,
  ...more,
});
// Threads made of saved events: nobody runs, nothing is sent.
function house(t, all) {
  const threads = new Map(),
    rooms = new Rooms({
      threads,
      create: () => {
        throw new Error('no new rooms here');
      },
      catalog: () => [],
    });
  const open = (id, events) => {
    const x = new Thread({
      id,
      events,
      defaults: { stopped: true },
      agentFor: () => ({ fresh: true, reset() {}, abort() {}, turn: async () => 'PASS' }),
      top: () => rooms.top(x),
      emit() {},
      save(_k, e) {
        events.push(JSON.parse(JSON.stringify(e)));
      },
    });
    threads.set(id, x);
    return x;
  };
  for (const [id, events] of Object.entries(all)) open(id, events);
  t.after(() => {
    for (const x of threads.values()) x.halt();
  });
  return {
    rooms,
    threads,
    open,
    main: threads.get('main'),
    map: (id = 'main', at) => mapOf(rooms, threads.get(id), at),
    run: (before, most) => runOf(rooms, threads.get('main'), before, most),
  };
}
const main = (seats, ...l) => [{ t: 'meta', title: 'Harbour', created: iso(0), stopped: true, seats }, ...l];
const room = (id, seats, m, ...l) => [
  {
    t: 'meta',
    title: id,
    created: iso(m),
    stopped: true,
    room: { from: 'main', by: 's-ann', purpose: `what ${id} is for`, door: 'ask' },
    seats,
  },
  ...l,
];

test('steps and messages of one person come from every room of theirs, in order, and no more than fit', t => {
  const steps = Array.from({ length: 60 }, (_, i) => act(`a${i}`, 'ann', 10 + i, i === 59 ? { state: 'failed' } : {}));
  const h = house(t, {
    main: main([seat('ann', { away: 'Dock' }), seat('bob')], say(1, 'user', 0, 'go'), say(2, 'ann', 1, 'On it')),
    Dock: room('Dock', [seat('ann')], 5, ...steps, say(1, 'ann', 80, 'Bob, look at this')),
  });
  const b = h.map().beats;
  assert.equal(b['s-ann'].length, BEATS);
  assert.deepEqual([b['s-ann'].at(-1).k, b['s-ann'].at(-1).m, b['s-ann'].at(-1).r], ['say', 1, 'Dock']);
  assert.deepEqual([b['s-ann'].at(-2).id, b['s-ann'].at(-2).s], ['a59', 0], 'what failed says so');
  assert.ok(b['s-ann'].every((x, i, l) => !i || x.t >= l[i - 1].t));
  assert.equal(b['s-bob'], undefined, 'nothing is made up for somebody who did nothing');
});
test('private words, direct messages and side chats stay out, and so does what somebody was thinking', t => {
  const h = house(t, {
    main: main(
      [seat('ann'), seat('bob')],
      say(1, 'user', 0, 'go', { thinking: 'HIDDEN' }),
      act('x', 'ann', 1, { detail: 'HIDDEN detail', out: 'HIDDEN output' }),
    ),
    pair: [
      {
        t: 'meta',
        title: 'Ann and Bob',
        created: iso(2),
        stopped: true,
        room: { from: 'main', by: 's-ann', pair: ['s-ann', 's-bob'], purpose: 'SECRET', door: 'ask' },
        seats: [seat('ann'), seat('bob')],
      },
      say(1, 'ann', 3, 'SECRET pair'),
      act('p', 'ann', 3, { title: 'SECRET.sh' }),
    ],
    dm: [
      { t: 'meta', title: 'Ann', created: iso(2), stopped: true, side: 'main', dm: 's-ann', seats: [seat('ann')] },
      say(1, 'user', 3, 'SECRET dm'),
      act('d', 'ann', 4, { title: 'SECRET.sh' }),
    ],
    side: [
      { t: 'meta', title: 'Aside', created: iso(2), stopped: true, side: 'main', seats: [seat('bob')] },
      say(1, 'user', 3, 'SECRET side'),
    ],
  });
  const all = JSON.stringify([h.map(), h.run(), h.map('main', ms(60))]);
  assert.ok(!all.includes('SECRET'));
  assert.ok(!all.includes('HIDDEN'));
  assert.ok(all.includes('echo x'));
  assert.ok(JSON.stringify(h.map('dm')).includes('SECRET dm'), 'the chat itself has a map of its own');
  assert.ok(!JSON.stringify(h.map('dm')).includes('SECRET pair'));
});
test('a past moment shows who was where, what had happened by then and how the jobs stood', t => {
  const away = to => ({ t: 'meta', seats: [seat('ann', to ? { away: to } : {}), seat('bob')] }),
    file = main(
      [seat('ann'), seat('bob')],
      say(1, 'user', 0, 'go'),
      job('j1', 'open', 1),
      say(2, 'bob', 2, 'yes'),
      { ...away('Dock'), when: iso(5) },
      job('j1', 'doing', 6, { began: iso(6) }),
      job('j1', 'done', 20, { landed: iso(20), result: 'ok' }),
      { ...away(), when: iso(30) },
    );
  const h = house(t, {
    main: file,
    Dock: room('Dock', [seat('ann')], 5, act('a', 'ann', 7, { job: 'j1' }), act('b', 'ann', 18, { job: 'j1' }), {
      t: 'meta',
      seats: [seat('ann', { away: 'main' })],
      when: iso(30),
    }),
  });
  assert.equal(h.map().where['s-ann'], 'main', 'back again now');
  const past = h.map('main', ms(10));
  assert.equal(past.where['s-ann'], 'Dock');
  assert.deepEqual(past.stood, { j1: 'doing' });
  assert.equal(past.jobs.j1.n, 1);
  assert.deepEqual(
    past.beats['s-ann'].map(x => x.id),
    ['a'],
  );
  const early = h.map('main', ms(3));
  assert.deepEqual(
    early.rooms.map(r => r.id),
    ['main'],
  );
  assert.equal(early.where['s-ann'], 'main');
  assert.deepEqual(early.stood, { j1: 'open' });
  assert.equal(early.asks, undefined, 'a past moment has nothing to answer');
  assert.deepEqual([h.map().jobs.j1.n, h.map().jobs.j1.l.map(x => x.id)], [2, ['a', 'b']]);
});
test('moves and closings from now on keep the time they happened, also after a restart', t => {
  const file = main([seat('ann'), seat('bob')], say(1, 'user', 0, 'go')),
    h = house(t, { main: file, Dock: room('Dock', [seat('ann')], 1) }),
    was = Date.now();
  h.rooms.away(h.main, 's-ann', 'Dock');
  const saved = file.findLast(e => e.t === 'meta');
  assert.equal(saved.t, 'meta');
  assert.ok(Math.abs(Date.parse(saved.when) - was) < 5000);
  assert.equal(h.main.meta.when, undefined, 'the time belongs to the change, not to the thread');
  const again = house(t, { main: [...file], Dock: room('Dock', [seat('ann')], 1) });
  assert.equal(again.map().where['s-ann'], 'Dock');
  assert.equal(again.map('main', ms(0.5)).where['s-ann'], 'main');
});
test('a long thread stays small: the bars, the history a piece at a time, and the last strokes of a job', t => {
  const l = [],
    N = 3000;
  for (let i = 1; i <= N; i++)
    l.push(say(i, i % 30 === 1 ? 'user' : i % 2 ? 'ann' : 'bob', i, i % 5 ? 'fine' : `see #${i - 1}`));
  for (let i = 0; i < 400; i++) l.push(act(`s${i}`, 'ann', N + i / 100, { job: 'j1', after: N }));
  const h = house(t, { main: main([seat('ann'), seat('bob')], ...l) }),
    m = h.map();
  assert.equal(m.bars.all.length, SLICES);
  assert.equal(m.jobs.j1.l.length, STROKES);
  assert.equal(m.jobs.j1.n, 400);
  assert.ok(JSON.stringify(m).length < 60_000);
  assert.equal(
    m.bars.all.filter(Boolean).reduce((s, b) => s + b.y + Object.values(b.by).reduce((a, x) => a + x, 0), 0),
    N + 400,
    'every bar is made of what happened, and all of it is there',
  );
  const a = h.run();
  assert.ok(a.rows.filter(r => r.k === 'say').length <= ROWS);
  assert.equal(a.more, true);
  const b = h.run(a.from);
  assert.ok(b.rows.every(r => r.at < a.from));
  assert.equal(
    b.rows.filter(r => r.k === 'say').at(-1).n,
    a.rows.find(r => r.k === 'say').n - 1,
    'nothing is skipped between two pieces',
  );
});
test('a night without anybody is no wider than a short pause', t => {
  const h = house(t, {
      main: main(
        [seat('ann')],
        say(1, 'user', 0, 'go'),
        say(2, 'ann', 1, 'a'),
        say(3, 'ann', 2, 'b'),
        say(4, 'user', 900, 'morning'),
        say(5, 'ann', 901, 'c'),
        say(6, 'ann', 902, 'd'),
      ),
    }),
    l = slices([h.main], h.main);
  assert.equal(l.length, 8);
  assert.ok(l.findIndex(b => b?.n === 4) - l.findLastIndex(b => b && b.b <= ms(2)) <= 4);
  assert.deepEqual(house(t, { main: main([seat('ann')]) }).map().bars, { now: [], all: [] });
});
test('questions and permissions that wait for the user are named, with short choices to answer on the spot', t => {
  const h = house(t, {
      main: main(
        [seat('ann'), seat('bob')],
        say(1, 'ann', 1, 'One thing.\n```ask\n? Keep the seat?\n- Keep it\n- Let it go\n```'),
        say(2, 'bob', 2, '```ask\n? Two things?\n- a\n- b\n? And this?\n- c\n- d\n```'),
      ),
    }),
    m = h.map();
  assert.deepEqual(
    m.asks.map(a => [a.n, a.by, a.x, a.of ?? null]),
    [
      [1, 's-ann', 'Keep the seat?', ['Keep it', 'Let it go']],
      [2, 's-bob', 'Two things?', null],
    ],
  );
});
test('the user can take somebody to another room, unless they are on ice, muted or already there', async t => {
  const h = house(t, {
    main: main([seat('ann'), seat('bob', { muted: true }), seat('cy')], say(1, 'user', 0, 'go')),
    Dock: room('Dock', [seat('ann')], 1),
  });
  h.rooms.away(h.main, 's-ann', 'Dock');
  h.rooms.carryTo(h.main, 's-cy', 'Dock');
  assert.equal(h.map().where['s-cy'], 'Dock');
  assert.ok(h.threads.get('Dock').meta.seats.some(s => s.name === 'Cy'));
  assert.throws(() => h.rooms.carryTo(h.main, 's-cy', 'Dock'), /already there/);
  assert.throws(() => h.rooms.carryTo(h.main, 's-cy', 'gone'), /closed/);
  assert.throws(() => h.rooms.carryTo(h.main, 's-zed', 'Dock'), /not here/);
  h.rooms.carryTo(h.main, 's-cy', 'main');
  assert.equal(h.map().where['s-cy'], 'main');
  assert.ok(!h.main.meta.seats.find(s => s.id === 'cy').away);
});

test('playing it back picks the moments that matter, spread over the time, and never says one thing twice', () => {
  const T = Date.parse('2026-12-29T09:00:00Z'),
    at = m => new Date(T + m * 60_000).toISOString(),
    seats = ['ann', 'bob'].map(id => ({ id, name: id, provider: 'x', model: 'm' })),
    msg = (n, from, text, m) => ({ n, from, text, at: at(m) });
  const main = {
    id: 'main',
    meta: { title: 'M', seats, created: at(0) },
    messages: [
      msg(1, 'user', 'Build it', 0),
      ...Array.from({ length: 40 }, (_, i) => msg(i + 2, i % 2 ? 'ann' : 'bob', `word ${i}`, 1 + i)),
      msg(42, 'ann', 'The form is in', 50.5),
      msg(43, 'user', 'And the map?', 60),
    ],
    jobs: [{ id: 'j', title: 'The form', state: 'done', by: 'main-ann' }],
    jobWas: new Map([
      [
        'j',
        [
          [T + 5 * 60_000, 'doing'],
          [T + 40 * 60_000, 'check'],
          [T + 45 * 60_000, 'doing'],
          [T + 50 * 60_000, 'done'],
        ],
      ],
    ]),
    trace: { groups: [] },
    went: [],
  };
  main.top = () => main;
  const rooms = { ever: () => [main] },
    { l } = reelOf(rooms, main);
  assert.ok(l.length <= 24 && l.length > 10, String(l.length));
  assert.deepEqual(
    l.filter(e => e.k !== 'say').map(e => e.k),
    ['you', 'start', 'check', 'in', 'you'],
  );
  assert.ok(!l.some(e => e.x === 'The form is in'));
  assert.ok(l.every((e, i) => !i || e.at >= l[i - 1].at));
  assert.equal(l[0].x, 'Build it');
  assert.equal(reelOf(rooms, main, T + 59 * 60_000).from, 0);
  assert.equal(reelOf(rooms, main, T + 20 * 60_000).from, T + 20 * 60_000); // too little since then: all of it
});
