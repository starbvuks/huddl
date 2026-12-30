// What the map needs, for one family of rooms: who is where, what each of them did last, who talked to whom, what waits for the user, and how the time went.
// Worked out only when a map is open and asks for it, from what is kept anyway. Bounded per person, so a thread of any length costs the same to send.
// Only what happened: never a thought. Direct messages, side chats and private words between two of them are not part of it, unless that chat is the very one that is open.
import { soul } from './rooms.mjs';
import { slim } from './trace.mjs';
import { pairOf, plain, toWhom } from '../public/heard.js';
import { askBlocks } from '../public/asks.js';
import { closer } from '../public/mapdata.js';
export const BEATS = 40,
  SLICES = 72,
  ROWS = 160,
  STROKES = 20;
const SHUT = 8,
  PAUSE = 3 * 60_000,
  FAR = 3000,
  TOLD = 700,
  ms = x => (typeof x === 'number' ? x : Date.parse(x) || 0);
const words = (t, n = 140) => {
    const s = plain(t).replace(/\s+/g, ' ').trim();
    return s.length > n ? `${s.slice(0, n)}…` : s;
  },
  says = m => words(m.text) || (m.files ?? []).map(f => f.name).join(', ') || 'Shared something';
const who = (t, id) => (id === 'user' ? 'user' : soul(t, t.meta.seats.find(s => s.id === id) ?? { id }));
// Everything is in the order it happened, so the place of a moment is found by halving.
export const upto = (l, at, of = x => x.at) => {
  let a = 0,
    b = l.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (ms(of(l[m])) <= at) a = m + 1;
    else b = m;
  }
  return a;
};
const byNumber = l => n => {
  if (l[n - 1]?.n === n) return l[n - 1];
  let a = 0,
    b = l.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (l[m].n < n) a = m + 1;
    else b = m;
  }
  return l[a]?.n === n ? l[a] : undefined;
};

export function placesOf(rooms, t) {
  if (t.meta.side || t.meta.room?.pair) return [t];
  const all = rooms.ever(t).filter(r => !r.meta.room?.pair && !r.meta.side),
    shut = all
      .filter(r => r.meta.room && r.meta.archived)
      .sort((a, b) => shutAt(b) - shutAt(a))
      .slice(0, SHUT);
  return all.filter(r => !r.meta.room || !r.meta.archived || shut.includes(r));
}
const shutAt = r => ms(r.meta.room?.work?.done ?? r.shutAt ?? r.messages.at(-1)?.at ?? r.meta.created);

// Who each message speaks to never changes, so a long thread is read once. What the user wrote is looked at anew: who takes it is settled a moment later.
const read = new WeakMap();
function heard(t) {
  const key = t.meta.seats.map(s => s.id + s.name).join('|'),
    l = t.messages;
  let k = read.get(t);
  if (!k || k.key !== key || k.n > l.length || k.last !== l[k.n - 1]) {
    k = { key, n: 0, last: undefined, to: new WeakMap(), all: new Map(), said: new Map(), mine: [] };
    read.set(t, k);
  }
  const at = byNumber(l);
  for (; k.n < l.length; k.n++) {
    const m = l[k.n],
      w = who(t, m.from);
    k.said.set(w, (k.said.get(w) ?? 0) + 1);
    if (m.from === 'user') {
      k.mine.push(m);
      continue;
    }
    const to = toWhom(m, t.meta.seats, at);
    if (!to.length) continue;
    k.to.set(m, to);
    for (const x of to) add(k.all, t, m.from, x);
  }
  k.last = l[k.n - 1];
  return k;
}
const add = (map, t, a, b) => {
  const x = who(t, a),
    y = who(t, b);
  if (x === y) return;
  const k = pairOf(x, y);
  map.set(k, (map.get(k) ?? 0) + 1);
};
const spokenTo = (t, m) =>
  m.from === 'user' ? toWhom(m, t.meta.seats, byNumber(t.messages)) : (heard(t).to.get(m) ?? []);
