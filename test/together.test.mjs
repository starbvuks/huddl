import test from 'node:test';
import assert from 'node:assert/strict';
import { Thread } from '../src/thread.mjs';
import { Rooms, soul } from '../src/rooms.mjs';
import { Work } from '../src/work.mjs';
import { connect, part, links } from '../src/together.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms)),
  until = async f => {
    for (let i = 0; i < 800 && !f(); i++) await wait(5);
    assert.ok(f(), String(f));
  };
function team(turn, more = {}) {
  const threads = new Map(),
    log = [],
    told = [];
  let work;
  const rooms = new Rooms({ threads, create: (id, meta) => make(id, meta), catalog: () => [], work: () => work });
  rooms.gatherMs = 30;
  work = new Work({ rooms });
  const make = (id, meta) => {
    const t = new Thread({
      id,
      events: [],
      defaults: {
        title: id,
        depth: 3,
        seats: ['Ann', 'Bob', 'Cy', 'Di'].map(name => ({
          id: name.toLowerCase(),
          name,
          provider: 'claude',
          model: 'm',
          effort: 'low',
          about: name === 'Di' ? 'Keeps the project together' : '',
        })),
        ...meta,
      },
      settleMs: 5,
      graceMs: 20,
      againMs: 1,
      save() {},
      emit() {},
      work,
      agentFor: seat => ({
        seat,
        fresh: false,
        reset() {},
        abort() {
          this.no?.(new Error('stopped'));
        },
        async tell(x) {
          told.push([seat.id, x]);
          return true;
        },
        turn(p) {
          log.push([seat.id, p]);
          return new Promise((ok, no) => {
            this.no = no;
            Promise.resolve(turn(seat.id, p)).then(ok, no);
          });
        },
      }),
    });
    threads.set(id, t);
    return t;
  };
  const main = make('aaaaaaaa-1', more),
    me = id => soul(main, id === 'user' ? id : main.seat(id));
  return {
    main,
    rooms,
    work,
    threads,
    make,
    log,
    told,
    me,
    put: (a, b) => connect(rooms, main, me(a), b === 'user' ? 'user' : me(b)),
    of: id => log.filter(([x]) => x === id).map(([, p]) => p),
  };
}
const MOVED = /the user just took you and put you/;

test('one put onto several hears of all of them in one go, with what each is doing, and decides what it is for', async () => {
  const h = team((id, p) =>
    MOVED.test(p) ? '@Ann take the numbers, @Bob the pages.' : /numbers/.test(p) && id === 'ann' ? 'On it.' : 'PASS',
  );
  h.main.commit({ t: 'job', id: 'j1', title: 'The price page', state: 'doing', by: h.me('bob'), room: h.main.id });
  for (const b of ['ann', 'bob', 'cy']) h.put('di', b);
  await until(() => h.main.messages.length >= 2);
  const heard = h.of('di').filter(p => MOVED.test(p));
  assert.equal(heard.length, 1);
  const p = heard[0];
  assert.match(p, /put you onto Ann, then Bob, then Cy/);
  assert.match(p, /Bob \(m\) is at "The price page"/);
  assert.match(p, /Cy \(m\) has nothing in hand/);
  assert.match(p, /You are here as: Keeps the project together/);
  assert.match(p, /taking a part or all of it over/);
  assert.match(h.main.messages[0].text, /^@Ann take the numbers/);
  assert.equal(h.main.messages[1].from, 'ann');
  assert.equal(links(h.main).length, 3);
});
test('somebody who is saying something is not cut off: it comes right after', async () => {
  let let_go;
  const h = team((id, p) =>
    MOVED.test(p)
      ? '@Bob shall we split it?'
      : id === 'ann' && !let_go
        ? new Promise(ok => (let_go = () => ok('My first thought, whole.')))
        : 'PASS',
  );
  h.main.say('@Ann what do you think?');
  await until(() => let_go);
  assert.equal(h.put('ann', 'bob').busy, true);
  await wait(60);
  assert.equal(h.main.messages.length, 1);
  let_go();
  await until(() => h.main.messages.length >= 3);
  assert.deepEqual(
    h.main.messages.slice(1, 3).map(m => m.text),
    ['My first thought, whole.', '@Bob shall we split it?'],
  );
});
test('they can be in different rooms, and pulled over to the user', async () => {
  const h = team((_id, p) => (MOVED.test(p) ? 'Here is what matters.' : 'PASS')),
    r = h.make('bbbbbbbb-2', {
      title: 'Prices',
      room: { from: h.main.id, by: h.me('bob'), purpose: 'x', door: 'open' },
      seats: [{ ...h.main.seat('bob'), soul: h.me('bob') }],
    });
  h.main.away(['bob'], r.id);
  h.put('ann', 'bob');
  await until(() => h.of('ann').some(p => /They are in "Prices": reach them with the tool rooms/.test(p)));
  h.put('cy', 'user');
  await until(() => h.of('cy').some(p => /Pulled over to the user/.test(p)));
  assert.ok(!links(h.main).some(l => l.b === 'user'));
});
test('taken back in time nobody hears of it, and on ice nobody is moved', async () => {
  const h = team(() => 'PASS');
  h.put('ann', 'bob');
  part(h.rooms, h.main, h.me('ann'), h.me('bob'));
  await wait(80);
  assert.equal(h.log.length, 0);
  assert.equal(links(h.main).length, 0);
  h.main.edit({
    seats: h.main.meta.seats.map(s => (s.id === 'bob' ? { ...s, ice: { at: new Date().toISOString() } } : s)),
  });
  assert.throws(() => h.put('ann', 'bob'), /Bob is on ice/);
  assert.throws(() => h.put('ann', 'ann'));
});
test('it lasts: what the other one finishes reaches them without waking them', async () => {
  const h = team((_id, p) => (MOVED.test(p) ? 'Fine.' : 'PASS'));
  const j = h.work.save(h.main, {
    id: 'j1',
    title: 'The price page',
    state: 'doing',
    by: h.me('bob'),
    room: h.main.id,
  });
  h.put('di', 'bob');
  await until(() => h.main.messages.length >= 1);
  await wait(60);
  const n = h.of('di').length;
  h.work.save(h.main, { ...j, state: 'done', result: 'Prices read from the list now' });
  await wait(60);
  assert.equal(h.of('di').length, n, 'nobody is woken for it');
  assert.match(
    h.main.run
      .get('di')
      .news.map(x => x.text)
      .join(),
    /Bob finished "The price page": Prices read from the list now/,
  );
});
