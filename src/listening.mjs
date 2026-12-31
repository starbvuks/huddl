// On a Windows PC the system tells which program answers at a port, but not which folder it was started in. That shows in
// the commands: its own, or one of those above it, up to the one Huddl started itself.
import { startedIn, tasks } from './platform.mjs';

/** What `netstat -ano` says: port to process, for what can be reached on this computer. The word for the state is in the language of Windows, so the other side tells it. */
export function portsIn(text) {
  const by = new Map();
  for (const l of text.split(/\r?\n/)) {
    const m = /^\s*TCP\s+(\S+):(\d+)\s+(?:0\.0\.0\.0|\[::\]):0\s+.*?(\d+)\s*$/.exec(l);
    if (m && /^(0\.0\.0\.0|127\.[\d.]+|\[::1?\])$/.test(m[1])) by.set(+m[2], +m[3]);
  }
  return by;
}
const flat = s =>
  s
    .replaceAll('/', '\\')
    .replace(/\\{2,}/g, '\\')
    .toLowerCase();
/** The folder a command names, if it lies in `dir`: the package whose tools it runs, or `dir` itself. */
export function named(command, dir) {
  const c = flat(command),
    d = flat(dir).replace(/\\$/, '');
  for (let i = c.indexOf(d); d && i >= 0; i = c.indexOf(d, i + 1)) {
    const rest = c.slice(i + d.length);
    if (/[^\s"'=(;,]/.test(c[i - 1] ?? ' ') || !/^($|["'\\;&|)]|\s+($|[-&|;"']))/.test(rest)) continue;
    const pack = /^\\([^"':*?|<>]+?)\\node_modules\\/.exec(rest)?.[1];
    if (!pack || /(^|\\)(node_modules|\.\.?)(\\|$)/.test(pack)) return dir;
    // As it is written in the command, not in small letters.
    const as = command.replaceAll('/', '\\').replace(/\\{2,}/g, '\\');
    return `${dir.replace(/\\$/, '')}\\${as.slice(i + d.length + 1, i + d.length + 1 + pack.length)}`;
  }
  return '';
}
const under = (dir, p) => {
  const d = flat(dir).replace(/\\$/, ''),
    x = flat(p);
  return x === d || x.startsWith(`${d}\\`);
};
/** Where a program runs, seen from these folders. `started`: what Huddl started, and where. */
export function homeOf(pid, list, dirs, started = startedIn, own = process.pid) {
  const near = [...dirs].sort((a, b) => b.length - a.length),
    by = new Map(list.map(p => [p.id, p])),
    seen = new Set();
  for (let at = pid; at && at !== own && !seen.has(at); ) {
    seen.add(at);
    const p = by.get(at);
    for (const d of near) {
      const h = p && named(p.does, d);
      if (h) return h;
    }
    const cwd = started.get(at);
    if (cwd && near.some(d => under(d, cwd))) return cwd;
    at = p?.up;
  }
  return '';
}
// Asking what runs takes a second. The list is good for as long as nothing new answers.
let last = null;
const AGE = 120_000;
export async function homesOf(pids, dirs, ask = tasks) {
  if (!pids.length || !dirs.length) return new Map();
  if (!last || Date.now() - last.at > AGE || pids.some(p => !last.pids.has(p))) {
    const got = ask().catch(() => []);
    last = { at: Date.now(), pids: new Set(pids), list: got };
  }
  const list = await last.list;
  return new Map(pids.map(p => [p, homeOf(p, list, dirs)]));
}
// Only what serves a project. An editor somebody has open in there is theirs.
const SERVES = /^(node|bun|deno|pythonw?|py|php|ruby|dotnet|java|go|cargo|esbuild|caddy|hugo)(\.exe)?$/i;
/** What was left behind in a folder: it serves, and nothing that started it is there any more. */
export const leftIn = (dir, list, started = startedIn, own = process.pid) => {
  const there = new Set(list.map(p => p.id));
  return list
    .filter(p => p.id !== own && !there.has(p.up) && SERVES.test(p.name) && homeOf(p.id, list, [dir], started, own))
    .map(p => p.id);
};
