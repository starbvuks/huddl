// What everybody used: one line of numbers a turn, and the sums of the Usage page.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { appendFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { Spend, placeOf, steps } from '../src/spend.mjs';

const HOUR = 3600_000,
  DAY = 24 * HOUR,
  NOW = +new Date(2026, 11, 20, 15, 30);
function desk(t, more = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'spend-')),
    clock = { at: NOW },
    make = () => new Spend({ dir, now: () => clock.at, place: s => () => s.place, ...more });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const d = {
    dir,
    clock,
    make,
    spend: make(),
    text: () =>
      readdirSync(dir)
        .filter(f => /^\d/.test(f))
        .map(f => readFileSync(path.join(dir, f), 'utf8'))
        .join(''),
    // One turn that ended so long ago.
    turn(ago, place, used, { provider = 'claude', model = 'opus', ms = 1000, ...rest } = {}) {
      clock.at = NOW - ago - ms;
      const bill = d.spend.turn({ provider, model, place: { why: 'answer', ...place } });
      clock.at = NOW - ago;
      bill({ used, ...rest });
      clock.at = NOW;
    },
  };
  return d;
}
const row = (l, id) => l.rows.find(x => x.id === id);

test('a line holds numbers and names, and only what was reported', t => {
  const d = desk(t);
  d.turn(0, { thread: 'a', who: 'Ann', seat: 's1', n: 4 }, { in: 5, hit: 0, out: 2, cost: 0.1234567 }, { away: 400 });
  assert.deepEqual(JSON.parse(d.text()), {
    at: NOW,
    thread: 'a',
    who: 'Ann',
    seat: 's1',
    provider: 'claude',
    model: 'opus',
    why: 'answer',
    ms: 600,
    in: 5,
    hit: 0,
    out: 2,
    cost: 0.123457,
    n: 4,
  });
});
test('a turn nobody reports on still counts as one, a failed one with no numbers does not', async t => {
  const d = desk(t);
  d.turn(60_000, { who: 'Kim' }, null, { provider: 'kimi' });
  d.turn(60_000, { who: 'Kim' }, null, { provider: 'kimi', failed: true });
  d.turn(60_000, { who: 'Kim' }, null, { provider: 'kimi', cut: true });
  const v = await d.spend.view();
  assert.deepEqual([v.total.turns, v.total.told, v.total.paid, v.total.tokens], [1, 0, 0, 0]);
  assert.equal(row(v.lists.provider, 'kimi').turns, 1);
});
test('one turn is one turn, however many lines it left', async t => {
  const d = desk(t),
    at = { thread: 'a', who: 'Ann', seat: 's1' };
  d.turn(5000, at, { in: 10, out: 1, cost: 1 }, { helpers: [{ model: 'haiku', used: { in: 100, out: 3 } }] });
  d.turn(4000, { thread: 'a', who: 'Bob', seat: 's2' }, { in: 1, out: 1 });
  d.turn(3000, { ...at, go: 1 }, { in: 20, out: 2, cost: 2 });
  const v = await d.spend.view();
  assert.equal(v.total.turns, 2);
  assert.equal(v.total.tokens, 138);
  assert.equal(v.top.tokens[0].tokens, 136);
  assert.equal(v.top.cost[0].cost, 3);
  assert.equal(row(v.lists.model, 'claude haiku').turns, 0);
  assert.equal(row(v.lists.model, 'claude haiku').tokens, 103);
});
test('what is chosen narrows everything but its own list', async t => {
  const d = desk(t);
  d.turn(1 * DAY, { thread: 'a', who: 'Ann', seat: '1' }, { in: 1 });
  d.turn(1 * DAY, { thread: 'a', who: 'Bob', seat: '2' }, { in: 10 }, { provider: 'codex', model: 'gpt' });
  d.turn(2 * DAY, { thread: 'b', who: 'Bob', seat: '2' }, { in: 100 }, { provider: 'codex', model: 'gpt' });
  d.turn(20 * DAY, { thread: 'b', who: 'Bob', seat: '2' }, { in: 1000 }, { provider: 'codex', model: 'gpt' });
  const v = await d.spend.view({ from: NOW - 7 * DAY, to: NOW, provider: 'codex' });
  assert.equal(v.total.tokens, 110);
  assert.deepEqual(
    v.lists.provider.rows.map(x => [x.id, x.tokens]),
    [
      ['codex', 110],
      ['claude', 1],
    ],
  );
  assert.deepEqual(
    v.lists.who.rows.map(x => x.id),
    ['Bob'],
  );
  const both = await d.spend.view({ from: NOW - 7 * DAY, to: NOW, provider: 'codex', thread: 'a' });
  assert.equal(both.total.tokens, 10);
  assert.deepEqual(
    both.lists.thread.rows.map(x => x.id),
    ['b', 'a'],
  );
  assert.deepEqual(
    both.lists.provider.rows.map(x => x.id),
    ['codex', 'claude'],
  );
  assert.equal((await d.spend.view()).total.tokens, 1111);
});
test('the bars add up to the total, by the clock on the wall', async t => {
  const d = desk(t);
  for (let i = 0; i < 40; i++) d.turn(i * 5 * HOUR, { who: 'Ann' }, { in: i, out: 1 }, { model: `m${i % 11}` });
  const v = await d.spend.view({ from: +new Date(2026, 11, 14), to: NOW, by: 'model' }),
    sums = v.bars.reduce((n, b) => n + b.tokens.reduce((a, x) => a + x, 0), 0);
  assert.equal(v.step, 'day');
  assert.equal(v.starts.length, 7);
  assert.equal(sums, v.total.tokens);
  assert.equal(v.bars.length, 8);
  assert.equal(v.bars.at(-1).id, null, 'the small ones stand together');
  assert.equal(steps(+new Date(2026, 11, 20), +new Date(2026, 11, 21)).starts.length, 24);
  assert.equal(new Date(steps(+new Date(2026, 0, 7), +new Date(2026, 6, 1)).starts[0]).getDay(), 1);
});
test('last hour, finished jobs, and a jump to the message', async t => {
  const threads = {
    a: {
      meta: { title: 'Shop', folder: '/x/shop' },
      home: () => '/x/shop',
      jobs: [
        { id: 'j1', state: 'done' },
        { id: 'j2', state: 'doing' },
      ],
      messages: [
        { n: 4, from: 'user', at: new Date(NOW).toISOString() },
        { n: 6, from: 's1', at: new Date(NOW).toISOString() },
      ],
    },
  };
  const d = desk(t, { thread: id => threads[id] }),
    ann = { thread: 'a', who: 'Ann', seat: 's1', why: 'job' };
  d.turn(5 * HOUR, { ...ann, job: 'j1' }, { in: 30 });
  d.turn(2 * 60_000, { ...ann, job: 'j1', n: 4 }, { in: 70 });
  d.turn(60_000, { ...ann, job: 'j2' }, { in: 5 });
  const v = await d.spend.view();
  assert.deepEqual(v.jobs, { n: 1, tokens: 100 });
  assert.deepEqual(
    v.hour.map(x => [x.id, x.tokens, x.turns]),
    [['Ann', 75, 2]],
  );
  assert.deepEqual([v.top.tokens[0].n, v.top.tokens[0].title], [6, 'Shop']);
  assert.equal(row(v.lists.project, '/x/shop').tokens, 105);
  assert.equal(row(v.lists.thread, 'a').title, 'Shop');
});
test('half a line from a crash costs that line and no other; new lines are read as they come', async t => {
  const d = desk(t);
  d.turn(1000, { who: 'Ann' }, { in: 1 });
  const file = path.join(d.dir, '2026-12.jsonl');
  appendFileSync(file, '{"at":17');
  assert.equal((await d.spend.view()).total.tokens, 1);
  d.spend = d.make();
  d.turn(500, { who: 'Ann' }, { in: 2 });
  assert.equal((await d.spend.view()).total.tokens, 3);
  d.turn(400, { who: 'Ann' }, { in: 4 });
  const [a, b] = await Promise.all([d.spend.view(), d.spend.view()]);
  assert.deepEqual([a.total.tokens, b.total.tokens], [7, 7]);
});
test('the running totals of conversations and the first day outlive a restart, old ones do not', t => {
  const d = desk(t);
  d.spend.keep('one', { cost: 2 });
  d.spend.keep('two', { cost: 3 });
  d.spend.keep('two', null);
  d.clock.at += DAY;
  const next = d.make();
  assert.deepEqual([next.was('one'), next.was('two'), next.since], [{ cost: 2 }, undefined, NOW]);
  d.clock.at += 60 * DAY;
  assert.equal(d.make().was('one'), undefined);
});
test('a disk that is full stops nobody', t => {
  const d = desk(t),
    { error } = console;
  console.error = () => {};
  t.after(() => {
    console.error = error;
  });
  writeFileSync(path.join(d.dir, 'x'), '');
  const s = new Spend({ dir: path.join(d.dir, 'x', 'y'), place: () => () => ({ why: 'answer' }) });
  s.turn({ provider: 'claude' })({ used: { in: 1 } });
  s.keep('a', { cost: 1 });
});

