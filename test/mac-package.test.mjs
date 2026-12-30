import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, stat, readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, '..');
const freePort = () =>
  new Promise(yes => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => yes(port));
    });
  });

test('the Mac package installs into an empty home and starts without Node or npm on PATH', {
  timeout: 240_000,
  skip: process.platform !== 'darwin',
}, async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'huddl-package-')),
    out = path.join(tmp, 'dist'),
    home = path.join(tmp, 'home'),
    unpacked = path.join(tmp, 'unpacked'),
    port = await freePort();
  const packed = spawnSync('zsh', ['mac/package.sh', out], { cwd: ROOT, encoding: 'utf8', timeout: 180_000 });
  assert.equal(packed.status, 0, packed.stderr || packed.stdout);
  const zip = path.join(out, 'Huddl-Mac-arm64.zip');
  assert.ok((await stat(zip)).size > 1_000_000, 'the package should contain the runtime, not only the launcher');
  assert.equal(spawnSync('ditto', ['-x', '-k', zip, unpacked]).status, 0);
  await mkdir(home, { recursive: true });
  const installed = spawnSync('zsh', [path.join(unpacked, 'Huddl', 'Install Huddl.command')], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 120_000,
    env: { HOME: home, PATH: '/usr/bin:/bin', HUDDL_INSTALL_TEST_PORT: String(port) },
  });
  assert.equal(installed.status, 0, installed.stderr || installed.stdout);
  assert.match(installed.stdout, /INSTALL_TEST_OK 200/);
  assert.ok((await stat(path.join(home, 'Applications', 'Huddl.app', 'Contents', 'MacOS', 'Huddl'))).size > 0);
  assert.ok(
    (
      await stat(
        path.join(
          home,
          'Library',
          'Application Support',
          'idea-room',
          'workspace-app',
          'public',
          'vendor',
          'node-pty',
          'package.json',
        ),
      )
    ).size > 0,
  );
  assert.doesNotMatch(await readFile(path.join(home, 'install.log'), 'utf8'), /npm (ci|install)|not found/i);
});
