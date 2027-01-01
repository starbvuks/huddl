// @ts-nocheck: what the providers' own programs send has no types yet. It is the one file of the core that is not checked.
// Every provider becomes the same thing: agent.turn(text, onText, onOpen, pictures) -> final text, abort(), reset(), fresh.
// A seat with full on works with everything its own app has: its tools, the user's connections, skills and sub-agents. Whatever needs a yes goes to seat.permit, the room's desk, where the user decides.
// Without it (look only) models may open and search files, and nothing they have writes or runs anything.
// Private reasoning events are dropped here; only what a model posts leaves this file.
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { mkdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { ENGINE, HOME, WIN, start, run, end, has, working, yields } from './platform.mjs';
import { askedAs, fromAcp, fromClaude, fromCodex, alike } from './native.mjs';
import { Ear, Terms, cursorHome, hook } from './ears.mjs';
import { holds, sharesDoor } from './holders.mjs';
import { readJson } from './lines-in.mjs';
import { Outside, lay, signedOut } from './acp.mjs';
import { Totals, add, ofAcp, ofClaude, ofCursor, totalsOfClaude, turnOfClaude } from './counts.mjs';

const TURN_LIMIT_MS = 10 * 60_000,
  SILENT_MS = 4 * 60_000; // Cursor tells of every thought it has: nothing at all for this long means it hangs, and it is asked again
// Everyone may read this computer except the saved conversations: private chats stay private. Claude, Cursor and OpenCode have rules for it, Codex its own sandbox, Kimi the one macOS has. (On Windows, Codex and Kimi have no such lock.)
// +find is for looking for something; a file it already knows, Codex opens itself.
const BY_HAND =
  '\n\nYour own shell works here for reading. When you already know which file you need, open it with a plain command (rg, sed, cat, ls). Use +find, as described above, to look for something in this conversation or in a project.';
// What went wrong, and when it is worth another try, if that came along.
const wentWrong = ({ message = 'request failed', data }) => {
  message = String(message);
  const min = Math.ceil((data?.retryAfterMs ?? 0) / 60_000);
  return min > 1 ? `${message} Try again in ${min} minutes.` : message;
};
// What a tool says about why it will not start, in one line. A path would name the person, so theirs is written short.
const COLOURS = new RegExp(`${String.fromCharCode(27)}\\[[\\d;]*m`, 'g');
export const whyNot = text => {
  const lines = String(text ?? '')
      .replace(COLOURS, '')
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(Boolean),
    at = lines.findIndex(l => /^(error|fatal|thread '.*panicked)|\berror:/i.test(l));
  if (at < 0) return '';
  const rest = /^in `/.test(lines[at + 1] ?? '') ? ` ${lines[at + 1]}` : '';
  return `${lines[at].replace(/^.*?\berror:\s*/i, '')}${rest}`.split(HOME).join('~').slice(0, 200);
};
/** Waits only so long. What never answers would hold up everybody who waits for it. */
const within = (ms, what, p) => {
  let t;
  return Promise.race([
    p,
    new Promise((_, no) => {
      t = setTimeout(() => no(Object.assign(new Error(what), { late: true })), ms);
    }),
  ]).finally(() => clearTimeout(t));
};
/** Asks again when the tool was started anew in the middle of it, as happens right after somebody signed in. */
export const steady = async (ask, tries = 4) => {
  for (let n = 1; ; n++)
    try {
      return await ask();
    } catch (e) {
      if (!e.renewed || n >= tries) throw e;
    }
};
const CHATS = ['threads', 'backups', 'recall', 'guests.json', 'ears', 'spend'],
  chats = () => CHATS.map(d => path.join(claude.briefs, d));
const SEALED = () => ({
  default_permissions: 'room',
  permissions: { room: { filesystem: { ':root': 'read', ...Object.fromEntries(chats().map(d => [d, 'none'])) } } },
});
const PRIVATE = [
  '.ssh/**',
  '.aws/**',
  '.gnupg/**',
  '.config/gh/**',
  '.netrc',
  'Library/Keychains/**',
  'Library/Application Support/idea-room/workspace/**',
  ...(WIN
    ? [
        'AppData/Roaming/Huddl/**',
        'AppData/Roaming/GitHub CLI/**',
        'AppData/Local/Microsoft/Credentials/**',
        'AppData/Roaming/Microsoft/Credentials/**',
        'AppData/Local/Google/Chrome/User Data/**',
      ]
    : []),
]
  .map(p => `Read(~/${p})`)
  .concat('Read(**/.env)', 'Read(**/.env.*)');
const tidy = p =>
  String(p ?? '')
    .replaceAll(HOME, '~')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);

/* ---------- one process per turn (Claude, Cursor) ---------- */
// How much of what a model can hold at once is in use, as its own app counts it.
const held = u =>
  (u.input_tokens ?? 0) +
  (u.cache_creation_input_tokens ?? 0) +
  (u.cache_read_input_tokens ?? 0) +
  (u.output_tokens ?? 0);
// Where every turn leaves what it used (spend.mjs). A turn is opened as it begins and gets its numbers at its end.
let book = { turn: () => () => {}, was: () => undefined, keep() {} };
export const keepBook = b => {
  book = b;
};
// While the user is asked something, nobody works.
const hold = t => {
    if (!t.held++) t.stood = Date.now();
  },
  release = t => {
    if (!--t.held) t.away = (t.away ?? 0) + Date.now() - t.stood;
  };
const engine = (...a) => yields(start(...a), ENGINE);
const OF_MODEL = ['model', 'effort', 'fast'];
// Who sits here got a new name, role, model or effort. True if the model has to hear about it.
const become = (a, seat, brief) => {
  const other = OF_MODEL.some(k => (a.seat[k] ?? '') !== (seat[k] ?? ''));
  for (const k of ['name', 'role', 'part', 'about', ...OF_MODEL]) a.seat[k] = seat[k];
  a.brief = brief;
  return other;
};
// Huddl was updated since it was told how things work here.
const renewed = (brief, text) =>
  `<brief>\n${brief}\n</brief>\nThat replaces what you were told about this room before.\n\n${text}`;
// Cursor hands over a hiccup of its servers as if it were the answer. It is over in a moment, and the conversation is still there.
export const hiccup = said => said.match(/(?:^|\n)\s*(Error: \w*Error: \[[a-z_]+\][^\n]{0,200})$/)?.[1] ?? null;
class CliAgent {
  become(seat, brief) {
    become(this, seat, brief);
    return true;
  }
  // ears: the folder where a hook of ours looks for what is said to it while it works. Without one it cannot be spoken to before it is done.
  constructor(o) {
    Object.assign(this, o);
    this.session = null;
    if (this.ears) {
      this.tell = async (text, answer = null) => (this.ear ? this.ear.tell(text, answer) : false);
      this.take = () => this.ear?.take() ?? '';
    }
  }
  get fresh() {
    return !this.session;
  }
  reset() {
    this.session = null;
  }
  // Being cut off is not forgetting: the session stays, and the next turn waits until the old process has let go of it.
  abort() {
    const c = this.child;
    if (!c) return;
    c.cut = true;
    end(c);
    setTimeout(() => end(c, 'SIGKILL'), 3000).unref();
  }
  async turn(text, onText, onOpen = () => {}, pictures = []) {
    await this.closing;
    this.ending = false;
    // One from outside that was brought in goes on in a copy of its old conversation (src/bringin.mjs).
    const { fork, apart } = this.seat,
      old = !this.session && apart ? fork : null,
      [cmd, plain] = this.command(this.seat, this.session, this.brief, old),
      first = this.fresh,
      whole = !this.briefInPrompt
        ? text
        : first
          ? `${this.brief}\n\n${text}`
          : this.anew
            ? renewed(this.brief, text)
            : text;
    const [args, prompt] = pictures.length ? this.attach(plain, whole, pictures) : [plain, whole];
    const bill = book.turn(this.seat),
      count = this.count(this.session ?? old, this.seat.model);
    return new Promise((resolve, reject) => {
      const child = engine(cmd, args, {
        cwd: this.cwd,
        env: { ...process.env, ROOM_DOOR: this.seat.door ?? 'http://127.0.0.1:9/' },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      this.child = child;
      this.closing = new Promise(r => {
        child.once('close', r);
        child.once('error', r);
      });
      const state = { text: '' };
      let err = '',
        failure = null,
        session = null,
        done = false,
        report = {},
        ear = null;
      const deaf = () => {
        this.ending = true;
        ear?.end();
        if (this.ear === ear) this.ear = null;
      };
      const timer = setTimeout(() => {
        failure = 'took longer than 10 minutes';
        end(child);
      }, TURN_LIMIT_MS);
      child.stderr.on('data', d => {
        err = (err + d).slice(-600);
      });
      child.stdin.on('error', () => {});
      child.stdin.end(prompt);
      readJson(child.stdout, m => {
        if (m.session_id) session = m.session_id;
        if (this.ears && session && !ear && !child.cut)
          ear = this.ear = new Ear({
            file: WIN ? '' : path.join(this.ears, `${session}.json`),
            heard: say => {
              state.aside = say;
            },
          });
        ear?.look();
        if (m.type === 'tool_call') m.subtype === 'started' ? aside(state) : ear?.step();
        if (m.type === 'result') {
          done = true;
          report = count(m);
          if (m.is_error) failure = String(m.result || 'the model returned an error').slice(0, 300);
        }
        const before = state.text,
          opened = this.parse(m, state);
        if (opened) for (const o of [opened].flat()) if (o) onOpen(o);
        if (state.text !== before) onText(state.text);
      });
      child.on('error', e => {
        clearTimeout(timer);
        reject(e);
      });
      child.on('close', () => {
        clearTimeout(timer);
        if (this.child === child) this.child = null;
        deaf();
        const slip = failure ? null : hiccup(state.text.trim());
        bill({ ...report, cut: !!child.cut, failed: !!(failure || slip) || !done });
        this.slips = slip ? (this.slips ?? 0) + 1 : 0;
        if (slip && session && this.slips < 3) {
          this.session = session;
          return setImmediate(reject, new Error(slip));
        }
        failure ??= slip;
        if (failure || !done) {
          if (!child.cut) this.session = null;
          return setImmediate(reject, new Error(failure || err.trim().split('\n').pop() || 'stopped before finishing'));
        }
        this.session = session;
        if (first || this.anew) this.told = this.brief;
        this.anew = false;
        if (old) this.seat.forked?.();
        setImmediate(() => resolve(last(state, state.text.trim())));
      });
    });
  }
}
// The first thing it says after it heard you, before its next step, is its answer to you.
const aside = t => {
  const words = t.text.trim();
  if (!t.aside || !words) return;
  const say = t.aside;
  t.aside = null;
  t.answered = words;
  say(words);
};
const claudeTools = s => {
  const t = [
      ...(s.files ? ['Read', 'Glob', 'Grep'] : []),
      ...(s.web ? ['WebSearch', ...(s.closed ? [] : ['WebFetch'])] : []),
    ].join(','),
    a = [t, s.door && 'mcp__room'].filter(Boolean).join(',');
  return a
    ? [
        '--tools',
        t,
        '--allowedTools',
        a,
        '--permission-mode',
        'dontAsk',
        ...(s.door ? ['--mcp-config', JSON.stringify({ mcpServers: { room: { type: 'http', url: s.door } } })] : []),
        ...(s.files ? ['--disallowedTools', PRIVATE.join(','), '--add-dir', path.parse(HOME).root] : []),
      ]
    : ['--tools', ''];
};
const base64 = p => readFileSync(p.path).toString('base64');
// The brief is long, and Windows allows only 32,767 characters in a command, so it travels as a file.
const inFile = brief => {
  const dir = path.join(claude.briefs, 'briefs'),
    f = path.join(dir, `${createHash('sha1').update(brief).digest('hex').slice(0, 16)}.txt`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(f, brief);
  return f;
};
const claude = {
  command: (s, session, brief, old) => [
    'claude',
    [
      '-p',
      '--model',
      s.model,
      ...(s.effort ? ['--effort', s.effort] : []),
      ...claudeTools(s),
      '--strict-mcp-config',
      '--setting-sources',
      '',
      '--disable-slash-commands',
      '--system-prompt-file',
      inFile(brief),
      '--output-format',
      'stream-json',
      '--include-partial-messages',
      '--verbose',
      ...(session ? ['--resume', session] : old ? ['--resume', old, '--fork-session'] : []),
    ],
  ],
  attach: (args, text, pictures) => [
    [...args, '--input-format', 'stream-json'],
    `${JSON.stringify({
      type: 'user',
      message: {
        role: 'user',
        content: [
          { type: 'text', text },
          ...pictures.map(p => ({ type: 'image', source: { type: 'base64', media_type: p.type, data: base64(p) } })),
        ],
      },
    })}\n`,
  ],
  count: (session, model) => m => {
    const now = totalsOfClaude(m),
      was = session ? book.was(session) : null;
    if (m.session_id) book.keep(m.session_id, now);
    return turnOfClaude({ used: ofClaude(m.usage), now, was, model });
  },
  parse: (m, s) => {
    const d = m.type === 'stream_event' && m.event?.delta;
    if (d?.type === 'text_delta') s.text += d.text;
    if (
      m.type === 'stream_event' &&
      m.event?.type === 'content_block_start' &&
      m.event.content_block?.type === 'tool_use'
    )
      s.text = '';
    if (m.type === 'assistant')
      return m.message?.content
        ?.filter(c => c.type === 'tool_use')
        .map(c =>
          tidy(
            c.input?.file_path ??
              c.input?.query ??
              c.input?.url ??
              [c.input?.pattern, c.input?.path].filter(Boolean).join(' in '),
          ),
        );
  },
};
// Claude with everything it has: one process that stays open between turns, so it answers at once and keeps its connections. It asks the room before it does something.
const QUIET_MS = 4 * 60_000,
  REST_MS = 10 * 60_000,
  LOOK_MS = 90_000,
  NOT_HERE = ['AskUserQuestion', 'EnterPlanMode', 'ExitPlanMode', 'ScheduleWakeup'];
const HOUSE =
  'You are in a group chat called Huddl. Who you are there and how it works comes in a message between <brief> tags. It holds for the whole conversation, above your usual way of working, until a newer one replaces it. If the conversation is summarized, keep the newest brief word for word. Every step costs time, so take all of those together that do not need what another one brings: the files you will want to read, the searches, the checks, in one go.';
// All of its abilities are a long read (some 50,000 tokens) before the first word, and every new room, chat and restart would pay for it again. So one conversation that has only read that is kept, and each new one starts as a copy of it: the same abilities, already read.
export class Warm {
  constructor(make, file = '', now = Date.now) {
    Object.assign(this, { make, file, now, going: new Map(), guide: '' });
    try {
      this.kept = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      this.kept = {};
    }
  }
  // What it read may have changed since: another day, or other instructions.
  mark(key) {
    return `${[
      path.join(HOME, '.claude', 'CLAUDE.md'),
      path.join(HOME, '.claude', 'settings.json'),
      path.join(key.cwd, 'CLAUDE.md'),
      path.join(key.cwd, 'AGENTS.md'),
    ]
      .map(f => {
        try {
          return Math.round(statSync(f).mtimeMs);
        } catch {
          return 0;
        }
      })
      .join()},${this.guide.length}`;
  }
  async take(key, ...how) {
    const k = Object.values(key).join('|'),
      mark = this.mark(key),
      had = this.kept[k];
    if (had && had.mark === mark && this.now() - had.at < 12 * 3600_000) return had.id;
    if (!this.going.has(k))
      this.going.set(
        k,
        this.make(...how)
          .then(
            id => {
              if (id) {
                this.kept[k] = { id, mark, at: this.now() };
                this.save();
              }
              return id;
            },
            () => null,
          )
          .finally(() => this.going.delete(k)),
      );
    return this.going.get(k);
  }
  drop(id) {
    for (const k in this.kept) if (this.kept[k].id === id) delete this.kept[k];
    this.save();
  }
  save() {
    for (const k in this.kept) if (this.now() - this.kept[k].at > 24 * 3600_000) delete this.kept[k];
    if (this.file)
      try {
        writeFileSync(this.file, JSON.stringify(this.kept));
      } catch {}
  }
}
const claudeKey = (s, cwd) => ({
    model: s.model,
    effort: s.effort ?? '',
    web: !!s.web,
    rooms: !!s.rooms,
    cwd: s.folder || cwd,
  }),
  claudeEnv = () => ({
    ...process.env,
    CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1',
    // It sums up what it has read some 33,000 before this size. Left alone that is at 365,000, all of it read again at every step:
    // over two days of real work this cost 23% less, and smaller sizes no less, as it then sums up too often.
    CLAUDE_CODE_AUTO_COMPACT_WINDOW: process.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW || '220000',
    BASH_MAX_TIMEOUT_MS: '7200000',
    MCP_TOOL_TIMEOUT: '600000',
  });
// When its conversation is full, Claude writes down what it had before it goes on. Left alone that is some 80,000 characters and four minutes, most of it
// what the room keeps anyway, and it goes on half full again. So the room is the long memory, and it keeps only what nobody else has.
const SUM_UP = `This conversation goes on in Huddl, which keeps every message of the room, every decision, every job and every file, and gives you back what matters the moment you go on. So be brief: at most 900 words in all, as short lines. This holds over anything else you were told about such a summary.
Leave out: what the user and the others wrote that is not about your own work, how the room works, code, file contents, guides and references you can open again, and work that is finished and handed in.
Write, in this order, what you need to go on without asking anybody:
- every job that is yours and not finished, also one you have not begun: what it is, in the words it was given to you, which files, and how far it is
- what has to hold for it: every limit the user set, word for word, and what you agreed with somebody
- what you are in the middle of and the very next step
- files you changed and did not hand in yet, and why
- what you saw work yourself, apart from what somebody else told you
- what you tried that did not work, and why
- exact paths, branches, commits, ports, ids and commands you need again, and what is still running and whose it is
- what you wait for, and from whom`;
const claudeArgs = (s, more = []) => [
  '-p',
  '--model',
  s.model,
  ...(s.effort ? ['--effort', s.effort] : []),
  '--input-format',
  'stream-json',
  '--output-format',
  'stream-json',
  '--include-partial-messages',
  '--replay-user-messages',
  '--verbose',
  '--permission-mode',
  'default',
  '--permission-prompt-tool',
  'stdio',
  '--setting-sources',
  'user,project,local',
  '--settings',
  JSON.stringify({ disableAllHooks: true }),
  '--append-system-prompt-file',
  inFile(HOUSE),
  '--mcp-config',
  JSON.stringify({ mcpServers: { room: { type: 'http', url: s.door } } }),
  '--allowedTools',
  'mcp__room',
  '--disallowedTools',
  [...PRIVATE, ...NOT_HERE].join(','),
  '--add-dir',
  path.parse(HOME).root,
  ...more,
];
const warmUp = (s, cwd, guide) =>
  new Promise(done => {
    const c = start('claude', claudeArgs(s), {
        cwd: s.folder || cwd,
        env: claudeEnv(),
        stdio: ['pipe', 'pipe', 'ignore'],
      }),
      t = setTimeout(() => {
        end(c, 'SIGKILL');
        done(null);
      }, 45_000);
    t.unref();
    const bill = book.turn({ provider: 'claude', model: s.model, own: true });
    let id = null;
    c.stdin.on('error', () => {});
    c.on('error', () => done(null));
    c.on('close', () => {
      clearTimeout(t);
      done(id);
    });
    readJson(c.stdout, m => {
      if (m.type === 'result') {
        if (!m.is_error && m.subtype === 'success') id = m.session_id;
        bill(claude.count(null, s.model)(m));
        c.stdin.end();
        setTimeout(() => end(c), 1500).unref();
      }
    });
    c.stdin.write(
      `${JSON.stringify({
        type: 'user',
        message: {
          role: 'user',
          content: [
            {
              type: 'text',
              text: `${guide ? `<drawing-guide>\n${guide}\n</drawing-guide>\n\n` : ''}Your brief and the conversation come in the next message. Do nothing yet and reply with exactly: Ready`,
            },
          ],
        },
      })}\n`,
    );
  });
// Its last word when something was said to it on the way: what it answered at once is not said twice, and what it had already written is not lost.
const both = (a, b) =>
    !a || /^pass\.?$/i.test(a) ? b : !b || /^pass\.?$/i.test(b) ? a : b.length < a.length / 2 ? `${a}\n\n${b}` : b,
  last = (t, said) => (t.answered && said.trim() === t.answered ? 'PASS' : said);
// One question to someone quick: no tools, no add-ons, nothing kept. The program for the next one is started ahead, so nobody waits for that.
const SPARE_MS = 5 * 60_000;
class Quick {
  constructor(cwd) {
    Object.assign(this, { cwd, spare: new Map() });
  }
  make(model, system) {
    const c = start(
      'claude',
      [
        '-p',
        '--model',
        model,
        '--effort',
        'low',
        '--tools',
        '',
        '--strict-mcp-config',
        '--setting-sources',
        '',
        '--disable-slash-commands',
        '--no-session-persistence',
        '--system-prompt-file',
        inFile(system),
        '--input-format',
        'stream-json',
        '--output-format',
        'stream-json',
        '--verbose',
      ],
      { cwd: this.cwd, env: process.env, stdio: ['pipe', 'pipe', 'pipe'] },
    );
    let err = '',
      over = false;
    c.stdin.on('error', () => {});
    c.stderr.on('data', d => {
      err = (err + d).slice(-600);
    });
    c.said = new Promise((yes, no) => {
      const gone = e => {
        over = true;
        no(e);
      };
      c.on('error', gone);
      c.on('close', () => gone(new Error(err.trim().split('\n').pop() || 'stopped before finishing')));
      readJson(c.stdout, m => {
        if (m.type !== 'result') return;
        c.bill?.(claude.count(null, model)(m));
        if (m.is_error || m.subtype !== 'success')
          gone(new Error(String(m.result || 'the model returned an error').slice(0, 300)));
        else {
          over = true;
          yes(String(m.result ?? '').trim());
        }
        c.stdin.end();
        setTimeout(() => end(c), 1500).unref();
      });
    });
    c.said.catch(() => {});
    c.usable = () => !over && c.exitCode === null;
    return c;
  }
  drop(key) {
    const x = this.spare.get(key);
    if (!x) return;
    this.spare.delete(key);
    clearTimeout(x.timer);
    x.child.stdin.end();
    end(x.child);
  }
  ready(model, system) {
    const key = `${model} ${system}`,
      had = this.spare.get(key);
    if (had?.child.usable()) {
      had.timer.refresh();
      return;
    }
    this.drop(key);
    const timer = setTimeout(() => this.drop(key), SPARE_MS);
    timer.unref();
    this.spare.set(key, { child: this.make(model, system), timer });
  }
  async ask(model, system, prompt, thread) {
    const key = `${model} ${system}`,
      had = this.spare.get(key);
    if (had) {
      this.spare.delete(key);
      clearTimeout(had.timer);
    }
    const c = had?.child.usable() ? had.child : this.make(model, system),
      t = setTimeout(() => end(c), 120_000);
    t.unref();
    c.bill = book.turn({ provider: 'claude', model, own: true, thread });
    c.stdin.write(
      `${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: prompt }] } })}\n`,
    );
    try {
      return await c.said;
    } finally {
      clearTimeout(t);
    }
  }
  close() {
    for (const k of [...this.spare.keys()]) this.drop(k);
  }
}
class ClaudeAgent {
  constructor(seat, brief, cwd, warm) {
    this.warm = warm;
    Object.assign(this, { seat, brief, cwd, session: null, n: 0 });
  }
  get fresh() {
    return !this.session;
  }
  get load() {
    return this.fresh ? null : (this.seat.load ?? null);
  }
  reset() {
    this.session = null;
    this.seat.load = null;
    this.close();
  }
  // The same conversation goes on with another model or effort.
  become(seat, brief) {
    if (become(this, seat, brief)) this.due = true;
    if (this.due && !this.active) this.close();
    return true;
  }
  close() {
    const c = this.child;
    this.due = false;
    this.child = null;
    if (c) {
      c.cut = true;
      c.stdin.end();
      end(c);
      setTimeout(() => end(c, 'SIGKILL'), 3000).unref();
    }
  }
  open() {
    const s = this.seat;
    const from = this.session ? null : (s.fork ?? this.from);
    if (!this.session) {
      this.told = null;
      this.guided = !!from && !s.apart && !!this.warm.guide; // one from outside never read our drawing guide
    }
    const args = claudeArgs(
      s,
      this.session ? ['--resume', this.session] : from ? ['--resume', from, '--fork-session'] : [],
    );
    const c = engine('claude', args, {
      cwd: s.folder || this.cwd,
      env: claudeEnv(),
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.child = c;
    c.err = '';
    // What its totals begin with: those of the conversation it goes on from.
    c.was = this.session || from ? book.was(this.session ?? from) : null;
    c.asks = new Map();
    c.stdin.on('error', () => {});
    c.stderr.on('data', d => {
      c.err = (c.err + d).slice(-600);
    });
    const gone = why => {
      if (this.child === c) this.child = null;
      if (from && !this.session && !c.cut) this.warm.drop(from);
      const t = this.active;
      if (t?.child === c) {
        if (!t.cut) this.session = null;
        t.end(new Error(why));
      }
    };
    c.on('error', e => gone(e.message));
    c.on('close', () => gone(c.err.trim().split('\n').pop() || 'stopped before finishing'));
    readJson(c.stdout, m => this.hear(c, m));
    // It asks the room before it sums itself up (SUM_UP), also where the user's own hooks stay off.
    this.say(c, {
      type: 'control_request',
      request_id: 'keep',
      request: { subtype: 'initialize', hooks: { PreCompact: [{ hookCallbackIds: ['keep'] }] } },
    });
    return c;
  }
  say(c, o) {
    c.stdin.write(`${JSON.stringify(o)}\n`);
  }
  // Something is said to it while it works. It does not stop: it hears it after the step it is at. answer gets the first thing it says to that.
  async tell(text, answer = null) {
    const t = this.active;
    if (!t || t.cut || t.done || t.child !== this.child || !this.session) return false;
    const uuid = randomUUID();
    (t.told ??= new Map()).set(uuid, answer);
    this.say(t.child, { type: 'user', uuid, message: { role: 'user', content: [{ type: 'text', text }] } });
    return true;
  }
  async hear(c, m) {
    const t = this.active?.child === c ? this.active : null;
    t?.beat();
    if (m.type === 'control_request' && m.request?.subtype === 'hook_callback')
      return this.say(c, {
        type: 'control_response',
        response: { subtype: 'success', request_id: m.request_id, response: { systemMessage: SUM_UP } },
      });
    if (m.type === 'control_request' && m.request?.subtype === 'can_use_tool') {
      const { tool_name: name, input = {}, tool_use_id: key } = m.request,
        q = fromClaude(name, input, this.seat.web);
      c.asks.set(m.request_id, key);
      if (t) hold(t);
      const a = q
        ? await this.seat.permit({ ...q, key, cwd: q.cwd ?? (this.seat.folder || undefined), stop: () => this.abort() })
        : { yes: true };
      if (t) {
        release(t);
        t.beat();
      }
      if (c.asks.delete(m.request_id))
        this.say(c, {
          type: 'control_response',
          response: {
            subtype: 'success',
            request_id: m.request_id,
            response: a.yes ? { behavior: 'allow', updatedInput: input } : { behavior: 'deny', message: a.say },
          },
        });
      return;
    }
    if (m.type === 'control_request')
      return this.say(c, {
        type: 'control_response',
        response: { subtype: 'error', request_id: m.request_id, error: 'Not available here' },
      });
    if (m.type === 'user' && Array.isArray(m.message?.content))
      for (const x of m.message.content)
        if (x.type === 'tool_result') {
          const out = typeof x.content === 'string' ? x.content : (x.content ?? []).map(y => y.text ?? '').join('\n');
          this.seat.over(x.tool_use_id, { ok: !x.is_error, out });
          if (!m.parent_tool_use_id && !/^Async agent launched/.test(out))
            this.seat.helper?.(x.tool_use_id, { state: x.is_error ? 'failed' : 'ready', said: out });
        }
    if (m.type === 'assistant' && !m.parent_tool_use_id)
      for (const x of m.message?.content ?? [])
        if (x.type === 'tool_use' && /^(Agent|Task)$/.test(x.name))
          this.seat.helper?.(x.id, { title: x.input?.description });
    if (m.type === 'system' && m.subtype === 'compact_boundary') {
      this.told = null;
      this.guided = false;
    } // it summarized what it had, so it hears its brief again
    if (m.type === 'assistant' && !m.parent_tool_use_id && m.message?.usage)
      this.seat.load = { size: this.seat.load?.size ?? 0, used: held(m.message.usage) };
    if (m.type === 'result' && this.seat.load && m.modelUsage)
      this.seat.load.size =
        Math.max(0, ...Object.values(m.modelUsage).map(x => x.contextWindow ?? 0)) || this.seat.load.size;
    if (!t) return;
    if (m.type === 'assistant' && m.session_id) {
      this.session = m.session_id;
      if (!m.message?.model?.startsWith('<')) this.seat.forked?.(); // it goes on in its old conversation now
    }
    if (m.type === 'user' && m.isReplay && t.told?.has(m.uuid)) {
      const say = t.told.get(m.uuid);
      t.told.delete(m.uuid);
      if (say) t.aside = say;
      return;
    } // it has heard what was said while it worked
    if (m.type === 'assistant' && !m.parent_tool_use_id && t.aside) {
      const words = (m.message?.content ?? [])
        .filter(x => x.type === 'text')
        .map(x => x.text)
        .join('')
        .trim();
      if (words) {
        t.aside(words);
        t.aside = null;
        t.answered = words;
      }
    }
    if (m.type === 'result') {
      t.used = add(t.used, ofClaude(m.usage));
      t.now = totalsOfClaude(m);
      t.session = m.session_id;
      if (t.cut) return t.over();
      const bad = m.is_error || m.subtype !== 'success';
      if (bad) this.session = null;
      else this.session = m.session_id ?? this.session;
      const said = (t.text || m.result || '').trim();
      // Something was said to it just as it finished: it hears that now and goes on, so this is not its last word yet.
      if (!bad && t.told?.size) {
        t.first = both(t.first, said);
        t.text = '';
        clearTimeout(t.late);
        t.late = setTimeout(() => t.end(null, t.first), 45_000);
        t.late.unref();
        return;
      }
      clearTimeout(t.late);
      return bad && !t.first
        ? t.end(new Error(String(m.result || m.errors?.join(' ') || 'the model returned an error')))
        : t.end(null, last(t, both(t.first, bad ? '' : said)));
    }
    this.types(t, m);
    if (m.parent_tool_use_id) {
      if (m.type === 'assistant')
        for (const o of claude.parse(m, { text: '' }) ?? [])
          if (o) {
            t.onOpen(o);
            this.seat.helper?.(m.parent_tool_use_id, { last: o });
          }
      return;
    } // a helper of its own: what it opens shows, what it says does not
    const before = t.text,
      opened = claude.parse(m, t);
    if (opened) for (const o of opened) if (o) t.onOpen(o);
    if (t.text !== before) t.onText(t.text);
  }
  // The words of a file while they are still being written.
  types(t, m) {
    const e = m.type === 'stream_event' && m.event;
    if (!e) return;
    const at = `${m.parent_tool_use_id ?? ''} ${e.index}`;
    t.writes ??= new Map();
    if (e.type === 'content_block_start' && e.content_block?.type === 'tool_use')
      t.writes.set(at, { key: e.content_block.id, name: e.content_block.name, json: '' });
    const w = t.writes.get(at);
    if (!w) return;
    if (e.delta?.type === 'input_json_delta') {
      w.json += e.delta.partial_json;
      this.seat.typing?.(w.key, w.name, w.json);
    }
    if (e.type === 'content_block_stop') t.writes.delete(at);
  }
  abort() {
    this.wait?.(new Error('stopped'));
    const t = this.active;
    if (!t || t.cut) return;
    t.cut = true;
    this.say(t.child, { type: 'control_request', request_id: `stop${++this.n}`, request: { subtype: 'interrupt' } });
    setTimeout(() => {
      if (!t.done && this.child === t.child) this.close();
      t.over();
    }, 3000).unref();
    this.seat.over();
    t.reject(new Error('stopped'));
  }
  async turn(text, onText, onOpen = () => {}, pictures = []) {
    await this.closing;
    clearTimeout(this.idle);
    if (!this.session && !this.child && !this.seat.fork)
      try {
        this.from = await Promise.race([
          this.warm.take(claudeKey(this.seat, this.cwd), this.seat, this.cwd, this.warm.guide),
          new Promise((_, no) => {
            this.wait = no;
          }),
        ]);
      } finally {
        this.wait = null;
      }
    if (this.due) this.close();
    const child = this.child ?? this.open(),
      all =
        this.told === this.brief
          ? text
          : `<brief>\n${this.guided ? this.brief.replace(this.warm.guide, 'You can also draw: the drawing guide is at the start of this conversation.') : this.brief}\n</brief>\n\n${text}`;
    this.told = this.brief;
    let free, timer;
    this.closing = new Promise(r => {
      free = r;
    });
    return new Promise((resolve, reject) => {
      const bill = book.turn(this.seat),
        { model } = this.seat;
      const t = {
        child,
        text: '',
        onText,
        onOpen,
        reject,
        held: 0,
        over: () => {
          if (t.done) return;
          t.done = true;
          clearTimeout(timer);
          if (this.active === t) this.active = null;
          this.seat.over();
          bill({
            ...turnOfClaude({ used: t.used, now: t.now, was: child.was, model }),
            cut: !!t.cut,
            failed: !!t.failed,
            away: t.away,
          });
          if (t.now !== undefined) child.was = t.now ?? undefined;
          if (t.session) book.keep(t.session, t.now);
          this.idle = setTimeout(() => this.close(), QUIET_MS);
          this.idle.unref();
          free();
        },
        end: (e, said) => {
          t.failed = !!e;
          t.over();
          e ? reject(e) : resolve(said);
        },
        beat: () => {
          clearTimeout(timer);
          timer = setTimeout(() => {
            if (t.held || this.seat.running?.()) return t.beat(); /* a long test or build says nothing for a while */
            this.abort();
            reject(new Error('nothing happened for 10 minutes'));
          }, TURN_LIMIT_MS);
        },
      };
      this.active = t;
      t.beat();
      this.say(child, {
        type: 'user',
        message: {
          role: 'user',
          content: [
            { type: 'text', text: all },
            ...pictures.map(p => ({ type: 'image', source: { type: 'base64', media_type: p.type, data: base64(p) } })),
          ],
        },
      });
    });
  }
}
const cursor = {
  briefInPrompt: true,
  command: (s, session) => [
    'cursor-agent',
    [
      '-p',
      '--trust',
      ...(s.door ? ['--approve-mcps'] : []),
      '--mode',
      'ask',
      '--model',
      cursorVariant(s),
      '--output-format',
      'stream-json',
      '--stream-partial-output',
      ...(session ? ['--resume', session] : []),
    ],
  ],
  attach: (args, text, pictures) => [
    args,
    `${text}\n\nOpen these to see the attached pictures (you may, whatever was said about files):\n${pictures.map((p, i) => `image ${i + 1}: ${p.path}`).join('\n')}`,
  ],
  count: () => m => ({ used: ofCursor(m.usage) }),
  parse: (m, s) => {
    if (m.type === 'tool_call' && m.subtype === 'started') {
      s.text = '';
      const a = Object.values(m.tool_call ?? {}).find(v => v?.args)?.args ?? {};
      return tidy(a.path ?? a.targetDirectory ?? a.pattern ?? a.globPattern ?? a.command);
    } // text before a tool call is a preamble
    if (m.type === 'assistant' && m.timestamp_ms && !m.model_call_id)
      for (const c of m.message?.content ?? []) if (c.type === 'text') s.text += c.text;
  },
};

/* ---------- one shared process, many sessions (Codex, Kimi, OpenCode) ---------- */
const START_MS = 60_000,
  ASK_MS = 45_000;
class Rpc {
  constructor(o) {
    Object.assign(this, o);
    this.pending = new Map();
    this.turns = new Map();
    this.known = new Set(); // the conversations somebody has in this one
    this.id = 0;
    this.generation = 0;
  }
  // Nobody has said anything for a while: it ends, and with it every tool it has open. Whoever is talked to next finds
  // their conversation again (`rejoin`). One that was only started to be asked something small goes sooner. It stays where
  // a conversation could not be found again, and while anything a model started in there is still running.
  quiet() {
    clearTimeout(this.still);
    this.still = setTimeout(() => this.rest().catch(() => {}), this.known.size ? REST_MS : LOOK_MS);
    this.still.unref();
  }
  get idle() {
    return this.child && !this.turns.size && !this.pending.size;
  }
  async rest() {
    const c = this.child;
    if (!c) return false;
    if (!this.idle || (this.known.size && ((this.terms?.all.size ?? 0) || (await working(c.pid))))) {
      this.quiet();
      return false;
    }
    if (c !== this.child || !this.idle || (this.known.size && !this.rejoin)) return false;
    this.renew('it rests');
    return true;
  }
  ensure() {
    return (this.ready ??= this.begin().catch(e => {
      this.ready = null;
      throw e;
    }));
  }
  // What it will not take is left out, one thing at a time, for as long as `without` finds something in what it said.
  async begin() {
    for (let n = 0; ; n++)
      try {
        return await this.start();
      } catch (e) {
        if (n >= 30 || !this.without?.(e)) throw e;
      }
  }
  async start() {
    const [cmd, args] = await this.command();
    const env = typeof this.env === 'function' ? this.env() : this.env;
    this.hooked = !!env?.CURSOR_DATA_DIR;
    const child = engine(cmd, args, {
      cwd: this.cwd,
      env: { ...process.env, ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.child = child;
    child.stdin.on('error', () => {});
    let up = false,
      last = '';
    child.stderr.on('data', d => {
      if (!up) last = (last + d).slice(-4000);
      this.overheard?.(String(d));
    });
    const gone = (why, renewed = false) => {
      if (this.child !== child) return;
      this.child = this.ready = null;
      this.generation++;
      this.known.clear();
      this.terms?.end();
      const e = Object.assign(new Error(why), { renewed });
      for (const p of this.pending.values()) p.reject(e);
      for (const t of this.turns.values()) t.reject(e);
      this.pending.clear();
      this.turns.clear();
    };
    this.gone = gone;
    child.on('error', e => gone(e.message));
    child.on('close', () => gone((!up && (whyNot(last) || this.lastWords?.(last))) || 'its process stopped'));
    readJson(child.stdout, m => {
      if (m.id !== undefined && !m.method) {
        const p = this.pending.get(m.id);
        this.pending.delete(m.id);
        return m.error
          ? p?.reject(Object.assign(new Error(wentWrong(m.error)), { code: m.error.code, data: m.error.data }))
          : p?.resolve(m.result);
      }
      if (m.id !== undefined) {
        Promise.resolve(this.refuse(m))
          .catch(e => ({ error: { code: -32000, message: e.message } }))
          .then(r => this.send({ id: m.id, ...r }));
        return;
      } // tools and permissions: the room decides
      this.onEvent(m);
    });
    try {
      await within(this.startMs ?? START_MS, 'it started, but does not answer', this.handshake(this));
    } catch (e) {
      if (e.late && this.child === child) {
        this.gone(e.message);
        end(child);
      }
      throw e;
    }
    up = true;
    last = '';
  }
  send(o) {
    this.child?.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...o })}\n`);
  }
  call(method, params) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ id, method, params });
    });
  }
  kill() {
    this.terms?.end();
    end(this.child);
  }
  // Ended to be started anew: whoever asks next gets a new one, not the one that is on its way out.
  renew(why = 'it is started again') {
    const c = this.child;
    if (!c) return;
    this.gone(why, true);
    end(c);
  }
  // Asks the room on behalf of whoever is talking. While the user thinks, the clock of that turn stands still.
  async ask(t, q, key, more) {
    if (!t?.seat?.permit) return { yes: false, say: 'Not available here.' };
    if (!q) return { yes: true };
    hold(t);
    try {
      return await t.seat.permit({
        ...q,
        ...more,
        key,
        cwd: q.cwd ?? (t.seat.folder || undefined),
        stop: () => t.stop(),
      });
    } finally {
      release(t);
      t.beat();
    }
  }
}
const helped = t =>
  [...t.calls.values()].some(c => c.rawInput?.subagent_type || /^(Agent|AgentSwarm|Task)\b/.test(c.title ?? ''));
