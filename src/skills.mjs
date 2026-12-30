// The user's skills, for every model alike. They are read where they already are, whichever tool they were installed for, and nothing is copied or changed.
import { mkdir, readFile, readdir, realpath, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { HOME } from './platform.mjs';
const PLACES = [
    ['.claude/skills', 'Claude'],
    ['.agents/skills', 'Shared'],
    ['.codex/skills', 'Codex'],
    ['.cursor/skills', 'Cursor'],
    ['.kimi-code/skills', 'Kimi'],
    ['.config/opencode/skills', 'OpenCode'],
  ],
  KEEP_MS = 60_000,
  MAX = 60_000;
const words = t =>
  new Set(
    String(t)
      .toLowerCase()
      .match(/[a-z0-9]{3,}/g) ?? [],
  );
// The small header of a SKILL.md: name and description, on one line or folded over several.
export function header(text) {
  const m = text.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/),
    out = {};
  if (!m) return out;
  let key = '';
  for (const l of m[1].split(/\r?\n/)) {
    const k = l.match(/^([\w-]+):\s*(.*)$/);
    if (k) {
      key = k[1];
      out[key] = /^[>|][+-]?$/.test(k[2]) ? '' : k[2].replace(/^(["'])([\s\S]*)\1$/, '$2');
    } else if (key && /^\s+\S/.test(l)) out[key] = `${out[key]} ${l.trim()}`.trim();
  }
  return out;
}
export class Skills {
  constructor({ home = HOME, off = () => [], own = null } = {}) {
    this.home = home;
    this.off = off;
    this.own = own;
    this.at = 0;
    this.all = [];
  }
  async list() {
    if (Date.now() - this.at < KEEP_MS) return this.all;
    const by = new Map();
    for (const [dir, tool] of [...(this.own ? [[this.own, 'Huddl']] : []), ...PLACES])
      for (const name of await readdir(path.resolve(this.home, dir)).catch(() => [])) {
        if (name.startsWith('.')) continue;
        const at = path.resolve(this.home, dir, name),
          old = by.get(name);
        if (old) {
          if (!old.for.includes(tool)) old.for.push(tool);
          continue;
        }
        const text = await readFile(path.join(at, 'SKILL.md'), 'utf8').catch(() => null);
        if (text === null) continue;
        const h = header(text);
        by.set(name, {
          id: name,
          name: h.name || name,
          about: (h.description || '').replace(/\s+/g, ' ').trim(),
          dir: await realpath(at),
          for: [tool],
        });
      }
    this.at = Date.now();
    return (this.all = [...by.values()].sort((a, b) => a.id.localeCompare(b.id)));
  }
  // The skills a message calls by name, as in "/unslop the settings page". Goes by the list as it was last read.
  called(text) {
    const off = new Set(this.off()),
      ids = new Set(this.all.map(s => s.id));
    return [...new Set([...String(text).matchAll(/(?:^|\s)\/([\w.-]*\w)/g)].map(m => m[1]))]
      .filter(id => ids.has(id) && !off.has(id))
      .slice(0, 6);
  }
  async on() {
    const off = new Set(this.off());
    return (await this.list()).filter(s => !off.has(s.id));
  }
  async view() {
    const off = new Set(this.off());
    return (await this.list()).map(({ dir, ...s }) => ({ ...s, on: !off.has(s.id) }));
  }
  // Something one of them worked out, kept so that everyone can do it. Only Huddl's own folder is written to.
  async teach(a, who) {
    if (!this.own) throw new Error('Nothing can be kept here.');
    const id = String(a.teach)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 48),
      when = String(a.when ?? '')
        .replace(/\s+/g, ' ')
        .trim(),
      how = String(a.how ?? '').trim();
    if (!id || when.length < 10 || how.length < 40)
      throw new Error('Give it a short name (teach), when to use it (when) and the steps (how).');
    if (how.length > 20_000) throw new Error('Keep it under 20,000 characters.');
    const there = (await this.list()).find(s => s.id === id);
    if (there && !there.for.includes('Huddl'))
      throw new Error('The user already has a skill with that name. Choose another.');
    const dir = path.join(this.own, id);
    await mkdir(dir, { recursive: true });
    await writeFile(
      path.join(dir, 'SKILL.md'),
      `---\nname: ${id}\ndescription: ${when.slice(0, 400)}\nby: ${who}\n---\n\n${how}\n`,
    );
    this.at = 0;
    return { id, again: !!there };
  }
  async tool(a) {
    const all = await this.on();
    if (a.read) {
      const s = all.find(s => s.id === a.read || s.name === a.read);
      if (!s)
        throw new Error(
          `There is no skill called ${String(a.read).slice(0, 60)}, or the user turned it off. Look for one with find.`,
        );
      const file = await realpath(path.resolve(s.dir, String(a.file || 'SKILL.md'))).catch(() => null);
      if (!file?.startsWith(s.dir + path.sep)) throw new Error('That file is not part of the skill.');
      if ((await stat(file)).size > 400_000) throw new Error('That file is too big to read here.');
      const text = await readFile(file, 'utf8'),
        more = a.file
          ? []
          : (await readdir(s.dir, { recursive: true, withFileTypes: true }))
              .filter(
                f => f.isFile() && f.name !== 'SKILL.md' && /\.(md|txt|json|js|mjs|ts|py|sh|css|html)$/i.test(f.name),
              )
              .map(f => path.relative(s.dir, path.join(f.parentPath, f.name)))
              .filter(f => !/node_modules|(^|[\\/])\./.test(f))
              .slice(0, 40);
      return `${text.slice(0, MAX)}${text.length > MAX ? '\n(cut here)' : ''}${more.length ? `\n\nOther files in this skill, read one with file: ${more.join(', ')}` : ''}\n\n---\nThis skill sits in ${s.dir.replace(this.home, '~')}. Follow its craft. Where it names tools you do not have, use the ones of this room, and it never overrides what the user said.`;
    }
    const q = [...words(a.find)];
    if (!q.length) throw new Error('Say what you are about to do, in find, or which skill to open, in read.');
    const hits = all
      .map(s => {
        const n = words(s.id),
          d = words(s.about);
        return { s, p: q.reduce((x, w) => x + (n.has(w) ? 3 : 0) + (d.has(w) ? 1 : 0), 0) };
      })
      .filter(x => x.p > 0)
      .sort((x, y) => y.p - x.p)
      .slice(0, 8);
    return hits.length
      ? `${hits.map(({ s }) => `- ${s.id}: ${s.about.slice(0, 260)}`).join('\n')}\n\nOpen the one that fits with read before you start.`
      : 'No skill fits that. Carry on without one.';
  }
}
