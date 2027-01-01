// A conversation that was brought in opens as a copy, whether its agent may change files or only talk.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { Providers } from '../src/providers.mjs';

const TOP = `#!${process.execPath}
const fs = require('fs'), note = o => fs.appendFileSync(process.env.OPEN_LOG, JSON.stringify(o) + '\\n'), say = o => console.log(JSON.stringify(o));
`,
  CLAUDE = `${TOP}note({ args: process.argv.slice(2) });
process.stdin.on('data', d => { if (process.argv.includes('--input-format') && !String(d).includes('"type":"user"')) return;
  say({ type: 'assistant', session_id: 'copy-1', message: { model: 'm', content: [{ type: 'text', text: 'Teal.' }] } });
  say({ type: 'result', subtype: 'success', session_id: 'copy-1', result: 'Teal.', usage: {}, modelUsage: {} });
});
process.stdin.on('end', () => process.exit());
`,
  CODEX = `${TOP}let n = 0, s = '';
if (!process.argv.includes('app-server')) { console.log('[]'); process.exit(); }
process.stdin.on('data', d => { s += d; let i; while ((i = s.indexOf('\\n')) >= 0) { const m = JSON.parse(s.slice(0, i)); s = s.slice(i + 1); if (m.id === undefined) continue;
  note({ method: m.method, ...m.params }); say({ id: m.id, result: { thread: { id: 'th-' + ++n }, data: [] } }); } });
`;
const unix = { skip: process.platform === 'win32' && 'a script cannot stand in for a program there' };
const stage = t => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'bringin-open-')),
    cwd = path.join(dir, 'empty'),
    log = path.join(dir, 'log'),
    was = { PATH: process.env.PATH, OPEN_LOG: process.env.OPEN_LOG };
  mkdirSync(cwd);
  writeFileSync(log, '');
  for (const [name, code] of Object.entries({ claude: CLAUDE, codex: CODEX })) {
    writeFileSync(path.join(dir, name), code);
    chmodSync(path.join(dir, name), 0o755);
  }
  Object.assign(process.env, { PATH: `${dir}${path.delimiter}${was.PATH}`, OPEN_LOG: log });
  const p = new Providers(cwd);
  t.after(() => {
    for (const r of [p.all.codex, p.rpc.codex]) r.kill();
    for (const [k, v] of Object.entries(was))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    rmSync(dir, { recursive: true, force: true });
  });
  const seen = () =>
    readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .map(l => JSON.parse(l));
  return { p, cwd, seen };
};
const MODES = {
  'may change files': {
    full: true,
    permit: async () => ({}),
    over() {},
    helper() {},
    typing() {},
    running: () => false,
  },
  'only talks': {},
};

for (const [mode, may] of Object.entries(MODES)) {
  test(`Claude that ${mode} goes on in a copy, once`, unix, async t => {
    const { p, cwd, seen } = stage(t);
    let forked = 0;
    const seat = {
      provider: 'claude',
      model: 'm',
      door: 'http://127.0.0.1:1/x',
      folder: cwd,
      fork: '/old/one.jsonl',
      apart: 'Colours (in Huddl)',
      load: {},
      ...may,
      forked: () => {
        forked++;
        for (const k of ['fork', 'apart', 'forked']) delete a.seat[k];
      },
    };
    const a = p.agent(seat, 'You are Ada.');
    await a.turn('Which colour?', () => {});
    const { args } = seen().find(x => x.args?.includes('--fork-session'));
    assert.equal(args[args.indexOf('--resume') + 1], '/old/one.jsonl');
    assert.equal(forked, 1);
    assert.equal(a.fresh, false);
    await a.turn('And now?', () => {});
    assert.equal(seen().filter(x => x.args?.includes('--fork-session')).length, 1);
    assert.equal(a.session, 'copy-1');
    if (!may.full) assert.match(seen().at(-1).args.join(' '), /--resume copy-1$/);
    a.reset();
  });
  test(`Codex that ${mode} goes on in a copy that hangs under nothing`, unix, async t => {
    const { p, cwd, seen } = stage(t),
      rpc = may.full ? p.all.codex : p.rpc.codex;
    let forked = 0;
    await rpc.ensure();
    const seat = { provider: 'codex', model: 'm', door: 'http://127.0.0.1:1/x', folder: cwd, fork: 'old-1' };
    const id = await rpc.open({ ...seat, apart: 'Colours (in Huddl)', forked: () => forked++ }, 'You are Ada.');
    const fork = seen().find(m => m.method === 'thread/fork'),
      told = seen().find(m => m.method === 'thread/inject_items');
    assert.deepEqual([fork.threadId, fork.attachToSource, forked], ['old-1', undefined, 1]);
    assert.equal(!!fork.ephemeral, !may.full);
    assert.equal(told.threadId, id);
    assert.match(JSON.stringify(told.items), /You are Ada/);
  });
}
