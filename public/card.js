// The work card: one row for each person with a part. While they work it stands at the end of the chat, below whatever was said since, so there is always something to see; when everything is in it goes back under the message that started it and folds to one line. The words come from parts.js.
import {
  S,
  $,
  esc,
  node,
  oncePerFrame,
  ui,
  api,
  face,
  person,
  soulOf,
  seat,
  busyState,
  byNumber,
  calm,
  whileSeen,
  clock,
} from './core.js';
import { cardOf, now as says, requestOf, requests, resultOf } from './parts.js';
import { partLine } from './trace.js';
import { story, time } from './steps.js';
const FRESH = 45_000; // a step this long over is no longer what they do
let map = null,
  at = null;
export const stale = () => {
  map = null;
};
const alone = () => !!(S.cur.room || S.cur.dm || S.side),
  reqs = () => {
    if (at !== S.cur) {
      at = S.cur;
      map = null;
      rowed.clear();
    }
    return (map ??= S.guest
      ? new Map()
      : requests({ messages: S.cur.messages, jobs: S.cur.jobs ?? [], here: S.cur.id, inside: alone() }));
  };
const ended = s => +new Date(s.at) + (s.ms ?? 0),
  soulIn = (t, s) => s && soulOf(t, s),
  seatOf = (t, soul) => t?.seats.find(s => soulOf(t, s) === soul),
  away = j => (j?.room && j.room !== S.cur.id ? S.threads.get(j.room) : null);
// What the page knows about somebody at this moment, here or in the room their part is made in.
export function nowOf(soul, j) {
  const t = away(j),
    s = seatOf(t ?? S.cur, soul);
  if (!s) return null;
  if (t) {
    const step = t.did?.last?.findLast(x => x.by === s.id);
    return { busy: t.busy && !!step, step };
  }
  const v = S.cur.live.find(v => v.id === s.id),
    step = busyState(v) && S.cur.trace?.findLast(g => g.by === s.id && g.open && !g.m)?.last.at(-1);
  return (
    v && {
      busy: busyState(v) || !!v.waits,
      waits: busyState(v) ? null : v.waits,
      state: v.state,
      error: v.state === 'error',
      held: S.cur.acts?.some(a => a.by === s.id && a.state === 'waiting'),
      step: step && (step.s === 'running' || Date.now() - ended(step) < FRESH) ? step : null,
    }
  );
}
// What came of a part so far, counted from the steps themselves: nobody has to report it.
function didOf(j) {
  const sum = {};
  let plus = 0,
    minus = 0;
  for (const g of S.cur.trace ?? []) {
    if (g.job !== j.id) continue;
    for (const [k, n] of Object.entries(g.sum ?? {})) if (typeof n === 'number') sum[k] = (sum[k] ?? 0) + n;
    plus += g.plus ?? 0;
    minus += g.minus ?? 0;
  }
  return Object.keys(sum).length ? { text: story(sum), plus, minus } : '';
}
const nameFor = soul => person(soul)?.name ?? null,
  leadOf = m => (m?.takes?.length === 1 ? m.takes[0] : null);
export const ctx = (o = {}) => ({
  jobs: S.cur.jobs ?? [],
  name: nameFor,
  now: nowOf,
  did: didOf,
  T: Date.now(),
  stopped: S.cur.stopped && !S.cur.live.some(busyState),
  ...o,
});
const landed = l =>
  Math.max(0, ...l.filter(j => j.state === 'done' && !j.look).map(j => +new Date(j.landed ?? j.at) || 0));
