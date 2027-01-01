// What is different on Windows and Linux, all in one place: where things live, how programs are found, started and ended, and what we call the machine.
import os from 'node:os';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { rename } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';

export const WIN = process.platform === 'win32',
  LINUX = process.platform === 'linux',
  HOME = homedir();
// A folder as the user writes it (~/code/shop) as programs and Git need it.
export const full = f =>
  f
    ? path.resolve(
        HOME,
        String(f)
          .trim()
          .replace(/^~(?=[\\/]|$)/, HOME),
      )
    : '';
export const BASE = WIN
  ? path.join(process.env.APPDATA || path.join(HOME, 'AppData/Roaming'), 'Huddl')
  : LINUX
    ? path.join(process.env.XDG_DATA_HOME || path.join(HOME, '.local/share'), 'huddl')
    : path.join(HOME, 'Library/Application Support/idea-room');
// The Windows app runs this server with its own copy of Node. Nothing started from here may inherit that.
const AS_NODE = 'ELECTRON_RUN_AS_NODE',
  inApp = !!process.env[AS_NODE];
delete process.env[AS_NODE];
// Windows stops at 260 characters of a path unless a program asks for more, and a copy of a project with its packages is soon past that. So Git, whoever starts it from here, asks.
if (WIN && !process.env.GIT_CONFIG_COUNT)
  Object.assign(process.env, {
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'core.longpaths',
    GIT_CONFIG_VALUE_0: 'true',
  });
// Behind a proxy, what models start would look for the room's tools out on the internet. They are on this computer.
export const nearby = env => {
  if (!['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY'].some(k => env[k] || env[k.toLowerCase()])) return {};
  const now = env.NO_PROXY || env.no_proxy || '',
    all = [
      ...new Set([
        ...now
          .split(',')
          .map(x => x.trim())
          .filter(Boolean),
        'localhost',
        '127.0.0.1',
        '::1',
      ]),
    ].join(',');
  return now === '*' ? {} : { NO_PROXY: all, no_proxy: all };
};
Object.assign(process.env, nearby(process.env));

/* ---------- files that are held for a moment ---------- */
// On Windows a file cannot be replaced or written while a virus scanner, the search index or OneDrive has it open. That is over in a moment, so it is tried again for two seconds.
const HELD = ['EPERM', 'EBUSY', 'EACCES'];
export async function patient(f, { win = WIN, waits = [20, 50, 100, 200, 400, 600, 800] } = {}) {
  for (let i = 0; ; i++)
    try {
      return await f();
    } catch (e) {
      if (!win || i >= waits.length || !HELD.includes(e.code)) throw e;
      await new Promise(r => setTimeout(r, waits[i]));
    }
}
/** Puts a file that was just written in the place of the old one. */
export const swap = (from, to) => patient(() => rename(from, to));

/* ---------- finding a program ---------- */
// Programs installed while Huddl is open are not on the path it started with, so Windows is asked again.
let extra = [];
const registry = key =>
  new Promise(r =>
    execFile('reg.exe', ['query', key, '/v', 'Path'], { windowsHide: true }, (e, out) =>
      r(e ? '' : (out.match(/Path\s+REG_\w+\s+(.*)/i)?.[1] ?? '')),
    ),
  );
export const expand = (s, env = process.env) =>
  s.replace(/%([^%]+)%/g, (all, k) => env[Object.keys(env).find(n => n.toLowerCase() === k.toLowerCase())] ?? all);
