// The two little programs between Huddl and agents that speak something else: the room's tools over stdio, and Pi.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readJson } from '../src/lines-in.mjs';
import { Providers } from '../src/providers.mjs';
import { AGENTS } from '../src/agents.mjs';

const BRIDGE = fileURLToPath(new URL('../src/bridge.mjs', import.meta.url));

test('messages are read whatever stands between them', async () => {
  const s = new PassThrough(),
    got = [];
  readJson(s, m => got.push(m), 100);
  s.write('hello\nnull\n12\n[1]\n"x"\n{"half\n{"a":1}\r\n{"b":"\u2028 and ');
  s.write('more"}\n');
  s.write(`{"long":"${'x'.repeat(200)}`);
  s.write(`${'x'.repeat(200)}"}\n{"c":"`);
  const euro = Buffer.from('€');
  s.write(euro.subarray(0, 1)); // one sign that comes in two parts
  s.write(euro.subarray(1));
  s.end('"}');
  await new Promise(r => s.on('close', r));
  assert.deepEqual(got, [{ a: 1 }, { b: '\u2028 and more' }, { c: '€' }]);
});

async function bridge(t, answer) {
  const saw = [],
    server = http.createServer((q, r) => {
      let b = '';
      q.on('data', d => {
        b += d;
      });
      q.on('end', () => {
        saw.push(JSON.parse(b));
        answer(JSON.parse(b), r);
      });
    });
  await new Promise(r => server.listen(0, '127.0.0.1', () => r(null)));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address()),
    c = spawn(process.execPath, [BRIDGE, `http://127.0.0.1:${port}/desk/abc-1`], { stdio: 'pipe' }),
    got = [];
  t.after(() => {
    c.kill();
    server.close();
  });
  readJson(c.stdout, m => got.push(m));
  return { c, got, saw, over: new Promise(r => c.on('close', r)) };
}
test('the bridge passes on every message, in whatever order they are answered, and ends with what started it', async t => {
  const { c, got, saw, over } = await bridge(t, (m, r) => {
    if (m.id === undefined) return r.writeHead(202).end();
    setTimeout(
      () => r.end(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: m.method })),
      m.method === 'slow' ? 150 : 0,
    );
  });
  c.stdin.write('{"id":1,"method":"slow"}\n{"id":"b","method":"quick"}\nrubbish\nnull\n{"method":"notif');
  c.stdin.end('ied"}\n');
  assert.equal(await over, 0);
  assert.deepEqual(
    got.map(m => [m.id, m.result]),
    [
      ['b', 'quick'],
      [1, 'slow'],
    ],
  );
  assert.equal(saw.length, 3);
});
test('when Huddl is gone or answers rubbish the agent hears that', async t => {
  const { c, got, over } = await bridge(t, (m, r) => (m.id === 1 ? r.end('<html>') : r.destroy()));
  c.stdin.end('{"id":1,"method":"x"}\n{"id":2,"method":"x"}\n');
  assert.equal(await over, 0);
  assert.deepEqual(
    got.map(m => m.error.message),
    Array(2).fill('Huddl does not answer right now.'),
  );
});
test('the bridge goes nowhere but to a desk on this computer', async () => {
  for (const to of [
    'http://example.com/desk/a',
    'http://127.0.0.1:80/other',
    '',
    'http://127.0.0.1:80@example.com/desk/a',
  ])
    assert.equal(await new Promise(r => spawn(process.execPath, [BRIDGE, to]).on('close', r)), 2, to);
});

