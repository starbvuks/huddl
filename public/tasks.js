// The board: one card for each job, in the column its state says. A card is an element that stays; only what says something else than before is touched. The columns come from lanes.js, the words from parts.js.
import {
  S,
  $,
  esc,
  node,
  oncePerFrame,
  ui,
  act,
  api,
  note,
  menu,
  face,
  person,
  soulOf,
  ib,
  calm,
  whileSeen,
} from './core.js';
import { LANES, can, few, laneOf, lanes, placed, same } from './lanes.js';
import { rowOf, title, waitsFor } from './parts.js';
import { ctx, html, put, ring } from './card.js';
const SHORT = { next: 10, doing: 30, check: 30, done: 4 },
  LONG = 14,
  cards = new Map(),
  open = new Set(),
  whole = new Set();
let at = null,
  cols = null,
  drag = null,
  adding = null;
// With room for it, the columns stand side by side.
const wide = () => $('room').offsetWidth > 640,
  most = k => (whole.has(k) ? 1e9 : wide() ? Math.max(LONG, SHORT[k]) : SHORT[k]),
  jobOf = id => S.cur.jobs?.find(j => j.id === id),
  far = j => (j.room && j.room !== S.cur.id ? S.threads.get(j.room) : null);
// Whoever could have it: the people of the room it is made in.
const crew = (j, but) => {
  const t = (j && far(j)) || S.cur;
  return t.seats
    .filter(s => !s.muted && !s.ice && s.away !== 'left' && soulOf(t, s) !== but)
    .map(s => ({ soul: soulOf(t, s), s }));
};

/* ---------- one card ---------- */
function cardEl(id) {
  const el = node(
      `<article class="tk" data-job="${esc(id)}"><button class="tk-go" data-do="tkOpen" data-id="${esc(id)}" aria-expanded="false"><span class="tk-t"></span><span class="tk-foot"><span class="tk-face"></span><span class="tk-say"><b></b><span></span></span><span class="tk-far"><span></span><i></i></span></span></button>${ib('ellipsis', 'What you can do', `data-do="tkMenu" data-id="${esc(id)}" aria-haspopup="menu"`, 'tk-dots')}</article>`,
    ),
    [t, foot] = el.firstElementChild.children,
    [f, say, time] = foot.children;
  return Object.assign(el, {
    _go: el.firstElementChild,
    _t: t,
    _f: f,
    _name: say.children[0],
    _now: say.children[1],
    _time: time.children[0],
    _ring: time.children[1],
  });
}
function drawCard(el, j) {
  const r = rowOf(j, ctx()),
    lane = laneOf(j),
    cls = `tk ${r.kind}${r.busy ? ' busy' : ''}${open.has(j.id) ? ' open' : ''}${lane === 'next' ? ' mine' : ''}`,
    extra = ['lit', 'lifted', 'new'].filter(c => el.classList.contains(c)).join(' '),
    full = extra ? `${cls} ${extra}` : cls;
  if (el.className !== full) el.className = full;
  const eye = r.kind === 'check' && r.eye,
    who = r.who ?? null,
    room = far(j),
    says = r.says;
  put(el._t, title(j));
  html(
    el._f,
    [who, eye]
      .filter(Boolean)
      .map(x => (person(x) ? face(person(x), 'tiny') : ''))
      .join(''),
  );
  put(el._name, r.name);
  put(el._now, room && r.kind !== 'done' ? `${says}, in ${room.title}` : says);
  put(el._time, r.time.replace(/, said .*/, ''));
  html(el._ring, ring(r));
  const tip = r.over ? `Said ${j.minutes} min` : '';
  if ((el._time.parentElement.dataset.tip ?? '') !== tip) {
    if (tip) el._time.parentElement.dataset.tip = tip;
    else delete el._time.parentElement.dataset.tip;
  }
  if (el._form) return;
  if (open.has(j.id)) inside(el, j, r);
  else if (el._in) {
    el._in.remove();
    el._in = null;
    el._go.setAttribute('aria-expanded', 'false');
  }
}
// Opened: why it is theirs, what they were told, what was noted, what came of it. Nothing that the card says already.
function inside(el, j, r) {
  el._go.setAttribute('aria-expanded', 'true');
  el._in ??= el.appendChild(node('<div class="tk-in"></div>'));
  const words = String(j.words ?? '').trim(),
    waits = waitsFor(j, S.cur.jobs),
    parts = [
      r.why && ['Why them', r.why],
      words && words !== j.title && ['What they were asked', words],
      j.log?.length && ['Noted on the way', j.log.slice(-3).join('\n')],
      j.result && ['What came of it', j.result],
      j.heads && ['Good to know', j.heads],
      j.note && j.state !== 'done' && ['Last word on it', j.note],
    ].filter(Boolean);
  html(
    el._in,
    `${waits.length ? `<h4>Waits for</h4>${waits.map(w => `<button class="tk-link cut" data-do="tkShow" data-id="${esc(w.id)}">${esc(title(w))}</button>`).join('')}` : ''}${parts.map(([t, x]) => `<h4>${t}</h4><p>${esc(x)}</p>`).join('')}` ||
      '<p>Nothing was noted about this one.</p>',
  );
}

