import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import * as open from '../src/open.mjs';

test('a file of the project opens, saves, and keeps a newer version of someone else safe', async t => {
  const box = await mkdtemp(path.join(tmpdir(), 'open-')),
    dir = path.join(box, 'app');
  t.after(() => rm(box, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  await mkdir(path.join(dir, 'src'), { recursive: true });
  const at = p => path.join(dir, p),
    git = (...a) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.t', '-c', 'core.autocrlf=false', ...a], {
        cwd: dir,
        stdio: 'pipe',
      });
  await writeFile(at('src/a.js'), 'one\ntwo\n');
  await writeFile(at('win.txt'), 'x\r\ny\r\n');
  await writeFile(at('bin'), Buffer.from([1, 0, 2]));
  await writeFile(path.join(box, 'outside.txt'), 'no');
  git('init', '-q');
  git('add', '-A');
  git('commit', '-qm', 'x');
  await writeFile(at('src/a.js'), 'one\n2\n');
  const a = await open.read(dir, 'src/a.js');
  assert.deepEqual([a.path, a.text, a.base, a.crlf], ['src/a.js', 'one\n2\n', 'one\ntwo\n', false]);
  assert.equal(await open.read(dir, 'src/a.js', a.hash), null, 'nothing is sent when nothing changed');
  const b = await open.write(dir, { path: 'src/a.js', text: 'mine\n', was: a.hash });
  assert.equal(await readFile(at('src/a.js'), 'utf8'), 'mine\n');
  await writeFile(at('src/a.js'), 'theirs\n');
  await assert.rejects(
    open.write(dir, { path: 'src/a.js', text: 'over\n', was: b.hash }),
    e => e.code === 409 && /meanwhile/.test(e.message),
  );
  assert.equal(await readFile(at('src/a.js'), 'utf8'), 'theirs\n');
  const w = await open.read(dir, 'win.txt');
  assert.equal(w.text, 'x\ny\n');
  await open.write(dir, { path: 'win.txt', text: 'x\nz\n', was: w.hash, crlf: w.crlf });
  assert.equal(await readFile(at('win.txt'), 'utf8'), 'x\r\nz\r\n');
  await open.write(dir, { path: 'new/deep/b.js', text: 'hi' });
  assert.equal(await readFile(at('new/deep/b.js'), 'utf8'), 'hi');
  await assert.rejects(open.write(dir, { path: 'new/deep/b.js', text: 'again' }), /already/);
  await rm(at('win.txt'));
  await assert.rejects(open.write(dir, { path: 'win.txt', text: 'x', was: w.hash }), /removed/);
  await assert.rejects(open.read(dir, 'bin'), /not text/);
  await assert.rejects(open.read(dir, 'src'), /folder/);
  await assert.rejects(open.read(dir, 'none'), /gone/);
  for (const p of ['../outside.txt', path.join(box, 'outside.txt'), '.git/config', '.', ''])
    await assert.rejects(open.read(dir, p), /not in this project|Say which/);
  await assert.rejects(open.write(dir, { path: '../x/new.txt', text: '' }), /not in this project/);
  if (process.platform !== 'win32') {
    await symlink(box, at('away'));
    await assert.rejects(open.read(dir, 'away/outside.txt'), /leads out/);
    await assert.rejects(open.write(dir, { path: 'away/fresh.txt', text: 'x' }), /leads out/);
  }
});
