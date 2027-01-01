// Budgets: past the user's line everybody on that AI is on ice everywhere, and they come back by themselves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { Thread } from '../src/thread.mjs';
import { Rooms } from '../src/rooms.mjs';
import { Work } from '../src/work.mjs';
import { Ice, cold } from '../src/ice.mjs';
import { Budgets } from '../src/budgets.mjs';
import { iceSays } from '../public/until.js';
import { ranOut, saidBack } from '../src/dry.mjs';
const wait = ms => new Promise(r => setTimeout(r, ms)),
  until = async f => {
    for (let i = 0; i < 600 && !f(); i++) await wait(5);
    assert.ok(f(), String(f));
  },
  HOUR = 3600_000,
  soon = n => new Date(Date.now() + n).toISOString();
function house(reply = () => 'PASS', { file, keyed = () => false } = {}) {
  const threads = new Map(),
    log = [],
    clock = { at: 0 },
    now = () => Date.now() + clock.at,
    dark = {},
    asked = [];
  let work, ice, budgets;
  const usage = {
    claude: {
      limits: [
        { label: '5-hour limit', used: 10, resets: soon(HOUR) },
        { label: 'This week', used: 29, resets: soon(48 * HOUR) },
        { label: 'This week, Fable', used: 5, resets: soon(48 * HOUR) },
      ],
    },
    codex: { limits: [{ label: 'This week', used: 51, resets: soon(90 * HOUR) }] },
  };
  const agentFor = s => ({
    fresh: true,
    abort() {},
    reset() {},
    async tell() {
      return true;
    },
    async turn(p) {
      this.fresh = false;
      log.push({ who: s.id, p });
      return reply(s, p);
    },
  });
  const rooms = new Rooms({ threads, create: () => null, catalog: () => [], work: () => work });
  work = new Work({ rooms });
  ice = new Ice({ rooms, work, now });
  budgets = new Budgets({
    file,
    meters: () => usage,
    blind: p => dark[p] ?? 0,
    keyed,
    again: async (p, ms) => {
      asked.push([p, ms]);
    },
    rooms,
    ice,
    now,
    name: p => p[0].toUpperCase() + p.slice(1),
  });
  ice.budgets = budgets;
  const open = (id, seats) => {
    const x = new Thread({
      id,
      defaults: { title: id, seats },
      events: [],
      agentFor,
      emit() {},
      save() {},
      settleMs: 2,
      graceMs: 20,
      top: () => rooms.top(x),
      kin: () => rooms.family(x),
      work,
      ice,
    });
    threads.set(id, x);
    return x;
  };
  const seat = (name, provider, model = 'm', more = {}) => ({ id: name.toLowerCase(), name, provider, model, ...more });
  return { open, seat, usage, budgets, ice, log, clock, dark, asked, of: who => log.filter(l => l.who === who) };
}
const iced = t => t.meta.seats.filter(s => s.ice).map(s => s.id);

test('past the line nobody on that AI gets a turn, in any thread, and the others go on', async () => {
  const h = house(),
    a = h.open('one', [h.seat('Ann', 'claude'), h.seat('Bob', 'codex')]),
    b = h.open('two', [h.seat('Cy', 'claude'), h.seat('Di', 'codex')]);
  h.budgets.set('claude', 'This week', 30);
  a.say('Hello all');
  await until(() => h.of('ann').length && !a.active());
  assert.deepEqual(iced(a), []);
  h.usage.claude.limits[1].used = 30;
  const n = h.of('ann').length;
  for (const t of [a, b]) t.say('And now?');
  await until(() => h.of('di').length && !a.active() && !b.active());
  assert.deepEqual(iced(a), ['ann']);
  assert.deepEqual(iced(b), ['cy']);
  assert.equal(h.of('ann').length, n);
  assert.equal(h.of('cy').length, 0);
  assert.match(cold(a.seat('ann').ice, Date.now()), /budget for Claude is used up until/);
  assert.match(iceSays(a.seat('ann').ice), /at your Claude budget until/);
  assert.throws(() => h.ice.back(a, ['ann']), /Raise it under Settings/);
  assert.equal(h.budgets.view(h.usage).claude.held.label, 'This week');
});

test('everybody may be out at once; when the meter starts over they come back and hear what was said', async () => {
  const h = house(),
    t = h.open('one', [h.seat('Ann', 'claude')]);
  h.usage.claude.limits[1].used = 70;
  h.budgets.set('claude', 'This week', 60);
  h.clock.at = 1000; // they go on ice a moment after the message that calls them, as in life
  t.say('Are you there?');
  await wait(60);
  assert.deepEqual(iced(t), ['ann']);
  assert.equal(h.log.length, 0);
  assert.equal(t.active(), false);
  h.usage.claude.limits[1].used = 0;
  h.budgets.look();
  assert.deepEqual(iced(t), []);
  await until(() => h.of('ann').length);
  assert.match(h.of('ann')[0].p, /budget for Claude was used up/);
  assert.match(h.of('ann')[0].p, /Are you there/);
});