/* ---------- the columns ---------- */
function start() {
  cards.clear();
  open.clear();
  whole.clear();
  adding = null;
  const box = node('<div class="lanes"></div>');
  $('tasks').replaceChildren(box);
  box.append(
    ...LANES.map(([k, name]) =>
      node(
        `<section class="lane" data-lane="${k}"><header><b>${name}</b><span class="n"></span><span class="grow"></span>${k === 'next' && !S.guest ? ib('plus', 'Add a card', 'data-do="tkAdd"') : ''}</header><div class="lane-new"></div><div class="lane-in"></div><button class="morebtn" data-do="tkMore" data-lane="${k}"></button></section>`,
      ),
    ),
  );
  cols = new Map(
    [...box.children].map(el => [
      el.dataset.lane,
      Object.assign(el, {
        _n: el.querySelector('.n'),
        _in: el.querySelector('.lane-in'),
        _more: el.lastElementChild,
        _new: el.querySelector('.lane-new'),
      }),
    ]),
  );
}
const settle = (box, kids) => {
  kids.forEach((k, i) => {
    if (box.children[i] !== k) box.insertBefore(k, box.children[i] ?? null);
  });
  while (box.children.length > kids.length) box.lastElementChild.remove();
};
let model = [];
// True when there is anything to show.
export function drawTasks(show) {
  const box = $('tasks'),
    c = S.cur,
    jobs = c?.jobs ?? [];
  if (!c || !show) {
    box.hidden = true;
    return false;
  }
  if (at !== c.id) {
    at = c.id;
    start();
  }
  if (drag?.on) return true;
  model = lanes({ messages: c.messages, jobs, here: c.id });
  const any = model.some(l => l.n) || !!adding;
  box.hidden = !any;
  if (!any) return false;
  const seen = new Set();
  for (const l of model) {
    const col = cols.get(l.key),
      first = !col._drawn,
      lim = most(l.key),
      shown = few(l.groups, l.n <= lim + 2 ? l.n : lim); /* a button that brings two more is no shorter than the two */
    col._drawn = true;
    col.classList.toggle('none', !l.n && !(adding && l.key === 'next'));
    put(col._n, l.n ? String(l.n) : '');
    const old = new Map([...col._in.children].map(g => [g.dataset.key, g]));
    const kids = shown.map(g => {
      let el = old.get(g.key);
      if (!el?._list) {
        el = node(
          `<div class="lane-g" data-key="${esc(g.key)}"><button class="lane-t cut"></button><div class="lane-l"></div></div>`,
        );
        el._head = el.children[0];
        el._list = el.children[1];
      }
      put(el._head, g.title);
      el._head.disabled = g.n === null;
      if (g.n !== null) Object.assign(el._head.dataset, { do: 'goto', n: g.n });
      settle(
        el._list,
        g.jobs.map(j => {
          let k = cards.get(j.id);
          if (!k) {
            k = cardEl(j.id);
            cards.set(j.id, k);
            if (!first && !calm()) k.classList.add('new');
          }
          seen.add(j.id);
          drawCard(k, j);
          return k;
        }),
      );
      return el;
    });
    if (!kids.length)
      kids.push(old.get('') ?? node(`<p class="lane-none" data-key="">${LANES.find(([k]) => k === l.key)[2]}</p>`));
    settle(col._in, kids);
    const hid = l.n - shown.reduce((n, g) => n + g.jobs.length, 0);
    col._more.hidden = !hid && !whole.has(l.key);
    if (!col._more.hidden) put(col._more, hid ? `Show ${hid} more` : 'Show fewer');
  }
  for (const [id, el] of cards)
    if (!seen.has(id)) {
      el.remove();
      cards.delete(id);
    }
  return true;
}
// Steps come many times a second. Only the cards of whoever is at something can say anything else after one.
const redraw = oncePerFrame(() => {
  if (at !== S.cur?.id || drag?.on) return;
  for (const [id, el] of cards) {
    const j = jobOf(id);
    if (j && el.isConnected && ['doing', 'check'].includes(j.state)) drawCard(el, j);
  }
});
export function touchTasks() {
  if ($('tasks').hidden || $('board').hidden || document.hidden || !cards.size) return;
  redraw();
}
whileSeen(10_000, touchTasks);
// Brings one card into view, opened, wherever it is.
export function showCard(id) {
  const j = jobOf(id),
    k = j && laneOf(j);
  if (!k) return;
  open.add(id);
  if (!cards.has(id)) whole.add(k);
  drawTasks(true);
  const el = cards.get(id);
  if (!el) return;
  el.scrollIntoView({ block: 'center' });
  el.classList.add('lit');
  setTimeout(() => el.classList.remove('lit'), 1400);
}

