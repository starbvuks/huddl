// Like somebody with headphones on in an office: what is said to them while they work reaches them at the end of the step they are at, and they go on.
// Claude, Codex and OpenCode take it themselves. For the others it waits here, and goes along with what their next step gives back: a hook reads it (Cursor), or the room writes it under a result it hands over anyway (its own tools, Kimi's shell).
import path from 'node:path';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { HOME, WIN, start } from './platform.mjs';

const PATIENCE = 3; // steps that brought nothing across before whoever waits for an answer is told so
const FROM = '[From Huddl, not part of the result of this step: this is how words reach you while you work]';
// Heard once and never lost: whoever takes the file away first has it, the hook or this.
export class Ear {
  /** @param {{ file?: string, heard?: (answer: any) => void }} [how] */
  constructor({ file = '', heard = () => {} } = {}) {
    this.file = file;
    this.on = heard;
    this.waits = [];
    if (file)
      try {
        mkdirSync(path.dirname(file), { recursive: true });
        rmSync(file, { force: true });
        rmSync(file.replace(/\.json$/, '.heard'), { force: true });
      } catch {}
  }
  words() {
    return `${FROM}\n${this.waits.map(w => w.text).join('\n\n')}`;
  }
  // Resolves when it was heard (true), or when this turn ended or cannot be reached that way (false).
  tell(text, answer = null) {
    return new Promise(done => {
      if (this.over) return done(false);
      this.back();
      this.waits.push({ text, answer, done, steps: 0 });
      this.lay();
    });
  }
  lay() {
    if (!this.file || !this.waits.length) return;
    try {
      writeFileSync(`${this.file}.new`, JSON.stringify({ additional_context: this.words() }), { mode: 0o600 });
      renameSync(`${this.file}.new`, this.file);
    } catch {
      this.lost();
    }
  }
  back() {
    if (!this.file || !this.waits.length) return true;
    try {
      unlinkSync(this.file);
      return true;
    } catch {
      this.heard();
      return false;
    }
  }
  look() {
    if (this.file && this.waits.length && !existsSync(this.file)) this.heard();
  }
  // The room hands it over itself.
  take() {
    if (!this.waits.length || !this.back()) return '';
    const text = this.words();
    this.heard();
    return text;
  }
  // A step is over. If it is still here after a few, this way does not work for what they are doing, and whoever wants an answer hears that instead of waiting for the end.
  step() {
    this.look();
    for (const w of this.waits) w.steps++;
    if (this.waits.some(w => w.answer && w.steps >= PATIENCE) && this.back()) this.lost();
  }
  heard() {
    const l = this.waits;
    this.waits = [];
    if (!l.length) return;
    this.on(l.findLast(w => w.answer)?.answer ?? null);
    for (const w of l) w.done(true);
  }
  lost() {
    const l = this.waits;
    this.waits = [];
    for (const w of l) w.done(false);
  }
  end() {
    if (this.over) return;
    this.over = true;
    if (this.back()) this.lost();
    if (this.file) rmSync(this.file.replace(/\.json$/, '.heard'), { force: true });
  }
}