class RpcAgent {
  constructor(rpc, seat, brief) {
    Object.assign(this, { rpc, seat, brief });
    this.session = null;
  }
  get fresh() {
    return !this.session || (this.generation !== this.rpc.generation && !this.rpc.rejoin);
  }
  become(seat, brief) {
    if (become(this, seat, brief)) this.due = true;
    return true;
  }
  // What it was talking in has ended since. The conversation itself is on the disk of its provider.
  async back() {
    if (!this.session || this.generation === this.rpc.generation) return;
    const id = this.session,
      now = this.rpc.generation;
    try {
      await this.rpc.rejoin(id, this.seat, this.brief);
      this.due = false;
      if (now !== this.rpc.generation) throw new Error('its process stopped');
      this.generation = now;
      this.rpc.known.add(id);
    } catch {
      if (this.session === id) this.session = null;
    }
  }
  get load() {
    return this.fresh ? null : (this.seat.load ?? null);
  }
  reset() {
    this.session = null;
    this.seat.load = null;
  }
  async tell(text, answer = null) {
    const t = this.active;
    if (!t || t.cancelled || t.ended || t.closing) return false;
    if (t.ear) return t.ear.tell(text, answer);
    if (!t.turnId || !this.rpc.steer) return false;
    const going = this.rpc.steer(this.session, t, text, answer).then(
      () => true,
      () => false,
    );
    (t.telling ??= new Set()).add(going);
    const ok = await going;
    t.telling.delete(going);
    if (ok && answer && !this.rpc.later) t.aside = answer;
    return ok;
  }
  // What waits for it goes along with a result of the room's own tools. Not while a helper of its own is at work: that one would get it.
  take() {
    const t = this.active;
    return !t?.ear || t.cancelled || helped(t) ? '' : t.ear.take();
  }
  abort() {
    const t = this.active;
    this.active = null;
    if (t) {
      t.cancelled = true;
      if (t.first && !t.heard) this.session = null;
      t.reject(new Error('stopped'));
    }
  } // the session stays: being cut off is not forgetting
  // One turn at a time. Whoever was cut off is waited for, but only if it had really started: a turn cut while its session was still opening is simply dropped.
  async turn(text, onText, onOpen = () => {}, pictures = []) {
    let reject, resolve, over, free;
    const ended = new Promise(r => {
        over = () => r(true);
      }),
      finished = new Promise((a, b) => {
        resolve = a;
        reject = b;
      }),
      before = this.before;
    finished.catch(() => {});
    this.ending = false;
    this.before = new Promise(r => {
      free = r;
    });
    const t = {
      text: '',
      onText,
      onOpen,
      resolve,
      reject,
      over,
      seat: this.seat,
      held: 0,
      used: null,
      calls: new Map(),
      asked: [],
      stop: () => this.abort(),
    };
    this.active = t;
    const done = book.turn(this.seat),
      bill = more => done({ ...this.rpc.count(session, t), away: t.away, ...more });
    const still = p => Promise.race([p, finished]);
    let session,
      sent = false,
      timer;
    t.beat = () => {
      clearTimeout(timer);
      if (!t.ended) {
        timer = setTimeout(
          () => (t.held || t.seat.running?.() ? t.beat() : this.abort()),
          t.seat.provider === 'cursor' ? SILENT_MS : TURN_LIMIT_MS,
        );
        timer.unref();
      }
    };
    t.beat();
    try {
      const known = !this.fresh;
      await still(before);
      await still(this.rpc.ensure());
      if (known) await still(this.back());
      if (known && this.fresh) throw new Error('its memory of the room was lost'); // the room then tells it everything again
      const first = this.fresh;
      if (this.due && !first) await still(this.rpc.tune?.(this.session, this.seat));
      this.due = false;
      if (first) {
        this.session = null;
        this.generation = this.rpc.generation;
        session = await still(this.rpc.open(this.seat, this.brief));
        this.session = session;
        this.rpc.known.add(session);
      } else session = this.session;
      t.first = first;
      this.rpc.turns.set(session, t);
      sent = true;
      if (!first) t.heard = true;
      await still(
        this.rpc
          .prompt(
            session,
            first && this.rpc.briefInPrompt
              ? `${this.brief}\n\n${text}`
              : !first && this.anew
                ? renewed(this.brief, text)
                : text,
            t,
            this.seat,
            pictures,
          )
          .then(() => finished),
      );
      if (first || this.anew) this.told = this.brief;
      this.anew = false;
      // What was said too late to be heard goes back to the room before it hears that this turn is over, so it comes with the next one.
      this.ending = t.closing = true;
      t.ear?.end();
      if (t.telling?.size) await Promise.race([Promise.all(t.telling), new Promise(r => setTimeout(r, 3000).unref())]);
      await new Promise(r => setImmediate(r));
      if (t.cancelled) throw new Error('stopped');
      bill();
      return last(t, both(t.had, t.text.trim()));
    } catch (e) {
      if (t.ear && !t.cancelled) {
        t.closing = true;
        t.ear.end();
        await new Promise(r => setImmediate(r));
      }
      // One that was stopped says what it used once it has really stopped.
      if (sent && t.cancelled)
        this.stopping(session, t, ended).then(() => {
          bill({ cut: true });
          free();
        });
      else {
        if (sent) bill({ failed: true });
        if (sent && this.session === session) this.session = null;
        Promise.resolve(before).then(free);
      }
      throw e;
    } finally {
      t.ended = true;
      t.ear?.end();
      clearTimeout(timer);
      this.seat.over?.();
      if (!t.cancelled) {
        free();
        if (this.rpc.turns.get(session) === t) this.rpc.turns.delete(session);
      }
      if (this.active === t) this.active = null;
      this.rpc.quiet();
    }
  }
  // Asked again until it has really stopped: a stop that arrives before the turn has begun is lost.
  async stopping(session, t, ended) {
    let ok = false;
    for (let i = 0; i < 12 && !ok; i++) {
      ok = await Promise.race([ended, new Promise(r => setTimeout(r, i ? 500 : 250, false))]);
      if (!ok) this.rpc.cancel(session, t);
    }
    if (this.rpc.turns.get(session) === t) this.rpc.turns.delete(session);
    this.rpc.quiet();
    if (!ok && this.session === session) this.session = null;
  }
}
// A thread somebody else is invited to: nobody in it can reach this Mac. Two locks: the tool's own shell and file tools are off, and macOS keeps the whole program out of the user's folders and saved conversations.
// Nothing in the home folder can be read but what the program itself runs on. Other people's sessions in there, notes and add-ons stay shut too.
const KIMI_IN = ['credentials', 'oauth', 'device_id'];
// Kimi can reach its own sign-in, so in here it may not use its file tools at all, or fetch pages by itself: the room's tool reads those. A hook, because Kimi 2.4 reads permission rules from its settings and then never applies them.
const KIMI_SHUT = `\n[[hooks]]\nevent = "PreToolUse"\nmatcher = "^(?!WebSearch$|TodoList$|mcp__room__)"\ncommand = "echo 'Not available in this thread. You have WebSearch and the tools of the room.' >&2; exit 2"\n`;
const KEEP = {
  codex: {
    in: ['.codex'],
    out: [
      'sessions',
      'archived_sessions',
      'attachments',
      'automations',
      'backups',
      'memories',
      'skills',
      'plugins',
      'AGENTS.md',
      'history.jsonl',
    ].map(x => `.codex/${x}`),
  },
  'cursor-agent': {
    in: ['.cursor', '.local/share/cursor-agent'],
    out: [
      'hooks',
      'hooks.json',
      'mcp.json',
      'plugins',
      'plans',
      'rules',
      'skills',
      'commands',
      'agents',
      'projects',
      'chats',
      'acp-sessions',
      'ai-tracking',
      'browser-logs',
      'worktrees',
    ].map(x => `.cursor/${x}`),
  },
  kimi: { in: KIMI_IN.map(x => `.kimi-code/${x}`), out: [] }, // and a home of its own for everything it saves
  opencode: {
    in: ['.local/share/opencode', '.local/state/opencode', '.cache/opencode'],
    out: ['.local/state/opencode/service.json'],
  }, // the key to its other server, which has no wall
};
const real = p => {
    try {
      return realpathSync(p);
    } catch {
      try {
        return path.join(realpathSync(path.dirname(p)), path.basename(p));
      } catch {
        return p;
      }
    }
  },
  under = l => l.map(p => `(subpath ${JSON.stringify(real(p))})`).join(' ');
