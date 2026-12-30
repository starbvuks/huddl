// On ice: in the thread, out of everything, and back by themselves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Thread } from '../src/thread.mjs';
import { Rooms, soul } from '../src/rooms.mjs';
import { Work } from '../src/work.mjs';
import { Later } from '../src/later.mjs';
import { Ice } from '../src/ice.mjs';
import { untilSays, morning, left, calledOnIce } from '../public/until.js';

const wait = ms => new Promise(r => setTimeout(r, ms)),
  until = async f => {
    for (let i = 0; i < 600 && !f(); i++) await wait(5);
    assert.ok(f(), String(f));
  },
  HOUR = 3600_000;
// A thread with everything around it that matters here. `reply` decides what each says, and may wait; `told` is what they heard in the middle of a turn.
function house(
  t,
  { names = ['Ann', 'Bob', 'Cy'], reply = () => 'PASS', tell = true, endMs, events = null, folder = '' } = {},
) {
  const threads = new Map(),
    log = [],
    told = [],
    saved = new Map(),
    refused = [],
    quit = [],
    clock = { at: 0 },
    now = () => Date.now() + clock.at;
  let n = 0,
    work,
    ice,
    later,
    h;
  const agentFor = s => {
    const a = {
      fresh: true,
      cut: null,
      abort() {
        this.cut?.(new Error('stopped'));
      },
      reset() {
        this.fresh = true;
      },
      ...(tell
        ? {
            async tell(x) {
              told.push([s.id, x]);
              return true;
            },
          }
        : {}),
      async turn(p) {
        this.fresh = false;
        log.push({ who: s.id, room: s.thread, p });
        await wait(2);
        return (
          (await Promise.race([
            Promise.resolve(reply(s.id, p, h)),
            new Promise((_, no) => {
              this.cut = no;
            }),
          ])) ?? 'PASS'
        );
      },
    };
    return a;
  };
  const open = (id, defaults, old = []) => {
    const x = new Thread({
      id,
      defaults,
      events: old,
      agentFor,
      emit() {},
      save: (k, e) => saved.set(k, [...(saved.get(k) ?? old), structuredClone(e)]),
      settleMs: 2,
      graceMs: 20,
      top: () => rooms.top(x),
      main: () => threads.get(x.meta.side),
      work,
      ice,
      later,
      present: () => Date.now(),
    });
    threads.set(id, x);
    return x;
  };
  const rooms = new Rooms({
    threads,
    create: extra => open(`room-${++n}-id`, extra),
    catalog: () => [],
    work: () => work,
  });
  work = new Work({ rooms });
  later = new Later({ threads, now });
  ice = new Ice({
    rooms,
    work,
    now,
    quit: (_r, id) => quit.push(id),
    refuse: (_r, id) => refused.push(id),
    ...(endMs === undefined ? {} : { endMs }),
  });
  const seats = names.map(name => ({ id: name.toLowerCase(), name, provider: name.toLowerCase(), model: 'm' }));
  if (events) for (const [id, e] of events) open(id, undefined, e);
  const main =
    threads.get('main-thread') ?? open('main-thread', { title: 'Harbor', seats, depth: 1, hands: false, folder });
  t.after(() => {
    for (const x of threads.values()) x.halt();
  });
  return (h = {
    main,
    rooms,
    threads,
    log,
    told,
    saved,
    work,
    ice,
    later,
    clock,
    refused,
    quit,
    do: (id, a, r = main) => work.tool(r, id, a),
    of: (who, r) => log.filter(l => l.who === who && (!r || l.room === r.id)),
    rest: () => until(() => !main.active()),
  });
}