function talk(t, from, till) {
  const k = heard(t),
    now = new Map(),
    l = t.messages,
    end = till === Infinity ? l.length : upto(l, till);
  const near = {};
  for (let i = upto(l, from - 1); i < end; i++) {
    const to = spokenTo(t, l[i]);
    for (const x of to) add(now, t, l[i].from, x);
    closer(
      near,
      t.id,
      who(t, l[i].from),
      to.map(x => who(t, x)),
      ms(l[i].at),
    );
  }
  if (till !== Infinity) return { now: Object.fromEntries(now), near: near[t.id] };
  const all = new Map(k.all);
  for (const m of k.mine) for (const x of spokenTo(t, m)) add(all, t, 'user', x);
  return { now: Object.fromEntries(now), near: near[t.id], all: Object.fromEntries(all) };
}

/* ---------- steps ---------- */
const hid = s => s.a && (s.a.undone || s.a.state === 'denied'),
  begins = s => ms(s.a ? (s.a.began ?? s.a.at) : s.l.at);
// A step: 1 it worked, 0 it did not, 2 it is going on, 3 it waits for the user.
const beat = (t, g, s) => {
  const x = slim(s);
  return {
    id: x.id,
    r: t.id,
    t: begins(s),
    ms: x.ms ?? 0,
    k: x.k,
    x: x.t.slice(0, 120),
    s: !s.a || s.a.state === 'done' ? 1 : s.a.state === 'running' ? 2 : s.a.state === 'waiting' ? 3 : 0,
    ...(g.job ? { j: g.job } : {}),
    ...(g.m ? { m: g.m } : {}),
    g: g.id,
  };
};
function beats(places, till) {
  const all = new Map(),
    put = (id, b) => {
      const l = all.get(id);
      l ? l.push(b) : all.set(id, [b]);
    };
  for (const t of places) {
    const n = new Map(),
      left = new Set(['user', ...t.meta.seats.map(s => s.id)]),
      l = t.messages;
    for (let i = till === Infinity ? l.length : upto(l, till), end = Math.max(0, i - FAR); i-- > end && left.size; ) {
      const m = l[i],
        c = (n.get(m.from) ?? 0) + 1;
      if (c > BEATS) {
        left.delete(m.from);
        continue;
      }
      n.set(m.from, c);
      put(who(t, m.from), {
        id: `${t.id}#${m.n}`,
        r: t.id,
        t: ms(m.at),
        ms: 0,
        k: 'say',
        x: says(m),
        s: 1,
        m: m.n,
        n: m.text.length,
        to: spokenTo(t, m).map(x => who(t, x)),
        ...(m.who ? { w: 1 } : {}),
      });
    }
    n.clear();
    for (const g of t.trace.groups.toReversed()) {
      if (g.from > till) continue;
      let c = n.get(g.by) ?? 0;
      for (let i = g.steps.length; i-- && c < BEATS; ) {
        const s = g.steps[i];
        if (hid(s) || begins(s) > till) continue;
        c++;
        put(who(t, g.by), beat(t, g, s));
      }
      n.set(g.by, c);
    }
  }
  return Object.fromEntries([...all].map(([id, l]) => [id, l.sort((a, b) => a.t - b.t).slice(-BEATS)]));
}
function strokes(places, till) {
  const out = {};
  for (const t of places)
    for (const g of t.trace.groups)
      if (g.job && g.from <= till) {
        const o = (out[g.job] ??= { n: 0, l: [] });
        for (const s of g.steps)
          if (!hid(s) && begins(s) <= till) {
            o.n++;
            o.l.push([t, g, s]);
          }
        if (o.l.length > STROKES * 4) o.l = o.l.slice(-STROKES * 2);
      }
  for (const o of Object.values(out))
    o.l = o.l
      .sort((a, b) => begins(a[2]) - begins(b[2]))
      .slice(-STROKES)
      .map(x => beat(...x));
  return out;
}

