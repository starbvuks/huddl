// A new project: where it goes, what its folder is called, and its history from the first minute, so that several people
// can build in it at once and everything in it can be taken back.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { HOME, WIN } from '../platform.mjs';

const MAC = process.platform === 'darwin',
  DAY = 86_400_000;
const run = (cmd, args, timeout = 20_000) =>
  new Promise((ok, no) =>
    execFile(
      cmd,
      args,
      {
        timeout,
        windowsHide: true,
        env: {
          ...process.env,
          GIT_TERMINAL_PROMPT: '0',
          GCM_INTERACTIVE: 'never',
          GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND || 'ssh -o BatchMode=yes',
        },
      },
      (e, out, err) => (e ? no(Object.assign(e, { stderr: err })) : ok(out.trim())),
    ),
  );

/**
 * Where most of what the user works on lies: their next project belongs there too. Somebody new gets one plain folder at
 * home, and not Documents: that one is often kept in the cloud, which a project full of small files does not survive well.
 * @param {{ path: string, project?: boolean, of?: string, in?: string, times?: number, used?: number, when?: number }[]} list
 */
export function usualPlace(list, now = Date.now(), there = existsSync) {
  const by = new Map();
  for (const p of list) {
    if (!p.project || p.of || p.in || p.path === HOME) continue;
    const used = Math.max(p.used ?? 0, p.when ?? 0),
      at = path.dirname(p.path);
    if (!(p.times || now - used < 180 * DAY) || at === path.parse(at).root || !at.startsWith(HOME)) continue;
    if (
      /[\\/](?:[.]|Library[\\/]|AppData[\\/]|node_modules|Downloads$|Desktop$|worktrees$)/i.test(at.slice(HOME.length))
    )
      continue;
    by.set(at, (by.get(at) ?? 0) + 1 + Math.min(3, p.times ?? 0) + (now - used < 14 * DAY ? 1 : 0));
  }
  const [best] = [...by].filter(([at]) => at !== HOME).sort((a, b) => b[1] - a[1]);
  if (best && best[1] > 2) return best[0];
  const usual = ['Projects', 'projects', 'Developer', 'Code', 'code', 'dev', 'src'].map(n => path.join(HOME, n));
  return usual.find(there) ?? usual[0];
}

/** What somebody called it, as the name of a folder. */
export const folderName = raw =>
  [...String(raw ?? '')]
    .map(c => (c < ' ' || '\\/:*?"<>|'.includes(c) ? ' ' : c))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
    .replace(/^[. ]+|[. ]+$/g, '');
/** The name, or the name with a number when there is one like it. */
export function freeName(dir, name, there = existsSync) {
  for (let i = 1; ; i++) {
    const n = i === 1 ? name : `${name}${/\s/.test(name) ? ' ' : '-'}${i}`;
    if (!there(path.join(dir, n))) return n;
  }
}

// On a Mac without Apple's tools, calling git opens a window that offers to install them. Nobody asked for that here.
async function hasGit() {
  const at = (process.env.PATH ?? '')
    .split(path.delimiter)
    .filter(Boolean)
    .map(d => path.join(d, WIN ? 'git.exe' : 'git'))
    .find(existsSync);
  if (!at) return false;
  return !MAC || at !== '/usr/bin/git' || run('/usr/bin/xcode-select', ['-p']).then(Boolean, () => false);
}
/** A project somewhere on the web, as people paste it: `{ url, name }`, or null. Only addresses, never a path or an option. */
export function onTheWeb(raw) {
  const m = String(raw ?? '')
    .trim()
    .match(
      /^(?:(?:https:\/\/)?(?:www\.)?(github\.com|gitlab\.com|bitbucket\.org|codeberg\.org)\/|git@([\w.-]+):|(https:\/\/[\w.-]+(?::\d+)?)\/)([\w.-]+(?:\/[\w.-]+)*?\/[\w.-]+?)(?:\.git)?(?:\/(?:tree|blob|issues|pulls?|commits?|releases|actions|wiki)(?:\/.*)?)?\/?(?:[?#].*)?$/,
    );
  if (!m || /(?:^|\/)[.-]/.test(m[4])) return null;
  const [, known, ssh, other, at] = m;
  if (other && !/\.git\/?$/.test(String(raw).trim())) return null; // any page at all could look like that
  return {
    url: ssh ? `git@${ssh}:${at}.git` : `${known ? `https://${known}` : other}/${at}.git`,
    name: at.split('/').pop(),
  };
}
/** Brings it here with all of its history. What Git says when it cannot is turned into something to act on. */
export async function bring(url, dir) {
  if (!(await hasGit())) throw new Error('Git is not installed on this computer yet.');
  return run('git', ['clone', '-q', '--', url, dir], 15 * 60_000).catch(e => {
    const said = String(e.stderr || e.message);
    throw new Error(
      /not found|does not exist|could not read Username|Authentication|Permission denied|access rights/i.test(said)
        ? 'It is not there, or this computer is not signed in to see it.'
        : /resolve host|unable to access|timed out|Connection/i.test(said)
          ? 'That site does not answer right now.'
          : said.trim().split('\n').at(-1).slice(0, 200),
    );
  });
}
/** Gives a new folder its history. Without Git, or inside another project, it stays a plain folder. */
export async function withHistory(dir) {
  if (!(await hasGit())) return false;
  const top = await run('git', ['-C', dir, 'rev-parse', '--show-toplevel']).catch(() => '');
  if (top && path.resolve(top) !== HOME) return false;
  try {
    const main = await run('git', ['config', 'init.defaultBranch']).catch(() => '');
    await run('git', ['init', '-q', ...(main ? [] : ['-b', 'main']), dir]).catch(() => run('git', ['init', '-q', dir]));
    const who = await run('git', ['-C', dir, 'config', 'user.email']).catch(() => ''),
      as = who ? [] : ['-c', 'user.name=Huddl', '-c', 'user.email=huddl@localhost'];
    // A copy for each builder starts from a commit, so there is one from the beginning.
    await run('git', [
      '-C',
      dir,
      ...as,
      '-c',
      'commit.gpgsign=false',
      '-c',
      `core.hooksPath=${path.join(dir, '.git', 'none')}`,
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      'Start the project',
    ]);
    return true;
  } catch {
    return false;
  }
}
