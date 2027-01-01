// The plugins the user installed for Claude Code and Codex, taken for what is in them: skills, and servers for apps.
// What a plugin runs by itself (hooks, commands, agents) stays with the tool it was made for. Nothing here starts anything.
import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { HOME } from './platform.mjs';
import { jsonc, toml } from './toml.mjs';

/** Where Claude Code and Codex keep their settings: the user can move both. A made-up home has no such wishes. */
export const homes = (home = HOME, env = home === HOME ? process.env : {}) => ({
  claude: env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'),
  // Moved, it keeps this file in the folder too.
  claudeJson: env.CLAUDE_CONFIG_DIR
    ? path.join(env.CLAUDE_CONFIG_DIR, '.claude.json')
    : path.join(home, '.claude.json'),
  codex: env.CODEX_HOME || path.join(home, '.codex'),
});
export const read = (file, how = jsonc) => readFile(file, 'utf8').then(how);
const there = p =>
  stat(p).then(
    s => s,
    () => null,
  );
const list = v => (Array.isArray(v) ? v : v ? [v] : []).filter(x => typeof x === 'string');
// They come with Codex itself and lean on parts only it has.
const ITS_OWN = /^openai-(bundled|primary-runtime)$/;

/** Those that are switched on: [key, tool, folder]. */
async function installed(home) {
  const at = homes(home),
    out = [];
  const [had, on] = await Promise.all([
    read(path.join(at.claude, 'plugins', 'installed_plugins.json')).catch(() => null),
    read(path.join(at.claude, 'settings.json')).then(
      s => s.enabledPlugins ?? {},
      () => ({}),
    ),
  ]);
  for (const [key, l] of Object.entries(had?.plugins ?? {})) {
    // Installed twice, for everything and for one project, it is still one.
    const x = [l].flat().findLast(x => typeof x?.installPath === 'string');
    if (x && on[key] !== false) out.push({ key, tool: 'Claude Code', dir: x.installPath });
  }
  const set = await read(path.join(at.codex, 'config.toml'), toml).catch(() => null);
  for (const [key, x] of Object.entries(set?.plugins ?? {})) {
    const [, name, market] = key.match(/^(.+)@([^@]+)$/) ?? [];
    if (!name || x?.enabled === false || ITS_OWN.test(market)) continue;
    const box = path.join(at.codex, 'plugins', 'cache', market, name),
      all = await Promise.all(
        (await readdir(box).catch(() => []))
          .filter(v => !v.startsWith('.'))
          .map(async v => [v, (await there(path.join(box, v)))?.mtimeMs ?? 0]),
      ),
      last = all.sort((a, b) => a[1] - b[1]).at(-1);
    if (last) out.push({ key, tool: 'Codex', dir: path.join(box, last[0]) });
  }
  return out;
}

/** @returns {Promise<{ key: string, name: string, tool: string, dir: string, skills: string[], servers: Record<string, any>, runs: boolean }[]>} */
export async function plugins(home = HOME) {
  const all = await Promise.all(
    (await installed(home)).map(async ({ key, tool, dir }) => {
      const root = await realpath(dir).catch(() => null);
      if (!root) return null;
      // Whatever its description says, only what lies in its own folder counts.
      const own = async p => {
          const at = await realpath(path.resolve(root, p)).catch(() => null);
          return at === root || at?.startsWith(root + path.sep) ? at : null;
        },
        about = await read(path.join(root, tool === 'Codex' ? '.codex-plugin' : '.claude-plugin', 'plugin.json')).catch(
          () => ({}),
        ),
        skills = new Set();
      for (const p of new Set(['skills', ...list(about.skills)])) {
        const at = await own(p);
        if (!at) continue;
        if (await there(path.join(at, 'SKILL.md'))) skills.add(at);
        else
          for (const n of await readdir(at).catch(() => []))
            if (!n.startsWith('.') && (await there(path.join(at, n, 'SKILL.md')))) skills.add(path.join(at, n));
      }
      if (!skills.size && (await there(path.join(root, 'SKILL.md')))) skills.add(root);
      const servers = {};
      for (const x of ['.mcp.json', ...[about.mcpServers].flat()]) {
        const l = typeof x === 'string' ? await own(x).then(f => f && read(f).catch(() => null)) : x;
        if (l && typeof l === 'object') Object.assign(servers, l.mcpServers ?? l.mcp_servers ?? l);
      }
      const runs =
        !!(about.hooks || about.commands || about.agents) ||
        (await Promise.all(['hooks', 'commands', 'agents'].map(d => there(path.join(root, d))))).some(Boolean);
      return { key, name: key.replace(/@[^@]*$/, ''), tool, dir: root, skills: [...skills], servers, runs };
    }),
  );
  return all.filter(x => x !== null);
}
/** Where a plugin lies now. After an update that is another folder than before. */
export const rootOf = async (key, tool, home = HOME) =>
  (await installed(home)).find(p => p.key === key && p.tool === tool)?.dir ?? null;
