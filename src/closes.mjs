// The one kind of command nobody may run here, however open the thread is: one that would close everything the user has open.
// It has happened. "pkill -f server -u me" reads its last words as more names on a Mac, one of them a single letter, and every app was gone, the Finder too.
// So a name is not judged by how it looks. It is tried first with pgrep, which finds the same processes and does nothing to them.
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { HOME, WIN } from './platform.mjs';

const APPS = 3; // so many different apps at once are no longer one thing somebody wanted to stop
const BEFORE = /^(sudo|doas|nohup|env|time|command|exec|builtin|then|do|else|if|while|until|!|setsid|nice)$/;
const SHELL = /^((ba|z|da|k)?sh|pwsh|powershell|cmd)$/;
const SHOWS = new Set(['Finder', 'Dock', 'SystemUIServer', 'loginwindow', 'WindowServer']);

const ran = (file, args) =>
  new Promise(ok =>
    execFile(file, args, { timeout: 4000, maxBuffer: 4e6, windowsHide: true }, (_e, out) => ok(String(out ?? ''))),
  );

// What is only written into a file is no command, unless a shell reads it.
const spoken = text =>
  text.replace(/^([^\n]*)<<-?\s*(['"]?)(\w+)\2([^\n]*)\n([\s\S]*?)\n\s*\3(?=\s|$)/gm, (all, a, _q, _w, b) =>
    /(^|[\s;|&/])(ba|z|da|k)?sh\b/.test(`${a} ${b}`) ? all : `${a} ${b}`,
  );

/** A line of a shell as the single commands in it, each as its words. What stands in $( ) or backticks counts as commands of its own, and as "$()" in the word it is part of. */
export function commands(text, win = WIN) {
  const out = [],
    s = spoken(String(text));
  let words = [],
    word = null,
    piped = false;
  const add = c => {
      word = (word ?? '') + c;
    },
    endWord = () => {
      if (word !== null) words.push(word);
      word = null;
    },
    endAll = pipe => {
      endWord();
      if (words.length) out.push({ words, piped });
      piped = pipe && words.length > 0;
      words = [];
    },
    inner = i => {
      let deep = 1,
        k = i;
      for (; k < s.length && deep; k++) deep += s[k] === '(' ? 1 : s[k] === ')' ? -1 : 0;
      out.push(...commands(s.slice(i, k - 1), win).map(c => ({ ...c, inside: true })));
      add('$()');
      return k - 1;
    },
    tick = i => {
      const k = s.indexOf('`', i);
      if (k < 0) return s.length;
      out.push(...commands(s.slice(i, k), win).map(c => ({ ...c, inside: true })));
      add('$()');
      return k;
    };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "'") {
      const k = s.indexOf("'", i + 1);
      add(s.slice(i + 1, k < 0 ? s.length : k));
      if (k < 0) break;
      i = k;
    } else if (c === '"') {
      add('');
      for (i++; i < s.length && s[i] !== '"'; i++) {
        if (s[i] === '\\' && !win) add(s[++i] ?? '');
        else if (s[i] === '$' && s[i + 1] === '(') i = inner(i + 2);
        else if (s[i] === '`' && !win) i = tick(i + 1);
        else add(s[i]);
      }
    } else if (c === '\\' && !win) {
      if (s[++i] !== '\n') add(s[i] ?? '');
    } else if (c === '$' && s[i + 1] === '(') i = inner(i + 2);
    else if (c === '`' && !win) i = tick(i + 1);
    else if (c === '#' && word === null) {
      while (i < s.length && s[i] !== '\n') i++;
      endAll(false);
    } else if (/[;&\n(){}]/.test(c)) endAll(false);
    else if (c === '|') {
      if (s[i + 1] === '|') {
        i++;
        endAll(false);
      } else endAll(true);
    } else if (/\s/.test(c)) endWord();
    else add(c);
  }
  endAll(false);
  return out;
}

