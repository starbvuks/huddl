// New versions of the Windows app: what is believed, how it is downloaded, and that nothing is touched before everything is right.
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { list, notesOf } from '../windows/release.mjs';
import { Going } from '../src/going.mjs';

const { Updates, newer, read, SCRIPT } = createRequire(import.meta.url)('../windows/update.cjs');
const { privateKey, publicKey } = generateKeyPairSync('ed25519'),
  key = publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
  other = generateKeyPairSync('ed25519').privateKey,
  exe = Buffer.alloc(300_000, 'huddl');

async function place(t, o = {}) {
  const home = await mkdtemp(path.join(import.meta.dirname, '.tmp-')),
    asked = [];
  const at = { version: '1.4.1', file: exe, key: privateKey, cut: 0, ...o };
  const s = http.createServer((q, r) => {
    asked.push(`${q.url}${q.headers.range ? ` ${q.headers.range}` : ''}`);
    const url = `http://127.0.0.1:${s.address().port}/new.exe`;
    if (q.url === '/huddl.json' && at.text !== undefined) return r.end(at.text);
    if (q.url === '/huddl.json')
      return r.end(list({ version: at.version, notes: ['Better'], url, file: exe, key: at.key }));
    if (q.url !== '/new.exe') return r.writeHead(404).end();
    const from = +(/bytes=(\d+)-/.exec(q.headers.range ?? '')?.[1] ?? 0);
    r.writeHead(from ? 206 : 200);
    if (!at.cut) return r.end(at.file.subarray(from));
    r.write(at.file.subarray(from, from + at.cut), () => r.destroy());
    at.cut = 0;
  });
  await new Promise(ok => s.listen(0, '127.0.0.1', ok));
  t.after(async () => {
    s.close();
    s.closeAllConnections();
    await rm(home, { recursive: true, force: true });
  });
  await mkdir(path.join(home, 'room/threads'), { recursive: true });
  await mkdir(path.join(home, 'room/recall'));
  await writeFile(path.join(home, 'room/threads/a.jsonl'), 'every word');
  await writeFile(path.join(home, 'room/settings.json'), '{}');
  await writeFile(path.join(home, 'room/recall/big'), 'made again by itself');
  await writeFile(path.join(home, 'installer.exe'), 'the one before');
  const make = (version = '1.4.0', more = {}) => {
    const ran = [];
    const u = new Updates({
      version,
      from: { feeds: [`http://127.0.0.1:${s.address().port}/huddl.json`], key },
      home,
      exe: 'C:\\Huddl.exe',
      stored: path.join(home, 'installer.exe'),
      fetch,
      launch: async (...a) => void ran.push(a),
      changed() {},
      ...more,
    });
    return Object.assign(u, { ran });
  };
  return { home, at, asked, make };
}