test('a budget goes on when its meter gets its right name', () => {
  const h = house();
  h.usage.cursor = { limits: [{ label: 'This month', used: 20 }] };
  h.budgets.set('cursor', 'This month', 40);
  h.budgets.look();
  assert.deepEqual(h.budgets.caps.cursor, { 'This month': 40 });
  h.usage.cursor = { limits: [{ label: 'This week', used: 20 }] };
  h.budgets.look();
  assert.deepEqual(h.budgets.caps.cursor, { 'This week': 40 });
});

test('raising the line, or taking it away, brings them back at once; somebody the user put on ice stays there', async () => {
  const h = house(),
    t = h.open('one', [h.seat('Ann', 'claude'), h.seat('Bob', 'claude'), h.seat('Cy', 'codex')]);
  await h.ice.put(t, ['bob']);
  h.budgets.set('claude', 'This week', 20);
  t.say('Hi');
  await until(() => h.of('cy').length && !t.active());
  assert.deepEqual(iced(t), ['ann', 'bob']);
  h.budgets.set('claude', 'This week', 50);
  assert.deepEqual(iced(t), ['bob']);
  h.budgets.set('claude', 'This week', 20);
  h.budgets.hold(t, ['ann']);
  assert.deepEqual(iced(t), ['ann', 'bob']);
  h.budgets.set('claude', 'This week', 100);
  assert.deepEqual(iced(t), ['bob']);
  assert.deepEqual(h.budgets.caps, {});
  assert.throws(() => h.budgets.set('claude', 'This week', 140), /between 1 and 100/);
  assert.throws(() => h.budgets.set('claude', 'Nothing', 40), /not there/);
});

test('a meter for one family of models holds only those, and one agent can have a line of their own', async () => {
  const h = house(),
    t = h.open('one', [
      h.seat('Ann', 'claude', 'claude-fable-5-2'),
      h.seat('Bob', 'claude', 'claude-opus-5-6'),
      h.seat('Cy', 'codex'),
    ]);
  h.budgets.set('claude', 'This week, Fable', 5);
  assert.equal(h.budgets.hold(t, ['ann', 'bob']), 1);
  assert.deepEqual(iced(t), ['ann']);
  h.budgets.own(t, 'cy', 40);
  assert.equal(t.seat('cy').cap, 40);
  h.budgets.hold(t, ['cy']);
  assert.deepEqual(iced(t), ['ann', 'cy']);
  h.budgets.own(t, 'cy', null);
  assert.deepEqual(iced(t), ['ann']);
  assert.equal(t.seat('cy').cap, undefined);
});

test('a key is counted in dollars, once, over restarts', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'budgets-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'budgets.json'),
    keyed = p => p === 'deepseek';
  let h = house(undefined, { file, keyed });
  h.budgets.paid('deepseek', 's1', 0.5);
  h.budgets.paid('deepseek', 's1', 1.25);
  h.budgets.paid('deepseek', 's1', 1.25);
  h.budgets.paid('deepseek', 's2', 0.25);
  assert.equal(h.budgets.spent('deepseek')[0].spent, 1.5);
  h.budgets.set('deepseek', 'Today', 2);
  h = house(undefined, { file, keyed });
  h.budgets.paid('deepseek', 's1', 1.5);
  assert.equal(h.budgets.spent('deepseek')[1].spent, 1.75);
  assert.equal(h.budgets.full('deepseek'), null);
  const one = h.open('one', [h.seat('Ann', 'deepseek')]);
  h.budgets.paid('deepseek', 's1', 2);
  h.budgets.hold(one, ['ann']);
  assert.deepEqual(iced(one), ['ann']);
  h.clock.at = 25 * HOUR;
  h.budgets.look();
  assert.deepEqual(iced(one), []);
});

test('the meter is asked more often near the line, only while somebody spends; one that stays dark holds them too', async () => {
  let go;
  const h = house(
      () =>
        new Promise(r => {
          go = () => r('PASS');
        }),
    ),
    t = h.open('one', [h.seat('Ann', 'claude')]);
  h.budgets.set('claude', 'This week', 80);
  h.budgets.watch();
  assert.deepEqual(h.asked, []);
  t.say('Go');
  await until(() => go);
  h.budgets.watch();
  assert.deepEqual(h.asked.pop(), ['claude', 3 * 60_000]);
  h.usage.claude.limits[1].used = 72;
  h.budgets.watch();
  assert.deepEqual(h.asked.pop(), ['claude', 60_000]);
  h.dark.claude = Date.now();
  assert.equal(h.budgets.full('claude'), null);
  h.clock.at = HOUR;
  h.budgets.look();
  assert.deepEqual(iced(t), ['ann']);
  assert.match(cold(t.seat('ann').ice, 0), /cannot be read/);
  go();
  await until(() => !t.active());
  delete h.dark.claude;
  h.budgets.look();
  assert.deepEqual(iced(t), []);
  h.budgets.set('claude', 'This week', null);
});

