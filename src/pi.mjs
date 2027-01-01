// Pi does not speak ACP. It has a protocol of its own (pi --mode rpc), and this little program stands between the two: ACP on this side, a Pi for each conversation on the other.
// Written from Pi's own pages (docs/rpc.md, rpc-commands.md, json.md, rpc-extension-ui.md). Started by acp.mjs, never by hand.
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { end, start } from './platform.mjs';
import { readJson } from './lines-in.mjs';

const ASKS = fileURLToPath(new URL('./pi-asks.js', import.meta.url)),
  MARK = 'huddl:'; // how a question of our add-on is told from one of somebody else's
const say = m => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`);
const wrong = (message, code = -32603) => Object.assign(new Error(message), { code });
/** @type {Map<string, Pi>} */
const all = new Map();
let n = 0;
const asked = new Map(); // what the room was asked and has not answered
const ask = (method, params) =>
  new Promise(done => {
    const id = `pi-${++n}`;
    asked.set(id, done);
    say({ id, method, params });
  });
const tell = (sessionId, update) => say({ method: 'session/update', params: { sessionId, update } });
const text = r =>
  (Array.isArray(r?.content) ? r.content : [])
    .map(c => (typeof c?.text === 'string' ? c.text : ''))
    .filter(Boolean)
    .join('\n');
const KINDS = { read: 'read', ls: 'read', grep: 'search', find: 'search', bash: 'execute', powershell: 'execute' },
  kindOf = tool => KINDS[tool] ?? (tool === 'edit' || tool === 'write' ? 'edit' : 'other'),
  told = (tool, args = {}) => ({
    title: tool,
    kind: kindOf(tool),
    rawInput: inRoomWords(tool, args),
    ...(typeof args.path === 'string' ? { locations: [{ path: args.path }] } : {}),
  });
// Pi calls a change edits: [{ oldText, newText }]. The room shows old_string and new_string.
function inRoomWords(tool, args) {
  const e = tool === 'edit' ? (Array.isArray(args.edits) ? args.edits : [args]) : [];
  return e.length === 1 && typeof e[0]?.oldText === 'string'
    ? { path: args.path, old_string: e[0].oldText, new_string: String(e[0].newText ?? '') }
    : args;
}

class Pi {
  constructor(id, cwd, door) {
    Object.assign(this, { id, cwd, door, n: 0, waits: new Map(), run: null, spent: 0, models: [], levels: [] });
  }
  /** Started when it is needed, also again after it ended. A conversation it has kept is found by its number. */
  ready() {
    this.up ??= this.begin().catch(e => {
      this.up = null;
      this.stop();
      throw e;
    });
    return this.up;
  }
  async begin() {
    const c = start('pi', ['--mode', 'rpc', '--session-id', this.id, '-e', ASKS], {
      cwd: this.cwd,
      env: { ...process.env, HUDDL_DOOR: this.door, PI_SKIP_VERSION_CHECK: '1' },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.child = c;
    let last = '';
    c.stderr.on('data', d => {
      last = (last + d).slice(-2000);
      process.stderr.write(d);
    });
    c.stdin.on('error', () => {});
    const gone = why => {
      if (this.child !== c) return;
      this.child = this.up = null;
      for (const w of this.waits.values()) w.no(wrong(why));
      this.waits.clear();
      this.run?.no(wrong(why));
    };
    c.on('error', e => gone(e.message));
    c.on('close', () => gone(last.trim().split('\n').at(-1)?.slice(0, 300) || 'Pi stopped'));
    readJson(c.stdout, m => this.hear(m));
    await this.look();
  }
  send(m) {
    this.child?.stdin.write(`${JSON.stringify(m)}\n`);
  }
  call(type, more = {}) {
    if (!this.child) return Promise.reject(wrong('Pi is not running'));
    const id = `h${++this.n}`;
    return new Promise((ok, no) => {
      this.waits.set(id, { ok, no });
      this.send({ id, type, ...more });
    });
  }
  async look() {
    const s = await this.call('get_state');
    this.count = s?.messageCount ?? 0;
    this.models = (await this.call('get_available_models'))?.models ?? [];
    this.model = s?.model ?? null;
    this.level = s?.thinkingLevel ?? 'off';
    await this.thinks();
  }
  // An older Pi cannot say how hard its model can think. Then nobody is asked to choose.
  async thinks() {
    this.levels = (await this.call('get_available_thinking_levels').catch(() => null))?.levels ?? [];
  }
  options() {
    const now = m => `${m.provider}/${m.id}`,
      l = this.models.filter(m => m?.id && m?.provider);
    return [
      ...(l.length
        ? [
            {
              id: 'model',
              name: 'Model',
              category: 'model',
              type: 'select',
              currentValue: this.model ? now(this.model) : now(l[0]),
              options: l.map(m => ({ value: now(m), name: String(m.name ?? m.id) })),
            },
          ]
        : []),
      ...(this.levels.length > 1
        ? [
            {
              id: 'thinking',
              name: 'Thinking',
              category: 'thought_level',
              type: 'select',
              currentValue: this.level,
              options: this.levels.map(v => ({ value: v, name: v })),
            },
          ]
        : []),
    ];
  }
  async set(id, value) {
    await this.ready();
    if (id === 'model') {
      const m = this.models.find(m => `${m.provider}/${m.id}` === value);
      if (!m) throw wrong('Pi does not offer that model', -32602);
      this.model = (await this.call('set_model', { provider: m.provider, modelId: m.id })) ?? m;
      await this.thinks();
      this.level = (await this.call('get_state'))?.thinkingLevel ?? this.level;
    } else if (id === 'thinking') {
      await this.call('set_thinking_level', { level: value });
      this.level = value;
    } else throw wrong('Pi has no such setting', -32602);
    return { configOptions: this.options() };
  }
  async prompt(blocks) {
    await this.ready();
    if (this.run) throw wrong('Pi is still at work');
    const message = blocks
        .filter(b => b?.type === 'text')
        .map(b => b.text)
        .join('\n\n'),
      images = blocks
        .filter(b => b?.type === 'image')
        .map(b => ({ type: 'image', data: b.data, mimeType: b.mimeType }));
    const used = { inputTokens: 0, outputTokens: 0, cachedReadTokens: 0, cachedWriteTokens: 0 };
    const over = new Promise((ok, no) => {
      this.run = { ok, no, used, error: '', cut: false, part: 0 };
    });
    const run = this.run;
    over.catch(() => {});
    try {
      const r = await this.call('prompt', { message, ...(images.length ? { images } : {}) });
      if (r?.disposition === 'handled') run.ok();
      await over;
    } finally {
      clearTimeout(run.timer);
      this.run = null;
    }
    if (run.cut) return { stopReason: 'cancelled', usage: used };
    if (run.error) throw wrong(run.error, NO_KEY.test(run.error) ? -32000 : -32603);
    return { stopReason: 'end_turn', usage: used };
  }
  hear(m) {
    if (m.type === 'response') {
      const w = this.waits.get(m.id);
      this.waits.delete(m.id);
      const why = String(m.error ?? 'Pi could not do that');
      return m.success === false ? w?.no(wrong(why, NO_KEY.test(why) ? -32000 : -32603)) : w?.ok(m.data);
    }
    if (m.type === 'extension_ui_request') return void this.question(m);
    const run = this.run;
    if (!run) return;
    clearTimeout(run.timer);
    const e = m.assistantMessageEvent;
    if (m.type === 'message_update' && typeof e?.delta === 'string') {
      const messageId = `${this.id}-${run.part}`;
      if (e.type === 'text_delta')
        tell(this.id, {
          sessionUpdate: 'agent_message_chunk',
          messageId,
          content: { type: 'text', text: e.delta },
        });
      if (e.type === 'thinking_delta')
        tell(this.id, { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: e.delta } });
    } else if (m.type === 'message_end' && m.message?.role === 'assistant') this.counted(m.message, run);
    else if (m.type === 'tool_execution_start')
      tell(this.id, {
        sessionUpdate: 'tool_call',
        toolCallId: m.toolCallId,
        status: 'in_progress',
        ...told(m.toolName, m.args),
      });
    else if (m.type === 'tool_execution_end') {
      const out = text(m.result);
      tell(this.id, {
        sessionUpdate: 'tool_call_update',
        toolCallId: m.toolCallId,
        status: m.isError ? 'failed' : 'completed',
        content: out ? [{ type: 'content', content: { type: 'text', text: out } }] : [],
        rawOutput: { output: out },
      });
    } else if (m.type === 'agent_settled') run.ok();
    else if (m.type === 'agent_end' && !m.willRetry)
      // An older Pi does not say that it has settled. It is asked when nothing has come for a while.
      run.timer = setTimeout(
        () => this.call('get_state').then(s => s?.isStreaming === false && !s.isCompacting && run.ok(), run.no),
        2000,
      );
  }
  counted(message, run) {
    const u = message.usage ?? {},
      num = x => Math.max(0, x || 0);
    run.part++;
    run.used.inputTokens += num(u.input);
    run.used.outputTokens += num(u.output);
    run.used.cachedReadTokens += num(u.cacheRead);
    run.used.cachedWriteTokens += num(u.cacheWrite);
    this.spent += num(u.cost?.total);
    run.error = message.stopReason === 'error' ? String(message.errorMessage || 'Its provider returned an error') : '';
    if (this.model?.contextWindow && u.totalTokens)
      tell(this.id, {
        sessionUpdate: 'usage_update',
        used: u.totalTokens,
        size: this.model.contextWindow,
        ...(this.spent ? { cost: { amount: this.spent, currency: 'USD' } } : {}),
      });
  }
  // Our add-on asks before a tool runs. What other add-ons ask has no place to be shown, so they hear that it was closed.
  async question(m) {
    if (!['select', 'confirm', 'input', 'editor'].includes(m.method)) return;
    const q = m.method === 'confirm' && String(m.title).startsWith(MARK) ? parsed(m.message) : null;
    if (!q) return this.send({ type: 'extension_ui_response', id: m.id, cancelled: true });
    const r = await ask('session/request_permission', {
      sessionId: this.id,
      toolCall: { toolCallId: q.id, ...told(q.tool, q.input) },
      options: [
        { optionId: 'yes', name: 'Allow', kind: 'allow_once' },
        { optionId: 'no', name: 'Reject', kind: 'reject_once' },
      ],
    });
    this.send({ type: 'extension_ui_response', id: m.id, confirmed: r?.outcome?.optionId === 'yes' });
  }
  cancel() {
    if (!this.run) return;
    this.run.cut = true;
    this.call('abort').catch(() => {});
  }
  stop() {
    const c = this.child;
    this.child = this.up = null;
    if (!c) return;
    c.stdin.end();
    end(c);
    setTimeout(() => end(c, 'SIGKILL'), 3000).unref();
  }
}
const NO_KEY =
  /no api key|api key.{0,30}(missing|required|found)|not (logged|signed) in|\/login|\b401\b|unauthori[sz]ed/i;
const parsed = s => {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};
const at = id => {
  const s = all.get(id);
  if (!s) throw wrong('There is no such conversation', -32602);
  return s;
};
const open = async (id, p) => {
  const s = new Pi(id, p.cwd, (p.mcpServers ?? []).find(x => x?.name === 'room')?.url ?? '');
  all.get(id)?.stop();
  all.set(id, s);
  try {
    await s.ready();
  } catch (e) {
    all.delete(id);
    throw e;
  }
  return s;
};
const again = async p => {
  const s = await open(p.sessionId, p);
  if (s.count) return { configOptions: s.options() };
  s.stop();
  all.delete(p.sessionId);
  throw wrong('Pi does not have that conversation any more', -32602);
};
const DOES = {
  initialize: () => ({
    protocolVersion: 1,
    agentInfo: { name: 'pi', title: 'Pi', version: '1' },
    agentCapabilities: {
      loadSession: true,
      promptCapabilities: { image: true },
      mcpCapabilities: { http: true },
      sessionCapabilities: { resume: {}, close: {} },
      _meta: { steering: { supported: true } },
    },
    authMethods: [],
  }),
  'session/new': async p => {
    const s = await open(randomUUID(), p);
    return { sessionId: s.id, configOptions: s.options() };
  },
  'session/load': again,
  'session/resume': again,
  'session/close': p => {
    at(p.sessionId).stop();
    all.delete(p.sessionId);
    return {};
  },
  'session/set_config_option': p => at(p.sessionId).set(p.configId, p.value),
  'session/prompt': p => at(p.sessionId).prompt(p.prompt ?? []),
  '_session/steering': async p => {
    const s = at(p.sessionId);
    if (!s.run) return { outcome: 'idle' };
    await s.call('steer', { message: (p.prompt ?? []).map(b => b?.text ?? '').join('\n') });
    return { outcome: 'injected' };
  },
};
readJson(process.stdin, async m => {
  if (m.id !== undefined && !m.method) {
    asked.get(m.id)?.(m.result);
    return void asked.delete(m.id);
  }
  if (m.method === 'session/cancel') return void all.get(m.params?.sessionId)?.cancel();
  if (m.id === undefined) return;
  try {
    if (!Object.hasOwn(DOES, m.method)) throw wrong('Pi cannot do that here', -32601);
    say({ id: m.id, result: await DOES[m.method](m.params ?? {}) });
  } catch (e) {
    say({ id: m.id, error: { code: typeof e.code === 'number' ? e.code : -32603, message: e.message } });
  }
});
const leave = () => {
  for (const s of all.values()) s.stop();
  setTimeout(() => process.exit(0), 300);
};
process.stdin.on('end', leave);
process.stdout.on('error', leave);
process.on('SIGTERM', leave);
