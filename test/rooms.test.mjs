import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Thread } from '../src/thread.mjs';
import { Desk } from '../src/desk.mjs';
import { roomTools } from '../src/toolbox.mjs';
import { Rooms, soul } from '../src/rooms.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms)),
  until = async f => {
    for (let i = 0; i < 400 && !f(); i++) await wait(5);
    assert.ok(f(), String(f));
  };
const seat = (id, name) => ({ id, name, provider: 'claude', model: 'm' });
// Three people in the main room. `reply` decides what each says; by default everyone passes.
async function house(t, { reply = () => 'PASS', awayMs, depth = -1 } = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rooms-')),
    threads = new Map(),
    prompts = [],
    saved = new Map();
  let n = 0,
    h;
  const agentFor = (s, text) => ({
    brief: text,
    fresh: true,
    abort() {},
    reset() {
      this.fresh = true;
    },
    async turn(p) {
      this.fresh = false;
      prompts.push({ who: s.id, room: s.thread, p, closed: s.closed });
      await wait(2);
      return reply(s, p, h) ?? 'PASS';
    },
  });
  const open = (id, defaults) => {
    const x = new Thread({
      id,
      defaults,
      agentFor,
      top: () => rooms.top(x),
      emit() {},
      save: (k, e) => saved.set(k, [...(saved.get(k) ?? []), e]),
      settleMs: 2,
      graceMs: 20,
      ...(awayMs ? { awayMs } : {}),
      present: () => Math.max(...rooms.family(x).map(r => r.touched)),
      held: () => !!x.meta.room && !!rooms.top(x).meta.stopped,
    });
    threads.set(id, x);
    return x;
  };
  const rooms = new Rooms({
    threads,
    create: extra => open(`room-${++n}-id`, extra),
    catalog: () => [{ id: 'claude', models: [{ id: 'opus', name: 'Opus 5.6' }] }],
  });
  const main = open('main-thread', {
      title: 'Harbor',
      seats: [seat('ann', 'Ann'), seat('bob', 'Bob'), seat('cy', 'Cy')],
      depth,
      hands: false,
    }),
    desk = new Desk({
      data: dir,
      port: 4749,
      thread: id => threads.get(id),
      rooms,
      holdMs: 20,
      neo: () => ({ list: async () => [] }),
      cua: { start: async () => {}, kill() {} },
    });
  const call = async (r, who, name, args = {}) => {
    const token = desk.door(r.id, who).split('/').pop(),
      x = await desk.serve(token, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
    return { text: x.body.result.content[0].text, bad: !!x.body.result.isError };
  };
  t.after(async () => {
    for (const x of threads.values()) x.halt();
    await rm(dir, { recursive: true, force: true });
  });
  return (h = {
    main,
    rooms,
    threads,
    prompts,
    saved,
    desk,
    call,
    room: name => [...threads.values()].find(x => x.meta.title === name),
    heard: (r, who) =>
      prompts
        .filter(p => p.room === r.id && p.who === who)
        .map(p => p.p)
        .join('\n'),
    ask: p => /id "(r\d+)"/.exec(p)?.[1],
  });
}
const make = async (h, extra = {}) => {
  const r = await h.call(h.main, 'ann', 'rooms', {
    action: 'create',
    room: 'Tides',
    purpose: 'work out the tide table',
    ...extra,
  });
  assert.equal(r.bad, false, r.text);
  return h.room('Tides');
};
const come = async (h, _r, who) => {
  await until(() => h.heard(h.main, who).includes('invites you'));
  return h.call(h.main, who, 'rooms', { action: 'answer', id: h.ask(h.heard(h.main, who)), yes: true });
};

test('a model opens a room, the invited one decides, and only those inside hear it', async t => {
  const h = await house(t),
    r = await make(h, { people: ['Bob'], say: 'SECRET low water is at six' });
  assert.equal(r.meta.room.from, 'main-thread');
  assert.deepEqual(
    r.meta.seats.map(s => s.name),
    ['Ann'],
  );
  await come(h, r, 'bob');
  assert.deepEqual(
    r.meta.seats.map(s => s.name),
    ['Ann', 'Bob'],
  );
  await until(() => h.heard(r, 'bob').includes('SECRET'));
  await wait(30);
  assert.ok(!h.prompts.some(p => p.room === h.main.id && p.p.includes('SECRET')));
  assert.ok(!h.prompts.some(p => p.who === 'cy' && p.p.includes('SECRET')));
  assert.ok(!JSON.stringify(h.saved.get(h.main.id)).includes('SECRET'));
});
test('two people who think of the same room end up in one', async t => {
  const h = await house(t);
  await make(h, { people: ['Bob'] });
  const again = await h.call(h.main, 'bob', 'rooms', {
    action: 'create',
    room: 'My own',
    purpose: 'the same thing',
    people: ['Ann'],
  });
  assert.equal(again.bad, true);
  assert.match(again.text, /just opened/);
  const yes = await h.call(h.main, 'bob', 'rooms', {
    action: 'answer',
    id: /id "(r\d+)"/.exec(again.text)[1],
    yes: true,
  });
  assert.match(yes.text, /end with PASS/);
  assert.equal(
    (
      await h.call(h.main, 'cy', 'rooms', {
        action: 'create',
        room: 'Other',
        purpose: 'something else',
        people: ['Ann'],
      })
    ).bad,
    false,
  );
});
test('whoever is left alone while the others are in a room does not go on talking to themselves', async t => {
  let talk = false;
  const h = await house(t, {
      reply: s => (talk && s.id === 'cy' && s.thread === 'main-thread' ? `one more thing ${Math.random()}` : 'PASS'),
    }),
    r = await make(h, { people: ['Bob'] });
  await come(h, r, 'bob');
  talk = true;
  h.main.say('What do you think?');
  await wait(250);
  const mine = h.main.messages.filter(m => m.from === 'cy').length;
  assert.ok(mine >= 1 && mine <= 2, String(mine));
  assert.equal(h.main.rest, 'alone');
});
test('saying no is respected and the asker hears it', async t => {
  const h = await house(t),
    r = await make(h, { people: ['Cy'] });
  await until(() => h.heard(h.main, 'cy').includes('invites you'));
  const id = h.ask(h.heard(h.main, 'cy'));
  assert.equal((await h.call(h.main, 'bob', 'rooms', { action: 'answer', id, yes: true })).bad, true);
  await h.call(h.main, 'cy', 'rooms', { action: 'answer', id, yes: false, why: 'busy' });
  assert.equal(r.meta.seats.length, 1);
  await until(() => h.prompts.some(p => p.who === 'ann' && p.p.includes('said no to')));
});
test('joining needs the one who runs it, unless the door is open', async t => {
  const h = await house(t),
    r = await make(h);
  await h.call(h.main, 'bob', 'rooms', { action: 'ask_to_join', room: 'Tides', why: 'curious' });
  assert.equal(r.meta.seats.length, 1);
  assert.equal((await h.call(h.main, 'bob', 'rooms', { action: 'run', room: 'Tides', door: 'open' })).bad, true);
  assert.equal((await h.call(h.main, 'bob', 'rooms', { action: 'move', room: 'Tides' })).bad, true);
  await until(() => h.prompts.some(p => p.who === 'ann' && p.p.includes('asks to join')));
  await h.call(h.main, 'ann', 'rooms', {
    action: 'answer',
    id: h.ask(h.prompts.find(p => p.p.includes('asks to join')).p),
    yes: true,
  });
  assert.equal(r.meta.seats.length, 2);
  await h.call(h.main, 'ann', 'rooms', { action: 'run', room: 'Tides', door: 'open' });
  await h.call(h.main, 'cy', 'rooms', { action: 'ask_to_join', room: 'Tides' });
  assert.equal(r.meta.seats.length, 3);
  await h.call(h.main, 'ann', 'rooms', { action: 'run', room: 'Tides', people: ['Cy'] });
  assert.equal(r.meta.seats.length, 2);
});
test('sending something out reaches exactly who it was meant for', async t => {
  const h = await house(t),
    r = await make(h);
  await h.call(r, 'ann', 'rooms', { action: 'send', people: ['Bob'], say: 'ONLYBOB' });
  await until(() => h.heard(h.main, 'bob').includes('ONLYBOB'));
  await wait(20);
  assert.ok(!h.prompts.some(p => p.who === 'cy' && p.p.includes('ONLYBOB')));
  await h.call(r, 'ann', 'rooms', { action: 'send', room: 'main', say: 'FORALL' });
  const m = h.main.messages.at(-1);
  assert.equal(m.text, 'FORALL');
  assert.equal(m.via, 'Tides');
  await until(() => h.heard(h.main, 'cy').includes('FORALL'));
});
test('whoever moves away stops listening, still answers the user, and is back when the room closes', async t => {
  const h = await house(t);
  await make(h, { stay: false });
  assert.ok(h.main.seat('ann').away);
  assert.ok(!h.main.heard().includes('ann'));
  h.main.say('hello all');
  await until(() => h.heard(h.main, 'ann').includes('hello all'));
  const r = h.room('Tides');
  await h.call(r, 'ann', 'rooms', { action: 'run', room: 'Tides', close: true, why: 'we are done' });
  assert.equal(r.meta.archived, true);
  assert.equal(h.main.seat('ann').away, undefined);
  assert.ok(h.main.heard().includes('ann'));
});
test('closing a room tells everyone who was there, and its owner can open it again', async t => {
  const h = await house(t);
  await make(h, { people: ['Bob'] });
  await come(h, h.room('Tides'), 'bob');
  const r = h.room('Tides'),
    close = why => h.call(r, 'ann', 'rooms', { action: 'run', room: 'Tides', close: true, why });
  assert.match((await close()).text, /what came out/i);
  assert.ok(!r.meta.archived);
  await until(() => !r.talking());
  r.run.get('bob').busy = true;
  assert.match((await close('all said')).text, /writing there right now/);
  assert.ok(!r.meta.archived);
  r.run.get('bob').busy = false;
  await close('all said');
  assert.equal(r.meta.archived, true);
  h.main.say('what happened?');
  await until(
    () =>
      /closed the room "Tides".*Why: all said/.test(h.heard(h.main, 'bob')) &&
      /You closed the room "Tides"/.test(h.heard(h.main, 'ann')),
  );
  assert.match((await h.call(h.main, 'bob', 'rooms', { action: 'reopen', room: 'tides' })).text, /Only/);
  assert.match((await h.call(h.main, 'ann', 'rooms', { action: 'reopen', room: 'tides' })).text, /open again/);
  assert.ok(!r.meta.archived);
});
test('the user stopping it holds in every room until they start it again', async t => {
  const h = await house(t, { reply: (_s, p) => (p.includes('For you only') ? 'spoke' : 'PASS') }),
    r = await make(h);
  h.main.stop();
  r.halt();
  const n = h.prompts.length;
  for (const [x, who] of [
    [h.main, 'bob'],
    [r, 'ann'],
  ])
    assert.equal((await h.call(x, who, 'rooms', { action: 'create', room: 'More', purpose: 'x' })).bad, true);
  h.rooms.tell(h.main, soul(h.main, h.main.seat('bob')), 'psst');
  r.receive({ id: 'x', name: 'Bob' }, 'hey', 'Harbor');
  r.begin(['ann']);
  await wait(40);
  assert.equal(h.prompts.length, n);
  h.main.say('go on');
  await until(() => h.prompts.length > n);
  assert.equal(r.stopped(), false);
});
test('a mute, and leaving someone out of the main room, cannot be undone by a model', async t => {
  const h = await house(t),
    r = await make(h, { door: 'open' });
  await h.call(h.main, 'bob', 'rooms', { action: 'ask_to_join', room: 'Tides' });
  h.main.edit({ seats: h.main.meta.seats.map(s => (s.id === 'bob' ? { ...s, muted: true } : s)) });
  assert.equal((await h.call(r, 'bob', 'rooms', { action: 'ask_to_join', room: 'main' })).bad, true);
  assert.equal((await h.call(r, 'bob', 'rooms', { action: 'send', room: 'main', say: 'x' })).bad, true);
  assert.equal(h.main.seat('bob').muted, true);
  h.main.edit({ seats: h.main.meta.seats.filter(s => s.id !== 'bob') });
  assert.equal((await h.call(r, 'bob', 'rooms', { action: 'ask_to_join', room: 'main' })).bad, true);
  assert.equal(h.main.seat('bob'), undefined);
});
test('someone new only comes in with a yes from the user, every time', async t => {
  const h = await house(t);
  h.main.edit({ trust: { person: true, run: true } });
  await h.call(h.main, 'ann', 'add_person', { model: 'opus 5.6', name: 'Dee', why: 'a fresh view' });
  let a = h.main.acts.at(-1);
  assert.equal(a.state, 'waiting');
  assert.equal(h.main.meta.seats.length, 3);
  h.desk.deny(h.main, a.id);
  assert.equal(h.main.meta.seats.length, 3);
  await h.call(h.main, 'ann', 'add_person', { model: 'opus 5.6', name: 'Dee', why: 'again' });
  a = h.main.acts.at(-1);
  h.main.edit({ trust: {} });
  await h.desk.allow(h.main, a.id, false, true);
  assert.ok(h.main.meta.seats.some(s => s.name === 'Dee'));
  assert.equal(h.main.meta.trust.person, undefined);
});
test('they name and describe themselves everywhere, without passing for someone else', async t => {
  const h = await house(t),
    r = await make(h);
  for (const name of ['Bob', 'user', 'everyone'])
    assert.equal((await h.call(r, 'ann', 'about_me', { name })).bad, true, name);
  await h.call(r, 'ann', 'about_me', { name: 'Marrow', about: 'slow and curious', notes: 'MYNOTE' });
  for (const x of [h.main, r]) {
    assert.equal(x.seat('ann').name, 'Marrow');
    assert.equal(x.seat('ann').model, 'm');
    assert.equal(x.seat('ann').about, 'slow and curious');
  }
  assert.equal((await h.call(h.main, 'bob', 'about_me', { name: 'Ann' })).bad, true);
  assert.equal((await h.call(r, 'ann', 'about_me', { name: 'Third' })).bad, true);
  h.main.say('@Ann are you there');
  assert.deepEqual(h.main.messages.at(-1).to, ['ann']);
  assert.ok(!(await h.call(h.main, 'bob', 'rooms', { action: 'look' })).text.includes('MYNOTE'));
});
test('a name change interrupts nobody', async t => {
  let free;
  const h = await house(t, {
    reply: s =>
      s.id === 'bob'
        ? new Promise(r => {
            free = () => r('still here');
          })
        : 'PASS',
  });
  h.main.say('hi');
  await until(() => free);
  await h.call(h.main, 'ann', 'about_me', { name: 'Marrow' });
  free();
  await until(() => h.main.messages.some(m => m.text === 'still here'));
  assert.ok(!h.main.messages.some(m => m.cut));
});
test('two in a room talk to each other, and rooms rest when the user has been gone', async t => {
  let k = 0;
  const h = await house(t, { reply: s => (s.thread === 'main-thread' ? 'PASS' : `thought ${++k}`), awayMs: 150 }),
    r = await make(h, { door: 'open', say: 'start' });
  await h.call(h.main, 'bob', 'rooms', { action: 'ask_to_join', room: 'Tides' });
  await until(() => new Set(r.messages.map(m => m.from)).size === 2 && r.messages.length > 4);
  await until(() => r.rest === 'away');
  const n = r.messages.length;
  await wait(60);
  assert.equal(r.messages.length, n);
});
test('six rooms at most, and none from a side chat', async t => {
  const h = await house(t);
  for (let i = 0; i < 6; i++)
    assert.equal((await h.call(h.main, 'ann', 'rooms', { action: 'create', room: `R${i}`, purpose: 'x' })).bad, false);
  assert.equal((await h.call(h.main, 'ann', 'rooms', { action: 'create', room: 'R7', purpose: 'x' })).bad, true);
  h.main.commit({ t: 'meta', side: 'z' });
  assert.equal((await h.call(h.main, 'ann', 'rooms', { action: 'look' })).bad, true);
});
test('asked in private to take something to the others, they do it there themselves, and nothing else goes along', async t => {
  const h = await house(t);
  await h.call(h.main, 'ann', 'message_user', { say: 'a secret lantern' });
  const [d] = h.rooms.dms(h.main),
    take = what => h.call(d, 'ann', 'take_over', { what });
  assert.equal((await take('Open a room for the keyboard')).bad, true);
  assert.equal((await h.call(h.main, 'ann', 'take_over', { what: 'x' })).bad, true);
  d.say('can you set up the keyboard room over there?');
  const got = await take('Open a room for the keyboard with Bob');
  assert.equal(got.bad, false, got.text);
  await until(() => h.heard(h.main, 'ann').includes('Open a room for the keyboard with Bob'));
  await wait(40);
  const p = h.heard(h.main, 'ann');
  assert.match(p, /it is what they want/);
  assert.doesNotMatch(p, /lantern/);
  assert.doesNotMatch(h.heard(h.main, 'bob'), /keyboard|lantern/);
  const a = d.acts.find(a => /^took to /.test(a.title));
  assert.equal(a.detail, 'Open a room for the keyboard with Bob');
  assert.ok(!h.main.acts.some(a => /keyboard/.test(JSON.stringify(a))));
});
test('a private chat is between one model and the user, and nobody else ever hears of it', async t => {
  const h = await house(t),
    secret = 'the lantern is blue',
    sent = await h.call(h.main, 'ann', 'message_user', { say: secret });
  assert.equal(sent.bad, false, sent.text);
  const [d] = h.rooms.dms(h.main);
  assert.equal(d.messages[0].text, secret);
  assert.deepEqual(
    d.meta.seats.map(s => s.name),
    ['Ann'],
  );
  assert.ok(!h.main.acts.some(a => JSON.stringify(a).includes('lantern') || /privat|message/i.test(a.title)));
  await h.call(h.main, 'ann', 'message_user', { say: 'and one more' });
  assert.equal((await h.call(h.main, 'ann', 'message_user', { say: 'hello?' })).bad, true);
  h.main.say('What is new, everyone?');
  d.say('@Bob is this really between us?');
  await until(
    () =>
      h.heard(d, 'ann').includes('really between us') &&
      h.heard(h.main, 'bob').includes('What is new') &&
      h.heard(h.main, 'cy').includes('What is new'),
  );
  await wait(60);
  for (const p of h.prompts) if (p.room !== d.id) assert.doesNotMatch(p.p, /lantern|between us|one more/);
  assert.ok(h.prompts.filter(p => p.room === d.id).every(p => p.who === 'ann'));
  assert.doesNotMatch((await h.call(h.main, 'bob', 'rooms', { action: 'look' })).text, /lantern|privat/i);
  assert.match(d.run.get('ann').agent.brief, /only the two of you, always/);
  assert.equal(h.rooms.dm(h.main, d.meta.dm), d);
  await h.call(h.main, 'ann', 'about_me', { name: 'Wren' });
  assert.equal(d.meta.seats[0].name, 'Wren');
  assert.equal(d.meta.title, 'Wren');
  assert.equal((await h.call(d, 'ann', 'rooms', { action: 'look' })).bad, true);
});
test('once someone else is let into a thread, nobody in it or in any of its rooms still has hands', async t => {
  const h = await house(t);
  h.main.edit({ files: true, hands: true });
  const r = await make(h, { people: ['Bob'] });
  await come(h, r, 'bob');
  await until(() => !h.main.active() && !r.active());
  h.main.ended = ['x1'];
  assert.ok(h.prompts.every(p => !p.closed));
  r.edit({ files: false, hands: false });
  h.main.edit({ guest: { name: 'Dad', me: 'Sam' }, files: false, hands: false }); /* the wrong way round on purpose */
  const from = h.prompts.length;
  h.main.say('hello', [], [], 'Dad');
  r.go();
  r.receive(h.main.seat('cy'), 'and here', 'Harbor');
  await until(
    () => h.prompts.slice(from).some(p => p.room === r.id) && h.prompts.slice(from).some(p => p.room === h.main.id),
  );
  assert.equal(
    (
      await h.call(h.main, 'cy', 'rooms', {
        action: 'create',
        room: 'Late',
        purpose: 'made after the door was opened',
        people: ['Ann'],
        say: 'who is in?',
      })
    ).bad,
    false,
  );
  await until(() => h.prompts.some(p => p.who === 'ann' && /invites you[\s\S]*Late|Late[\s\S]*invites you/.test(p.p)));
  const late = h.room('Late');
  assert.equal(late.walled(), true);
  await h.call(h.main, 'ann', 'rooms', {
    action: 'answer',
    id: h.ask(h.prompts.findLast(p => p.who === 'ann' && p.p.includes('Late')).p),
    yes: true,
  });
  await until(() => h.prompts.some(p => p.room === late.id));
  assert.deepEqual(
    h.prompts
      .slice(from)
      .filter(p => !p.closed)
      .map(p => [p.who, p.room]),
    [],
  );
  assert.deepEqual(
    roomTools(h.desk, h.main)
      .map(x => x.name)
      .filter(n => ['picture', 'skill'].includes(n)),
    [],
  );
});