test('no model may read what was used', () => {
  const s = readFileSync(new URL('../src/providers.mjs', import.meta.url), 'utf8');
  assert.match(s, /const CHATS = \[[^\]]*'spend'/);
  assert.equal(s.match(/idea-room\/workspace\/spend/g).length, s.match(/idea-room\/workspace\/ears/g).length);
});
test('a private chat gives away the person and nothing else; a room counts for its thread', () => {
  const seat = { id: 's1', name: 'Ann' },
    thread = (id, meta, more = {}) => ({
      id,
      meta: { seats: [seat], title: `Secret ${id}`, ...meta },
      messages: [{ n: 9, from: 'user' }],
      run: new Map([['s1', { turn: 1, jobTurn: null }]]),
      seat: () => seat,
      jobs: [],
      ...more,
    }),
    top = thread('top', {}),
    threads = new Map([
      ['top', top],
      ['room', thread('room', { room: { from: 'top' } })],
      ['side', thread('side', { side: 'top' })],
      ['dm', thread('dm', { side: 'top', dm: 's1' })],
    ]),
    app = {
      threads,
      rooms: { top: t => threads.get(t.meta.room?.from) ?? t },
      work: { mine: t => (t.id === 'room' ? [{ id: 'j7' }] : []) },
    },
    heard = new WeakMap(),
    at = (id, more) => JSON.parse(JSON.stringify(placeOf({ ...seat, thread: id, ...more }, app, heard)()));
  assert.deepEqual(at('dm'), { who: 'Ann', why: 'chat' });
  assert.deepEqual(at('dm', { own: true }), { why: 'own' });
  assert.deepEqual(at('side'), { thread: 'top', who: 'Ann', seat: 's1', why: 'chat' });
  assert.deepEqual(at('top'), { thread: 'top', who: 'Ann', seat: 's1', why: 'answer', n: 9 });
  assert.equal(at('top').go, 1, 'asked again within the same turn');
  top.run.get('s1').turn++;
  assert.equal(at('top').go, undefined);
  assert.deepEqual(at('room'), { thread: 'top', room: 'room', who: 'Ann', seat: 's1', why: 'job', job: 'j7', n: 9 });
  assert.equal(at('top', { scout: true }).why, 'helper');
});
