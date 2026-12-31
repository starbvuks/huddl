// What is different on Windows and Linux, all in one place: where things live, how programs are found, started and ended, and what we call the machine.
import os from 'node:os';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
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
export async function refresh() {
  if (!WIN) {
    const now = (process.env.PATH ?? '').split(':');
    process.env.PATH = [...now, ...PUT.map(d => path.join(HOME, d)).filter(d => !now.includes(d))].join(':');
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
}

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
    all: [p.join(env.APPDATA ?? p.join(user, 'AppData/Roaming'), 'npm')],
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
  const k = known(env, p),
    all = [...(k[cmd] ?? []), ...(env.PATH ?? env.Path ?? '').split(';'), ...dirs, ...k.all]
      .map(d => d.trim().replace(/^"|"$/g, ''))
      .filter(Boolean);
  for (const d of all) {
    const exe = p.join(d, `${cmd}.exe`);
    if (has(exe)) return { file: exe, args: [] };
    const shim = p.join(d, `${cmd}.cmd`);
    if (!has(shim)) continue;
    const to = [...text(shim).matchAll(/"%(?:~dp0|dp0%)\\?([^"%]+)"/gi)]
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
const onMac = cmd => (process.env.PATH ?? '').split(':').some(d => existsSync(path.join(d, cmd)));
export const has = cmd => (WIN ? !!locate(cmd, { dirs: extra }) : onMac(cmd));
const real = cmd => {
  if (!WIN || path.isAbsolute(cmd) || /\.exe$/i.test(cmd)) return { file: cmd, args: [] };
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
export const start = (cmd, args, o = {}) => {
  const r = real(cmd);
  return spawn(r.file, [...r.args, ...args], { windowsHide: true, ...o, env: envOf(r, o.env) });
};
/** Starts a file of ours with the Node this runs on: in the Windows app that is the app itself. */
export const startOwn = (file, args = []) =>
  spawn(process.execPath, [file, ...args], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'ignore'],
    env: inApp ? { ...process.env, [AS_NODE]: '1' } : process.env,
  });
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
const SHELL = /^-?(sh|bash|zsh|fish|dash|ksh|pwsh)$/,
  FETCHED = /\b(npm exec|npx|pnpm dlx|pnpx|bunx|uvx)\b/;
export const working = async pid => {
  if (WIN) return true;
  try {
    const l = (await run('/bin/ps', ['-axo', 'pid=,ppid=,command='], { maxBuffer: 2 ** 26 })).stdout
      .split('\n')
      .map(x => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(x))
      .filter(Boolean)
      .map(([, id, up, does]) => ({ id: +id, up: +up, does }));
    const under = new Map();
    for (const p of l) under.set(p.up, [...(under.get(p.up) ?? []), p]);
    const at = [{ id: pid, does: '' }];
    for (let p; (p = at.pop()); )
      for (const c of under.get(p.id) ?? []) {
        if (SHELL.test(path.basename(c.does.split(' ')[0])) && !FETCHED.test(p.does)) return true;
        at.push(c);
      }
    return false;
  } catch {
    return true;
  }
};
// A command a model asked for, in the shell people have there.
export const shell = command =>
  WIN
    ? [
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-Command',
          `$ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; $OutputEncoding=[Text.Encoding]::UTF8\n${command}\nif ($LASTEXITCODE) { exit $LASTEXITCODE }`,
        ],
      ]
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
