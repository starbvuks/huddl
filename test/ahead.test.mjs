import assert from 'node:assert/strict';
import test from 'node:test';
import { Ahead, pieces } from '../src/ahead.mjs';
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
