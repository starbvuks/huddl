// The server behind the version the user opens: started once, made new after each change, never somebody else's.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { answers, down, up } from '../src/stays.mjs';

const port = () =>
    new Promise(r => {
      const s = net.createServer().listen(0, '127.0.0.1', () => {
        const p = s.address().port;
        s.close(() => r(p));
      });
    }),
  skip = process.platform === 'win32' && 'the shell is another one there';

async function serve(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'stays-')),
    at = await port(),
    url = `http://127.0.0.1:${at}`,
    command = `PORT=${at} node serve.mjs`;
  await writeFile(
    path.join(dir, 'serve.mjs'),
    "import http from 'node:http';\nhttp.createServer((_, r) => r.writeHead(404).end('no')).listen(+process.env.PORT, '127.0.0.1');\n",
  );
  const c = spawn('/bin/sh', ['-c', `cd '${dir}' && ${command}; true`], { detached: true, stdio: 'ignore' });
  t.after(async () => {
    try {
      process.kill(-c.pid, 'SIGKILL');
    } catch {}
    await rm(dir, { recursive: true, force: true });
  });
  return { url, command, pid: c.pid };
}

test('it is up as soon as anything answers, and nobody waits for what is over', { skip }, async t => {
  const s = await serve(t);
  assert.equal(await up(s.url, s.pid), true);
  let n = 0;
  assert.equal(await up(s.url, process.pid, () => ++n > 3), false, 'it answers, but it is not theirs');
  assert.equal(await answers('not an address'), false);
  assert.equal(await up(`http://127.0.0.1:${await port()}`, 1, () => true), false);
});
test('only the very command Huddl started is stopped, with all that belongs to it', { skip }, async t => {
  const s = await serve(t);
  await up(s.url, s.pid);
  assert.equal(await down(null), false);
  assert.equal(await down({ pid: s.pid, command: 'npm run something-else' }), false);
  assert.equal(await down({ pid: process.pid, command: 'node' }), false, 'a number that is no start of its own');
  assert.equal(await answers(s.url), true);
  assert.equal(await down(s), true);
  assert.equal(await answers(s.url), false);
  assert.equal(await down(s), false);
});