// Everything is in, and somebody is still putting it together for the user.
function closing(l, m, t) {
  if (t) {
    const by = !t.room.work.done && t.busy && t.did?.last?.at(-1)?.by;
    return by
      ? soulIn(
          t,
          t.seats.find(s => s.id === by),
        )
      : null;
  }
  const last = landed(l),
    told = id => S.cur.messages.some(x => x.n > m.n && x.from === id && +new Date(x.at) >= last),
    by = [leadOf(m), ...S.cur.seats.filter(s => l.some(j => j.by === soulOf(S.cur, s))).map(s => s.id)].find(
      id => id && busyState(S.cur.live.find(v => v.id === id)) && !told(id),
    );
  return by ? soulIn(S.cur, seat(by)) : null;
}
// A room that was opened for this, before anything in it is on the list: whoever is at it, and what they do.
function bare(t) {
  const w = t.room.work,
    over = !!w.done,
    rows =
      over || !t.busy
        ? []
        : (t.did?.last ?? []).map(s => {
            const p = t.seats.find(x => x.id === s.by);
            return {
              id: `r-${s.by}`,
              kind: 'doing',
              busy: true,
              who: soulIn(t, p),
              name: p?.name ?? 'Someone',
              title: says({ busy: true, step: s }),
              says: '',
              why: '',
              did: '',
              time: '',
            };
          });
  return {
    over,
    n: 0,
    inn: 0,
    head: over ? 'Done' : t.stopped ? 'Stopped' : t.busy ? 'At work' : 'Waiting',
    took: time((over ? new Date(w.done) : Date.now()) - new Date(w.at)),
    rows,
    done: [],
    going: !over && t.busy && !t.stopped,
    makers: t.seats
      .filter(s => !s.away || over)
      .slice(0, 5)
      .map(s => soulOf(t, s)),
    ids: [],
  };
}
export function model(n) {
  const l = reqs().get(n),
    m = byNumber(n),
    t = m?.room ? S.threads.get(m.room) : null,
    room = t?.room?.work?.n === n ? t : null,
    c =
      (l && cardOf(l, ctx({ closing: closing(l, m, room), ...(room ? { stopped: room.stopped } : {}) }))) ||
      (room && bare(room));
  if (!c) return null;
  c.room = room;
  c.asks = room && !c.over ? (room.cards ? 'Has a question for you' : room.asks ? 'Needs your yes' : '') : '';
  if (c.over && l) {
    let plus = 0,
      minus = 0;
    for (const g of S.cur.trace ?? [])
      if (c.ids.includes(g.job)) {
        plus += g.plus;
        minus += g.minus;
      }
    if (room?.did) ({ plus, minus } = room.did);
    Object.assign(c, { plus, minus });
  }
  return c;
}
// The newest request that is still being worked on, in the words of its card.
export function underway() {
  for (const n of [...reqs().keys()].sort((a, b) => b - a)) {
    const c = model(n);
    if (c && !c.over && c.n > 1 && c.people.length) return { n, head: c.head };
  }
  return null;
}
export const carded = n =>
  reqs().has(n) ||
  (!!S.threads.get(byNumber(n)?.room)?.room?.work && S.threads.get(byNumber(n).room).room.work.n === n);
// The message a job stands under, seen from here.
export const homeOf = j =>
  S.guest || !j.id || (alone() && j.room !== S.cur.id)
    ? null
    : requestOf(j, { messages: S.cur.messages, jobs: S.cur.jobs ?? [], here: S.cur.id });
// The message with the result, for the request it belongs to.
export function results(real) {
  const out = new Set();
  for (const [n, l] of reqs()) {
    const parts = l.filter(j => !j.look && !['dropped', 'offered'].includes(j.state));
    if (!parts.length || parts.some(j => j.state !== 'done')) continue;
    const r = resultOf({ messages: S.cur.messages, n, landed: landed(parts), lead: leadOf(byNumber(n)), real });
    if (r) out.add(r);
  }
  return out;
}

/* ---------- drawing: only what says something else than before is touched ---------- */
export const put = (e, t) => {
    if (e._t !== t) {
      e._t = t;
      e.textContent = t;
      e.hidden = !t;
    }
  },
  html = (e, h) => {
    if (e._h !== h) {
      e._h = h;
      e.innerHTML = h;
    }
  };
