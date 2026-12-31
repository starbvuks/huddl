// What the map knows, without a page in here, so the tests can work with it. One fetch when a map opens; from then on every event that comes in anyway is put where it belongs.
import { pairOf, plain } from './heard.js';
import { SOCIAL, time } from './steps.js';
export const BEATS = 40,
  STROKES = 20,
  SLICES = 72;
export const words = (t, n = 140) => {
  const s = plain(t).replace(/\s+/g, ' ').trim();
  return s.length > n ? `${s.slice(0, n)}…` : s;
};
const saysOf = m => words(m.text) || (m.files ?? []).map(f => f.name).join(', ') || 'Shared something',
  ms = x => (typeof x === 'number' ? x : Date.parse(x) || 0);
// 1 it worked, 0 it did not, 2 it is going on, 3 it waits for the user.
export const stood = s => (!s || s === 'done' ? 1 : s === 'running' ? 2 : s === 'waiting' ? 3 : 0);
const newest = (l, b, most) => {
  let i = l.length;
  while (i && l[i - 1].t > b.t) i--;
  l.splice(i, 0, b);
  if (l.length > most) l.splice(0, l.length - most);
};

/* ---------- in words ---------- */
const DOES = {
    run: ['Running', 'Ran'],
    file: ['Changing', 'Changed'],
    picture: ['Making', 'Made'],
    browser: ['In the browser', 'Used the browser'],
    mac: ['On your Mac', 'Used your Mac'],
    device: ['On a device', 'Used a device'],
    canvas: ['Drawing on', 'Drew on'],
    read: ['Reading', 'Read'],
    page: ['Opening', 'Opened'],
    see: ['Looking at', 'Looked at'],
    search: ['Searching', 'Searched'],
    past: ['Looking through past chats', 'Looked through past chats'],
    skill: ['Using', 'Used'],
    helper: ['Has a helper on', 'Had a helper on'],
    tool: ['Using', 'Used'],
  },
  ALONE = ['browser', 'mac', 'device', 'past'];
