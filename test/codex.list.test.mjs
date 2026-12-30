// The user's own list in Codex stays theirs: what Huddl opens there hangs under one thread nobody sees.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { Providers } from '../src/providers.mjs';

const FAKE = `#!${process.execPath}
const fs = require('fs'), log = process.env.CODEX_LOG, old = process.env.CODEX_OLD; let n = 0, s = '';
if (process.argv[2] !== 'app-server') { console.log('[]'); process.exit(); }
process.stdin.on('data', d => { s += d; let i; while ((i = s.indexOf('\\n')) >= 0) { const m = JSON.parse(s.slice(0, i)); s = s.slice(i + 1); if (m.id === undefined) continue;
  fs.appendFileSync(log, JSON.stringify({ method: m.method, ...m.params }) + '\\n'); const id = 'th' + process.pid + '-' + ++n;
  const no = m.method === 'thread/fork' && (m.params.threadId === 'lost' || old && m.params.attachToSource);
  if (m.method === 'thread/fork' && !no) console.log(JSON.stringify({ method: 'thread/started', params: { thread: { id, parentThreadId: m.params.threadId } } }));
  console.log(JSON.stringify(no ? { id: m.id, error: { message: 'no rollout found' } } : { id: m.id, result: { thread: { id }, data: [] } })); } });
`;
const seat = { provider: 'codex', model: 'm', door: 'http://127.0.0.1:1/x' },
  unix = { skip: process.platform === 'win32' && 'a script cannot stand in for a program there' };
const stage = (t, env = {}) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'codex-list-')),
    cwd = path.join(dir, 'empty'),
    bin = path.join(dir, 'bin'),
    log = path.join(dir, 'log');
  mkdirSync(cwd);
  mkdirSync(bin);
  writeFileSync(log, '');
  writeFileSync(path.join(bin, 'codex'), FAKE);
  chmodSync(path.join(bin, 'codex'), 0o755);
  const was = { PATH: process.env.PATH, CODEX_LOG: process.env.CODEX_LOG, CODEX_OLD: process.env.CODEX_OLD };
  Object.assign(process.env, { PATH: `${bin}${path.delimiter}${was.PATH}`, CODEX_LOG: log, ...env });
  const made = [];
  t.after(() => {
    for (const p of made) for (const r of [p.all.codex, p.rpc.codex]) r.kill();
    for (const [k, v] of Object.entries(was))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    rmSync(dir, { recursive: true, force: true });
  });
  return {
    dir,
    sent: () =>
      readFileSync(log, 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map(l => JSON.parse(l)),
    fresh: () => {
      const p = new Providers(cwd);
      made.push(p);
      return p;
    },
  };
};
const open = async (rpc, seat, brief) => {
  await rpc.ensure();
  return rpc.open(seat, brief);
};

test('every agent hangs under one hidden thread, also after a restart, and is told who it is', unix, async t => {
  const s = stage(t),
    rpc = s.fresh().all.codex;
  const [a, b] = await Promise.all([open(rpc, seat, 'You are Ada.'), open(rpc, seat, 'You are Bo.')]);
  let sent = s.sent();
  assert.equal(sent.filter(m => m.method === 'thread/start').length, 1);
  assert.notEqual(a, b);
  const top = readFileSync(path.join(s.dir, 'codex-top'), 'utf8'),
    forks = sent.filter(m => m.method === 'thread/fork');
  assert.ok(forks.length === 2 && forks.every(f => f.attachToSource && f.threadId === top));
  for (const [id, who] of [
    [a, 'Ada'],
    [b, 'Bo'],
  ])
    assert.match(
      JSON.stringify(sent.find(m => m.method === 'thread/inject_items' && m.threadId === id)),
      new RegExp(who),
    );
  assert.equal(rpc.kids.size, 0, 'an agent is not a helper of the thread it hangs under');
  await open(s.fresh().all.codex, seat, 'You are Cy.');
  sent = s.sent();
  assert.equal(sent.filter(m => m.method === 'thread/start').length, 1);
  assert.equal(sent.filter(m => m.method === 'thread/fork').at(-1).threadId, top);
});
test('one that splits up is copied out of sight too, and not told twice who it is', unix, async t => {
  const s = stage(t);
  await open(s.fresh().all.codex, { ...seat, fork: 'th-1' }, 'You are Ada.');
  const sent = s.sent();
  assert.deepEqual(
    sent.filter(m => m.method === 'thread/fork').map(m => [m.threadId, m.attachToSource]),
    [['th-1', true]],
  );
  assert.ok(!sent.some(m => m.method === 'thread/inject_items'));
});
test('when the hidden thread is gone a new one is made', unix, async t => {
  const s = stage(t);
  writeFileSync(path.join(s.dir, 'codex-top'), 'lost');
  await open(s.fresh().all.codex, seat, 'You are Ada.');
  assert.notEqual(readFileSync(path.join(s.dir, 'codex-top'), 'utf8'), 'lost');
  assert.equal(s.sent().filter(m => m.method === 'thread/fork').length, 2);
});
test('a Codex that cannot hide them still works', unix, async t => {
  const s = stage(t, { CODEX_OLD: '1' }),
    rpc = s.fresh().all.codex;
  assert.ok(await open(rpc, seat, 'You are Ada.'));
  assert.equal(s.sent().at(-1).method, 'thread/start');
  assert.equal(s.sent().at(-1).developerInstructions, 'You are Ada.');
  assert.ok(await open(rpc, { ...seat, fork: 'th-1' }, 'You are Ada.'));
});
test('one that only talks leaves nothing behind', unix, async t => {
  const s = stage(t);
  await open(s.fresh().rpc.codex, seat, 'You are Ada.');
  assert.equal(s.sent().find(m => m.method === 'thread/start').ephemeral, true);
});
