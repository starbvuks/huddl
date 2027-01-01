import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Links, address, cut, pasted } from '../src/links.mjs';
import { Vault } from '../src/vault.mjs';
import { Desk } from '../src/desk.mjs';
import { handTools } from '../src/toolbox.mjs';

const KIT = fileURLToPath(new URL('../public/vendor/mcp.mjs', import.meta.url)),
  built = existsSync(KIT) ? false : 'needs npm run build',
  store = () => {
    let k = '';
    return {
      get: async () => k,
      put: async v => {
        k = v;
      },
      wipe: () => {
        k = '';
      },
    };
  };
const place = async t => {
  const d = await mkdtemp(path.join(tmpdir(), 'links-'));
  t.after(() => rm(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  return d;
};
const until = async (f, ms = 8000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await f();
    if (v) return v;
    await new Promise(r => setTimeout(r, 20));
  }
  throw new Error('It took too long.');
};
const TOOLS = [
  {
    name: 'list_issues',
    description: 'Lists issues',
    inputSchema: { type: 'object', properties: { team: { type: 'string' } }, required: ['team'] },
    annotations: { readOnlyHint: true },
  },
  { name: 'create_issue', description: 'Makes one', inputSchema: { type: 'object' } },
  { name: 'delete_issue', description: 'Removes one', inputSchema: { type: 'object' } },
];
// A small app that wants a sign-in, the way the real ones do.
async function app(t, { open = false } = {}) {
  const seen = [];
  const s = http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    const base = `http://127.0.0.1:${s.address().port}`,
      json = (v, code = 200, h = {}) =>
        res.writeHead(code, { 'content-type': 'application/json', ...h }).end(JSON.stringify(v)),
      at = new URL(req.url, base);
    seen.push(at.pathname);
    if (at.pathname.startsWith('/.well-known/oauth-protected'))
      return json({ resource: `${base}/mcp`, authorization_servers: [base] });
    if (at.pathname.startsWith('/.well-known/'))
      return json({
        issuer: base,
        authorization_endpoint: `${base}/ok`,
        token_endpoint: `${base}/token`,
        registration_endpoint: `${base}/register`,
        response_types_supported: ['code'],
        code_challenge_methods_supported: ['S256'],
      });
    if (at.pathname === '/register') return json({ ...JSON.parse(body), client_id: 'c1' }, 201);
    if (at.pathname === '/token')
      return new URLSearchParams(body).get('code') === 'yes'
        ? json({ access_token: 'hidden-token-1', token_type: 'bearer', expires_in: 3600 })
        : json({ error: 'invalid_grant' }, 400);
    if (!open && req.headers.authorization !== 'Bearer hidden-token-1')
      return json({ error: 'no' }, 401, {
        'www-authenticate': `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource/mcp"`,
      });
    if (req.method !== 'POST') return res.writeHead(405).end();
    const m = JSON.parse(body);
    if (m.id === undefined) return res.writeHead(202).end();
    json({
      jsonrpc: '2.0',
      id: m.id,
      result:
        m.method === 'initialize'
          ? {
              protocolVersion: m.params.protocolVersion,
              capabilities: { tools: {} },
              serverInfo: { name: 'x', version: '1' },
            }
          : m.method === 'tools/list'
            ? { tools: TOOLS }
            : { content: [{ type: 'text', text: `${m.params.name} ${JSON.stringify(m.params.arguments)}` }] },
    });
  });
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  t.after(() => {
    s.closeAllConnections();
    s.close();
  });
  return { url: `http://127.0.0.1:${s.address().port}/mcp`, seen };
}

