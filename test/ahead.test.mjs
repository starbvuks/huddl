import assert from 'node:assert/strict';
import test from 'node:test';
import { Ahead, pieces } from '../src/ahead.mjs';
import { designer } from '../src/taste.mjs';
import { Drive } from '../src/drive.mjs';
import { Rooms, soul } from '../src/rooms.mjs';
import { Thread } from '../src/thread.mjs';
import { Work } from '../src/work.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms)),
  until = async f => {
    for (let i = 0; i < 600 && !f(); i++) await wait(5);
    assert.ok(f(), String(f));
  };
function room(t, answer) {
  const threads = new Map(),
    asked = [];
  let work, main;
  const rooms = new Rooms({ threads, create() {}, catalog: () => [], work: () => work });
  work = new Work({ rooms, quickMs: 8000 });
  work.ahead = new Ahead({
    work,
    gapMs: 30,
    ask: async (_how, text) => {
      asked.push(text);
      const got = await answer(asked.length, main, work);
      return typeof got === 'string' ? got : JSON.stringify(got);
    },
  });
  main = new Thread({
    id: 'main-thread',
    defaults: {
      title: 'T',
      seats: ['Ann', 'Bob', 'Cy', 'Di'].map(n => ({ id: n.toLowerCase(), name: n, provider: n, model: 'm' })),
      depth: 0,
      mode: 'open',
      hands: true,
      files: true,
    },
    // Whoever starts something stays at it.
    agentFor: () => ({ fresh: true, abort() {}, reset() {}, turn: () => new Promise(() => {}) }),
    emit() {},
    save() {},
    settleMs: 2,
    graceMs: 20,
    top: () => main,
    work,
    rested() {},
    present: () => Date.now(),
    driver: new Drive({ work, ahead: work.ahead, answerMs: 60 }),
  });
  threads.set(main.id, main);
  t.after(() => main.halt());
  const words = ['A page with prices.', 'Yes', 'The login must last.', 'Send me an email for every order.'];
  words.forEach((text, i) => {
    main.messages.push({ n: i + 1, from: 'user', text, at: new Date().toISOString() });
  });
  const now = new Date().toISOString();
  work.save(main, {
    id: 'a1',
    title: 'Page with prices',
    n: 1,
    state: 'doing',
    by: soul(main, main.seat('ann')),
    room: main.id,
    made: now,
    began: now,
  });
  return { main, work, asked, mine: () => work.jobs(main).filter(j => j.ahead) };
}
const some = (...l) => ({
  pieces: l.map(([title, said, where, more]) => ({ title, said, where, missing: `No ${title}`, ...more })),
  left: '',
});

