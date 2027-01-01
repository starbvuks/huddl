// The servers for apps that the user set up for other tools already. They are read where they stand, shown once each, and nothing
// is started, copied or asked before the user says so. What is secret in them never leaves this file but for the sealed store.
import { createHash } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { aboutOf, markOf, shownAs, words } from './links.mjs';
import { HOME, WIN, shortPath } from './platform.mjs';
import { homes, plugins, read } from './plugins.mjs';
import { toml } from './toml.mjs';

const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}),
  MOST_PROJECTS = 200;

/** Every file that can hold some, by the tool it belongs to. `pick` finds them in what the file says. */
function places(home, env) {
  const { claudeJson, codex } = homes(home, env),
    config = env.XDG_CONFIG_HOME || path.join(home, '.config'),
    roaming = env.APPDATA || path.join(home, 'AppData', 'Roaming'),
    // Where programs with windows keep their settings.
    apps = WIN ? roaming : process.platform === 'darwin' ? path.join(home, 'Library', 'Application Support') : config,
    mcp = d => d.mcpServers,
    code = ['Code', 'Code - Insiders', 'VSCodium'].flatMap(n => [
      ['VS Code', path.join(apps, n, 'User', 'mcp.json'), d => d.servers],
      ['VS Code', path.join(apps, n, 'User', 'settings.json'), d => obj(d.mcp).servers ?? d['mcp.servers']],
    ]);
  return [
    ['Claude Code', claudeJson, mcp],
    ['Codex', path.join(codex, 'config.toml'), d => d.mcp_servers, toml],
    ['Cursor', path.join(home, '.cursor', 'mcp.json'), mcp],
    ...['opencode.json', 'opencode.jsonc', 'config.json'].map(f => [
      'OpenCode',
      path.join(config, 'opencode', f),
      ofOpenCode,
    ]),
    ['Kimi', path.join(env.KIMI_CODE_HOME || path.join(home, '.kimi-code'), 'mcp.json'), mcp],
    ['Kimi', path.join(home, '.kimi', 'mcp.json'), mcp],
    ['Gemini', path.join(home, '.gemini', 'settings.json'), mcp],
    ...code,
    ['Claude', path.join(apps, 'Claude', 'claude_desktop_config.json'), mcp],
    ['T3 Code', path.join(home, '.t3', 'userdata', 'settings.json'), mcp],
  ];
}
const ofOpenCode = d => ({ ...obj(d.mcp), ...obj(obj(d.mcp).servers) });
/** What a project brings along in its own folder. Somebody else may have written it. */
const IN_PROJECT = [
  ['Claude Code', '.mcp.json', d => d.mcpServers ?? d],
  ['Cursor', '.cursor/mcp.json', d => d.mcpServers],
  ['VS Code', '.vscode/mcp.json', d => d.servers],
  ['Codex', '.codex/config.toml', d => d.mcp_servers, toml],
  ['OpenCode', 'opencode.json', ofOpenCode],
];

/** What one entry says, whichever tool wrote it. null: it is nothing Huddl can use, or Huddl's own. */
export function entry(name, raw, from = {}) {
  let x = obj(raw);
  if (x.transport && typeof x.transport === 'object') x = { ...x, ...x.transport }; // T3 Code
  const url = x.url ?? x.httpUrl ?? x.serverUrl,
    line = (Array.isArray(x.command) ? x.command : x.command ? [x.command, ...[x.args ?? []].flat()] : []).map(String);
  if (typeof url !== 'string' && !line[0]) return null;
  const pairs = v =>
      Array.isArray(v)
        ? // A value that is kept somewhere else is not here, so the user has to give it.
          Object.fromEntries(
            v.filter(h => h?.name ?? h?.key).map(h => [h.name ?? h.key, h.value || ASK(h.name ?? h.key)]),
          )
        : obj(v),
    e = {
      name: String(name).slice(0, 60),
      off: x.enabled === false || x.disabled === true,
      ...from,
    };
  if (typeof url === 'string') {
    if (/^wss?:/.test(url)) return null;
    e.url = url;
    e.keys = words({
      ...pairs(x.headers ?? x.http_headers),
      ...Object.fromEntries(Object.entries(obj(x.env_http_headers)).map(([h, v]) => [h, ASK(v)])),
      ...(x.bearer_token_env_var ? { Authorization: `Bearer ${ASK(x.bearer_token_env_var)}` } : {}),
    });
  } else {
    // Something that only carries an address over: Huddl goes there itself, with a sign-in of its own.
    const at = line.findIndex(w => /^mcp-remote(@|$)/.test(w)),
      to = at < 0 ? -1 : line.findIndex((w, i) => i > at && /^https?:\/\//.test(w)),
      env = words({
        ...Object.fromEntries([x.env_vars ?? []].flat().map(v => [v?.name ?? v, `\${${v?.name ?? v}:-}`])),
        ...pairs(x.env ?? x.environment),
      });
    if (to > 0) {
      e.url = line[to];
      e.keys = words(
        Object.fromEntries(
          line.flatMap((w, i) => {
            const m = w === '--header' && /^([\w-]+):\s*(.*)$/.exec(line[i + 1] ?? '');
            return m ? [[m[1], fill(m[2], env).text]] : [];
          }),
        ),
      );
    } else Object.assign(e, { command: line[0], args: line.slice(1), keys: env });
    if (typeof x.cwd === 'string') e.cwd = x.cwd;
  }
  const all = [e.url, e.command, ...(e.args ?? [])].join(' ');
  if (/\/desk\/[\w-]{20,}|ROOM_DOOR|bridge\.mjs http/.test(all)) return null;
  e.mark = markOf(e);
  return e;
}
const ASK = name => `\${${name}}`;
/** Puts in what stands for something else. `lacks` names what is not on this computer. */
export function fill(text, env, know = {}) {
  const lacks = [];
  const out = String(text).replace(
    /\$\{(?:(env|input|command|config|user_config)[:.])?([\w./ -]+?)(?::-([^}]*))?\}|\{(env|file):([^}]+)\}/g,
    (_all, kind, name, or, kind2, name2) => {
      const k = kind ?? kind2 ?? 'env',
        n = name ?? name2;
      if (!kind && !kind2 && know[n] !== undefined) return know[n];
      if (k === 'env' && env[n]) return env[n];
      if (or !== undefined) return or;
      lacks.push(n);
      return ASK(n); // stays, and is filled in when the user has given it
    },
  );
  return { text: out, lacks };
}