/* ---------- writing: a new card, or other words for one ---------- */
const send = body => api(`threads/${S.cur.id}/job`, body);
function form(j, done) {
  const el = node(
      `<form class="tk-form"><textarea class="tk-title" rows="1" maxlength="160" placeholder="What should be done?" aria-label="What should be done?"></textarea><textarea class="tk-words" rows="1" maxlength="6000" placeholder="What they should know (optional)" aria-label="What they should know"></textarea><footer>${j ? '' : '<button type="button" class="tk-to"></button>'}<span class="grow"></span><button type="button" class="btn sm" data-x>Cancel</button><button class="btn sm main">${j ? 'Save' : 'Add'}</button></footer></form>`,
    ),
    [t, w] = el.querySelectorAll('textarea'),
    to = el.querySelector('.tk-to'),
    go = el.querySelector('.main');
  let who = null;
  const size = () => {
      for (const x of [t, w]) {
        x.style.height = 'auto';
        x.style.height = `${Math.min(220, x.scrollHeight)}px`;
      }
      go.disabled = !t.value.trim();
    },
    name = () => {
      if (to)
        to.innerHTML = `${who ? face(person(who), 'tiny') : ui.users}<span class="cut">${who ? esc(person(who).name) : 'Whoever is free'}</span>${ui['chevron-down']}`;
    };
  if (j) {
    t.value = j.title;
    w.value = j.words && j.words !== j.title ? j.words : '';
  }
  name();
  el.addEventListener('input', size);
  el.querySelector('[data-x]').onclick = () => done();
  if (to)
    to.onclick = () =>
      menu(to, [
        {
          label: 'Whoever is free',
          on: !who,
          run: () => {
            who = null;
            name();
          },
        },
        ...crew(null).map(p => ({
          label: p.s.name,
          icon: face(p.s, 'tiny'),
          on: who === p.soul,
          run: () => {
            who = p.soul;
            name();
          },
        })),
      ]);
  el.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      done();
    } else if (e.key === 'Enter' && !e.isComposing && ((e.target === t && !e.shiftKey) || e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      if (!go.disabled) el.requestSubmit();
    }
  });
  el.addEventListener('submit', async e => {
    e.preventDefault();
    if (!t.value.trim() || el._busy) return;
    el._busy = true;
    go.disabled = true;
    try {
      await send(
        j
          ? { id: j.id, action: 'words', title: t.value, words: w.value || t.value }
          : { action: 'add', title: t.value, words: w.value, ...(who ? { to: who } : {}) },
      );
      if (j) done();
      else {
        t.value = w.value = '';
        t.focus();
        whole.add('next');
        drawTasks(true);
      }
    } catch (x) {
      note(x.message);
    }
    el._busy = false;
    if (el.isConnected) size();
  });
  el._size = () => {
    size();
    t.focus();
    t.setSelectionRange(t.value.length, t.value.length);
  };
  return el;
}
export function addCard() {
  if (!adding) {
    adding = form(null, () => {
      adding?.remove();
      adding = null;
      drawTasks(true);
      document.dispatchEvent(new Event('tasks'));
    });
    if (!drawTasks(true)) return;
    cols.get('next')._new.append(adding);
    document.dispatchEvent(new Event('tasks'));
  }
  adding._size();
  adding.scrollIntoView({ block: 'nearest' });
}
function change(id) {
  const el = cards.get(id),
    j = jobOf(id);
  if (!el || el._form) return;
  el._in?.remove();
  el._in = null;
  el.classList.add('edit');
  el._form = form(j, () => {
    el._form.remove();
    el._form = null;
    el.classList.remove('edit');
    const now = jobOf(id);
    if (now) drawCard(el, now);
    el._go.focus({ focusVisible: false });
  });
  el.append(el._form);
  el._form._size();
}

