// The user's own profile: a name, a face, and nothing that leaves this computer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { MARKS, Me, clean, nameOf } from '../src/me.mjs';
import { Thread } from '../src/thread.mjs';

const png = n =>
  Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(`picture ${n}`)]);
test('only a name, a mark, a colour and a picture go in, each checked', () => {
  assert.equal(nameOf('  Robin\n <b>Vale</b> '), 'Robin b Vale /b');
  assert.equal(nameOf('x'.repeat(90)).length, 40);
  assert.equal(nameOf(null), '');
  assert.deepEqual(clean({ name: 'Robin', mark: 'sun', color: 3, admin: true, image: '../../etc/passwd' }), {
    name: 'Robin',
    mark: 'sun',
    color: 3,
  });
  assert.deepEqual(clean({ mark: '<svg>', color: 99 }, { name: 'Robin', mark: 'sun', color: 3 }), { name: 'Robin' });
  assert.deepEqual(clean({ name: '' }, { name: 'Robin', color: 1 }), { color: 1 });
  assert.deepEqual(clean({ image: null }, { name: 'Robin', image: 'a.png' }), { name: 'Robin' });
  assert.deepEqual(clean({ color: 2 }, { image: 'a.png' }), { color: 2, image: 'a.png' });
});
test('a picture is checked, kept once, and the one before it goes', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'huddl-')),
    me = new Me(dir);
  t.after(() => rm(dir, { recursive: true, force: true }));
  const a = await me.put(png(1));
  assert.match(a, /^[a-f0-9]{16}\.png$/);
  assert.equal((await me.get(a)).type, 'image/png');
  const b = await me.put(png(2), a);
  assert.deepEqual(await readdir(path.join(dir, 'me')), [b]);
  assert.equal(await me.get(a), null);
  assert.equal(await me.put(png(2), b), b);
  assert.ok(await me.get(b));
  await assert.rejects(me.put(Buffer.from('<svg onload=alert(1)>')), /not a picture/);
  await assert.rejects(me.put(Buffer.concat([png(1), Buffer.alloc(400_001)])), /too large/);
  assert.equal(await me.get('../settings.json'), null);
  await me.drop('../settings.json');
  await me.drop(b);
  assert.deepEqual(await readdir(path.join(dir, 'me')), []);
});
test('everyone hears the name once, and again when it changes', async t => {
  const heard = [],
    prefs = { me: { name: 'Robin' } },
    wait = ms => new Promise(r => setTimeout(r, ms));
  const x = new Thread({
    id: 'one',
    defaults: { title: 'Harbor', seats: [{ id: 'ann', name: 'Ann', provider: 'ann', model: 'm' }], depth: 1 },
    events: [],
    agentFor: () => ({
      fresh: true,
      abort() {},
      reset() {},
      async turn(p) {
        this.fresh = false;
        heard.push(p);
        return 'Yes.';
      },
    }),
    emit() {},
    save() {},
    settleMs: 2,
    graceMs: 20,
    prefs: () => prefs,
  });
  t.after(() => x.halt());
  const say = async text => {
    const n = heard.length;
    await x.say(text);
    for (let i = 0; i < 400 && heard.length === n; i++) await wait(5);
    await wait(30);
    return heard.slice(n).join('\n');
  };
  assert.match(await say('Hello'), /The user's name is Robin\./);
  assert.doesNotMatch(await say('And now?'), /name is/);
  prefs.me = { name: 'Sam' };
  assert.match(await say('Again'), /The user's name is Sam\./);
});
test('the profile is saved and served, and every file the page asks for is there', async t => {
  const dir = await mkdtemp(path.join(import.meta.dirname, '.tmp-')),
    port = 20000 + (process.pid % 20000) + 11,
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
  const get = p => fetch(url + p, { headers: { 'sec-fetch-site': 'same-origin' } }),
    post = (p, body, type = 'application/json', origin = url) =>
      fetch(url + p, {
        method: 'POST',
        headers: { 'content-type': type, origin },
        body: type === 'application/json' ? JSON.stringify(body) : body,
      }),
    mine = async () => (await (await get('/api/state')).json()).settings.me;
  assert.ok((await post('/api/me', { name: 'Robin', mark: MARKS[2], color: 4 })).ok);
  assert.deepEqual(await mine(), { name: 'Robin', mark: 'sun', color: 4 });
  assert.ok((await post('/api/me/picture', png(1), 'application/x-room-file')).ok);
  const { image, name } = await mine();
  assert.equal(name, 'Robin');
  const pic = await get(`/api/me/${image}`);
  assert.equal(pic.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await pic.arrayBuffer()), png(1));
  assert.equal((await post('/api/me/picture', Buffer.from('hello'), 'application/x-room-file')).status, 409);
  assert.equal((await mine()).image, image);
  assert.equal((await get('/api/me/0000000000000000.png')).status, 404);
  assert.ok((await post('/api/me', { image: null })).ok);
  assert.equal((await mine()).image, undefined);
  assert.equal((await get(`/api/me/${image}`)).status, 404);
  assert.ok((await post('/api/me', { name: 'Eve' }, 'application/json', 'http://example.com')).status >= 400);
  assert.equal((await mine()).name, 'Robin');
  const seen = new Set(),
    walk = async f => {
      if (seen.has(f)) return;
      seen.add(f);
      const r = await get(f);
      assert.equal(r.status, 200, f);
      for (const [, n] of (await r.text()).matchAll(/(?:from|import)\s*\(?'\.\/([\w-]+\.js)'/g)) await walk(`/${n}`);
    };
  await walk('/app.js');
  for (const f of ['/ice.js', '/you.js', '/accounts.js', '/until.js']) assert.ok(seen.has(f), f);
  // Putting somebody on ice, over the same door the page uses.
  const one = await (await post('/api/threads')).json(),
    at = `/api/threads/${one.id}`,
    now = async () => (await get(at)).json(),
    [a, ...rest] = one.seats.map(s => s.id),
    until = new Date(Date.now() + 3600_000).toISOString();
  assert.ok(rest.length);
  assert.ok((await post(`${at}/ice`, { seats: [a], until })).ok);
  assert.equal((await now()).seats[0].ice.until, until);
  assert.equal((await post(`${at}/ice`, { seats: rest, until: null })).status, 409);
  assert.equal((await post(at, { title: 'Cold' })).status, 204);
  assert.equal((await now()).seats[0].ice.until, until);
  assert.ok((await post(`${at}/ice`, { seats: [a], back: true })).ok);
  assert.equal((await now()).seats[0].ice, undefined);
});