test('whoever is free gets a piece of what the user said and nobody made, all at once', async t => {
  const h = room(t, () =>
    some(
      ['Login that lasts', [3], 'login'],
      ['Email for every order', [4], 'server'],
      ['A chat nobody asked for', [], 'x'],
    ),
  );
  assert.equal(h.work.ahead.fill(h.main, ['bob', 'cy', 'di']), true);
  assert.equal(h.work.ahead.fill(h.main, ['bob', 'cy', 'di']), true, 'one look at a time');
  await until(() => h.mine().length === 2 && h.mine().every(j => j.state === 'doing'));
  assert.equal(h.asked.length, 1);
  assert.match(h.asked[0], /#3 The login must last/);
  assert.doesNotMatch(h.asked[0], /#2 Yes/);
  assert.match(h.asked[0], /Going on now:\n- Page with prices \(#1\)/);
  assert.match(h.asked[0], /Free now: Bob, Cy, Di/);
  const [a, b] = h.mine();
  assert.notEqual(a.by, b.by);
  assert.equal(a.why, 'You asked for it in #3');
  assert.match(h.work.said(a), /The login must last/);
  assert.match(h.work.said(a), /What seems to be missing: No Login that lasts/);
  assert.match(h.work.said(a), /If it is there already, do not make it again/);
});
test('when nothing is missing it is not asked again until something changes', async t => {
  const h = room(t, () => some());
  h.work.ahead.fill(h.main, ['bob', 'cy']);
  await until(() => h.asked.length === 1 && !h.main.ahead.asking);
  await wait(50);
  assert.equal(h.work.ahead.fill(h.main, ['bob', 'cy']), false);
  h.main.messages.push({ n: 5, from: 'user', text: 'And a dark look.', at: new Date().toISOString() });
  assert.equal(h.work.ahead.fill(h.main, ['bob', 'cy']), true);
});
test('what the user says while it is being found out goes first, and so does Stop', async t => {
  const h = room(t, (_n, main) => {
    main.messages.push({ n: 5, from: 'user', text: 'Stop all that, only the logo.', at: new Date().toISOString() });
    return some(['Login that lasts', [3], 'login']);
  });
  h.work.ahead.fill(h.main, ['bob']);
  await until(() => h.asked.length === 1 && !h.main.ahead.asking);
  assert.equal(h.mine().length, 0);
});
test('no answer in time, or one that makes no sense, holds nobody up', async t => {
  const h = room(t, () => 'I would rather not.');
  h.work.ahead.fill(h.main, ['bob']);
  await until(() => h.asked.length === 1 && !h.main.ahead.asking);
  assert.equal(h.mine().length, 0);
  h.main.meta.full = false;
  await wait(40);
  assert.equal(h.work.ahead.fill(h.main, ['bob']), false, 'switched off for this thread');
});
test('while one builds, the others are given work by themselves', async t => {
  const h = room(t, () => some(['Login that lasts', [3], 'login'], ['Email for every order', [4], 'server']));
  h.main.driver.spare(h.main);
  await until(() => h.mine().filter(j => j.state === 'doing').length === 2);
});
test('what only one of them may make waits for that one, and nobody else stands around for it', async t => {
  const h = room(t, () => some(['Login that lasts', [3], 'login'], ['Another page', [1], 'page', { who: 'Ann' }])),
    ann = h.work.jobs(h.main).find(j => j.state === 'doing').by;
  h.work.save(h.main, {
    ...{ id: 'ui01', title: 'A nicer page', state: 'open', by: null, for: ann, named: true, from: null, waited: true },
    ...{ room: h.main.id, rounds: 0, made: new Date().toISOString() },
  });
  h.work.deal(h.main);
  assert.equal(h.work.find(h.main, { id: 'ui01' }).state, 'open');
  assert.equal(h.work.ahead.fill(h.main, ['bob', 'cy', 'di']), true);
  await until(() => h.mine().some(j => j.state === 'doing'));
  assert.match(h.asked[0], /Ann already has something waiting/);
  assert.deepEqual(
    h.mine().map(j => j.title),
    ['Login that lasts'],
  );
});
test('a thread that rests is looked at too, in every way of working but one at a time', async t => {
  for (const mode of ['open', 'work', 'build']) {
    const h = room(t, () => some(['Login that lasts', [3], 'login'], ['Email for every order', [4], 'server']));
    h.main.meta.mode = mode;
    for (const j of h.work.jobs(h.main)) h.work.save(h.main, { ...j, state: 'done', landed: new Date().toISOString() });
    h.main.drive = { n: 4, empty: 2, round: 0, asked: [], at: 0, further: true };
    h.main.mind();
    await until(() => h.mine().filter(j => j.state === 'doing').length === 2);
  }
  const r = room(t, () => some(['Login that lasts', [3], 'login']));
  r.main.meta.mode = 'round';
  r.main.mind();
  await wait(60);
  assert.equal(r.asked.length, 0);
});
test('a thread that rests and misses nothing is asked about once, not every few seconds', async t => {
  const h = room(t, () => some());
  for (const j of h.work.jobs(h.main)) h.work.save(h.main, { ...j, state: 'done', landed: new Date().toISOString() });
  h.main.drive = { n: 4, empty: 2, round: 0, asked: [], at: 0, further: true };
  for (let i = 0; i < 12; i++) {
    h.main.mind();
    await wait(20);
  }
  assert.equal(h.asked.length, 1);
});
test('two in one place, one that is on the list, and one too many are left out', () => {
  const o = { numbers: [1, 2, 3], people: ['Ann'], titles: ['Page with prices'], most: 2 },
    got = pieces(
      `Here: ${JSON.stringify(
        some(
          ['Page with  Prices!', [1], 'a'],
          ['One', [3, 1, 9], 'The login', { who: '@ann', small: true }],
          ['Two', [2], 'the login.'],
          ['Three', ['2'], 'b'],
          ['Four', [2], 'c'],
        ),
      )}`,
      o,
    );
  assert.deepEqual(
    got.list.map(x => [x.title, x.said, x.who, x.small]),
    [
      ['One', [1, 3], 'Ann', true],
      ['Three', [2], '', false],
    ],
  );
  assert.equal(pieces('nothing', o), null);
});

test('how it looks goes to one person, as one job, and what comes later joins it', async t => {
  const h = room(t, () => ({ pieces: [], left: '' })),
    { main, work } = h,
    thing = (title, more) => ({ title, words: `${title}.`, of: '', after: [], ...more });
  main.meta.seats[2].model = 'claude-opus-5-6';
  main.meta.seats[3].model = 'claude-fable-5-2';
  const say = (text, ...things) => work.give(main, main.add('user', text), things),
    looks = () => work.jobs(main).filter(j => j.eye);
  say('Home looks weak, and the import fails.', thing('Home looks great', { eye: true }), thing('Import works'));
  assert.equal(looks()[0].by, soul(main, main.seat('di')), 'the best eye');
  assert.match(looks()[0].why, /Designs all of it/);
  assert.notEqual(work.jobs(main).find(j => j.title === 'Import works').by, soul(main, main.seat('di')));
  assert.match(work.where(looks()[0], main), /How this product looks is yours/);
  assert.match(
    work.where(
      work.jobs(main).find(j => j.title === 'Import works'),
      main,
    ),
    /How it looks is Di's/,
  );
  say('The map and the menu too.', thing('Map looks great', { eye: true }), thing('Menu looks great', { eye: true }));
  assert.equal(looks().length, 2, 'what waits is one job');
  assert.equal(looks()[1].state, 'open', 'nobody else begins it');
  assert.equal(looks()[1].title, 'Map looks great, and 1 more for the look');
  assert.match(looks()[1].words, /Map looks great[\s\S]*Menu looks great/);
  say('Make that button blue.', thing('Blue button', { eye: true, small: true }));
  assert.equal(looks().length, 2);
  assert.match(looks()[1].words, /Blue button/);
});
test('the user says who designs, and somebody on ice is stood in for', async t => {
  const { main } = room(t, () => ({ pieces: [], left: '' }));
  main.meta.seats[3].model = 'claude-fable-5-2';
  assert.equal(designer(main).id, 'di');
  main.meta.designer = soul(main, main.seat('bob'));
  assert.equal(designer(main).id, 'bob');
  main.seat('bob').ice = { until: null };
  assert.equal(designer(main).id, 'di');
});
test('what is found missing about the look joins what waits there', async t => {
  const h = room(t, () =>
    some(['Login that lasts', [3], 'login'], ['A calmer page', [1], 'page', { eye: true, who: 'Ann' }]),
  );
  h.main.meta.designer = soul(h.main, h.main.seat('ann'));
  h.work.give(h.main, h.main.add('user', 'Nicer type.'), [
    { title: 'Nicer type', words: 'Nicer type.', of: '', after: [], eye: true },
  ]);
  assert.equal(h.work.ahead.fill(h.main, ['bob', 'cy', 'di']), true);
  await until(() => h.mine().some(j => j.state === 'doing'));
  const look = h.work.jobs(h.main).filter(j => j.eye);
  assert.equal(look.length, 1);
  assert.match(look[0].words, /Nicer type[\s\S]*A calmer page/);
  assert.deepEqual(look[0].also, [1]);
});

test('what the user asked for and nobody made goes before what they thought of themselves', async t => {
  let missing = true;
  const h = room(t, () => (missing ? some(['Login that lasts', [3], 'login']) : { pieces: [], left: '' })),
    own = title =>
      h.work.save(h.main, {
        ...{ id: title.slice(0, 4), title, state: 'open', by: null, from: soul(h.main, h.main.seat('ann')) },
        ...{ room: h.main.id, rounds: 0, made: new Date().toISOString() },
      });
  for (const x of ['Tidy the caches', 'Name the ports', 'Measure the import', 'Sort old notes']) own(x);
  h.work.deal(h.main);
  assert.equal(h.work.jobs(h.main).filter(j => j.state === 'doing').length, 1, 'first it is found out what is missing');
  missing = false;
  await until(() => h.mine().some(j => j.state === 'doing'));
  assert.match(h.asked[0], /Tidy the caches/);
  await until(() => h.work.jobs(h.main).filter(j => j.state === 'doing').length === 4); // and then theirs, so nobody stands around
});
test('in a long project trying something is no job of its own, unless the user wants it', async t => {
  const h = room(t, () => ({ pieces: [], left: '' })),
    add = title => h.work.tool(h.main, 'bob', { action: 'add', title });
  for (let i = 0; i < 8; i++)
    h.work.save(h.main, {
      id: `d${i}`,
      title: `Thing ${i}`,
      state: 'done',
      by: null,
      from: null,
      room: h.main.id,
      made: new Date().toISOString(),
    });
  await assert.rejects(add('Verify the saved booking against the list'), /needs no job of its own/);
  await add('A saved booking keeps its price');
  h.main.messages.push({ n: 9, from: 'user', text: 'Please check every form once.', at: new Date().toISOString() });
  await add('Check every form');
});
