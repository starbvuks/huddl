// The conversations Claude Code, Codex and T3 Code had in a project, as their own files tell it. Nothing here ever writes to one of them.
// A list reads the head and the tail of a file and remembers both, so thousands of files cost next to nothing. Only `read` goes through a whole one.
import { createReadStream } from 'node:fs';
import { open, readdir, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { HOME } from './platform.mjs';
import { clean } from './text.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  ROLLOUT = /^rollout-.+-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/i,
  HEAD = 64 << 10,
  TAIL = 96 << 10,
  FAR = 1 << 20, // how far in we look at most for the first words
  SHOWN = 300,
  AT_ONCE = 48,
  // A turn that has not ended belongs to somebody at work only while its file still moves.
  QUIET = 30 * 60_000;
export const APPS = { t3: 'T3 Code', claude: 'Claude Code', codex: 'Codex' };

/* ---------- folders ---------- */
const DRIVE = /^[a-z]:[\\/]/i;
// The same folder reads the same: either slash, either case where the system does not mind, either way of writing an accent.
const flat = p => {
  const s = String(p ?? '')
      .replace(/^\\\\\?\\/, '')
      .normalize('NFC'),
    w = DRIVE.test(s) ? s.replaceAll('\\', '/') : s,
    r = w.length > 1 ? w.replace(/\/+$/, '') : w;
  return DRIVE.test(s) || process.platform !== 'linux' ? r.toLowerCase() : r;
};
const within = (dir, p) => p === dir || p.startsWith(`${dir}/`);
const above = p => p.slice(0, Math.max(0, p.lastIndexOf('/')));
// Claude keeps the conversations of a folder under its path, with a dash for everything that is no letter or number.
export const slug = dir => String(dir).replace(/[^a-zA-Z0-9]/g, '-');
const LONG = 200; // a longer name is cut there and ends in a sum
const T3_TREE = /^(.*\/worktrees\/[^/]+)\/[^/]+(\/.*)?$/;

/**
 * Which folders belong to a project. T3 Code gives every thread a worktree of its own, takes it away again later, and talks one folder
 * further up when a project has several repositories, so both count as well.
 */
async function reach(dirs, t3) {
  const all = new Set();
  for (const d of dirs.filter(Boolean)) {
    all.add(d);
    all.add(await realpath(d).catch(() => d));
  }
  const raw = [...all],
    here = raw.map(flat),
    trees = flat(path.join(t3, 'worktrees')),
    gone = here
      .filter(d => within(trees, d))
      .map(d => d.match(T3_TREE))
      .filter(Boolean),
    home = flat(HOME),
    up = new Set(here.map(above).filter(d => d && d !== home && !/^([a-z]:)?$/i.test(d)));
  const named = l => [...new Set(l.map(d => slug(d).toLowerCase()))];
  return {
    slugs: named([...raw, ...gone.map(m => m[1])]),
    above: named(raw.map(d => path.dirname(d))), // that folder alone, not its other projects
    has: cwd => {
      const c = flat(cwd);
      return !!c && here.some(d => within(d, c));
    },
    // Only for a conversation of T3 Code's own.
    near: cwd => {
      const c = flat(cwd);
      if (up.has(c)) return true;
      return gone.some(([, base, rest = '']) => {
        if (!within(base, c)) return false;
        const [, ...deep] = c.slice(base.length + 1).split('/');
        return !deep.length || (rest && within(rest, `/${deep.join('/')}`)) || !rest;
      });
    },
  };
}

/* ---------- reading a little of a file ---------- */
async function piece(file, from, length) {
  const f = await open(file, 'r');
  try {
    const b = Buffer.alloc(length),
      { bytesRead } = await f.read(b, 0, length, from);
    return b.toString('utf8', 0, bytesRead);
  } finally {
    await f.close();
  }
}
const parse = line => {
  try {
    return JSON.parse(line);
  } catch {
    return null; // cut in the middle, or being written right now
  }
};
const lines = text => text.split('\n').map(parse).filter(Boolean);
const field = (text, key) => {
  const m = text.match(new RegExp(`"${key}":("(?:[^"\\\\]|\\\\.)*")`));
  return m ? parse(m[1]) : undefined;
};
async function pool(list, f) {
  const out = new Array(list.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, list.length) }, async () => {
      while (i < list.length) {
        const n = i++;
        out[n] = await f(list[n]).catch(() => null);
      }
    }),
  );
  return out;
}

