// The table of agents, those a person has added, and how each is put on a computer and signed in to.
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { AGENTS, Agents, command, installs, toolOf, words } from '../src/agents.mjs';
import { Setup, script } from '../src/setup.mjs';

const each = (name, fn) =>
  test(name, () => {
    for (const [id, a] of Object.entries(AGENTS)) fn(id, a);
  });

each('every agent says what it is, how it starts and how somebody signs in', (id, a) => {
  assert.match(id, /^[a-z]+$/);
  for (const k of ['name', 'sub', 'gives', 'cmd']) assert.ok(a[k]?.length > 1, `${id} has no ${k}`);
  assert.ok(a.ours || a.args.length || /acp/.test(a.cmd), `${id} is not started as an ACP agent`);
  assert.ok(a.login || a.tty || a.via, `${id} does not say how one signs in`);
  assert.ok(!a.tty || a.hint, `${id} opens a window without saying what to do in it`);
  assert.ok(a.out || a.leave, `${id} does not say how one signs out`);
  for (const k of ['name', 'sub', 'gives', 'hint', 'leave', 'note'])
    assert.doesNotMatch(a[k] ?? '', /[—–\n]/, `${id} ${k}`);
});

each('every agent can be put on a Mac, on Linux and on Windows, or says why not', (id, a) => {
  for (const [on, how] of [
    ['a Mac', installs(a, { win: false, linux: false })],
    ['Linux', installs(a, { win: false, linux: true })],
    ['Windows', installs(a, { win: true })],
  ])
    assert.ok(how || a.note, `${id} cannot be put on ${on} and does not say why`);
  for (const url of [a.mac, a.linux, a.win].join(' ').match(/\bhttps?:[^\s'")|]+/g) ?? [])
    assert.match(url, /^https:/, `${id} is fetched without a seal`);
});

each('none of them is told to stop asking', (id, a) => {
  assert.doesNotMatch(
    [...(a.args ?? []), JSON.stringify(a.ask ?? {})].join(' '),
    /yolo|bypass|skip-perm|allow-all|dangerous/i,
    id,
  );
});

each('what is written for the shell can be read by the shell', (id, a) => {
  if (process.platform === 'win32') return;
  for (const [how, line] of Object.entries({
    mac: a.mac,
    linux: a.linux,
    login: a.login,
    byCode: a.byCode,
    tty: a.tty,
    out: a.out,
  }))
    if (line) {
      const r = spawnSync('/bin/bash', ['-n', '-c', line], { encoding: 'utf8' });
      assert.equal(r.status, 0, `${id} ${how}: ${r.stderr}`);
    }
});

test('the whole script of every agent holds together, on all systems', { skip: process.platform === 'win32' }, () => {
  for (const [id, a] of Object.entries(AGENTS)) {
    const t = toolOf(id, a, { rpc: {} }, false);
    const sh = script(id, false, false, t),
      r = spawnSync('/bin/bash', ['-n'], { input: sh, encoding: 'utf8' });
    assert.equal(r.status, 0, `${id}: ${r.stderr}`);
    if (!t.tty && !t.login) continue; // signs in over the protocol, never in a window
    assert.doesNotMatch(sh, /undefined|\[object/, id);
    assert.doesNotMatch(script(id, true, false, toolOf(id, a, { rpc: {} }, true)), /undefined|\[object/, id);
  }
});

test('a command is read as people write it', () => {
  assert.deepEqual(words('a "b c" d\\ e', false), ['a', 'b c', 'd e']);
  assert.deepEqual(words('"C:\\Program Files\\x.exe" acp', true), ['C:\\Program Files\\x.exe', 'acp']);
  assert.deepEqual(words('a ""', false), ['a', '']);
  assert.throws(() => words('a "b'), /not closed/);
  assert.deepEqual(command('A=1 B="x y" agent acp --x=1'), {
    cmd: 'agent',
    args: ['acp', '--x=1'],
    env: { A: '1', B: 'x y' },
  });
  assert.throws(() => command('  '), /Type the command/);
  assert.throws(() => command('A=1'), /Type the command/);
  assert.throws(() => command('agent acp | tee log'), /Only one command/);
  assert.throws(() => command('agent acp && rm x'), /Only one command/);
  assert.equal(
    command('~/bin/x acp').cmd,
    path.join(os.homedir(), 'bin/x').replaceAll('\\', '/').replace(os.homedir().replaceAll('\\', '/'), os.homedir()),
  );
});

const TABLE = { one: AGENTS.goose, two: AGENTS.copilot };
function kept(t, look = cmd => cmd === 'goose' || cmd === 'mine') {
  const data = mkdtempSync(path.join(os.tmpdir(), 'agents-')),
    sat = new Map();
  t.after(() => rmSync(data, { recursive: true, force: true }));
  const open = () =>
    new Agents({ data, look, table: TABLE, put: (id, a) => sat.set(id, a), drop: id => sat.delete(id) }).load();
  return { data, sat, open, file: path.join(data, 'agents.json') };
}
test('nothing is there before somebody adds it, and what they add is there next time', t => {
  const { sat, open, file } = kept(t),
    a = open();
  assert.equal(sat.size, 0);
  assert.deepEqual(
    a.view().map(x => [x.id, x.here, x.added]),
    [
      ['one', true, false],
      ['two', false, false],
    ],
  );
  a.add('one');
  a.add('one');
  a.keep('one', { ok: true, models: [{ id: 'm', name: 'M' }] });
  sat.clear();
  const b = open();
  assert.deepEqual([...sat.keys()], ['one']);
  assert.equal(b.was('one'), true);
  assert.deepEqual(b.models('one'), [{ id: 'm', name: 'M' }]);
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o77, 0, 'a command may have a key in it');
  b.remove('one');
  assert.equal(sat.size, 0);
  assert.equal(open().list.length, 0);
  assert.throws(() => b.add('__proto__'), /no agent with that name/);
});
test('one of their own is kept only when it works', async t => {
  const { sat, open } = kept(t),
    a = open();
  assert.equal(await a.own({ name: ' My  Agent ', line: 'K=v mine acp' }, async () => {}), 'agent-my-agent');
  assert.equal(await a.own({ name: 'My Agent', line: 'mine acp' }, async () => {}), 'agent-my-agent-2');
  assert.equal(await a.own({ name: '智能', line: 'mine' }, async () => {}), 'agent-own');
  assert.deepEqual([sat.get('agent-my-agent').name, sat.get('agent-my-agent').env], ['My Agent', { K: 'v' }]);
  await assert.rejects(
    a.own({ name: 'Bad', line: 'mine x' }, async () => {
      throw new Error('it does not speak');
    }),
    /does not speak/,
  );
  await assert.rejects(
    a.own({ name: 'X', line: 'nowhere acp' }, async () => {}),
    /no program called nowhere/,
  );
  await assert.rejects(
    a.own({ name: 'X', line: 'mine\nrm x' }, async () => {}),
    /too long/,
  );
  assert.equal(open().list.length, 3);
});
test('a broken file of them does not keep Huddl from starting', t => {
  const { open, file } = kept(t);
  for (const s of ['', '{', 'null', '{"a":1}', '[null,4,{"id":"gone"},{"id":7},{"id":"agent-x","line":"\\"open"}]']) {
    writeFileSync(file, s);
    assert.deepEqual(open().list, [], s);
  }
  writeFileSync(file, '[{"id":"one","models":[{"x":1}]},{"id":"gone"}]');
  const a = open();
  assert.equal(a.list.length, 1);
  assert.equal(a.models('one'), null);
  a.add('two');
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).length, 2);
});

test('an agent of their own that signs in through a window gets that command, with everything in it quoted', () => {
  const a = { ...command("K='it is' mine acp"), name: 'Mine', sub: '', gives: '', mac: '', win: '', own: true },
    rpc = { x: { ways: [{ id: 'term', type: 'terminal', args: ['login', "it's"] }] } };
  assert.equal(toolOf('x', a, { rpc }, false).tty, "K='it is' mine acp login 'it'\\''s'");
  assert.equal(toolOf('x', a, { rpc }, true).tty, "$env:K = 'it is'; & 'mine' 'acp' 'login' 'it''s'");
  assert.equal(toolOf('x', a, { rpc }, false).signIn, undefined);
  rpc.x.ways = [
    { id: 'api-key', name: 'API key' },
    { id: 'web', name: 'Browser' },
  ];
  assert.equal(typeof toolOf('x', a, { rpc }, false).signIn, 'function');
  rpc.x.ways = [];
  assert.equal(toolOf('x', a, { rpc }, false).tty, undefined);
});

test('added, it stands among the tools in setup, and taken out it is gone', async t => {
  const data = mkdtempSync(path.join(os.tmpdir(), 'agents-'));
  t.after(() => rmSync(data, { recursive: true, force: true }));
  const s = new Setup(data, () => []),
    before = Object.keys(s.tools).length;
  s.add('goose', { ...toolOf('goose', AGENTS.goose, { rpc: {} }), here: () => true, signed: async () => true });
  const [x] = (await s.status()).filter(x => x.id === 'goose');
  assert.deepEqual([x.name, x.agent, x.own, x.installed, x.ready], ['Goose', true, false, true, true]);
  s.drop('goose');
  assert.equal(Object.keys(s.tools).length, before);
  assert.ok(!(await s.status()).some(x => x.id === 'goose'));
});