test('on ice they stay in the thread, get no turn, and the others know until when', async t => {
  const h = house(t);
  await h.ice.put(h.main, ['cy'], new Date(Date.now() + HOUR).toISOString());
  assert.equal(h.main.meta.seats.length, 3);
  assert.deepEqual(h.main.heard(), ['ann', 'bob']);
  h.main.say('What do you all think?');
  await h.rest();
  assert.equal(h.of('cy').length, 0);
  assert.match(h.of('ann')[0].p, /Cy is on ice until .*do not ask them/s);
  assert.equal(h.main.acts.at(-1).title.startsWith('is on ice until'), true);
  for (const go of [
    () => h.main.retry('cy'),
    () => h.main.whisper('cy', 'psst'),
    () => h.main.speak('cy', 'chat'),
    () => h.main.say('@all once more'),
  ]) {
    go();
    await h.rest();
  }
  assert.equal(h.of('cy').length, 0);
});
test('what is only for somebody on ice waits for them, and nobody else takes it', async t => {
  const h = house(t);
  await h.ice.put(h.main, ['cy']);
  h.main.say('@Cy how is it going?');
  await wait(40);
  assert.equal(h.log.length, 0);
  assert.equal(h.main.messages.length, 1);
  h.main.say('@Cy @Ann and now?');
  await until(() => h.of('ann').length);
  await h.rest();
  assert.equal(h.of('cy').length, 0);
  h.ice.back(h.main, ['cy']);
  await until(() => h.of('cy').length);
  assert.match(h.of('cy')[0].p, /how is it going\?/);
  assert.match(h.of('cy')[0].p, /you are back now/);
  assert.deepEqual(h.main.heard(), ['ann', 'bob', 'cy']);
});
test('brought back by a mention, they answer that once and not twice', async t => {
  const h = house(t);
  await h.ice.put(h.main, ['cy']);
  h.main.say('hello');
  await h.rest();
  h.ice.back(h.main, ['cy'], { calm: true });
  await wait(20);
  assert.equal(h.of('cy').length, 0);
  h.main.say('@Cy are you there?');
  await h.rest();
  assert.equal(h.of('cy').length, 1);
  assert.match(h.of('cy')[0].p, /are you there/);
});
test('somebody always stays awake', async t => {
  const h = house(t);
  assert.throws(() => h.ice.put(h.main, ['ann', 'bob', 'cy']), /has to stay awake/);
  assert.ok(!h.main.meta.seats.some(s => s.ice));
  await h.ice.put(h.main, ['ann', 'bob']);
  assert.throws(() => h.ice.put(h.main, ['cy']), /stay awake/);
  assert.throws(() => h.ice.put(h.main, ['ann'], new Date(Date.now() - 1000).toISOString()), /has passed/);
  assert.throws(() => h.ice.put(h.main, ['nobody']), /not in this room/);
});
test('they end the step they are at, and their job goes on with somebody else, with notes and copy', async t => {
  let end;
  const h = house(t, {
    reply: (id, p) =>
      id === 'ann' && /unfinished|not finished|speaking to you directly/.test(p)
        ? new Promise(r => {
            end = r;
          })
        : 'PASS',
  });
  h.main.say('@Ann build the tide table');
  await until(() => end);
  await h.do('ann', { action: 'add', title: 'Tide table', take: true });
  const j = h.main.jobs[0];
  h.work.save(h.main, { ...j, copy: { path: '/tmp/copy-of-it', root: '/tmp/it', branch: 'x', base: 'abcdefabcdef' } });
  await h.ice.put(h.main, ['ann'], new Date(Date.now() + HOUR).toISOString());
  assert.match(h.told.find(x => x[0] === 'ann')[1], /End the step you are at.*action note/s);
  assert.equal(h.main.jobs[0].by, soul(h.main, h.main.seat('ann')), 'still theirs while they finish the step');
  await h.do('ann', { action: 'note', note: 'Low water is right, high water is left' });
  await assert.rejects(h.do('ann', { action: 'add', title: 'Something else', take: true }), /on ice/);
  end('PASS');
  await until(() => h.main.jobs[0].by && h.main.jobs[0].by !== soul(h.main, h.main.seat('ann')));
  const now = h.main.jobs[0];
  assert.equal(now.state, 'doing');
  assert.equal(now.copy.path, '/tmp/copy-of-it');
  assert.deepEqual(now.log, ['Low water is right, high water is left']);
  assert.ok(!now.not?.length, 'they did not give up on it');
  const who = now.by.endsWith('bob') ? 'bob' : 'cy';
  await until(() => h.of(who).some(l => /Ann worked on it before you/.test(l.p) && /high water is left/.test(l.p)));
});
test('whoever cannot be spoken to in the middle of a step is let go, and never holds a job', async t => {
  const h = house(t, {
    tell: false,
    reply: (id, p) => (id === 'ann' && /directly/.test(p) ? new Promise(() => {}) : 'PASS'),
  });
  h.main.say('@Ann build it');
  await until(() => h.main.run.get('ann').busy);
  await h.do('ann', { action: 'add', title: 'Tide table', take: true });
  h.main.commit({
    t: 'act',
    id: 'a1',
    by: 'ann',
    kind: 'run',
    state: 'running',
    title: 'npm test',
    at: new Date().toISOString(),
  });
  await h.ice.put(h.main, ['ann']);
  h.ice.look();
  assert.ok(h.main.run.get('ann').busy, 'what they are running is seen through');
  h.main.commit({
    t: 'act',
    id: 'a1',
    by: 'ann',
    kind: 'run',
    state: 'done',
    title: 'npm test',
    at: new Date().toISOString(),
  });
  h.ice.look();
  assert.equal(h.main.run.get('ann').busy, false);
  assert.notEqual(h.main.jobs[0].by, soul(h.main, h.main.seat('ann')));
  await until(() => h.main.jobs[0].by);
});
test('a step that never ends is ended, with what it was running', async t => {
  const h = house(t, {
    endMs: 1000,
    reply: (id, p) => (id === 'ann' && /directly/.test(p) ? new Promise(() => {}) : 'PASS'),
  });
  h.main.say('@Ann build it');
  await until(() => h.main.run.get('ann').busy);
  h.main.commit({
    t: 'act',
    id: 'a1',
    by: 'ann',
    kind: 'run',
    state: 'running',
    title: 'sleep',
    at: new Date().toISOString(),
  });
  h.main.commit({
    t: 'act',
    id: 'a2',
    by: 'ann',
    kind: 'run',
    state: 'waiting',
    title: 'rm',
    at: new Date().toISOString(),
  });
  await h.ice.put(h.main, ['ann']);
  assert.deepEqual(h.refused, ['a2']);
  h.ice.look();
  assert.ok(h.main.run.get('ann').busy);
  h.clock.at = 5000;
  h.ice.look();
  assert.equal(h.main.run.get('ann').busy, false);
  assert.deepEqual(h.quit, ['a1']);
});
test('a check goes to somebody else', async t => {
  const h = house(t);
  h.main.say('hi');
  await h.rest();
  const id = n => soul(h.main, h.main.seat(n));
  h.work.save(h.main, {
    id: 'j1',
    title: 'Tide table',
    state: 'check',
    by: id('ann'),
    checker: id('bob'),
    room: h.main.id,
    result: 'it is there',
    rounds: 0,
    made: new Date().toISOString(),
  });
  await h.ice.put(h.main, ['bob']);
  assert.equal(h.main.jobs[0].checker, id('cy'));
  assert.ok(!h.main.run.get('bob').news.length);
});
test('whoever led gives it to somebody who is awake', async t => {
  let end;
  const h = house(t, {
    reply: (_id, p) =>
      /settled on you to lead/.test(p) && !end
        ? new Promise(r => {
            end = r;
          })
        : 'PASS',
  });
  h.main.meta.hands = true;
  h.main.say('add a --help flag to split.mjs and run the test');
  await until(() => end);
  const was = h.main.lead.id;
  await h.ice.put(h.main, [was]);
  end('PASS');
  await until(() => h.log.some(l => l.who !== was && /was leading this. It is yours now/.test(l.p)));
  assert.ok(h.of(was).length === 1);
});
test('when the time is over they come back, catch up, and take up what nobody took', async t => {
  const h = house(t, { names: ['Ann', 'Bob'] });
  await h.do('ann', { action: 'add', title: 'Tide table', take: true });
  h.main.edit({ seats: h.main.meta.seats });
  h.main.stop();
  await h.ice.put(h.main, ['ann'], new Date(Date.now() + HOUR).toISOString());
  assert.equal(h.main.jobs[0].state, 'open');
  h.main.go();
  h.main.add('bob', 'Something happened');
  h.ice.look();
  assert.ok(h.main.seat('ann').ice);
  h.clock.at = HOUR + 1000;
  h.ice.look();
  assert.ok(!h.main.seat('ann').ice);
  assert.ok(!h.main.seat('ann').muted);
  await until(() => h.of('ann').length);
  assert.match(h.of('ann')[0].p, /Something happened/);
  assert.match(h.of('ann')[0].p, /yours again: "Tide table"/);
  await until(() => h.main.jobs[0].by === soul(h.main, h.main.seat('ann')));
});
test('nothing happened meanwhile, so coming back costs nothing', async t => {
  const h = house(t);
  h.main.say('hi');
  await h.rest();
  await wait(5);
  await h.ice.put(h.main, ['ann'], new Date(Date.now() + HOUR).toISOString());
  const n = h.log.length;
  h.clock.at = 2 * HOUR;
  h.ice.look();
  await wait(40);
  assert.equal(h.log.length, n);
  assert.ok(!h.main.seat('ann').ice);
});
test('it outlives a restart: still on ice before the time, back after it', async t => {
  const h = house(t);
  await h.ice.put(h.main, ['cy'], new Date(Date.now() + HOUR).toISOString());
  await h.ice.put(h.main, ['bob']);
  h.main.say('go on');
  await h.rest();
  const two = house(t, { events: h.saved });
  two.ice.look();
  assert.ok(two.main.seat('cy').ice);
  assert.deepEqual(two.main.heard(), ['ann']);
  two.main.say('and now?');
  await two.rest();
  assert.equal(two.of('cy').length, 0);
  two.clock.at = 2 * HOUR;
  two.ice.look();
  assert.ok(!two.main.seat('cy').ice);
  assert.ok(two.main.seat('bob').ice, 'no end was set for them');
  await until(() => two.of('cy').length);
  assert.match(two.of('cy')[0].p, /go on/);
});
test('it holds in every room of the thread and in the private chats', async t => {
  const h = house(t),
    me = soul(h.main, h.main.seat('cy')),
    room = h.rooms.create({
      title: 'Tides',
      named: true,
      depth: 1,
      hands: false,
      seats: [
        { ...h.main.seat('ann'), soul: soul(h.main, h.main.seat('ann')) },
        { ...h.main.seat('cy'), soul: me },
      ],
      room: { from: h.main.id, by: me, purpose: 'x', door: 'open' },
    }),
    dm = h.rooms.dm(h.main, me),
    side = h.rooms.create({
      side: h.main.id,
      title: 'Side chat with Cy',
      depth: 1,
      hands: false,
      seats: structuredClone(h.main.meta.seats).map(x => ({ ...x, muted: x.id !== 'cy' })),
    });
  await h.ice.put(room, ['cy']);
  for (const r of [h.main, room, dm, side]) assert.ok(r.meta.seats.find(s => s.name === 'Cy').ice, r.meta.title);
  assert.ok(!h.rooms.person(h.main, 'Cy').in.length);
  dm.say('psst');
  side.say('and you?');
  room.say('@Cy here too');
  await wait(40);
  assert.equal(h.of('cy').length, 0);
  assert.throws(() => h.rooms.write(h.main, 'cy', { say: 'x' }), /on ice/);
  h.rooms.follow(h.main);
  assert.ok(dm.meta.seats[0].ice && dm.meta.seats[0].muted);
  await assert.rejects(h.rooms.tool(h.main, 'ann', { action: 'talk', people: ['Cy'], say: 'hey' }), /on ice/);
  assert.match(await h.rooms.tool(room, 'ann', { action: 'look' }), /Cy \(on ice\)/);
  h.ice.back(dm, [dm.meta.seats[0].id]);
  for (const r of [h.main, room, dm, side]) assert.ok(!r.meta.seats.find(s => s.name === 'Cy').ice, r.meta.title);
  assert.ok(side.seat('ann').muted);
  await until(() => h.of('cy', dm).length && h.of('cy', side).length);
  assert.match(h.of('cy', dm)[0].p, /psst/);
});
test('somebody the user had muted is muted again afterwards', async t => {
  const h = house(t);
  h.main.edit({ seats: h.main.meta.seats.map(s => (s.id === 'cy' ? { ...s, muted: true } : s)) });
  await h.ice.put(h.main, ['cy'], new Date(Date.now() + HOUR).toISOString());
  h.main.say('x');
  await h.rest();
  h.clock.at = 2 * HOUR;
  h.ice.look();
  assert.equal(h.main.seat('cy').muted, true);
  assert.ok(!h.main.seat('cy').ice);
  await wait(30);
  assert.equal(h.of('cy').length, 0);
});
test('what was planned for them waits until they are back', async t => {
  const h = house(t);
  h.later.add(h.main, 'user', { text: 'Look at the tides', in: '10m', who: 'cy' });
  await h.ice.put(h.main, ['cy'], new Date(Date.now() + HOUR).toISOString());
  h.clock.at = 20 * 60_000;
  h.later.look();
  await wait(20);
  assert.equal(h.main.messages.length, 0);
  assert.equal(h.later.of(h.main).length, 1);
  h.clock.at = 2 * HOUR;
  h.ice.look();
  h.later.look();
  await until(() => h.of('cy').length);
  assert.match(h.of('cy').at(-1).p, /Look at the tides/);
});
test('the time is said the way people say it', () => {
  const at = (d, h, m = 0) => new Date(2027, 0, d, h, m).getTime(),
    now = at(5, 14);
  assert.equal(untilSays(at(5, 16, 30), now), '16:30');
  assert.equal(untilSays(at(6, 9), now), 'tomorrow at 09:00');
  assert.equal(untilSays(at(8, 9), now), 'Friday at 09:00');
  assert.equal(untilSays(at(20, 9), now), '20 Jan at 09:00');
  assert.equal(morning(now), at(6, 9));
  assert.equal(morning(at(5, 2)), at(5, 9));
  assert.equal(left(new Date(now + 30 * 60_000).toISOString(), now), '30 min');
  assert.equal(left(new Date(now + 90 * 60_000).toISOString(), now), '1 h 30 min');
  assert.equal(left(new Date(now + 19 * HOUR).toISOString(), now), '19 h');
  assert.equal(left(new Date(now + 60 * HOUR).toISOString(), now), '3 days');
});

