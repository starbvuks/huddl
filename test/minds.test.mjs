// Huddl goes down and comes back, and everyone goes on where they were.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Going } from '../src/going.mjs';
import { Minds } from '../src/minds.mjs';
import { Thread } from '../src/thread.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms)),
  person = (name, provider = 'claude') => ({ id: name.toLowerCase(), name, provider, model: 'm' });
let sessions = 0;
function open(events, reply, meta = {}, rules = '') {
  const log = [];
  const t = new Thread({
    id: 'abc',
    events: [...events],
    defaults: { seats: [person('Ann'), person('Bob', 'codex')], depth: 1, ...meta },
    settleMs: 5,
    graceMs: 20,
    againMs: 1,
    save: (_, e) => events.push(JSON.parse(JSON.stringify(e))),
    emit: () => {},
    agentFor: (seat, words) => {
      const brief = words + rules,
        a = {
          seat: { ...seat },
          brief,
          session: null,
          get fresh() {
            return !a.session;
          },
          become: () => true,
          reset() {
            a.session = null;
          },
          abort() {
            a.stop?.(new Error('stopped'));
          },
          turn(prompt) {
            a.session ??= `s${++sessions}`;
            log.push({ id: seat.id, prompt, session: a.session, anew: !!a.anew });
            a.told = a.brief;
            a.anew = false;
            return new Promise((ok, no) => {
              a.stop = no;
              Promise.resolve(reply(seat.id, prompt)).then(ok, no);
            });
          },
        };
      return a;
    },
  });
  const calm = async () => {
    for (let i = 0, n = 0; i < 400 && n < 6; i++) {
      await wait(5);
      n = t.summary().busy ? 0 : n + 1;
    }
  };
  return { t, log, calm };
}
const never = () => new Promise(() => {});
function files(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'minds-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return {
    minds: x => new Minds({ file: path.join(dir, 'minds.json'), threads: new Map([[x.id, x]]) }),
    going: x => new Going({ file: path.join(dir, 'going.json'), threads: new Map([[x.id, x]]), mac: false }),
  };
}

test('after a restart everyone goes on in their own conversation and hears only what is new', async t => {
  const f = files(t),
    events = [],
    one = open(events, id => `hello from ${id}`);
  one.t.say('The word is marmalade');
  await one.calm();
  f.minds(one.t).close();
  const two = open(events, id => `again from ${id}`);
  assert.equal(f.minds(two.t).restore(), 2);
  two.t.say('What now?');
  await two.calm();
  for (const id of ['ann', 'bob']) {
    const was = one.log.find(l => l.id === id).session,
      p = two.log.find(l => l.id === id);
    assert.equal(p.session, was);
    assert.match(p.prompt, /What now\?/);
    assert.doesNotMatch(p.prompt, /marmalade|The room so far/);
  }
});

test('how Huddl works now is told after an update, also to who sat still through several', async t => {
  const f = files(t),
    events = [],
    one = open(events, () => 'hello');
  one.t.say('Hi');
  await one.calm();
  f.minds(one.t).close();
  // Two updates with nobody saying anything: the first brings new rules, the second none.
  for (let i = 0; i < 2; i++) {
    const idle = open(events, () => 'x', {}, 'NEW RULES'),
      m = f.minds(idle.t);
    assert.equal(m.restore(), 2);
    m.close();
  }
  const two = open(events, () => 'hello again', {}, 'NEW RULES');
  f.minds(two.t).restore();
  two.t.say('And now?');
  await two.calm();
  for (const id of ['ann', 'bob']) assert.equal(two.log.find(l => l.id === id).anew, true);
  f.minds(two.t).close();
  const three = open(events, () => 'still here', {}, 'NEW RULES');
  f.minds(three.t).restore();
  three.t.say('Once more');
  await three.calm();
  for (const id of ['ann', 'bob']) assert.equal(three.log.find(l => l.id === id).anew, false, 'once is enough');
});

for (const [what, meta] of [
  ['a plain chat', {}],
  ['a direct message', { side: 'main', dm: 'x', seats: [person('Ann')] }],
])
  test(`an answer that was cut off by an update is finished after it: ${what}`, async t => {
    const f = files(t),
      events = [],
      one = open(events, never, meta);
    one.t.say('@Ann how deep is the harbour?');
    await wait(30);
    const g = f.going(one.t);
    g.close();
    f.minds(one.t).close();
    one.t.halt();
    const two = open(events, id => `It is nine metres, says ${id}`, meta);
    f.minds(two.t).restore();
    assert.deepEqual(f.going(two.t).back(), ['abc']);
    await two.calm();
    const p = two.log.find(l => l.id === 'ann');
    assert.match(p.prompt, /how deep is the harbour/);
    assert.match(p.prompt, /went down for an update|was restarted/);
    assert.ok(two.t.messages.some(m => m.from === 'ann' && /nine metres/.test(m.text)));
  });

test('who ended their step for the update is called again too, and nobody the user stopped', async t => {
  const f = files(t),
    events = [];
  let end;
  const one = open(events, id => (id === 'ann' ? new Promise(r => (end = r)) : 'ok'));
  one.t.say('@Ann do it');
  await wait(30);
  one.t.breathe();
  end('PASS');
  await wait(30);
  f.going(one.t).close();
  assert.deepEqual(f.going(open(events, () => 'done').t).back(), ['abc']);
  const two = open(events, never);
  two.t.say('@Ann more');
  await wait(30);
  two.t.stop();
  f.going(two.t).close();
  assert.deepEqual(f.going(open(events, () => 'x').t).back(), []);
});

test('what agents run gives way to the person at the computer', { skip: process.platform === 'win32' }, async () => {
  const { WORK, start, yields } = await import('../src/platform.mjs'),
    c = yields(start('sh', ['-c', 'sleep 0.3; ps -o nice= -p $$'], { stdio: ['ignore', 'pipe', 'ignore'] }), WORK);
  let out = '';
  c.stdout.on('data', d => (out += d));
  await new Promise(r => c.on('close', r));
  assert.ok(+out.trim() >= WORK, out);
});