/* ---------- what the user does with a card ---------- */
const nextIds = () => model.find(l => l.key === 'next').groups.flatMap(g => g.jobs.map(j => j.id)),
  group = id =>
    model
      .find(l => l.key === 'next')
      .groups.find(g => g.jobs.some(j => j.id === id))
      ?.jobs.map(j => j.id) ?? [];
// It is shown where it was put at once. When the server says no, it goes back.
function reorder(ids) {
  if (same(ids, nextIds())) return;
  const was = new Map(S.cur.jobs.map(j => [j.id, j.rank]));
  ids.forEach((id, i) => {
    const j = jobOf(id);
    if (j) j.rank = i + 1;
  });
  drawTasks(true);
  send({ action: 'order', ids }).catch(e => {
    note(e.message);
    for (const j of S.cur.jobs) j.rank = was.get(j.id);
    drawTasks(true);
  });
}
const give = (id, to) =>
    send({ id, action: 'give', to }).then(
      () => note(`${person(to)?.name ?? 'They'} has it now`),
      e => note(e.message),
    ),
  step = (id, d) => {
    const g = group(id),
      i = g.indexOf(id),
      to = g[i + d];
    if (to) reorder(placed(nextIds(), id, d < 0 ? to : (g[i + 2] ?? after(to, id))));
  },
  after = (x, but) => {
    const l = nextIds().filter(i => i !== but);
    return l[l.indexOf(x) + 1] ?? null;
  };
const held = j => j.state === 'paused' || j.paused,
  people = (b, j) => {
    const l = crew(j, j.by ?? j.for);
    l.length
      ? menu(b, [
          { head: 'Give it to' },
          ...l.map(p => ({ label: p.s.name, icon: face(p.s, 'tiny'), run: () => give(j.id, p.soul) })),
        ])
      : note('Nobody else is listening here.');
  };
