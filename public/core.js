// Shared state and the small set of parts everything is built from: menus, popovers, tooltips, notes.
import { ui, mark as logo } from './icons.js';
import { clean, option } from './options.js';
import { spelled } from './accounts.js';
import { plain, speaks } from './heard.js';
import { paint, tone } from './tones.js';
export { ui, logo };
export const S = {
  threads: new Map(),
  sides: new Map(),
  side: location.search === '?side',
  pane: location.search === '?pane' && parent !== window,
  deck: null,
  cur: null,
  settings: null,
  catalog: null,
  inApp: !!window.webkit?.messageHandlers?.room,
};
export const $ = id => document.getElementById(id),
  store = localStorage;
// A setting of this window: what was chosen, or what it starts as.
export const look = k => clean(k, store[k === 'theme' ? k : `look:${k}`]) ?? option(k)?.def;
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const node = html => {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
};
// What is under a pressed mouse button stays where it is until the click has happened: redrawn in between, the click would land on nothing.
let pressed = null,
  press = 0;
const late = new Map(),
  flush = () => {
    clearTimeout(press);
    pressed = null;
    const all = [...late];
    late.clear();
    for (const [el, html] of all) setHtml(el, html);
  };
// Draws each of these at the next frame, once, however much happened until then. While nobody looks there are no frames, so nothing is drawn and one drawing catches up with everything.
const due = new Set();
export const atFrame = (...draws) => {
  if (!due.size) requestAnimationFrame(drawDue);
  for (const d of draws) due.add(d);
};
function drawDue() {
  const all = [...due];
  due.clear();
  for (const d of all)
    try {
      d();
    } catch (e) {
      reportError(e);
    }
}
// Again and again, but only while somebody looks, and at once when they look again.
export const whileSeen = (ms, f) => {
  let id = setInterval(f, ms);
  document.addEventListener('visibilitychange', () => {
    clearInterval(id);
    if (document.hidden) return;
    f();
    id = setInterval(f, ms);
  });
};
export const setHtml = (el, html) => {
  if (pressed && el.contains(pressed)) return late.set(el, html);
  late.delete(el);
  if (el._html !== html) {
    el._html = html;
    el.innerHTML = html;
  }
};
if (typeof document !== 'undefined') {
  const on = (k, f) => addEventListener(k, f, true);
  on('pointerdown', e => {
    flush();
    if (e.button === 0) pressed = e.target;
  });
  on('click', () => {
    pressed = null;
    clearTimeout(press);
    press = setTimeout(flush);
  });
  on('pointerup', () => {
    clearTimeout(press);
    press = setTimeout(flush, 80);
  });
  for (const k of ['pointercancel', 'blur', 'dragend']) on(k, flush);
} // leave the page alone when nothing changed
export const calm = () => look('motion') === 'less' || matchMedia('(prefers-reduced-motion: reduce)').matches;
// Whether the page has its line to Huddl. Told by app.js, which listens for events.
export const link = {
  down: false,
  waiting: [],
  up() {
    this.down = false;
    for (const f of this.waiting.splice(0)) f();
  },
  back() {
    return this.down
      ? new Promise(ok => {
          this.waiting.push(ok);
          setTimeout(ok, 20_000);
        })
      : Promise.resolve();
  },
};
// A browser keeps six lines to one server. What takes the server a while (Git, the tools on this computer) shares two of them, so what somebody clicks never waits behind it.
const SLOW = /^(setup|skills|links|notes|usage|threads\/[^/]+\/(about|code|pull|previews|ide|trace|shells))\b/,
  line = [];
