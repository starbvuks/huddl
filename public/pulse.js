// The work as it happens: how many are at it, the jobs moving along, and for each person the step they are on and a mark for every step they finished. It heads Activity.
import { S, esc, ui, node, setHtml, face, person, colorOf, clock, calm } from './core.js';
import { beat, endOf, fit, lasted, tall, SLOW, LANDED } from './beat.js';
import { doing } from './chat.js';
import { KINDS, brief, near } from './acts.js';
const COLS = [
    ['wait', 'Waiting'],
    ['doing', 'Doing'],
    ['check', 'Checking'],
    ['in', 'In'],
  ],
  STEP = 5;
let el = null,
  at = '',
  tick = 0,
  drawn = 0,
  wide = 0,
  known = false;
const rows = new Map(),
  pips = new Map();
const said = new Map(),
  day = t => {
    const k = `${Math.floor(t / 60_000)} ${new Date().getDate()}`;
    if (!said.has(k)) {
      if (said.size > 200) said.clear();
      said.set(k, dayOf(t));
    }
    return said.get(k);
  },
  dayOf = t => {
    const d = new Date(t),
      days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 86_400_000);
    return days
      ? `${days === 1 ? 'yesterday' : days < 7 ? d.toLocaleDateString([], { weekday: 'long' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${clock(t)}`
      : clock(t);
  };
const many = (n, one, more = `${one}s`) => `<span><b>${n}</b> ${n === 1 ? one : more}</span>`,
  put = (e, html) => {
    if (e._html !== html) {
      e._html = html;
      e.innerHTML = html;
    }
  },
  text = (e, t) => {
    if (e._t !== t) {
      e._t = t;
      e.textContent = t;
    }
  };
const file = a => near(a.title).split(/[\\/]/).at(-1) || a.title;

