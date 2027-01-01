// An engine nobody talks to ends, with everything it has open, and the conversation goes on where it was.
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

const WIN = process.platform === 'win32',
  dir = mkdtempSync(path.join(tmpdir(), 'rest-')),
  bin = path.join(dir, 'bin'),
  log = path.join(dir, 'log');
mkdirSync(bin);
// A stand-in for OpenCode: its conversations are files, so another one of it finds them. "run" leaves a command running.
writeFileSync(
  path.join(bin, 'opencode'),
  `#!${process.execPath}
const fs = require('node:fs'), { spawn } = require('node:child_process'), D = ${JSON.stringify(dir)};
fs.appendFileSync(${JSON.stringify(log)}, 'start ' + process.pid + '\\n');
const say = o => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\\n');
let b = '', n = 0;
process.stdin.on('data', d => {
  b += d;
  const l = b.split('\\n');
  b = l.pop();
  for (const x of l.filter(Boolean).map(JSON.parse)) {
    const p = x.params ?? {}, f = D + '/' + p.sessionId, ok = result => say({ id: x.id, result });
    if (x.method) fs.appendFileSync(${JSON.stringify(log)}, x.method + '\\n');
    if (x.method === 'initialize') ok({ agentCapabilities: { sessionCapabilities: { resume: {} } } });
    else if (x.method === 'session/new') {
      const sessionId = 's' + process.pid + '-' + ++n;
      fs.writeFileSync(D + '/' + sessionId, '[]');
      ok({ sessionId, configOptions: [] });
    } else if (x.method === 'session/resume')
      fs.existsSync(f) ? ok({ configOptions: [] }) : say({ id: x.id, error: { code: 1, message: 'no such session' } });
    else if (x.method === 'session/set_config_option') ok({ configOptions: [] });
    else if (x.method === 'session/prompt') {
      const said = [...JSON.parse(fs.readFileSync(f, 'utf8')), p.prompt[0].text.split('\\n').pop()];
      fs.writeFileSync(f, JSON.stringify(said));
      if (said.at(-1) === 'run') spawn('/bin/sh', ['-c', 'sleep 20; true'], { stdio: 'ignore' });
      say({ method: 'session/update', params: { sessionId: p.sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: said.join(' ') } } } });
      setTimeout(() => ok({ stopReason: 'end_turn' }), said.at(-1) === 'slow' ? 400 : 5);
    } else if (x.id !== undefined) ok({});
  }
});
`,
);
chmodSync(path.join(bin, 'opencode'), 0o755);
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
const { Providers, hiccup } = await import('../src/providers.mjs');
mkdirSync(path.join(dir, 'room'));
const all = new Providers(path.join(dir, 'room')),
  agent = () =>
    all.agent(
      {
        provider: 'opencode',
        model: '',
        effort: '',
        full: true,
        folder: dir,
        permit: async () => ({ yes: false }),
        over() {},
        running: () => false,
      },
      'Be brief.',
    ),
  talk = (a, t) => a.turn(t, () => {}),
  starts = () => readFileSync(log, 'utf8').match(/^start/gm).length;
after(() => {
  all.kill();
  rmSync(dir, { recursive: true, force: true });
});

test('it ends when nobody talks, and two of them go on where each was', { skip: WIN }, async () => {
  const a = agent(),
    b = agent();
  assert.equal(await talk(a, 'one'), 'one');
  assert.equal(await talk(b, 'uno'), 'uno');
  const was = starts();
  assert.equal(await a.rpc.rest(), true);
  assert.equal(a.rpc.child, null);
  assert.equal(a.fresh, false, 'nobody is told everything again');
  assert.deepEqual(await Promise.all([talk(a, 'two'), talk(b, 'dos')]), ['one two', 'uno dos']);
  assert.equal(starts(), was + 1);
  assert.equal(await a.rpc.rest(), true);
  assert.equal(await talk(a, 'three'), 'one two three');
});
test('it knows what it was told about the room, and hears it again once after an update', { skip: WIN }, async () => {
  const a = agent();
  await talk(a, 'one');
  assert.equal(a.told, 'Be brief.');
  a.brief = 'Be briefer.';
  await talk(a, 'two');
  assert.equal(a.told, 'Be brief.');
  a.anew = true;
  assert.equal(await talk(a, 'three'), 'one two three');
  assert.equal(a.told, 'Be briefer.');
  assert.equal(a.anew, false);
});
test('it does not end in the middle of an answer', { skip: WIN }, async () => {
  const a = agent(),
    going = talk(a, 'slow');
  await new Promise(r => setTimeout(r, 200));
  assert.equal(await a.rpc.rest(), false);
  assert.equal(await going, 'slow');
});
test('a conversation that is gone is said to be lost, and the next one starts anew', { skip: WIN }, async () => {
  const a = agent();
  await talk(a, 'one');
  rmSync(path.join(dir, a.session));
  assert.equal(await a.rpc.rest(), true);
  await assert.rejects(talk(a, 'two'), /memory of the room was lost/);
  assert.equal(a.fresh, true);
  assert.equal(await talk(a, 'again'), 'again');
});
test('an engine that ended by itself loses nothing either', { skip: WIN }, async () => {
  const a = agent();
  await talk(a, 'one');
  a.rpc.child.kill('SIGKILL');
  await new Promise(r => a.rpc.child.once('close', r));
  assert.equal(await talk(a, 'two'), 'one two');
});
test('it stays while something a model started in there is running', { skip: WIN }, async () => {
  const a = agent();
  await talk(a, 'run');
  assert.equal(await a.rpc.rest(), false);
  assert.ok(a.rpc.child);
});

// Cursor says its servers stumbled as if that were the answer, and ends well.
writeFileSync(
  path.join(bin, 'cursor-agent'),
  `#!${process.execPath}
const a = process.argv, back = a[a.indexOf('--resume') + 1], was = a.includes('--resume');
let t = '';
process.stdin.on('data', d => (t += d)).on('end', () => {
  const session_id = was ? back : 'c' + process.pid, text = t.endsWith('stumble') ? 'Error: RetriableError: [resource_exhausted] Error' : (was ? 'still ' : 'new ') + session_id;
  const say = o => process.stdout.write(JSON.stringify({ session_id, ...o }) + '\\n');
  say({ type: 'assistant', timestamp_ms: 1, message: { content: [{ type: 'text', text }] } });
  say({ type: 'result', subtype: 'success', is_error: false, result: text });
});
`,
);
chmodSync(path.join(bin, 'cursor-agent'), 0o755);
test('a stumble of the servers is no answer, and the conversation is still there', { skip: WIN }, async () => {
  const a = all.agent({ provider: 'cursor', model: 'x', effort: '', full: true, folder: dir }, 'Be brief.');
  const first = (await talk(a, 'one')).split(' ').pop();
  await assert.rejects(talk(a, 'stumble'), /resource_exhausted/);
  assert.equal(await talk(a, 'two'), `still ${first}`);
  for (let i = 0; i < 3; i++) await assert.rejects(talk(a, 'stumble'), /resource_exhausted/);
  assert.equal(a.fresh, true, 'when it does not pass, the next try starts anew');
  assert.equal(hiccup('The log said "Error: RetriableError: [resource_exhausted] Error", so I fixed the retry.'), null);
});