// Later lines win. The only address on this Mac that answers is the room's own.
export const shut = (cmd, cwd, thread) => {
  const { in: keep, out } = KEEP[cmd],
    home = l => under(l.map(x => path.join(HOME, x))),
    own =
      cmd === 'cursor-agent'
        ? under([path.join(HOME, '.cursor/chats', createHash('md5').update(real(cwd)).digest('hex'))]) +
          ` (regex ${JSON.stringify(
            `^${real(path.join(HOME, '.cursor/projects')).replace(/[.+]/g, '[$&]')}/${real(cwd)
              .replace(/[^A-Za-z0-9]+/g, '-')
              .replace(/^-/, '')
              .slice(0, 57)}`,
          )})`
        : '';
  const R = 'file-read-data file-read-xattr',
    W = `${R} file-write*`,
    rule = (verdict, what, where) => (where ? `(${verdict} ${what} ${where})` : ''); // a rule without a place would hold for everything
  return `(version 1)(allow default)${[
    rule('deny', W, under([HOME, '/private/tmp', '/Volumes', '/Users/Shared'])),
    rule('deny', W, '(regex "^/private/var/folders/[^/]+/[^/]+/T/")'),
    rule(
      'allow',
      R,
      home([
        '.local/bin',
        '.CFUserTextEncoding',
        '.local/share/mise',
        '.local/share/fnm',
        '.nvm',
        '.volta',
        '.npm-global',
        '.bun',
        '.asdf',
        'Library/pnpm',
      ]),
    ),
    rule('allow', W, home([...keep, 'Library/Keychains'])),
    rule('deny', W, home(out)),
    rule('allow', W, own),
    rule('allow', 'file-write*', cmd === 'codex' ? home(['.codex/sessions']) : ''),
    rule('deny', W, under(chats())),
    rule('allow', W, under([cwd])),
    rule('allow', R, thread ? under([path.join(claude.briefs, 'attachments', thread)]) : ''),
    rule(
      'allow',
      'file-read-data',
      cmd === 'kimi' ? `(literal ${JSON.stringify(real(path.join(HOME, '.agents/skills')))})` : '',
    ), // Kimi waits forever for a list of names it may not see; what is in them stays shut
    cmd === 'opencode' ? '' : rule('deny', 'network-outbound', '(remote ip "localhost:*")'),
    rule('allow', 'network-outbound', `(remote ip "localhost:${process.env.IDEA_ROOM_PORT || 4749}")`),
  ].join('')}`;
};
const walled = (cmd, args, cwd, thread) => {
  if (process.platform !== 'darwin') throw new Error('Sharing a thread works on a Mac only, for now.');
  const tmp = path.join(cwd, 'tmp');
  mkdirSync(tmp, { recursive: true });
  return [
    '/usr/bin/sandbox-exec',
    ['-p', shut(path.basename(cmd), cwd, thread), '/usr/bin/env', `TMPDIR=${tmp}/`, cmd, ...args],
  ];
};
// 'Look only' without the user's own add-ons: some of those take the web away and point to tools that are not here. It cannot change a file in the home folder either.
const lookOnly = (cmd, args, cwd) => {
  if (process.platform !== 'darwin') return [cmd, args];
  const home = l => under(l.map(x => path.join(HOME, x)));
  let hide = [
      '.cursor/hooks.json',
      '.cursor/plugins',
      '.cursor/mcp.json',
      '.claude/settings.json',
      '.claude/settings.local.json',
      '.claude/plugins',
    ],
    write = ['.cursor', '.local/share/cursor-agent'];
  if (cmd === 'opencode') {
    hide = ['.config/opencode/plugins'];
    write = KEEP.opencode.in;
    // On a new computer these are not there yet, and from behind the wall it cannot make the ones above them.
    // Its settings folder has to exist too, though it may only read there.
    for (const d of [...write, '.config/opencode'])
      try {
        mkdirSync(path.join(HOME, d), { recursive: true });
      } catch {}
    try {
      if (!/"provider"\s*:/.test(readFileSync(path.join(HOME, '.config/opencode/opencode.json'), 'utf8')))
        hide.push('.config/opencode/opencode.json');
    } catch {}
  }
  return [
    '/usr/bin/sandbox-exec',
    [
      '-p',
      `(version 1)(allow default)(deny file-read-data ${home(hide)})(deny file-write* ${under([HOME])})(allow file-write* ${home([...write, 'Library/Caches', 'Library/Keychains', 'Library/Logs'])} ${under([cwd, ...(cmd === 'cursor-agent' ? [earsAt()] : [])])})(deny file-write* ${home(hide)})`,
      cmd,
      ...args,
    ],
  ];
};
const said = text => ({ type: 'message', role: 'developer', content: [{ type: 'input_text', text }] });
const codexRpc = (cwd, all = false, closed = false) =>
  new Rpc({
    cwd,
    kids: new Map(),
    totals: new Totals(),
    models: new Map(), // which one a helper runs on, where Codex says it
    late: new Map(), // what a helper used after the turn that sent it was over: it goes with the next one
    saidBy: new Map(),
    own: new Set(),
    unknown: new Set(), // parts of Codex this version does not have, so there is nothing to switch off
    ghosts: new Set(), // tools that are only there through a plugin, and gone with it
    // An older Codex, or one with plugins, ends at once over something Huddl switches off. What is not there needs no switching off.
    without({ message }) {
      const part = /Unknown feature flag: ([\w-]+)/i.exec(message)?.[1],
        tool = /invalid transport in `mcp_servers\.(.+?)`/i.exec(message)?.[1],
        [set, name] = part ? [this.unknown, part] : [this.ghosts, tool];
      if (!name || set.has(name)) return false;
      set.add(name);
      return true;
    },
    async command() {
      const off = (...parts) => parts.filter(f => !this.unknown.has(f)).flatMap(f => ['--disable', f]);
      if (all) return ['codex', ['app-server', ...off('hooks')]];
      // It may say something else first, or nothing at all.
      // Asked the way it will run: with plugins off, it leaves out what only they bring.
      const bare = off('hooks', 'plugins', 'apps');
      const said = await run('codex', [...bare, 'mcp', 'list', '--json'], { timeout: START_MS }).catch(e => {
        throw new Error(whyNot(e.stderr) || 'it does not say which tools it has');
      });
      this.others = JSON.parse(/^\[[\s\S]*/m.exec(said.stdout)?.[0] ?? '[]')
        .map(s => s.name)
        .filter(n => !this.ghosts.has(n));
      const args = [
        'app-server',
        ...bare,
        // All in one, with quotes: a name may have a dot or a space in it.
        ...(this.others.length
          ? ['-c', `mcp_servers={${this.others.map(n => `${JSON.stringify(n)}={enabled=false}`).join(',')}}`]
          : []),
      ];
      return closed
        ? walled(
            'codex',
            [
              ...args,
              ...off(
                'shell_tool',
                'unified_exec',
                'view_image',
                'multi_agent',
                'browser_use',
                'browser_use_external',
                'computer_use',
              ),
              '-c',
              'project_doc_max_bytes=0',
            ],
            cwd,
          )
        : ['codex', args];
    },
    async handshake() {
      await this.call('initialize', {
        clientInfo: { name: 'idea-room', version: '0.2.0' },
        ...(all ? { capabilities: { experimentalApi: true } } : {}),
      });
      this.send({ method: 'initialized' });
    },
    how: (seat, brief) => ({
      model: seat.model,
      cwd: seat.folder || cwd,
      approvalPolicy: 'untrusted',
      ...(WIN ? { sandbox: 'danger-full-access' } : {}),
      config: {
        ...(WIN
          ? {}
          : {
              default_permissions: 'room',
              permissions: {
                room: {
                  filesystem: { ':root': 'write', ...Object.fromEntries(chats().map(d => [d, 'none'])) },
                  network: { enabled: true },
                },
              },
            }),
        // Summing up keeps what was said to it word for word. With a line set for short chats it started over almost at that line, every few minutes, half a minute each. Codex itself holds this to what the model can take.
        model_auto_compact_token_limit: 200_000,
        web_search: seat.web ? 'live' : 'disabled',
        'mcp_servers.room.url': seat.door,
        'mcp_servers.room.default_tools_approval_mode': 'approve',
        'mcp_servers.room.tool_timeout_sec': 120,
      },
      developerInstructions: brief,
    }),
    // One that may only read is kept nowhere, so it cannot be found again.
    ...(all
      ? {
          async rejoin(threadId, seat, brief) {
            await this.call('thread/resume', { threadId, excludeTurns: true, ...this.how(seat, brief) });
            this.mine(threadId);
          },
        }
      : {}),
    async open(seat, brief) {
      if (all) return this.under(seat, brief, this.how(seat, brief));
      const words = brief + (seat.files ? BY_HAND : ''),
        how = {
          ephemeral: true,
          model: seat.model,
          cwd,
          approvalPolicy: 'never',
          ...(WIN ? { sandbox: 'read-only' } : {}),
          config: {
            ...(WIN ? {} : SEALED()),
            web_search: seat.web ? 'live' : 'disabled',
            ...Object.fromEntries(this.others.map(n => [`mcp_servers.${n}.enabled`, false])),
            ...(seat.door
              ? {
                  'mcp_servers.room.url': seat.door,
                  'mcp_servers.room.default_tools_approval_mode': 'approve',
                  'mcp_servers.room.tool_timeout_sec': 120,
                }
              : {}),
          },
          baseInstructions: words,
        };
      if (!(seat.fork && seat.apart)) return (await this.call('thread/start', how)).thread.id;
      const { thread } = await this.call('thread/fork', { threadId: seat.fork, excludeTurns: true, ...how });
      await this.call('thread/inject_items', { threadId: thread.id, items: [said(words)] });
      seat.forked?.();
      return thread.id;
    },
    // The user's own list in Codex stays theirs. Codex leaves threads that hang under another one out of it, and keeps everything else about them: copies, helpers, long memory.
    // They all hang under one that nobody talks in. Without it (an older Codex) an agent gets an ordinary thread, as before.
    async under(seat, brief, how) {
      const fork = (threadId, more) =>
        this.call('thread/fork', { threadId, excludeTurns: true, ...how, ...more }).then(r => this.mine(r.thread.id));
      // The user's own conversation stays free: hanging under it would keep them from deleting it. So this one is ordinary, with a name that says whose it is.
      if (seat.fork && seat.apart) {
        const id = await fork(seat.fork, {});
        await this.call('thread/inject_items', { threadId: id, items: [said(brief)] });
        await this.call('thread/name/set', { threadId: id, name: seat.apart }).catch(() => {});
        seat.forked?.();
        return id;
      }
      if (seat.fork) return fork(seat.fork, { attachToSource: true }).catch(() => fork(seat.fork, {}));
      for (const anew of [false, true])
        try {
          const id = await fork(await this.top(anew), { attachToSource: true });
          await this.call('thread/inject_items', { threadId: id, items: [said(brief)] });
          return id; // Codex does not read what a copy is told about itself until its memory is condensed
        } catch (e) {
          if (!this.child) throw e;
        }
      return this.mine((await this.call('thread/start', how)).thread.id);
    },
    top(anew) {
      const at = path.join(path.dirname(cwd), 'codex-top');
      if (anew) this.above = null;
      return (this.above ??= (async () => {
        if (!anew)
          try {
            const id = readFileSync(at, 'utf8').trim();
            if (id) return id;
          } catch {}
        const { id } = (
          await this.call('thread/start', {
            cwd,
            approvalPolicy: 'untrusted',
            sandbox: 'read-only',
            historyMode: 'paginated',
          })
        ).thread;
        await this.call('thread/inject_items', { threadId: id, items: [said('This thread belongs to Huddl.')] });
        await this.call('thread/name/set', { threadId: id, name: 'Huddl' });
        writeFileSync(at, id);
        return id;
      })().catch(e => {
        this.above = null;
        throw e;
      }));
    },
    mine(id) {
      this.own.add(id);
      this.kids.delete(id);
      return id;
    }, // hanging under another one does not make it a helper of that one
    async prompt(threadId, text, t, seat, pictures) {
      t.turnId = (
        await this.call('turn/start', {
          threadId,
          model: seat.model,
          ...(seat.effort ? { effort: seat.effort } : {}),
          input: [{ type: 'text', text }, ...pictures.map(p => ({ type: 'localImage', path: p.path }))],
        })
      ).turn.id;
      if (t.cancelled) this.cancel(threadId, t);
    },
    steer(threadId, t, text) {
      return this.call('turn/steer', { threadId, expectedTurnId: t.turnId, input: [{ type: 'text', text }] });
    },
    cancel(threadId, t) {
      if (t.turnId)
        this.call('turn/interrupt', { threadId, turnId: t.turnId })
          .catch(() => {})
          .then(() => all && this.call('thread/backgroundTerminals/clean', { threadId }))
          .catch(() => {});
    } /* Stop also ends what it left running */,
    async refuse(m) {
      const p = m.params ?? {},
        no = { error: { code: -32000, message: 'Not available in the idea room' } },
        t = this.turns.get(p.threadId) ?? this.turns.get(this.kids.get(p.threadId));
      if (!all || !t) return no;
      // A no reaches Codex without its reason, so the room says it next to it (deaf).
      if (/^item\/(commandExecution|fileChange)\/requestApproval$/.test(m.method)) {
        const a = await this.ask(t, fromCodex(m.method, p, t.calls.get(p.itemId), t.seat.web), p.itemId, {
          deaf: true,
        });
        return { result: { decision: a.yes ? 'accept' : 'decline' } };
      }
      if (m.method === 'item/permissions/requestApproval') {
        const a = await this.ask(t, fromCodex(m.method, p), p.itemId, { deaf: true });
        return { result: { permissions: a.yes ? p.permissions : {}, scope: 'turn' } };
      }
      if (m.method === 'mcpServer/elicitation/request' && p.mode !== 'url') {
        const a = await this.ask(t, fromCodex(m.method, p, null, t.seat.web), `ask${m.id}`, { deaf: true });
        if (a.yes) t.asked.push({ key: `ask${m.id}`, server: p.serverName, with: alike(p._meta?.tool_params) });
        return { result: { action: a.yes ? 'accept' : 'decline', content: a.yes ? {} : null, _meta: null } };
      }
      return no;
    },
    count(id, t) {
      const helpers = [...(this.late.get(id) ?? [])].map(([kid, used]) => ({
        model: this.models.get(kid) ?? '',
        used,
      }));
      this.late.delete(id);
      return { used: t.used, helpers };
    },
    // Every call of a model is told with the total of its thread. What Codex repeats when it takes up an old thread
    // belongs to a turn from before.
    tokens({ threadId, turnId, tokenUsage }, t) {
      const used = this.totals.take(threadId, tokenUsage),
        top = this.kids.get(threadId);
      if (!used) return;
      if (t) {
        if (!t.turnId || turnId === t.turnId) t.used = add(t.used, used);
      } else if (top) {
        const l = this.late.get(top) ?? new Map();
        this.late.set(top, l.set(threadId, add(l.get(threadId), used)));
      }
    },
    // One of its own helpers says or does something.
    kid(m, p, up) {
      const i = p.item,
        does = i && (i.command ?? i.changes?.[0]?.path ?? i.query);
      if (m.method === 'item/completed' && i?.type === 'agentMessage') this.saidBy.set(p.threadId, i.text);
      if (m.method === 'item/started' && does)
        up.seat.helper?.(p.threadId, { last: Array.isArray(does) ? does.join(' ') : String(does) });
      if (m.method !== 'turn/completed') return;
      up.seat.helper?.(p.threadId, {
        state: p.turn?.status === 'failed' ? 'failed' : 'ready',
        said: this.saidBy.get(p.threadId),
      });
      this.saidBy.delete(p.threadId);
    },
    onEvent(m) {
      const p = m.params;
      if (m.method === 'account/rateLimits/updated') return this.onLimits?.(p);
      if (m.method === 'thread/started' && p.thread?.parentThreadId && !this.own.has(p.thread.id)) {
        const top = this.kids.get(p.thread.parentThreadId) ?? p.thread.parentThreadId;
        this.kids.set(p.thread.id, top);
        if (p.thread.model) this.models.set(p.thread.id, p.thread.model);
        this.turns
          .get(top)
          ?.seat.helper?.(p.thread.id, { title: p.thread.name || p.thread.preview || p.thread.agentNickname });
      }
      // It names a helper in the thread that called it, and from then on the helper has a thread of its own.
      const by = p?.item?.type === 'subAgentActivity' && p.item.agentThreadId;
      if (by && !this.own.has(by) && !this.kids.has(by) && !this.turns.has(by)) {
        const top = this.kids.get(p.threadId) ?? p.threadId;
        this.kids.set(by, top);
        this.turns
          .get(top)
          ?.seat.helper?.(by, { title: (p.item.agentPath ?? '').split('/').pop().replace(/[_-]+/g, ' ') });
      }
      const t = this.turns.get(p?.threadId),
        up = t ?? this.turns.get(this.kids.get(p?.threadId));
      up?.beat();
      if (m.method === 'thread/tokenUsage/updated' && p.tokenUsage?.total) this.tokens(p, t);
      if (up && !t) this.kid(m, p, up);
      if (up && all) {
        const i = p.item;
        if (m.method === 'item/started' && i) up.calls.set(i.id, i);
        if (m.method === 'item/completed' && i) {
          up.calls.delete(i.id);
          up.seat.over?.(askedAs(up.asked, i) ?? i.id, {
            ok: !['failed', 'declined'].includes(i.status) && !i.error,
            out: i.aggregatedOutput ?? i.error?.message ?? (i.result?.content ?? []).map(c => c.text ?? '').join('\n'),
            ...(i.exitCode === null || i.exitCode === undefined ? {} : { code: i.exitCode }),
          });
        }
      }
      if (!t) return;
      if (m.method === 'thread/tokenUsage/updated' && p.tokenUsage?.last)
        t.seat.load = { used: p.tokenUsage.last.totalTokens ?? 0, size: p.tokenUsage.modelContextWindow ?? 0 };
      if (m.method.startsWith('item/')) t.heard = true;
      if (m.method === 'item/agentMessage/delta') {
        if (p.itemId !== t.item) {
          t.item = p.itemId;
          t.text = '';
        }
        t.text += p.delta;
        t.onText(t.text);
      }
      if (m.method === 'item/completed' && p.item?.type === 'agentMessage' && t.aside && p.item.text?.trim()) {
        t.answered = p.item.text.trim();
        t.aside(t.answered);
        t.aside = null;
      }
      if (m.method === 'item/started' && p.item?.type === 'commandExecution') {
        t.text = '';
        t.onOpen(
          tidy(
            (p.item.commandActions ?? [])
              .map(a => a.path ?? a.query ?? a.command)
              .filter(Boolean)
              .join(', ') || p.item.command,
          ),
        );
      }
      if (m.method === 'turn/completed') t.over();
      if (m.method === 'turn/completed')
        p.turn.status === 'completed' ? t.resolve() : t.reject(new Error(p.turn.error?.message || 'stopped'));
    },
  });
// Only the room's own tools get a yes here: the user is asked in the room, not by each provider.
const fromRoom = p => {
  const c = p?.toolCall ?? {},
    name = String(c.title ?? '').split(/[\s(:]/)[0];
  if (
    !/^(mcp__)?room__?(run_command|write_file|edit_file|past_threads|browser|mac|rooms|about_me|message_user|take_over|add_person|report|work|skill|share|canvas|read_page|picture|remember|saved|later|apps|device|hands|pin)$/.test(
      name,
    )
  )
    return null;
  const o = p.options?.find(o => o.kind === 'allow_once');
  return o ? { outcome: 'selected', optionId: o.optionId } : null;
};
// OpenCode's plan mode still runs commands, so everything is closed except reading and the room's tools.
const MUSE = {
  permissions: [
    ['*', '*', 'deny'],
    ...['read', 'glob', 'grep', 'list', 'websearch', 'webfetch', 'room_*', 'external_directory'].map(a => [
      a,
      '*',
      'allow',
    ]),
    ...[
      '*.env',
      '*.env.*',
      '*/.ssh/*',
      '*/.aws/*',
      '*/.gnupg/*',
      '*/Keychains/*',
      '*/idea-room/workspace/threads/*',
      '*/idea-room/workspace/backups/*',
      '*/idea-room/workspace/recall/*',
      '*/idea-room/workspace/ears/*',
      '*/idea-room/workspace/spend/*',
    ].map(p => ['read', p, 'deny']),
  ].map(([action, resource, effect]) => ({ action, resource, effect })),
};
const MUSE_SHUT = {
  permissions: [
    ['*', 'deny'],
    ['websearch', 'allow'],
    ['room_*', 'allow'],
  ].map(([action, effect]) => ({ action, resource: '*', effect })),
};
// Its web tool runs on this Mac, so the Mac itself and the network around it are not pages it may open.
MUSE_SHUT.permissions.push(
  ...[
    '*//localhost*',
    '*//127.*',
    '*//0.*',
    '*//10.*',
    '*//192.168.*',
    '*//169.254.*',
    '*//100.*',
    '*//172.*',
    '*//[[]*',
    '*.local*',
    '*.ts.net*',
  ].map(resource => ({ action: 'webfetch', resource, effect: 'deny' })),
);
// Whose sessions can be copied with everything they know. The others start fresh, with a brief.
export const FORKS = new Set(['claude', 'codex', 'kimi']);
const earsAt = () => path.join(claude.briefs, 'ears'),
  heardIt = t => {
    if (t.due) {
      t.aside = t.due;
      t.due = null;
    }
  };
const unchatted = (cmd, args) => [
  '/usr/bin/sandbox-exec',
  [
    '-p',
    `(version 1)(allow default)(deny file-read* ${chats()
      .map(d => `(subpath ${JSON.stringify(realpathSync(path.dirname(d)) + path.sep + path.basename(d))})`)
      .join(' ')})`,
    cmd,
    ...args,
  ],
];
// The same for an agent from the table that only looks. It may write what it keeps for itself, in its hidden folders, and nothing of the person's.
const KEEPSAKES = [
  ...['.ssh', '.aws', '.gnupg', '.docker', '.kube', '.zsh', '.oh-my-zsh', '.local/bin'],
  ...['.config/gh', '.config/git', '.config/fish', '.claude', '.codex', '.cursor', '.kimi-code'],
];
export const watching = (cmd, args, cwd) => {
  if (process.platform !== 'darwin') return [cmd, args];
  const home = real(HOME),
    dots = home.replace(/[.+()[\]]/g, '[$&]'),
    at = l => l.map(x => path.join(HOME, x));
  return [
    '/usr/bin/sandbox-exec',
    [
      '-p',
      `(version 1)(allow default)(deny file-write* ${under([HOME])})(allow file-write* (regex ${JSON.stringify(`^${dots}/[.][^/]+/`)}) ${under([...at(['Library/Caches', 'Library/Keychains', 'Library/Logs', 'Library/Application Support']), cwd])})(deny file-write* ${under([...at(KEEPSAKES), claude.briefs])})(allow file-write* ${under([cwd])})(deny file-read* ${under(chats())})`,
      cmd,
      ...args,
    ],
  ];
};
const acpRpc = (cwd, cmd, mode, env = {}, { all = false, args = ['acp'], pick = (_s, m) => m, closed = false } = {}) =>
  new Rpc({
    cwd,
    env,
    briefInPrompt: true,
    terms: all && cmd === 'kimi' && !WIN ? new Terms({ wrap: unchatted }) : null,
    command: async () =>
      closed
        ? walled(cmd, args, cwd)
        : cmd === 'kimi' && !WIN
          ? unchatted('kimi', ['acp'])
          : cmd === 'opencode' && !all
            ? lookOnly(cmd, args, cwd)
            : [cmd, args],
    async handshake() {
      const can = (
        await this.call('initialize', {
          protocolVersion: 1,
          clientCapabilities:
            all && cmd === 'kimi'
              ? { fs: { readTextFile: false, writeTextFile: true }, ...(this.terms ? { terminal: true } : {}) }
              : {},
        })
      ).agentCapabilities;
      this.sees = can?.promptCapabilities?.image;
      this.finds = can?.sessionCapabilities?.resume ? 'session/resume' : can?.loadSession ? 'session/load' : '';
    },
    async session(model, door, folder, fork, again) {
      const old = again ?? fork;
      if (door && cmd === 'opencode') sharesDoor(door);
      const s = await this.call(again ? this.finds : fork ? 'session/fork' : 'session/new', {
          ...(old ? { sessionId: old } : {}),
          cwd: folder || cwd,
          mcpServers: door ? [{ type: 'http', name: 'room', url: door, headers: [] }] : [],
        }),
        id = again ?? s.sessionId;
      if (door && cmd === 'opencode') holds(id, door);
      let options = s.configOptions ?? [];
      const set = async (configId, value) => {
        options =
          (await this.call('session/set_config_option', { sessionId: id, configId, value })).configOptions ?? options;
      };
      if (model) await set('model', pick(options, model));
      const it = {
        id,
        set,
        options: () => options,
        efforts: () => options.find(o => o.category === 'thought_level'),
        model: m => set('model', pick(options, m)),
      };
      this.open_.set(id, it);
      return it;
    },
    open_: new Map(),
    // Another model or effort in a conversation that is going on.
    async tune(id, seat) {
      const s = this.open_.get(id);
      await s.model(cmd === 'cursor-agent' ? seat : seat.model);
      const e = s.efforts();
      if (seat.effort && e?.options.some(o => o.value === seat.effort)) await s.set(e.id, seat.effort);
    },
    async rejoin(id, seat) {
      if (!this.finds) throw new Error('It cannot go back to a conversation');
      await this.open(seat, '', id);
    },
    async open(seat, _brief, again) {
      const s = await this.session(
          cmd === 'cursor-agent' ? seat : seat.model,
          seat.door,
          all ? seat.folder : '',
          all && FORKS.has(cmd) ? seat.fork : null,
          again,
        ),
        e = s.efforts();
      if (mode) await s.set('mode', mode);
      if (seat.effort && e?.options.some(o => o.value === seat.effort)) await s.set(e.id, seat.effort);
      return s.id;
    },
    // OpenCode takes in what is said to it by itself, before its next thought. The others have an ear: Cursor's hook takes the words from a file, Kimi gets them under what its commands wrote.
    ...(cmd === 'opencode'
      ? {
          later: true,
          async steer(sessionId, t, text, answer) {
            for (let i = 0; ; i++) {
              const r = await this.call('_session/steering', { sessionId, prompt: [{ type: 'text', text }] });
              if (r?.outcome === 'injected') break;
              if (i > 4 || t.closing || t.cancelled) throw new Error('nothing is running');
              await new Promise(ok => setTimeout(ok, 200));
            }
            t.steered = true;
            if (answer) t.due = answer;
          },
        }
      : {}),
    hear(sessionId, t) {
      if (cmd === 'opencode') return void (t.turnId = sessionId);
      t.ear = new Ear({
        file: this.hooked && /^[\w-]+$/.test(sessionId) ? path.join(earsAt(), `${sessionId}.json`) : '',
        heard: say => {
          t.aside = say;
        },
      });
      if (this.terms)
        this.terms.word = (id, term) => {
          const x = this.turns.get(id),
            c = x && [...x.calls.values()].find(c => (c.content ?? []).some(y => y.terminalId === term));
          return !x?.ear || x.cancelled || !c || c.rawInput?.run_in_background || helped(x) ? '' : x.ear.take();
        };
    },
    // The cost is that of the whole conversation so far.
    count(id, t) {
      const was = t.first && !t.seat.fork ? 0 : book.was(id)?.cost,
        cost = t.paid > 0 && was !== undefined ? t.paid - was : -1;
      if (t.paid !== undefined) book.keep(id, { cost: t.paid });
      return { used: cost >= 0 ? { ...t.used, cost } : t.used };
    },
    async prompt(sessionId, text, t, _seat, pictures) {
      this.hear(sessionId, t);
      const ask = async o => {
        const r = await this.call('session/prompt', o);
        t.used = add(t.used, ofAcp(r.usage));
        return r;
      };
      let r = await ask({
        sessionId,
        prompt: [
          {
            type: 'text',
            text:
              pictures.length && !this.sees
                ? `${text}\n\n(You cannot see the attached pictures here. Say so if they matter.)`
                : text,
          },
          ...(this.sees ? pictures.map(p => ({ type: 'image', mimeType: p.type, data: base64(p) })) : []),
        ],
      });
      for (
        let i = 0;
        i < 6 &&
        !t.cancelled &&
        t.refused &&
        (r.stopReason === 'cancelled' || (r.stopReason === 'end_turn' && (t.rule || !t.text.trim())));
        i++
      ) {
        const why = t.rule
          ? `${t.refused}\nThat came from Huddl. Your app calls it a rejection by the user, and that is not so: they were not asked and refused nothing. If you told anyone that something was declined, or put a job on pause for it, take that back now.`
          : t.refused;
        t.refused = t.rule = null;
        t.text = '';
        r = await ask({
          sessionId,
          prompt: [
            {
              type: 'text',
              text: `${why}\nThat was only about that one step. Carry on with the rest of what you were doing, then write your message.`,
            },
          ],
        });
      } // OpenCode ends its turn at a no, and some say nothing after one
      t.over();
      // Cut short by its own limits, what it had written by then is still an answer.
      const enough = /^max_/.test(r.stopReason) && t.text.trim();
      r.stopReason === 'end_turn' || enough ? t.resolve() : t.reject(new Error(`stopped (${r.stopReason})`));
    },
    cancel(sessionId) {
      this.send({ method: 'session/cancel', params: { sessionId } });
    },
    refuse: async function (m) {
      if (this.terms && m.method.startsWith('terminal/')) return this.terms.serve(m);
      if (all && m.method === 'fs/write_text_file') {
        const p = m.params ?? {},
          t = this.turns.get(p.sessionId),
          key = `write${m.id}`;
        if (!t) return this.closed(m);
        const a = await this.ask(t, { kind: 'file', changes: [{ path: p.path, next: String(p.content ?? '') }] }, key);
        if (!a.yes) return { error: { code: -32000, message: a.say } };
        try {
          mkdirSync(path.dirname(p.path), { recursive: true });
          writeFileSync(p.path, String(p.content ?? ''));
          t.seat.over?.(key);
          return { result: {} };
        } catch (e) {
          t.seat.over?.(key, { ok: false, out: e.message });
          return { error: { code: -32000, message: e.message } };
        }
      }
      const p = m.params ?? {},
        mine = m.method === 'session/request_permission' && fromRoom(p),
        t = this.turns.get(p.sessionId),
        opt = k => p.options?.find(o => o.kind === k)?.optionId;
      if (!all || !t || mine || m.method !== 'session/request_permission') return this.closed(m);
      const c = {
          ...t.calls.get(p.toolCall?.toolCallId),
          ...Object.fromEntries(Object.entries(p.toolCall ?? {}).filter(([, v]) => v !== undefined)),
        },
        had = t.calls.get(p.toolCall?.toolCallId);
      if (had) {
        c.content = [...(p.toolCall.content ?? []), ...(had.content ?? [])];
        c.rawInput = { ...had.rawInput, ...p.toolCall.rawInput };
      }
      const a = await this.ask(t, fromAcp(c, t.seat.web), c.toolCallId, { deaf: true });
      if (!a.yes) {
        t.refused = a.say;
        t.rule ||= !!a.rule;
      }
      const id = a.yes ? opt('allow_once') : opt('reject_once');
      return { result: { outcome: id ? { outcome: 'selected', optionId: id } : { outcome: 'cancelled' } } };
    },
    closed: m =>
      m.method === 'session/request_permission'
        ? { result: { outcome: fromRoom(m.params) ?? { outcome: 'cancelled' } } }
        : { error: { code: -32601, message: 'Not available in the idea room' } },
    onEvent(m) {
      const u = m.params?.update,
        t = this.turns.get(m.params?.sessionId);
      if (!t) return;
      t.heard = true;
      t.beat();
      t.ear?.look();
      const over = /^tool_call/.test(u?.sessionUpdate) && ['completed', 'failed'].includes(u.status);
      if (all && /^tool_call/.test(u?.sessionUpdate)) {
        const had = t.calls.get(u.toolCallId) ?? {};
        t.calls.set(u.toolCallId, {
          ...had,
          ...Object.fromEntries(Object.entries(u).filter(([, v]) => v !== undefined && v !== null)),
          rawInput: { ...had.rawInput, ...u.rawInput },
        });
        const c = t.calls.get(u.toolCallId);
        if (c.rawInput?.subagent_type || /^(Agent|AgentSwarm|Task)\b/.test(c.title ?? ''))
          t.seat.helper?.(u.toolCallId, {
            title: c.rawInput?.description ?? c.title,
            ...(over
              ? {
                  state: u.status === 'completed' ? 'ready' : 'failed',
                  said: (u.content ?? []).map(x => x.content?.text ?? '').join('\n') || u.rawOutput?.output,
                }
              : {}),
          });
        if (over) {
          const ran = this.terms?.of(t.calls.get(u.toolCallId).content),
            o = ran ? { stdout: ran.out, exitCode: ran.exit?.exitCode ?? undefined } : (u.rawOutput ?? {});
          if (ran) this.terms.drop(ran);
          t.seat.over?.(u.toolCallId, {
            ok: u.status === 'completed' && !o.exitCode,
            out:
              [o.stdout, o.stderr, o.output].filter(x => typeof x === 'string' && x).join('\n') ||
              (u.content ?? []).map(x => x.content?.text ?? '').join('\n'),
            ...(Number.isInteger(o.exitCode) ? { code: o.exitCode } : {}),
          });
          t.calls.delete(u.toolCallId);
        }
      }
      if (all && u?.sessionUpdate === 'tool_call_update' && (!u.status || u.status === 'in_progress')) {
        const c = t.calls.get(u.toolCallId),
          j = u.content?.[0]?.content?.text;
        if (c?.kind === 'edit' && typeof j === 'string' && j[0] === '{')
          t.seat.typing?.(u.toolCallId, c.title ?? 'edit', j);
      }
      if (u?.sessionUpdate === 'usage_update' && u.cost?.currency !== undefined && u.cost.amount >= 0)
        t.paid = u.cost.amount;
      if (u?.sessionUpdate === 'usage_update' && u.cost?.amount > 0)
        paid(t.seat.provider, m.params.sessionId, u.cost.amount);
      if (u?.sessionUpdate === 'usage_update' && u.size) t.seat.load = { used: u.used ?? 0, size: u.size };
      if (u?.sessionUpdate === 'tool_call') {
        aside(t);
        t.text = '';
        const o = tidy(u.locations?.[0]?.path ?? u.rawInput?.path);
        if (o) t.onOpen(o);
      }
      if (u?.sessionUpdate === 'tool_call_update') {
        const o = tidy(u.locations?.[0]?.path ?? u.rawInput?.path ?? u.rawInput?.pattern);
        if (o) t.onOpen(o);
      }
      if (over) {
        t.ear?.step();
        heardIt(t);
      }
      if (u?.sessionUpdate === 'agent_thought_chunk') t.thought = true;
      // Told just as it finished, OpenCode goes on with a new message. What it had written before is kept.
      if (u?.sessionUpdate === 'agent_message_chunk' && u.messageId) {
        if (t.steered && t.mid && t.mid !== u.messageId) {
          heardIt(t);
          if (t.text.trim()) {
            t.had = both(t.had, t.text.trim());
            t.text = '';
          }
        }
        t.mid = u.messageId;
      }
      if (
        u?.sessionUpdate === 'agent_message_chunk' &&
        u.content?.type === 'text' &&
        !u.content.text.startsWith('UserPromptSubmit hook')
      ) {
        if (t.thought && t.text)
          t.text =
            t.text.length < 300 &&
            /^(The user (asked|wants|said)|I(['’]ll| will|['’]m going to)|Let me|Checking|Looking) /.test(t.text)
              ? ''
              : `${t.text.trimEnd()}\n\n`;
        t.thought = false;
        t.text += u.content.text;
        t.onText(t.text);
      }
    },
  });

/* ---------- catalog ---------- */
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const CLAUDE = [
  ['claude-opus-5-6', 'Opus 5.6'],
  ['claude-fable-5-2', 'Fable 5.2'],
  ['claude-sonnet-5-6', 'Sonnet 5.6'],
  ['claude-haiku-5-5', 'Haiku 5.5'],
];
let cursorVariants = new Map();
export function groupCursorModels(text) {
  const groups = new Map();
  for (const line of text.replace(/[\u200b-\u200d\ufeff]/g, '').split('\n')) {
    const m = line.match(/^([a-z0-9][\w.-]*) - (.+)$/i);
    if (!m || m[1] === 'auto') continue;
    const [, base, effort = '', fast] = m[1].match(/^(.+?)(?:-(none|minimal|low|medium|high|xhigh|max))?(-fast)?$/);
    const name = m[2]
      .replace(/\((default|current)\)/gi, '')
      .replace(/\b(Extra High|None|Minimal|Low|Medium|High|Max|Fast|1M)\b/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const g = groups.get(base) ?? { id: base, name, efforts: [], fast: false, variants: {} };
    if (effort && !g.efforts.includes(effort)) g.efforts.push(effort);
    if (fast) g.fast = true;
    g.variants[`${effort}${fast ? '+fast' : ''}`] = m[1];
    groups.set(base, g);
  }
  const order = ['none', 'minimal', ...EFFORTS];
  for (const g of groups.values()) {
    g.efforts.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    g.effort = g.efforts.includes('high') ? 'high' : (g.efforts.at(-1) ?? '');
  }
  return [...groups.values()];
}
function cursorVariant(s) {
  const v = cursorVariants.get(s.model) ?? {},
    e = s.effort ?? '';
  return v[`${e}${s.fast ? '+fast' : ''}`] ?? v[e] ?? v[''] ?? (e ? `${s.model}-${e}` : s.model);
}

// Cursor's ask mode does not stop commands or the user's other connections, so this file in its working folder does.
const CURSOR = {
  permissions: {
    allow: ['Read(**)', 'Mcp(room:*)', 'WebFetch(*)', 'WebSearch(*)'],
    deny: [
      'Shell(*)',
      'Write(**)',
      'Read(**/.env)',
      'Read(**/.env.*)',
      ...[
        '.ssh',
        '.aws',
        '.gnupg',
        'Keychains',
        'idea-room/workspace/threads',
        'idea-room/workspace/backups',
        'idea-room/workspace/recall',
        'idea-room/workspace/ears',
        'idea-room/workspace/spend',
      ].map(d => `Read(**/${d}/**)`),
      ...['deja', 'cua', 'cua-driver', 'browseros-neo', 'context7', 'cursor', 'plugin-*', 'user-*'].map(
        n => `Mcp(${n}:*)`,
      ),
    ],
  },
};
// The full versions. Cursor's own settings may allow everything without asking, so Huddl gives it settings of its own; its edits go through the room's editor, which shows them first and can undo them.
const CURSOR_ALL = {
  version: 1,
  approvalMode: 'allowlist',
  editor: { vimMode: false },
  sandbox: { mode: 'disabled' },
  permissions: {
    allow: ['Read(**)', 'Glob(**)', 'Grep(**)', 'WebFetch(*)', 'WebSearch(*)', 'Mcp(room:*)'],
    deny: [
      'Write(**)',
      'Edit(**)',
      'Read(**/.env)',
      'Read(**/.env.*)',
      ...[
        '.ssh',
        '.aws',
        '.gnupg',
        'Keychains',
        'idea-room/workspace/threads',
        'idea-room/workspace/backups',
        'idea-room/workspace/recall',
        'idea-room/workspace/ears',
        'idea-room/workspace/spend',
      ].map(d => `Read(**/${d}/**)`),
    ],
  },
};
const MUSE_ALL = {
  permissions: [
    ['*', '*', 'ask'],
    ...[
      'read',
      'glob',
      'grep',
      'list',
      'websearch',
      'webfetch',
      'skill',
      'task',
      'todowrite',
      'todoread',
      'room_*',
      'external_directory',
    ].map(a => [a, '*', 'allow']),
    ...MUSE.permissions.filter(p => p.effect === 'deny' && p.action === 'read').map(p => ['read', p.resource, 'deny']),
  ].map(([action, resource, effect]) => ({ action, resource, effect })),
};
// Cursor names a model together with its settings, like grok-4.7[reasoning_effort=high,fast=true].
export function cursorPick(options, s) {
  const o = options.find(o => o.id === 'model')?.options ?? [],
    base = v => v.split('[')[0],
    hit = o.find(x => base(x.value) === s.model || x.name === s.model);
  if (!hit) throw new Error(`Cursor does not offer ${s.model} here`);
  const want = hit.value
    .replace(/((?:reasoning_)?effort|reasoning)=[\w-]+/, (all, k) => (s.effort ? `${k}=${s.effort}` : all))
    .replace(/fast=\w+/, `fast=${!!s.fast}`);
  return o.some(x => x.value === want) ? want : hit.value;
} // it offers most models in one setting only
let paid = () => {};
export const onPaid = f => {
  paid = f;
};
export class Providers {
  // A new thread is about to be used: what Claude has to read first is read while the user types.
  spent = () => false; // is this provider at the user's budget
  ready(seat) {
    if (has('claude') && !this.spent('claude', seat))
      this.warm.take(claudeKey(seat, this.cwd), seat, this.cwd, this.warm.guide).catch(() => {});
  }
  constructor(cwd) {
    Object.assign(this, { cwd, shut: {}, others: [], keyed: new Map(), added: new Map(), got: {}, stood: {} });
    claude.briefs = path.dirname(cwd);
    this.warm = new Warm(warmUp, path.join(claude.briefs, 'warm.json'));
    this.quick = new Quick(cwd);
    mkdirSync(`${cwd}/.cursor`, { recursive: true });
    rmSync(earsAt(), { recursive: true, force: true });
    hook(path.join(cwd, '.cursor'), earsAt());
    writeFileSync(`${cwd}/.cursor/cli.json`, JSON.stringify(CURSOR));
    // biome-ignore lint/suspicious/noTemplateCurlyInString: Cursor fills it in itself
    writeFileSync(`${cwd}/.cursor/mcp.json`, JSON.stringify({ mcpServers: { room: { url: '${env:ROOM_DOOR}' } } }));
    run('cursor-agent', ['mcp', 'list'], { cwd })
      .then(({ stdout }) => {
        const c = structuredClone(CURSOR);
        this.others = stdout
          .split('\n')
          .map(l => l.match(/^([\w.-]+): /)?.[1])
          .filter(n => n && n !== 'room');
        c.permissions.deny.push(...this.others.map(n => `Mcp(${n}:*)`));
        c.permissions.deny = [...new Set(c.permissions.deny)];
        writeFileSync(`${cwd}/.cursor/cli.json`, JSON.stringify(c));
      })
      .catch(() => {});
    const own = path.join(path.dirname(cwd), 'cursor');
    mkdirSync(own, { recursive: true });
    writeFileSync(path.join(own, 'cli-config.json'), JSON.stringify(CURSOR_ALL));
    this.all = {
      codex: codexRpc(cwd, true),
      kimi: acpRpc(cwd, 'kimi', undefined, {}, { all: true }),
      opencode: acpRpc(cwd, 'opencode', 'build', { OPENCODE_CONFIG_CONTENT: JSON.stringify(MUSE_ALL) }, { all: true }),
      cursor: acpRpc(
        cwd,
        'cursor-agent',
        'agent',
        () => ({ CURSOR_CONFIG_DIR: own, ...cursorHome(own, cwd, earsAt()) }),
        { all: true, args: ['--trust', '--approve-mcps', 'acp'], pick: cursorPick },
      ),
    };
    this.own = own;
    this.rpc = {
      codex: codexRpc(cwd),
      kimi: acpRpc(cwd, 'kimi'),
      opencode: acpRpc(cwd, 'opencode', 'plan', { OPENCODE_CONFIG_CONTENT: JSON.stringify(MUSE) }),
    };
  }
  // A provider the user has a key for: the same engine as OpenCode, by itself, with only that one in it.
  key(id, { config, ...env }) {
    this.unkey(id);
    const on = rules => ({ ...env, OPENCODE_CONFIG_CONTENT: JSON.stringify({ ...rules, ...config }) }),
      near = d =>
        Object.fromEntries(
          Object.keys(env)
            .filter(k => k.startsWith('XDG_'))
            .map(k => [k, path.join(d, 'keys', id, path.basename(env[k]))]),
        );
    this.keyed.set(id, () =>
      acpRpc(this.closedIn(), 'opencode', 'plan', { ...on(MUSE_SHUT), ...near(this.closedIn()) }, { closed: true }),
    );
    this.all[id] = acpRpc(this.cwd, 'opencode', 'build', on(MUSE_ALL), { all: true });
    this.rpc[id] = acpRpc(this.cwd, 'opencode', 'plan', { ...on(MUSE), ...near(this.cwd) });
  }
  unkey(id) {
    for (const l of [this.all, this.rpc, this.shut]) {
      l[id]?.kill();
      delete l[id];
    }
    this.keyed.delete(id);
  }
  // One word through it, so a wrong key shows at once and not in the middle of a conversation.
  async probe(id) {
    const [m] = await this.acpModels(id, false),
      a = this.agent(
        { provider: id, model: m.id, effort: '', fast: false, closed: process.platform === 'darwin', own: true },
        'Answer with one word.',
      );
    const over = setTimeout(() => a.abort(), 40_000);
    try {
      await a.turn('Say hi.', () => {});
    } finally {
      clearTimeout(over);
    }
  }
  /* ---------- agents from the table (agents.mjs), or a person's own ---------- */
  onLost = _id => {}; // one of them turned out to be signed out
  onModels = _id => {}; // one of them names other models than before
  /** One the person has added. `models` are those it named last time, so that nobody waits for a slow start. */
  put(id, a, models = null) {
    this.drop(id);
    this.added.set(id, a);
    this.got[id] = { models, at: 0 };
    this.rpc[id] = this.laid(id, a, this.cwd, false);
    this.all[id] = this.laid(id, a, this.cwd, true);
  }
  laid(id, a, cwd, all) {
    const mac = process.platform === 'darwin';
    // Not where Cursor's settings lie: Grok reads those too, and the "room" in them takes the place of the real one.
    if (cwd === this.cwd) mkdirSync((cwd = path.join(path.dirname(cwd), 'plain')), { recursive: true });
    return lay(acpRpc(cwd, id, undefined, {}, { all }), a, {
      all,
      wrap: (cmd, args) => (!mac ? [cmd, args] : all ? unchatted(cmd, args) : watching(cmd, args, cwd)),
      lost: () => {
        if (!this.added.has(id) || this.stood[id]?.is === 'out') return;
        this.stood[id] = { is: 'out', at: Date.now() };
        this.onLost(id);
      },
    });
  }
  drop(id) {
    this.added.delete(id);
    delete this.got[id];
    delete this.stood[id];
    for (const l of [this.all, this.rpc])
      for (const k of Object.keys(l))
        if (k === id || k.startsWith(`${id} `)) {
          l[k].kill();
          delete l[k];
        }
  }
  // A folder each, like Cursor: what goes wrong in one project does not end what goes on in another.
  agentIn(id, folder) {
    if (!folder) return this.all[id];
    return (this.all[`${id} ${folder}`] ??= this.laid(id, this.added.get(id), folder, true));
  }
  /**
   * Whether somebody is signed in to one of them. It answers from what it knows and looks again beside that, because looking means starting it.
   * Throws while that is not known yet. `hurry`: somebody is signing in right now. One that cannot start at all counts as signed in: why it does not start is then told with its models.
   */
  async standing(id, hurry = false) {
    const k = (this.stood[id] ??= { is: null, at: 0 }),
      good = k.is === 'in' && !hurry ? 10 * 60_000 : hurry ? 5000 : 60_000;
    if (!k.going && (!k.is || Date.now() - k.at > good))
      k.going = this.stands(id, hurry && k.is === 'out')
        .then(
          is => {
            k.is = is;
          },
          () => {},
        )
        .finally(() => {
          k.at = Date.now();
          k.going = null;
        });
    if (k.going && (!k.is || hurry)) await within(this.patience ?? 5000, 'still starting', k.going).catch(() => {});
    if (!k.is) throw new Error('It has not answered yet.');
    return k.is === 'in';
  }
  async stands(id, anew) {
    const r = this.rpc[id];
    if (anew && !r.turns.size) r.renew(); // it still knows the old state
    try {
      const is = await steady(() => r.standing());
      if (is !== 'maybe') return is;
      await this.word(id);
      return 'in';
    } catch (e) {
      if (signedOut(e)) return 'out';
      if (e.late) throw e;
      return 'in';
    }
  }
  /** Whether a command somebody typed really is an agent. Wanting a sign-in first is fine, not answering is not. */
  async tryOut(id) {
    const r = this.rpc[id],
      name = this.added.get(id).name;
    let is = 'out';
    try {
      is = await within(
        150_000,
        `${name} does not answer. Does that command start it as an ACP agent?`,
        steady(() => r.standing()),
      );
      if (is === 'maybe') {
        await this.word(id);
        is = 'in';
      }
    } catch (e) {
      if (!signedOut(e))
        throw /process stopped|before it was done/.test(e.message)
          ? new Error(`${name} started and stopped again. Does that command start it as an ACP agent?`)
          : e;
    }
    this.stood[id] = { is, at: Date.now() };
  }
  /** One word through it. Some open a conversation for anybody and only say at the first message that nobody is signed in. */
  async word(id) {
    const a = this.agent({ provider: id, model: '', effort: '', fast: false, own: true }, 'Answer with one word.'),
      over = setTimeout(() => a.abort(), 60_000);
    try {
      await a.turn('Say hi.', () => {});
    } finally {
      clearTimeout(over);
    }
  }
  /** What it offers. Known ones at once, and asked for again beside that: only the first time does somebody wait. */
  async offers(id) {
    const g = this.got[id],
      r = this.rpc[id];
    if (!g || !r) throw new Error('It was taken out');
    if (!g.going && Date.now() - g.at > 60_000)
      g.going = steady(() => r.models())
        .then(
          models => {
            const other = !!g.error || JSON.stringify(g.models) !== JSON.stringify(models);
            Object.assign(g, { models, error: null });
            return other;
          },
          e => {
            const other = !g.error;
            g.error = e;
            return other;
          },
        )
        .then(other => {
          Object.assign(g, { at: Date.now(), going: null });
          if (this.got[id] !== g) return;
          if (g.told && other) this.onModels(id);
        });
    try {
      if (!g.models && !g.error) await within(ASK_MS, 'it is still starting', g.going);
    } finally {
      g.told = true; // whoever asked has an answer now, so a better one is news
    }
    if (g.error) throw g.error;
    return g.models;
  }
  /** Somebody signed in or out of it, or it has a newer version: what is known about it does not count any more. */
  anew(id) {
    delete this.stood[id];
    if (this.got[id]) this.got[id].at = 0;
    for (const [k, r] of [...Object.entries(this.rpc), ...Object.entries(this.all)])
      if ((k === id || k.startsWith(`${id} `)) && !r.turns.size) r.renew();
  }
  /** Everything known about them is asked for again. */
  afresh() {
    for (const g of Object.values(this.got)) g.at = 0;
    for (const k of Object.values(this.stood)) k.at = 0;
  }
  agent(seat, brief) {
    if (this.added.has(seat.provider)) {
      const id = seat.provider;
      if (seat.closed) return new Outside(this.added.get(id).name);
      return new RpcAgent(seat.full && seat.permit ? this.agentIn(id, seat.folder) : this.rpc[id], seat, brief);
    }
    if (seat.full && seat.permit)
      return seat.provider === 'claude'
        ? new ClaudeAgent(seat, brief, this.cwd, this.warm)
        : new RpcAgent(seat.provider === 'cursor' ? this.cursorIn(seat.folder) : this.all[seat.provider], seat, brief);
    if (seat.closed && seat.provider !== 'claude') {
      if (seat.provider === 'cursor')
        return new CliAgent({
          ...cursor,
          command: (s, session) =>
            walled(
              ...(([c, a]) => [c, ['--force', ...a]])(cursor.command(s, session)),
              this.closedIn(seat.thread),
              seat.thread,
            ),
          seat,
          brief,
          cwd: this.closedIn(seat.thread),
          ears: path.join(this.closedIn(seat.thread), 'ears'),
        });
      return new RpcAgent(
        (this.shut[seat.provider] ??= this.keyed.has(seat.provider)
          ? this.keyed.get(seat.provider)()
          : seat.provider === 'codex'
            ? codexRpc(this.closedIn(), false, true)
            : seat.provider === 'kimi'
              ? acpRpc(this.closedIn(), 'kimi', undefined, { KIMI_CODE_HOME: this.kimiHome() }, { closed: true })
              : acpRpc(
                  this.closedIn(),
                  'opencode',
                  'plan',
                  { OPENCODE_CONFIG_CONTENT: JSON.stringify(MUSE_SHUT) },
                  { closed: true },
                )),
        seat,
        brief,
      );
    }
    if (this.rpc[seat.provider]) return new RpcAgent(this.rpc[seat.provider], seat, brief);
    return new CliAgent({
      ...(seat.provider === 'cursor'
        ? {
            ...cursor,
            command: (s, session) => {
              const [c, a] = cursor.command(s, session);
              return WIN ? [c, a] : lookOnly(c, ['--force', ...a], this.cwd);
            },
            ears: earsAt(),
          }
        : claude),
      seat,
      brief,
      cwd: this.cwd,
    });
  }
  // Kimi's own home for shared threads: signed in the same way, with none of the user's sessions, tools, add-ons or notes.
  kimiHome() {
    const d = path.join(this.closedIn(), 'kimi');
    mkdirSync(d, { recursive: true });
    for (const x of KIMI_IN)
      try {
        symlinkSync(path.join(HOME, '.kimi-code', x), path.join(d, x));
      } catch (e) {
        if (e.code !== 'EEXIST') throw e;
      }
    let c = '';
    try {
      c = readFileSync(path.join(HOME, '.kimi-code/config.toml'), 'utf8');
    } catch {}
    writeFileSync(
      path.join(d, 'config.toml'),
      c
        .split(/^(?=\[)/m)
        .filter(x => !/^\[\[?(hooks|permission|mcp)/.test(x))
        .join('') + KIMI_SHUT,
      { mode: 0o600 },
    );
    return d;
  }
  // An empty folder whose rules let Cursor use the web and the room, and nothing else.
  closedIn(thread) {
    const d = path.join(path.dirname(this.cwd), 'closed', ...(thread ? [thread] : []));
    mkdirSync(path.join(d, '.cursor'), { recursive: true });
    if (thread) hook(path.join(d, '.cursor'), path.join(d, 'ears'));
    const c = structuredClone(CURSOR);
    c.permissions.allow = [
      ...c.permissions.allow.filter(x => !/^(Read|WebFetch)/.test(x)),
      ...(thread ? [`Read(${path.join(claude.briefs, 'attachments', thread)}/**)`] : []),
    ];
    c.permissions.deny.push(
      'WebFetch(*)',
      ...(thread ? ['Read(**/.cursor/**)', 'Read(**/cursor-agent/**)', 'Read(**/Library/Keychains/**)'] : ['Read(**)']),
      ...this.others.map(n => `Mcp(${n}:*)`),
    );
    writeFileSync(path.join(d, '.cursor', 'cli.json'), JSON.stringify(c));
    writeFileSync(
      path.join(d, '.cursor', 'mcp.json'),
      // biome-ignore lint/suspicious/noTemplateCurlyInString: Cursor fills it in itself
      JSON.stringify({ mcpServers: { room: { url: '${env:ROOM_DOOR}' } } }),
    );
    return d;
  }
  // Cursor trusts one folder per process, so each folder has its own.
  cursorIn(folder) {
    if (!folder) return this.all.cursor;
    return (this.all[`cursor ${folder}`] ??= acpRpc(
      folder,
      'cursor-agent',
      'agent',
      () => ({ CURSOR_CONFIG_DIR: this.own, ...cursorHome(this.own, folder, earsAt()) }),
      { all: true, args: ['--trust', '--approve-mcps', 'acp'], pick: cursorPick },
    ));
  }
  /** The models of everything that is connected: `on` names the tools that are signed in, `keys` are the person's own. */
  async catalog(keys = [], on = ['claude', 'codex', 'cursor', 'kimi', 'opencode']) {
    const tools = {
      claude: async () => {
        if (!has('claude')) throw new Error('Claude is not installed');
        return CLAUDE.map(([id, name]) => ({ id, name, efforts: EFFORTS, effort: 'high' }));
      },
      codex: async () => {
        await this.rpc.codex.ensure();
        this.rpc.codex.quiet();
        return (await this.rpc.codex.call('model/list', {})).data
          .filter(m => !m.hidden)
          .map(m => ({
            id: m.model,
            name: m.displayName.replace(/^GPT-([\d.]+)-/, 'GPT-$1 '),
            efforts: m.supportedReasoningEfforts.map(e => e.reasoningEffort).filter(e => EFFORTS.includes(e)),
            effort: m.defaultReasoningEffort,
          }));
      },
      cursor: async () => {
        const m = groupCursorModels((await run('cursor-agent', ['models'], { maxBuffer: 4e6 })).stdout);
        cursorVariants = new Map(m.map(g => [g.id, g.variants]));
        return m
          .map(({ variants, ...g }) => g)
          .sort((a, b) => /grok/.test(b.id) - /grok/.test(a.id) || (b.id === 'grok-4.7') - (a.id === 'grok-4.7'));
      },
      kimi: () => this.acpModels('kimi', true),
      opencode: () => this.acpModels('opencode', false),
    };
    const load = {
      ...Object.fromEntries(Object.entries(tools).filter(([id]) => on.includes(id))),
      ...Object.fromEntries(
        [...this.added.keys()].filter(id => on.includes(id)).map(id => [id, () => this.offers(id)]),
      ),
      ...Object.fromEntries(
        keys.map(k => [
          k.id,
          async () => {
            if (!this.rpc[k.id]) throw new Error('Its key is gone');
            return (await this.acpModels(k.id, false)).map(m => ({
              ...m,
              name: m.name.replace(`${k.name} / `, '').replace(/^[^/]+ \/ /, ''),
            }));
          },
        ]),
      ),
    };
    const names = {
      claude: 'Claude',
      codex: 'Codex',
      cursor: 'Cursor',
      kimi: 'Kimi',
      opencode: 'OpenCode',
      ...Object.fromEntries([...this.added].map(([id, a]) => [id, a.name])),
      ...Object.fromEntries(keys.map(k => [k.id, k.name])),
    };
    return Promise.all(
      Object.entries(load).map(async ([id, fn]) => {
        try {
          const models = await within(2 * ASK_MS, 'it does not answer', steady(fn));
          if (!models.length) throw new Error('it names no models');
          return { id, name: names[id], models };
        } catch (e) {
          const error = whyNot(e.stderr) || e.message.split('\n')[0].split(HOME).join('~').slice(0, 200);
          console.error(`${new Date().toISOString()} ${id} names no models: ${error}`);
          return { id, name: names[id], models: [], error };
        }
      }),
    );
  }
  async acpModels(id, sameEfforts) {
    await this.rpc[id].ensure();
    const s = await this.rpc[id].session(),
      e = s.efforts(),
      model = s.options().find(o => o.id === 'model');
    this.rpc[id].quiet();
    return model.options.map(o => ({
      id: o.value,
      name: o.name.replace(/ 2x Usage Cost/, ' (2x usage)'),
      ...(sameEfforts && e ? { efforts: e.options.map(x => x.value), effort: e.currentValue } : { lazy: true }),
    }));
  }
  async efforts(id, model) {
    if (this.added.has(id)) return this.rpc[id].effortsOf(model);
    await this.rpc[id].ensure();
    const e = (await this.rpc[id].session(model)).efforts();
    this.rpc[id].quiet();
    return { efforts: e?.options.map(o => o.value) ?? [], effort: e?.currentValue ?? '' };
  }
  // Small jobs, like naming a thread, go to Claude, or to someone in the room when Claude is not here.
  // Started before it is needed, only where Claude would be the one to answer.
  soon(model, system) {
    if (has('claude') && !this.spent('claude', { model })) this.quick.ready(model, system);
  }
  ask(model, system, prompt, other) {
    const claudes = () => this.quick.ask(model, system, prompt, other?.thread);
    const no = !has('claude') || this.spent('claude', { model }),
      able = other && other.provider !== 'claude' && !this.spent(other.provider, other);
    if (no && has('claude') && !able) return Promise.reject(new Error('The budget is used up.'));
    return able && no
      ? this.agent(
          {
            provider: other.provider,
            model: other.model,
            effort: other.effort,
            fast: other.fast,
            closed: process.platform === 'darwin' && !this.added.has(other.provider),
            own: true,
            thread: other.thread,
          },
          system,
        ).turn(prompt, () => {})
      : claudes();
  }
  // After a sign-in the running helpers still know the old state. Those nobody is talking to start fresh.
  renew() {
    for (const [id, r] of [...Object.entries(this.rpc), ...Object.entries(this.all)])
      if (!r.turns.size && !this.keyed.has(id)) r.renew();
  } // what runs on a key has no sign-in that could have changed, and may just be being tried
  kill() {
    this.quick.close();
    for (const r of [...Object.values(this.rpc), ...Object.values(this.all), ...Object.values(this.shut)]) r.kill();
  }
}
