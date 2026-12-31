// Codex ends at once over anything it does not know. Then what it does not know is left out, and if that does not help, people read why.
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { Providers, whyNot } from '../src/providers.mjs';
import { Setup } from '../src/setup.mjs';
import { stateOf } from '../public/accounts.js';

// Says no the way the real one does, in the same words (0.180.0).
const FAKE = `#!${process.execPath}
const fs = require('fs'), a = process.argv.slice(2), has = JSON.parse(process.env.FAKE_CODEX);
fs.appendFileSync(process.env.CODEX_LOG, JSON.stringify(a) + '\\n');
const no = t => { console.error(t); process.exit(1); };
for (let i = 0; i < a.length; i++) if (a[i] === '--disable' && (has.lacks ?? []).includes(a[i + 1])) no('Error: Unknown feature flag: ' + a[i + 1]);
if (a.includes('mcp')) { if (has.config) no('Error loading configuration: ' + has.config); console.log(JSON.stringify((has.tools ?? []).map(name => ({ name })))); process.exit(); }
if (has.dies) no(has.dies);
const off = a.find(x => x.startsWith('mcp_servers=')) ?? '';
for (const g of has.ghosts ?? []) if (off.includes(JSON.stringify(g))) no('Error: invalid transport\\nin \`mcp_servers.' + g + '\`\\n');
let s = '';
process.stdin.on('data', d => { s += d; let i; while ((i = s.indexOf('\\n')) >= 0) { const m = JSON.parse(s.slice(0, i)); s = s.slice(i + 1);
  if (m.id !== undefined) console.log(JSON.stringify({ id: m.id, result: { data: [{ model: 'gpt-x', displayName: 'GPT-6.3-Astra', supportedReasoningEfforts: [{ reasoningEffort: 'high' }], defaultReasoningEffort: 'high' }] } })); } });
`;
const unix = { skip: process.platform === 'win32' && 'a script cannot stand in for a program there' };
async function ask(t, has, first = _p => {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'codex-start-')),
    log = path.join(dir, 'log'),
    was = { ...process.env };
  mkdirSync(path.join(dir, 'empty'));
  writeFileSync(log, '');
  writeFileSync(path.join(dir, 'codex'), FAKE);
  chmodSync(path.join(dir, 'codex'), 0o755);
  Object.assign(process.env, {
    PATH: `${dir}${path.delimiter}${was.PATH}`,
    CODEX_LOG: log,
    FAKE_CODEX: JSON.stringify(has),
  });
  const p = new Providers(path.join(dir, 'empty'));
  t.mock.method(console, 'error', () => {});
  t.after(() => {
    p.kill();
    process.env.PATH = was.PATH;
    delete process.env.CODEX_LOG;
    delete process.env.FAKE_CODEX;
    rmSync(dir, { recursive: true, force: true });
  });
  first(p);
  const [codex] = await p.catalog([], ['codex']),
    runs = readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .map(l => JSON.parse(l))
      .filter(a => a[0] === 'app-server');
  return { codex, runs, last: runs.at(-1) };
}

test('an older Codex that lacks some parts still names its models', unix, async t => {
  const { codex, runs, last } = await ask(t, { lacks: ['hooks', 'plugins'], tools: ['one'] });
  assert.deepEqual(
    codex.models.map(m => m.name),
    ['GPT-6.3 Astra'],
  );
  assert.equal(runs.length, 1, 'found out while asking for its tools');
  assert.deepEqual(last, ['app-server', '--disable', 'apps', '-c', 'mcp_servers={"one"={enabled=false}}']);
});

test('a tool that only a plugin brings does not keep Codex from starting', unix, async t => {
  const { codex, last } = await ask(t, { tools: ['a.b', 'my tool', 'from-a-plugin'], ghosts: ['from-a-plugin'] });
  assert.equal(codex.models.length, 1);
  assert.equal(last.at(-1), 'mcp_servers={"a.b"={enabled=false},"my tool"={enabled=false}}', 'the others stay off');
});

test('a dozen such tools do not either', unix, async t => {
  const many = Array.from({ length: 12 }, (_, i) => `plug-${i}`);
  const { codex } = await ask(t, { tools: many, ghosts: many });
  assert.equal(codex.models.length, 1);
});

test('when it does not start at all, its own reason is what people read', unix, async t => {
  const { codex, runs } = await ask(t, { dies: 'Error: this version is too old' });
  assert.equal(codex.error, 'this version is too old');
  assert.equal(runs.length, 1, 'nothing to leave out, so no second try');
});

test('started anew in the middle of being asked, as after a sign-in, it is asked again', unix, async t => {
  const { codex, runs } = await ask(t, {}, p => {
    const { start } = p.rpc.codex;
    let once = true;
    p.rpc.codex.start = function () {
      const up = start.call(this);
      if (once) setTimeout(() => p.renew(), 60);
      once = false;
      return up;
    };
  });
  assert.equal(codex.error, undefined);
  assert.equal(codex.models.length, 1);
  assert.ok(runs.length >= 1);
});

test('settings Codex cannot read are named too', unix, async t => {
  assert.match((await ask(t, { config: 'bad value in config.toml' })).codex.error, /bad value in config\.toml/);
});

test('the reason is one line, without colours or whose computer it is', () => {
  const red = `${String.fromCharCode(27)}[31m`;
  assert.equal(whyNot(`noise\n${red}error: cannot open ${os.homedir()}/x\nmore`), 'cannot open ~/x');
  assert.equal(whyNot('Error: invalid transport\nin `mcp_servers.x`\n'), 'invalid transport in `mcp_servers.x`');
  assert.equal(whyNot('WARN nothing'), '');
});

test('signed in but not starting is not called ready', async t => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'mute-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const tool = { name: 'It', cmd: process.platform === 'win32' ? 'reg' : 'sh', signed: async () => true };
  let list = [{ id: 'it', models: [], error: 'too old' }];
  const s = new Setup(dir, () => list, { it: tool });
  const [t1] = await s.status();
  assert.equal(t1.ready, true);
  assert.equal(t1.mute, 'too old');
  assert.deepEqual(stateOf(t1), { id: 'mute', says: 'Does not start' });
  list = [{ id: 'it', models: [{}] }];
  assert.equal(stateOf((await s.status())[0]).id, 'ready');
});
