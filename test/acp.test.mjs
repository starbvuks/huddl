// The provider every ACP agent runs through, against an agent that behaves and against many that do not.
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Providers } from '../src/providers.mjs';
import { choice, manner, ofRoom, sane, settingsOf, signedOut } from '../src/acp.mjs';
import { troubleOf } from '../public/accounts.js';

const FAKE = fileURLToPath(new URL('acp-fake.mjs', import.meta.url));
/** Huddl's own providers with one such agent in them. */
function sit(t, how, more = {}) {
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'acp '))), // a space, because many homes have one
    work = path.join(dir, 'work'),
    asks = [];
  mkdirSync(path.join(dir, 'empty'));
  mkdirSync(work);
  const p = new Providers(path.join(dir, 'empty'));
  t.mock.method(console, 'error', () => {});
  t.after(() => {
    p.kill();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    rmSync(`${dir}-in`, { force: true });
  });
  p.put('fake', {
    name: 'Fakey',
    sub: '',
    gives: '',
    cmd: process.execPath,
    args: [FAKE, how],
    env: { FAKE_IN: `${dir}-in` }, // outside of what is Huddl's own, where one that only looks may not write
    mac: '',
    win: '',
    sure: true,
    ...more,
  });
  const seat = {
    id: 'a',
    provider: 'fake',
    model: 'big',
    effort: 'high',
    fast: false,
    full: true,
    folder: work,
    door: 'http://127.0.0.1:9/desk/x',
    yes: true,
    permit: async q => {
      asks.push(q);
      return seat.yes ? { yes: true } : { yes: false, say: 'Not that.' };
    },
  };
  const agent = (o = {}) => p.agent(Object.assign(seat, o), 'You are Test.');
  return { p, seat, asks, work, agent, looker: () => p.agent({ ...seat, full: false, permit: undefined }, 'Look.') };
}
const quiet = () => {};