/* ---------- time ---------- */
// The time in slices of equal work. A pause counts for three minutes at most, or one night would be all there is to see. Each slice: from, to, the first message in it, what the user wrote, and how much each of them did.
export function slices(places, here, from = 0, most = SLICES) {
  const l = [];
  for (const t of places) {
    for (let i = upto(t.messages, from - 1); i < t.messages.length; i++) {
      const m = t.messages[i];
      l.push({ t: ms(m.at), by: m.from === 'user' ? 'user' : who(t, m.from), n: t === here ? m.n : 0 });
    }
    const ids = new Map();
    for (const g of t.trace.groups) {
      if (g.to < from) continue;
      const by = ids.get(g.by) ?? ids.set(g.by, who(t, g.by)).get(g.by);
      for (const s of g.steps) {
        const at = begins(s);
        if (at >= from && !hid(s)) l.push({ t: at, by, n: 0 });
      }
    }
  }
  if (l.length < 2) return [];
  l.sort((a, b) => a.t - b.t);
  let sum = 0;
  const at = l.map((e, i) => (sum += i ? Math.min(PAUSE, e.t - l[i - 1].t) : 0)),
    n = Math.min(most, Math.max(8, l.length)),
    wide = sum / n || 1,
    out = [];
  for (const [i, e] of l.entries()) {
    const k = Math.min(n - 1, Math.floor(at[i] / wide));
    const s = (out[k] ??= { a: e.t, b: e.t, n: 0, y: 0, by: {} });
    s.b = e.t;
    if (e.n && !s.n) s.n = e.n;
    if (e.by === 'user') s.y++;
    else s.by[e.by] = (s.by[e.by] ?? 0) + 1;
  }
  return Array.from({ length: n }, (_, i) => out[i] ?? null);
}

/* ---------- places ---------- */
// Where each of them was at one moment: the newest room they were listening in, and the main one only when there is no other.
export function whereAt(places, till) {
  const out = new Map();
  for (const [i, t] of places.entries()) {
    const now = new Map();
    for (const w of t.went) {
      if (w.at > till) break;
      now.set(w.id, w);
    }
    for (const w of now.values()) {
      const id = who(t, w.id),
        was = out.get(id),
        here = w.to === '' && (!t.meta.archived || shutAt(t) > till);
      if (!here) {
        if (!was && !i) out.set(id, { r: 'left', at: 0 });
        continue;
      }
      if (!was || was.r === 'left' || (i && w.at >= was.at)) out.set(id, { r: t.id, at: i ? w.at : 0 });
    }
  }
  return Object.fromEntries([...out].map(([k, v]) => [k, v.r]));
}
const stateAt = (t, id, till) => t.jobWas.get(id)?.findLast(([at]) => at <= till)?.[1] ?? null;
const question = t =>
  t.cards().map(m => {
    const q = askBlocks(m.text),
      one = q.length === 1 && q[0].length === 1 && q[0][0];
    return {
      r: t.id,
      n: m.n,
      by: who(t, m.from),
      x: (q[0]?.[0]?.q ?? 'A question').slice(0, 300),
      ...(one && one.type === 'one' && one.options.length < 4 && one.options.every(o => o.length < 26)
        ? { of: one.options }
        : {}),
    };
  });

