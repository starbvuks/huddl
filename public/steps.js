// The steps of a piece of work, in the words of a person. Used by the page and by the server, so a count is said the same way everywhere.
const PICTURE = /\.(png|jpe?g|gif|webp|avif|heic|svg|bmp)$/i;
// What they opened with their own tools: a file, a picture, a page, a search, know-how, the canvas.
export const kindOfLook = o =>
  o.startsWith('? ')
    ? 'search'
    : /^https?:/.test(o)
      ? 'page'
      : o.startsWith('skill ')
        ? 'skill'
        : o.startsWith('canvas')
          ? 'canvas'
          : PICTURE.test(o)
            ? 'see'
            : 'read';
export const wordsOfLook = o => {
  const k = kindOfLook(o);
  return k === 'search'
    ? o.slice(2)
    : k === 'page'
      ? o.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')
      : k === 'skill'
        ? o.slice(6)
        : k === 'canvas'
          ? o === 'canvas'
            ? 'the canvas'
            : `“${o.slice(7)}” on the canvas`
          : o.split(/[\\/]/).pop() || o;
};
// What people do to each other here (open a room, choose a name, keep a fact) is not a step of the work.
export const SOCIAL = ['room', 'self', 'seat', 'saved', 'memory', 'taught', 'person'];
const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
// In the order that says most: what is different now, then what was tried, then what was looked at.
/** @type {[string, (count: number) => string][]} */
const SAYS = [
  ['file', k => `changed ${n(k, 'file', 'files')}`],
  ['picture', k => `made ${n(k, 'picture', 'pictures')}`],
  ['helper', k => `had ${n(k, 'helper', 'helpers')} on it`],
  ['run', k => `ran ${n(k, 'command', 'commands')}`],
  ['check', k => `ran ${n(k, 'check', 'checks')}`],
  ['browser', k => (k === 1 ? 'used the browser' : `used the browser ${k} times`)],
  ['mac', k => (k === 1 ? 'used your Mac' : `used your Mac ${k} times`)],
  ['device', k => (k === 1 ? 'tried it on a device' : `tried it on a device ${k} times`)],
  ['canvas', () => 'drew on the canvas'],
  ['read', k => `read ${n(k, 'file', 'files')}`],
  ['page', k => `opened ${n(k, 'page', 'pages')}`],
  ['see', k => `looked at ${n(k, 'picture', 'pictures')}`],
  ['search', k => (k === 1 ? 'searched once' : `searched ${k} times`)],
  ['past', () => 'looked through past chats'],
  ['skill', k => `used ${n(k, 'skill', 'skills')}`],
  ['tool', k => `used ${n(k, 'tool', 'tools')}`],
];
export const time = ms => {
  const s = Math.round(ms / 1000),
    m = Math.round(s / 60);
  return s < 1
    ? ''
    : s < 60
      ? `${s} s`
      : m < 60
        ? `${m} min`
        : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
};
// How long something is going on, second by second. Whoever shows one keeps it moving (chat.js).
export const passed = ms => {
    const s = Math.round(ms / 1000);
    return s < 3 ? '' : s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${s % 60} s` : time(ms);
  },
  since = at => {
    run();
    return `<span data-since="${at}">${passed(Date.now() - at)}</span>`;
  };
// The seconds count on only while there are any to be seen.
let clock;
const run = () => {
    if (typeof document !== 'undefined' && !document.hidden) clock ||= setInterval(count, 1000);
  },
  count = () => {
    const all = /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-since]'));
    if (!all.length || document.hidden) {
      clearInterval(clock);
      clock = undefined;
    }
    for (const e of all) {
      const s = passed(Date.now() - +e.dataset.since);
      if (e.textContent !== s) e.textContent = s;
    }
  };
if (typeof document !== 'undefined')
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) run();
  });
// "Changed 4 files, ran 6 commands, 3 min"
export function sentence(sum, ms = 0, most = 2) {
  const all = SAYS.filter(([k]) => sum[k]).map(([k, f]) => f(sum[k])),
    some = all.slice(0, most),
    rest = all.length - some.length,
    text = [...some, ...(ms ? [time(ms)] : [])].filter(Boolean).join(', ') || 'worked on it';
  return { text: text[0].toUpperCase() + text.slice(1), more: rest ? all.slice(most).join(', ') : '' };
}
// The same as a small story, in the order it happens, with only what says most: "Read 10 files, changed 3, ran 34 checks, 4 min"
const MATTERS = [
    'file',
    'check',
    'picture',
    'run',
    'browser',
    'device',
    'mac',
    'read',
    'page',
    'search',
    'see',
    'canvas',
    'tool',
    'past',
    'skill',
  ],
  RUNS = [
    'search',
    'page',
    'read',
    'see',
    'past',
    'skill',
    'canvas',
    'file',
    'picture',
    'run',
    'check',
    'browser',
    'device',
    'mac',
    'tool',
  ],
  SAY = Object.fromEntries(SAYS);
export function story(sum, ms = 0, most = 3) {
  const top = MATTERS.filter(k => sum[k]).slice(0, most),
    out = [];
  for (const k of RUNS.filter(k => top.includes(k))) {
    const v = sum[k];
    if (k === 'check') {
      if (top.includes('run')) out.push(`${out.pop()} and ${n(v, 'check', 'checks')}`);
      else out.push(`ran ${n(v, 'check', 'checks')}`);
    } else out.push(k === 'file' && out.at(-1)?.startsWith('read ') ? `changed ${v}` : SAY[k](v));
  }
  if (ms && time(ms)) out.push(time(ms));
  const text = out.join(', ') || 'worked on it';
  return text[0].toUpperCase() + text.slice(1);
}
// What a folded row shows: why, in their own words, or the command without its long paths and settings. Opened, and whenever they ask for a yes, it is all there.
export const brief = s => {
  const t = String(s)
    .replace(/^\/bin\/(?:z|ba)?sh -l?c\s+['"]?/, '')
    .replace(
      /^["']?(?:[A-Za-z]:\\[^"']*?\\)?(?:powershell|pwsh)(?:\.exe)?["']?\s+(?:-(?!c)\w+\s+(?:Bypass\s+)?)*-c(?:ommand)?\s+['"]?/i,
      '',
    )
    .replace(
      /^(?:(?:cd|Set-Location|pushd)\s+(?:\/d\s+|-(?:Literal)?Path\s+)?(?:'[^']*'|"[^"]*"|\S+?)\s*(?:&&|;)\s*|\$env:\w+\s*=\s*(?:'[^']*'|"[^"]*"|[^\s;]*)\s*;\s*|[A-Za-z_]\w*=(?:'[^']*'|"[^"]*"|[^\s;]*)\s*;?\s*)+/i,
      '',
    )
    .replace(/(?<![\w.@+~-])(?:~|\/[\w.@~-]+)(?:\/[\w.@+~-]+){2,}/g, p => p.split('/').slice(-1)[0])
    .replace(/(?<!\w)[A-Za-z]:(?:\\[\w.@+~-]+){3,}/g, p => p.split('\\').at(-1) ?? p);
  return t.trim() || s;
};