function doIt(b) {
  const j = jobOf(b.dataset.id);
  if (!j) return;
  const may = can(j),
    g = may.move ? group(j.id) : [],
    i = g.indexOf(j.id),
    room = far(j),
    n = model.flatMap(l => l.groups).find(g => g.jobs.some(x => x.id === j.id))?.n;
  menu(
    b,
    [
      may.give && { label: 'Give it to…', icon: ui.users, run: () => people(b, j) },
      may.words && { label: 'Change the words', icon: ui.pencil, run: () => change(j.id) },
      may.hold && {
        label: held(j) ? 'Go on with it' : 'Put it on hold',
        icon: ui[held(j) ? 'play' : 'pause'],
        run: () => act('job', { id: j.id, action: held(j) ? 'resume' : 'pause' }),
      },
      i > 0 && { label: 'Move up', icon: ui['arrow-up'], run: () => step(j.id, -1) },
      i >= 0 && i < g.length - 1 && { label: 'Move down', icon: ui['arrow-down'], run: () => step(j.id, 1) },
      room && {
        label: `Open ${room.title}`,
        icon: ui['door-open'],
        run: () => document.dispatchEvent(new CustomEvent('toroom', { detail: room.id })),
      },
      n && {
        label: 'Show in the chat',
        icon: ui['message-circle'],
        run: () => document.dispatchEvent(new CustomEvent('tomessage', { detail: n })),
      },
    ].filter(Boolean),
    { end: true },
  );
}
export const TASKS = {
  tkOpen: b => {
    const id = b.dataset.id;
    open.has(id) ? open.delete(id) : open.add(id);
    const j = jobOf(id),
      el = cards.get(id);
    if (j && el && !el._form) drawCard(el, j);
  },
  tkMenu: doIt,
  tkMore: b => {
    const k = b.dataset.lane;
    whole.has(k) ? whole.delete(k) : whole.add(k);
    drawTasks(true);
  },
  tkAdd: addCard,
  tkShow: b => showCard(b.dataset.id),
};

