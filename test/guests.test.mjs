// Somebody else in one thread: what they can see and do, and above all what they cannot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Guests, address, detail, summary } from '../src/guests.mjs';
import { plainAnswer, told } from '../public/asks.js';

const ask = (port, p, { method = 'GET', headers = {}, body } = {}) =>
  new Promise((ok, no) => {
    const r = http.request({ host: '127.0.0.1', port, path: p, method, headers }, res => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', d => {
        text += d;
      });
      res.on('end', () => ok({ status: res.statusCode, headers: res.headers, text, json: () => JSON.parse(text) }));
    });
    r.on('error', no);
    r.end(body);
  });

test('the address is the Tailscale one, or none', () => {
  const n = address => ({
    en0: [{ family: 'IPv4', internal: false, address: '192.168.1.4' }],
    utun4: [{ family: 'IPv4', internal: false, address }],
  });
  assert.equal(address(n('100.101.2.3')), '100.101.2.3');
  assert.equal(address(n('100.63.2.3')), null);
  assert.equal(address(n('100.128.2.3')), null);
  assert.equal(address({}), null);
});
test('only named things are passed on', () => {
  const s = summary({
    id: 'a',
    title: 'T',
    folder: '~/secret',
    asks: 3,
    room: { by: 'x' },
    reports: [{ id: 'r', title: 'R', text: 'long' }],
    seats: [{ id: 'c', name: 'C', notes: 'private', about: 'x', role: 'spy', away: 'room-id', known: ['z'] }],
  });
  assert.equal(JSON.stringify(s).match(/secret|private|spy|room-id|long|"z"/), null);
  assert.equal(s.asks, 0);
  const d = detail(
    {
      id: 'a',
      seats: [],
      reports: [],
      acts: [{ title: 'rm x' }],
      jobs: [{ title: 'job' }],
      trust: { run: ['x'] },
      folder: '~/secret',
      messages: [{ n: 1, from: 'c', text: 'hi', opened: ['/Users/me/x'], via: 'Room' }],
      board: [],
      reactions: [],
      live: [{ id: 'c', state: 'idle', error: 'token abc', opened: ['/Users/me/y'] }],
      sheets: [{ id: 's', html: 'x', gone: true }],
    },
    { name: 'Dad', me: 'Sam', key: 'k'.repeat(32) },
  );
  assert.equal(JSON.stringify(d).match(/rm x|job"|secret|Users|Room|abc|kkk/), null);
  assert.equal(d.messages[0].text, 'hi');
  assert.equal(d.sheets.length, 0);
  assert.deepEqual(d.guest, { name: 'Dad', me: 'Sam' });
});
test('a guest sees and does what they may in one thread, and nothing else exists for them', {
  skip: process.platform === 'win32',
}, async t => {
  const dir = await mkdtemp(path.join(import.meta.dirname, '.tmp-')),
    port = 20000 + (process.pid % 20000) + 5,
    gate = 20000 + (process.pid % 20000) + 4,
    own = `http://127.0.0.1:${port}`,
    theirs = `http://127.0.0.1:${gate}`;
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: path.join(import.meta.dirname, '..'),
    stdio: ['ignore', 'pipe', 'inherit'],
    env: {
      HOME: dir,
      PATH: '/nowhere',
      IDEA_ROOM_PORT: port,
      HUDDL_GUEST_PORT: gate,
      HUDDL_GUEST_HOST: '127.0.0.1',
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
  const mine = { 'sec-fetch-site': 'same-origin' },
    post = async (p, b = {}) =>
      ask(port, p, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: own },
        body: JSON.stringify(b),
      }),
    look = async p => (await ask(port, p, { headers: mine })).json();
  const a = (await post('/api/threads')).json(),
    b = (await post('/api/threads')).json(),
    at = `/api/threads/${a.id}`;
  await assert.rejects(ask(gate, '/')); // no door while nobody is invited
  assert.equal((await ask(port, '/api/state')).status, 403); // a program is not a page
  const invited = await post(`${at}/guest`, { do: 'invite', name: ' Dad <b>', me: 'Sam' });
  assert.ok(invited.status < 300, invited.text);
  const g = invited.json();
  assert.equal(g.name, 'Dad b');
  assert.match(g.link, new RegExp(`^${theirs}/join/[\\w-]{32}$`));
  assert.equal((await stat(path.join(dir, 'data/guests.json'))).mode & 0o777, 0o600);
  const now = await look(at);
  assert.deepEqual([now.files, now.hands, now.guest], [false, false, { name: 'Dad b', me: 'Sam' }]);
  // Without the link, or with a wrong one, nothing.
  for (const p of ['/', '/api/state', '/events', '/app.js', `/join/${'x'.repeat(32)}`, '/join/'])
    assert.equal((await ask(gate, p)).status, 403, p);
  assert.equal((await ask(gate, new URL(g.link).pathname, { headers: { host: 'evil.example' } })).status, 403);
  const inn = await ask(gate, new URL(g.link).pathname);
  assert.equal(inn.status, 303);
  assert.match(inn.headers['set-cookie'][0], /HttpOnly; SameSite=Lax/);
  const cookie = inn.headers['set-cookie'][0].split(';')[0],
    as = { cookie };
  const state = (await ask(gate, '/api/state', { headers: as })).json();
  assert.deepEqual(
    state.threads.map(x => x.id),
    [a.id],
  );
  assert.deepEqual(state.guest, { name: 'Dad b', me: 'Sam' });
  assert.equal((await ask(gate, '/', { headers: as })).status, 200);
  assert.equal((await ask(gate, at, { headers: as })).json().id, a.id);
  for (const p of [
    `/api/threads/${b.id}`,
    `${at}/made/abcdef12`,
    `${at}/code`,
    `${at}/patch`,
    `${at}/shells`,
    `${at}/paths`,
    `${at}/export`,
    `${at}/guest`,
    `${at}/previews`,
    `${at}/live`,
    ...['places', 'tree', 'file?p=README.md', 'picture?p=a.png', 'since', 'was?p=x', 'checks', 'search?q=a'].map(
      x => `${at}/ide/${x}`,
    ),
    '/api/search?q=a',
    '/api/memory',
    '/api/notes',
    '/api/skills',
    '/api/links',
    '/api/links/found',
    '/api/projects',
    '/api/me/0000000000000000.png',
    '/api/setup',
    '/api/usage',
    '/api/spend',
    '/api/threads',
    `/api/threads/${b.id}/files/abcdefabcdef.png`,
    `${at}/files/..%2f..%2fsettings.json`,
  ])
    assert.equal((await ask(gate, p, { headers: as })).status, 404, p);
  const does = (p, body, extra = {}) =>
    ask(gate, p, {
      method: 'POST',
      headers: { ...as, 'content-type': 'application/json', origin: theirs, ...extra },
      body: JSON.stringify(body),
    });
  const things = await (await ask(gate, `${at}/made`, { headers: as })).json();
  assert.ok(
    Array.isArray(things) && things.every(f => f.type !== 'file' && f.thread === a.id && !f.place),
    'only what was made in the talk',
  );
  for (const p of [
    at,
    '/api/threads',
    '/api/settings',
    '/api/me',
    '/api/me/picture',
    '/api/setup',
    '/api/memory',
    ...[
      'ice',
      'guest',
      'act',
      'trust',
      'shell',
      'code',
      'attach',
      'face',
      'dm',
      'aside',
      'made',
      'pin',
      'together',
      'look',
      'ide',
    ].map(x => `${at}/${x}`),
    `/api/threads/${b.id}/say`,
    '/desk/x',
  ])
    assert.equal(
      (await does(p, { do: 'invite', text: 'x', files: true, hands: true, path: '/etc/hosts' })).status,
      404,
      p,
    );
  assert.equal((await does(`${at}/canvas`, { do: 'remove', id: 'x' })).status, 404);
  assert.equal((await does(`${at}/say`, { text: 'hi' }, { origin: 'http://evil.example' })).status, 404);
  assert.equal((await look(at)).files, false);
  // What they write carries their name, on both sides, and arrives live.
  const heard = new Promise(r => {
    http.get({ host: '127.0.0.1', port: gate, path: '/events', headers: as }, res => {
      let s = '';
      res.on('data', d => {
        s += d;
        if (s.includes('"hello from me"')) {
          r(s);
          res.destroy();
        }
      });
    });
  });
  await new Promise(r => setTimeout(r, 60));
  assert.equal((await look(`${at}/guest`)).here, true);
  assert.equal((await does(`${at}/say`, { text: 'hello from dad' })).status, 204);
  await post(`${at}/say`, { text: 'hello from me' });
  await post(`/api/threads/${b.id}/say`, { text: 'not for dad' });
  const l = (await look(at)).messages.filter(m => m.from === 'user');
  assert.deepEqual(
    l.map(m => [m.text, m.who]),
    [
      ['hello from dad', 'Dad b'],
      ['hello from me', undefined],
    ],
  );
  const got = await heard;
  assert.match(got, /hello from dad/);
  assert.doesNotMatch(got, /not for dad|event: act|event: settings/);
  let last;
  for (let i = 0; i < 32; i++) last = await does(`${at}/say`, { text: '' });
  assert.equal(last.status, 429);
  // A new link ends the old one; ending it closes the door and gives the thread back what it had.
  const fresh = (await post(`${at}/guest`, { do: 'renew' })).json();
  assert.notEqual(fresh.link, g.link);
  assert.equal((await ask(gate, '/api/state', { headers: as })).status, 403);
  await post(`${at}/guest`, { do: 'end' });
  const after = await look(at);
  assert.deepEqual([after.guest, after.files, after.hands], [null, true, true]);
  await assert.rejects(ask(gate, '/'));
  assert.deepEqual(JSON.parse(await readFile(path.join(dir, 'data/guests.json'), 'utf8')), {});
});

test('a shared thread runs its tools behind a wall: nothing in the home folder, no other program on this Mac', {
  skip: process.platform !== 'darwin',
}, async t => {
  const { Providers, shut } = await import('../src/providers.mjs'),
    { spawnSync } = await import('node:child_process'),
    { homedir } = await import('node:os');
  const root = await mkdtemp(path.join(import.meta.dirname, '.tmp-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const home = new Providers(path.join(root, 'empty')).kimiHome();
  assert.match(
    await readFile(path.join(home, 'config.toml'), 'utf8'),
    /event = "PreToolUse"\nmatcher = "\^\(\?!WebSearch\$/,
  );
  const cwd = path.join(root, 'closed');
  await mkdir(cwd, { recursive: true });
  await writeFile(path.join(root, 'secret.txt'), 'secret');
  await writeFile(path.join(cwd, 'own.txt'), 'own');
  const { tmpdir } = await import('node:os'),
    loose = path.join(await mkdtemp(path.join(tmpdir(), 'loose-')), 'x.txt');
  await writeFile(loose, 'x');
  t.after(() => rm(path.dirname(loose), { recursive: true, force: true }));
  for (const cmd of ['codex', 'cursor-agent', 'kimi', 'opencode']) {
    const wall = shut(cmd, cwd),
      go = (...a) => spawnSync('/usr/bin/sandbox-exec', ['-p', wall, ...a], { encoding: 'utf8' });
    assert.doesNotMatch(
      wall.replace('(allow default)', ''),
      /\((allow|deny) [a-z* -]+\)/,
      'a rule without a place holds for everything',
    );
    assert.equal(go('/bin/cat', path.join(cwd, 'own.txt')).stdout, 'own', cmd);
    assert.notEqual(go('/bin/cat', path.join(root, 'secret.txt')).status, 0, `${cmd} reads next to its folder`);
    assert.notEqual(go('/bin/ls', homedir()).status, 0, `${cmd} lists the home folder`);
    assert.notEqual(go('/usr/bin/touch', path.join(root, 'made.txt')).status, 0, `${cmd} writes outside its folder`);
    assert.notEqual(go('/bin/ls', path.join(homedir(), 'Documents')).status, 0);
    assert.notEqual(go('/bin/cat', loose).status, 0, `${cmd} reads the temporary folder`);
  }
});
test('an answer that makes no sense is no answer, and never stops anything', () => {
  const bad = [{ toString: 1, valueOf: 1 }, [{ toString: 1 }], [[1]], () => 1, 'x', 5, true, null, undefined, []];
  for (const type of ['rank', 'scale', 'one', 'many', 'text'])
    for (const v of bad) assert.equal(typeof told({ type, q: 'x', options: [] }, v), 'string');
  assert.equal(told({ type: 'rank' }, ['a', 'b']), '1. a  2. b');
  assert.equal(plainAnswer(bad[0]), null);
});
test('many coming and going at once never keep a new link from working', async t => {
  const dir = await mkdtemp(path.join(import.meta.dirname, '.tmp-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const g = new Guests({
    file: path.join(dir, 'g.json'),
    port: 20000 + (process.pid % 20000) + 3,
    threads: new Map(),
    where: () => null,
  });
  await g.invite('a', { name: 'Dad', me: 'Sam' });
  for (let i = 0; i < 20; i++) {
    const ended = [],
      key = g.all.a.key;
    g.clients.add({ thread: 'a', res: { end: () => ended.push(1) } });
    const busy = Array.from({ length: 6 }, () => g.save()),
      turn = g.renew('a');
    assert.equal(ended.length, 1, 'the old line is cut before anything is written');
    await turn;
    await Promise.all(busy);
    assert.notEqual(g.all.a.key, key);
  }
  assert.equal(JSON.parse(await readFile(path.join(dir, 'g.json'), 'utf8')).a.key, g.all.a.key);
});