const openRows = new Set(),
  openCards = new Set(),
  key = n => `${S.cur.id} ${n}`,
  faceOf = (soul, cls = 'small') => {
    const s = person(soul);
    return s ? face(s, cls) : '';
  };
export const ring = r =>
  r.part === null || r.part === undefined
    ? ''
    : `<svg class="ring${r.over ? ' over' : ''}" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="6" pathLength="100" stroke-dasharray="${Math.max(3, Math.round(r.part * 100))} 100"/></svg>`;
export const crowd = l =>
  `<span class="wk-crowd">${l
    .slice(0, 5)
    .map(s => faceOf(s, 'small'))
    .join('')}</span>`;
function rowEl(r) {
  const el = node(
      `<div class="wk-row" data-part="${esc(r.id)}"><button class="wk-go" data-do="wkRow" data-id="${esc(r.id)}" aria-expanded="false"><span class="wk-face"></span><span class="wk-what"><span class="wk-t"><b></b><span></span></span><span class="wk-says"></span><span class="wk-now"></span><span class="wk-did"></span><span class="wk-why"></span></span><span class="wk-far"><span></span><i></i></span></button></div>`,
    ),
    [f, what, far] = el.firstElementChild.children;
  Object.assign(el, {
    _kind: r.kind === 'done' ? 'done' : 'on',
    _f: f,
    _name: what.children[0].children[0],
    _title: what.children[0].children[1],
    _says: what.children[1],
    _now: what.children[2],
    _did: what.children[3],
    _why: what.children[4],
    _time: far.children[0],
    _ring: far.children[1],
  });
  return el;
}
function drawRow(el, r) {
  const done = r.kind === 'done',
    cls = `wk-row ${r.kind}${r.busy ? ' busy' : ''}`;
  if (el.className !== cls) el.className = cls;
  html(el._f, done ? ui.check : faceOf(r.who) || ui.circle);
  put(el._name, done ? '' : r.name);
  put(el._title, r.title);
  put(el._says, r.voice ?? '');
  put(el._now, r.says);
  html(
    el._did,
    r.did
      ? `<span>${esc(r.did.text)}</span>${r.did.plus ? `<ins>+${r.did.plus}</ins>` : ''}${r.did.minus ? `<del>−${r.did.minus}</del>` : ''}`
      : '',
  );
  el._did.hidden = !r.did;
  put(el._why, r.why && !done && !r.did && !r.voice ? r.why : '');
  put(el._time, r.time);
  html(el._ring, done ? faceOf(r.who, 'small') : ring(r));
  const still = r.kind === 'closing' || r.id.startsWith('r-');
  el.firstElementChild.disabled = still;
  if (openRows.has(r.id) !== !!el._in && !still) {
    if (openRows.has(r.id)) inside(el, r.id);
    else {
      el._in.remove();
      el._in = null;
      el.firstElementChild.setAttribute('aria-expanded', 'false');
    }
  }
}
function sync(box, rows) {
  const was = new Map([...box.children].map(e => [e.dataset.part, e]));
  let i = 0;
  for (const r of rows) {
    let el = was.get(r.id);
    const kind = r.kind === 'done' ? 'done' : 'on';
    if (el && el._kind !== kind) {
      el.remove();
      el = null;
    }
    if (!el) {
      el = rowEl(r);
      if (box._drawn && !calm()) el.classList.add('new');
    }
    was.delete(r.id);
    if (box.children[i] !== el) box.insertBefore(el, box.children[i] ?? null);
    i++;
    drawRow(el, r);
  }
  for (const e of was.values()) e.remove();
  box._drawn = true;
}
function make(n) {
  const el = node(
      `<section class="wk" data-g="${n}-w" data-wk="${n}" aria-label="The work on this"><header class="wk-head"><button class="wk-sum" data-do="wkFold"><span class="wk-sign"></span><b></b><small></small><span class="wk-end"></span><span class="chev">${ui['chevron-right']}</span></button><span class="wk-way"></span></header><div class="wk-bar"><i></i></div><div class="wk-in"></div><button class="wk-old" data-do="wkOld"></button><div class="wk-rows"></div><button class="wk-later" data-do="wkBoard"></button></section>`,
    ),
    [head, bar, inn, old, rows, later] = el.children;
  Object.assign(el, { _head: head, _bar: bar, _inn: inn, _old: old, _rows: rows, _later: later });
  return el;
}
function draw(el, n) {
  const c = model(n);
  if (!c) {
    el.remove();
    return;
  }
  const open = openCards.has(key(n)),
    one = c.n === 1 && !c.over,
    [sum, way] = el._head.children,
    [sign, head, more, end] = sum.children;
  el._live = !c.over;
  el._going = !!c.going;
  el.classList.toggle('over', c.over);
  el.classList.toggle('one', one);
  el.classList.toggle('open', open);
  sum.disabled = !c.over || !c.done.length;
  sum.setAttribute('aria-expanded', open);
  html(sign, c.over ? ui['circle-check'] : '');
  put(head, c.asks || (one ? '' : c.head));
  put(more, c.over ? c.took : c.n ? '' : c.took);
  html(
    end,
    c.over
      ? `${c.plus ? `<ins>+${c.plus}</ins>` : ''}${c.minus ? `<del>−${c.minus}</del>` : ''}${crowd(c.makers)}`
      : '',
  );
  html(
    way,
    c.room
      ? `<button class="wk-door" data-do="open" data-id="${esc(c.room.id)}" data-tip="${esc(c.room.title)}">${ui['door-open']}Open the room</button>`
      : '',
  );
  el._head.hidden = one && !c.asks && !c.room;
  el._bar.hidden = c.over || c.n < 2;
  el._bar.firstElementChild.style.width = `${Math.round((100 * c.inn) / Math.max(1, c.n))}%`;
  const fold = c.folded && !c.over && !open,
    shown = c.over ? open : !fold;
  el._old.hidden = !c.folded || c.over;
  if (!el._old.hidden)
    html(
      el._old,
      `${ui.check}<span>${fold ? `${c.inn} parts are in` : 'Fold what is in'}</span><span class="grow"></span>${fold ? crowd(c.makers) : ''}<span class="chev">${ui['chevron-right']}</span>`,
    );
  el._old.setAttribute('aria-expanded', !fold);
  el._inn.hidden = !shown;
  if (shown) sync(el._inn, c.done);
  el._rows.hidden = c.over;
  if (!c.over) sync(el._rows, c.rows);
  put(el._later, !c.over && c.later ? `${c.later} more after that` : '');
}
export function cardAfter(n) {
  if (!carded(n) || $('live').querySelector(`[data-wk="${n}"]`)) return [];
  const el = make(n);
  draw(el, n);
  return model(n) ? [el] : [];
}
// Where each card belongs now. At most two at the end: more than that would push the conversation itself away.
const LOW = 2;
function stand() {
  const live = $('live'),
    cards = [...$('feed').querySelectorAll('.wk')];
  for (const n of reqs().keys())
    if (!cards.some(e => +e.dataset.wk === n) && model(n)?.going) {
      const [el] = cardAfter(n);
      if (el) cards.push(el);
    }
  const low = cards
      .filter(e => e._going)
      .sort((a, b) => a.dataset.wk - b.dataset.wk)
      .slice(-LOW),
    out = cards.filter(e => !low.includes(e) && e.parentNode !== $('list'));
  if (!out.length && low.every((e, i) => live.children[i] === e)) return;
  // Whoever was at the end stays there: a card that moves is not somebody scrolling away.
  const feed = $('feed'),
    end = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 80;
  low.forEach((e, i) => {
    if (live.children[i] !== e) live.insertBefore(e, live.children[i] ?? null);
  });
  for (const e of out) {
    const m = $('list').querySelector(`.msg[data-n="${e.dataset.wk}"]`);
    m ? m.after(e) : e.remove();
  }
  if (end) feed.scrollTop = feed.scrollHeight;
}
// Whoever has a row that says what they do needs no second box for it further down.
const rowed = new Set();
let tell = () => {};
export const onRowed = f => {
  tell = f;
};
export const hasRow = id => rowed.has(id);
function count() {
  const next = new Set();
  for (const [, l] of reqs())
    if (l.some(j => ['doing', 'check'].includes(j.state)))
      for (const j of l)
        if ((j.state === 'doing' && !away(j)) || (j.state === 'check' && !away(j))) {
          const s = seatOf(S.cur, j.state === 'doing' ? j.by : j.checker);
          if (s) next.add(s.id);
        }
  const turned = [...S.cur.seats].filter(s => next.has(s.id) !== rowed.has(s.id));
  rowed.clear();
  for (const id of next) rowed.add(id);
  for (const s of turned) tell(s.id);
}
export const counted = () => {
  reqs();
  count();
  stand();
};
const asked = new Set();
const redraw = oncePerFrame(() => {
  if (!S.cur || S.deck) return asked.clear();
  const every = asked.delete('all');
  if (every) count();
  for (const el of $('feed').querySelectorAll('.wk')) if (every || el._live) draw(el, +el.dataset.wk);
  stand();
});
// Many things happen in one moment. The cards are drawn once for all of them, and only those that can still change.
export function touch(all) {
  if (all) asked.add('all');
  redraw();
}
whileSeen(10_000, () => {
  if (S.cur && $('feed').querySelector('.wk:not(.over)')) touch();
});