// On a Mac, the folders the makers' installers use are added too: a tool installed a moment ago is found without a restart.
const PUT = ['.local/bin', '.kimi-code/bin', '.opencode/bin'];
// And where people's own tool managers put things. An app started from the Dock does not get those from the shell's settings.
const MAYBE = [
  ...[
    '.grok/bin',
    '.kilo/bin',
    '.amp/bin',
    '.bun/bin',
    '.volta/bin',
    '.local/share/mise/shims',
    '.asdf/shims',
    '.npm-global/bin',
    '.local/share/pnpm',
    'Library/pnpm',
    '.local/share/fnm/aliases/default/bin',
    'Library/Application Support/fnm/aliases/default/bin',
    '.cargo/bin',
    '.deno/bin',
    'go/bin',
  ].map(d => `~/${d}`),
  '/opt/homebrew/bin',
  '/usr/local/bin',
  '/home/linuxbrew/.linuxbrew/bin',
];
/** The Node somebody chose with nvm: its default, or the newest one there. */
export function nvm(home = HOME) {
  const at = path.join(home, '.nvm'),
    all = list(path.join(at, 'versions/node'))
      .filter(v => /^v\d/.test(v))
      .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
  let want = '';
  try {
    want = read(path.join(at, 'alias/default')).trim().replace(/^v/, '');
  } catch {} // no default was ever set
  const v = (/^\d/.test(want) && all.find(v => v === `v${want}` || v.startsWith(`v${want}.`))) || all[0];
  return v ? path.join(at, 'versions/node', v, 'bin') : '';
}
/** What is worth looking in on this Mac or Linux and not on the path yet. It goes at the end, so nothing is found in another place than before. */
export const beside = (now, home = HOME) => {
  const dirs = [nvm(home), ...MAYBE.map(d => d.replace(/^~/, home))].filter(d => d && existsSync(d));
  return [...new Set([...PUT.map(d => path.join(home, d)), ...dirs])].filter(d => !now.includes(d));
};
export async function refresh() {
  if (!WIN) {
    const now = (process.env.PATH ?? '').split(':');
    process.env.PATH = [...now, ...beside(now)].join(':');
    return;
  }
  extra = (
    await Promise.all([
      registry('HKCU\\Environment'),
      registry('HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'),
    ])
  )
    .flatMap(v => expand(v).split(';'))
    .map(s => s.trim())
    .filter(Boolean);
  process.env.PATH = more(process.env.PATH, extra);
}
/** A path with the folders it does not have yet, so whatever is started from here finds a program that was installed after Huddl. */
export const more = (now = '', dirs = []) => {
  const plain = d =>
      d
        .trim()
        .replace(/^"|"$/g, '')
        .replace(/[\\/]+$/, '')
        .toLowerCase(),
    has = new Set(now.split(';').map(plain));
  return [now, ...dirs.filter(d => plain(d) && !has.has(plain(d)) && has.add(plain(d)))].filter(Boolean).join(';');
};
// Asked again before something is run, but not each time.
let asked = 0;
export const upToDate = async () => {
  if (!WIN || Date.now() - asked < 30_000) return;
  asked = Date.now();
  await refresh();
};

const isFile = f => existsSync(f),
  read = f => readFileSync(f, 'utf8'),
  list = d => {
    try {
      return readdirSync(d);
    } catch {
      return [];
    }
  };