// What someone is on, in as few words as it takes. A command and a file keep their own name.
function step({ now, more, last }) {
  if (!now) return { text: last ? `Idle since ${day(last)}` : 'Nothing yet', idle: true };
  const a = now.act,
    and = more ? ` and ${more} more` : '';
  if (now.kind === 'ask') return { icon: 'circle-question-mark', text: 'Waiting for your OK', tip: a.why || a.title };
  if (now.kind === 'queue') return { icon: 'terminal', text: 'Waits its turn', code: brief(a.title), tip: a.title };
  if (a)
    return {
      icon: KINDS[a.kind]?.[0],
      ...(a.kind === 'run'
        ? { code: brief(a.title) }
        : a.kind === 'file'
          ? { text: a.fresh ? 'Creating' : 'Changing', code: file(a) }
          : a.kind === 'picture'
            ? { text: 'Making a picture' }
            : { text: a.title }),
      more: and,
      tip: a.why ? `${a.why}\n${a.title}` : a.title,
    };
  return now.open
    ? { icon: doing(now.open).icon, text: doing(now.open).text }
    : { text: { writing: 'Writing a message', reading: 'Reading' }[now.kind] ?? 'Thinking' };
}
const did = a =>
    `${a.kind === 'run' ? `\`${brief(a.title)}` : a.kind === 'file' ? `${a.fresh ? 'Created' : 'Changed'} ${file(a)}` : a.title}`
      .replace(/\s+/g, ' ')
      .slice(0, 140),
  told = a =>
    `${did(a)}\n${a.state === 'failed' ? 'Did not work' : a.state === 'stopped' ? 'Stopped' : 'Done'} at ${clock(endOf(a))}${a.ms >= 1000 ? `, took ${lasted(a.ms)}` : ''}`;

export function drawPulse(host) {
  if (!host) return halt();
  const c = S.cur;
  if (!c || S.guest || c.dm) return clear(host);
  if (!el) {
    el = node(
      '<section class="pulse" aria-label="Progress"><header><b class="pHead"></b><span class="grow"></span><small class="pNote cut"></small></header><div class="pSum"></div><div class="pFlow"></div><div class="pRows"></div><div class="pIdle"></div></section>',
    );
    el.querySelector('.pFlow').append(
      ...COLS.map(([k, n]) =>
        node(`<div class="pCol" data-k="${k}"><span><b></b>${n}</span><div class="pPips"></div></div>`),
      ),
    );
    el.addEventListener('mouseover', e => {
      const a = e.target._act;
      if (a) e.target.dataset.tip = a.state === 'running' ? `${did(a)}\nGoing on now` : told(a);
    }); /* a mark is only put in words when you point at it: a clock time costs more than everything else here */
    new ResizeObserver(() => {
      const w = el.clientWidth;
      if (w && w !== wide) {
        wide = w;
        for (const r of rows.values()) r.room = 0;
        again();
      }
    }).observe(el);
  }
  if (el.parentNode !== host || at !== c.id) {
    if (at !== c.id) {
      for (const r of rows.values()) r.el.remove();
      rows.clear();
      for (const p of pips.values()) p.remove();
      pips.clear();
    }
    for (const r of rows.values()) r.room = 0;
    at = c.id;
    known = false;
    host.append(el);
  }
  const now = Date.now(),
    b = beat(c, now),
    show = b.last || b.working || b.held || b.jobs;
  el.hidden = !show;
  if (!show) return halt();
  drawn = now;
  const all = b.people.filter(p => !p.seat.muted && !p.seat.away).length,
    stale = b.working && b.stepped && now - b.stepped > SLOW && !b.people.some(p => p.now?.kind === 'act');
  put(
    el.querySelector('.pHead'),
    b.working
      ? `${b.working} of ${Math.max(all, b.working)} working`
      : b.held
        ? 'Waiting for your OK'
        : b.last
          ? `Quiet since ${day(b.last)}`
          : 'Nothing started yet',
  );
  put(
    el.querySelector('.pNote'),
    stale
      ? `No step finished since ${day(b.stepped)}`
      : b.working
        ? 'Last 10 minutes'
        : b.last
          ? 'In the 10 minutes before'
          : '',
  );
  put(
    el.querySelector('.pSum'),
    many(b.steps, 'step') + many(b.files, 'file') + (b.jobs ? many(b.landed, 'job in', 'jobs in') : ''),
  );
  flow(b);
  people(b, now);
  known = true;
  if (b.working) run();
  else halt();
}
const clear = host => {
  if (el?.parentNode === host) el.hidden = true;
  halt();
};
const again = () => {
  if (el?.parentNode && !el.hidden) drawPulse(el.parentNode);
};

/* ---------- jobs: one block each, and it moves over when the job does ---------- */
function flow(b) {
  const box = el.querySelector('.pFlow');
  box.hidden = !b.jobs;
  if (!b.jobs) return;
  const seen = new Set(),
    moved = [];
  for (const [k] of COLS) {
    const col = box.querySelector(`[data-k=${k}]`),
      into = col.lastElementChild,
      l = b.flow[k],
      some = k === 'in' ? l.slice(-LANDED) : l.slice(0, 40);
    put(col.querySelector('b'), String(l.length));
    col.classList.toggle('none', !l.length);
    some.forEach((j, i) => {
      seen.add(j.id);
      let p = pips.get(j.id);
      const who = person(j.by),
        fresh = !p;
      if (fresh) {
        p = node('<i></i>');
        pips.set(j.id, p);
      }
      const c = who && k !== 'wait' ? colorOf(who.id) : '';
      if (p._c !== c) {
        p._c = c;
        p.style.setProperty('--c', c || 'var(--faint)');
      }
      const tip = `${j.title}${who && k !== 'wait' ? `\n${who.name}` : j.state === 'paused' ? '\nPaused' : ''}`;
      if (p.dataset.tip !== tip) p.dataset.tip = tip;
      if (into.children[i] !== p) {
        if (known && !fresh && p.parentNode !== into && !calm()) moved.push([p, p.getBoundingClientRect()]);
        into.insertBefore(p, into.children[i] ?? null);
      }
    });
  }
  for (const [id, p] of pips)
    if (!seen.has(id)) {
      p.remove();
      pips.delete(id);
    }
  for (const [p, was] of moved) {
    const is = p.getBoundingClientRect();
    p.animate([{ transform: `translate(${was.left - is.left}px, ${was.top - is.top}px)` }, { transform: 'none' }], {
      duration: 420,
      easing: 'cubic-bezier(.22, 1, .36, 1)',
    });
  }
}

/* ---------- people: the step they are on, and a mark for each one behind it ---------- */
function people(b, now) {
  const box = el.querySelector('.pRows'),
    on = b.people.filter(p => p.now || p.steps.length),
    off = b.people.filter(p => !on.includes(p) && !p.seat.muted);
  let i = 0;
  for (const p of on) {
    let r = rows.get(p.id);
    if (!r) {
      const e = node(
          `<div class="pRow" data-id="${esc(p.id)}"><span class="pFace"></span><b class="cut"></b><span class="pStep cut"></span><span class="num"></span><div class="pTicks" role="img"></div><small class="num"></small></div>`,
        ),
        [f, name, does, time, marks, count] = e.children;
      r = { el: e, f, name, does, time, marks, count, by: new Map(), room: 0 };
      rows.set(p.id, r);
    }
    if (box.children[i] !== r.el) box.insertBefore(r.el, box.children[i] ?? null);
    i++;
    const c = colorOf(p.id),
      s = step(p);
    if (r.c !== c) {
      r.c = c;
      r.el.style.setProperty('--c', c);
    }
    setHtml(r.f, face(p.seat, 'small'));
    text(r.name, p.seat.name);
    r.el.classList.toggle('idle', !!s.idle);
    put(
      r.does,
      `${s.icon && ui[s.icon] ? ui[s.icon] : ''}${s.text ? `<span>${esc(s.text)}</span>` : ''}${s.code ? `<code>${esc(s.code)}</code>` : ''}${s.more ?? ''}`,
    );
    if (s.tip) r.does.dataset.tip = s.tip.slice(0, 400);
    else delete r.does.dataset.tip;
    r.from = p.now?.from ?? 0;
    text(r.time, spent(r, now));
    ticks(r, p, now);
  }
  for (const [id, r] of rows)
    if (!on.some(p => p.id === id)) {
      r.el.remove();
      rows.delete(id);
    }
  const rest = off
    .map(p => {
      const t = p.seat.away && p.seat.away !== 'left' ? S.threads.get(p.seat.away) : null;
      return `<span>${face(p.seat, 'tiny')}<span>${esc(p.seat.name)}</span><small>${t ? `in ${esc(t.room?.pair ? 'a private chat' : t.title)}` : p.last ? `since ${day(p.last)}` : 'not started'}</small></span>`;
    })
    .join('');
  put(el.querySelector('.pIdle'), rest ? `<b>Idle</b>${rest}` : '');
  el.querySelector('.pIdle').hidden = !rest;
}
const spent = (r, now) => (r.from && now - r.from >= 1000 ? lasted(now - r.from) : '');
function ticks(r, p, now) {
  const room = (r.room ||= r.marks.clientWidth),
    going = p.now?.kind === 'act' ? p.now : null,
    l = fit(p.steps, room - (going ? STEP : 0), STEP),
    seen = new Set();
  let i = 0;
  const place = (a, apart, cls, h) => {
    seen.add(a.id);
    let t = r.by.get(a.id);
    const fresh = !t;
    if (fresh) {
      t = document.createElement('i');
      r.by.set(a.id, t);
    }
    if (t._s !== cls + apart) {
      t._s = cls + apart;
      t.className = `${cls}${apart ? ' apart' : ''}`;
    }
    if (t._h !== h) {
      t._h = h;
      t.style.height = `${h}px`;
    }
    t._act = a;
    if (r.marks.children[i] !== t) r.marks.insertBefore(t, r.marks.children[i] ?? null);
    i++;
    if (fresh && known && !calm() && !document.hidden)
      t.animate([{ transform: 'scaleY(0)' }, { transform: 'none' }], {
        duration: 180,
        easing: 'cubic-bezier(.22, 1, .36, 1)',
      });
  };
  for (const { act: a, apart } of l) place(a, apart, a.state === 'done' ? '' : 'bad', tall(a.ms ?? 0));
  if (going) place(going.act, false, 'on', tall(now - going.from));
  for (const [id, t] of r.by)
    if (!seen.has(id)) {
      t.remove();
      r.by.delete(id);
    }
  r.going = going && r.by.get(going.act.id);
  const n = p.steps.length,
    bad = p.steps.filter(a => a.state !== 'done').length,
    says = n
      ? `${n} ${n === 1 ? 'step' : 'steps'} in 10 minutes${bad ? `, ${bad} did not work` : ''}`
      : 'No finished steps in 10 minutes';
  if (r.says !== says) {
    r.says = says;
    r.marks.setAttribute('aria-label', says);
  }
  text(r.count, n ? `${n} ${n === 1 ? 'step' : 'steps'}` : '');
}

/* ---------- one clock, only while someone works and you can see it ---------- */
const seen = () => el && !el.hidden && !document.hidden && el.offsetParent;
function run() {
  if (!tick && seen()) tick = setTimeout(beatOnce, 1000 - (Date.now() % 1000));
}
function halt() {
  clearTimeout(tick);
  tick = 0;
}
function beatOnce() {
  tick = 0;
  if (!seen()) return;
  const now = Date.now();
  if (now - drawn > 9500) return again(); // now and then the oldest marks have to go
  for (const r of rows.values())
    if (r.from) {
      text(r.time, spent(r, now));
      if (r.going) {
        const h = tall(now - r.from);
        if (r.going._h !== h) {
          r.going._h = h;
          r.going.style.height = `${h}px`;
        }
      }
    }
  run();
}
document.addEventListener('visibilitychange', () => (document.hidden ? halt() : again()));
export const ticking = () => !!tick;
