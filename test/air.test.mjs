import test from 'node:test';
import assert from 'node:assert/strict';
import { Air } from '../src/air.mjs';
import { Thread } from '../src/thread.mjs';
import { Rooms } from '../src/rooms.mjs';
import { Work } from '../src/work.mjs';
const wait = ms => new Promise(r => setTimeout(r, ms)),
  until = async f => {
    for (let i = 0; i < 600 && !f(); i++) await wait(5);
    assert.ok(f(), String(f));
  };
// Ann, Bob and Cy in a thread, each busy with a job of their own, and what reaches them.
function office(t, { everyMs = 60_000, guest = null, answer = async () => true, jobs = {} } = {}) {
  const threads = new Map(),
    told = [];
  let work;
  const rooms = new Rooms({ threads, create() {}, catalog: () => [], work: () => work });
  work = new Work({ rooms, quickMs: 8000 });
  const air = new Air({ rooms, work, everyMs, gatherMs: 10 });
  work.air = air;
  const agentFor = s => ({
      fresh: false,
      abort() {},
      reset() {},
      tell: async text => {
        told.push([s.name, text]);
        return answer(text);
      },
      turn: () => new Promise(() => {}),
    }),
    seats = ['Ann', 'Bob', 'Cy'].map(n => ({ id: n.toLowerCase(), name: n, provider: n, model: 'm', soul: `s-${n}` }));
  const make = (id, more = {}) => {
    const th = new Thread({
      id,
      defaults: { title: id, seats, depth: 0, mode: 'open', hands: true, files: true, ...more },
      agentFor,
      emit() {},
      save() {},
      settleMs: 2,
      graceMs: 20,
      top: () => rooms.top(th),
      work,
      rested() {},
      present: () => Date.now(),
    });
    threads.set(id, th);
    t.after(() => th.halt());
    return th;
  };
  const main = make('main-thread', guest ? { guest } : {}),
    ago = new Date(Date.now() - 1000).toISOString(),
    job = (id, by, title, more = {}) =>
      work.save(main, {
        id,
        title,
        state: 'doing',
        by: by && `s-${by}`,
        from: 's-Zed',
        room: main.id,
        made: ago,
        began: ago,
        ...more,
      });
  const list = {
    a: ['Ann', 'Sum up the cart'],
    b: ['Bob', 'Tax for the cart', { after: ['a'] }],
    c: ['Cy', 'Draw the landing page'],
    ...jobs,
  };
  for (const [id, x] of Object.entries(list)) job(id, ...x);
  for (const [by] of Object.values(list)) {
    const s = main.seat(by.toLowerCase());
    if (!main.run.get(s.id).busy) main.speak(s.id, 'work');
  }
  const change = (id, more) => work.save(main, { ...work.jobs(main).find(j => j.id === id), ...more }),
    file = (by, p, more = {}) =>
      main.act({
        id: `f${Math.random()}`,
        by,
        kind: 'file',
        state: 'done',
        at: new Date().toISOString(),
        title: p,
        path: p,
        ...more,
      }),
    of = n => told.filter(x => x[0] === n).map(x => x[1]);
  return { main, work, air, told, of, change, file, make, job, rooms };
}
const landed = {
  state: 'done',
  landed: new Date(Date.now() + 1000).toISOString(),
  heads: 'Totals are in cents now. Rounding is yours.',
};
test('whoever leans on a part hears that it is through, in one line, and nobody else does', async t => {
  const h = office(t);
  h.change('a', landed);
  await until(() => h.told.length);
  await wait(40);
  assert.deepEqual(
    h.told.map(x => x[0]),
    ['Bob'],
  );
  const line = h.told[0][1];
  assert.match(
    line,
    /^Meanwhile, only so you know: Ann finished "Sum up the cart": Totals are in cents now\. Do not answer this\./,
  );
  assert.doesNotMatch(line, /\n/);
  assert.ok(line.split(/\s+/).length < 60);
  // The job tool tells what came in as well: not a second time.
  assert.equal(h.work.word(h.main, 's-Bob').includes('Came in meanwhile'), false);
  assert.match(h.work.word(h.main, 's-Cy'), /Came in meanwhile: "Sum up the cart"/);
  assert.equal(h.air.count.lines, 1);
});
test('what the job tool already said is not said again', async t => {
  const h = office(t);
  h.change('a', landed);
  h.work.word(h.main, 's-Bob');
  await wait(50);
  assert.deepEqual(h.told, []);
});
test('several things come as one, the user first, and then nothing for a while', async t => {
  const h = office(t, { everyMs: 600 });
  h.change('a', { title: 'Sum up the basket' });
  h.main.note('user', { kind: 'decided', text: 'Prices are in euros' });
  await until(() => h.told.length === 3);
  assert.equal(h.of('Bob').length, 1);
  assert.match(
    h.of('Bob')[0],
    /know: The user decided: Prices are in euros\. "Sum up the cart" is now "Sum up the basket"\./,
  );
  assert.match(h.of('Cy')[0], /know: The user decided: Prices are in euros\. Do not/);
  assert.equal(h.of('Ann').length, 1);
  const at = Date.now();
  h.change('a', { state: 'dropped', note: 'The shop has one already.' });
  await wait(60);
  assert.equal(h.of('Bob').length, 1);
  await until(() => h.of('Bob').length === 2);
  assert.ok(Date.now() - at > 300);
  assert.match(h.of('Bob')[1], /"Sum up the basket" was dropped: The shop has one already/);
});
test('chatter stays where it is: progress, comments, reviews, and what a model decides about something else', async t => {
  const h = office(t);
  h.change('a', { log: ['The sum works, rounding is left'] });
  h.main.add('ann', 'I like this one');
  h.main.note('ann', { kind: 'decided', text: 'Rounding happens at the very end' });
  h.main.note('ann', { kind: 'idea', text: 'Tax for the cart could be cached' });
  h.job('r', 'Ann', 'Look at it', { look: 'near', of: 'b' });
  h.change('r', { state: 'done' });
  await wait(60);
  assert.deepEqual(h.told, []);
  h.change('a', { log: ['The sum works, rounding is left', 'Cy needs the cart icon from me'] });
  h.main.note('ann', { kind: 'decided', text: 'The landing page has no video' });
  await until(() => h.told.length);
  await wait(30);
  assert.equal(h.told.length, 1);
  assert.match(h.of('Cy')[0], /Ann, on "Sum up the cart": Cy needs the cart icon/);
  assert.match(h.of('Cy')[0], /Ann decided: The landing page has no video/);
});
test('a file one of them has open or has changed is news when somebody else changes it', async t => {
  const h = office(t);
  h.file('cy', '~/shop/page.html');
  h.main.run.get('bob').opened = ['~/shop/page.html'];
  await wait(5);
  h.file('ann', '~/shop/page.html');
  h.file('ann', '~/shop/other.html');
  await until(() => h.of('Cy').length && h.of('Bob').length);
  assert.match(h.of('Cy')[0], /know: Ann changed ~\/shop\/page\.html\. Do not/);
  assert.equal(h.of('Bob').length, 1);
  assert.deepEqual(h.of('Ann'), []);
});
test('the same file in two copies of a project counts as the same', async t => {
  const h = office(t, {
    jobs: {
      a: ['Ann', 'Sum up the cart', { copy: { path: '/w/a', root: '/w/shop' } }],
      c: ['Cy', 'Draw the landing page', { copy: { path: '/w/c', root: '/w/shop' } }],
      b: ['Bob', 'Something else'],
    },
  });
  h.file('ann', '/w/a/src/x.mjs');
  h.file('cy', '/w/c/src/x.mjs');
  await wait(40);
  assert.deepEqual(h.told, []);
  h.change('a', { ...landed, copy: null });
  await until(() => h.told.length);
  await wait(30);
  assert.deepEqual(
    h.told.map(x => x[0]),
    ['Cy'],
  );
});
test('who does not work, a private chat, and a thread that was stopped hear nothing', async t => {
  const h = office(t);
  h.main.cease('bob');
  h.change('a', landed);
  const side = h.make('side', { side: 'main-thread' });
  side.note('user', { kind: 'decided', text: 'Between us' });
  await wait(40);
  assert.deepEqual(h.told, []);
  h.main.note('user', { kind: 'decided', text: 'Euros' });
  h.main.stop();
  await wait(40);
  assert.deepEqual(h.told, []);
});
test('what was not heard is not noted as heard', async t => {
  const h = office(t, { answer: async () => false });
  h.change('a', landed);
  await until(() => h.told.length);
  await wait(20);
  assert.match(h.work.word(h.main, 's-Bob'), /Came in meanwhile/);
  assert.equal(h.air.count.lines, 0);
});
test('a part that changes hands is news for whoever leans on it', async t => {
  const h = office(t);
  h.change('a', { by: 's-Cy' });
  await until(() => h.told.length);
  assert.match(h.of('Bob')[0], /"Sum up the cart" went from Ann to Cy/);
  assert.deepEqual(
    h.told.map(x => x[0]),
    ['Bob'],
  );
});
test('a name or file with spaces, dashes and dots in it is found in what was decided', async t => {
  const h = office(t);
  Object.assign(h.main.seat('bob'), { name: 'Muse Ember-1.1' });
  h.main.note('ann', { kind: 'decided', text: 'Muse Ember-1.1 uses euros' });
  await until(() => h.told.length);
  assert.match(h.told[0][1], /uses euros/);
});
