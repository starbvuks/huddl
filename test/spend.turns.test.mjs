// What a whole turn leaves behind, with stand-ins for the providers' programs that report as the real ones do.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { Providers, keepBook } from '../src/providers.mjs';
import { Spend } from '../src/spend.mjs';

const HEAD = `#!${process.execPath}
const say = o => process.stdout.write(JSON.stringify(o) + '\\n'), fs = require('node:fs');
let b = '';
const each = f => process.stdin.on('data', d => { b += d; const l = b.split('\\n'); b = l.pop(); for (const x of l) if (x) f(JSON.parse(x)); }).on('end', () => process.exit());
`;
// Its totals run on in the process and are saved with the conversation, as Claude does it.
const CLAUDE = `${HEAD}
const at = process.argv.indexOf('--resume'), id = at < 0 ? 'c' + process.pid : process.argv[at + 1], f = process.env.SPEND_DIR + '/' + id;
let sum = at < 0 ? { n: 0, turns: 0, kid: 0, cost: 0 } : JSON.parse(fs.readFileSync(f, 'utf8'));
each(m => {
  if (m.request?.subtype === 'initialize') return;
  if (m.type === 'control_request') return end(3);
  if (m.type !== 'user') return;
  const text = m.message.content[0].text;
  say({ type: 'assistant', session_id: id, message: { content: [{ type: 'text', text: 'Hm' }] } });
  if (!text.endsWith('wait')) end(text.endsWith('help') ? 10 : 1, text.endsWith('help') ? 700 : 0);
});
function end(n, kid = 0) {
  sum = { n: sum.n + n, turns: sum.turns + 1, kid: sum.kid + kid, cost: sum.cost + n + (kid ? 1 : 0) };
  fs.writeFileSync(f, JSON.stringify(sum));
  say({ type: 'result', subtype: 'success', session_id: id, result: 'Done', total_cost_usd: sum.cost,
    usage: { input_tokens: n, cache_read_input_tokens: 100, cache_creation_input_tokens: 0, output_tokens: 5 * n },
    modelUsage: { m: { inputTokens: sum.n, cacheReadInputTokens: 100 * sum.turns, cacheCreationInputTokens: 0, outputTokens: 5 * sum.n, costUSD: sum.n },
      ...(sum.kid ? { small: { inputTokens: sum.kid, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, outputTokens: 7, costUSD: 1 } } : {}) } });
}`;
const CODEX = `${HEAD}
if (process.argv[2] !== 'app-server') { console.log('[]'); process.exit(); }
let n = 0, turn = 0; const total = {};
const use = (threadId, turnId, i, o) => {
  const t = (total[threadId] ??= { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, reasoningOutputTokens: 0 }), last = { inputTokens: i, cachedInputTokens: i / 2, outputTokens: o, reasoningOutputTokens: 1 };
  for (const k in t) t[k] += last[k];
  for (let k = 0; k < 2; k++) say({ method: 'thread/tokenUsage/updated', params: { threadId, turnId, tokenUsage: { total: t, last, modelContextWindow: 9 } } });
};
each(m => {
  if (m.id === undefined) return;
  if (m.method !== 'turn/start') return say({ id: m.id, result: { thread: { id: 'th' + ++n }, data: [] } });
  const threadId = m.params.threadId, id = 'turn' + ++turn;
  say({ id: m.id, result: { turn: { id } } });
  use(threadId, id, 100, 10);
  say({ method: 'thread/started', params: { thread: { id: 'kid' + turn, parentThreadId: threadId, model: 'small' } } });
  use('kid' + turn, 'k', 40, 4);
  use(threadId, id, 200, 20);
  say({ method: 'item/completed', params: { threadId, turnId: id, item: { type: 'agentMessage', id: 'a', text: 'Done' } } });
  say({ method: 'turn/completed', params: { threadId, turn: { id, status: 'completed' } } });
});`;
const OPENCODE = `${HEAD}
let cost = 0;
each(x => {
  const ok = result => say({ jsonrpc: '2.0', id: x.id, result });
  if (x.method === 'initialize') ok({ agentCapabilities: {} });
  else if (x.method === 'session/new') ok({ sessionId: 's1', configOptions: [] });
  else if (x.method === 'session/prompt') {
    cost += 0.25;
    const up = update => say({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: 's1', update } });
    up({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Done' } });
    up({ sessionUpdate: 'usage_update', used: 10, size: 100, cost: { amount: cost, currency: 'USD' } });
    setTimeout(() => ok({ stopReason: 'end_turn', usage: { inputTokens: 9, outputTokens: 2, thoughtTokens: 3, cachedReadTokens: 6, totalTokens: 20 } }), 5);
  } else if (x.id !== undefined) ok({});
});`;
const dir = mkdtempSync(path.join(os.tmpdir(), 'spend-turns-')),
  was = process.env.PATH,
  unix = { skip: process.platform === 'win32' && 'a script cannot stand in for a program there' };
