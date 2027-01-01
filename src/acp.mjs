// One provider for every agent that speaks ACP, the Agent Client Protocol. What makes each of them special stands in the table (agents.mjs); how the protocol is spoken stands here.
// It is laid over the connection Kimi, Cursor and OpenCode already have (providers.mjs), and holds up where an agent is slow, old, signed out, talks nonsense or stops.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fromAcp } from './native.mjs';
import { below, ownNode, upToDate } from './platform.mjs';
import { here } from './agents.mjs';
import { reason } from './setup.mjs';

/** @typedef {import('./agents.mjs').Agent} Agent */
const BRIDGE = fileURLToPath(new URL('./bridge.mjs', import.meta.url)),
  PI = fileURLToPath(new URL('./pi.mjs', import.meta.url));
const SLOW_START = 120_000,
  OPENS = 90_000;
/** What an agent is called when it picks its model itself. */
export const ITS_OWN = 'default';

/* ---------- signed out ---------- */
const OUT =
  /authentication required|not (signed|logged) in|(sign|log) in (first|again|to )|please (sign|log) ?in|unauthori[sz]ed|\b401\b|(token|session|login) (has )?expired|no (api key|credentials|provider|auth)\b.{0,40}(found|configured|set)|failed to resolve provider/i;
/** Whether an error says that nobody is signed in. The protocol has a number for it, which not everybody uses. */
export const signedOut = e => !!e && (e.out === true || e.code === -32000 || OUT.test(`${e.message} ${more(e.data)}`));
const more = d =>
  typeof d === 'string'
    ? d
    : typeof d?.details === 'string'
      ? d.details
      : typeof d?.message === 'string'
        ? d.message
        : '';
// "Internal error" says nothing; what comes with it often does. Accounts and keys are taken out of it (`reason`).
const told = (e, name) => {
  if (e.renewed || e.late) return e;
  if (signedOut(e)) return Object.assign(new Error(`${name} is signed out.`), { code: e.code, out: true });
  const extra = more(e.data).split('\n')[0].trim(),
    bare = /^(internal error|request failed|unknown error)\.?$/i.test(e.message.trim());
  const text = extra ? (bare ? extra : e.message.includes(extra) ? e.message : `${e.message}: ${extra}`) : e.message;
  return Object.assign(new Error(text.length < 24 ? text : reason(text.replace(/\s*\n\s*/g, ' '))), { code: e.code });
};

/* ---------- its settings: model, effort, mode ---------- */
const value = x => (typeof x === 'string' ? { value: x, name: x } : x),
  flat = l =>
    (Array.isArray(l) ? l : [])
      .flatMap(x => (Array.isArray(x?.options) ? x.options : [x]))
      .map(value)
      .filter(x => typeof x?.value === 'string')
      .map(x => ({ ...x, name: String(x.name ?? x.value) }));
/** The settings of a conversation in one shape, whether an agent names them the new way, in groups, or the old way as modes and models. */
export function settingsOf(s, before = []) {
  const all = (Array.isArray(s?.configOptions) ? s.configOptions : [])
    .filter(o => typeof o?.id === 'string' && flat(o.options).length)
    .map(o => ({ ...o, options: flat(o.options) }));
  const old = (id, method, key, now, list, name) => {
    if (all.some(o => o.id === id || o.category === id)) return;
    const l = (Array.isArray(list) ? list : []).filter(x => typeof x?.[name] === 'string');
    if (l.length)
      all.push({
        id,
        category: id,
        method,
        key,
        currentValue: now,
        options: l.map(x => ({ value: x[name], name: String(x.name ?? x[name]) })),
      });
    else all.push(...before.filter(o => o.id === id && o.method));
  };
  old('model', 'session/set_model', 'modelId', s?.models?.currentModelId, s?.models?.availableModels, 'modelId');
  old('mode', 'session/set_mode', 'modeId', s?.modes?.currentModeId, s?.modes?.availableModes, 'id');
  return all;
}
const kind = (all, id) => all.find(o => o.category === id) ?? all.find(o => o.id === id);
// Names of modes in which something happens without a question, and those in which it does not.
const BOLD = /yolo|bypass|auto|full|accept|danger|unsafe|never|skip|allow.?all|dont.?ask|trust/i,
  ASKS = ['default', 'normal', 'agent', 'build', 'code', 'manual', 'approve', 'on-request', 'ask'],
  LOOKS = ['plan', 'read-only', 'readonly', 'spec', 'architect', 'ask', 'chat'];
