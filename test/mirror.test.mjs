// The way into a previewed app: the helper gets in, the app notices nothing, and nobody else comes through.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { gzipSync } from 'node:zlib';
import { Mirrors, roomFor, withHelper } from '../src/mirror.mjs';

const listen = async handler => {
  const s = http.createServer(handler);
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  return s;
};
const ask = (url, headers = {}, more = {}) =>
  new Promise((ok, no) => {
    const u = new URL(url),
      q = http.request(
        { host: u.hostname, port: u.port, path: u.pathname + u.search, method: more.method ?? 'GET', headers },
        r => {
          let s = '';
          r.on('data', c => (s += c));
          r.on('end', () => ok({ code: r.statusCode, headers: r.headers, text: s }));
        },
      );
    q.on('error', no);
    q.end(more.body);
  });
async function app(t, handler, more = {}) {
  const s = await listen(handler),
    { port } = s.address(),
    m = new Mirrors({ ports: more.ports ?? [], may: more.may ?? (() => false) });
  t.after(() => {
    m.stop();
    s.closeAllConnections();
    s.close();
  });
  return { port, m, at: await m.to(port) };
}
const PAGE = '<!doctype html><html><head><title>Büro</title></head><body>Hi</body></html>',
  FRAME = { 'sec-fetch-dest': 'iframe', 'sec-fetch-site': 'same-site', 'sec-fetch-mode': 'navigate' };

test('a page gets the helper first, and keeps its letters', async t => {
  const { at } = await app(t, (_q, r) => {
    r.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'x-frame-options': 'DENY',
      'content-length': Buffer.byteLength(PAGE),
    });
    r.end(PAGE);
  });
  const got = await ask(`${at}/`, FRAME);
  assert.match(got.text, /<head><script src="\/\.huddl\/inside\.js"><\/script><title>Büro/);
  assert.equal(got.headers['x-frame-options'], undefined);
  const js = await ask(`${at}/.huddl/inside.js`);
  assert.match(js.headers['content-type'], /javascript/);
  assert.ok(js.text.length > 500);
});
test('a packed page is unpacked, and what is not a page goes through as it is', async t => {
  const zip = gzipSync(PAGE);
  const { at } = await app(t, (q, r) => {
    if (q.url === '/data') return r.writeHead(200, { 'content-type': 'text/html' }).end('<head>');
    r.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' }).end(zip);
  });
  assert.match((await ask(`${at}/`, FRAME)).text, /inside\.js/);
  assert.equal(
    (await ask(`${at}/data`, { 'sec-fetch-dest': 'empty' })).text,
    '<head>',
    'a piece of a page a script asked for',
  );
});
test('the app sees its own address, and what it answers points back here', async t => {
  let seen;
  const { at, port } = await app(t, (q, r) => {
    seen = q.headers;
    r.writeHead(302, {
      location: `http://localhost:${port}/next`,
      'set-cookie': ['a=1; Path=/; Secure; SameSite=None; Domain=localhost', 'b=2; HttpOnly'],
    }).end();
  });
  const got = await ask(
    `${at}/x`,
    { origin: at, referer: `${at}/y`, 'sec-fetch-site': 'same-origin' },
    { method: 'POST', body: 'z' },
  );
  assert.equal(seen.host, `127.0.0.1:${port}`);
  assert.equal(seen.origin, `http://127.0.0.1:${port}`);
  assert.equal(seen.referer, `http://127.0.0.1:${port}/y`);
  assert.equal(got.headers.location, `${at}/next`);
  assert.deepEqual(got.headers['set-cookie'], ['a=1; Path=/', 'b=2; HttpOnly']);
});
test('no other site comes through, not under another name and not with its own origin', async t => {
  let n = 0;
  const { at } = await app(t, (_q, r) => {
    n++;
    r.end('secret');
  });
  const { port } = new URL(at);
  assert.equal((await ask(`${at}/`, { host: `evil.example:${port}` })).code, 403);
  assert.equal((await ask(`${at}/`, { origin: 'https://evil.example' })).code, 403);
  assert.equal((await ask(`${at}/`, { 'sec-fetch-site': 'cross-site' })).code, 403);
  assert.equal(n, 0);
});
test('Huddl is never shown, and cannot be reached through an app that is', async t => {
  const huddl = await listen((_q, r) => r.end('the user')),
    api = await listen((q, r) => r.end(`hello ${q.headers.origin}`));
  t.after(() => {
    huddl.close();
    api.close();
  });
  const H = huddl.address().port,
    A = api.address().port,
    ports = [H];
  const { at, m, port } = await app(t, (_q, r) => r.end('app'), { ports, may: async p => p === A || p === H });
  assert.equal(await m.to(H), '');
  assert.equal((await ask(`${at}/.huddl/to/${H}/api/threads`)).code, 404);
  assert.equal((await ask(`${at}/.huddl/to/1/`)).code, 404);
  const got = await ask(`${at}/.huddl/to/${A}/orders`, { origin: at });
  assert.equal(got.text, `hello http://127.0.0.1:${port}`, 'another server of the project knows it as the app');
  assert.ok(ports.includes(+new URL(at).port), 'and what shows it is never listed as an app itself');
});
test('a rule against scripts leaves room for the helper and for nothing else', () => {
  const at = 'http://127.0.0.1:15173';
  assert.deepEqual(roomFor("default-src 'self'; frame-ancestors 'none'", at), {
    policy: `default-src 'self'; script-src 'self' ${at}/.huddl/`,
    nonce: '',
  });
  assert.deepEqual(roomFor("script-src 'nonce-abc' 'strict-dynamic'", at), {
    policy: "script-src 'nonce-abc' 'strict-dynamic'",
    nonce: 'abc',
  });
  assert.equal(roomFor("script-src 'none'", at).policy, `script-src ${at}/.huddl/`);
  assert.match(withHelper('<p>', 'abc'), /^<script src="\/\.huddl\/inside\.js" nonce="abc">/);
});
test('what stays open goes through in both directions, for the page itself only', async t => {
  const { at, m } = await app(t, (_q, r) => r.end());
  const target = net.createServer(s =>
    s.once('data', d => {
      s.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
      s.write(String(d).match(/origin: (.*)/i)[1]);
      s.on('data', x => s.write(`back ${x}`));
    }),
  );
  await new Promise(r => target.listen(0, '127.0.0.1', r));
  t.after(() => target.close());
  [...m.on.values()][0].port = target.address().port;
  const talk = origin =>
    new Promise(ok => {
      let all = '';
      const s = net.connect(+new URL(at).port, '127.0.0.1', () =>
        s.write(
          `GET /hmr HTTP/1.1\r\nHost: ${new URL(at).host}\r\nOrigin: ${origin}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`,
        ),
      );
      s.on('data', d => {
        all += d;
        if (all.includes('101') && !all.includes('back')) s.write('ping');
        else s.destroy();
      });
      s.on('close', () => ok(all));
    });
  const got = await talk(at);
  assert.match(got, /101 Switching/);
  assert.match(got, /back ping/);
  assert.match(await talk('https://evil.example'), /403/);
});