// All of it at one moment. Without one: as it is now, with the bars for the time that went by.
export function mapOf(rooms, t, at) {
  const till = at ?? Infinity,
    places = placesOf(rooms, t).filter(r => !r.meta.room || ms(r.meta.created) <= till),
    main = places[0],
    top = main.top(),
    l = main.messages,
    i = l.findLastIndex(m => m.from === 'user' && ms(m.at) <= till),
    from = i < 0 ? 0 : ms(l[i].at),
    live = at === undefined,
    k = Object.fromEntries(places.map(r => [r.id, talk(r, from, till)])),
    some = f =>
      Object.fromEntries(
        Object.entries(k)
          .map(([id, v]) => [id, v[f]])
          .filter(([, v]) => v && Object.keys(v).length),
      );
  return {
    id: main.id,
    at: live ? null : till,
    now: Date.now(),
    you: from,
    rooms: places.map(r => {
      const n = live ? r.messages.length : upto(r.messages, till),
        m = r.messages[n - 1],
        shut = !!r.meta.room && !!r.meta.archived && shutAt(r) <= till;
      return {
        id: r.id,
        title: r.meta.title,
        made: ms(r.meta.created),
        ...(r.meta.room ? { by: r.meta.room.by, for: r.meta.room.purpose ?? '' } : {}),
        ...(shut ? { shut: shutAt(r) } : {}),
        count: n,
        last: m ? { n: m.n, by: who(r, m.from), at: ms(m.at), x: says(m) } : null,
        ...(r.meta.room
          ? {}
          : {
              recent: r.messages
                .slice(Math.max(0, n - 9), n)
                .map(m => ({
                  r: r.id,
                  m: m.n,
                  by: who(r, m.from),
                  t: ms(m.at),
                  x: says(m),
                  ...(m.who ? { w: 1 } : {}),
                }))
                .reverse(),
            }),
      };
    }),
    where: whereAt(places, till),
    beats: beats(places, till),
    talk: some('now'),
    near: some('near'),
    ...(live
      ? {
          ever: some('all'),
          said: places.reduce((o, r) => {
            for (const [w, n] of heard(r).said) o[w] = (o[w] ?? 0) + n;
            return o;
          }, {}),
        }
      : {}),
    jobs: Object.fromEntries(Object.entries(strokes(places, till)).map(([id, v]) => [id, { n: v.n, l: v.l }])),
    ...(live
      ? { links: (top.meta.links ?? []).map(l => [l.a, l.b]) }
      : { stood: Object.fromEntries(top.jobs.map(j => [j.id, stateAt(top, j.id, till)]).filter(([, s]) => s)) }),
    ...(live
      ? {
          live: Object.fromEntries(
            places
              .filter(r => !r.meta.archived)
              .flatMap(r =>
                r.meta.seats
                  .filter(s => !s.away)
                  .map(s => [soul(r, s), r.view(s.id)])
                  .filter(([, v]) => v.state && v.state !== 'idle')
                  .map(([id, v]) => [
                    id,
                    { r: r.id, state: v.state, since: v.since, error: v.error ? String(v.error).slice(0, 200) : null },
                  ]),
              ),
          ),
          asks: places.filter(r => !r.meta.archived).flatMap(question),
          wait: places
            .filter(r => !r.meta.archived)
            .flatMap(r =>
              r.acts
                .filter(a => a.state === 'waiting')
                .map(a => ({
                  r: r.id,
                  id: a.id,
                  by: who(r, a.by),
                  k: a.kind,
                  x: String(a.why || a.title).slice(0, 200),
                })),
            ),
          bars: { now: slices(places, t, from), all: slices(places, t) },
        }
      : {}),
  };
}

// The moments that tell how it went, for playing it back: what the user wrote, what started and what came in, questions, rooms that opened and closed, and talk where nothing else happened. Spread over the time the work took, so a night's pause is one step.
const WEIGHS = { you: 5, in: 5, ask: 4, room: 3, start: 2, check: 2, shut: 1, say: 1 };
export function reelOf(rooms, t, from = 0, most = 24) {
  const places = placesOf(rooms, t),
    top = places[0].top(),
    all = [],
    put = (k, at, o) => {
      if (at) all.push({ k, at, ...o });
    };
  for (const [i, r] of places.entries()) {
    for (const m of r.messages)
      put(m.from === 'user' ? 'you' : m.text.includes('```ask') ? 'ask' : 'say', ms(m.at), {
        by: who(r, m.from),
        r: r.id,
        m,
      });
    if (i) {
      put('room', ms(r.meta.created), { by: r.meta.room?.by, r: r.id, x: r.meta.title });
      if (r.meta.archived) put('shut', shutAt(r), { r: r.id, x: r.meta.title });
    }
  }
  for (const j of top.jobs) {
    const once = new Set();
    for (const [at, state] of top.jobWas.get(j.id) ?? []) {
      const k = { doing: 'start', check: 'check', done: 'in' }[state];
      if (k && !once.has(k)) {
        once.add(k);
        put(k, at, { by: j.by, id: j.id, x: j.title, r: j.room || places[0].id });
      }
    }
  }
  const came = all.filter(e => e.k === 'in'),
    told = e => e.k === 'say' && came.some(c => c.by === e.by && Math.abs(c.at - e.at) < 2 * 60_000); // whoever brings something in says so as well: once is enough
  const kept = all.filter(e => !told(e)).sort((a, b) => a.at - b.at);
  let l = kept.filter(e => e.at >= from);
  if (from && l.length < 6) {
    from = 0;
    l = kept;
  }
  if (l.length < 2) return { from, l: [] };
  let sum = 0;
  const time = l.map((e, i) => (sum += i ? Math.min(PAUSE, e.at - l[i - 1].at) : 0)),
    wide = sum / most || 1,
    best = [];
  if (l.length > most) {
    for (const [i, e] of l.entries()) {
      const k = Math.min(most - 1, Math.floor(time[i] / wide));
      if (!best[k] || WEIGHS[e.k] >= WEIGHS[best[k].k]) best[k] = e;
    }
    l = best.filter(Boolean);
  }
  return {
    from,
    l: l.map(({ m, r, ...e }) =>
      m
        ? {
            ...e,
            r,
            x: words(m.text, TOLD) || says(m),
            n: m.n,
            to: spokenTo(
              places.find(p => p.id === r),
              m,
            ).map(x =>
              who(
                places.find(p => p.id === r),
                x,
              ),
            ),
          }
        : { ...e, r },
    ),
  };
}