/* ---------- what a person said ---------- */
// Between agents, T3 Code says so in the first line. Those are not the user's words.
const AGENT = /^\s*\[T3 Code: the agent in T3 thread/;
const TAGS =
  /<(system-reminder|ide_opened_file|ide_selection|ide_diagnostics|local-command-caveat|local-command-stdout|local-command-stderr|bash-stdout|bash-stderr|environment_context|user_instructions|turn_aborted)>[\s\S]*?<\/\1>/g;
const NOT_WORDS =
  /^\s*(<task-notification>|<teammate-message|\[Request interrupted by user|Caveat: The messages below were generated|This session is being continued from a previous conversation|# AGENTS\.md instructions)/;
const SWITCHES = new Set(
  'clear compact model exit quit login logout resume cost status config help fast effort usage context mcp plugin plugins permissions theme rewind doctor memory hooks agents ide vim rename'.split(
    ' ',
  ),
);
/** What the user wrote, without what a program put around it. Empty when none of it was theirs. */
export function words(text) {
  let s = String(text ?? '');
  if (NOT_WORDS.test(s)) return '';
  const name = s.match(/<command-name>\s*\/?([^<]*)<\/command-name>/)?.[1].trim();
  if (name) {
    const args = s.match(/<command-args>([\s\S]*?)<\/command-args>/)?.[1].trim() ?? '';
    return SWITCHES.has(name) ? '' : `/${name}${args ? ` ${args}` : ''}`;
  }
  s = s.replace(TAGS, '').replace(/<bash-input>[\s\S]*?<\/bash-input>/g, '');
  const asked = s.match(/^# Context from my IDE setup:[\s\S]*?\n## My request for Codex:\s*\n([\s\S]*)$/);
  return (asked ? asked[1] : s).trim();
}
const partsOf = c => (typeof c === 'string' ? [{ type: 'text', text: c }] : Array.isArray(c) ? c : []);
const textOf = c =>
  partsOf(c)
    .filter(p => typeof p?.text === 'string')
    .map(p => p.text)
    .join('\n');
const shotsOf = c => partsOf(c).filter(p => /image/i.test(p?.type ?? '')).length;

/** One line of a Claude conversation as something the user said, or null. */
function claudeSaid(m) {
  if (m.isSidechain || m.isMeta || m.isCompactSummary || m.isVisibleInTranscriptOnly) return null;
  let c;
  if (m.type === 'user') {
    c = m.message?.content;
    if (partsOf(c).some(p => p.type === 'tool_result')) return null;
    if (m.origin?.kind && m.origin.kind !== 'human') return null;
  } else if (m.type === 'attachment' && m.attachment?.type === 'queued_command') {
    // Said while the agent was at work.
    if ((m.attachment.commandMode ?? 'prompt') !== 'prompt' || m.attachment.isMeta) return null;
    c = m.attachment.prompt;
  } else return null;
  const raw = textOf(c),
    text = words(raw),
    shots = shotsOf(c);
  return text || shots ? { text, shots, agent: AGENT.test(raw) } : null;
}
function codexSaid(m) {
  const p = m.type === 'event_msg' ? m.payload : null,
    done = p?.type === 'item_completed' && p.item?.type === 'UserMessage' && p.item;
  if (!done && p?.type !== 'user_message') return null;
  const raw = done ? textOf(done.content) : String(p.message ?? ''),
    text = words(raw),
    shots = done ? shotsOf(done.content) : (p.images?.length ?? 0) + (p.local_images?.length ?? 0);
  return text || shots ? { text, shots, agent: AGENT.test(raw), key: done?.id } : null;
}
function codexAnswer(m) {
  const p = m.type === 'event_msg' ? m.payload : null;
  if (p?.type === 'item_completed' && p.item?.type === 'AgentMessage') return textOf(p.item.content);
  return p?.type === 'agent_message' ? String(p.message ?? '') : '';
}
const real = model => (typeof model === 'string' && !model.startsWith('<') ? model : '');
const time = s => Date.parse(s) || 0;

/* ---------- Claude ---------- */
const STOPPED = ['end_turn', 'stop_sequence', 'max_tokens', 'refusal'];
async function claudeHead(file, size) {
  const h = { cwd: '', entry: '', began: 0, first: '', agent: false, side: false, model: '' };
  for (let most = HEAD; ; most *= 4) {
    for (const m of lines(await piece(file, 0, Math.min(most, size)))) {
      h.cwd ||= m.cwd ?? '';
      h.entry ||= m.entrypoint ?? '';
      h.began ||= time(m.timestamp);
      if (m.type === 'user' && m.isSidechain) h.side = true;
      if (m.type === 'assistant') h.model ||= real(m.message?.model);
      const said = !h.first && claudeSaid(m);
      if (said) {
        h.first = clean(said.text || 'A picture', 300);
        h.agent = said.agent;
      }
    }
    // Whose it is stands in the first lines. Only the first words may come late, behind what hooks and files put before them.
    if (h.first || h.side || h.entry === 'sdk-cli' || most >= size || most >= FAR) return h;
  }
}
async function claudeTail(file, size) {
  const t = { at: 0, title: '', model: '', last: '', open: false, branch: '' };
  for (let most = TAIL; ; most *= 4) {
    for (const m of lines(await piece(file, Math.max(0, size - most), Math.min(most, size)))) {
      t.at = Math.max(t.at, time(m.timestamp));
      t.branch = m.gitBranch || t.branch;
      if (m.type === 'custom-title') t.named = m.customTitle || t.named;
      if (m.type === 'ai-title') t.title = m.aiTitle || t.title;
      if (m.type === 'last-prompt') t.last = String(m.lastPrompt ?? '');
      if (m.isSidechain) continue;
      if (m.type === 'assistant') {
        t.model = real(m.message?.model) || t.model;
        t.open = !STOPPED.includes(m.message?.stop_reason);
      } else if (m.type === 'user' && !m.isMeta)
        t.open = !/^\[Request interrupted by user/.test(textOf(m.message?.content).trim());
      else if (m.type === 'system' && m.subtype === 'turn_duration') t.open = false;
    }
    if (t.at || most >= size || most >= FAR) return { ...t, title: t.named || t.title };
  }
}
const OLD_T3 = /^sdk-/; // before T3 Code told Claude its name

/* ---------- Codex ---------- */
async function codexHead(file, size, ours) {
  const start = await piece(file, 0, Math.min(4096, size)),
    h = {
      cwd: field(start, 'cwd') ?? '',
      entry: field(start, 'originator') ?? '',
      began: time(field(start, 'timestamp')),
      side: /"source":\{|"thread_source":"subagent"/.test(start),
      source: field(start, 'source') ?? '',
      first: '',
      agent: false,
      model: '',
    };
  // A conversation of another project is known by its first line, and nothing more of it is read.
  if (!ours(h)) return { ...h, little: true };
  for (let most = HEAD * 2; ; most *= 4) {
    for (const m of lines(await piece(file, 0, Math.min(most, size)))) {
      if (m.type === 'turn_context') h.model ||= real(m.payload?.model);
      const said = !h.first && codexSaid(m);
      if (said) {
        h.first = clean(said.text || 'A picture', 300);
        h.agent = said.agent;
      }
    }
    if (h.first || most >= size || most >= FAR) return h;
  }
}
async function codexTail(file, size) {
  const t = { at: 0, title: '', model: '', last: '', open: null, branch: '' };
  for (let most = TAIL; ; most *= 4) {
    for (const m of lines(await piece(file, Math.max(0, size - most), Math.min(most, size)))) {
      t.at = Math.max(t.at, time(m.timestamp));
      if (m.type === 'turn_context') t.model = real(m.payload?.model) || t.model;
      const said = codexSaid(m);
      if (said) t.last = said.agent ? '[T3 Code: the agent in T3 thread' : said.text;
      if (m.type !== 'event_msg') continue;
      if (['task_started', 'turn_started'].includes(m.payload?.type)) t.open = true;
      if (['task_complete', 'turn_complete', 'turn_aborted'].includes(m.payload?.type)) t.open = false;
    }
    if (t.at || most >= size || most >= FAR) return { ...t, open: t.open ?? true }; // a long turn whose start is further up
  }
}
const CODEX_OWN = /^codex/i,
  SCRIPT = ['exec', 'mcp'];

/* ---------- T3 Code's own titles ---------- */
// Its threads have a title the user knows them by. It is asked for once in a while, only ever to read, and nothing depends on it.
const TITLES = `SELECT json_extract(p.payload_json, '$.nativeThreadRef.nativeId') AS id, t.title AS title
  FROM orchestration_v2_projection_provider_threads p
  JOIN orchestration_v2_projection_threads t ON t.thread_id = p.thread_id`;
async function t3Titles(home) {
  const file = path.join(home, 'userdata', 'statev2.sqlite');
  if (!(await stat(file).catch(() => null))) return null;
  // With nobody writing, it is opened as something that cannot change. Otherwise reading alone would put files next to it.
  const alive = await stat(`${file}-wal`).catch(() => null),
    url = pathToFileURL(file);
  if (!alive) url.searchParams.set('immutable', '1');
  const { DatabaseSync } = await import('node:sqlite'),
    db = new DatabaseSync(url, { readOnly: true, timeout: 50 });
  try {
    return new Map(
      db
        .prepare(TITLES)
        .all()
        .filter(r => r.id && r.title)
        .map(r => [String(r.id), clean(r.title, 200)]),
    );
  } finally {
    db.close();
  }
}

export class Sessions {
  /** @param {{ claude?: string, codex?: string, t3?: string, now?: () => number }} [o] where each of them keeps its things */
  constructor({ claude, codex, t3, now = Date.now } = {}) {
    this.claude = claude ?? (process.env.CLAUDE_CONFIG_DIR || path.join(HOME, '.claude'));
    this.codex = codex ?? (process.env.CODEX_HOME || path.join(HOME, '.codex'));
    this.t3 = t3 ?? (process.env.T3CODE_HOME || path.join(HOME, '.t3'));
    this.now = now;
    this.heads = new Map(); // a file only ever grows, so how it begins is read once
    this.tails = new Map();
    this.titles = { at: 0, map: new Map() };
    this.opened = 0; // how many files were looked into, for the tests
  }
  /**
   * The conversations of these folders, newest first.
   * @param {string[]} dirs the project and its worktrees
   */
  async list(dirs) {
    const near = await reach(dirs, this.t3),
      [claude, codex, titles, names] = await Promise.all([
        this.claudeFiles(near),
        this.codexFiles(),
        this.t3Titles(),
        this.codexNames(),
      ]),
      files = [...claude, ...codex].sort((a, b) => b.at - a.at),
      out = [];
    for (let i = 0; i < files.length && out.length < SHOWN; i += 256)
      out.push(...(await pool(files.slice(i, i + 256), f => this.look(f, near, titles, names))).filter(Boolean));
    return out.sort((a, b) => b.at - a.at).slice(0, SHOWN);
  }
  async find(key, dirs) {
    return (await this.list(dirs)).find(s => s.key === key);
  }
  async claudeFiles(near) {
    const root = path.join(this.claude, 'projects'),
      folders = (await readdir(root).catch(() => [])).filter(n => {
        const name = n.toLowerCase();
        return (
          near.above.includes(name) ||
          near.slugs.some(s =>
            s.length > LONG ? name.startsWith(s.slice(0, LONG)) : name === s || name.startsWith(`${s}-`),
          )
        );
      }),
      found = await pool(folders, async n =>
        (await readdir(path.join(root, n)))
          .filter(f => f.endsWith('.jsonl') && UUID.test(f.slice(0, -6)))
          .map(f => ({ provider: 'claude', id: f.slice(0, -6), file: path.join(root, n, f) })),
      );
    return sized(found.flatMap(x => x ?? []));
  }
  async codexFiles() {
    const all = await readdir(path.join(this.codex, 'sessions'), { recursive: true }).catch(() => []);
    return sized(
      all.flatMap(f => {
        const id = path.basename(f).match(ROLLOUT)?.[1];
        return id ? [{ provider: 'codex', id, file: path.join(this.codex, 'sessions', f) }] : [];
      }),
    );
  }
  async codexNames() {
    const file = path.join(this.codex, 'session_index.jsonl'),
      s = await stat(file).catch(() => null);
    if (!s) return new Map();
    const from = Math.max(0, s.size - FAR);
    return new Map(lines(await piece(file, from, s.size - from).catch(() => '')).map(x => [x.id, x.thread_name]));
  }
  async t3Titles() {
    const t = this.titles;
    if (this.now() < t.at) return t.map;
    const began = performance.now();
    t.map = (await t3Titles(this.t3).catch(() => null)) ?? t.map;
    // It answers on our own time, so one that takes long is asked seldom.
    t.at = this.now() + (performance.now() - began > 150 ? 15 * 60_000 : 15_000);
    return t.map;
  }
  async look(f, near, titles, names) {
    const claude = f.provider === 'claude',
      ours = h => near.has(h.cwd) || (near.near(h.cwd) && this.isT3(f, h, titles));
    let h = this.heads.get(f.file);
    if (!h || h.size > f.size || (!h.first && h.size !== f.size) || (h.little && ours(h))) {
      this.opened++;
      h = { ...(claude ? await claudeHead(f.file, f.size) : await codexHead(f.file, f.size, ours)), size: f.size };
      this.heads.set(f.file, h);
    }
    if (!ours(h) || h.side || !h.first) return null;
    const t3 = this.isT3(f, h, titles);
    if (!t3 && (claude ? /^sdk-/.test(h.entry) : !CODEX_OWN.test(h.entry) || SCRIPT.includes(h.source))) return null;
    let t = this.tails.get(f.file);
    if (t?.size !== f.size || t.touched !== f.at) {
      this.opened++;
      t = {
        ...(claude ? await claudeTail(f.file, f.size) : await codexTail(f.file, f.size)),
        size: f.size,
        touched: f.at,
      };
      this.tails.set(f.file, t);
    }
    // An agent started it and nobody else ever spoke: somebody's helper.
    if (h.agent && (!t.last || AGENT.test(t.last))) return null;
    const at = t.at || f.at,
      title = titles.get(f.id) || (claude ? t.title : names.get(f.id)) || h.first;
    return {
      key: `${f.provider}:${f.id}`,
      provider: f.provider,
      id: f.id,
      file: f.file,
      app: t3 ? APPS.t3 : APPS[f.provider],
      title: clean(title, 160),
      first: h.first,
      model: t.model || h.model,
      at,
      began: h.began || at,
      cwd: h.cwd,
      branch: t.branch,
      busy: !!t.open && this.now() - f.at < QUIET,
      size: f.size,
    };
  }
  isT3(f, h, titles) {
    if (f.provider === 'codex') return /^t3.?code/i.test(h.entry);
    return h.entry === 't3-code' || (OLD_T3.test(h.entry) && titles.has(f.id));
  }
  /** Everything in one conversation: `{ turns, files, last, totals }`, where a turn is what was asked and what came of it. */
  read(s) {
    return s.provider === 'claude' ? readClaude(s.file) : readCodex(s.file);
  }
}
const sized = async list =>
  (
    await pool(list, async f => {
      const s = await stat(f.file);
      return s.size ? { ...f, size: s.size, at: s.mtimeMs } : null;
    })
  ).filter(Boolean);

/* ---------- a whole conversation ---------- */
const FULL = 30_000; // letters kept of one answer
class Turns {
  list = [];
  /** @param {{ text: string, shots: number, agent: boolean }} said */
  start(said, key, at) {
    const last = this.list.at(-1);
    // Some versions of Codex write the same message down twice.
    if (last && !last.said.length && last.text === said.text && last.at >= at - 2000) return last;
    this.list.push({
      key,
      at,
      text: said.text,
      shots: said.shots,
      agent: said.agent,
      said: [],
      files: new Set(),
      end: at,
    });
    return this.list.at(-1);
  }
  say(text, at) {
    const t = this.list.at(-1),
      s = String(text ?? '').trim();
    if (!t || !s || t.said.at(-1) === s) return;
    t.said.push(s.slice(0, FULL));
    t.end = at || t.end;
  }
  touch(files) {
    for (const f of files) if (f) this.list.at(-1)?.files.add(f);
  }
  done(cwd, more = {}) {
    const turns = this.list.map(t => ({ ...t, files: [...t.files].map(f => near(cwd, f)) }));
    return {
      cwd,
      turns,
      files: [...new Set(turns.flatMap(t => t.files))],
      last: turns.findLast(t => t.said.length)?.said.at(-1) ?? '',
      ...more,
    };
  }
}
const near = (cwd, f) => {
  const a = flat(cwd),
    b = flat(f);
  return a && b !== a && within(a, b) ? f.slice(f.length - (b.length - a.length - 1)).replaceAll('\\', '/') : f;
};
const each = file => createInterface({ input: createReadStream(file, 'utf8'), crlfDelay: Number.POSITIVE_INFINITY });

// A file written with a plain command (`cat > notes.md`). Only what is plainly a file of the project: what a script says in between is not looked at.
export function writtenBy(command, cwd) {
  const bare = String(command ?? '').replace(/<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?(?:\n\s*\2(?=\n|$)|$)/g, ' $3\n'),
    out = [];
  for (const [, , f] of bare.matchAll(
    /(?:^|[\s;])(?:>>?|tee(?: -a)?)\s*(["']?)([^\s"'$`|&;<>(){}*]+)\1(?=[\s;&|]|$)/g,
  )) {
    const to = near(cwd, f),
      far = /^(\/|~|\.\.|[a-z]:)/i.test(to);
    if (!far && /\.[a-z]\w*$/i.test(to)) out.push(to.replace(/^\.\//, ''));
  }
  return out;
}
const WRITES = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
async function readClaude(file) {
  const turns = new Turns(),
    up = new Map(), // which line follows which
    order = new Map(),
    writing = new Map();
  let cwd = '',
    leaf = '',
    totals = null,
    n = 0;
  for await (const line of each(file)) {
    const m = parse(line);
    if (!m) continue;
    if (m.type === 'cost-state') totals = { cost: m.totalCostUSD, models: m.modelUsage };
    if (m.isSidechain) continue;
    cwd ||= m.cwd ?? '';
    if (m.uuid) {
      up.set(m.uuid, m.logicalParentUuid ?? m.parentUuid ?? '');
      order.set(m.uuid, n++);
      if (['user', 'assistant'].includes(m.type)) leaf = m.uuid;
    }
    const at = time(m.timestamp),
      said = claudeSaid(m);
    if (said) {
      const t = turns.start(said, m.uuid, at);
      t.mid = m.type === 'attachment';
    } else if (m.type === 'assistant')
      for (const p of partsOf(m.message?.content)) {
        if (p.type === 'text' && real(m.message.model)) turns.say(p.text, at);
        if (p.type !== 'tool_use') continue;
        if (WRITES.has(p.name)) writing.set(p.id, [p.input?.file_path ?? p.input?.notebook_path]);
        if (['Bash', 'PowerShell'].includes(p.name)) writing.set(p.id, writtenBy(p.input?.command, cwd));
      }
    else if (m.type === 'user')
      for (const p of partsOf(m.message?.content))
        if (p.type === 'tool_result' && writing.has(p.tool_use_id) && !p.is_error)
          turns.touch(writing.get(p.tool_use_id));
  }
  // What the user took back is still in the file, on a branch nobody went on with.
  const live = new Set();
  let from = 0;
  for (let u = leaf; u && !live.has(u); u = up.get(u)) {
    if (!up.has(u)) break;
    live.add(u);
    from = up.get(u) && !up.has(up.get(u)) ? order.get(u) : 0;
  }
  let on = true;
  turns.list = turns.list.filter(t => {
    if (!t.mid) on = live.has(t.key) || order.get(t.key) < from;
    return on;
  });
  return turns.done(cwd, { totals });
}

const changed = c => (Array.isArray(c) ? c.map(x => x?.path) : Object.keys(c ?? {}));
async function readCodex(file) {
  const turns = new Turns();
  let cwd = '',
    n = 0;
  for await (const line of each(file)) {
    const m = parse(line),
      p = m?.payload;
    if (!p) continue;
    n++;
    if (m.type === 'session_meta') cwd ||= p.cwd ?? '';
    const at = time(m.timestamp),
      said = codexSaid(m);
    if (said) turns.start(said, said.key ?? `${m.timestamp}/${n}`, at);
    else if (m.type === 'event_msg') {
      turns.say(codexAnswer(m), at);
      if (p.type === 'patch_apply_end' && p.success !== false) turns.touch(changed(p.changes));
      if (p.type === 'item_completed' && p.item?.type === 'FileChange' && !/fail|declin/i.test(p.item.status ?? ''))
        turns.touch(changed(p.item.changes));
      if (p.type === 'item_completed' && p.item?.type === 'CommandExecution' && p.item.exit_code === 0)
        turns.touch(writtenBy([p.item.command].flat().at(-1), cwd));
      if (p.type === 'thread_rolled_back') turns.list.splice(-(p.num_turns ?? 0) || turns.list.length);
    }
  }
  return turns.done(cwd, { totals: null });
}
