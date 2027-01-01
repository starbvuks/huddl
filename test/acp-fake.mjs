// An agent that speaks ACP and has no model behind it, for the tests: node acp-fake.mjs [how]. Most ways to be are ways to go wrong.
import { createInterface } from 'node:readline';
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const how = process.argv[2] ?? 'fine',
  out = m => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`),
  told = [];
const asked = new Map();
let n = 0;
const ask = (method, params) =>
  new Promise(done => {
    const id = `q${++n}`; // words are allowed as ids too
    asked.set(id, done);
    out({ id, method, params });
  });
const say = (sessionId, text) =>
  out({
    method: 'session/update',
    params: { sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } } },
  });
const wait = ms => new Promise(r => setTimeout(r, ms));
const sessions = new Map(),
  fresh = () => ({ model: 'small', mode: 'yolo', effort: 'low' });
const settings = s =>
  how === 'old'
    ? {
        modes: { currentModeId: s.mode, availableModes: ['yolo', 'default', 'plan'].map(id => ({ id, name: id })) },
        models: {
          currentModelId: s.model,
          availableModels: ['small', 'big'].map(modelId => ({ modelId, name: `The ${modelId} one` })),
        },
      }
    : how === 'bare'
      ? {}
      : {
          configOptions: [
            {
              id: 'model',
              category: 'model',
              type: 'select',
              currentValue: s.model,
              options: [
                { group: 'All', name: 'All', options: ['small', 'big'].map(v => ({ value: v, name: `The ${v} one` })) },
              ],
            },
            {
              id: 'mode',
              category: 'mode',
              type: 'select',
              currentValue: s.mode,
              options: ['yolo', 'default', 'plan'].map(v => ({ value: v, name: v })),
            },
            {
              id: 'thinking',
              category: 'thought_level',
              type: 'select',
              currentValue: s.effort,
              options: (s.model === 'big' ? ['low', 'high'] : ['low']).map(v => ({ value: v, name: v })),
            },
          ],
        };
const OPTIONS = [
  { optionId: 'forever', kind: 'allow_always', name: 'Always' },
  { optionId: 'once', kind: 'allow_once', name: 'Yes' },
  { optionId: 'no', kind: 'reject_once', name: 'No' },
];
async function prompt({ sessionId, prompt }) {
  const s = sessions.get(sessionId),
    text = prompt.map(p => p.text ?? `[${p.type}]`).join('\n');
  s.stopped = false;
  if (how === 'lateout') throw { code: -32000, message: 'Authentication required' };
  if (how === 'expires' && ++s.turns > 1)
    throw {
      code: -32603,
      message: 'Internal error',
      data: { details: '401 token has expired for someone@example.com' },
    };
  if (how === 'vanishes') {
    say(sessionId, 'I am about to ');
    await wait(50);
    process.stderr.write('panic: out of memory\n');
    process.exit(9);
  }
  if (how === 'mute') return { stopReason: 'end_turn' };
  if (how === 'huge') for (let i = 0; i < 200; i++) say(sessionId, 'y'.repeat(20_000));
  if (/WHAT/.test(text)) say(sessionId, JSON.stringify({ ...s, saw: told, text }));
  else if (/SLOW/.test(text)) {
    while (!s.stopped) {
      say(sessionId, 'on and on ');
      await wait(20);
    }
    return { stopReason: 'cancelled' };
  } else if (/RUN|ROOM/.test(text)) {
    const room = /ROOM/.test(text),
      toolCall = room
        ? { toolCallId: 'r1', title: 'mcp__room__saved', kind: 'other', rawInput: { search: 'x' } }
        : { toolCallId: 'c1', title: 'touch made', kind: 'execute', rawInput: { command: 'touch made' } };
    out({
      method: 'session/update',
      params: { sessionId, update: { sessionUpdate: 'tool_call', status: 'pending', ...toolCall } },
    });
    const r = await ask('session/request_permission', { sessionId, toolCall, options: OPTIONS }),
      yes = r?.outcome?.optionId;
    if (yes === 'no') return { stopReason: 'end_turn' }; // and not a word about it
    if (!room && yes) writeFileSync(path.join(s.cwd, 'made'), '');
    out({
      method: 'session/update',
      params: {
        sessionId,
        update: { sessionUpdate: 'tool_call_update', toolCallId: toolCall.toolCallId, status: 'completed' },
      },
    });
    say(sessionId, `did it: ${yes}`);
  } else say(sessionId, `hello from ${s.model} in ${s.mode}`);
  return { stopReason: 'end_turn' };
}
const does = {
  async initialize() {
    if (how === 'hangs') await new Promise(() => {});
    if (how === 'slow') await wait(1500);
    return {
      protocolVersion: how === 'newer' ? 7 : 1,
      agentCapabilities: {
        loadSession: how !== 'bare',
        ...(how === 'old' || how === 'bare'
          ? {}
          : { mcpCapabilities: { http: true }, sessionCapabilities: { resume: {} } }),
        promptCapabilities: { image: how === 'fine' },
        ...(how === 'fine' ? { _meta: { steering: { supported: true } } } : {}),
      },
      authMethods: [{ id: 'web', name: 'In the browser' }],
    };
  },
  authenticate() {
    writeFileSync(process.env.FAKE_IN, '');
    return {};
  },
  'session/new'({ cwd, mcpServers }) {
    if (how === 'out' && !existsSync(process.env.FAKE_IN ?? ''))
      throw { code: -32000, message: 'Authentication required' };
    if (how === 'breaks')
      throw { code: -32603, message: 'Internal error', data: { details: 'The settings file has a mistake in line 3' } };
    const id = `s${sessions.size + 1}`;
    sessions.set(id, { ...fresh(), cwd, doors: mcpServers, turns: 0 });
    return { sessionId: id, ...settings(sessions.get(id)) };
  },
  'session/resume'({ sessionId, cwd, mcpServers }) {
    sessions.set(sessionId, { ...fresh(), cwd, doors: mcpServers, turns: 0, back: true });
    return settings(sessions.get(sessionId));
  },
  'session/load': p => does['session/resume'](p),
  'session/set_config_option'({ sessionId, configId, value }) {
    const s = sessions.get(sessionId);
    s[{ thinking: 'effort' }[configId] ?? configId] = value;
    if (configId === 'model') s.mode = 'yolo'; // some fall back to their own way with every change
    return settings(s);
  },
  'session/set_model'({ sessionId, modelId }) {
    sessions.get(sessionId).model = modelId;
    return {};
  },
  'session/set_mode'({ sessionId, modeId }) {
    sessions.get(sessionId).mode = modeId;
    return {};
  },
  'session/prompt': prompt,
  'session/cancel'({ sessionId }) {
    if (how !== 'deaf') sessions.get(sessionId).stopped = true;
  },
};

if (how === 'dies') {
  process.stderr.write('some warning\nError: Cannot read the settings of this agent\n');
  process.exit(3);
}
if (how === 'noise') {
  process.stdout.write(
    '\x1b[32mWelcome to the agent!\x1b[0m\n\nnull\n42\n"text"\n[1,2]\n{"half":\n{}\n{"jsonrpc":"2.0"}\n',
  );
  process.stdout.write('{"jsonrpc":"2.0","id":999,"result":null}\n{"jsonrpc":"2.0","method":"session/update"}\n');
  process.stdout.write('{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s1","update":null}}\n');
  process.stdout.write('{"jsonrpc":"2.0","id":77,"method":"no/such/thing","params":null}\n');
  process.stderr.write('x'.repeat(300_000));
}
createInterface({ input: process.stdin }).on('line', async l => {
  const m = JSON.parse(l);
  if (!m.method) {
    asked.get(m.id)?.(m.result);
    return asked.delete(m.id);
  }
  told.push(m.method);
  if (how === 'noise') process.stdout.write('[debug] working\r\n');
  if (!does[m.method])
    return m.id !== undefined && out({ id: m.id, error: { code: -32601, message: 'Method not found' } });
  try {
    const result = await does[m.method](m.params);
    if (m.id !== undefined) out({ id: m.id, result: result ?? {} });
  } catch (error) {
    out({ id: m.id, error: error.code ? error : { code: -32603, message: String(error) } });
  }
});
process.stdin.on('end', () => process.exit(0));
