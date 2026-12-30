// The map: who is where, what each of them does and has done, who talks to whom, and what waits for you. Drawn in one of three ways: Floor, Weave or Engine. All three are drawn from the same picture (mapdata.js) and only from things that happened.
// It is fetched once when it opens and kept up by the events that arrive anyway. While it is out of sight it does nothing at all.
import {
  S,
  $,
  api,
  clock,
  colorOf,
  EFFORT,
  esc,
  face,
  group,
  groupOf,
  ib,
  links,
  list,
  look,
  manName,
  menu,
  modelName,
  node,
  note,
  plain,
  setHtml,
  soulOf,
  store,
  ui,
  byNumber,
} from './core.js';
import { family, lines, local, ended, say, stage, state, steps, strip, WORKS } from './mapdata.js';
import { css, does, facing, ink, question, speaker, hintBeat, tellBeat } from './mapkit.js';
import { mountFloor } from './mapfloor.js';
import { mountWeave } from './mapweave.js';
import { mountEngine } from './mapengine.js';
import { pairOf, toWhom } from './heard.js';
import { iceMenu, iceTip } from './ice.js';
import { option } from './options.js';
import { put } from './comfort.js';
import { time } from './steps.js';
import { go } from './chat.js';
import { open } from './app.js';
import { toQuestion } from './ask.js';
const root = $('map'),
  KIND = { floor: mountFloor, weave: mountWeave, engine: mountEngine },
  svg = d =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const SIGN = {
  floor: svg(
    '<rect x="3.5" y="3.5" width="9.5" height="9" rx="2"/><path d="M17 3.5h1.5a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H17"/><rect x="3.5" y="16.5" width="17" height="4" rx="1.6"/>',
  ),
  weave: svg('<path d="M6 3v3c0 6 12 6 12 12v3M18 3v3c0 6-12 6-12 12v3"/>'),
  engine: svg('<path d="M5 20V9M12 20V4M19 20v-6"/><path d="M3 9h4M10 4h4M17 14h4"/>'),
};

/* ---------- what is known ---------- */
let D = null,
  whole = store.mapWhole === 'on',
  sel = null,
  at = null,
  snap = null,
  run = null,
  V = null,
  stale = true,
  busy = false,
  queue = [],
  due = 0,
  // biome-ignore lint/correctness/noUnusedVariables: `||=` below reads it
  slow = 0,
  // biome-ignore lint/correctness/noUnusedVariables: `||=` below reads it
  again = 0,
  drawn = '',
  main = null,
  side = null,
  film = 0;
const snaps = new Map(),
  seen = new Map();
const hidden = () => !S.cur || root.hidden || document.hidden || document.body.classList.contains('noroom'),
  lonely = t => !!(t.side || t.dm || t.room?.pair),
  top = () => (lonely(S.cur) ? S.cur : groupOf(S.cur)),
  kind = () => look('map');
const soul = (t, id) => {
    if (id === 'user' || id === 'guest') return 'user';
    const s = t.seats.find(s => s.id === id);
    return s ? soulOf(t, s) : `${t.id.slice(0, 8)}-${id}`;
  },
  tree = () => {
    const m = top();
    return lonely(m)
      ? [m]
      : [
          m.id === S.cur.id ? S.cur : m,
          ...[...S.threads.values()]
            .filter(t => t.room?.from === m.id && !t.room.pair && !t.archived)
            .map(t => (t.id === S.cur.id ? S.cur : t))
            .sort((a, b) => a.made.localeCompare(b.made)),
        ];
  };
const mine = id =>
    !!S.cur &&
    (id === S.cur.id ||
      (!lonely(S.cur) &&
        (id === top().id || (S.threads.get(id)?.room?.from === top().id && !S.threads.get(id).room.pair)))),
  home = id => (id === S.cur.id ? S.cur : S.threads.get(id));
// Who a message speaks to. In another room the numbers in it cannot be looked up here; the next fetch knows them.
const heardBy = (t, m) =>
  (t === S.cur
    ? m.from === 'user'
      ? toWhom(m, t.seats, byNumber)
      : [...links(m), ...(m.text.includes('```ask') ? ['user'] : [])]
    : toWhom(m, t.seats, () => null)
  ).map(x => soul(t, x));

export const resetMap = () => {
  sel = null;
  back();
  D = null;
  run = null;
  stale = true;
  seen.clear();
};
async function load() {
  if (busy || hidden()) return;
  const id = S.cur.id,
    base = top().id;
  if (!D || D.id !== base) {
    D =
      seen.get(base) ??
      local(
        S.cur,
        x => soul(S.cur, x),
        m => heardBy(S.cur, m).map(x => x),
      );
    D.id = base;
    run = null;
  }
  if (S.guest) {
    stale = false;
    return draw();
  }
  busy = true;
  queue = [];
  stale = false;
  snaps.clear();
  try {
    const d = await api(`threads/${id}/map`);
    if (S.cur?.id !== id) return;
    D = d;
    seen.set(base, d);
    for (const f of queue) f();
  } catch {
    stale = true;
  } finally {
    busy = false;
  }
  if (S.cur?.id !== id) return drawMap();
  draw();
}
async function loadRun() {
  if (S.guest || hidden()) return;
  const id = S.cur.id;
  try {
    const p = await api(`threads/${id}/map?run=1`);
    if (S.cur?.id !== id) return;
    const old = run?.id === p.id && run.from < p.from ? run.rows.filter(r => r.at < p.from) : [];
    run = old.length ? { ...p, rows: [...old, ...p.rows], start: run.start, from: run.from, more: run.more } : p;
    draw();
  } catch {}
}
let paging = false;
async function older() {
  if (paging || !run?.more || run.rows.length > 1600) return;
  paging = true;
  const id = S.cur.id;
  try {
    const p = await api(`threads/${id}/map?run=1&before=${run.from}`);
    if (S.cur?.id === id && run) {
      run = { ...run, rows: [...p.rows, ...run.rows], start: p.start, from: p.from, more: p.more };
      draw();
    }
  } catch {
  } finally {
    paging = false;
  }
}
// Things only the server can tell (cards, rooms opening and closing) are asked for again, a moment later and never in a row.
const soon = (ms = 200) => {
    if (hidden()) return void (stale = true);
    again ||= setTimeout(() => {
      again = 0;
      load();
    }, ms);
  },
  runSoon = (ms = 1200) => {
    if (kind() !== 'weave' || hidden()) return;
    slow ||= setTimeout(() => {
      slow = 0;
      loadRun();
    }, ms);
  };
