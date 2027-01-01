// The user's skills, for every model alike. They are read where they already are, whichever tool they were installed for, and nothing is copied or changed.
import { mkdir, readFile, readdir, realpath, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { HOME } from './platform.mjs';
import { plugins } from './plugins.mjs';
const PLACES = [
    ['.claude/skills', 'Claude'],
    ['.agents/skills', 'Shared'],
    ['.codex/skills', 'Codex'],
    ['.cursor/skills', 'Cursor'],
    ['.kimi-code/skills', 'Kimi'],
    ['.config/opencode/skills', 'OpenCode'],
    ['.grok/skills', 'Grok'],
    ['.gemini/skills', 'Gemini'],
    ['.copilot/skills', 'Copilot'],
  ],
  // What each agent's own app shows it anyway, as seen with the real ones. Whoever is not here is told about all of them.
  THEIRS = {
    claude: ['.claude/skills', 'Claude Code'],
    codex: ['.codex/skills', '.agents/skills', 'Codex'],
    cursor: ['.claude/skills', '.agents/skills', '.codex/skills', '.cursor/skills'],
    grok: ['.claude/skills', '.agents/skills', '.codex/skills', '.cursor/skills', '.grok/skills', 'Claude Code'],
    kimi: ['.kimi-code/skills', '.agents/skills'],
    opencode: ['.claude/skills', '.agents/skills', '.config/opencode/skills'],
  },
  BRIEF = 5000,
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
const short = (s, n) => (s.length <= n ? s : `${s.slice(0, n).replace(/\s+\S*$/, '')}…`);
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
    const by = new Map(),
      dirs = new Map(),
      add = async (id, at, tool, place, more = {}) => {
        const dir = await realpath(at).catch(() => null),
          old = by.get(id) ?? dirs.get(dir);
        if (old) {
          if (!old.for.includes(tool)) old.for.push(tool);
          old.at.push(place);
          return;
        }
        const text = dir && (await readFile(path.join(at, 'SKILL.md'), 'utf8').catch(() => null));
        if (!text) return;
        const h = header(text),
          s = {
            id,
            name: h.name || id,
            about: (h.description || '').replace(/\s+/g, ' ').trim(),
            dir,
            for: [tool],
            at: [place],
            // Its author wants it used only when the user calls it.
            ...(h['disable-model-invocation'] === 'true' ? { asked: true } : {}),
            ...more,
          };
        by.set(id, s);
        dirs.set(dir, s);
      };
    for (const [dir, tool] of [...(this.own ? [[this.own, 'Huddl']] : []), ...PLACES])
      for (const name of await readdir(path.resolve(this.home, dir)).catch(() => []))
        if (!name.startsWith('.')) await add(name, path.resolve(this.home, dir, name), tool, dir);
    for (const p of await plugins(this.home).catch(() => []))
      for (const at of p.skills)
        await add(
          `${p.name}:${path.basename(at) === path.basename(p.dir) ? p.name : path.basename(at)}`,
          at,
          p.tool,
          p.tool,
          {
            plugin: p.name,
            root: p.dir,
            runs: p.runs,
          },
        );
    this.at = Date.now();
    return (this.all = [...by.values()].sort((a, b) => a.id.localeCompare(b.id)));
  }
  /**
   * What somebody can use and does not see by themselves: names, and a line each while there is room for it.
   * `full`: they run in their own app with everything it has. Goes by the list as it was last read.
   */
  brief(provider, full) {
    if (Date.now() - this.at >= KEEP_MS) this.list().catch(() => {});
    const off = new Set(this.off()),
      own = (full && THEIRS[provider]) || [],
      l = this.all.filter(s => !s.asked && !off.has(s.id) && !s.at.some(p => own.includes(p)));
    for (const n of [110, 70, 45, 30]) {
      const text = l.map(s => `- ${s.id}${s.about ? `: ${short(s.about, n)}` : ''}`).join('\n');
      if (text.length <= BRIEF) return text;
    }
    const names = l.map(s => s.id);
    let k = names.length;
    while (names.slice(0, k).join(', ').length > BRIEF) k--;
    return names.slice(0, k).join(', ') + (k < names.length ? ` and ${names.length - k} more (find)` : '');
  }
  // The skills a message calls by name, as in "/unslop the settings page". Goes by the list as it was last read.
  called(text) {
    const off = new Set(this.off()),
      ids = new Set(this.all.map(s => s.id));
    return [...new Set([...String(text).matchAll(/(?:^|\s)\/([\w.:-]*\w)/g)].map(m => m[1]))]
      .filter(id => ids.has(id) && !off.has(id))
      .slice(0, 6);
  }
  async on() {
    const off = new Set(this.off());
    return (await this.list()).filter(s => !off.has(s.id));
  }
  async view() {
    const off = new Set(this.off());
    return (await this.list()).map(({ dir, root, at, ...s }) => ({ ...s, on: !off.has(s.id) }));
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
      const q = String(a.read).replace(/^\//, ''),
        s = all.find(s => s.id === q) ?? all.find(s => s.name === q || s.id.endsWith(`:${q}`));
      if (!s)
        throw new Error(
          `There is no skill called ${String(a.read).slice(0, 60)}, or the user turned it off. Look for one with find.`,
        );
      const file = await realpath(path.resolve(s.dir, String(a.file || 'SKILL.md'))).catch(() => null);
      if (!file?.startsWith(s.dir + path.sep)) throw new Error('That file is not part of the skill.');
      if ((await stat(file)).size > 400_000) throw new Error('That file is too big to read here.');
      // Where Claude Code puts in a place of its own, everybody gets it.
      const text = (await readFile(file, 'utf8')).replace(
          /\$\{(CLAUDE_PLUGIN_ROOT|PLUGIN_ROOT|CLAUDE_SKILL_DIR)\}/g,
          (all, k) => (k === 'CLAUDE_SKILL_DIR' ? s.dir : (s.root ?? all)),
        ),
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