// Where the official installers put things, in case the path does not say so yet.
const known = (env, p = path.win32) => {
  const user = env.USERPROFILE ?? HOME,
    local = env.LOCALAPPDATA ?? p.join(user, 'AppData/Local');
  return {
    claude: [p.join(user, '.local/bin')],
    codex: [p.join(local, 'Programs/OpenAI/Codex/bin')],
    kimi: [p.join(user, '.kimi-code/bin')],
    opencode: [p.join(local, 'Huddl/tools/opencode'), p.join(user, '.opencode/bin')],
    agy: [p.join(local, 'agy/bin')],
    devin: [p.join(local, 'devin/cli/bin')],
    droid: [p.join(user, 'bin')],
    grok: [p.join(user, '.grok/bin')],
    omp: [p.join(local, 'omp')],
    amp: [p.join(user, '.amp/bin')],
    'kiro-cli': [p.join(env.ProgramFiles ?? 'C:/Program Files', 'Kiro-Cli')],
    // npm, winget, scoop, uv, bun, volta, pnpm and mise.
    all: [
      p.join(env.APPDATA ?? p.join(user, 'AppData/Roaming'), 'npm'),
      p.join(local, 'Microsoft/WinGet/Links'),
      p.join(user, 'scoop/shims'),
      p.join(user, '.local/bin'),
      p.join(user, '.bun/bin'),
      p.join(local, 'Volta/bin'),
      p.join(local, 'pnpm'),
      p.join(local, 'mise/shims'),
    ],
  };
};
// Returns what to start and with which first arguments. Never a .cmd file: those go through a shell that breaks long or quoted text, so the real program behind it is used.
export function locate(
  cmd,
  {
    env = process.env,
    dirs = [],
    has = isFile,
    text = read,
    names = list,
    node = process.execPath,
    p = path.win32,
  } = {},
) {
  if (/cursor-agent|^agent$/.test(cmd)) {
    const at = p.join(env.LOCALAPPDATA ?? '', 'cursor-agent/versions'),
      v = names(at)
        .filter(n => /^\d{4}\.\d/.test(n))
        .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
        .reverse()
        .find(n => has(p.join(at, n, 'index.js')) && has(p.join(at, n, 'node.exe')));
    if (v) return { file: p.join(at, v, 'node.exe'), args: [p.join(at, v, 'index.js')] };
  }
  const k = known(env, p);
  let all = [...(k[cmd] ?? []), ...(env.PATH ?? env.Path ?? '').split(';'), ...dirs, ...k.all];
  // A whole path, as somebody gives it for an agent of their own.
  if (p.isAbsolute(cmd)) {
    all = [p.dirname(cmd)];
    cmd = p.basename(cmd).replace(/\.(exe|cmd|bat|ps1)$/i, '');
  }
  all = all.map(d => d.trim().replace(/^"|"$/g, '')).filter(Boolean);
  for (const d of all) {
    const exe = p.join(d, `${cmd}.exe`);
    if (has(exe)) return { file: exe, args: [] };
    const shim = p.join(d, `${cmd}.cmd`);
    if (!has(shim)) continue;
    // npm's own (npx) keep the program in a variable first: SET "NPX_CLI_JS=%~dp0\node_modules\...".
    const to = [...text(shim).matchAll(/["=]%(?:~dp0|dp0%)\\?([^"%]+)"/gi)]
      .map(m => m[1])
      .filter(x => !/node\.exe$/i.test(x))
      .at(-1);
    if (!to) continue;
    const real = p.join(d, to);
    if (/\.exe$/i.test(real)) return { file: real, args: [] };
    const own = p.join(d, 'node.exe');
    return { file: has(own) ? own : node, args: [real], node: true };
  }
  return null;
}
const onMac = cmd =>
  path.isAbsolute(cmd) ? existsSync(cmd) : (process.env.PATH ?? '').split(':').some(d => existsSync(path.join(d, cmd)));
export const has = cmd => (WIN ? !!locate(cmd, { dirs: extra }) : onMac(cmd));
const real = cmd => {
  if (!WIN || /\.exe$/i.test(cmd)) return { file: cmd, args: [] };
  return locate(cmd, { dirs: extra }) ?? { file: cmd, args: [] };
};
const envOf = (r, env = process.env) =>
  r.node && inApp && r.file === process.execPath ? { ...env, [AS_NODE]: '1' } : env;

/* ---------- starting and ending ---------- */
// What agents set going, and everything it starts in turn, gives way to the person at the computer when there is not enough for all.
// With time to spare it runs just as fast.
export const yields = (child, by) => {
  try {
    if (child?.pid) os.setPriority(child.pid, by);
  } catch {} // it is gone already
  return child;
};
export const ENGINE = 4,
  WORK = 10;
/** On Windows: what Huddl started, and in which folder. Nothing else there tells that later. */
export const startedIn = new Map();
export const keepPlace = (child, cwd) => {
  if (!WIN || !child?.pid || !cwd) return child;
  startedIn.delete(child.pid);
  startedIn.set(child.pid, String(cwd));
  if (startedIn.size > 400) startedIn.delete(startedIn.keys().next().value);
  return child;
};
export const start = (cmd, args, o = {}) => {
  const r = real(cmd);
  return keepPlace(spawn(r.file, [...r.args, ...args], { windowsHide: true, ...o, env: envOf(r, o.env) }), o.cwd);
};
/** Starts a file of ours with the Node this runs on: in the Windows app that is the app itself. */
export const startOwn = (file, args = []) =>
  spawn(process.execPath, [file, ...args], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'ignore'],
    env: inApp ? { ...process.env, [AS_NODE]: '1' } : process.env,
  });