// What happened, a piece at a time and newest last: what was said, who went where, which rooms opened and closed, which jobs came in, and when somebody was at work.
export function runOf(rooms, t, before = Infinity, most = ROWS) {
  const places = placesOf(rooms, t),
    top = places[0].top(),
    rows = [];
  let more = false;
  for (const r of places) {
    const end = upto(r.messages, before - 1),
      a = Math.max(0, end - most);
    more ||= a > 0;
    for (const m of r.messages.slice(a, end))
      rows.push({
        k: 'say',
        r: r.id,
        n: m.n,
        by: who(r, m.from),
        to: spokenTo(r, m).map(x => who(r, x)),
        at: ms(m.at),
        x: says(m),
        ...(m.who ? { w: 1 } : {}),
        ...(m.text.includes('```ask') ? { q: 1 } : {}),
      });
  }
  rows.sort((a, b) => a.at - b.at);
  if (rows.length > most) {
    rows.splice(0, rows.length - most);
    more = true;
  }
  const from = more ? (rows[0]?.at ?? 0) : 0,
    ok = at => at >= from && at < before;
  for (const [i, r] of places.entries()) {
    if (i && ok(ms(r.meta.created)))
      rows.push({ k: 'room', r: r.id, by: r.meta.room.by, at: ms(r.meta.created), x: r.meta.title });
    if (i && r.meta.archived && ok(shutAt(r))) rows.push({ k: 'shut', r: r.id, at: shutAt(r), x: r.meta.title });
    for (const w of r.went) if (ok(w.at)) rows.push({ k: 'move', at: w.at });
    for (const g of r.trace.groups)
      if (g.steps.length && ok(g.to))
        rows.push({
          k: 'did',
          r: r.id,
          by: who(r, g.by),
          at: g.to,
          from: Math.max(from, g.from),
          n: g.steps.length,
          ...(g.m ? { m: g.m } : {}),
        });
  }
  for (const j of top.jobs)
    if (j.state === 'done') {
      const at = ms(j.landed ?? j.at);
      if (ok(at)) rows.push({ k: 'in', id: j.id, by: j.by, at, x: j.title, ...(j.room ? { r: j.room } : {}) });
    }
  rows.sort((a, b) => a.at - b.at);
  let was = '';
  const out = [];
  for (const w of rows) {
    if (w.k !== 'move' && w.k !== 'room' && w.k !== 'shut') {
      out.push(w);
      continue;
    }
    const at = whereAt(places, w.at),
      k = JSON.stringify(at);
    if (w.k === 'move' && k === was) continue;
    was = k;
    out.push({ ...w, where: at });
  }
  return {
    id: places[0].id,
    start: whereAt(places, Math.max(from, ms(places[0].meta.created))),
    rows: out,
    more,
    from,
  };
}
