// The user's own terminals, one drawer per thread. Only the page can type in them, what they show is never saved, and the models do not see it unless the user hands it over.
import { randomBytes } from 'node:crypto';
import { WIN, keepPlace, newer, upToDate } from './platform.mjs';
const KEEP = 200_000,
  BEAT = 12,
  num = (v, a, b, or) => (Number.isInteger(v) ? Math.min(b, Math.max(a, v)) : or);
export const load = async () => {
  for (const at of ['../public/vendor/node-pty/lib/index.js', 'node-pty'])
    try {
      const m = await import(at);
      return m.spawn ? m : m.default;
    } catch (e) {
      if (!/ERR_MODULE_NOT_FOUND|Cannot find/.test(`${e.code} ${e.message}`)) console.error('Terminal:', e.message);
    }
  throw Object.assign(new Error('The terminal did not come with this copy of Huddl. Install it again.'), { code: 409 });
};
export class Shells {
  constructor({ emit, pty = load, quiet = null }) {
    this.emit = emit;
    this.quiet = quiet;
    this.pty = pty;
    this.all = new Map();
  }
  list(of) {
    return [...this.all.values()].filter(s => s.of === of).map(({ id, name, n, text }) => ({ id, name, n, text }));
  }
  async open(of, cwd, b = {}) {
    if (this.list(of).length >= 6)
      throw Object.assign(new Error('Six terminals are open. Close one first.'), { code: 409 });
    await upToDate();
    const { spawn } = await this.pty(),
      cmd = WIN ? newer() || 'powershell.exe' : process.env.SHELL || '/bin/zsh',
      env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(IDEA_ROOM|HUDDL|CLAUDE|npm_)/i.test(k)));
    // As Windows comes, PowerShell refuses scripts, and with them npm.
    const p = spawn(cmd, WIN ? ['-NoLogo', '-ExecutionPolicy', 'RemoteSigned'] : ['-l'], {
      name: 'xterm-256color',
      cwd,
      cols: num(b.cols, 20, 400, 90),
      rows: num(b.rows, 4, 200, 20),
      env: {
        ...env,
        TERM: 'xterm-256color',
        COLORTERM: 'truecolor',
        TERM_PROGRAM: 'Huddl',
        ...(env.LANG ? {} : { LANG: 'en_US.UTF-8' }),
      },
    });
    keepPlace(p, cwd);
    const s = {
      id: randomBytes(4).toString('hex'),
      of,
      p,
      name: cwd.split(/[\\/]/).pop(),
      text: '',
      n: 0,
      held: '',
      due: null,
    };
    this.all.set(s.id, s);
    // Bursts go out together. The count says where a piece belongs, so a page that opens in the middle misses nothing and repeats nothing.
    const send = () => {
      s.due = null;
      if (!s.held) return;
      const data = s.held;
      s.held = '';
      s.text = (s.text + data).slice(-KEEP);
      s.n += data.length;
      this.emit('shell', { of, id: s.id, data, n: s.n });
    };
    p.onData(d => {
      s.held += d;
      if (s.held.length > 60_000) {
        clearTimeout(s.due);
        send();
      } else s.due ??= setTimeout(send, BEAT);
    });
    const unseen = this.quiet?.show(p.pid); // what the user starts here themselves may open windows
    p.onExit(({ exitCode }) => {
      unseen?.();
      clearTimeout(s.due);
      send();
      this.all.delete(s.id);
      this.emit('shell', { of, id: s.id, over: exitCode ?? 0 });
    });
    return { id: s.id, name: s.name, n: 0, text: '' };
  }
  at(of, id) {
    const s = this.all.get(String(id));
    if (!s || s.of !== of) throw Object.assign(new Error('That terminal is closed.'), { code: 409 });
    return s;
  }
  type(of, id, data) {
    this.at(of, id).p.write(String(data ?? '').slice(0, 100_000));
  }
  size(of, id, b) {
    this.at(of, id).p.resize(num(b.cols, 20, 400, 90), num(b.rows, 4, 200, 20));
  }
  end(of, id) {
    try {
      this.at(of, id).p.kill();
    } catch {}
  }
  kill(of) {
    for (const s of this.all.values())
      if (!of || s.of === of)
        try {
          s.p.kill();
        } catch {}
  }
}