for (const d of ['bin', 'room', 'spend']) mkdirSync(path.join(dir, d));
for (const [n, s] of Object.entries({ claude: CLAUDE, codex: CODEX, opencode: OPENCODE })) {
  writeFileSync(path.join(dir, 'bin', n), s);
  chmodSync(path.join(dir, 'bin', n), 0o755);
}
Object.assign(process.env, { PATH: `${path.join(dir, 'bin')}${path.delimiter}${was}`, SPEND_DIR: dir });
const all = new Providers(path.join(dir, 'room')),
  spend = new Spend({
    dir: path.join(dir, 'spend'),
    place: s => () => ({ who: s.name, why: s.own ? 'own' : 'answer' }),
  }),
  file = () => readdirSync(path.join(dir, 'spend')).find(f => /^\d/.test(f)),
  lines = who =>
    file()
      ? readFileSync(path.join(dir, 'spend', file()), 'utf8')
          .trim()
          .split('\n')
          .map(l => JSON.parse(l))
          .filter(l => l.who === who)
      : [],
  agent = (provider, name, more = {}) =>
    all.agent(
      {
        provider,
        name,
        model: 'm',
        effort: '',
        over() {},
        running: () => false,
        permit: async () => ({ yes: true }),
        ...more,
      },
      'Be brief.',
    ),
  talk = (a, text) => a.turn(text, () => {}),
  few = l =>
    l.map(({ in: i, hit, out, cost, model, go, cut }) => ({
      i,
      hit,
      out,
      cost,
      model,
      ...(go && { go }),
      ...(cut && { cut }),
    }));
keepBook(spend);
all.warm.take = async () => null;
test.after(() => {
  all.kill();
  process.env.PATH = was;
  delete process.env.SPEND_DIR;
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

test('Claude: every turn for itself, helpers apart, also after its program was started again', unix, async () => {
  const a = agent('claude', 'Ann', { full: true });
  await talk(a, 'one');
  await talk(a, 'help');
  a.close();
  await talk(a, 'three');
  assert.deepEqual(few(lines('Ann')), [
    { i: 1, hit: 100, out: 5, cost: 1, model: 'm' },
    { i: 10, hit: 100, out: 50, cost: 11, model: 'm' },
    { i: 700, hit: 0, out: 7, cost: undefined, model: 'small', go: 2 },
    { i: 1, hit: 100, out: 5, cost: 1, model: 'm' },
  ]);
  a.close();
});
test('Claude: one that was stopped still says what it used', unix, async () => {
  const a = agent('claude', 'Bob', { full: true }),
    going = talk(a, 'wait');
  setTimeout(() => a.abort(), 400);
  await assert.rejects(going, /stopped/);
  for (let i = 0; i < 200 && !lines('Bob').length; i++) await new Promise(r => setTimeout(r, 10));
  assert.deepEqual(
    few(lines('Bob')).map(({ i, cut }) => ({ i, cut })),
    [{ i: 3, cut: 1 }],
  );
  a.close();
});
test('Codex: what is told twice counts once, and each helper has its own line', unix, async () => {
  const a = agent('codex', 'Cy');
  await talk(a, 'one');
  await talk(a, 'two');
  const turn = { i: 150, hit: 150, out: 30, cost: undefined, model: 'm' },
    kid = { i: 20, hit: 20, out: 4, cost: undefined, model: 'small', go: 2 };
  assert.deepEqual(few(lines('Cy')), [turn, kid, turn, kid]);
});
test('OpenCode: the cost runs on for the conversation, the tokens do not', unix, async () => {
  const a = agent('opencode', 'Di', { full: true, folder: dir });
  await talk(a, 'one');
  await talk(a, 'two');
  assert.deepEqual(few(lines('Di')), Array(2).fill({ i: 9, hit: 6, out: 5, cost: 0.25, model: 'm' }));
});
test("Huddl's own small questions count as its own", unix, async () => {
  await all.quick.ask('m', 'Sort it.', 'one').catch(() => {});
  const [l] = lines(undefined);
  assert.deepEqual([l.why, l.in, l.provider], ['own', 1, 'claude']);
  all.quick.close();
});