// A command the way somebody would say it: without the folder it runs in, what is set before it, and where its output goes.
export function command(x) {
  const all = (x ?? '').replace(/\s+/g, ' ').trim();
  if (/^[A-Z][a-z]+ [a-z]/.test(all)) return all;
  let s = all;
  for (let was = ''; was !== s; ) {
    was = s;
    s = s.replace(
      /^(?:cd|export|source|\.|set|unset|mkdir|sleep|echo)(?: (?:"[^"]*"|'[^']*'|[^&;|"'])*)?(?:&&|;|\|\|)\s*|^[A-Z_][A-Z0-9_]*=(?:"[^"]*"|'[^']*'|\S*)\s+/,
      '',
    );
  }
  const [prog, ...rest] = s
      .split(/ ?(?:&&|\|\||[|;<>])/)[0]
      .replace(/ -C \S+/, '')
      .split(' '),
    name = prog
      .replace(/^["'(]+|["')]+$/g, '')
      .split(/[\\/]/)
      .pop()
      ?.replace(/\.exe$/i, ''),
    more = [];
  for (const w of rest) {
    if (more.length === 2 || !/^[\w@][\w@:.-]*$/.test(w)) break;
    more.push(w);
  }
  return [name, ...more].join(' ').slice(0, 48) || 'a command';
}
const short = b =>
  b.k === 'run'
    ? command(b.x)
    : b.k === 'file' || b.k === 'see' || b.k === 'read'
      ? b.x.split(/[\\/]/).pop() || b.x
      : b.x;
const SCRIPT = /^ctx[ _](?:execute|batch)/;
/** What somebody did last, newest first, with the same thing done several times in a row said once. */
export function strides(l, most = 2) {
  const out = [];
  for (const b of l.toReversed()) {
    const kind =
        b.k === 'say'
          ? `say ${b.id}`
          : b.k === 'tool' && SCRIPT.test(b.x)
            ? 'script'
            : b.k === 'tool'
              ? `tool ${b.x}`
              : b.k,
      last = out.at(-1);
    if (last?.kind === kind) last.l.push(b);
    else if (out.length === most) break;
    else out.push({ kind, l: [b] });
  }
  return out.map(({ kind, l }) => {
    const [b] = l,
      was = (DOES[b.k] ?? DOES.tool)[1],
      times = l.length === 1 ? '' : l.length === 2 ? ' twice' : ` ${l.length} times`,
      what = [...new Set(l.map(short))];
    return {
      id: b.id,
      said: b.k === 'say',
      x:
        b.k === 'say'
          ? b.x
          : kind === 'script'
            ? `Ran ${l.length === 1 ? 'a script' : `${l.length} scripts`}`
            : l.length === 1 && !b.s
              ? `Did not work: ${short(b)}`
              : b.k === 'run' && l.length === 1 && what[0] === b.x.trim()
                ? b.x
                : ALONE.includes(b.k)
                  ? `${was}${times}`
                  : b.k === 'tool' || what.length === 1
                    ? `${was} ${what[0]}${times}`
                    : `${was} ${what.slice(0, 3).join(', ')}${what.length > 3 ? ` and ${what.length - 3} more` : ''}`,
    };
  });
}
export const doing = b => {
  const [now] = DOES[b.k] ?? DOES.tool;
  return ALONE.includes(b.k) ? now : `${now} ${short(b)}`;
};
// The same for a hint: what it was, and under it how it went.
export function hint(b, clock) {
  const at = clock(b.t),
    [now, was] = DOES[b.k] ?? DOES.tool,
    took = b.ms >= 1000 ? `, took ${time(b.ms)}` : '';
  if (b.k === 'say') return `${b.x}\nSaid at ${at}`;
  const alone = ALONE.includes(b.k),
    code = ['run', 'search'].includes(b.k),
    x = alone
      ? b.s === 1
        ? was
        : now
      : `${code ? '`' : ''}${b.x.replace(/\s+/g, ' ')}${code && b.x.length > 90 ? '…' : ''}`,
    how =
      b.s === 3
        ? 'Waits for your yes'
        : b.s === 2
          ? `${alone ? 'Since' : `${now} since`} ${at}`
          : b.s
            ? `${alone ? 'At' : `${was} at`} ${at}${took}`
            : `Did not work, ${at}${took}`;
  return `${x}\n${how}`;
}
export function told(b, clock) {
  if (b.k === 'say') return `${b.x}, ${clock(b.t)}`;
  const [now, was] = DOES[b.k] ?? DOES.tool,
    what = ALONE.includes(b.k) ? '' : ` ${short(b)}`;
  return b.s === 3
    ? `Waits for your yes: ${b.x}`
    : b.s === 2
      ? `${now}${what}, since ${clock(b.t)}`
      : `${b.s ? was + what : `Did not work: ${short(b)}`}${b.ms >= 1000 ? `, ${time(b.ms)}` : ''}, ${clock(b.t)}`;
}
// How tall a bar is: how long a step took, how long a message is.
export const tall = b =>
  Math.round(
    b.k === 'say'
      ? 16 + 84 * Math.sqrt(Math.min(1, (b.n ?? b.x.length) / 1200))
      : 16 + 84 * Math.min(1, Math.log1p(b.ms / 1000) / 5),
  );

/* ---------- the picture ---------- */
// How many of the last words the main room keeps. A room with space shows as many as fit.
const RECENT = 9;
export const blank = id => ({
  id,
  at: null,
  you: 0,
  rooms: [],
  where: {},
  beats: {},
  talk: {},
  ever: {},
  near: {},
  jobs: {},
  live: {},
  asks: [],
  wait: [],
  bars: { now: [], all: [] },
});
// Before the first answer, and for a guest instead of it: what the open chat itself holds. `soul` names a seat, `to` says who a message speaks to.
export function local(t, soul, to, far = 400) {
  const d = blank(t.id),
    l = t.messages.slice(-far),
    last = t.messages.findLastIndex(m => m.from === 'user');
  d.you = last < 0 ? 0 : ms(t.messages[last].at);
  for (const m of l) say(d, t.id, soul(m.from), m, to(m).map(soul), true);
  d.rooms = [
    {
      id: t.id,
      title: t.title,
      made: ms(t.made),
      count: t.count ?? t.messages.length,
      last: d.rooms[0]?.last ?? null,
      recent: d.rooms[0]?.recent ?? [],
    },
  ];
  const s = [],
    n = Math.min(SLICES, Math.max(8, l.length));
  if (l.length > 1) {
    for (const [i, m] of l.entries()) {
      const k = Math.min(n - 1, Math.floor((i * n) / l.length)),
        x = (s[k] ??= { a: ms(m.at), b: ms(m.at), n: m.n, y: 0, by: {} });
      x.b = ms(m.at);
      const w = soul(m.from);
      if (w === 'user') x.y++;
      else x.by[w] = (x.by[w] ?? 0) + 1;
    }
    d.bars.all = Array.from({ length: n }, (_, i) => s[i] ?? null);
  }
  for (const v of t.live ?? []) state(d, soul(v.id), t.id, v);
  return d;
}
function count(d, by, at, n = 0) {
  for (const k of ['now', 'all']) {
    const l = (d.bars[k] ??= []);
    let s = l.at(-1);
    const some = l.filter(Boolean),
      wide = Math.max(20_000, some.length > 1 ? (some.at(-1).b - some[0].a) / some.length : 0);
    if (!s || at - s.a > wide) {
      s = { a: at, b: at, n, y: 0, by: {} };
      l.push(s);
      if (l.length > SLICES) l.shift();
    }
    s.b = Math.max(s.b, at);
    if (n && !s.n) s.n = n;
    if (by === 'user') s.y++;
    else s.by[by] = (s.by[by] ?? 0) + 1;
  }
}
const talked = (into, r, a, b) => {
  if (a === b) return;
  const k = pairOf(a, b),
    t = (into[r] ??= {});
  t[k] = (t[k] ?? 0) + 1;
};
// What is said to a few is work between them; what is said to everybody ties nobody closer than the room does.
const FEW = 3;
export function closer(into, r, by, to, at) {
  const l = to.filter(x => x !== 'user' && x !== by);
  if (by === 'user' || !l.length || l.length > FEW) return;
  for (const x of l) {
    const t = (into[r] ??= {}),
      k = pairOf(by, x);
    t[k] = [(t[k]?.[0] ?? 0) + 1 / l.length, Math.max(at, t[k]?.[1] ?? 0)];
  }
}
// Something was said. Returns whether it is news.
export function say(d, r, by, m, to, quiet) {
  const l = (d.beats[by] ??= []),
    id = `${r}#${m.n}`,
    at = ms(m.at);
  if (l.some(b => b.id === id)) return false;
  if (by === 'user') {
    d.you = at;
    d.talk = {};
    d.near = {};
    if (!quiet) d.bars.now = [];
  }
  newest(
    l,
    { id, r, t: at, ms: 0, k: 'say', x: saysOf(m), s: 1, m: m.n, n: m.text.length, to, ...(m.who ? { w: 1 } : {}) },
    BEATS,
  );
  for (const x of to) {
    talked(d.talk, r, by, x);
    talked(d.ever, r, by, x);
  }
  closer((d.near ??= {}), r, by, to, at);
  let room = d.rooms.find(x => x.id === r);
  if (!room) {
    room = { id: r, title: '', made: at, count: 0, last: null };
    d.rooms.push(room);
  }
  room.count = Math.max(room.count ?? 0, m.n);
  room.last = { n: m.n, by, at, x: saysOf(m) };
  if (!room.by)
    room.recent = [{ r, m: m.n, by, t: at, x: saysOf(m), ...(m.who ? { w: 1 } : {}) }, ...(room.recent ?? [])].slice(
      0,
      RECENT,
    );
  if (!quiet) count(d, by, at, r === d.id ? m.n : 0);
  return true;
}
// Part of a piece of work, as the thread's own history hears about it: its last few steps. Returns the ones that are new.
export function steps(d, r, by, g) {
  const l = (d.beats[by] ??= []),
    out = [];
  if (g.m) for (const b of l) if (b.g === g.id) b.m = g.m;
  for (const s of g.last ?? []) {
    if (s.undone || s.s === 'denied' || SOCIAL.includes(s.k)) {
      const i = l.findIndex(b => b.id === s.id);
      if (i >= 0) l.splice(i, 1);
      continue;
    }
    const was = l.find(b => b.id === s.id),
      now = { ms: s.ms ?? 0, s: stood(s.s), x: String(s.t).slice(0, 120) };
    if (was) {
      Object.assign(was, now);
      stroke(d, g.job, was, false);
      continue;
    }
    if (l.length === BEATS && ms(s.at) < l[0].t) continue;
    const b = {
      id: s.id,
      r,
      t: ms(s.at),
      k: s.k,
      ...now,
      ...(g.job ? { j: g.job } : {}),
      ...(g.m ? { m: g.m } : {}),
      g: g.id,
    };
    newest(l, b, BEATS);
    if (stroke(d, g.job, b, true)) {
      count(d, by, b.t);
      out.push(b);
    }
  }
  return out;
}
function stroke(d, job, b, fresh) {
  if (!job) return fresh;
  const j = (d.jobs[job] ??= { n: 0, l: [] }),
    was = j.l.find(x => x.id === b.id);
  if (was) {
    Object.assign(was, b);
    return false;
  }
  if (!fresh) return false;
  j.n++;
  newest(j.l, b, STROKES);
  return true;
}
// How one of the things they did ended: the last word on a step whose part is already closed.
export function ended(d, by, a) {
  const go = l => {
    const b = l?.find(b => b.id === a.id);
    if (b) {
      b.s = stood(a.state);
      b.ms = a.ms ?? b.ms;
    }
    return b;
  };
  const b = go(d.beats[by]);
  if (b?.j) go(d.jobs[b.j]?.l);
  if (a.undone || a.state === 'denied') {
    d.beats[by] = (d.beats[by] ?? []).filter(x => x.id !== a.id);
  }
  return !!b;
}
export function state(d, id, r, v) {
  const was = d.live[id],
    on = v.state && v.state !== 'idle';
  if (!on && !v.error) {
    if (was && was.r !== r) return false;
    delete d.live[id];
    return !!was;
  }
  if (!on && was && was.r !== r && WORKS.includes(was.state)) return false;
  d.live[id] = { r, state: v.state, since: v.since ?? null, error: v.error ? String(v.error).slice(0, 200) : null };
  return was?.state !== v.state || was?.r !== r || !!was?.error !== !!v.error;
}
export const WORKS = ['thinking', 'reading', 'writing'];

/* ---------- who is where ---------- */
// Everybody of this thread and its rooms, once each. `rooms` are the open ones, the main one first.
export function family(rooms, soul) {
  const out = new Map();
  for (const [i, t] of rooms.entries())
    for (const [k, s] of t.seats.entries()) {
      const id = soul(t, s),
        here = !s.away,
        p = out.get(id);
      if (!p) {
        if (s.away === 'left' && !rooms.slice(i + 1).some(r => r.seats.some(x => soul(r, x) === id && !x.away)))
          continue;
        out.set(id, { id, s, i: k, home: t, room: here ? t.id : null, at: here ? { t, s } : null });
      } else if (here) {
        p.room = t.id;
        p.at = { t, s };
      }
    }
  for (const p of out.values()) {
    p.room ??= rooms[0].id;
    p.at ??= { t: p.home, s: p.s };
  }
  return [...out.values()];
}
// Lines between people in one room. When nobody has spoken since the user wrote, the lines of the whole thread stay, fainter.
export function lines(d, all) {
  const some = o => Object.values(o ?? {}).some(x => Object.keys(x).length);
  const faint = !all && !some(d.talk) && some(d.ever);
  return { of: all || faint ? (d.ever ?? {}) : d.talk, faint };
}
// The bars for the time: since the user wrote, unless that is too little to see anything by.
export const strip = (d, all) =>
  !all && d.bars.now.filter(Boolean).length >= 8 ? d.bars.now : d.bars.all.some(Boolean) ? d.bars.all : d.bars.now;

/* ---------- how far a job is ---------- */
export const LEVEL = { open: 0, dropped: 0, doing: 50, paused: 50, check: 76, done: 100 };
export function stage(j, jobs, name, asked, clock) {
  if (asked) return 'Waits for you';
  const first = (j.after ?? [])
    .map(id => jobs.find(x => x.id === id))
    .find(x => x && x.state !== 'done' && x.state !== 'dropped');
  return j.state === 'open'
    ? first
      ? `After ${first.title}`
      : 'Not started'
    : j.state === 'paused'
      ? 'Paused'
      : j.state === 'check'
        ? j.checker
          ? `${name(j.checker)} checks`
          : 'Being checked'
        : j.state === 'done'
          ? `In at ${clock(ms(j.landed ?? j.at))}`
          : j.state === 'dropped'
            ? 'Left out'
            : name(j.by);
}
// Which cylinders fit: what is alive first, then what waits, then the newest that came in. They keep their order.
export function fitting(jobs, asked, room) {
  if (jobs.length <= room) return jobs;
  const rank = j => (asked(j) ? 0 : ['doing', 'check', 'paused'].includes(j.state) ? 1 : j.state === 'open' ? 2 : 3),
    late = j => ms(j.landed ?? j.at);
  const keep = new Set([...jobs].sort((a, b) => rank(a) - rank(b) || late(b) - late(a)).slice(0, room));
  return jobs.filter(j => keep.has(j));
}
