// The real server, with no providers installed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

test('settings of a thread are saved, answered with success, and hold in its side chats', async t => {
  const dir = await mkdtemp(path.join(import.meta.dirname, '.tmp-')),
    port = 20000 + (process.pid % 20000) + 7,
    url = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: path.join(import.meta.dirname, '..'),
    stdio: ['ignore', 'pipe', 'inherit'],
    env: {
      HOME: dir,
      PATH: '/nowhere',
      IDEA_ROOM_PORT: port,
      IDEA_ROOM_DATA: path.join(dir, 'data'),
      IDEA_ROOM_FIRST: path.join(dir, 'none'),
    },
  });
  t.after(async () => {
    const over = new Promise(r => child.once('close', r));
    child.kill();
    await over;
    await rm(dir, { recursive: true, force: true });
  });
  await new Promise(r => child.stdout.once('data', r));
  const post = (p, b = {}) =>
      fetch(url + p, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: url },
        body: JSON.stringify(b),
      }),
    one = await (await post('/api/threads')).json(),
    at = `/api/threads/${one.id}`,
    now = async () => (await fetch(url + at, { headers: { 'sec-fetch-site': 'same-origin' } })).json();
  assert.equal(one.access, 'ask');
  for (const b of [{ title: 'New name' }, { access: 'auto' }, { hands: false }, { hands: true, access: 'yolo' }])
    assert.equal((await post(at, b)).status, 204, JSON.stringify(b));
  assert.equal((await post(at, { access: 'anything' })).status, 204);
  const t1 = await now();
  assert.equal(t1.title, 'New name');
  assert.equal(t1.access, 'yolo');
  assert.equal((await (await post(`${at}/aside`, { seat: 'claude' })).json()).access, 'yolo');
  const s = await (await post('/api/settings', { access: 'edits' })).json();
  assert.equal(s.access, 'edits');
  assert.equal((await (await post('/api/threads')).json()).access, 'edits');
});
test('what a new thread starts with, what stays as it was, and what comes back from the archive', async t => {
  const dir = await mkdtemp(path.join(import.meta.dirname, '.tmp-')),
    port = 20000 + (process.pid % 20000) + 8,
    url = `http://127.0.0.1:${port}`,
    old = '00000001-0000-4000-8000-000000000000',
    kept = '00000002-0000-4000-8000-000000000000',
    at = new Date(Date.now() - 20 * 864e5).toISOString();
  await mkdir(path.join(dir, 'data/threads'), { recursive: true });
  const seats = [{ id: 'claude', name: 'Claude', provider: 'claude', model: 'm' }];
  for (const [id, more] of [
    [old, {}],
    [kept, { pinned: true }],
  ])
    await writeFile(
      path.join(dir, `data/threads/${id}.jsonl`),
      `${[
        { t: 'meta', v: 2, title: 'Old', named: true, created: at, seats, mode: 'open', depth: 0, ...more },
        { t: 'msg', n: 1, from: 'user', text: 'Hi', at, round: 'chat' },
      ]
        .map(x => JSON.stringify(x))
        .join('\n')}\n`,
    );
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: path.join(import.meta.dirname, '..'),
    stdio: ['ignore', 'pipe', 'inherit'],
    env: {
      HOME: dir,
      PATH: '/nowhere',
      IDEA_ROOM_PORT: port,
      IDEA_ROOM_DATA: path.join(dir, 'data'),
      IDEA_ROOM_FIRST: path.join(dir, 'none'),
    },
  });
  t.after(async () => {
    const over = new Promise(r => child.once('close', r));
    child.kill();
    await over;
    await rm(dir, { recursive: true, force: true });
  });
  await new Promise(r => child.stdout.once('data', r));
  const post = async (p, b = {}) => {
      const r = await fetch(url + p, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: url },
        body: JSON.stringify(b),
      });
      return r.status === 204 ? null : r.json();
    },
    see = async id =>
      (await fetch(`${url}/api/threads/${id}`, { headers: { 'sec-fetch-site': 'same-origin' } })).json();
  const plain = await post('/api/threads');
  assert.equal(plain.pair, true);
  assert.equal(plain.builder, '');
  const s = await post('/api/settings', {
    split: false,
    pair: false,
    builder: 'codex',
    roomDays: 7,
    tidy: 5,
    naming: 'no',
    nope: 1,
  });
  assert.deepEqual(
    [s.split, s.pair, s.builder, s.roomDays, s.tidy, s.naming, s.nope],
    [false, false, 'codex', 7, undefined, undefined, undefined],
  );
  const n = await post('/api/threads');
  assert.equal(n.split, false);
  assert.equal(n.pair, false);
  assert.equal(n.further, true);
  assert.equal(n.builder, `${n.id.slice(0, 8)}-codex`);
  await post(`/api/threads/${n.id}`, { pair: true, builder: '' });
  assert.equal((await see(n.id)).pair, true);
  assert.equal((await see(n.id)).builder, '');
  await post('/api/settings', { tidy: 14 });
  assert.equal((await see(old)).archived, true);
  assert.equal((await see(kept)).archived, false);
  assert.equal((await see(n.id)).archived, false);
  await post(`/api/threads/${old}`, { archived: false });
  await post('/api/settings', { tidy: 14 });
  assert.equal((await see(old)).archived, false, 'brought back by hand, it stays');
});
