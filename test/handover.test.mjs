// A person changes, and the room goes on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ASK } from '../src/handover.mjs';
import { Thread } from '../src/thread.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms)),
  asks = p => p === ASK(500) || p.startsWith('That was too short'),
  person = (name, more = {}) => ({ id: name.toLowerCase(), name, provider: 'claude', model: 'opus', ...more });
function room(reply, more = {}) {
  const log = [],
    made = [];
  const t = new Thread({
    id: 't',
    events: [],
    defaults: { seats: [person('Ann'), person('Bob'), person('Cy')], depth: 1 },
    settleMs: 5,
    graceMs: 20,
    againMs: 1,
    save: () => {},
    emit: () => {},
    agentFor: (seat, brief) => {
      const a = {
        seat: { ...seat },
        brief,
        fresh: true,
        resets: 0,
        aborts: 0,
        become(s, text) {
          a.became = [...(a.became ?? []), s.model];
          Object.assign(a.seat, { model: s.model, name: s.name });
          a.brief = text;
          return true;
        },
        reset() {
          a.fresh = true;
          a.resets++;
        },
        abort() {
          a.aborts++;
          a.stop?.(new Error('stopped'));
        },
        turn(prompt) {
          a.fresh = false;
          log.push({ id: seat.id, on: seat.provider, prompt });
          return new Promise((ok, no) => {
            a.stop = no;
            Promise.resolve(reply({ id: seat.id, on: seat.provider, prompt })).then(ok, no);
          });
        },
      };
      made.push(a);
      return a;
    },
    ...more,
  });
  const calm = async () => {
    for (let i = 0, n = 0; i < 400 && n < 6; i++) {
      await wait(5);
      n = t.summary().busy || [...t.run.values()].some(r => r.handing) ? 0 : n + 1;
    }
  };
  const swap = (id, to) => t.edit({ seats: t.meta.seats.map(s => (s.id === id ? { ...s, ...to } : s)) });
  return { t, log, made, calm, swap };
}
const KIMI = { provider: 'kimi', model: 'k3' };

test('one person changes model, and nobody else is stopped or forgets anything', async () => {
  const r = room(async ({ id }) => {
    await wait(id === 'bob' ? 60 : 1);
    return `hello from ${id}`;
  });
  r.t.say('Hi all');
  await wait(15);
  const others = ['bob', 'cy'].map(id => r.t.run.get(id).agent);
  r.swap('ann', KIMI);
  await r.calm();
  assert.deepEqual(
    ['bob', 'cy'].map(id => r.t.run.get(id).agent),
    others,
  );
  assert.ok(others.every(a => !a.aborts && !a.resets));
  assert.ok(r.t.messages.some(m => m.from === 'bob' && m.text === 'hello from bob' && !m.cut));
});

test('the new one gets what the old one never said, once, and is asked to go on', async () => {
  const r = room(({ on, prompt }) => (asks(prompt) ? 'The switch is in lamp.c, line 40.' : `I am ${on}`));
  r.t.say('@Ann find the switch');
  await r.calm();
  r.swap('ann', KIMI);
  await r.calm();
  r.t.say('@Ann where is it?');
  await r.calm();
  const mine = r.log.filter(l => l.on === 'kimi').map(l => l.prompt);
  assert.match(mine[0], /taken this seat over from opus/);
  assert.match(mine[0], /The switch is in lamp\.c, line 40\./);
  assert.match(mine[0], /You \(when opus had your seat\)/);
  assert.equal(r.t.acts.filter(a => a.kind === 'seat').length, 1);
  assert.match(r.t.acts.find(a => a.kind === 'seat').detail, /lamp\.c/);
  r.t.say('@Ann and now?');
  await r.calm();
  assert.doesNotMatch(r.log.findLast(l => l.on === 'kimi').prompt, /taken this seat over/);
});