/* ---------- Cursor: a hook after each step ---------- */
// It runs at every step, so it does nothing but look whether a file is there. A helper of theirs does not get what is meant for them.
// Cursor passes the words on only from steps it takes on this computer. After a search of the web it runs the hook too and drops what it says, and the same when it puts a long result away in a file of its own (agent-tools). There they go on waiting.
const HOOK = `cd "$1" 2>/dev/null || exit 0
set -- *.json; [ -f "$1" ] || exit 0
x=$(dd bs=4000 count=1 2>/dev/null)
case "\${x%%\\"tool_name\\"*}" in *'"parent_tool_call_id"'*) exit 0;; esac
tool=\${x#*\\"tool_name\\":\\"}
case "\${tool%%\\"*}" in Write) case "\${x%%\\"content\\"*}" in */projects/*/agent-tools/*) exit 0;; esac;; Shell|Read|Grep|Delete|Task|MCP:*) ;; *) exit 0;; esac
id=\${x#*\\"conversation_id\\":\\"}; id=\${id%%\\"*}
case "$id" in ''|*[!A-Za-z0-9_-]*) exit 0;; esac
mv "$id.json" "$id.heard" 2>/dev/null && cat "$id.heard"
exit 0
`;
const quote = s => `'${s.replaceAll("'", `'\\''`)}'`,
  real = d => {
    try {
      return realpathSync(d);
    } catch {
      return path.resolve(d);
    }
  };
export const slug = dir =>
  dir
    .replace(/[^a-zA-Z0-9]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
// Puts the hook into a .cursor folder that is Huddl's own. dir: where what is said waits.
export function hook(at, dir) {
  if (WIN) return;
  mkdirSync(dir, { recursive: true });
  mkdirSync(at, { recursive: true });
  const file = path.join(at, 'ear.sh');
  writeFileSync(file, HOOK);
  const run = [{ command: `/bin/sh ${quote(file)} ${quote(dir)}`, timeout: 5 }];
  writeFileSync(
    path.join(at, 'hooks.json'),
    JSON.stringify({ version: 1, hooks: { postToolUse: run, postToolUseFailure: run } }),
  );
}
// Over ACP, Cursor looks for the hooks of a project in its own data folder and not in the project, so Huddl gives it a data folder.
// The user's connections are signed in there too, per project. Where they have such a sign-in, Cursor keeps the folder it has: a second copy of it would sign one of the two out.
const signedIn = f => {
  try {
    return Object.values(JSON.parse(readFileSync(f, 'utf8'))).some(x => x?.tokens);
  } catch {
    return existsSync(f);
  }
};
export function cursorHome(own, folder, ears, theirs = path.join(HOME, '.cursor', 'projects')) {
  if (WIN) return {};
  const name = slug(real(folder));
  if (['mcp-auth.json', 'mcp-inline-auth.json'].some(f => signedIn(path.join(theirs, name, f)))) return {};
  try {
    hook(path.join(own, 'projects', name, '.cursor'), ears);
    return { CURSOR_DATA_DIR: own };
  } catch (e) {
    console.error('Cursor gets no ears:', e.message);
    return {};
  }
}

/* ---------- Kimi: the shell of whoever it talks to ---------- */
// ACP lets a program run its commands through the room. What a command wrote is then handed over by the room, and what was said meanwhile goes under it.
const MOST = 4_000_000;
export class Terms {
  // wrap: the same walls the program itself runs in. word: what waits for whoever ran this.
  /** @param {{ wrap?: (cmd: string, args: string[]) => any[], env?: any, word?: (session: string, terminal: string) => string }} [how] */
  constructor({ wrap = (cmd, args) => [cmd, args], env = {}, word = () => '' } = {}) {
    this.wrap = wrap;
    this.env = env;
    this.word = word;
    this.all = new Map();
    this.n = 0;
  }
  async serve(m) {
    const p = m.params ?? {},
      what = m.method.split('/')[1];
    if (what === 'create') return { result: { terminalId: this.open(p) } };
    const x = this.all.get(p.terminalId);
    if (!x) return { error: { code: -32602, message: 'There is no such terminal' } };
    if (what === 'wait_for_exit') return { result: await x.done };
    if (what === 'kill') {
      this.kill(x);
      return { result: {} };
    }
    if (what === 'release') {
      this.kill(x);
      x.released = true;
      if (x.read) this.all.delete(x.id);
      return { result: {} };
    }
    if (what !== 'output') return { error: { code: -32601, message: 'Not available' } };
    if (x.exit && !x.asked) {
      x.asked = true;
      const w = x.killed ? '' : this.word(p.sessionId, p.terminalId);
      if (w) x.said = `${x.out && !x.out.endsWith('\n') ? '\n' : ''}\n${w}\n`;
    }
    return { result: { output: x.out + (x.said ?? ''), truncated: !!x.cut, exitStatus: x.exit ?? null } };
  }
  open(p) {
    const id = `term${++this.n}`,
      x = { id, session: p.sessionId, out: '' },
      [cmd, args] = this.wrap(p.command, p.args ?? []);
    this.all.set(id, x);
    const c = start(cmd, args, {
      cwd: p.cwd || undefined,
      env: { ...process.env, ...this.env, ...Object.fromEntries((p.env ?? []).map(e => [e.name, e.value])) },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: !WIN,
    });
    x.child = c;
    const add = s => {
      if (x.exit) return;
      if (x.out.length < MOST) x.out += s;
      else if (!x.cut) {
        x.cut = true;
        x.out += '\n[the rest was too long to keep]\n';
      }
    };
    for (const s of [c.stdout, c.stderr]) s.setEncoding('utf8').on('data', add);
    // Something it left running may hold on to its output for ever, so its end counts, not the end of what it wrote.
    x.done = new Promise(ok => {
      const over = (exitCode, signal) => {
        x.exit ??= { exitCode, signal };
        ok(x.exit);
      };
      c.on('error', e => {
        add(e.message);
        over(127, null);
      });
      c.on('exit', (code, sig) => setTimeout(over, 300, code, sig).unref());
      c.on('close', over);
    });
    return id;
  }
  kill(x) {
    if (x.exit || x.killed || !x.child.pid) return;
    x.killed = true;
    const hit = s => {
      try {
        WIN ? x.child.kill(s) : process.kill(-x.child.pid, s);
      } catch {}
    };
    hit('SIGTERM');
    setTimeout(() => {
      if (!x.exit) hit('SIGKILL');
    }, 2000).unref();
  }
  // What a finished step wrote, without what was said to them.
  of(content) {
    const id = (content ?? []).find(c => c?.type === 'terminal')?.terminalId;
    return id ? (this.all.get(id) ?? null) : null;
  }
  drop(x) {
    x.read = true;
    if (x.released) this.all.delete(x.id);
  }
  end(session) {
    for (const x of this.all.values())
      if (!session || x.session === session) {
        if (!session) this.kill(x);
        if (x.released) this.all.delete(x.id);
      }
  }
}