test('who on ice a message speaks to', () => {
  const l = [
      { id: 'a', name: 'Fern', ice: { until: null } },
      { id: 'b', name: 'Fern 2' },
      { id: 'c', name: 'Kimi', ice: { until: null }, known: ['Moon'] },
      { id: 'd', name: 'Codex' },
    ],
    who = t => calledOnIce(t, l).join();
  assert.equal(who('@Fern look at this'), 'a');
  assert.equal(who('@fern and @KIMI'), 'a,c');
  assert.equal(who('@Fern 2 look at this'), '');
  assert.equal(who('Kimi, can you?'), 'c');
  assert.equal(who('Fine. Moon: your turn'), 'c');
  assert.equal(who('@Moon'), 'c');
  assert.equal(who('What Kimi said was good'), '');
  assert.equal(who('@everyone go'), '');
  assert.equal(who('@Codex go'), '');
});

test('somebody puts a colleague on ice when the user asks for it, and never on their own account', async t => {
  const h = house(t);
  h.rooms.ice = h.ice;
  const asks = a => h.rooms.tool(h.main, 'ann', a);
  await assert.rejects(asks({ action: 'ice', people: ['Cy'] }), /Only when the user asks/);
  h.main.say('Ann, put Cy on ice for an hour');
  await h.rest();
  assert.match(await asks({ action: 'ice', people: ['Cy'], minutes: 60 }), /Cy is on ice until/);
  const cy = h.main.seat('cy');
  assert.ok(cy.muted && Date.parse(cy.ice.until) > Date.now() + HOUR - 60_000);
  assert.match(h.main.acts.findLast(a => a.kind === 'room').title, /^is on ice until .*, Ann saw to it for you$/);
  await assert.rejects(asks({ action: 'ice', people: ['Ann', 'Bob'] }), /Somebody has to stay awake/);
  assert.match(await asks({ action: 'wake', people: ['Cy'] }), /Cy is back/);
  assert.equal(h.main.seat('cy').ice, undefined);
  h.main.messages.findLast(m => m.from === 'user').at = new Date(Date.now() - HOUR).toISOString();
  await assert.rejects(asks({ action: 'ice', people: ['Cy'] }), /Only when the user asks/);
});

test('who goes to a room stands in the chat they left, everybody who goes at once in one line', async t => {
  const h = house(t),
    lines = () => h.main.acts.filter(a => a.kind === 'room' && a.went);
  h.main.say('Look into the harbour');
  await h.rest();
  await h.rooms.tool(h.main, 'ann', { action: 'create', room: 'Maps', purpose: 'The maps', door: 'open' });
  await h.rooms.tool(h.main, 'bob', { action: 'move', room: 'Maps' });
  assert.equal(lines().length, 1);
  assert.deepEqual([lines()[0].title, lines()[0].went], ['opened a room: Maps', ['ann', 'bob']]);
  assert.equal(h.threads.get(lines()[0].room).meta.title, 'Maps');
  await h.rooms.tool(h.main, 'cy', { action: 'talk', people: ['Ann'], say: 'A word' });
  assert.equal(lines().length, 1, 'a private word was announced');
});