const MAIN = /\/([^/]+?)\.app\//;
// Whom pkill would reach, by asking pgrep the same.
async function reached(args) {
  const pids = (await ran('pgrep', args)).match(/^\d+/gm) ?? [];
  if (!pids.length) return { own: false, apps: [] };
  const list = await ran('ps', ['-o', 'pid=,comm=', '-p', pids.join(',')]),
    apps = new Set();
  for (const l of list.split('\n')) {
    const app = MAIN.exec(l)?.[1] ?? (SHOWS.has(path.basename(l.trim())) ? path.basename(l.trim()) : null);
    if (app) apps.add(app);
  }
  // Without apps to count, as on Linux: a name that fits nearly everything that runs.
  const names = new Set(list.split('\n').map(l => l.trim().replace(/^\d+\s+/, ''))).size;
  return { own: pids.includes(String(process.pid)), apps: [...apps], names };
}

const SIGNAL = /^-(\d+|(SIG)?(HUP|INT|QUIT|KILL|TERM|STOP|CONT|USR1|USR2|ABRT))$/i,
  VALUE = /^-[a-zA-Z]*[FGPUgtu]$/;
async function pkill(args, look) {
  const how = [],
    names = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (SIGNAL.test(a) || /^--signal=/.test(a) || /^\d*>/.test(a)) continue;
    if (a === '--signal' || a === '-s') i++;
    else if (names.length)
      how.push(a); // on a Mac everything after the first name is one more name
    else if (VALUE.test(a)) how.push(a, args[++i] ?? '');
    else {
      if (!a.startsWith('-')) names.push(a);
      how.push(a);
    }
  }
  if (!names.length) return how.length ? 'it names no program, only whose or which kind' : '';
  if (names.some(n => /^(\$\w+|\$\{[^}]*\}|\$\(\))$/.test(n)))
    return 'the name is only known when it runs, and an empty one fits every program';
  if (how.some(a => /\$/.test(a.replaceAll('$USER', '')))) return '';
  const r = await look(how.map(a => a.replaceAll('$USER', process.env.USER ?? '')));
  if (r.apps.length >= APPS)
    return `it would close ${r.apps.length} apps at once, among them ${r.apps.slice(0, 3).join(', ')}`;
  if (!r.apps.length && r.names > 25) return `it fits ${r.names} different programs`;
  return r.own ? 'it would close Huddl, and with it everybody here' : '';
}

const every = {
  shutdown: () => 'it turns the computer off',
  reboot: () => 'it restarts the computer',
  halt: () => 'it turns the computer off',
  poweroff: () => 'it turns the computer off',
  logoff: () => 'it logs the user out',
  'stop-computer': () => 'it turns the computer off',
  'restart-computer': () => 'it restarts the computer',
  pkill: pkill,
  killall: async (args, look) => {
    const names = args.filter((a, i) => !a.startsWith('-') && !VALUE.test(args[i - 1] ?? ''));
    if (args.some(a => /^-\w*m/.test(a) && !SIGNAL.test(a))) return pkill(names, look);
    if (!names.length) return args.some(a => /^-\w*u/.test(a)) ? 'it closes everything of the user' : '';
    for (const n of names)
      if (!/\$/.test(n) && (await look(['-x', n])).own) return 'it would close Huddl, and with it everybody here';
    return '';
  },
  kill: args => (args.length > 1 && args.at(-1) === '-1' ? 'for this -1 is every process there is' : ''),
  launchctl: args =>
    args[0] === 'reboot' || (args[0] === 'bootout' && args.length === 2 && /^(gui|user|login)\/[^/]+$/.test(args[1]))
      ? 'it logs the user out'
      : '',
  loginctl: args => (/^(terminate|kill)-(user|session|seat)$/.test(args[0]) ? 'it logs the user out' : ''),
  systemctl: args =>
    args.some(a => /^(reboot|poweroff|halt|kexec|suspend|hibernate)$/.test(a)) ? 'it turns the computer off' : '',
  osascript: args => {
    const s = args.join('\n');
    if (/\b(shut down|restart|log out)\b/i.test(s) && /System Events|loginwindow|Finder/i.test(s))
      return 'it turns the computer off or logs the user out';
    return /\b(quit|kill)\b/i.test(s) &&
      /\b(every|each|all)\b[^\n]*\bprocess|repeat with[^\n]*process|background only/i.test(s)
      ? 'it closes one app after the other'
      : '';
  },
  taskkill: args =>
    (/^\/fi$/i.test(args.find(a => /^\/fi$/i.test(a)) ?? '') && !args.some(a => /^\/(im|pid)$/i.test(a))) ||
    args.some((a, i) => /^\/im$/i.test(args[i - 1] ?? '') && /^\*/.test(a))
      ? 'it closes everything that fits, not one program'
      : '',
  'stop-process': (args, _look, { piped, line }) =>
    args.some((a, i) => /^\*+$/.test(a) && /^-(n|name)$/i.test(args[i - 1] ?? '')) ||
    (piped && !args.some(a => /^-(id|n|name)$/i.test(a)) && all(line))
      ? 'it closes everything that runs'
      : '',
};
every.spps = every['stop-process'];