/* ---------- Pi ---------- */
// In the words of its own pages (docs/rpc.md, 1.12.0).
const PI = `#!${process.execPath}
const fs = require('fs'), a = process.argv.slice(2), how = process.env.FAKE_PI, dir = process.env.FAKE_PI_DIR;
const out = m => process.stdout.write(JSON.stringify(m) + '\\n'), id = a[a.indexOf('--session-id') + 1], file = dir + '/' + id;
let model = { provider: 'p', id: 'small', name: 'Small', contextWindow: 1000 }, level = 'low', cut = false, busy = false, waits = {};
const count = () => (fs.existsSync(file) ? 2 : 0), wait = ms => new Promise(r => setTimeout(r, ms));
if (how === 'dies') { console.error('Error: bad settings.json'); process.exit(1); }
const part = delta => out({ type: 'message_update', message: {}, assistantMessageEvent: { type: 'text_delta', delta } });
const over = more => { out({ type: 'message_end', message: { role: 'assistant', usage: { input: 10, output: 5, totalTokens: 15, cost: { total: 0.01 } }, ...more } }); out({ type: 'agent_end', willRetry: false }); busy = false; if (how !== 'old') out({ type: 'agent_settled' }); };
async function run(text) {
  fs.writeFileSync(file, ''); busy = true; cut = false;
  if (/BREAK/.test(text)) return over({ stopReason: 'error', errorMessage: 'No API key found for p' });
  if (/SLOW/.test(text)) { while (!cut) { part('on '); await wait(20); } return over({ stopReason: 'aborted' }); }
  if (/RUN/.test(text)) {
    out({ type: 'extension_ui_request', id: 'other', method: 'select', title: 'Somebody else', options: ['a'] });
    const other = await new Promise(r => (waits.other = r));
    out({ type: 'extension_ui_request', id: 'q', method: 'confirm', title: 'huddl:tool', message: JSON.stringify({ id: 'c1', tool: 'bash', input: { command: 'ls' } }) });
    const yes = await new Promise(r => (waits.q = r));
    out({ type: 'tool_execution_start', toolCallId: 'c1', toolName: 'bash', args: { command: 'ls' } });
    out({ type: 'tool_execution_end', toolCallId: 'c1', toolName: 'bash', isError: !yes.confirmed, result: { content: [{ type: 'text', text: 'files' }] } });
    part('ran: ' + yes.confirmed + ', the other: ' + JSON.stringify(other.cancelled));
    return over({ stopReason: 'stop' });
  }
  part('hello from ' + model.id + ' at ' + level); over({ stopReason: 'stop' });
}
const does = {
  get_state: () => ({ model, thinkingLevel: level, messageCount: count(), isStreaming: busy, isCompacting: false }),
  get_available_models: () => ({ models: [model, { provider: 'p', id: 'big', name: 'Big', contextWindow: 9 }].filter((m, i, l) => l.findIndex(x => x.id === m.id) === i) }),
  get_available_thinking_levels: () => { if (how === 'old') throw Error('Unknown command'); return { levels: ['off', 'low', 'high'] }; },
  set_model: m => (model = { provider: m.provider, id: m.modelId, name: m.modelId }),
  set_thinking_level: m => { level = m.level; },
  prompt: m => { setTimeout(() => run(m.message), 5); return {}; },
  abort: () => { cut = true; },
};
console.log('Welcome to Pi');
let s = '';
process.stdin.on('data', d => { s += d; let i; while ((i = s.indexOf('\\n')) >= 0) { const m = JSON.parse(s.slice(0, i)); s = s.slice(i + 1);
  if (m.type === 'extension_ui_response') { waits[m.id]?.(m); continue; }
  try { const data = does[m.type](m); out({ type: 'response', id: m.id, command: m.type, success: true, data }); } catch (e) { out({ type: 'response', id: m.id, command: m.type, success: false, error: e.message }); } } });
process.stdin.on('end', () => process.exit(0));
`;
const unix = { skip: process.platform === 'win32' && 'a script cannot stand in for a program there' };
function pi(t, how) {
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'pi-'))),
    was = process.env.PATH,
    asks = [];
  for (const d of ['data/empty', 'work', 'bin', 'kept']) mkdirSync(path.join(dir, d), { recursive: true });
  writeFileSync(path.join(dir, 'bin/pi'), PI);
  chmodSync(path.join(dir, 'bin/pi'), 0o755);
  Object.assign(process.env, {
    PATH: `${dir}/bin${path.delimiter}${was}`,
    FAKE_PI: how,
    FAKE_PI_DIR: path.join(dir, 'kept'),
  });
  const p = new Providers(path.join(dir, 'data/empty'));
  t.mock.method(console, 'error', () => {});
  t.after(() => {
    p.kill();
    process.env.PATH = was;
    delete process.env.FAKE_PI;
    delete process.env.FAKE_PI_DIR;
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  p.put('pi', AGENTS.pi);
  const seat = {
    provider: 'pi',
    model: 'p/big',
    effort: 'high',
    fast: false,
    full: true,
    folder: path.join(dir, 'work'),
    yes: true,
    permit: async q => {
      asks.push(q);
      return seat.yes ? { yes: true } : { yes: false, say: 'Not that.' };
    },
  };
  return { p, seat, asks, a: p.agent(seat, 'You are Test.') };
}
const quiet = () => {};
test('Pi sits in the room like the others: models, efforts, questions, stop and a rest', unix, async t => {
  const { p, seat, asks, a } = pi(t, 'fine');
  assert.deepEqual(
    (await p.offers('pi')).map(m => [m.id, m.name]),
    [
      ['p/small', 'Small'],
      ['p/big', 'Big'],
    ],
  );
  assert.deepEqual(await p.efforts('pi', 'p/big'), { efforts: ['off', 'low', 'high'], effort: 'low' });
  assert.match(await a.turn('hi', quiet), /hello from big at high/);
  assert.match(await a.turn('RUN', quiet), /ran: true, the other: true/);
  assert.equal(asks[0].command, 'ls');
  seat.yes = false;
  assert.match(await a.turn('RUN', quiet), /ran: false/);
  let had = '';
  const going = a.turn('SLOW', x => {
    had = x;
  });
  while (!had) await new Promise(r => setTimeout(r, 10));
  a.abort();
  await assert.rejects(going, /stopped/);
  assert.match(await a.turn('hi', quiet), /hello/);
  p.agentIn('pi', seat.folder).renew('it rests');
  assert.match(await a.turn('hi', quiet), /hello from big/);
  await assert.rejects(a.turn('BREAK', quiet), /Pi is signed out/);
});
test('an older Pi that does not say when it is done, and knows no levels', unix, async t => {
  const { p, a } = pi(t, 'old');
  assert.deepEqual((await p.efforts('pi', 'p/big')).efforts, []);
  assert.match(await a.turn('hi', quiet), /hello/);
});
test('a Pi that cannot start says why', unix, async t => {
  await assert.rejects(pi(t, 'dies').a.turn('hi', quiet), /bad settings\.json/);
});
test('what Pi is given stands beside the adapter', () => {
  for (const f of ['pi-asks.js', 'omp.yml'])
    assert.ok(existsSync(fileURLToPath(new URL(`../src/${f}`, import.meta.url))), f);
});