const take = f => {
  if (hidden() || !D || D.id !== top().id) {
    stale = true;
    return;
  }
  if (busy) queue.push(f);
  // Most of what comes in is more words of somebody who is known to write.
  if (f() !== false) draw();
};

/* ---------- what comes in ---------- */
export function mapHears(type, d) {
  if (!S.cur || S.pane || (!mine(d.thread) && type !== 'job')) return;
  if (hidden()) {
    stale = true;
    return;
  }
  const t = home(d.thread) ?? S.cur;
  if (type === 'trace')
    take(() => {
      const by = soul(t, d.group.by),
        l = steps(D, d.thread, by, d.group);
      for (const b of l) tell('step', { by, job: b.j });
      if (l.length || !d.group.open) runSoon();
    });
  if (type === 'act') take(() => ended(D, soul(t, d.act.by), d.act));
  if (type === 'message')
    take(() => {
      const by = soul(t, d.message.from),
        to = heardBy(t, d.message);
      if (say(D, d.thread, by, d.message, to)) tell('say', { by, to });
      runSoon(300);
      if (d.message.text.includes('```ask') || d.message.reply || (t !== S.cur && /#\d/.test(d.message.text))) soon();
    });
  if (type === 'seat') take(() => state(D, soul(t, d.id), d.thread, d));
  if (type === 'job') {
    if (d.job.state === 'done') {
      draw();
      tell('job', { id: d.job.id, room: d.job.room }, true);
      runSoon(300);
    } else draw();
  }
  if (type === 'thread') {
    const s = d.summary,
      k = `${s.archived} ${s.cards} ${s.asks} ${s.title} ${s.seats.map(x => `${x.id}${x.away ?? ''}`)}`;
    if (marks.get(d.thread) !== k) {
      const first = !marks.has(d.thread);
      marks.set(d.thread, k);
      if (!first || s.room) {
        soon();
        runSoon(300);
      }
    }
    draw();
  }
}
const marks = new Map(),
  tell = (type, e, later) => {
    if (at !== null) return;
    const f = () => {
      main?.on(type, e);
      side?.on(type, e);
    };
    later ? requestAnimationFrame(f) : told_.push(f);
  },
  told_ = [];

/* ---------- the picture the three draw from ---------- */
function view() {
  const past = at !== null && !!snap,
    d = past ? snap : D,
    fam = tree(),
    base = fam[0],
    all = family(fam, soulOf),
    ever = new Map();
  for (const t of [...S.threads.values()].filter(t => mine(t.id)))
    for (const s of t.seats) ever.set(soulOf(t, s), s.name);
  const people = all
      .map(p => {
        const cur = S.cur.seats.find(s => soulOf(S.cur, s) === p.id),
          s = cur ?? p.at.s,
          l = past ? null : d.live[p.id],
          beats = d.beats[p.id] ?? [],
          last = beats.at(-1),
          ice = !past && p.at.s.ice,
          on = past ? !!last && last.t + last.ms + 60_000 >= at : WORKS.includes(l?.state);
        return {
          id: p.id,
          sid: cur?.id ?? null,
          name: s.name,
          s,
          seat: p.at.s.id,
          room: past ? d.where[p.id] : p.room,
          color: cur ? colorOf(cur.id) : colorOf(p.at.s.id),
          beats,
          state: l?.state,
          since: l?.since,
          on: on && !ice,
          err: l?.error ?? (l?.state === 'lost' ? 'Lost the connection' : null),
          ice: ice || null,
          iceSays: ice ? iceTip(p.at.s) : '',
          muted: !past && !!p.at.s.muted,
          helpers: d.beats[p.id]?.filter(b => b.k === 'helper' && b.s === 2) ?? [],
          asks: past ? 0 : [...d.asks, ...d.wait].filter(a => a.by === p.id).length,
          spoke: beats.some(b => b.k === 'say' && b.t > d.you),
        };
      })
      .filter(p => p.room && p.room !== 'left'),
    who = new Map(people.map(p => [p.id, p])),
    you = { id: 'user', name: manName('user'), beats: d.beats.user ?? [], room: base.id, s: {} };
  const known = new Map(d.rooms.map(r => [r.id, r])),
    rooms = (
      past ? d.rooms.filter(r => !r.shut).map(r => ({ id: r.id, title: r.title, room: { purpose: r.for } })) : fam
    ).map((t, i) => {
      const k = known.get(t.id),
        here = x => x.r === t.id;
      return {
        id: t.id,
        title: t.title || k?.title || '',
        main: !i,
        here: t.id === S.cur.id,
        for: t.room?.purpose ?? '',
        count: k?.count ?? t.count ?? 0,
        last: k?.last ?? null,
        asks: past
          ? []
          : [
              ...d.asks.filter(here),
              ...d.wait
                .filter(here)
                .map(a => ({ ...a, x: `${who.get(a.by)?.name ?? 'Someone'} asks to go ahead: ${a.x}` })),
            ],
      };
    });
  rooms[0].recent = known.get(rooms[0].id)?.recent ?? [];
  for (const [by, l] of Object.entries(d.beats)) for (const b of l) b.by = by;
  if (!past && !lonely(S.cur)) {
    for (const r of d.rooms)
      if (r.shut && !fam.some(t => t.id === r.id)) rooms.push({ ...r, asks: [], for: r.for ?? '' });
    for (const t of S.threads.values())
      if (t.room?.pair && t.room.from === base.id && !t.archived)
        rooms.push({
          id: t.id,
          title: list(t.seats.filter(s => s.away !== 'left').map(s => s.name)),
          pair: true,
          count: t.count,
          asks: [],
          at: t.at,
        });
  }
  const room = new Map(rooms.map(r => [r.id, r])),
    name = id => (id === 'user' ? manName('user') : (who.get(id)?.name ?? ever.get(id) ?? 'Someone')),
    jobs = (S.cur.jobs ?? [])
      .filter(j => j.state !== 'dropped' && (!past || d.stood[j.id]) && (!lonely(S.cur) || j.room === base.id))
      .map(j => ({
        ...j,
        room: j.room ?? base.id,
        state: past ? d.stood[j.id] : j.state,
        log: (d.jobs[j.id]?.l ?? []).map(b => ({ by: j.by, ...b })),
        n: d.jobs[j.id]?.n ?? 0,
      })),
    asked = j =>
      !past &&
      (d.asks.some(a => a.by === j.by && a.r === j.room) || d.wait.some(a => a.by === j.by && a.r === j.room)) &&
      j.state === 'doing';
  const { of, faint } = lines(past ? { ...d, ever: null } : d, whole && !past),
    ties = Object.entries(of).flatMap(([r, m]) => Object.entries(m).map(([k, n]) => [k, n, r])),
    linked = past ? [] : (d.links ?? []),
    pairSays = k => {
      const [a, b] = k.split('>'),
        n = ties.filter(t => t[0] === k).reduce((n, t) => n + t[1], 0),
        [x, y] = a === 'user' ? [b, a] : [a, b];
      return !n
        ? `${name(x)} and ${name(y)}, brought together by you`
        : `${name(x)} and ${y === 'user' && !S.guest ? 'you' : name(y)}, ${n} ${n === 1 ? 'message' : 'messages'}`;
    };
  const crewSays = ids => {
    const n = ties.reduce((n, [k, x]) => n + (k.split('>').every(id => ids.includes(id)) ? x : 0), 0);
    return `${list(ids.map(name))}\n${n ? `${n} ${n === 1 ? 'message' : 'messages'} between them` : 'Brought together by you'}`;
  };
  for (const [a, b] of linked) {
    const k = pairOf(a, b);
    if (!ties.some(t => t[0] === k) && who.has(a) && who.has(b)) ties.push([k, 0, who.get(a).room]);
  }
  return {
    d,
    past,
    linked,
    t: past ? at : Date.now(),
    people,
    you,
    rooms,
    jobs,
    ties,
    faint,
    sel: sel ? [sel.slice(0, sel.indexOf(':')), sel.slice(sel.indexOf(':') + 1)] : [],
    asks: rooms.flatMap(r => r.asks),
    single: rooms.filter(r => !r.shut && !r.pair).length < 2,
    run: run ?? { start: {}, from: 0, rows: [], more: false },
    order: d.rooms.map(r => r.id),
    who: id => (id === 'user' ? you : who.get(id)),
    in: id => (id === 'user' ? base.id : who.get(id)?.room),
    room: id => room.get(id),
    name,
    asked,
    pairSays,
    crewSays,
    stage: j => stage(j, jobs, name, asked(j), when),
    when,
  };
}
const when = t => {
  const d = new Date(t),
    days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 86_400_000);
  return days < 1
    ? clock(t)
    : `${days === 1 ? 'Yesterday' : d.toLocaleDateString([], days < 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' })}, ${clock(t)}`;
};

/* ---------- drawing: at most once a frame, and only what is different ---------- */
let lastDraw = 0;
export function drawMap() {
  if (hidden()) return;
  if (stale || !D || D.id !== top().id) load();
  if (kind() === 'weave' && (!run || run.id !== top().id)) loadRun();
  draw();
}
function draw() {
  if (hidden() || !D) return;
  due ||= requestAnimationFrame(function tick(now) {
    if (now - lastDraw < 80 && lastDraw) return void (due = requestAnimationFrame(tick));
    due = 0;
    lastDraw = now;
    paint();
  });
}
let frame = null,
  stage_ = null,
  talebox = null,
  foot = null,
  sheet = null;
function build() {
  if (frame) return;
  root.innerHTML =
    '<div class="mp"><div class="mp-stage"></div><button class="mp-tale" data-do="mapJump" hidden></button><div class="mp-foot"><button class="ib sm mp-play" data-do="mapPlay"></button><div class="mp-time"><div class="mp-bars"></div><div class="mp-at" tabindex="0" role="slider" aria-label="Time" aria-valuemin="0" aria-valuemax="100"><i></i></div><div class="mp-when"><span></span><button data-do="mapNow" hidden>Back to now</button><button data-do="mapThere" hidden>Go there</button><span></span></div></div><div class="mp-drop" data-to="ice"></div></div><aside class="mp-sheet" aria-label="Closer look"></aside></div>';
  frame = root.firstChild;
  [stage_, talebox, foot, sheet] = frame.children;
  foot.lastChild.innerHTML = `${ui.snowflake}<span>On ice</span>`;
  wire();
  new ResizeObserver(() => draw()).observe(frame);
}
function paint() {
  if (hidden() || !D) return;
  build();
  const k = kind(),
    w = root.clientWidth,
    wide = w >= 780;
  V = view();
  const beside = wide && k === 'floor' && V.jobs.length > 0,
    want = `${k} ${beside}`;
  if (drawn !== want) {
    main?.off();
    side?.off();
    stage_.innerHTML = '<div class="mp-main"></div>';
    const api = { now: back, may, drop: dropped, hold, zone, older };
    main = KIND[k](stage_.firstChild, api);
    side = null;
    if (beside) {
      stage_.append(node('<div class="mp-side"></div>'));
      side = mountEngine(stage_.lastChild, { ...api, beside: true });
    }
    drawn = want;
    foot.hidden = k === 'weave';
  }
  frame.classList.toggle('wide', wide);
  frame.classList.toggle('then', V.past);
  setSheet(closer());
  frame.classList.toggle('closer', !!V.sel[0]);
  frame.classList.toggle('lined', k === 'floor' && ['seat', 'pair', 'crew'].includes(V.sel[0]));
  if (V.sel[0]) frame.style.setProperty('--low', `${sheet.offsetHeight}px`);
  V.beside = beside;
  main.draw(V);
  side?.draw(V);
  for (const f of told_.splice(0)) f();
  bar(k);
  if (k !== 'weave') times();
  caption(k);
}
const NAMES = Object.fromEntries(option('map').of);
// What happened at the moment you look at, in full: while it plays, when you stop it, and while you go through the time by hand.
function caption(k) {
  let m = null;
  if (at !== null && k !== 'weave') {
    if (tale?.at === at) m = { ...tale, x: TELLS[tale.k]('', tale.x) };
    else {
      const b = Object.values(V.d.beats)
        .flat()
        .filter(b => b.k === 'say' && b.t <= at)
        .reduce((a, b) => (!a || b.t > a.t ? b : a), null);
      if (b) {
        const full = b.r === S.cur.id && S.cur.messages.find(x => x.n === b.m)?.text;
        m = {
          by: b.by,
          at: b.t,
          r: b.r,
          n: b.m,
          x: full ? plain(full).replace(/\s+/g, ' ').trim().slice(0, 700) : b.x,
        };
      }
    }
  }
  talebox.hidden = !m;
  if (!m) return;
  for (const [a, x] of [
    ['r', m.r],
    ['n', m.n],
  ])
    if (x) talebox.dataset[a] = x;
    else delete talebox.dataset[a];
  talebox.disabled = !m.n;
  const was = talebox._html;
  setHtml(
    talebox,
    `${m.by && V.who(m.by) ? facing(V.who(m.by), 24) : `<span class="mp-face none" style="--z:24px">${ui['list-checks']}</span>`}<span class="grow"><b>${esc(m.by ? V.name(m.by) : 'Work')}</b><small>${esc(when(m.at))}</small><span class="words">${esc(m.x)}</span></span>`,
  );
  if (was !== talebox._html) talebox.scrollTop = 0;
}
function bar(k) {
  const done = V.jobs.filter(j => j.state === 'done').length,
    on = V.people.filter(p => p.on).length,
    n = V.asks.length;
  const from =
    lonely(S.cur) && !S.guest ? S.threads.get(S.cur.room?.from ?? S.cur.side) : S.cur.room ? groupOf(S.cur) : null;
  setHtml(
    $('paneBar'),
    `${from && from.id !== S.cur.id ? `<button class="mp-back" data-do="open" data-id="${esc(from.id)}" data-tip="Back to ${esc(from.title)}">${ui['arrow-left']}<span class="cut">${esc(from.title)}</span></button>` : ''}<div class="mp-sum">${V.past ? `<b>${esc(when(at))}</b>` : V.jobs.length ? `<b>${done}</b><span>of ${V.jobs.length} done</span>` : `<b>${on || ''}</b><span>${on ? 'at work' : 'Nobody at work'}</span>`}</div><span class="grow"></span>${n ? `<button class="mp-need" data-do="mapNeed">${n} for you</button>` : ''}<button class="pick" data-do="mapMenu" aria-haspopup="menu" aria-label="Kind of map: ${esc(NAMES[k])}">${SIGN[k]}<span>${esc(NAMES[k])}</span>${ui['chevron-down']}</button>`,
  );
}

/* ---------- time: the talk and the work as bars. Hold and drag to look back ---------- */
const slices = () => strip(D, whole);
function times() {
  const l = slices(),
    order = new Map(V.people.map((p, i) => [p.id, i])),
    sum = s => Object.values(s.by).reduce((a, b) => a + b, 0),
    most = Math.max(6, ...l.filter(Boolean).map(sum)),
    some = at !== null || l.filter(Boolean).length > 5; // before that there is nothing to look back on
  foot.classList.toggle('bare', !some);
  if (!some) return;
  setHtml(
    foot.querySelector('.mp-bars'),
    l
      .map(
        (s, i) =>
          `<span class="${s?.y ? 'you' : ''}" data-i="${i}">${
            s
              ? Object.entries(s.by)
                  .sort((a, b) => (order.get(b[0]) ?? 99) - (order.get(a[0]) ?? 99))
                  .map(
                    ([id, n]) =>
                      `<i style="${ink(V.who(id))};height:${((100 * n) / Math.sqrt(sum(s) * most)).toFixed(1)}%"></i>`,
                  )
                  .join('')
              : ''
          }</span>`,
      )
      .join(''),
  );
  setHtml(foot.firstChild, ui[film ? 'pause' : 'play']);
  const p = foot.firstChild,
    says = film ? 'Pause' : at !== null ? 'Go on from here' : 'Play it again';
  if (p.dataset.tip !== says) {
    p.dataset.tip = says;
    p.setAttribute('aria-label', says);
  }
  cursor();
}
const place = () => {
  const l = slices();
  if (at === null) return 1;
  const i = l.findLastIndex(s => s && s.b <= at);
  return Math.max(0, i + 1) / l.length;
};
function cursor() {
  if (!frame) return;
  const l = slices(),
    f = place(),
    old = at !== null,
    first = l.find(Boolean),
    pin = foot.querySelector('.mp-at'),
    [a, now, there, b] = foot.querySelector('.mp-when').children;
  css(pin, `transform:translateX(${(f * 100).toFixed(2)}%)`);
  foot.classList.toggle('past', old);
  now.hidden = !old;
  there.hidden = !old || !l.slice(0, Math.round(f * l.length)).some(s => s?.n);
  a.textContent = first ? when(old ? at : first.a) : '';
  b.textContent = old ? '' : 'Now';
  pin.setAttribute('aria-valuenow', Math.round(f * 100));
  pin.setAttribute('aria-valuetext', old ? when(at) : 'Now');
}
let asking = false;
async function seek(t) {
  at = t;
  if (t === null) {
    snap = null;
    cursor();
    return draw();
  }
  cursor();
  if (asking) return;
  asking = true;
  try {
    while (at !== null) {
      const want = at,
        got = snaps.get(want) ?? (await api(`threads/${S.cur.id}/map?at=${want}`));
      snaps.set(want, got);
      if (at !== null) {
        snap = got;
        draw();
      }
      if (at === want) break;
    }
  } catch {
    at = null;
    snap = null;
    draw();
  } finally {
    asking = false;
  }
}
const toSlice = i => {
    const l = slices();
    if (i >= l.length - 1) return seek(null);
    for (let k = i; k >= 0; k--) if (l[k]) return seek(l[k].b);
  },
  index = () => Math.round(place() * slices().length) - 1;
function back() {
  stop();
  if (at !== null) seek(null);
  main?.now?.();
}
function stop() {
  if (film) {
    clearTimeout(film);
    film = 0;
    if (had !== null) {
      whole = had;
      had = null;
    }
    if (frame) {
      frame.classList.remove('reel');
      times();
      bar(kind());
    }
  }
}
// How it went, played back slowly: one moment at a time, with a line that says what it is. Press again to stop right there and look around, and again to go on.
const PACE = { say: 1500, you: 2100, ask: 2100, in: 1900 },
  TELLS = {
    you: (_n, x) => x,
    say: (_n, x) => x,
    ask: (_n, x) => `Asks you: ${x}`,
    start: (_n, x) => `Starts ${x}`,
    check: (_n, x) => `Being checked: ${x}`,
    in: (_n, x) => `Finished ${x}`,
    room: (_n, x) => `Opened the room ${x}`,
    shut: (_n, x) => `The room ${x} closed`,
  };
let tale = null,
  had = null;
const shot = t =>
  snaps.get(t) ??
  api(`threads/${S.cur.id}/map?at=${t}`).then(d => {
    snaps.set(t, d);
    return d;
  });
async function play() {
  if (film) return stop();
  const id = S.cur.id,
    run = setTimeout(() => {}, 0);
  film = run;
  const on = () => film && S.cur?.id === id && !hidden(),
    pause = n =>
      new Promise(r => {
        film = setTimeout(r, n);
      });
  let l, from;
  times();
  try {
    ({ l, from } = await api(`threads/${id}/map?reel=${whole ? 0 : (D.you ?? 0)}`));
  } catch (e) {
    note(e.message);
    return stop();
  }
  if (film !== run || !on()) return stop();
  if (at !== null) {
    const rest = l.filter(m => m.at > at);
    if (rest.length) l = rest;
  }
  if (!l.length) {
    note('Nothing has happened here yet.');
    return stop();
  }
  if (!from && !whole) {
    had = whole;
    whole = true;
  }
  frame.classList.add('reel');
  for (const [i, m] of l.entries()) {
    let got;
    try {
      got = await shot(m.at);
    } catch {
      break;
    }
    if (!on()) return stop();
    if (l[i + 1]) Promise.resolve(shot(l[i + 1].at)).catch(() => {});
    at = m.at;
    snap = got;
    tale = m;
    cursor();
    told_.push(() => {
      if (m.k === 'in') {
        main?.on('job', { id: m.id, room: m.r });
        side?.on('job', { id: m.id, room: m.r });
      } else if (m.by) main?.on('say', { by: m.by, to: m.to ?? [] });
    });
    draw();
    await pause((PACE[m.k] ?? 1700) + Math.min(260, m.x?.length ?? 0) * 14);
    if (!on()) return stop();
  }
  back();
}
const spanSays = s =>
  s
    ? `${when(s.a)}${s.b - s.a > 60_000 ? ` to ${clock(s.b)}` : ''}\n${[
        s.y && `${V.you.name} ${s.y}`,
        ...Object.entries(s.by)
          .sort((a, b) => b[1] - a[1])
          .map(([id, n]) => `${V.name(id)} ${n}`),
      ]
        .filter(Boolean)
        .join(', ')}`
    : '';

/* ---------- a closer look at one person, two of them, a job or a room ---------- */
const setSheet = html => {
    const up = !!html;
    if (up) setHtml(sheet, html);
    sheet.classList.toggle('up', up);
    sheet.inert = !up;
  },
  close = ib('x', 'Close', 'data-do="mapPick" data-k=""'),
  beatRow = b =>
    `<button class="said" data-do="mapJump" data-r="${esc(b.r)}" data-n="${b.m ?? ''}" data-beat="${esc(b.id)}">${speaker(V, b, 20)}<span class="words cut">${esc(b.k === 'say' ? b.x : tellBeat({ ...b }).replace(/, [^,]*$/, ''))}</span><span class="num">${esc(clock(b.t))}</span></button>`,
  meter = (n, most, a, b) =>
    `<span class="meter"><i style="width:${(100 * n) / most}%;--a:${a};--b:${b}"></i></span><span class="num">${n || ''}</span>`,
  shade = id => (id === 'user' ? 'var(--dim)' : (V.who(id)?.color ?? 'var(--faint)'));
const jobRow = j =>
    `<button class="row mp-jobrow" data-do="mapPick" data-k="job:${esc(j.id)}" style="${j.by ? ink(V.who(j.by)) : ''}"><i class="${j.state}"></i><span class="grow cut">${esc(j.title)}</span><small class="cut">${esc(V.stage(j))}</small></button>`,
  head = (lead, name, small, more = '') =>
    `<div class="who-head">${lead}<div class="grow"><b class="cut">${esc(name)}</b><small class="cut">${esc(small)}</small></div>${more}${close}</div>`,
  row = (attrs, icon, text) =>
    `<button class="row" ${attrs}>${ui[icon]}<span class="grow cut">${esc(text)}</span></button>`;
const says = id =>
  Object.values(V.d.beats)
    .flat()
    .filter(b => b.r === id && b.k === 'say')
    .sort((a, b) => b.t - a.t);
function closer() {
  const [k, id] = V.sel;
  if (!k) return '';
  if (k === 'seat' && id === 'user')
    return (
      head(facing('user', 32), V.you.name, V.rooms[0].title) +
      places() +
      group('Lately', V.you.beats.slice(-4).reverse().map(beatRow).join(''))
    );
  if (k === 'seat') {
    const p = V.who(id);
    if (!p) return '';
    const s = p.s,
      own = V.jobs.filter(j => j.by === id),
      now =
        V.jobs.find(j => j.state === 'check' && j.checker === id) ??
        own.find(j => j.state === 'doing' || j.state === 'check'),
      got = f => S.cur.reactions.filter(x => f(x.kind) && x.by !== p.sid && byNumber(x.n)?.from === p.sid).length,
      of = V.past || !Object.keys(V.d.ever ?? {}).length ? V.d.talk : V.d.ever,
      sum = new Map();
    for (const m of Object.values(of))
      for (const [q, n] of Object.entries(m)) {
        const [a, b] = q.split('>');
        if (a === id || b === id) sum.set(a === id ? b : a, (sum.get(a === id ? b : a) ?? 0) + n);
      }
    const l = [...sum]
        .filter(([x]) => x === 'user' || V.who(x))
        .sort((a, b) => b[1] - a[1])
        .slice(0, 7),
      most = l[0]?.[1] ?? 1,
      room = V.room(p.room);
    return (
      head(
        facing(p, 32),
        p.name,
        [does(p), modelName(s.provider, s.model), EFFORT[s.effort]].filter(Boolean).join(', '),
        S.guest
          ? ''
          : `${p.sid ? ib('at-sign', `Ask ${p.name}`, `data-do="askSeat" data-id="${esc(p.sid)}"`) : ib('message-circle', 'Message privately', `data-do="dm" data-soul="${esc(id)}"`)}${p.sid ? ib('ellipsis', 'More', `data-do="mapMore" data-spot="${esc(p.sid)}"`) : ''}`,
      ) +
      (p.err ? `<p class="mp-wrong">${esc(p.err)}</p>` : '') +
      (s.about ? `<p class="own-words">${esc(s.about)}</p>` : '') +
      `<dl class="facts"><div><dt>Said</dt><dd>${V.d.said?.[id] ?? p.beats.filter(b => b.k === 'say').length}</dd></div>${p.sid ? `<div><dt>Liked</dt><dd>${got(k => k !== 'doubt')}</dd></div><div><dt>Doubted</dt><dd>${got(k => k === 'doubt')}</dd></div>` : ''}<div><dt>Jobs done</dt><dd>${own.filter(j => j.state === 'done').length}</dd></div></dl>` +
      group(
        '',
        (now ? jobRow(now) : '') +
          (room && !room.here
            ? row(`data-do="open" data-id="${esc(p.room)}"`, 'door-open', `Go to ${room.title}`)
            : ''),
      ) +
      group(
        'Talks with',
        l
          .map(
            ([x, n]) =>
              `<div class="pair" data-do="mapPick" data-k="pair:${esc(pairOf(id, x))}">${facing(V.who(x), 20, true)}<span class="nm cut">${esc(V.name(x))}</span>${meter(n, most, shade(id), shade(x))}${may('bring', id, x) ? ib('arrow-left-right', brings(id, x), `data-do="bring" data-a="${esc(id)}" data-b="${esc(x)}"`) : ''}</div>`,
          )
          .join(''),
      ) +
      (s.notes ? group('Their notes', `<p class="said-self">${esc(s.notes)}</p>`) : '') +
      group('Lately', p.beats.slice(-6).reverse().map(beatRow).join(''))
    );
  }
  if (k === 'crew') {
    const ids = id.split('>').filter(x => V.who(x)),
      pairs = ids
        .flatMap((a, i) => ids.slice(i + 1).map(b => [a, b]))
        .map(([a, b]) => [a, b, V.ties.reduce((n, t) => n + (t[0] === pairOf(a, b) ? t[1] : 0), 0)])
        .filter(x => x[2])
        .sort((a, b) => b[2] - a[2])
        .slice(0, 6),
      said = ids
        .flatMap(x => V.d.beats[x] ?? [])
        .filter(b => b.k === 'say' && b.to?.some(x => ids.includes(x)))
        .sort((a, b) => b.t - a.t);
    return (
      head(
        `<span class="mp-two many">${ids
          .slice(0, 5)
          .map(x => facing(V.who(x), 28, true))
          .join('')}</span>`,
        list(ids.map(V.name)),
        V.crewSays(ids).split('\n')[1],
      ) +
      group(
        'Who talks most',
        pairs
          .map(
            ([a, b, n]) =>
              `<div class="pair" data-do="mapPick" data-k="pair:${esc(pairOf(a, b))}">${facing(V.who(a), 20, true)}<span class="nm cut">${esc(V.name(a))} and ${esc(V.name(b))}</span>${meter(n, pairs[0][2], shade(a), shade(b))}</div>`,
          )
          .join(''),
      ) +
      group('Between them', said.slice(0, 12).map(beatRow).join(''))
    );
  }
  if (k === 'pair') {
    const [a, b] = id.split('>'),
      both = m => {
        const f = soul(S.cur, m.from),
          to = heardBy(S.cur, m);
        return (f === a && to.includes(b)) || (f === b && to.includes(a));
      },
      here = S.cur.messages
        .slice(-600)
        .filter(both)
        .map(m => ({
          id: '',
          r: S.cur.id,
          m: m.n,
          by: soul(S.cur, m.from),
          ...(m.who ? { w: 1 } : {}),
          k: 'say',
          t: Date.parse(m.at),
          x: plain(m.text).replace(/\s+/g, ' ').slice(0, 160) || 'Shared something',
        })),
      l = [
        ...here,
        ...[
          [a, b],
          [b, a],
        ].flatMap(([x, y]) => (V.d.beats[x] ?? []).filter(m => m.k === 'say' && m.r !== S.cur.id && m.to?.includes(y))),
      ]
        .filter(m => m.t <= V.t)
        .sort((x, y) => y.t - x.t),
      sum = V.pairSays(id).split(', ').at(-1),
      room = V.room(V.in(a) === V.in(b) ? V.in(a) : null);
    return (
      head(
        `<span class="mp-two">${facing(V.who(a), 28, true)}${facing(V.who(b), 28, true)}</span>`,
        `${V.name(a === 'user' ? b : a)} and ${!S.guest && (b === 'user' || a === 'user') ? 'you' : V.name(b)}`,
        sum,
      ) +
      group(
        '',
        [
          [a, b],
          [b, a],
        ]
          .filter(([x, y]) => may('bring', x, y))
          .map(([x, y]) =>
            row(`data-do="bring" data-a="${esc(x)}" data-b="${esc(y)}"`, 'arrow-left-right', brings(x, y)),
          )
          .join('') +
          V.linked
            .filter(([x, y]) => pairOf(x, y) === pairOf(a, b))
            .map(([x, y]) =>
              row(
                `data-do="part" data-a="${esc(x)}" data-b="${esc(y)}"`,
                'x',
                `${V.name(x)} stops following ${V.name(y)}`,
              ),
            )
            .join('') +
          (room && !room.here
            ? row(`data-do="open" data-id="${esc(room.id)}"`, 'door-open', `Go to ${room.title}`)
            : ''),
      ) +
      group('Between them', l.slice(0, 12).map(beatRow).join(''))
    );
  }
  if (k === 'job') {
    const j = V.jobs.find(j => j.id === id);
    if (!j) return '';
    const by = V.who(j.by),
      check = V.who(j.checker),
      a = V.asks.find(a => a.by === j.by && a.r === j.room),
      ran = j.began
        ? time((j.state === 'done' ? Date.parse(j.landed ?? j.at) : V.t) - Date.parse(j.began)) || 'Just now'
        : '';
    return (
      head(
        by ? facing(by, 32) : `<span class="mp-face none" style="--z:32px">${ui['list-checks']}</span>`,
        j.title,
        V.stage(j),
      ) +
      (j.words && j.words !== j.title ? `<p class="own-words">${esc(plain(j.words).slice(0, 400))}</p>` : '') +
      (V.asked(j) && a ? question(a) : '') +
      `<dl class="facts">${j.by ? `<div><dt>By</dt><dd class="cut">${esc(V.name(j.by))}</dd></div>` : ''}${check ? `<div><dt>${j.state === 'done' ? 'Checked by' : 'Checks'}</dt><dd class="cut">${esc(check.name)}</dd></div>` : ''}${ran ? `<div><dt>${j.state === 'done' ? 'Took' : 'For'}</dt><dd>${esc(ran)}</dd></div>` : ''}<div><dt>Steps</dt><dd>${j.n}</dd></div></dl>` +
      (j.result ? `<p class="own-words">${esc(plain(j.result).slice(0, 500))}</p>` : '') +
      group(
        '',
        (V.room(j.room) && !V.room(j.room).here
          ? row(`data-do="open" data-id="${esc(j.room)}"`, 'door-open', `Go to ${V.room(j.room).title}`)
          : '') +
          (!S.guest && !V.past && ['doing', 'paused'].includes(j.state)
            ? row(
                `data-do="jobPause" data-id="${esc(j.id)}" data-action="${j.state === 'paused' ? 'resume' : 'pause'}"`,
                j.state === 'paused' ? 'play' : 'square',
                j.state === 'paused' ? 'Go on with it' : 'Pause',
              )
            : ''),
      ) +
      group('Lately', j.log.slice(-6).reverse().map(beatRow).join(''))
    );
  }
  if (k === 'room') {
    const r = V.room(id);
    if (!r) return '';
    const l = V.jobs.filter(j => j.room === id);
    return (
      head(
        `<span class="mp-face none" style="--z:32px">${ui[r.pair ? 'lock' : r.main ? 'messages-square' : 'door-open']}</span>`,
        r.title,
        r.shut ? `Closed ${when(r.shut)}` : r.for || `${r.count} ${r.count === 1 ? 'message' : 'messages'}`,
      ) +
      (r.asks[0] ? question(r.asks[0]) : '') +
      group('', r.here ? '' : row(`data-do="open" data-id="${esc(id)}"`, 'door-open', 'Go there')) +
      group('Jobs', l.map(jobRow).join(''), { n: l.length }) +
      group('Said here', says(id).slice(0, 5).map(beatRow).join('')) +
      (r.main ? places() : '')
    );
  }
  return '';
}
// The other rooms, and who took someone aside.
export function places() {
  const top = groupOf(S.cur),
    rooms = [...S.threads.values()]
      .filter(t => t.room?.from === top.id && !t.archived && t.id !== S.cur.id)
      .sort((a, b) => b.at.localeCompare(a.at)),
    row = t => {
      let l = t.seats.filter(s => !s.away && !s.muted);
      const by = t.seats.find(s => soulOf(t, s) === t.room.by);
      return `<div class="nook" data-do="open" data-id="${t.id}" role="button" tabindex="0"><div class="grow"><b class="cut">${esc(t.room.pair ? list((l = t.seats.filter(s => s.away !== 'left')).map(s => s.name)) : t.title)}</b><small class="cut">${t.room.pair ? `${t.count} ${t.count === 1 ? 'message' : 'messages'}` : esc(t.room.purpose || (by ? `${by.name} runs it` : ''))}</small></div>${t.busy ? '<span class="spin"></span>' : ''}<span class="pairfaces">${l
        .slice(0, 5)
        .map(s => face(s, 'small'))
        .join('')}</span></div>`;
    };
  return (
    group(
      'Rooms',
      rooms
        .filter(t => !t.room.pair)
        .map(row)
        .join(''),
      { n: rooms.filter(t => !t.room.pair).length },
    ) +
    group(
      'Just the two of them',
      rooms
        .filter(t => t.room.pair)
        .slice(0, 6)
        .map(row)
        .join(''),
    )
  );
}

/* ---------- what can be done from here ---------- */
const brings = (a, b) => (b === 'user' ? `Have ${V.name(a)} come to you` : `Bring ${V.name(a)} to ${V.name(b)}`);
const may = (what, a, b) => {
  const p = V?.who(a),
    q = V?.who(b);
  if (S.guest || V.past || !p || p.ice || a === 'user') return false;
  return what === 'bring' ? !!q && a !== b && !q.ice && !p.muted : !lonely(S.cur) && !p.muted && p.room !== b;
};
const hold = (on, p) => {
    frame.classList.toggle('holding', on);
    foot.lastChild.hidden = !on || !p?.sid || S.guest || p.ice;
  },
  zone = (x, y) => {
    const z = foot.lastChild,
      r = z.getBoundingClientRect(),
      on = !z.hidden && x > r.left && x < r.right && y > r.top && y < r.bottom;
    z.classList.toggle('over', on);
    return on ? 'ice' : null;
  };
function dropped(id, what, to, el) {
  const p = V.who(id);
  if (!p) return;
  if (what === 'bring') MAP.bring({ dataset: { a: id, b: to } });
  if (what === 'move') {
    const was = p.room,
      base = top().id,
      go = (r, more) =>
        api(`threads/${base}/move`, { soul: id, to: r }).then(
          () => note(`${p.name} goes to ${V.room(r)?.title ?? 'the other room'}`, more),
          e => note(e.message),
        );
    go(to, { label: 'Undo', run: () => go(was) });
  }
  if (what === 'ice') iceMenu(el ?? to, p.sid);
}
// Go to where something happened: the message, or the piece of work a step belongs to.
async function jump(r, n, o = {}) {
  if (r && r !== S.cur.id) {
    await open(r);
    if (S.cur?.id !== r) return;
  }
  if (innerWidth <= 1000) document.body.classList.add('noroom');
  if (o.ask) toQuestion(n);
  if (n) return go(n);
  const el =
    (o.act && document.querySelector(`#list [data-act="${CSS.escape(o.act)}"]`)) ||
    (o.g && document.querySelector(`#list [data-trace="${CSS.escape(o.g)}"]`));
  if (el) {
    el.scrollIntoView({ block: 'center' });
    el.classList.add('mp-found');
    setTimeout(() => el.classList.remove('mp-found'), 1400);
  } else if (o.after) go(o.after);
  else $('feed').scrollTop = $('feed').scrollHeight;
}
const beat = id => {
    for (const l of [...Object.values(V?.d.beats ?? {}), ...(V?.jobs ?? []).map(j => j.log)]) {
      const b = l.find(b => b.id === id);
      if (b) return b;
    }
  },
  choose = b => {
    const d = b.dataset;
    return jump(d.r, +d.n || 0, { ask: d.ask, act: d.actId });
  };
function wire() {
  root.addEventListener('pointerover', e => {
    const b = e.target.closest?.('[data-beat]:not(.said)');
    if (b) {
      const x = beat(b.dataset.beat);
      if (x) b.dataset.tip = hintBeat(x);
      return;
    }
    const s = e.target.closest?.('.mp-bars span');
    if (s) s.dataset.tip = spanSays(slices()[+s.dataset.i]);
  });
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-beat]'),
      x = b && beat(b.dataset.beat);
    if (x) {
      e.stopPropagation();
      return void jump(x.r, x.m, { g: x.g, act: x.id });
    }
    if (sel && !e.target.closest('[data-do], .mp-sheet, .mp-foot')) pick(null);
  });
  root.addEventListener('dblclick', e => {
    const r = e.target.closest('.fl-room');
    if (r && !e.target.closest('button') && r.dataset.id !== S.cur.id) open(r.dataset.id);
  });
  const time_ = foot.querySelector('.mp-time'),
    line = time_.firstChild,
    pin = foot.querySelector('.mp-at');
  let held = false;
  const to = e => {
    const r = line.getBoundingClientRect();
    toSlice(Math.max(0, Math.min(slices().length - 1, Math.floor(((e.clientX - r.left) / r.width) * slices().length))));
  };
  time_.addEventListener('pointerdown', e => {
    if (e.button || e.target.closest('button')) return;
    stop();
    held = true;
    time_.setPointerCapture(e.pointerId);
    to(e);
  });
  time_.addEventListener('pointermove', e => {
    if (held) to(e);
  });
  for (const k of ['pointerup', 'pointercancel'])
    time_.addEventListener(k, () => {
      held = false;
    });
  root.addEventListener(
    'pointerdown',
    e => {
      if (film && !e.target.closest('.mp-play')) stop();
    },
    true,
  );
  root.addEventListener('keydown', e => {
    if (e.target.closest('input, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key,
      done = () => {
        e.preventDefault();
        e.stopPropagation();
      },
      one = V?.who(e.target.closest('[data-k^="seat:"]')?.dataset.k.slice(5));
    if (film && k !== 'r') stop();
    if ((k === 'Enter' || k === ' ') && e.target.matches('[role=button]')) {
      done();
      return e.target.click();
    }
    if (k === 'Escape') {
      if (!sel && at === null && !main?.past?.()) return;
      done();
      return sel ? pick(null) : back();
    }
    if (e.target === pin) {
      const d = { ArrowLeft: -1, ArrowRight: 1, PageUp: -8, PageDown: 8 }[k];
      if (d) {
        done();
        return toSlice(Math.max(0, index() + d));
      }
      if (k === 'Home') {
        done();
        return toSlice(0);
      }
      if (k === 'End') {
        done();
        return back();
      }
    }
    if (k === '[' || k === ']') {
      done();
      toSlice(Math.max(0, index() + (k === '[' ? -1 : 1)));
    } else if (k === 'n' && V?.asks.length) {
      done();
      MAP.mapNeed();
    } else if (k === 'r' && kind() !== 'weave') {
      done();
      play();
    } else if (k === 'i' && one?.sid && !S.guest) {
      done();
      iceMenu(e.target, one.sid);
    } else if (k === 'm' && one?.sid) {
      done();
      document.querySelector(`[data-do=askSeat][data-id="${CSS.escape(one.sid)}"]`)?.click();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else drawMap();
  });
}
const pick = k => {
  sel = k && k !== sel ? k : null;
  draw();
};
export const MAP = {
  mapPick: b => pick(b.dataset.k || null),
  mapJump: choose,
  mapNow: back,
  mapPlay: play,
  mapThere: () => {
    const l = slices().slice(0, index() + 1),
      s = l.findLast(s => s?.n);
    if (s) jump(D.id, s.n);
  },
  mapNeed: () => {
    const a = V.asks[0];
    if (a) jump(a.r, a.n, { ask: !a.k, act: a.id });
  },
  mapAnswer: b => {
    const a = V.asks.find(a => a.r === b.dataset.r && a.n === +b.dataset.n),
      text = a?.of?.[+b.dataset.i];
    if (!text) return;
    b.closest('.mp-ask').classList.add('sent');
    api(`threads/${a.r}/say`, { text, reply: { n: a.n, k: 0, values: [text] } }).then(
      () => soon(0),
      e => {
        b.closest('.mp-ask')?.classList.remove('sent');
        note(e.message);
      },
    );
  },
  mapMore: b => {
    const r = b.getBoundingClientRect();
    b.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left, clientY: r.bottom + 4 }),
    );
  },
  mapMenu: b =>
    menu(
      b,
      [
        ...option('map').of.map(([k, label]) => ({
          label,
          sub: SUB[k],
          icon: SIGN[k],
          on: kind() === k,
          run: () => put('map', k),
        })),
        '-',
        ...[
          [false, 'Since you wrote'],
          [true, 'Whole thread'],
        ].map(([v, label]) => ({
          label,
          icon: ui[v ? 'history' : 'clock'],
          on: whole === v,
          run: () => {
            whole = v;
            store.mapWhole = v ? 'on' : 'off';
            if (at !== null) back();
            draw();
          },
        })),
      ],
      { end: true },
    ),
  // Whoever is named says what they think of the other one's last words, in the room both are in.
  bring: b => {
    const { a, b: to } = b.dataset,
      p = V.who(a),
      q = V.who(to),
      base = top().id;
    if (!p || !q) return;
    if (p.ice || q.ice) return note(`${(p.ice ? p : q).name} is on ice`);
    api(`threads/${base}/together`, { a, b: to }).then(
      r => {
        note(
          to === 'user'
            ? `${p.name} comes to you`
            : r.busy
              ? `${p.name} takes ${q.name} in on what is going on, without stopping`
              : `${p.name} goes to ${q.name}`,
          { label: 'Undo', run: () => MAP.part(b) },
        );
        load();
      },
      e => note(e.message),
    );
  },
  part: b =>
    api(`threads/${top().id}/together`, { a: b.dataset.a, b: b.dataset.b, off: true }).then(
      () => load(),
      e => note(e.message),
    ),
};
export const SUB = {
  floor: 'Who is with whom, and who needs you',
  weave: 'How it got here, newest first',
  engine: 'How far every job is',
};
document.addEventListener('dress', () => {
  if (!hidden()) drawMap();
});