export class Found {
  /** @param {{ links: any, home?: string, env?: NodeJS.ProcessEnv, folders?: () => string[], port?: number }} parts */
  constructor({ links, home = HOME, env = home === HOME ? process.env : {}, folders = () => [], port = 0 }) {
    Object.assign(this, { links, home, env, folders, port });
  }
  /** Everything there is, one line each, however many tools have it. */
  async all() {
    const { home, env } = this,
      unread = new Set(),
      open = async ([tool, file, pick, how], more = {}) => {
        const d = await read(file, how).catch(e => {
          if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') unread.add(tool);
          return null;
        });
        return d ? Object.entries(obj(pick(obj(d)))).map(([n, x]) => entry(n, x, { tool, ...more })) : [];
      };
    const claude = obj(await read(homes(home, env).claudeJson).catch(() => null)),
      projects = Object.entries(obj(claude.projects)),
      dirs = [...new Set([...this.folders().filter(Boolean), ...projects.map(([d]) => d)])]
        .filter(d => path.isAbsolute(d) && path.resolve(d) !== path.resolve(home))
        .slice(0, MOST_PROJECTS),
      yes = new Set(projects.flatMap(([d, p]) => [p?.enabledMcpjsonServers ?? []].flat().map(n => `${d} ${n}`)));
    const lists = await Promise.all([
      ...places(home, env).map(p => open(p)),
      // Only for one project, but the user put it there.
      projects.flatMap(([d, p]) =>
        Object.entries(obj(p?.mcpServers)).map(([n, x]) => entry(n, x, { tool: 'Claude Code', project: d })),
      ),
      extensions(home),
      desktopOnWindows(env).then(l =>
        Promise.all(l.map(f => open(['Claude', f, d => d.mcpServers]))).then(x => x.flat()),
      ),
      plugins(home).then(l =>
        l.flatMap(p =>
          Object.entries(p.servers).map(([n, x]) =>
            entry(n, x, {
              tool: p.tool,
              plugin: p.name,
              key: p.key,
              runs: p.runs,
              ...(p.tool === 'Codex' ? { cwd: p.dir } : {}),
            }),
          ),
        ),
      ),
      ...dirs.map(d =>
        Promise.all(
          IN_PROJECT.map(([tool, f, pick, how]) =>
            open([tool, path.join(d, f), pick, how], { project: d, shared: true }),
          ),
        ).then(l => l.flat().map(e => e && { ...e, shared: !yes.has(`${d} ${e.name}`) })),
      ),
    ]);
    const out = [];
    for (const e of lists.flat()) {
      if (!e || this.ours(e)) continue;
      const same = o => o.name.toLowerCase() === e.name.toLowerCase(),
        // Two names for one place in the same tool are two accounts, not one written down twice.
        had =
          out.find(o => same(o) && (o.mark === e.mark || (!o.project && !e.project))) ??
          out.find(
            o =>
              o.mark === e.mark && !o.in.some(a => a.tool === e.tool && !e.plugin && a.project === (e.project ?? '')),
          ),
        at = { tool: e.tool, plugin: e.plugin ?? '', project: e.project ?? '' };
      e.lacks = this.ready(e).lacks;
      if (!had) out.push({ ...e, in: [at] });
      else {
        if (!had.in.some(a => a.tool === at.tool && a.plugin === at.plugin)) had.in.push(at);
        const off = had.off && e.off,
          runs = had.runs || e.runs,
          shared = had.shared && e.shared;
        if (worth(e) > worth(had))
          Object.assign(had, { cwd: undefined, url: undefined, command: undefined, key: undefined }, e);
        Object.assign(had, { off, runs, shared });
      }
    }
    for (const e of out) e.id = createHash('sha256').update(`${e.name} ${e.mark}`).digest('hex').slice(0, 12);
    return {
      list: out.filter(e => !this.links.knows(e, out.filter(o => o.mark === e.mark).length === 1)),
      unread: [...unread],
    };
  }
  ours({ url }) {
    return (
      !!url && !!this.port && new RegExp(`^https?://(127\\.0\\.0\\.1|localhost|\\[::1\\]):${this.port}(/|$)`).test(url)
    );
  }
  /** With everything filled in that is on this computer. */
  ready(e) {
    const lacks = new Set(),
      know = {
        ...(e.project ? { workspaceFolder: e.project } : {}),
        userHome: this.home,
        ...(e.key ? Object.fromEntries(OF_PLUGIN.map(k => [k, `\${${k}}`])) : {}), // put in at each start: an update moves it
      },
      put = (s, name) => {
        const r = fill(String(s).replace(/^~(?=[\\/])/, this.home), this.env, know);
        if (name && r.lacks.length) lacks.add(name);
        else for (const n of r.lacks) lacks.add(n);
        return r;
      },
      keys = {};
    for (const [k, v] of Object.entries(e.keys)) {
      const r = put(v, k);
      if (!r.lacks.length && r.text) keys[k] = r.text;
    }
    return {
      ...(e.url ? { url: put(e.url).text } : { command: put(e.command).text, args: e.args.map(a => put(a).text) }),
      keys,
      lacks: [...lacks],
      cwd: e.cwd ? path.resolve(e.project ?? this.home, put(e.cwd).text) : e.command ? e.project : undefined,
    };
  }
  /** What a page may know: where it is and that it has a key, never which. */
  async view() {
    const { list, unread } = await this.all();
    return {
      unread,
      // Apps with an address first, then the small helpers that run here.
      list: list
        .toSorted((x, y) => Number(!x.url) - Number(!y.url))
        .map(e => ({
          id: e.id,
          name: e.name,
          about: aboutOf(e.url),
          where: shownAs(e),
          here: !e.url,
          off: e.off,
          shared: !!e.shared,
          keyed: Object.keys(e.keys).length > 0,
          lacks: e.lacks,
          runs: !!e.runs,
          in: e.in.map(a => ({ ...a, project: a.project && shortPath(a.project) })),
        })),
    };
  }
  /** The user wants them. `ids`: which, or everything they set up themselves and left on. */
  async bring(ids) {
    const { list } = await this.all(),
      want = Array.isArray(ids) ? list.filter(e => ids.includes(e.id)) : list.filter(e => !e.off && !e.shared);
    if (!want.length) throw new Error('That is not there any more.');
    for (const e of want) {
      const { lacks, ...r } = this.ready(e);
      await this.links.add({
        name: e.name,
        ...r,
        lacks,
        mark: e.mark,
        ...(e.key ? { plugin: { key: e.key, tool: e.tool } } : {}),
      });
    }
  }
}
export const OF_PLUGIN = ['CLAUDE_PLUGIN_ROOT', 'CLAUDE_PLUGIN_DATA', 'PLUGIN_ROOT', 'PLUGIN_DATA'];
// The one that needs the least from the user: switched on, nothing missing, an address before a program, with its key.
const worth = e => (e.off ? 0 : 8) + (e.lacks.length ? 0 : 4) + (e.url ? 2 : 0) + (Object.keys(e.keys).length ? 1 : 0);
async function extensions(home) {
  const box = path.join(home, '.gemini', 'extensions');
  const l = await Promise.all(
    (await readdir(box).catch(() => [])).map(async n => {
      const dir = path.join(box, n),
        d = await read(path.join(dir, 'gemini-extension.json')).catch(() => null);
      return Object.entries(obj(d?.mcpServers)).map(([k, x]) =>
        entry(
          k,
          JSON.parse(
            JSON.stringify(x)
              .replaceAll(ASK('extensionPath'), JSON.stringify(dir).slice(1, -1))
              .replaceAll(ASK('/'), JSON.stringify(path.sep).slice(1, -1)),
          ),
          { tool: 'Gemini', plugin: n },
        ),
      );
    }),
  );
  return l.flat();
}
// Installed from the shop of Windows, Claude keeps its settings in a folder of its own.
async function desktopOnWindows(env) {
  if (!WIN || !env.LOCALAPPDATA) return [];
  const box = path.join(env.LOCALAPPDATA, 'Packages');
  return (await readdir(box).catch(() => []))
    .filter(n => /^Claude_/.test(n))
    .map(n => path.join(box, n, 'LocalCache', 'Roaming', 'Claude', 'claude_desktop_config.json'));
}