test('only a higher version is new', () => {
  for (const [a, b, yes] of [
    ['1.4.1', '1.4.0', true],
    ['1.10.0', '1.9.9', true],
    ['1.4.0', '1.4.0', false],
    ['1.3.9', '1.4.0', false],
    ['nonsense', '1.4.0', false],
    ['2.0.0-beta', '1.4.0', false],
  ])
    assert.equal(newer(a, b), yes, `${a} after ${b}`);
});
test('a list is believed only with our signature, and only with a safe address in it', () => {
  const o = { version: '1.4.1', notes: ['Better'], url: 'https://example.com/a.exe', file: exe };
  assert.equal(read(list({ ...o, key: privateKey }), key).version, '1.4.1');
  assert.throws(() => read(list({ ...o, key: other }), key), /not from Huddl/);
  const l = JSON.parse(list({ ...o, key: privateKey }));
  assert.throws(
    () => read(JSON.stringify({ ...l, signed: l.signed.replace('1.4.1', '1.4.2') }), key),
    /not from Huddl/,
  );
  assert.throws(() => read(JSON.stringify({ signed: l.signed }), key), /not signed/);
  assert.throws(() => read(list({ ...o, url: 'http://example.com/a.exe', key: privateKey }), key), /no installer/);
});
test('it is downloaded once, and a download that broke off goes on where it stopped', async t => {
  const { asked, at, make } = await place(t, { cut: 100_000 }),
    u = make();
  await u.check();
  assert.equal(u.at, 'idle');
  assert.equal(u.trouble, '', 'by itself it stays quiet');
  await u.check();
  assert.equal(u.at, 'ready');
  assert.match(asked.at(-1), /^\/new\.exe bytes=\d+-$/);
  assert.deepEqual(await readFile(u.next.file), exe);
  const n = asked.length;
  const again = make();
  await again.check();
  assert.equal(again.at, 'ready', 'after opening Huddl again it is still there');
  assert.equal(asked.length, n + 1, 'only the list was asked for');
  at.text = 'gone';
});
test('a wrong file never stays, and somebody who asked hears why', async t => {
  const { home, make } = await place(t, { file: Buffer.alloc(exe.length, 'wrong') }),
    u = make();
  await u.check(true);
  assert.equal(u.at, 'idle');
  assert.match(u.trouble, /damaged/);
  assert.deepEqual(await readdir(path.join(home, 'updates')), []);
});
test('a list of somebody else changes nothing', async t => {
  const { asked, make } = await place(t, { key: other }),
    u = make();
  await u.check(true);
  assert.equal(u.at, 'idle');
  assert.match(u.trouble, /not from Huddl/);
  assert.deepEqual(asked, ['/huddl.json']);
});
test('without a connection it says so only when asked', async t => {
  const { make } = await place(t),
    u = make('1.4.0', { fetch: () => Promise.reject(new TypeError('fetch failed')) });
  await u.check();
  assert.equal(u.trouble, '');
  await u.check(true);
  assert.match(u.trouble, /could not reach/);
});
test('the room is closed and copied before the installer starts, and the old installer is kept', async t => {
  const { home, make } = await place(t),
    u = make(),
    order = [];
  await u.check();
  u.launch = async (...a) => {
    u.ran.push(a);
    await new Promise(r => setTimeout(r, 20));
    order.push('start');
  };
  const copy = u.copy.bind(u);
  u.copy = r => {
    order.push('copy');
    return copy(r);
  };
  await u.install({ close: async () => order.push('close'), leave: () => order.push('leave') });
  assert.deepEqual(order, ['close', 'copy', 'start', 'leave']);
  const [script, , env] = u.ran[0];
  assert.equal(script, 'update.cmd');
  assert.equal(await readFile(env.HUDDL_OLD, 'utf8'), 'the one before');
  assert.deepEqual(await readFile(env.HUDDL_NEW), exe);
  const [saved] = await readdir(path.join(home, 'before-updates'));
  assert.deepEqual((await readdir(path.join(home, 'before-updates', saved))).sort(), ['settings.json', 'threads']);
  assert.equal(await readFile(path.join(home, 'before-updates', saved, 'threads/a.jsonl'), 'utf8'), 'every word');
});
test('when the copy cannot be made, nothing starts', async t => {
  const { make } = await place(t),
    u = make();
  await u.check();
  u.copy = () => Promise.reject(Object.assign(new Error('full'), { code: 'ENOSPC' }));
  let left = false;
  await assert.rejects(u.install({ close: async () => {}, leave: () => (left = true) }), e => {
    assert.match(u.plain(e), /free space/);
    return true;
  });
  assert.equal(left, false);
  assert.equal(u.ran.length, 0);
  assert.equal(u.state.going, undefined);
});
test('Huddl stays when the script cannot be started', async t => {
  const { make } = await place(t),
    u = make('1.4.0', { launch: () => Promise.reject(new Error('blocked')) });
  await u.check();
  let left = false;
  await assert.rejects(u.install({ close: async () => {}, leave: () => (left = true) }), /blocked/);
  assert.equal(left, false);
  assert.equal(u.state.going, null);
});
test('a file that changed since the download is not started', async t => {
  const { make } = await place(t),
    u = make();
  await u.check();
  await writeFile(u.next.file, Buffer.alloc(exe.length, 'swapped'));
  let closed = false;
  await assert.rejects(u.install({ close: async () => (closed = true), leave() {} }), /damaged/);
  assert.equal(closed, false);
  assert.equal(existsSync(path.join(u.dir, 'Huddl-1.4.1.exe')), false);
});
test('the new version leaves its mark, says once what is new, and can go back until its room is up', async t => {
  const { home, make } = await place(t),
    u = make();
  await u.check();
  await u.install({ close: async () => {}, leave() {} });
  const now = make('1.4.1');
  now.opened();
  assert.ok(existsSync(path.join(home, 'updates/opened')));
  assert.equal(now.before().version, '1.4.0');
  now.worked();
  assert.deepEqual(now.view().news, { version: '1.4.1', notes: ['Better'] });
  assert.equal(now.before(), null);
  const later = make('1.4.1');
  later.worked();
  assert.equal(later.view().news, null);
});
test('a version that would not start is not offered again by itself, but can be asked for', async t => {
  const { make } = await place(t),
    u = make();
  await u.check();
  await u.install({ close: async () => {}, leave() {} });
  const broken = make('1.4.1');
  broken.opened();
  assert.equal(await broken.back(), true);
  assert.match(broken.ran[0][2].HUDDL_NEW, /Huddl-1\.4\.0\.exe$/);
  const old = make('1.4.0');
  old.opened();
  old.worked();
  assert.deepEqual(old.view().news, { failed: '1.4.1' });
  await old.check();
  assert.equal(old.at, 'idle');
  await old.check(true);
  assert.equal(old.at, 'ready');
});
test('an installer that could not do its work is tried again', async t => {
  const { home, make } = await place(t),
    u = make();
  await u.check();
  await u.install({ close: async () => {}, leave() {} });
  await writeFile(path.join(home, 'updates/failed'), 'install\r\n');
  const same = make('1.4.0');
  same.worked();
  assert.deepEqual(same.view().news, { failed: '1.4.1' });
  await same.check();
  assert.equal(same.at, 'ready');
});
test('three copies of the threads are kept', async t => {
  const { home, make } = await place(t);
  for (const v of ['1.0.0', '1.1.0', '1.2.0', '1.3.0', '1.4.0']) {
    await make(v).copy(path.join(home, 'room'));
    await new Promise(r => setTimeout(r, 5));
  }
  const left = (await readdir(path.join(home, 'before-updates'))).map(f => f.slice(0, 5)).sort();
  assert.deepEqual(left, ['1.2.0', '1.3.0', '1.4.0']);
});
test('the script takes paths from the environment and goes back by itself', () => {
  assert.ok(SCRIPT.split('\r\n').length > 25);
  assert.ok(!/[^\r]\n/.test(SCRIPT), 'Windows reads its scripts with its own line ends');
  for (const label of ['install', 'closing', 'opening', 'failed', 'back'])
    assert.match(SCRIPT, new RegExp(`^:${label}\\r$`, 'm'));
  assert.match(SCRIPT, /"%HUDDL_NEW%" --updated \/S --force-run/);
});
test('people read the changelog of exactly this version', () => {
  const log =
    '# Changelog\n\n## [Unreleased]\n\n- Not yet\n\n## [1.4.0] - 2026-12-30\n\n### Added\n\n- An **update**\n  button\n- `Two`\n\n## [1.3.0]\n\n- Old\n';
  assert.deepEqual(notesOf(log, '1.4.0'), ['An update button', 'Two']);
  assert.deepEqual(notesOf(log, '9.9.9'), []);
});
test('the app hears how many threads are at work, so an update can wait for them', () => {
  const said = [],
    t = { on: true, active: () => t.on };
  const g = new Going({ file: '', threads: new Map([['a', t]]), tell: m => said.push(m), mac: false });
  g.busy();
  g.busy();
  t.on = false;
  g.busy();
  assert.deepEqual(said, [{ busy: 1 }, { busy: 0 }]);
});