/** The same, for somebody else to start: an agent that starts the tools it is given by itself. */
export const ownNode = () => ({ command: process.execPath, env: inApp ? { [AS_NODE]: '1' } : {} });
export const run = (cmd, args, o = {}) =>
  new Promise((ok, no) => {
    const r = real(cmd),
      c = execFile(
        r.file,
        [...r.args, ...args],
        { windowsHide: true, ...o, env: envOf(r, o.env) },
        (e, stdout, stderr) => (e ? no(Object.assign(e, { stdout, stderr })) : ok({ stdout, stderr })),
      );
    c.stdin?.end();
  });
// On Windows ending a program leaves everything it started running, so the whole tree goes.
// Everything this process started, and what those started: some tools leave servers running that nobody would ever stop again.
export const below = pid => {
  if (WIN) return [];
  let l;
  try {
    l = execFileSync('/bin/ps', ['-axo', 'pid=,ppid='], { encoding: 'utf8' })
      .trim()
      .split('\n')
      .map(x => x.trim().split(/\s+/).map(Number));
  } catch {
    return [];
  }
  const out = [],
    at = [pid];
  for (let p; (p = at.pop()); )
    for (const [c, up] of l)
      if (up === p) {
        out.push(c);
        at.push(c);
      }
  return out;
};
export const end = (child, signal = 'SIGTERM') => {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (WIN) execFile('taskkill.exe', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {});
  else child.kill(signal);
};
// Is something still running that a model started in there: a server, a test, a build. Models start those through a shell.
// A tool that was fetched to be started (npx) runs in a shell too, and is not work. Where nobody can tell, the answer is yes.
const SHELL = /^-?(sh|bash|zsh|fish|dash|ksh|pwsh|((sh|bash|pwsh|powershell|cmd)\.exe))$/i,
  FETCHED = /\b(npm exec|npx|pnpm dlx|pnpx|bunx|uvx)\b/;
export const working = async pid => {
  try {
    if (WIN) return works(pid, await tasks());
    const l = (await run('/bin/ps', ['-axo', 'pid=,ppid=,command='], { maxBuffer: 2 ** 26 })).stdout
      .split('\n')
      .map(x => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(x))
      .filter(Boolean)
      .map(([, id, up, does]) => ({ id: +id, up: +up, does, name: path.basename(does.split(' ')[0]) }));
    return works(pid, l);
  } catch {
    return true;
  }
};
/** The same, told from a list of what runs: `{ id, up, name, does }`. */
export function works(pid, list) {
  const under = new Map();
  for (const p of list) if (p.id !== p.up) under.set(p.up, [...(under.get(p.up) ?? []), p]);
  const at = [{ id: pid, does: '' }],
    seen = new Set();
  for (let p; (p = at.pop()); )
    for (const c of under.get(p.id) ?? []) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      // On Windows the shell that fetches a tool says so itself: cmd /c npx.
      if (SHELL.test(c.name) && !FETCHED.test(`${p.does} ${/^cmd\b/i.test(c.name) ? c.does : ''}`)) return true;
      at.push(c);
    }
  return false;
}
/** Everything that runs on a Windows PC. It takes about a second, so it is asked seldom. */
export const tasks = async () => {
  const { stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', TASKS], {
    env: plainEnv(),
    maxBuffer: 2 ** 26,
    timeout: 20_000,
  });
  return tasksIn(stdout);
};
const TASKS =
  "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-CimInstance Win32_Process | ForEach-Object { \"$($_.ProcessId)|$($_.ParentProcessId)|$($_.Name)|$($_.CommandLine -replace '\\s+',' ')\" }";