let slow = 0;
async function turnFor(path, ask) {
  if (!SLOW.test(path)) return ask();
  if (slow > 1) await new Promise(ok => line.push(ok));
  else slow++;
  try {
    const r = await ask(),
      body = await r.blob();
    return new Response(r.status === 204 ? null : body, { status: r.status, headers: r.headers });
  } finally {
    const next = line.shift();
    if (next) next();
    else slow--;
  }
}
export async function api(path, body) {
  // While Huddl restarts, what is clicked waits for it instead of failing. Only reading is ever tried twice: a message must not go out two times.
  if (link.down) await link.back();
  let r;
  const ask = () =>
    body === undefined
      ? turnFor(path, () => fetch(`/api/${path}`))
      : fetch(`/api/${path}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
  try {
    r = await ask();
  } catch {
    if (body !== undefined) throw new Error('Huddl was just restarting. Try that once more.');
    await new Promise(ok => setTimeout(ok, 700));
    await link.back();
    r = await ask();
  }
  if (!r.ok) throw new Error((await r.text()) || 'That did not work.');
  return r.status === 204 ? null : r.json();
}
// What just happened, in a few words. With 'more' it carries a button, like Undo, and stays a little longer.
let noteTimer;
export const note = (text, more) => {
  const n = document.body.matches(':has(> #settings:not([hidden]))')
    ? ($('settings').querySelector('#setNote') ??
      $('settings').appendChild(node('<div id="setNote" role="status"></div>')))
    : $('note');
  n.innerHTML = `<span>${esc(text)}${more ? `<button type="button">${esc(more.label)}</button>` : ''}</span>`;
  if (more)
    n.querySelector('button').onclick = () => {
      n.innerHTML = '';
      more.run();
    };
  clearTimeout(noteTimer);
  noteTimer = setTimeout(
    () => {
      $('note').innerHTML = '';
      if ($('setNote')) $('setNote').innerHTML = '';
    },
    more ? 7000 : 3200,
  );
};
export const act = (path, body = {}) =>
  api(`threads/${S.cur.id}${path ? `/${path}` : ''}`, body).catch(e => note(e.message));
export const native = (kind, data = {}) =>
  S.pane
    ? ['theme', 'top'].includes(kind) || parent.room.native(kind, data)
    : window.webkit
      ? window.webkit.messageHandlers?.room?.postMessage({ kind, ...data })
      : window.huddl?.send(kind, data); // the Mac app, the Windows app, or neither
export const PC = /Windows|HuddlPC/.test(navigator.userAgent),
  cmdKey = e => (PC ? e.ctrlKey && !e.metaKey : e.metaKey);

export const MODES = {
  open: ['Open room', 'Everyone answers at once, then talks freely', 'messages-square'],
  work: ['Get it done', 'One leads, everyone does their own part', 'zap'],
  round: ['Round table', 'One at a time, each hears the last', 'repeat-2'],
  build: ['Build on it', "Each takes someone else's idea further", 'hammer'],
  challenge: ['Push back', 'Each finds the weak spot, then fixes it', 'swords'],
};
// How much they may do without asking. 'look' is the switch for having hands at all; the rest is the thread's access.
export const ACCESS = {
  look: ['Look only', 'They talk and read, nothing else', 'eye'],
  ask: ['Ask first', 'You sign off on everything', 'shield-check'],
  edits: ['Auto-edit', 'File changes go ahead, the rest asks', 'file-pen'],
  auto: ['Auto', 'Goes ahead, asks when it looks risky', 'circle-check'],
  yolo: ['YOLO', 'Everything goes ahead, nothing asks', 'zap'],
};
export const accessOf = x => (x.hands ? (ACCESS[x.access] ? x.access : 'ask') : 'look'),
  accessPatch = k => (k === 'look' ? { hands: false } : { hands: true, access: k });
export const EFFORT = {
  none: 'None',
  minimal: 'Minimal',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'Extra',
  max: 'Max',
};
export const DEPTHS = [0, -1, 1, 2, 3, 5, 8],
  depthName = n => (n < 0 ? 'Until I cut in' : n ? `${n} ${n === 1 ? 'reply' : 'replies'} each` : 'Auto');
/** Many things happen in one moment: however often the result is called, `draw` runs once in the next frame. */
export function oncePerFrame(draw) {
  let waiting = false;
  return () => {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      draw();
    });
  };
}
export const seat = id => S.cur?.seats.find(s => s.id === id);
// The two humans: 'user' runs this Huddl, 'guest' was invited to one thread. Which of them is 'You' depends on whose screen this is.
export const meIs = by => by === (S.guest ? 'guest' : 'user'),
  man = m => (m.from === 'user' ? (m.who ? 'guest' : 'user') : null),
  mine = m => meIs(man(m)),
  manName = (by, m) =>
    meIs(by)
      ? 'You'
      : by === 'user'
        ? (S.guest?.me ?? 'You')
        : (m?.who ?? S.cur?.guest?.name ?? S.cur?.messages.findLast(m => m.who)?.who ?? 'Guest');
// People are round and the AIs are square, so a glance tells them apart. Without a picture it is their initials, and without a name a quiet figure.
export const initials = name => {
  const w = String(name ?? '')
      .trim()
      .split(/\s+/)
      .filter(Boolean),
    one = x => [...x][0]?.toUpperCase() ?? '';
  return w.length > 1 ? one(w[0]) + one(w.at(-1)) : one(w[0] ?? '');
};
const FIGURE =
  '<svg class="figure" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="9.6" r="4"/><path d="M12 15.4c-4.5 0-7.8 2.7-8.6 7V26h17.2v-3.6c-.8-4.3-4.1-7-8.6-7z"/></svg>';
// The one thing to look at while something is on its way: the two of the app's icon, in the middle of where it will be. It
// comes only when it takes longer than a moment, and says nothing but to a screen reader.
export const loader = (what = 'Loading') =>
  `<div class="loader" role="status" aria-label="${what}"><svg viewBox="0 0 30 24" aria-hidden="true"><path fill-rule="evenodd" d="M1 28V11.5a8 8 0 0 1 16 0V28zM7 8.6a1.2 1.9 0 1 0 0 3.8 1.2 1.9 0 1 0 0-3.8zm4 0a1.2 1.9 0 1 0 0 3.8 1.2 1.9 0 1 0 0-3.8z"/><path fill-rule="evenodd" d="M15 28V16a7 7 0 0 1 14 0v12zM20 13.4a1.1 1.7 0 1 0 0 3.4 1.1 1.7 0 1 0 0-3.4zm4 0a1.1 1.7 0 1 0 0 3.4 1.1 1.7 0 1 0 0-3.4z"/></svg></div>`;
// Asks for a file. The field has to stand in the page while the Mac's own window is open: one that is only held by a variable is thrown away there, and the answer never arrives.
export const askFile = (take, { accept = '', multiple = false } = {}) => {
  document.querySelector('input.asksfile')?.remove();
  const i = node(
    `<input class="asksfile" type="file" hidden${accept ? ` accept="${accept}"` : ''}${multiple ? ' multiple' : ''}>`,
  );
  (document.querySelector('dialog[open]') ?? document.body).append(i);
  i.onchange = () => {
    const l = [...i.files];
    i.remove();
    if (l.length) take(multiple ? l : l[0]);
  };
  i.oncancel = () => i.remove();
  i.click();
};
export const youFace = (m = {}, cls = 'small', more = '') => {
  const i = initials(m.name),
    tint = tone(m.color) !== undefined;
  return `<span class="face ${cls} you${m.image ? ' photo' : ''}${tint ? ' tint' : ''}"${tint ? ` style="--c:${paint(m.color)}"` : ''} aria-hidden="true"${more}>${m.image ? `<img class="own" src="/api/me/${esc(m.image)}" alt="" draggable="false">` : (ui[m.mark] ?? (i && m.mark !== 'person' ? `<b${i.length > 1 ? ' class="two"' : ''}>${esc(i)}</b>` : FIGURE))}</span>`;
};
export const manFace = (by, cls = 'small') =>
  meIs(by)
    ? youFace(S.guest ? { name: S.guest.name } : S.settings?.me, cls, ` data-me="${cls}"`)
    : `<span class="face ${cls} man" aria-hidden="true"><b>${esc(initials(manName(by)))}</b></span>`;
export const nameOf = id =>
  id === 'user' || id === 'guest'
    ? manName(id)
    : (seat(id)?.name ?? S.cur?.messages.findLast(m => m.from === id)?.name ?? id);
// One person, whichever room they are in, and the group a chat belongs to.
export const soulOf = (t, s) => s.soul ?? `${t.id.slice(0, 8)}-${s.id}`,
  groupOf = t => S.threads.get(t?.room?.from ?? (t?.dm ? t.side : null)) ?? t;
export const colorOf = id => {
  if (id === 'user') return 'var(--dim)';
  const i = S.cur.seats.findIndex(s => s.id === id);
  if (i < 0)
    for (const t of S.threads.values())
      if ((t.room?.from ?? t.id) === (S.cur.room?.from ?? S.cur.id)) {
        const k = t.seats.findIndex(s => s.id === id);
        if (k >= 0) return paint(t.seats[k].color, k);
      } // someone from another room keeps their colour
  return i < 0 ? 'var(--faint)' : paint(S.cur.seats[i].color, i);
};
/** Whether the AI account somebody needs is there. While that is not known yet, it is. */
export const linked = p => !S.catalog || S.catalog.some(x => x.id === p);
export const modelName = (p, m) =>
  (S.catalog?.find(x => x.id === p)?.models.find(x => x.id === m)?.name ?? spelled(m))
    .split('/')
    .pop()
    .trim()
    .replace(/ \(2x usage\)/, '');
// How someone looks: the picture or mark they chose, or else the sign of the model behind them. A message wears what its speaker wears now.
const worn = x => (x.from !== undefined && x.from !== 'user' && S.cur ? (seat(x.from) ?? x) : x);
export const mark = x => {
  const s = worn(x);
  return s.image
    ? `<img class="own" src="/api/threads/${esc(s.image.at)}/files/${esc(s.image.id)}" alt="">`
    : s.mark
      ? `<svg class="own" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${s.mark}</svg>`
      : logo(x);
};
export const dressed = x => {
  const s = worn(x);
  return !!(s.image || s.mark);
};
export const face = (s, cls = '') =>
  `<span class="face ${cls}${worn(s).image ? ' photo' : ''}${s.ice ? ' iced' : ''}" style="--c:${colorOf(s.from ?? s.id)}">${mark(s)}${s.ice && !/tiny|small/.test(cls) ? `<i class="maker">${ui.snowflake}</i>` : dressed(s) && !/tiny|small/.test(cls) ? `<i class="maker">${logo(s)}</i>` : ''}</span>`;
export const byNumber = n => {
  const l = S.cur?.messages,
    m = l?.[n - 1];
  return m?.n === n ? m : l?.find(m => m.n === n);
};
/** Whether a conversation from outside can come in here: into a thread of the user's own, not a room or a private chat in it. */
export const brings = () => !!S.cur && !S.guest && !S.cur.guest && !S.cur.room && !S.cur.side && !S.cur.dm;
export const busyState = v => ['thinking', 'reading', 'writing'].includes(v?.state),
  busy = () => S.cur?.live.some(busyState);
export { plain };
const heard = new WeakMap(),
  roster = new WeakMap(); // who a message speaks to never changes while the same people are here
export const links = m => {
  let names = roster.get(S.cur.seats);
  if (!names) {
    names = S.cur.seats.map(s => s.id + s.name).join('|');
    roster.set(S.cur.seats, names);
  }
  let k = heard.get(m);
  if (k?.names !== names) {
    k = { names, to: findLinks(m) };
    heard.set(m, k);
  }
  return k.to;
};
const findLinks = m => speaks(m, S.cur.seats, byNumber);
// Making one of these takes far longer than using it, so each is made once, and anew in another time zone.
const forms = new Map(),
  form = o => {
    const k = `${new Date().getTimezoneOffset()} ${JSON.stringify(o)}`;
    if (!forms.has(k)) forms.set(k, new Intl.DateTimeFormat(undefined, o));
    return forms.get(k);
  };
export const ago = at => {
  const s = (Date.now() - new Date(at)) / 1000;
  return s < 60
    ? 'now'
    : s < 3600
      ? `${Math.floor(s / 60)}m`
      : s < 86400
        ? `${Math.floor(s / 3600)}h`
        : s < 604800
          ? `${Math.floor(s / 86400)}d`
          : form({ month: 'short', day: 'numeric' }).format(new Date(at));
};
export const clock = at =>
  form({
    hour: 'numeric',
    minute: '2-digit',
    ...(look('clock') === 'system' ? {} : { hour12: look('clock') === '12' }),
  }).format(new Date(at));
export const list = a => (a.length < 3 ? a.join(' and ') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);

// Someone by who they are, whichever room they are in now.
export const person = soul => {
  if (!soul || !S.cur) return null;
  for (const t of [S.cur, groupOf(S.cur), ...S.threads.values()])
    for (const s of t.seats) if (soulOf(t, s) === soul) return s;
  return null;
};

/* ---------- the shapes every section is made of ---------- */
export const ib = (icon, tip, attrs, cls = '') =>
  `<button class="ib sm ${cls}" data-tip="${esc(tip)}" aria-label="${esc(tip)}" ${attrs}>${ui[icon]}</button>`;
export const group = (title, rows, { n = '', end = '', cls = '' } = {}) =>
  rows
    ? `<section class="group ${cls}">${title ? `<header>${title}${n !== '' && n !== 0 ? `<span class="n">${n}</span>` : ''}<span class="grow"></span>${end}</header>` : ''}<div class="list">${rows}</div></section>`
    : '';
export const segs = (what, now, all) =>
  `<div class="tabsy" role="group">${all.map(([k, l, n]) => `<button data-do="${what}" data-v="${k}" aria-pressed="${k === now}">${l}${n === undefined ? '' : `<span class="n">${n}</span>`}</button>`).join('')}</div>`;

/* ---------- popovers and menus ---------- */
let pop = null,
  anchor = null;
export const popFor = el => (anchor === el ? pop : null);
export function shut() {
  pop?.remove();
  pop = null;
  anchor?.removeAttribute('aria-expanded');
  anchor = null;
}
/** `mid`: a window of its own in the middle of the chat, instead of one that hangs on what was pressed. */
export function show(at, content, { up = false, cls = '', end = false, mid = false } = {}) {
  // What was pressed may have been drawn anew since: then it is the one that stands there now.
  if (!at.isConnected) at = (at.dataset?.do && document.querySelector(`[data-do="${at.dataset.do}"]`)) || at;
  const again = anchor === at;
  shut();
  hideTip();
  if (again) return null;
  anchor = at;
  at.setAttribute('aria-expanded', 'true');
  pop = node(`<div id="pop" class="${cls}${mid ? ' mid' : ''}"></div>`);
  if (typeof content === 'string') pop.innerHTML = content;
  else pop.append(content);
  document.body.append(pop);
  placePop(up, end);
  return pop;
}
export function placePop(up, end) {
  if (!pop) return;
  const a = anchor.getBoundingClientRect(),
    w = pop.offsetWidth,
    h = pop.offsetHeight,
    x = Math.min(Math.max(8, end || a.left + w > innerWidth - 8 ? a.right - w : a.left), innerWidth - w - 8);
  const above = up || a.bottom + h + 12 > innerHeight,
    y = Math.min(Math.max(8, above ? a.top - h - 6 : a.bottom + 6), Math.max(8, innerHeight - h - 8));
  // Also when what it hung on is gone: never in the corner, where the buttons of the window are.
  if (pop.classList.contains('mid') || !anchor.isConnected || !(a.width || a.height)) {
    const m = $('feed')?.getBoundingClientRect(),
      [left, width] = m?.width ? [m.left, m.width] : [0, innerWidth];
    return void Object.assign(pop.style, {
      left: `${Math.max(8, Math.min(left + (width - w) / 2, innerWidth - w - 8))}px`,
      top: `${Math.max(48, Math.min(innerHeight * 0.13, innerHeight - h - 8))}px`,
      transformOrigin: '50% 0',
    });
  }
  Object.assign(pop.style, {
    left: `${x}px`,
    top: `${y}px`,
    transformOrigin: `${a.left - x + a.width / 2}px ${above ? '100%' : '0'}`,
  });
}
// items: '-' | { head } | { label, sub, icon, on, toggle, bad, key, run }
export function menu(at, items, o = {}) {
  const draw = () =>
    items
      .map((it, i) =>
        it === '-'
          ? '<hr>'
          : it.head
            ? `<h4>${esc(it.head)}</h4>`
            : it.seg
              ? `<div class="ways-seg" data-i="${i}"><div class="seg" role="group">${it.seg.map((x, k) => `<button data-k="${k}" aria-pressed="${!!x.on}">${esc(x.label)}</button>`).join('')}</div><small>${esc(it.seg.find(x => x.on)?.says ?? '')}</small></div>`
              : `<button class="opt${it.sub ? ' two' : ''}${it.bad ? ' bad' : ''}" data-i="${i}" ${it.toggle !== undefined ? `role="switch" aria-checked="${!!it.toggle}"` : it.on !== undefined ? `role="menuitemradio" aria-checked="${!!it.on}"` : 'role="menuitem"'}>${it.icon ?? ''}<span class="grow">${esc(it.label)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span>${it.key ? `<kbd>${it.key}</kbd>` : ''}${it.toggle !== undefined ? '<i class="sw"></i>' : it.on ? `<span class="tick">${ui.check}</span>` : ''}</button>`,
      )
      .join('');
  const p = show(at, draw(), o);
  if (!p) return;
  if (o.cls) p.classList.add(o.cls);
  p.addEventListener('click', e => {
    const s = e.target.closest('.ways-seg button');
    if (s) {
      // One of a few in a row: it stays open, so that you can set the next thing too.
      const box = s.closest('.ways-seg'),
        x = items[box.dataset.i].seg[s.dataset.k];
      for (const n of box.querySelectorAll('button')) n.setAttribute('aria-pressed', n === s);
      box.querySelector('small').textContent = x.says;
      return x.run();
    }
    const b = e.target.closest('.opt');
    if (!b) return;
    const it = items[b.dataset.i];
    if (it.toggle !== undefined) {
      it.toggle = !it.toggle;
      b.setAttribute('aria-checked', it.toggle);
      return it.run(it.toggle);
    }
    const back = at;
    shut();
    back.isConnected && back.focus?.({ focusVisible: false });
    it.run();
  });
  // What is chosen is where you start, and only one line is lit: the one you are on.
  (p.querySelector('.opt[aria-checked="true"]:not([role=switch])') ?? p.querySelector('.opt'))?.focus({
    focusVisible: false,
  });
  p.addEventListener('mousemove', e => {
    const b = e.target.closest('.opt');
    if (b && b !== document.activeElement) b.focus({ focusVisible: false, preventScroll: true });
  });
}
document.addEventListener('pointerdown', e => {
  if (pop && !pop.contains(e.target) && !anchor.contains(e.target)) shut();
});
document.addEventListener(
  'keydown',
  e => {
    if (e.key === 'Escape' && pop) {
      e.stopImmediatePropagation();
      const a = anchor;
      shut();
      a?.focus?.();
    }
    if (pop && ['ArrowDown', 'ArrowUp'].includes(e.key) && e.target.matches?.('#pop .opt')) {
      e.preventDefault();
      const all = [...pop.querySelectorAll('.opt')];
      all[(all.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length].focus();
    }
  },
  true,
);
addEventListener('resize', shut);

/* ---------- tooltips ---------- */
let tip = null,
  tipTimer,
  lastTip = 0;
// The first line is what it is, the lines after it are quieter. A ` in front makes the first one code.
const tipIn = text => {
  const [, code, main, rest] = text.match(/^(`?)([^\n]*)\n?([\s\S]*)$/);
  return `<span>${code ? `<code>${esc(main)}</code>` : esc(main)}</span>${rest ? `<small>${esc(rest)}</small>` : ''}`;
};
export const hideTip = () => {
  clearTimeout(tipTimer);
  if (tip) lastTip = Date.now();
  tip?.remove();
  tip = null;
};
document.addEventListener('mouseover', e => {
  const b = e.target.closest?.('[data-tip]');
  if (b && tip?._for === b) return;
  hideTip();
  // A hint that only repeats what is written there says nothing.
  if (!b || b.getAttribute('aria-expanded') === 'true' || (!b.dataset.key && b.textContent.trim() === b.dataset.tip))
    return;
  tipTimer = setTimeout(
    () => {
      if (!b.isConnected) return;
      tip = node(
        `<div id="tip" role="tooltip">${tipIn(b.dataset.tip)}${b.dataset.key ? `<kbd>${b.dataset.key}</kbd>` : ''}</div>`,
      );
      tip.classList.toggle('more', b.dataset.tip.includes('\n'));
      tip._for = b;
      document.body.append(tip);
      const a = b.getBoundingClientRect(),
        up = a.top > 60 && a.bottom > innerHeight - 160;
      Object.assign(tip.style, {
        left: `${Math.max(6, Math.min(a.left + a.width / 2 - tip.offsetWidth / 2, innerWidth - tip.offsetWidth - 6))}px`,
        top: `${up ? a.top - tip.offsetHeight - 6 : a.bottom + 6}px`,
      });
    },
    Date.now() - lastTip < 300 ? 0 : 420,
  );
});
document.addEventListener('pointerdown', hideTip, true);
export const fillIcons = root =>
  root.querySelectorAll('[data-i]').forEach(e => {
    if (e.tagName === 'I') e.outerHTML = ui[e.dataset.i];
    else {
      e.innerHTML = ui[e.dataset.i];
      if (e.dataset.tip) e.setAttribute('aria-label', e.dataset.tip);
    }
  });