test('a command is cut like a terminal would, and settings from other apps are understood', () => {
  assert.deepEqual(cut(`npx -y "@a/b c" --x='1 2' ""`), ['npx', '-y', '@a/b c', '--x=1 2', '']);
  assert.throws(() => cut('a "b'), /quote/);
  assert.deepEqual(
    pasted(
      '{"mcpServers":{"a":{"command":"npx","args":["-y","x"],"env":{"K":"v"}},"b":{"url":"https://b.dev/mcp","headers":{"Authorization":"Bearer 1"}}}}',
    ),
    [
      { name: 'a', command: 'npx', args: ['-y', 'x'], keys: { K: 'v' } },
      { name: 'b', url: 'https://b.dev/mcp', keys: { Authorization: 'Bearer 1' } },
    ],
  );
  assert.equal(pasted('"one": {"serverUrl": "https://c.dev"}')[0].name, 'one');
  assert.throws(() => pasted('hello'), /complete/);
  assert.throws(() => pasted('{"a":{}}'), /no connection/);
  assert.throws(() => address('http://a.dev'), /https/);
  assert.throws(() => address('https://me:pw@a.dev'), /password/);
  assert.equal(address('http://127.0.0.1:3845/mcp'), 'http://127.0.0.1:3845/mcp');
});
test('keys lie encrypted, survive a restart, and a lost key can be started over', async t => {
  const data = await place(t),
    s = store(),
    v = new Vault({ data, store: s });
  await Promise.all([v.set('a', { keys: { K: 'very-secret' } }), v.set('b', { x: 1 })]);
  assert.ok(!(await readFile(path.join(data, 'links.sealed'))).includes('very-secret'));
  assert.deepEqual(await new Vault({ data, store: s }).get('a'), { keys: { K: 'very-secret' } });
  await v.drop('a');
  assert.deepEqual(await new Vault({ data, store: s }).get('a'), {});
  s.wipe();
  const w = new Vault({ data, store: s });
  await assert.rejects(w.get('b'), /gone/);
  await w.drop('b');
  await w.set('c', { x: 2 });
  assert.deepEqual(await w.get('c'), { x: 2 });
});
test('signing in once is enough, nothing secret reaches a page or the disk, and a wrong answer is refused', {
  skip: built,
}, async t => {
  const data = await place(t),
    a = await app(t),
    opened = [],
    vault = new Vault({ data, store: store() }),
    l = await new Links({
      data,
      vault,
      port: 1,
      out: async u => {
        opened.push(u);
      },
    }).load();
  t.after(() => l.end());
  const x = await l.add({ name: 'Tracker', url: a.url });
  await until(() => x.state === 'signin');
  assert.equal(opened.length, 0, 'nothing opens before the user asks');
  await l.signin(x.id);
  const u = new URL(opened[0]);
  assert.equal(u.searchParams.get('redirect_uri'), 'http://127.0.0.1:1/links/back');
  assert.ok(u.searchParams.get('code_challenge'));
  await assert.rejects(l.back(new URLSearchParams({ code: 'yes', state: 'made-up' })), /too old/);
  assert.equal(await l.back(new URLSearchParams({ code: 'yes', state: u.searchParams.get('state') })), 'Tracker');
  assert.equal(x.state, 'ready');
  assert.deepEqual(
    l.view()[0].tools.map(t => [t.name, t.reads]),
    [
      ['list_issues', true],
      ['create_issue', false],
      ['delete_issue', false],
    ],
  );
  assert.match((await l.call(x.id, 'list_issues', { team: 'A' })).content[0].text, /list_issues {"team":"A"}/);
  assert.ok(
    !JSON.stringify(l.view()).includes('hidden-token') &&
      !(await readFile(path.join(data, 'links.json'), 'utf8')).includes('hidden-token'),
  );
  const y = await l.add({ url: a.url, keys: { Authorization: 'hidden-token-1' } });
  await until(() => y.state === 'ready');
  const z = await l.add({ url: a.url, keys: { Authorization: 'wrong' } });
  await until(() => z.state === 'key');
  assert.match(z.why, /did not accept the key/);
  await l.drop(y.id);
  await l.drop(z.id);
  const again = await new Links({ data, vault, port: 1 }).load();
  t.after(() => again.end());
  assert.match(again.says(), /Tracker: list issues/);
  assert.match((await again.call(x.id, 'create_issue', {})).content[0].text, /create_issue/);
  await again.turn(x.id, false);
  assert.equal(again.says(), '');
  await assert.rejects(again.call(x.id, 'create_issue', {}), /turned off/);
  await again.drop(x.id);
  assert.deepEqual(await vault.get(x.id), {});
});
test('a program on this computer works too, gets its key, and says what is wrong', { skip: built }, async t => {
  const data = await place(t),
    file = path.join(data, 'app.mjs');
  await writeFile(
    file,
    `import { createInterface } from 'node:readline'; if (!process.env.MY_KEY) { console.error('MY_KEY is missing'); process.exit(1); } createInterface({ input: process.stdin }).on('line', s => { const m = JSON.parse(s); if (m.id === undefined) return; console.log(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: m.method === 'initialize' ? { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'x', version: '1' } } : m.method === 'tools/list' ? { tools: [{ name: 'hi', inputSchema: { type: 'object' } }] } : { content: [{ type: 'text', text: 'hi ' + process.env.MY_KEY.length + (process.env.OTHER_SECRET ?? '') }] } })); });`,
  );
  process.env.OTHER_SECRET = 'leak';
  t.after(() => {
    delete process.env.OTHER_SECRET;
  });
  const l = await new Links({ data, vault: new Vault({ data, store: store() }), port: 1, rest: 150 }).load();
  t.after(() => l.end());
  const bad = await l.add({ command: `"${process.execPath.replaceAll('\\', '/')}" "${file.replaceAll('\\', '/')}"` });
  await until(() => bad.state === 'failed');
  assert.match(bad.why, /MY_KEY is missing/);
  const none = await l.add({ command: 'no-such-program-here' });
  await until(() => none.state === 'failed');
  assert.match(none.why, /no-such-program-here/);
  const x = await l.add({ name: 'Mine', command: process.execPath, args: [file], keys: { MY_KEY: 'abcd' } });
  await until(() => x.state === 'ready');
  assert.equal((await l.call(x.id, 'hi', {})).content[0].text, 'hi 4', 'its own key, and none of Huddl’s surroundings');
  await until(() => !l.live.has(x.id));
  assert.equal((await l.call(x.id, 'hi', {})).content[0].text, 'hi 4', 'started again by itself');
  assert.ok(!JSON.stringify(l.view()).includes('abcd'));
});
// A program that dies when told to, and counts its lives in a file.
const MORTAL = `import { createInterface } from 'node:readline';
import { appendFileSync, readFileSync } from 'node:fs';
const [, , log] = process.argv; appendFileSync(log, 'x'); const life = readFileSync(log, 'utf8').length;
if (process.env.SICK && life > 1 && life < 3) process.exit(1);
createInterface({ input: process.stdin }).on('line', s => { const m = JSON.parse(s); if (m.id === undefined) return;
if (m.method === 'tools/call' && life === 1) process.exit(1);
console.log(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: m.method === 'initialize' ? { protocolVersion: m.params.protocolVersion, capabilities: { tools: {}, resources: {} }, serverInfo: { name: 'x', version: '1' }, instructions: 'Keeps tides. Never sleeps.' } : m.method === 'tools/list' ? { tools: [{ name: 'look', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } }, { name: 'make', inputSchema: { type: 'object' } }] } : m.method === 'resources/read' ? { contents: [{ uri: m.params.uri, text: 'behind it' }] } : { content: [{ type: 'text', text: 'life ' + life }] } })); });`;
test('one that dies is started again without a word, and nothing is done twice', { skip: built }, async t => {
  const data = await place(t),
    file = path.join(data, 'mortal.mjs'),
    l = await new Links({ data, vault: new Vault({ data, store: store() }), port: 1, again: [30, 30] }).load();
  t.after(() => l.end());
  await writeFile(file, MORTAL);
  const up = async (name, keys) => {
    const x = await l.add({ name, command: process.execPath, args: [file, path.join(data, name)], keys });
    await until(() => x.state === 'ready');
    return x;
  };
  const a = await up('reads');
  assert.equal(l.says(), '- reads: Keeps tides.', 'what it says of itself, in one sentence');
  assert.equal((await l.call(a.id, 'look', {}, undefined, true)).content[0].text, 'life 2', 'looking again is safe');
  assert.equal((await l.read(a.id, 'x://1'))[0].text, 'behind it');
  const b = await up('makes');
  await assert.rejects(l.call(b.id, 'make', {}, undefined, false), /Look whether it happened/);
  assert.equal((await l.call(b.id, 'make', {})).content[0].text, 'life 2');
  const c = await up('sick', { SICK: '1' });
  await assert.rejects(l.call(c.id, 'look', {}, undefined, true));
  await until(() => c.state === 'ready');
});
test('a key can be given later, and one inside an address or a command stays out of sight', {
  skip: built,
}, async t => {
  const data = await place(t),
    a = await app(t, { open: true }),
    vault = new Vault({ data, store: store() }),
    l = await new Links({ data, vault, port: 1 }).load(),
    KEY = 'made0up1secret2value3here';
  t.after(() => l.end());
  const x = await l.add({ name: 'Keyed', url: `${a.url}?key=${KEY}` });
  await until(() => x.state === 'ready');
  assert.equal(x.url, a.url);
  const y = await l.add({ name: 'Later', url: `${a.url}?key=$\{MY_KEY}`, lacks: ['MY_KEY'] });
  assert.equal(y.state, 'key');
  assert.deepEqual(l.view()[1].lacks, ['MY_KEY']);
  await assert.rejects(l.call(y.id, 'list_issues', { team: 'A' }), /needs a key from the user/);
  await assert.rejects(l.key(y.id, {}), /Fill in/);
  await l.key(y.id, { MY_KEY: KEY });
  await until(() => y.state === 'ready');
  const text = JSON.stringify(l.view()) + (await readFile(path.join(data, 'links.json'), 'utf8'));
  assert.ok(!text.includes(KEY));
  const wants = await app(t),
    z = await l.add({ name: 'Wants', url: wants.url, keys: { Authorization: 'old' } });
  await until(() => z.state === 'key');
  await l.key(z.id, { Authorization: 'hidden-token-1' });
  await until(() => z.state === 'ready');
});
test('an app can be for chosen agents only', async t => {
  const data = await place(t),
    l = new Links({ data, vault: new Vault({ data, store: store() }), port: 1 });
  l.items = [
    { id: 'a', name: 'Tracker', url: 'https://x.dev/mcp', on: true, state: 'ready', tools: TOOLS },
    { id: 'b', name: 'OpenUI', url: 'https://openui.lol/api/mcp', on: true, state: 'ready', tools: TOOLS },
  ];
  await l.allow('a', ['codex', 'codex', '']);
  assert.match(l.says('codex'), /Tracker/);
  assert.match(l.says('claude'), /^- OpenUI: .*before you design/);
  assert.throws(() => l.help('Tracker', '', 'claude'), /There is: OpenUI/);
  assert.throws(() => l.plan('Tracker', 'create_issue', {}, 'claude'), /Nothing by that name/);
  await l.allow('a', []);
  assert.match(l.says('claude'), /Tracker/);
});
test('one tool for every model: reading goes ahead, changing asks, and never in a thread shared with a guest', async t => {
  const data = await place(t),
    l = new Links({ data, vault: new Vault({ data, store: store() }), port: 1 }),
    calls = [];
  l.items = [{ id: 'a', name: 'Tracker', url: 'https://x.dev/mcp', on: true, state: 'ready', tools: TOOLS }];
  l.call = async (...a) => {
    calls.push(a.slice(0, 3));
    return { content: [{ type: 'text', text: 'fine' }] };
  };
  const room = {
    id: 'room',
    messages: [],
    acts: [],
    meta: { hands: true, access: 'ask', seats: [{ id: 's' }] },
    guest: () => room.meta.guest ?? null,
    mine: () => true,
    act(a) {
      const i = this.acts.findIndex(x => x.id === a.id);
      if (i < 0) this.acts.push(a);
      else this.acts[i] = a;
    },
    edit() {},
    tell() {},
    stopped: () => false,
    seat: id => ({ id }),
  };
  const desk = new Desk({
      data,
      port: 4749,
      thread: () => room,
      links: l,
      neo: () => ({ list: async () => [], call: async () => ({}) }),
      cua: { start: async () => {}, kill() {} },
    }),
    go = async a => {
      const r = await desk.ask(room, 's', 'apps', a);
      return (
        r.text ??
        (room.acts.find(x => x.id === r.act.id).state === 'waiting' ? 'waits' : (await r.job.done).content[0].text)
      );
    };
  assert.match(await go({}), /Tracker: list issues, create issue/);
  assert.match(await go({ app: 'tracker' }), /create_issue \(changes things\)/);
  assert.match(await go({ app: 'Tracker', tool: 'list_issues' }), /"team"/);
  await assert.rejects(go({ app: 'Tracker', tool: 'list_issues', args: {} }), /also needs: team/);
  await assert.rejects(go({ app: 'Other', tool: 'x', args: {} }), /There is: Tracker/);
  assert.equal(await go({ app: 'Tracker', tool: 'list_issues', args: { team: 'A' }, why: 'look' }), 'fine');
  assert.equal(await go({ app: 'Tracker', tool: 'create_issue', args: { t: 1 }, why: 'x' }), 'waits');
  assert.equal(room.acts.at(-1).title, 'Tracker: create issue');
  desk.clear(room);
  room.meta.access = 'auto';
  assert.equal(await go({ app: 'Tracker', tool: 'create_issue', args: {}, why: 'x' }), 'fine');
  assert.equal(await go({ app: 'Tracker', tool: 'delete_issue', args: {}, why: 'x' }), 'waits');
  desk.clear(room);
  room.meta.access = 'yolo';
  assert.equal(await go({ app: 'Tracker', tool: 'delete_issue', args: {}, why: 'x' }), 'fine');
  assert.equal(calls.length, 3);
  const listed = async () => (await handTools(desk, room)).find(x => x.name === 'apps');
  assert.ok(
    !(await listed()).description.includes('Tracker'),
    'the list is in the messages, where every model sees it',
  );
  room.meta.guest = { name: 'Dad' };
  await assert.rejects(go({}), /share/);
  assert.equal(await listed(), undefined);
});
test('every tool of the room is known as the room’s own, so no model has to ask for it twice', async () => {
  const at = f => readFile(new URL(`../src/${f}`, import.meta.url), 'utf8'),
    all = [...(await at('toolbox.mjs')).matchAll(/\btool\(\s*'(\w+)'/g)].map(m => m[1]),
    known = (await at('providers.mjs')).match(/room__\?\(([\w|]+)\)/)[1].split('|');
  assert.ok(all.length > 12);
  assert.deepEqual(
    all.filter(n => !known.includes(n)),
    [],
  );
});
test('on Windows the key is sealed by Windows itself', { skip: process.platform !== 'win32' }, async t => {
  const data = await place(t);
  await new Vault({ data }).set('a', { keys: { K: 'very-secret' } });
  assert.deepEqual(await new Vault({ data }).get('a'), { keys: { K: 'very-secret' } });
  assert.ok((await readFile(path.join(data, 'links.key'), 'utf8')).length > 100);
});