const GO =
  'Internal error: OpenCode Go 5 hour usage limit reached. Switch to a free model, or turn on Extra Usage on the Go page in OpenCode Console to keep going.';
test('whoever runs out of usage goes on ice by themselves, says why, and is back when there is some again', async () => {
  let empty = true;
  const h = house(s => {
      if (empty && s.provider === 'claude') throw new Error("You've hit your weekly limit · resets Jan 9 at 5pm");
      return 'PASS';
    }),
    t = h.open('one', [h.seat('Ann', 'claude'), h.seat('Bob', 'codex')]),
    b = h.open('two', [h.seat('Cy', 'claude', 'other'), h.seat('Di', 'codex')]);
  h.usage.claude.limits[1].used = 100;
  t.say('Hello all');
  await until(() => t.seat('ann').ice && !t.active());
  assert.equal(h.of('ann').length, 1); // not tried three times
  assert.equal(t.run.get('ann').error ?? null, null);
  assert.equal(t.seat('ann').ice.until, h.usage.claude.limits[1].resets);
  assert.match(cold(t.seat('ann').ice, Date.now()), /^on ice: out of Claude usage until/);
  assert.match(iceSays(t.seat('ann').ice), /^out of Claude usage, back /);
  assert.deepEqual(iced(t), ['ann']);
  assert.ok(h.asked.some(([p, ms]) => p === 'claude' && ms === 0));
  // The full meter is for every model of theirs: nobody else has to run into it first.
  b.say('And you?');
  await until(() => iced(b).length && !b.active());
  assert.equal(h.of('cy').length, 0);
  assert.equal(h.budgets.view(h.usage).claude.held.label, 'out');
  empty = false;
  h.usage.claude.limits[1].used = 0;
  h.budgets.look();
  assert.deepEqual([iced(t), iced(b)], [[], []]);
  await until(() => h.of('ann').length === 2 && h.of('cy').length);
  assert.match(h.of('ann')[1].p, /no Claude usage left/);
  assert.match(h.of('ann')[1].p, /Hello all/);
});

test('only those who share what is used up go; without a time it is tried again after an hour, or when the user says so', async () => {
  let empty = true;
  const h = house(s => {
      if (empty && s.model.startsWith('opencode-go/')) throw new Error(GO);
      return 'PASS';
    }),
    t = h.open('one', [
      h.seat('Ann', 'opencode', 'opencode-go/x'),
      h.seat('Bob', 'opencode', 'opencode/free'),
      h.seat('Cy', 'opencode', 'opencode-go/y'),
    ]);
  t.say('Hello all');
  await until(() => iced(t).length === 2 && !t.active());
  assert.deepEqual(iced(t), ['ann', 'cy']);
  const left = Date.parse(t.seat('ann').ice.until) - Date.now();
  assert.ok(left > 58 * 60_000 && left <= HOUR);
  h.ice.back(t, ['ann']);
  await until(() => h.of('ann').length === 2 && t.seat('ann').ice);
  empty = false;
  h.clock.at = 2 * HOUR;
  h.budgets.look();
  h.ice.look();
  await until(() => !iced(t).length && h.of('ann').length === 3);
});

test('what providers say when nothing is left, and what is something else', () => {
  const now = new Date(2026, 9, 5, 12, 0).getTime(),
    back = s => saidBack(s, now);
  for (const s of [
    GO,
    "You've hit your limit · resets 3am (Europe/London)",
    "You've hit your usage limit. Upgrade to Pro or try again in 4 days 2 hours 5 minutes.",
    'Claude AI usage limit reached|1791234000',
    'Insufficient Balance',
    'You exceeded your current quota, please check your plan',
    "You've reached your usage limit for this billing cycle",
  ])
    assert.ok(ranOut(s), s);
  for (const s of [
    'Server is temporarily limiting requests (not your usage limit)',
    '429 too many requests',
    'context limit reached',
    'not signed in',
    'overloaded',
  ])
    assert.ok(!ranOut(s), s);
  assert.equal(back('resets 3am (Europe/London)'), new Date(2026, 9, 6, 3).getTime());
  assert.equal(back('try again at 3:05 PM.'), new Date(2026, 9, 5, 15, 5).getTime());
  assert.equal(back('try again in 4 days 2 hours 5 minutes.'), now + (98 * 60 + 5) * 60_000);
  assert.equal(back('resets Oct 14 at 5pm'), new Date(2026, 9, 14, 17).getTime());
  assert.equal(back('usage limit reached|1791234000'), 1791234000000);
  assert.equal(back(GO), null);
});

test('OpenCode says it in its own way', () => {
  const said =
      'Internal error: OpenCode Go is active. Switch to an OpenCode Go model to keep going. Try again in 74 minutes.',
    now = Date.parse('2027-01-01T08:50:00Z');
  assert.ok(ranOut(said));
  assert.equal(saidBack(said, now), now + 74 * 60_000);
});
