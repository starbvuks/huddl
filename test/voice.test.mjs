// The user hears from whoever makes something: at once, in the chat they wrote in, and then at their work.
import assert from 'node:assert/strict';
import test from 'node:test';
import { brief } from '../src/brief.mjs';
import { Crews } from '../src/crews.mjs';
import { Rooms, soul } from '../src/rooms.mjs';
import { Thread } from '../src/thread.mjs';
import { Work } from '../src/work.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms)),
  until = async f => {
    for (let i = 0; i < 600 && !f(); i++) await wait(5);
    assert.ok(f(), String(f));
  };
function house(t, turn) {
  const threads = new Map();
  let n = 0;
  const open = (id, d) => {
    const x = new Thread({
      id,
      defaults: d,
      agentFor: s => ({ fresh: true, abort() {}, reset() {}, turn: (p, say) => turn(s, p, say, x) }),
      emit() {},
      save() {},
      settleMs: 2,
      graceMs: 20,
      top: () => rooms.top(x),
      kin: () => rooms.family(x),
      work,
      crews,
      rested() {},
      present: () => Date.now(),
    });
    threads.set(id, x);
    return x;
  };
  const rooms = new Rooms({ threads, create: e => open(`room-${++n}`, e), catalog: () => [], work: () => work }),
    work = new Work({ rooms }),
    crews = new Crews({ rooms, work, name: () => {} });
  const main = open('main', {
    title: 'Café',
    folder: '/tmp/cafe',
    hands: true,
    files: true,
    seats: ['Ann', 'Bob', 'Cy'].map((name, i) => ({ id: `s${i}`, name, provider: `p${i}`, model: 'm' })),
  });
  main.meta.rooms = true;
  t.after(() => {
    for (const x of threads.values()) x.halt();
  });
  return { main, work, crews };
}
const step = (x, id, k) =>
  x.act({ id: `a${k}`, by: id, kind: 'run', title: 'ls', state: 'done', at: new Date().toISOString() });

test('the first sentence before a step answers in the main chat, the next ones stand at the work', async t => {
  const h = house(t, async (s, _p, say, x) => {
    if (!x.meta.room || !x.work.mine(x, s.id ?? s.seat).some(j => !j.beside)) return new Promise(() => {});
    say('You want guests to order without thinking. I begin with the menu.');
    step(x, s.id, 1);
    step(x, s.id, 2);
    say('The menu stands, now the cart that stays.');
    step(x, s.id, 3);
    say('PASS');
    step(x, s.id, 4);
    return new Promise(() => {});
  });
  h.crews.pair(h.main, h.main.add('user', 'Make the site.'), {
    title: 'The site',
    words: 'Make the site.',
    of: '',
    after: [],
    pieces: ['The site'],
  });
  const job = () => h.work.jobs(h.main).find(j => j.title === 'The site');
  await until(() => job()?.voice?.length === 2);
  await wait(30);
  const said = h.main.messages.filter(m => m.from !== 'user');
  assert.equal(said.length, 1, 'one answer, not a running commentary');
  assert.match(said[0].text, /without thinking/);
  assert.equal(soul(h.main, h.main.seat(said[0].from)), job().by);
  assert.deepEqual(
    job().voice.map(v => v.text.slice(0, 8)),
    ['You want', 'The menu'],
  );
});
test('a room where something is made gets a short brief that puts the user first', () => {
  const o = { hands: true, rooms: true, room: { name: 'The site', work: true } },
    b = brief('Ann', ['Bob'], true, o);
  assert.match(b, /Their own words come first/);
  assert.doesNotMatch(b, /open idea room|about_me/);
  assert.ok(b.length < 7000, `${b.length}`);
  assert.match(b, /```ask/);
  assert.match(b, /hurting/);
  assert.match(brief('Ann', ['Bob'], true, { ...o, room: { name: 'Talk' } }), /open idea room/);
  assert.match(brief('Ann', ['Bob'], true, { ...o, guest: { name: 'Dad' } }), /Two people are in this chat/);
});

test('the user never waits for a word: somebody free answers, or one who is busy does it on the side', async t => {
  const told = [],
    seat = n => ({ id: n.toLowerCase(), name: n, provider: n, model: 'm' });
  const make = (seats, turn) => {
    const x = new Thread({
      id: 'main',
      defaults: { title: 'T', seats, depth: 0 },
      agentFor: s => ({
        fresh: true,
        abort() {},
        reset() {},
        turn: () => turn(s),
        tell: async (text, say) => {
          told.push([s.name, text]);
          say?.('Two pages stand, the third is next.');
          return true;
        },
      }),
      emit() {},
      save() {},
      settleMs: 2,
      graceMs: 20,
      reachMs: 25,
      rested() {},
      present: () => Date.now(),
    });
    t.after(() => x.halt());
    return x;
  };
  const busy = make([seat('Ann')], () => new Promise(() => {}));
  busy.speak('ann', 'chat');
  await wait(5);
  busy.add('user', 'Anything to see so far?');
  await until(() => busy.messages.at(-1).from === 'ann');
  assert.match(told[0][1], /nobody has answered yet/);
  assert.match(busy.messages.at(-1).text, /Two pages stand/);
  const free = make([seat('Ann'), seat('Bob')], s =>
    s.name === 'Ann' ? new Promise(() => {}) : Promise.resolve('Here is where we are.'),
  );
  free.speak('ann', 'chat');
  await wait(5);
  free.add('user', 'Where are we?');
  await until(() => free.messages.at(-1).from === 'bob');
  assert.equal(told.length, 1, 'nobody is disturbed when somebody is free');
  const quiet = make([seat('Ann')], () => Promise.resolve('Hm.'));
  quiet.add('user', 'Hello');
  quiet.add('ann', 'Hello you.');
  await wait(60);
  assert.equal(quiet.messages.length, 2, 'who was answered is not answered again');
});
