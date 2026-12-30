import test from 'node:test';
import assert from 'node:assert/strict';
import { Later, nextOf, says } from '../src/later.mjs';
const at = s => new Date(s).getTime(),
  MIN = 60_000;
function room(over = {}) {
  const t = {
    id: '12345678-x',
    awayMs: 3_600_000,
    touched: 0,
    said: [],
    told: [],
    busy: false,
    off: false,
    meta: {
      seats: [
        { id: 'ann', name: 'Ann' },
        { id: 'bob', name: 'Bob' },
      ],
    },
    commit(e) {
      const { t: _, ...p } = e;
      Object.assign(this.meta, p);
    },
    send() {},
    seat(id) {
      return this.meta.seats.find(s => s.id === id);
    },
    stopped() {
      return this.off;
    },
    talking() {
      return this.busy;
    },
    say(text, _a, _b, _c, o) {
      this.said.push([text, o.planned]);
      this.touched = clock.now;
    },
    whisper(id, text) {
      this.told.push([id, text]);
    },
    ...over,
  };
  const clock = { now: at('2026-12-28T10:00') },
    later = new Later({ threads: new Map([[t.id, t]]), now: () => clock.now });
  return {
    t,
    later,
    clock,
    go: ms => {
      clock.now += ms;
      later.look();
    },
  };
}
test('times are read the way people write them, by the calendar', () => {
  const mon = at('2026-12-28T10:00');
  assert.equal(nextOf('30m', mon), mon + 30 * MIN);
  assert.equal(nextOf('day 09:00', mon), at('2026-12-29T09:00'));
  assert.equal(nextOf('day 11:30', mon), at('2026-12-28T11:30'));
  assert.equal(nextOf('weekdays 09:00', at('2027-01-01T10:00')), at('2027-01-04T09:00'));
  assert.equal(nextOf('mon,thu 9:00', mon), at('2026-12-31T09:00'));
  assert.equal(nextOf('mon 09:00', mon), at('2027-01-04T09:00'));
  for (const bad of ['', 'soon', 'day 25:00', 'fooday 09:00', '0m', 'day']) assert.equal(nextOf(bad, mon), 0, bad);
  assert.equal(says('mon,thu 09:00'), 'Every Monday and Thursday at 09:00');
  assert.equal(says('1h'), 'Every hour');
  assert.equal(says('90m'), 'Every 90 minutes');
  assert.equal(says('weekdays 9:05'), 'Weekdays at 09:05');
});
test("what the user plans is said once, to whom it was meant, and not in the middle of someone's turn", () => {
  const { t, later, go } = room();
  later.add(t, 'user', { text: 'Look at the numbers', in: '20m', who: 'bob' });
  go(19 * MIN);
  assert.equal(t.said.length, 0);
  t.busy = true;
  go(2 * MIN);
  assert.equal(t.said.length, 0);
  t.busy = false;
  go(MIN);
  go(MIN);
  assert.deepEqual(t.said, [['@Bob Look at the numbers', true]]);
  assert.equal(t.meta.later.length, 0);
});
test('something that repeats happens once after a long night, then keeps its hour', () => {
  const { t, later, clock, go } = room();
  later.add(t, 'user', { text: 'Check it', every: '1h' });
  go(5 * 60 * MIN);
  assert.equal(t.said.length, 1);
  assert.equal(t.meta.later[0].next, clock.now + 60 * MIN);
  go(60 * MIN);
  assert.equal(t.said.length, 2);
  assert.ok(clock.now - t.touched >= 45 * MIN, 'they do not talk on for an hour with nobody there');
});
test('nothing starts in a thread the user stopped, and what is far too late waits for the user', () => {
  const { t, later, go } = room();
  const p = later.add(t, 'user', { text: 'Send it', at: '2026-12-28 11:00' });
  t.off = true;
  go(2 * 60 * MIN);
  assert.equal(t.said.length, 0);
  go(20 * 60 * MIN);
  t.off = false;
  go(MIN);
  go(MIN);
  assert.equal(t.said.length, 0);
  assert.equal(t.meta.later[0].missed, true);
  later.now_(t, p.id);
  assert.equal(t.said.length, 1);
  assert.equal(t.meta.later.length, 0);
});
test('someone here plans for themselves, is woken alone, and cannot take off what the user planned', () => {
  const { t, later, go } = room(),
    said = later.tool(t, 'ann', { action: 'add', text: 'Did the build end well?', every: '30m' });
  assert.match(said, /Every 30 minutes/);
  const mine = later.add(t, 'user', { text: 'x', in: '9h' });
  go(31 * MIN);
  assert.equal(t.said.length, 0);
  assert.equal(t.told.length, 1);
  assert.equal(t.told[0][0], 'ann');
  assert.match(t.told[0][1], /Did the build end well/);
  assert.throws(() => later.tool(t, 'ann', { action: 'drop', id: mine.id }), /Only they/);
  later.tool(t, 'ann', { action: 'drop', id: t.meta.later[0].id });
  assert.equal(t.meta.later.length, 1);
  for (const a of [
    { text: '', in: '1h' },
    { text: 'x' },
    { text: 'x', in: '1h', every: '1h' },
    { text: 'x', at: '2020-01-01 09:00' },
    { text: 'x', in: 'soon' },
  ])
    assert.throws(() => later.add(t, 'user', a), JSON.stringify(a));
  t.meta.seats = [];
  later.add(t, 'user', { text: 'y', in: '1h' });
  assert.match(later.list(t), /planned by the user/);
});
test("how full someone's memory is comes from their own app, and starting fresh empties it", async () => {
  const { Thread } = await import('../src/thread.mjs');
  let load = { used: 50_000, size: 200_000 },
    resets = 0;
  const t = new Thread({
    id: 'x'.repeat(12),
    defaults: { title: 'T', seats: [{ id: 'ann', name: 'Ann', provider: 'a', model: 'm' }], depth: 0, mode: 'open' },
    agentFor: () => ({
      get fresh() {
        return !load;
      },
      get load() {
        return load;
      },
      reset() {
        load = null;
        resets++;
      },
      abort() {},
      async turn() {
        return 'PASS';
      },
    }),
    emit() {},
    save() {},
  });
  assert.deepEqual(t.view('ann').load, { used: 50_000, size: 200_000 });
  assert.equal(t.anew('ann'), true);
  assert.equal(resets, 1);
  assert.equal(t.view('ann').load, null);
  t.run.get('ann').busy = true;
  assert.equal(t.anew('ann'), false);
  t.halt();
});
test('why an installer stopped is the line that says it, not where in the script it was', async () => {
  const { reason } = await import('../src/setup.mjs');
  assert.equal(
    reason(
      '==> Downloading\r\n\r\nDownloaded package did not contain the lay\r\nout.\r\n\r\nAt line:1114 char:21\r\n+  throw\r\n+ ~~~\r\n',
    ),
    'Downloaded package did not contain the layout.',
  );
  assert.equal(reason('curl: (6) Could not resolve host\n'), 'curl: (6) Could not resolve host');
  assert.equal(reason('codex was not found\n'), 'codex was not found');
  assert.equal(reason('At line:1 char:2\n+ x'), 'It stopped before it was done');
});