/** What has to be set so that it asks first, or only looks: the table's word where there is one, else what the names say. */
export function manner(all, want = {}, looks = false) {
  const set = {};
  for (const [id, v] of Object.entries(want)) {
    const o = id === 'mode' ? (all.find(o => o.id === 'mode') ?? kind(all, 'mode')) : all.find(o => o.id === id);
    if (o?.options.some(x => x.value === v)) set[o.id] = v;
  }
  for (const o of all.filter(o => o.category === 'mode' && !(o.id in set))) {
    const by = names => names.map(n => o.options.find(x => x.value.toLowerCase() === n)).find(Boolean)?.value,
      bold = BOLD.test(String(o.currentValue ?? ''));
    const v = (looks && by(LOOKS)) || (bold || LOOKS.slice(0, 5).includes(o.currentValue) ? by(ASKS) : null);
    if (v) set[o.id] = v;
  }
  return set;
}

/* ---------- its questions ---------- */
const ROOM =
  /^(?:mcp__room__|mcp_room_|room__|room_|room-|room\.|room\/|room: ?)([a-z_]+)$|^([a-z_]+) \(room MCP Server\)$|^(?:MCP: )?room[/ :]+([a-z_]+)$/;
const TOOLS =
  /^(run_command|write_file|edit_file|past_threads|browser|mac|rooms|about_me|message_user|take_over|add_person|report|work|skill|share|canvas|read_page|picture|remember|saved|later|apps|device|hands|pin)$/;
/** Whether a question is about one of the room's own tools: those ask the person themselves. A command that only calls itself one is not. */
export function ofRoom(call = {}) {
  const raw = call.rawInput ?? {},
    meta = call._meta?.['gemini-cli']?.mcp;
  if (meta) return meta.server_name === 'room' && TOOLS.test(meta.tool_name);
  // The tool's own word for what it calls, which no model can write.
  if (typeof call._meta?.toolName === 'string')
    return TOOLS.test(call._meta.toolName.match(/^mcp__room__([a-z_]+)$/)?.[1] ?? '');
  const m = String(call.title ?? '')
      .trim()
      .replace(/^`|`$/g, '')
      .match(ROOM),
    tool = m && (m[1] ?? m[2] ?? m[3]);
  if (!tool || !TOOLS.test(tool)) return false;
  if (['execute', 'edit', 'delete', 'move'].includes(call.kind)) return false;
  return !(raw.command && !call.kind);
}
const YES = /^(allow|yes|approve|proceed|accept|ok)/i,
  NO = /^(reject|no|deny|cancel|decline)/i;
/** The answer to a question, out of what the agent offers. Never one that holds for longer than this once, when there is another. */
export function choice(options, yes) {
  const l = (Array.isArray(options) ? options : []).filter(o => typeof o?.optionId === 'string'),
    of = k => l.find(o => o.kind === k),
    word = r => l.find(o => !o.kind && r.test(o.name ?? o.optionId) && !/always|session|forever/i.test(o.name ?? ''));
  const o = yes ? (of('allow_once') ?? word(YES) ?? of('allow_always')) : (of('reject_once') ?? word(NO));
  return { outcome: o ? { outcome: 'selected', optionId: o.optionId } : { outcome: 'cancelled' } };
}

/* ---------- what it says while it works ---------- */
const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
/** One message of its, with everything in the shape it should have. null: there is nothing in it. */
export function sane(m) {
  const u = m.params?.update;
  if (typeof m.params?.sessionId !== 'string' || typeof u?.sessionUpdate !== 'string') return null;
  const n = { ...u };
  if (/chunk$/.test(n.sessionUpdate)) {
    if (n.content?.type === 'text' && typeof n.content.text !== 'string') return null;
  } else if (/^tool_call/.test(n.sessionUpdate)) {
    if (typeof n.toolCallId !== 'string') return null;
    if ('content' in n) n.content = Array.isArray(n.content) ? n.content.filter(x => x && typeof x === 'object') : [];
    if ('locations' in n) n.locations = Array.isArray(n.locations) ? n.locations.filter(Boolean) : [];
    if (n.title != null) n.title = String(n.title);
    if (typeof n.rawInput === 'string')
      try {
        n.rawInput = JSON.parse(n.rawInput);
      } catch {}
    if ('rawInput' in n) n.rawInput = obj(n.rawInput);
    if (typeof n.rawOutput === 'string') n.rawOutput = { output: n.rawOutput };
    if ('rawOutput' in n) n.rawOutput = obj(n.rawOutput);
  }
  return { ...m, params: { ...m.params, update: n } };
}