export const tasksIn = text =>
  text
    .split(/\r?\n/)
    .map(l => /^(\d+)\|(\d+)\|([^|]*)\|(.*)$/.exec(l))
    .filter(Boolean)
    .map(([, id, up, name, does]) => ({ id: +id, up: +up, name, does }));
// The newer PowerShell where somebody has it: it knows && and ||, which models like to write. Windows' own does not.
let seven = null;
export const newer = () => (seven ??= WIN ? (locate('pwsh', { dirs: extra })?.file ?? '') : '');
/** What a model has to know about the shell its command goes to. */
export const shellNote = (win = WIN, has7 = !!newer()) =>
  win && !has7
    ? ' It is Windows PowerShell 5.1: put ; between two commands, or if ($?) { } around the second. It does not know && and ||.'
    : '';
// PowerShell ends well as long as it ran at all. So the code of the last program counts, and where there was none, whether the last command worked.
export const powershell = (command, file = 'powershell.exe') => [
  file,
  [
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy',
    'Bypass',
    '-Command',
    `$ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; $OutputEncoding=[Text.Encoding]::UTF8; $LASTEXITCODE=$null\n${command}\n$huddlWell=$?; if ($LASTEXITCODE) { exit $LASTEXITCODE }; if ($null -eq $LASTEXITCODE -and -not $huddlWell) { exit 1 }`,
  ],
];
// Started from PowerShell 7, Windows' own PowerShell would look for its modules in the wrong place and find none.
export const plainEnv = (env = process.env) =>
  Object.fromEntries(Object.entries(env).filter(([k]) => !/^psmodulepath$/i.test(k)));
// A command a model asked for, in the shell people have there.
export const shell = command =>
  WIN
    ? powershell(command, newer() || 'powershell.exe')
    : LINUX
      ? ['/bin/bash', ['--noprofile', '--norc', '-c', command]]
      : ['/bin/zsh', ['-f', '-c', command]];
// A web page, in the browser the user has chosen. It has to be one address that was checked before.
export const browse = url =>
  run(WIN ? 'rundll32.exe' : LINUX ? 'xdg-open' : '/usr/bin/open', WIN ? ['url.dll,FileProtocolHandler', url] : [url]);

/* ---------- words ---------- */
const PC = [
  [/\b(this|your|user's|users'|the) Mac\b/g, '$1 PC'],
  [/Match Mac\b/g, 'Match Windows'],
  [/'Mac'/g, "'PC'"],
  [/Show in Finder/g, 'Show in File Explorer'],
  [/the Dock icon/g, 'the taskbar icon'],
  [/exact zsh command/g, 'exact PowerShell command'],
  [/shell command on/g, 'PowerShell command on'],
  [/⇧⌥⌘ ?/g, 'Ctrl+Alt+Shift+'],
  [/⌥⌘ ?/g, 'Ctrl+Alt+'],
  [/⇧⌘↩/g, 'Ctrl+Shift+Enter'],
  [/⇧⌘ ?/g, 'Ctrl+Shift+'],
  [/⌘(?=[\w.,\\])/g, 'Ctrl+'],
  [/⇧↩/g, 'Shift+Enter'],
];
export const toPC = s => PC.reduce((t, [a, b]) => t.replace(a, b), s);
const toLinux = s => s.replace(/exact zsh command/g, 'exact bash command');
export const words = WIN || process.env.HUDDL_AS_PC ? toPC : LINUX ? toLinux : s => s;
/** A path as people read it, with ~ for the home folder. */
export const shortPath = p => (p === HOME ? '~' : p.startsWith(HOME + path.sep) ? `~${p.slice(HOME.length)}` : p);
/** Where a path that somebody wrote is. Without one it is the home folder. */
export const placeOf = p => path.resolve(HOME, String(p ?? '').replace(/^~(?=[\\/]|$)/, HOME));