/* ---------- one part, opened: what was noted, what came of it, and every step ---------- */
async function inside(el, id) {
  const j = S.cur.jobs?.find(x => x.id === id);
  if (!j) return;
  el.firstElementChild.setAttribute('aria-expanded', 'true');
  const box = node('<div class="wk-more"></div>');
  el._in = box;
  const room = away(j),
    texts = [
      j.log?.length && ['Noted on the way', j.log.slice(-3).join('\n')],
      j.result && ['What came of it', j.result],
      j.heads && ['Good to know', j.heads],
      j.note && j.state !== 'done' && !j.voice && ['Last word on it', j.note],
    ].filter(Boolean);
  const told = j.voice?.length > 1 && j.state !== 'done' ? j.voice : [];
  box.innerHTML = `${told.length ? `<ol class="wk-told">${told.map(v => `<li><time>${clock(v.at)}</time><span>${esc(v.text)}</span></li>`).join('')}</ol>` : ''}${texts.map(([t, x]) => `<h4>${t}</h4><p>${esc(x)}</p>`).join('')}<div class="wk-steps"></div><div class="wk-does"><button class="btn sm" data-do="wkBoard" data-id="${esc(id)}">Show on the board</button></div>`;
  el.append(box);
  let l = S.cur.trace ?? [];
  if (room) l = await api(`threads/${room.id}/trace`).catch(() => []);
  if (!box.isConnected) return;
  box.querySelector('.wk-steps').append(
    ...l
      .filter(g => g.job === id)
      .slice(-6)
      .map(g => partLine(g, room?.id ?? S.cur.id)),
  );
}
export const CARD = {
  wkRow: b => {
    const id = b.dataset.id;
    openRows.has(id) ? openRows.delete(id) : openRows.add(id);
    touch(true);
  },
  wkFold: b => {
    const k = key(b.closest('.wk').dataset.wk);
    openCards.has(k) ? openCards.delete(k) : openCards.add(k);
    touch(true);
  },
  wkOld: b => CARD.wkFold(b),
  wkBoard: b => document.dispatchEvent(new CustomEvent('tojob', { detail: b.dataset.id })),
};