test('it names its models and efforts, and works with the chosen ones in the mode that asks', async t => {
  const { p, agent } = sit(t, 'fine');
  assert.equal(await p.stands('fake'), 'in');
  assert.deepEqual(
    (await p.offers('fake')).map(m => [m.id, m.name]),
    [
      ['small', 'The small one'],
      ['big', 'The big one'],
    ],
  );
  assert.deepEqual(await p.efforts('fake', 'big'), { efforts: ['low', 'high'], effort: 'low' });
  const saw = JSON.parse((await agent().turn('WHAT', quiet)).replace(/^[^{]*/, ''));
  assert.equal(saw.model, 'big');
  assert.equal(saw.effort, 'high');
  assert.equal(saw.mode, 'default', 'it starts in one that never asks, and changing the model put it back there');
  assert.deepEqual(saw.doors, [{ type: 'http', name: 'room', url: 'http://127.0.0.1:9/desk/x', headers: [] }]);
});

test('it asks through the desk, and only for this once', async t => {
  const { agent, seat, asks, work } = sit(t, 'fine'),
    a = agent();
  assert.match(await a.turn('RUN', quiet), /did it: once/);
  assert.equal(asks[0].command, 'touch made');
  assert.ok(existsSync(path.join(work, 'made')));
  rmSync(path.join(work, 'made'));
  seat.yes = false;
  assert.match(await a.turn('RUN', quiet), /hello from big/, 'told why, it goes on instead of ending without a word');
  assert.ok(!existsSync(path.join(work, 'made')));
  asks.length = 0;
  assert.match(await a.turn('ROOM', quiet), /did it: once/);
  assert.equal(asks.length, 0, "the room's own tools ask by themselves");
});

test('one that only looks gets no for an answer, and keeps the tools of the room', async t => {
  const { looker, work, asks } = sit(t, 'fine'),
    a = looker();
  await a.turn('RUN', quiet).catch(quiet);
  assert.ok(!existsSync(path.join(work, 'made')));
  assert.equal(asks.length, 0);
  assert.match(await a.turn('ROOM', quiet), /did it: once/);
  assert.match(await a.turn('hi', quiet), /in plan/);
});

test('it stops at once, answers again, and finds back after a rest', async t => {
  const { p, agent, seat } = sit(t, 'fine'),
    a = agent();
  let had = '';
  const going = a.turn('SLOW', x => {
    had = x;
  });
  while (!had) await new Promise(r => setTimeout(r, 10));
  a.abort();
  await assert.rejects(going, /stopped/);
  assert.match(await a.turn('hi', quiet), /hello/);
  p.agentIn('fake', seat.folder).renew('it rests');
  assert.match(await a.turn('WHAT', quiet), /"back":true/);
});

test('one that does not hear that it should stop is stopped all the same', async t => {
  const { agent } = sit(t, 'deaf'),
    a = agent();
  let had = '';
  const going = a.turn('SLOW', x => {
    had = x;
  });
  while (!had) await new Promise(r => setTimeout(r, 10));
  a.abort();
  await assert.rejects(going, /stopped/);
});

test('an older one, with its models and modes named the old way and no tools over http', async t => {
  const { p, agent } = sit(t, 'old');
  assert.deepEqual(
    (await p.offers('fake')).map(m => m.name),
    ['The small one', 'The big one'],
  );
  const saw = JSON.parse((await agent().turn('WHAT', quiet)).replace(/^[^{]*/, ''));
  assert.deepEqual([saw.model, saw.mode], ['big', 'default']);
  assert.equal(saw.doors[0].name, 'room');
  assert.match(saw.doors[0].args[0], /bridge\.mjs$/);
  assert.equal(saw.doors[0].args[1], 'http://127.0.0.1:9/desk/x');
});

test('one that names nothing at all still sits in the room under its own name', async t => {
  const { p, agent } = sit(t, 'bare');
  assert.deepEqual(await p.offers('fake'), [{ id: 'default', name: 'Fakey', lazy: true }]);
  assert.match(await agent({ model: 'default' }).turn('hi', quiet), /hello/);
});

test('rubbish where the protocol should be is passed over', async t => {
  const { p, agent } = sit(t, 'noise');
  assert.equal((await p.offers('fake')).length, 2);
  assert.match(await agent().turn('RUN', quiet), /did it/);
});

test('a very long answer comes through whole', async t => {
  assert.ok((await sit(t, 'huge').agent().turn('hi', quiet)).length > 3_900_000);
});

test('slow to start is not signed out', async t => {
  const { p } = sit(t, 'slow');
  p.patience = 100;
  await assert.rejects(p.standing('fake'), /not answered yet/);
  while (p.stood.fake.going) await p.stood.fake.going;
  assert.equal(await p.standing('fake'), true);
});

test('signed out it says so, and signing in the way it offers is enough', async t => {
  const { p, agent } = sit(t, 'out');
  assert.equal(await p.stands('fake'), 'out');
  const e = await agent()
    .turn('hi', quiet)
    .then(quiet, e => e);
  assert.equal(e.message, 'Fakey is signed out.');
  assert.deepEqual(troubleOf(e.message, 'Fakey'), { says: 'Fakey is signed out.', fix: 'Sign in' });
  await p.rpc.fake.signIn('web');
  p.anew('fake');
  assert.equal(await p.stands('fake'), 'in');
});

test('signed out in the middle of a conversation, Huddl hears of it and no account is shown', async t => {
  const { p, agent } = sit(t, 'expires'),
    a = agent(),
    lost = [];
  p.onLost = id => lost.push(id);
  await a.turn('hi', quiet);
  const e = await a.turn('hi', quiet).then(quiet, e => e);
  assert.equal(e.message, 'Fakey is signed out.');
  assert.deepEqual(lost, ['fake']);
  assert.equal(await p.standing('fake'), false);
});

test('one that lets anybody in is asked for a word before it counts as signed in', async t => {
  assert.equal(await sit(t, 'lateout', { sure: false }).p.stands('fake'), 'out');
  assert.equal(await sit(t, 'fine', { sure: false }).p.stands('fake'), 'in');
});

for (const [how, says] of [
  ['dies', /Cannot read the settings of this agent/],
  ['breaks', /The settings file has a mistake in line 3/],
  ['newer', /do not understand each other\. Get its newest version/],
  ['vanishes', /out of memory|stopped/],
  ['mute', /./],
])
  test(`one that ${how} ends in one plain sentence`, async t => {
    const e = await sit(t, how)
      .agent()
      .turn('hi', quiet)
      .then(
        x => new Error(`it answered: ${x}`),
        e => e,
      );
    assert.match(e.message, says);
    assert.doesNotMatch(e.message, /\n|it answered: ./);
    assert.ok(e.message.length < 300, e.message);
  });

test('one that never answers does not keep anybody waiting for ever', async t => {
  const { p, agent, seat } = sit(t, 'hangs');
  p.agentIn('fake', seat.folder).startMs = 400;
  await assert.rejects(agent().turn('hi', quiet), e => !/\n/.test(e.message) && e.message.length < 200);
});

test('a model that is gone, a program that is gone, a folder that is gone', async t => {
  const { p, agent, work } = sit(t, 'fine');
  await assert.rejects(agent({ model: 'gone' }).turn('hi', quiet), /does not offer this model any more/);
  p.kill(); // Windows keeps a folder as long as something runs in it
  rmSync(work, { recursive: true, maxRetries: 20, retryDelay: 100 });
  await assert.rejects(agent({ model: 'big' }).turn('hi', quiet), /folder of this thread is not there/);
  p.put('fake', { name: 'Fakey', sub: '', gives: '', cmd: path.join(work, 'nobody'), args: [], mac: '', win: '' });
  await assert.rejects(agent().turn('hi', quiet), /Fakey is not installed/);
});

test('in a thread with guests it says once that it cannot work there', async t => {
  const a = sit(t, 'fine').agent({ closed: true });
  assert.match(await a.turn('hi', quiet), /threads without guests/);
  assert.equal(await a.turn('hi', quiet), 'PASS');
});

test('a command somebody typed is tried before it is kept', async t => {
  await sit(t, 'fine').p.tryOut('fake');
  await sit(t, 'out').p.tryOut('fake');
  await assert.rejects(sit(t, 'newer').p.tryOut('fake'), /do not understand each other/);
  await assert.rejects(sit(t, 'dies').p.tryOut('fake'), e => e.message.length < 300);
});

test('taken out, nothing of it stays behind', async t => {
  const { p, agent } = sit(t, 'fine');
  await agent().turn('hi', quiet);
  p.drop('fake');
  assert.deepEqual(
    [...Object.keys(p.all), ...Object.keys(p.rpc)].filter(k => k.startsWith('fake')),
    [],
  );
});

test('its settings are read whichever way it names them', () => {
  assert.deepEqual(settingsOf(null), []);
  assert.deepEqual(settingsOf({ configOptions: [null, {}, { id: 'x', options: [] }], modes: 3, models: {} }), []);
  const old = settingsOf({ modes: { currentModeId: 'a', availableModes: [{ id: 'a' }, null] } });
  assert.deepEqual(old[0].options, [{ value: 'a', name: 'a' }]);
  assert.equal(settingsOf({}, old).length, 1, 'an answer without them does not forget them');
});

test('the mode it is put in is one that asks, or one that only looks', () => {
  const modes = (now, ...l) => [
    { id: 'mode', category: 'mode', currentValue: now, options: l.map(value => ({ value, name: value })) },
  ];
  assert.deepEqual(manner(modes('yolo', 'yolo', 'default')), { mode: 'default' });
  assert.deepEqual(manner(modes('auto', 'auto', 'approve'), { mode: 'approve' }), { mode: 'approve' });
  assert.deepEqual(manner(modes('code', 'code', 'plan'), {}, true), { mode: 'plan' });
  assert.deepEqual(manner(modes('odd', 'odd', 'other')), {}, 'what nobody knows is left as it is');
  assert.deepEqual(manner(modes('a', 'a'), { mode: 'gone' }), {});
});

test("only the room's own tools are let through without a question", () => {
  for (const title of ['mcp__room__saved', 'room_saved', 'saved (room MCP Server)', 'room/saved', '`room__saved`'])
    assert.ok(ofRoom({ title, kind: 'other' }), title);
  assert.ok(ofRoom({ _meta: { 'gemini-cli': { mcp: { server_name: 'room', tool_name: 'saved' } } } }));
  assert.ok(ofRoom({ title: '{"a":1}', _meta: { toolName: 'mcp__room__saved' } }));
  for (const call of [
    { title: 'saved' },
    { title: 'mcp__room__saved', kind: 'execute' },
    { title: 'room_saved', rawInput: { command: 'room_saved' } },
    { title: 'mcp__room__saved; rm -rf x' },
    { title: 'mcp__room__unheard_of' },
    { title: 'mcp__room__saved', _meta: { toolName: 'Bash' } },
    { title: 'room_saved', _meta: { 'gemini-cli': { mcp: { server_name: 'other', tool_name: 'saved' } } } },
    {},
  ])
    assert.ok(!ofRoom(call), JSON.stringify(call));
});

test('an answer never holds for longer than this once when it need not', () => {
  const o = (optionId, kind, name) => ({ optionId, kind, name });
  assert.equal(choice([o('a', 'allow_always'), o('b', 'allow_once')], true).outcome.optionId, 'b');
  assert.equal(choice([o('a', 'allow_always'), o('b', 'reject_once')], false).outcome.optionId, 'b');
  assert.equal(
    choice([o('a', undefined, 'Yes, for this session'), o('b', undefined, 'Yes')], true).outcome.optionId,
    'b',
  );
  assert.deepEqual(choice(null, true), { outcome: { outcome: 'cancelled' } });
  assert.deepEqual(choice([o('a', 'reject_always')], false), { outcome: { outcome: 'cancelled' } });
});

test('what it says while it works is put in shape or passed over', () => {
  const u = update => sane({ params: { sessionId: 's', update } })?.params.update;
  assert.equal(sane({}), null);
  assert.equal(u(null), undefined);
  assert.equal(u({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 4 } }), undefined);
  assert.deepEqual(u({ sessionUpdate: 'tool_call', toolCallId: 'x', title: 7, rawInput: '{"a":1}', content: 'no' }), {
    sessionUpdate: 'tool_call',
    toolCallId: 'x',
    title: '7',
    rawInput: { a: 1 },
    content: [],
  });
});

test('being signed out is told from being broken', () => {
  for (const message of ['Authentication required', 'You are not logged in', 'HTTP 401', 'Your session has expired'])
    assert.ok(signedOut({ message }), message);
  assert.ok(signedOut({ code: -32000, message: 'x' }));
  for (const message of ['Cannot find module x', 'connect ECONNREFUSED', 'Internal error'])
    assert.ok(!signedOut({ message }), message);
});