// A list of all that runs, with nothing that picks some of it.
const PICKS = /\b(grep|rg|egrep|awk|pgrep|findstr|Where-Object|where|sed|jq|Select-String|head|tail)\b|\?\s*\{/i;
const all = line =>
  /\bps\s+-?[a-z]*[aAex]|\bGet-Process\b(?!\s+(-(Name|Id)\s+)?['"\w])|\bgps\b(?!\s+['"\w-])/i.test(line) &&
  !PICKS.test(line);

/** Why this may not run, or ''. `look` finds whom a name fits. @param {string} text @param {{ cwd?: string, win?: boolean, look?: (args: string[]) => Promise<any>, deep?: number }} o */
export async function closesAll(text, { cwd = '', win = WIN, look = reached, deep = 0 } = {}) {
  if (
    !/kill|shutdown|reboot|halt|poweroff|logoff|computer|launchctl|loginctl|systemctl|osascript|stop-process|spps|\bsh\b|\.sh\b|bash|zsh/i.test(
      text,
    )
  )
    return '';
  const list = commands(text, win);
  for (const { words, piped } of list) {
    let i = 0;
    while (i < words.length && (BEFORE.test(words[i]) || /^\w+=/.test(words[i]) || (i && /^-/.test(words[i])))) i++;
    let word = words[i] ?? '',
      args = words.slice(i + 1);
    const name = () =>
      path
        .basename(word.replaceAll('\\', '/'))
        .replace(/\.exe$/i, '')
        .toLowerCase();
    if (name() === 'xargs') {
      const k = args.findIndex(a => /(^|\/)(kill|pkill)$/.test(a));
      if (k >= 0 && all(text)) return 'it closes everything that runs';
      if (k < 0 || !/pkill$/.test(args[k])) continue;
      return 'the name is only known when it runs, and an empty one fits every program';
    }
    if (name() === 'kill' && args.includes('$()') && all(text)) return 'it closes everything that runs';
    if (
      deep < 3 &&
      (SHELL.test(name()) || name() === 'eval' || name() === 'source' || word === '.' || /\.(sh|command)$/.test(word))
    ) {
      const c = args.findIndex(a => /^(-\w*c|-command|\/c)$/i.test(a)),
        file = SHELL.test(name()) || name() === 'source' || word === '.' ? args.find(a => !a.startsWith('-')) : word;
      const said =
        name() === 'eval'
          ? args.join(' ')
          : c >= 0
            ? /^(pwsh|powershell|cmd)$/.test(name())
              ? args.slice(c + 1).join(' ')
              : (args[c + 1] ?? '')
            : file && !/\$/.test(file)
              ? await readFile(path.resolve(cwd || HOME, file.replace(/^~(?=\/)/, HOME)), 'utf8').catch(() => '')
              : '';
      if (said && said.length < 200_000) {
        const why = await closesAll(said, { cwd, win, look, deep: deep + 1 });
        if (why) return why;
      }
      continue;
    }
    word = name();
    const why = Object.hasOwn(every, word) && (await every[word]?.(args, look, { piped, line: text }));
    if (why) return why;
  }
  return '';
}
/** The same as an answer to whoever wanted it. */
export const refusal = why =>
  `This was not run, and it runs in no mode: ${why}. The user wants nothing here to close what they have open. Stop only what you started yourself, by its number: keep it when you start something, or find it by its port (${WIN ? 'Get-NetTCPConnection -LocalPort 5173 -State Listen' : 'lsof -tiTCP:5173 -sTCP:LISTEN'}), look at what it is, then ${WIN ? 'Stop-Process -Id' : 'kill'} with that number.`;
