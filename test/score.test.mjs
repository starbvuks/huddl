// Many screens in one request: one lays the ground, everybody makes a share of it at the same moment, one makes it one thing again.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Crews } from '../src/crews.mjs';
import { parse } from '../src/intake.mjs';
import { Rooms, soul } from '../src/rooms.mjs';
import { score, share, splits, told } from '../src/score.mjs';
import { Thread } from '../src/thread.mjs';
import { Work } from '../src/work.mjs';

const SEVEN = ['Menu', 'Cart', 'Checkout', 'Order status', 'Kitchen', 'Admin', 'Sales'],
  thing = more => ({
    title: 'The ordering site',
    words: 'All of it.',
    of: '',
    after: [],
    apart: true,
    pieces: SEVEN,
    ...more,
  });

test('only many screens for several people are shared out', () => {
  assert.ok(splits(thing(), 4));
  assert.ok(!splits(thing(), 2), 'two are quicker with one maker and one beside');
  assert.ok(!splits(thing({ apart: false }), 8), 'features of one server stay in one head');
  assert.ok(!splits(thing({ pieces: SEVEN.slice(0, 3) }), 8));
  assert.ok(!splits(thing({ of: 'ab12' }), 8) && !splits(thing({ small: true }), 8));
});
test('every part is a job of its own, and only very many are put together', () => {
  assert.deepEqual(
    share(SEVEN, 4),
    SEVEN.map(x => [x]),
  );
  const many = Array.from({ length: 30 }, (_, i) => `Part ${i}`);
  assert.equal(share(many, 4).length, 12);
  for (let n = 1; n < 10; n++) assert.deepEqual(share(many, n).flat(), many);
});
test('the ground comes first, all shares wait for it alone, and the whole waits for all shares', () => {
  const beside = [
      { title: 'Drawings', kind: 'pictures' },
      { title: 'What the best do', kind: 'look' },
    ],
    l = score(thing({ beside }), 4, 'me');
  assert.deepEqual(
    l.map(x => x.role),
    ['ground', ...SEVEN.map(() => 'share'), 'whole', 'walk', 'walk', 'walk'],
  );
  assert.deepEqual(
    l.map(x => x.after),
    [[], ...SEVEN.map(() => [1]), [2, 3, 4, 5, 6, 7, 8], [2, 3], [4, 5, 6], [7, 8]],
  );
  assert.deepEqual(
    l.map(x => x.for),
    ['me', ...SEVEN.map(() => undefined), 'me', ...Array(3).fill(undefined)],
  );
  assert.equal(l[0].beside.length, 1);
  assert.match(told(l[0]), /Make none of the parts themselves/);
  assert.match(told(l[1]), /Yours: Menu\./);
  assert.match(told(l[9]), /Yours: Menu; /);
  assert.match(told(l[8]), /Now it becomes one thing/);
  // What people look at is opened by the one with the eye for it.
  const seen = score(thing({ eye: true }), 4, 'me');
  assert.deepEqual(
    seen.filter(x => x.front).map(x => [x.title, x.for]),
    [['Menu', 'me']],
  );
  assert.match(told(seen[1]), /what people see first/);
  assert.doesNotMatch(told(seen[2]), /what people see first/);
});
test('the sorter can say that parts stand apart, but not of a thing without parts', () => {
  const said = JSON.stringify({ kind: 'work', things: [{ title: 'Site', parts: SEVEN, apart: true, size: 'large' }] });
  assert.equal(parse(said, 'Make it all').things[0].apart, true);
  const one = JSON.stringify({ kind: 'work', things: [{ title: 'Site', parts: [], apart: true, size: 'large' }] });
  assert.equal(parse(one, 'Make it all').things[0].apart, undefined);
});
const cafe = t => {
  const threads = new Map();
  let n = 0;
  const open = (id, d) => {
    const x = new Thread({
      id,
      defaults: d,
      agentFor: () => ({ fresh: true, abort() {}, reset() {}, turn: () => new Promise(() => {}) }),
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
    seats: ['Ann', 'Bob', 'Cy', 'Di', 'Ed', 'Flo', 'Gus', 'Hal'].map((name, i) => ({
      id: `s${i}`,
      name,
      provider: `p${i}`,
      model: 'm',
    })),
  });
  main.meta.rooms = true;
  t.after(() => {
    for (const x of threads.values()) x.halt();
  });
  return { rooms, work, crews, main };
};
test('all of them come along into the room, and the moment the ground is there everybody has a share', async t => {
  const { rooms, work, crews, main } = cafe(t);
  const r = crews.pair(main, main.add('user', 'All of it.'), thing());
  assert.equal(r.meta.seats.length, 7, 'one for every part, and the eighth stays free for the user');
  const jobs = () => work.jobs(main),
    ground = jobs().find(j => j.role === 'ground');
  assert.equal(jobs().length, 12);
  assert.equal(ground.state, 'doing');
  assert.equal(jobs().filter(j => j.state === 'doing').length, 1, 'nobody starts on ground that is not there');
  const told = [];
  rooms.tell = (_, who, text) => told.push([who, text]);
  const agree = shared => work.tool(r, r.meta.seats[0].id, { action: 'share', shared });
  await assert.rejects(agree('x'.repeat(17_000)), /Nobody has it yet/);
  await agree(`${'A line of the plan.\n'.repeat(500)}menu.js: price(item, extras) gives cents.`);
  let on = jobs().filter(j => j.role === 'share');
  assert.equal(
    on.filter(j => j.state === 'doing').length,
    6,
    'all but the one who lays the ground begin by what is written',
  );
  assert.equal(on.at(-1).state, 'open');
  assert.match(work.where_(on[0]), /menu\.js: price\(item, extras\)/);
  assert.equal(told.length, 0, 'they get it with their part, not as a change');
  await assert.rejects(
    work.tool(r, r.meta.seats.find(s => soul(r, s) === on[0].by).id, {
      action: 'done',
      id: on[0].id,
      result: 'The menu is there and works.',
    }),
    /ground everybody builds on is still being laid/,
  );
  const waits = jobs().find(j => j.id === on[0].id);
  assert.ok(work.rests(r, waits), 'waiting for the ground is not being stuck');
  const waiter = r.meta.seats.find(s => soul(r, s) === on[0].by).id;
  r.working = id => id !== waiter; // their turn is over
  assert.equal(jobs().find(j => j.id === on.at(-1).id).state, 'open', 'that one is for who lays the ground');
  work.save(main, { ...jobs().find(j => j.id === on.at(-1).id), for: null });
  work.deal(r);
  await new Promise(r => setTimeout(r, 20));
  assert.deepEqual(
    work.mine(r, waiter).map(j => j.id),
    [on.at(-1).id, on[0].id],
    'they make the next part meanwhile, and what waits comes last',
  );
  // Another one saved theirs and passed, without calling it done.
  const quiet = () => jobs().find(j => j.id === on[1].id);
  work.copies = { ...work.copies, state: async () => ({ loose: ' M a.js', ahead: 1 }) };
  assert.equal(await work.shelve(r, quiet()), false, 'not everything is saved');
  work.copies.state = async () => ({ loose: '', ahead: 0 });
  assert.equal(await work.shelve(r, quiet()), false, 'nothing was made');
  work.copies.state = async () => ({ loose: '', ahead: 1 });
  assert.equal(await work.shelve(r, quiet()), true);
  work.release(r, on[1].by, 'did not get further', undefined, false, true);
  assert.equal(quiet().by, on[1].by, 'what is finished as far as it goes is never taken away');
  work.copies = null;
  delete r.working;
  work.save(main, {
    ...jobs().find(j => j.id === on.at(-1).id),
    state: 'open',
    by: null,
    for: on.at(-1).for,
  });
  work.save(main, { ...jobs().find(j => j.role === 'ground'), tips: 'The guest sends the total they saw.' });
  await work
    .tool(r, r.meta.seats[0].id, { action: 'done', id: ground.id, result: 'Prices and look are there.' })
    .catch(() => {});
  assert.equal(jobs().find(j => j.role === 'ground').tips, null);
  assert.match(jobs().find(j => j.role === 'whole').tips, /total they saw/);
  told.length = 0;
  const there = { ...jobs().find(j => j.role === 'ground'), state: 'done', result: 'Prices and look.', landed: 'now' };
  work.brought(r, work.save(main, there));
  work.deal(r);
  await new Promise(r => setTimeout(r, 20));
  assert.ok(!work.rests(r, waits));
  assert.equal(told.length, 6);
  assert.match(told[0][1], /the ground is there/);
  on = jobs().filter(j => j.role === 'share');
  assert.deepEqual(
    on.map(j => j.state),
    Array(7).fill('doing'),
  );
  assert.equal(new Set(on.map(j => j.by)).size, 7);
  assert.equal(on.at(-1).by, soul(r, r.meta.seats[0]));
  assert.equal(jobs().find(j => j.role === 'whole').state, 'open');
  const heard = () => main.messages.filter(m => m.room === r.id && m.from !== 'user').map(m => m.text);
  crews.relay(r, r.meta.seats[0].id, { n: 5, text: 'The ground is laid.' }, 'finish');
  assert.deepEqual(heard(), [], 'that is for the others');
  work.brought(r, work.save(main, { ...on[0], state: 'done', result: 'You can look through the menu now, at /.' }));
  assert.deepEqual(heard(), ['You can look through the menu now, at /.']);
  for (const j of jobs().filter(j => ['whole', 'walk'].includes(j.role))) work.save(main, { ...j, state: 'done' });
  crews.relay(r, r.meta.seats[0].id, { n: 5, text: 'All of it is there.' }, 'finish');
  assert.equal(heard().at(-1), 'All of it is there.');
});

test('a server left running keeps nobody from the next job, a step they wait for does', () => {
  const at = s => new Date(Date.now() - s * 1000).toISOString(),
    t = { acts: [], run: new Map([['ann', { busy: true }]]), stuckOn: Thread.prototype.stuckOn },
    working = () => Thread.prototype.working.call(t, 'ann');
  t.acts = [{ by: 'ann', state: 'running', at: at(90) }];
  assert.equal(working(), true, 'a long test run is work');
  t.acts.push({ by: 'ann', state: 'done', at: at(90) }, { by: 'ann', state: 'done', at: at(40), proof: true });
  assert.equal(working(), true, 'begun together, or tried by Huddl');
  t.acts.push({ by: 'ann', state: 'done', at: at(30) });
  assert.equal(working(), false);
  const held = () => Thread.prototype.held.call(t, 'ann', { id: 'new' });
  assert.equal(held(), false, 'and they are told to begin at once, not when the server is closed');
  t.acts = [{ by: 'ann', state: 'running', at: at(90), job: 'old' }];
  assert.equal(held(), false, 'left from the job before');
  t.acts[0].job = 'new';
  assert.equal(held(), true);
  t.acts = [{ by: 'ann', state: 'waiting', at: at(90), job: 'old' }];
  assert.equal(held(), true, 'the user is asked something');
});

test('who designs begins with the first screen at once, while somebody else lays the ground', async t => {
  const { work, crews, main } = cafe(t),
    r = crews.pair(main, main.add('user', 'All of it.'), thing({ eye: true })),
    jobs = () => work.jobs(main),
    front = () => jobs().find(j => j.front),
    ground = () => jobs().find(j => j.role === 'ground'),
    doing = () => jobs().filter(j => j.state === 'doing');
  await new Promise(r => setTimeout(r, 20));
  assert.equal(front().title, 'Menu');
  assert.deepEqual(
    new Set(doing().map(j => j.id)),
    new Set([ground().id, front().id]),
    'the others wait for the names',
  );
  assert.notEqual(front().by, ground().by);
  assert.equal(jobs().find(j => j.role === 'whole').for, front().by, 'and brings it together');
  assert.match(told(front()), /Begin at this moment/);
  assert.match(told(ground()), /Somebody else decides how all of it looks/);
  await assert.rejects(
    work.tool(r, r.meta.seats.find(s => soul(r, s) === front().by).id, {
      action: 'done',
      id: front().id,
      result: 'The menu is there and works.',
    }),
    /still being laid/,
  );
  await work.tool(r, r.meta.seats.find(s => soul(r, s) === ground().by).id, {
    action: 'share',
    shared: 'menu.js: price(item, extras) gives cents.',
  });
  await new Promise(r => setTimeout(r, 20));
  const cart = jobs().find(j => j.title === 'Cart');
  assert.equal(cart.state, 'doing');
  assert.match(told(cart), /plain for now/);
  assert.equal(jobs().filter(j => j.role === 'share' && j.state === 'doing').length, 6);
});
test('one of several things is many screens: it gets most of the people, and each of the others somebody of their own', async t => {
  const { rooms, work, crews, main } = cafe(t),
    m = main.add('user', 'All of it. And a faster search, and then a note about it.'),
    search = { title: 'Faster search', words: 'And a faster search', of: '', after: [] },
    note = { title: 'A note', words: 'and then a note about it', of: '', after: [2] },
    { room, rest } = crews.split(main, m, [thing(), search, note]);
  assert.deepEqual(
    rest.map(x => [x.title, x.after]),
    [
      ['Faster search', []],
      ['A note', [1]],
    ],
  );
  assert.equal(room.meta.seats.length, 6, 'two stay for the other two');
  assert.equal(room.messages[0].text, 'All of it.', 'the room hears only what is its own');
  assert.match(told(work.jobs(main).find(j => j.title === 'Cart')), /others have it already: Faster search; A note\./);
  work.give(main, m, rest);
  await new Promise(r => setTimeout(r, 20));
  const job = title => work.jobs(main).find(j => j.title === title),
    inside = room.meta.seats.map(s => soul(room, s));
  assert.equal(job('Faster search').state, 'doing');
  assert.ok(!inside.includes(job('Faster search').by), 'made by somebody who stayed');
  assert.deepEqual(job('A note').after, [job('Faster search').id]);
  assert.equal(rooms.family(main).length, 2);
});
test('several things stay as they are when one needs the other, or when too few are here', async t => {
  const at = more => {
    const { crews, main } = cafe(t);
    more?.(main);
    return things => crews.split(main, main.add('user', 'All of it.'), things);
  };
  const small = { title: 'Faster search', words: 'search', of: '', after: [] };
  assert.equal(at()([thing(), { ...small, after: [1] }]), null);
  assert.equal(at()([thing({ after: [2] }), small]), null);
  assert.equal(at()([thing()]), null, 'one thing alone goes the usual way');
  assert.equal(at()([small, small]), null);
  const few = main => {
    main.meta.seats = main.meta.seats.slice(0, 3);
  };
  assert.equal(at(few)([thing(), small]), null);
  const kept = at()([thing(), { ...small, who: 'Cy' }]);
  assert.ok(!kept.room.meta.seats.some(s => s.name === 'Cy'), 'who the user named for the other thing stays');
});

test('what is made on the side reaches whoever can still use it, and the first who tries it all sees that it is used', async t => {
  const { rooms, work, crews, main } = cafe(t),
    r = crews.pair(
      main,
      main.add('user', 'All of it.'),
      thing({ eye: true, beside: [{ title: 'Menu texts', kind: 'words' }] }),
    ),
    of = f => work.jobs(main).find(f),
    heard = [];
  await new Promise(r => setTimeout(r, 20));
  const texts = of(j => j.beside),
    front = of(j => j.front);
  r.whisper = (id, text) =>
    heard.push([
      soul(
        r,
        r.meta.seats.find(s => s.id === id),
      ),
      text,
    ]);
  work.save(main, { ...of(j => j.role === 'ground'), state: 'done' });
  const done = work.save(main, {
    ...texts,
    state: 'done',
    by: texts.by ?? 'x',
    result: 'Sizes and extras in data/menu.json.',
  });
  work.brought(main, done);
  const [who, text] = heard.at(-1);
  assert.equal(who, front.by);
  assert.match(text, /"Menu texts" .*data\/menu\.json.* connecting it is yours/);
  const walks = work.jobs(main).filter(j => j.role === 'walk');
  assert.match(work.said(walks[0]), /Made on the side for all of it: "Menu texts".*really uses each/);
  assert.match(work.said(walks[0]), /everything they name for it is there/);
  assert.doesNotMatch(work.said(walks[1]), /Made on the side/);
  assert.equal(rooms.family(main).length, 2);
});
test('the last pass has an end', () => {
  const said = [],
    saved = [],
    ago = m => new Date(Date.now() - m * 60_000).toISOString(),
    whole = { id: 'w', title: 'All of it as one', role: 'whole', state: 'doing', by: 'a', room: 'r', minutes: 5 },
    t = {
      id: 'r',
      stopped: () => false,
      meta: { seats: [{ id: 'a', soul: 'a' }] },
      whisper: (id, text) => said.push([id, text]),
    },
    work = {
      live: () => [{ ...whole, ...saved.at(-1) }],
      save: (_, j) => saved.push(j),
      usual: () => 12,
      aimed: () => false,
    },
    pace = began => {
      whole.began = ago(began);
      Work.prototype.pace.call(work, t);
    };
  pace(4);
  assert.equal(said.length, 0);
  saved.length = 0;
  pace(6);
  assert.match(said[0][1], /5 minutes .* are over\. Finish the one thing/);
  saved[0].began = ago(11);
  pace(11);
  assert.match(said[1][1], /Begin nothing more/);
  pace(11);
  assert.equal(said.length, 2, 'said once each');
  // Pictures for all of it end as well: screens wait for whoever draws them.
  Object.assign(whole, { title: 'Pictures', role: undefined, beside: 'g', minutes: 4 });
  saved.length = 0;
  pace(5);
  assert.match(said[2][1], /4 minutes .* whole screens wait for you/);
  saved[0].began = ago(9);
  pace(9);
  assert.match(said[3][1], /the screens come first now/);
});
test('what is made on the side of a shared build knows its minutes, beside one maker it takes what it takes', t => {
  const beside = [{ title: 'Drawings', kind: 'pictures' }],
    of = x => {
      const { work, crews, main } = cafe(t);
      crews.pair(main, main.add('user', 'All of it.'), x);
      return { work, j: work.jobs(main).find(j => j.beside) };
    },
    many = of(thing({ beside })),
    one = of(thing({ beside, apart: false }));
  assert.equal(many.j.minutes, 4);
  assert.match(many.work.said(many.j), /whole screens wait for you/);
  assert.equal(one.j.minutes, undefined);
  assert.doesNotMatch(one.work.said(one.j), /whole screens wait/);
});