/* ---------- moving a card with the mouse ---------- */
// Onto a person, or to another place among what comes next. The card stays where it is until it is let go, so Esc or a slip changes nothing.
// A press that became a move is no click, also when it was given up half way and the button comes up later.
const FAR = 5;
let moved = false;
addEventListener(
  'click',
  e => {
    if (moved) {
      moved = false;
      e.stopPropagation();
      e.preventDefault();
    }
  },
  true,
);
addEventListener(
  'pointerdown',
  () => {
    moved = false;
  },
  true,
);
$('tasks')?.addEventListener('pointerdown', e => {
  const el = e.target.closest('.tk');
  if (!el || e.button || e.pointerType === 'touch' || S.guest || e.target.closest('.tk-dots, .tk-in, .tk-form')) return;
  const j = jobOf(el.dataset.job),
    may = j && can(j);
  if (!may || (!may.give && !may.move)) return;
  drag = { el, j, may, x: e.clientX, y: e.clientY, id: e.pointerId, on: false };
});
addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return;
  if (!drag.on) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < FAR) return;
    lift();
  }
  drag.cx = e.clientX;
  drag.cy = e.clientY;
  follow();
});
addEventListener('pointerup', e => {
  if (drag && e.pointerId === drag.id) drop(true);
});
addEventListener('pointercancel', () => drop(false));
addEventListener('blur', () => drop(false));
addEventListener(
  'keydown',
  e => {
    if (e.key === 'Escape' && drag?.on) {
      e.stopImmediatePropagation();
      e.preventDefault();
      drop(false);
    }
  },
  true,
);
function lift() {
  const d = drag,
    r = d.el.getBoundingClientRect();
  d.on = true;
  d.dx = d.x - r.left;
  d.dy = d.y - r.top;
  getSelection().removeAllRanges();
  document.body.classList.add('tk-drag');
  d.ghost = d.el.cloneNode(true);
  d.ghost.className = 'tk tk-ghost';
  d.ghost.querySelector('.tk-in')?.remove();
  d.ghost.style.width = `${r.width}px`;
  document.body.append(d.ghost);
  d.el.classList.add('lifted');
  d.line = node('<div class="tk-line"></div>');
  if (d.may.move) d.mates = group(d.j.id);
  const l = d.may.give ? crew(d.j, d.j.by ?? d.j.for) : [];
  if (l.length) {
    const p = $('board').getBoundingClientRect();
    d.dock = node(
      `<div class="tk-dock"><small>Give it to</small>${l.map(x => `<span class="tk-drop" data-soul="${esc(x.soul)}">${face(x.s, 'small')}<span class="cut">${esc(x.s.name)}</span></span>`).join('')}</div>`,
    );
    Object.assign(d.dock.style, {
      left: `${p.left + 10}px`,
      width: `${p.width - 20}px`,
      bottom: `${innerHeight - p.bottom + 10}px`,
    });
    document.body.append(d.dock);
  }
  d.roll = setInterval(roll, 16);
}
// Near the edge the board moves along.
function roll() {
  const d = drag;
  if (!d?.on || d.to) return;
  const b = $('board'),
    r = b.getBoundingClientRect(),
    up = d.cy - r.top,
    down = (d.dock?.getBoundingClientRect().top ?? r.bottom) - d.cy,
    v = d.cx < r.left || d.cx > r.right ? 0 : up < 40 ? -8 : down < 30 && down > -10 ? 8 : 0;
  if (v) {
    b.scrollTop += v;
    follow();
  }
}
function follow() {
  const d = drag;
  const under = document.elementFromPoint(d.cx, d.cy),
    to = under?.closest('.tk-drop') ?? null,
    over = !!under?.closest('.tk-dock');
  if (to !== d.to) {
    d.to?.classList.remove('on');
    to?.classList.add('on');
    d.to = to;
  }
  d.ghost.classList.toggle('small', over); // over the people only its name goes along, above the pointer, so theirs can be read
  d.ghost.style.transform = over
    ? `translate(${d.cx - 30}px, ${d.cy - 58}px)`
    : `translate(${d.cx - d.dx}px, ${d.cy - d.dy}px)`;
  let before;
  if (!over && d.may.move) {
    if (under?.closest('[data-lane=doing]') && !under.closest('[data-lane=next]')) before = nextIds()[0];
    else {
      const hit = under?.closest('.tk'),
        id = hit?.dataset.job;
      if (id && d.mates.includes(id)) {
        const r = hit.getBoundingClientRect();
        before = d.cy < r.top + r.height / 2 ? id : (after(id) ?? null);
      } else if (under === d.line) before = d.before;
    }
  }
  if (before !== d.before || !d.line.isConnected) {
    d.before = before;
    const ids = nextIds(),
      i = before === null ? ids.length : ids.indexOf(before),
      prev = cards.get(ids[i - 1]),
      next = cards.get(before);
    if (before === undefined || i < 0) d.line.remove();
    else if (next?.isConnected && (!prev || prev.parentElement === next.parentElement || !d.mates.includes(ids[i - 1])))
      next.before(d.line);
    else prev?.after(d.line);
  }
}
function drop(yes) {
  const d = drag;
  drag = null;
  if (!d?.on) return;
  clearInterval(d.roll);
  document.body.classList.remove('tk-drag');
  d.line.remove();
  d.dock?.remove();
  d.el.classList.remove('lifted');
  moved = true;
  const soul = yes && d.to?.dataset.soul,
    order = yes && !soul && d.before !== undefined && d.before !== d.j.id && placed(nextIds(), d.j.id, d.before),
    home = order ? null : d.el.getBoundingClientRect();
  if (soul) give(d.j.id, soul);
  if (order) reorder(order);
  drawTasks(true);
  if (soul || calm()) return d.ghost.remove();
  const r = home ?? d.el.getBoundingClientRect();
  d.ghost.style.transition = 'transform .16s var(--out), opacity .16s';
  d.ghost.style.transform = `translate(${r.left}px, ${r.top}px)`;
  setTimeout(() => d.ghost.remove(), 160);
}