test('changing back finds the old one as it was, with only what it missed', async () => {
  const r = room(({ on, prompt }) => (asks(prompt) ? `These words were left by ${on}` : `I am ${on}`));
  r.t.say('@Ann the word is marmalade');
  await r.calm();
  const first = r.t.run.get('ann').agent;
  r.swap('ann', KIMI);
  await r.calm();
  r.t.say('@Ann the second word is plum');
  await r.calm();
  r.swap('ann', { provider: 'claude', model: 'opus' });
  await r.calm();
  r.t.say('@Ann go on');
  await r.calm();
  assert.equal(r.t.run.get('ann').agent, first);
  const since = r.log.slice(r.log.findLastIndex(l => l.on === 'kimi') + 1),
    p = since.find(l => l.id === 'ann' && !asks(l.prompt)).prompt;
  assert.match(p, /You are back in your seat\. k3 had it/);
  assert.match(p, /left by kimi/);
  assert.match(p, /plum/);
  assert.match(p, /I am kimi/); // said under its name while it was away
  assert.doesNotMatch(p, /marmalade/);
});

test('cut off in the middle of its work, the seat goes on with it by itself', async () => {
  let n = 0;
  const r = room(async ({ on, prompt }) => {
    if (asks(prompt)) return 'Half of it is done.';
    if (on === 'claude' && !n++) await wait(5000);
    return `finished on ${on}`;
  });
  r.t.say('@Ann build it');
  await wait(20);
  r.swap('ann', KIMI);
  await r.calm();
  assert.ok(r.t.messages.some(m => m.from === 'ann' && m.text === 'finished on kimi' && m.provider === 'kimi'));
  assert.match(r.log.find(l => l.on === 'kimi').prompt, /Half of it is done/);
});

test('an old one that says nothing holds nobody up, and one out of usage is not asked', async () => {
  const r = room(({ prompt }) => (asks(prompt) ? new Promise(() => {}) : 'ok'), { noteMs: 30 });
  r.t.say('@Ann hi');
  await r.calm();
  r.swap('ann', KIMI);
  await r.calm();
  assert.equal(r.t.run.get('ann').handing, null);
  const s = room(() => 'ok', { spent: p => p === 'claude' });
  s.t.say('@Ann hi');
  await s.calm();
  s.swap('ann', KIMI);
  await s.calm();
  assert.ok(!s.log.some(l => asks(l.prompt)));
});

test('changed twice in a row, what the first one knew still arrives', async () => {
  const r = room(async ({ prompt }) => {
    if (!asks(prompt)) return 'ok';
    await wait(30);
    return 'from the very first';
  });
  r.t.say('@Ann hi');
  await r.calm();
  r.swap('ann', KIMI);
  r.swap('ann', { provider: 'codex', model: 'gpt' });
  await r.calm();
  r.t.say('@Ann go');
  await r.calm();
  assert.match(r.log.find(l => l.on === 'codex').prompt, /from the very first/);
  assert.ok(!r.log.some(l => l.on === 'kimi'));
});

test('another model of the same provider keeps the conversation', async () => {
  const r = room(() => 'ok');
  r.t.say('@Ann hi');
  await r.calm();
  const a = r.t.run.get('ann').agent;
  r.swap('ann', { model: 'sonnet' });
  assert.equal(r.t.run.get('ann').agent, a);
  assert.deepEqual(a.became, ['sonnet']);
  assert.ok(!a.fresh);
  assert.ok(!r.log.some(l => asks(l.prompt)));
});

test('a new role or name is told to everyone and wipes nobody', async () => {
  const r = room(() => 'ok');
  r.t.say('hi');
  await r.calm();
  const all = [...r.t.run.values()].map(x => x.agent);
  r.swap('bob', { role: 'Design' });
  assert.deepEqual(
    [...r.t.run.values()].map(x => x.agent),
    all,
  );
  assert.ok(all.every(a => !a.fresh));
  r.log.length = 0;
  r.t.say('go on');
  await r.calm();
  assert.match(r.log.find(l => l.id === 'cy').prompt, /Bob's part here is now: Design/);
  assert.match(r.log.find(l => l.id === 'bob').prompt, /Your part here is now: Design/);
});