/**
 * Makes a connection one to an agent from the table.
 * @param {any} rpc The connection, as Kimi and OpenCode have it.
 * @param {Agent & { own?: boolean }} a
 * @param {{ all?: boolean, wrap?: (cmd: string, args: string[]) => [string, string[]], lost?: () => void }} [how]
 * `all`: it works with everything it has, and asks. Without it, it only looks. `wrap` puts the wall of this system around it, `lost` hears that nobody is signed in any more.
 */
export function lay(rpc, a, { all = false, wrap = (c, x) => [c, x], lost = () => {} } = {}) {
  const base = { onEvent: rpc.onEvent, prompt: rpc.prompt, hear: rpc.hear, open: rpc.open },
    plain = rpc.call.bind(rpc),
    stop = rpc.renew.bind(rpc),
    kill = rpc.kill.bind(rpc);
  const call = (method, params, ms = 0) => {
    let t;
    const answer = plain(method, params);
    return (
      ms
        ? Promise.race([
            answer,
            new Promise((_, no) => {
              t = setTimeout(() => no(Object.assign(new Error(`${a.name} does not answer.`), { late: true })), ms);
            }),
          ]).finally(() => clearTimeout(t))
        : answer
    ).catch(e => {
      const x = told(e, a.name);
      if (x.out && method !== 'authenticate') lost();
      throw x;
    });
  };
  const there = folder => {
    if (folder && !existsSync(folder)) throw new Error('The folder of this thread is not there any more.');
  };
  // Started through something that fetches it first (npx), the agent is a child of what was started, and does not always end with it.
  const fetched = /^(npx|bunx|uvx|pnpx|npm|pnpm|yarn|uv)$/.test(a.cmd);
  const tidyUp = after => {
    const kids = fetched && rpc.child ? below(rpc.child.pid) : [];
    after();
    for (const pid of kids)
      try {
        process.kill(pid, 'SIGTERM');
      } catch {}
  };
  Object.assign(rpc, {
    call,
    agent: a,
    startMs: SLOW_START,
    env: () => ({ ...a.env, ...(a.ours ? ownNode().env : {}) }),
    lastWords: last => (last.trim() ? reason(last) : ''),
    renew: why => tidyUp(() => stop(why)),
    kill: () => tidyUp(kill),
    async command() {
      await upToDate();
      if (!here(a)) throw new Error(`${a.name} is not installed on this computer`);
      there(rpc.cwd);
      return a.ours ? wrap(ownNode().command, [PI]) : wrap(a.cmd, a.args);
    },
    async handshake() {
      const r = obj(
        await call('initialize', {
          protocolVersion: 1,
          clientInfo: { name: 'huddl', title: 'Huddl', version: '1' },
          clientCapabilities: {
            fs: { readTextFile: false, writeTextFile: false },
            terminal: false,
            auth: { terminal: true },
          },
        }),
      );
      if (r.protocolVersion !== undefined && +r.protocolVersion !== 1)
        throw new Error(`This version of ${a.name} and Huddl do not understand each other. Get its newest version`);
      const can = obj(r.agentCapabilities),
        may = obj(can.sessionCapabilities);
      rpc.sees = !!can.promptCapabilities?.image;
      rpc.finds = may.resume ? 'session/resume' : can.loadSession ? 'session/load' : '';
      rpc.http = !!can.mcpCapabilities?.http;
      rpc.drops = !!may.delete;
      rpc.knows = !!can.auth?.status;
      rpc.ways = Array.isArray(r.authMethods) ? r.authMethods.filter(m => typeof m?.id === 'string') : [];
      rpc.steers = !!(can._meta?.steering?.supported || r._meta?.steering?.supported);
      // Without a way back to a conversation it does not rest while it has one.
      rpc.rejoin = rpc.finds ? (id, seat) => rpc.open(seat, '', id) : null;
      rpc.later = rpc.steers;
      if (a.silent && rpc.ways.some(m => m.id === a.silent))
        await call('authenticate', { methodId: a.silent }, OPENS).catch(e => {
          if (e.late) throw e;
        }); // signed out, the first conversation says so
    },
    async session(model, door, folder, _fork, again) {
      there(folder);
      const node = ownNode(),
        s = obj(
          await call(
            again ? rpc.finds : 'session/new',
            {
              ...(again ? { sessionId: again } : {}),
              cwd: folder || rpc.cwd,
              mcpServers: !door
                ? []
                : rpc.http
                  ? [{ type: 'http', name: 'room', url: door, headers: [] }]
                  : [
                      {
                        name: 'room',
                        command: node.command,
                        args: [BRIDGE, door],
                        env: Object.entries(node.env).map(([name, value]) => ({ name, value })),
                      },
                    ],
            },
            OPENS,
          ),
        ),
        id = again ?? s.sessionId;
      if (typeof id !== 'string' || !id) throw new Error(`${a.name} did not open a conversation`);
      let now = settingsOf(s, rpc.open_.get(id)?.options());
      if (!now.length && again) now = rpc.open_.get(id)?.options() ?? [];
      const set = async (which, v) => {
        const o = now.find(o => o.id === which);
        if (!o || o.currentValue === v) return;
        if (o.method) {
          await call(o.method, { sessionId: id, [o.key]: v }, OPENS);
          o.currentValue = v;
          return;
        }
        const r = obj(await call('session/set_config_option', { sessionId: id, configId: which, value: v }, OPENS));
        o.currentValue = v;
        if (Array.isArray(r.configOptions)) now = settingsOf(r, now);
      };
      const it = {
        id,
        set,
        options: () => now,
        heard: s => {
          now = settingsOf(s, now);
        },
        models: () => kind(now, 'model')?.options ?? [],
        efforts: () => kind(now, 'thought_level'),
        async model(m) {
          const o = kind(now, 'model');
          if (!m || m === ITS_OWN || !o) return;
          if (!o.options.some(x => x.value === m))
            throw new Error(`${a.name} does not offer this model any more. Choose another one.`);
          await set(o.id, m);
        },
        // Each time anew: changing the model can change the rest, and some leave their careful mode by themselves.
        async mind() {
          for (const [which, v] of Object.entries(manner(now, all ? a.ask : (a.look ?? a.ask), !all)))
            await set(which, v);
        },
      };
      await it.model(model);
      await it.mind();
      rpc.open_.set(id, it);
      return it;
    },
    async tune(id, seat) {
      const s = rpc.open_.get(id);
      if (!s) return;
      await s.model(seat.model);
      const e = s.efforts();
      if (seat.effort && e?.options.some(o => o.value === seat.effort)) await s.set(e.id, seat.effort);
      await s.mind();
    },
    /** For looking at its models: one conversation for all such questions, in turn, so that nobody's list of conversations fills up. */
    peek(fn) {
      const next = (rpc.peeking ?? Promise.resolve()).then(async () => {
        await rpc.ensure();
        if (rpc.peeked?.at !== rpc.generation) rpc.peeked = { at: rpc.generation, s: await rpc.session() };
        const { s } = rpc.peeked;
        try {
          return await fn(s);
        } finally {
          if (rpc.drops) {
            rpc.peeked = null;
            rpc.open_.delete(s.id);
            call('session/delete', { sessionId: s.id }, 10_000).catch(() => {});
          }
          rpc.quiet();
        }
      });
      rpc.peeking = next.catch(() => {});
      return next;
    },
    /** Its models, with the efforts of the one that is chosen. One that picks its model itself has one, by its own name. */
    async models() {
      return rpc.peek(async s => {
        const l = s.models();
        if (!l.length) {
          if (a.empty) throw Object.assign(new Error(`${a.name} is signed out.`), { out: true });
          return [{ id: ITS_OWN, name: a.name, lazy: true }];
        }
        return l.map(o => ({
          id: o.value,
          name: l.length === 1 && o.value === ITS_OWN ? a.name : o.name,
          lazy: true,
        }));
      });
    },
    async effortsOf(model) {
      return rpc.peek(async s => {
        await s.model(model);
        const e = s.efforts();
        return { efforts: e?.options.map(o => o.value) ?? [], effort: e?.currentValue ?? '' };
      });
    },
    /** Whether somebody is signed in, as far as it says: 'in', 'out', or 'maybe' when only a try would tell. */
    async standing() {
      await rpc.ensure();
      rpc.quiet();
      if (rpc.knows) {
        const { state } = obj(await call('auth/status', {}, 20_000).catch(() => null)); // the state and nothing else: whose account it is does not matter here
        if (state === 'unauthenticated') return 'out';
        if (state === 'authenticated' || state === 'not_required') return 'in';
      }
      try {
        await rpc.models();
      } catch (e) {
        if (signedOut(e)) return 'out';
        throw e;
      }
      return a.sure ? 'in' : 'maybe';
    },
    /** The sign-in it offers over the protocol itself, which opens the browser. `hear` gets what it prints meanwhile. */
    async signIn(methodId, hear = () => {}) {
      await rpc.ensure();
      let out = '';
      rpc.overheard = d => {
        out = (out + d).slice(-20_000);
        hear(out);
      };
      try {
        await call('authenticate', { methodId });
      } finally {
        rpc.overheard = null;
      }
    },
    hear(sessionId, t) {
      if (rpc.steers) t.turnId = sessionId;
      else base.hear.call(rpc, sessionId, t);
    },
    async steer(sessionId, t, text, answer) {
      const r = obj(await call('_session/steering', { sessionId, prompt: [{ type: 'text', text }] }, 20_000));
      if (r.outcome !== 'injected' || t.closing || t.cancelled) throw new Error('nothing is running');
      t.steered = true;
      if (answer) t.due = answer;
    },
    async prompt(sessionId, text, t, seat, pictures) {
      const { resolve, reject } = t;
      // The last words of some come a moment after they said they were done.
      t.resolve = async () => {
        for (let i = 0, n = -1; i < 10 && n !== t.text.length; i++) {
          n = t.text.length;
          await new Promise(r => setTimeout(r, 60));
        }
        resolve();
      };
      t.reject = e =>
        reject(
          /^stopped \(refusal\)/.test(e?.message)
            ? new Error(`${a.name} declined to answer this.`)
            : /^stopped \(max/.test(e?.message)
              ? new Error(`${a.name} reached its own limit before it had written anything.`)
              : e,
        );
      return base.prompt.call(rpc, sessionId, text, t, seat, pictures);
    },
    async refuse(m) {
      if (m.method !== 'session/request_permission')
        return { error: { code: -32601, message: 'Not available in Huddl' } };
      const p = obj(m.params),
        t = rpc.turns.get(p.sessionId),
        asks = sane({
          params: {
            sessionId: 'x',
            update: { toolCallId: 'x', ...obj(p.toolCall), sessionUpdate: 'tool_call_update' },
          },
        })?.params.update,
        had = t?.calls.get(asks?.toolCallId),
        c = {
          ...had,
          ...Object.fromEntries(Object.entries(asks ?? {}).filter(([, v]) => v !== undefined && v !== null)),
          content: [...(asks?.content ?? []), ...(had?.content ?? [])],
          rawInput: { ...had?.rawInput, ...asks?.rawInput },
        };
      if (ofRoom(c)) return { result: choice(p.options, true) };
      if (!all || !t || t.cancelled) return { result: choice(t?.cancelled ? [] : p.options, false) };
      if (typeof c._meta?.toolName === 'string') c.name = c._meta.toolName;
      const r = await rpc.ask(t, fromAcp(c, t.seat.web), c.toolCallId, { deaf: true });
      if (t.cancelled) return { result: choice([], false) };
      if (!r.yes) {
        t.refused = r.say;
        t.rule ||= !!r.rule;
      }
      return { result: choice(p.options, r.yes) };
    },
    onEvent(m) {
      const x = sane(m),
        u = x?.params.update,
        s = u && rpc.open_.get(x.params.sessionId);
      if (!u) return;
      if (u.sessionUpdate === 'config_option_update') s?.heard(u);
      // It went over to another mode, some do that when a plan is done. Then it is asked back to the one in which it asks.
      if (u.sessionUpdate === 'current_mode_update' && s) {
        const o = kind(s.options(), 'mode');
        if (o) o.currentValue = u.currentModeId ?? u.modeId;
      }
      if (/^(config_option|current_mode)_update$/.test(u.sessionUpdate) && s && rpc.turns.has(s.id)) {
        s.minds = (s.minds ?? 0) + 1;
        if (s.minds < 50) s.mind().catch(() => {});
      }
      // Copilot writes this as its answer after a no. Nobody cancelled anything, and without it Huddl tells it to carry on.
      if (
        u.sessionUpdate === 'agent_message_chunk' &&
        /^(Info: )?Operation cancelled by user\.?\s*$/.test(u.content?.text)
      )
        return;
      base.onEvent.call(rpc, x);
    },
  });
  return rpc;
}

/** Where somebody else is invited, an agent that no wall is known for does not work. It says so once and is quiet from then on. */
export class Outside {
  constructor(name) {
    this.name = name;
    this.fresh = true;
  }
  async turn(_text, onText) {
    if (!this.fresh) return 'PASS';
    this.fresh = false;
    const text = `I only work in threads without guests, because ${this.name} could reach this computer from here. I am back in the next one.`;
    onText(text);
    return text;
  }
  abort() {}
  reset() {}
}
