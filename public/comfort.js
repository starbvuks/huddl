// How the window looks and behaves for this one user: puts the settings on the page, runs the shortcuts, and says when something rings.
import { S, $, esc, ui, node, store, look, native, note, accessOf, soulOf, PC } from './core.js';
import { OPTIONS, clean, legible, option, rings, tabsFrom } from './options.js';
import { COMMANDS, clean as cleanKeys, comboOf, keysNow, norm, show } from './keymap.js';
import { again, skin } from './skin.js';
import { restyle } from './chat.js';
import { asking, order, sideLook, setSide } from './side.js';

const root = document.documentElement,
  night = matchMedia('(prefers-color-scheme: dark)');
export const ACCENTS = {
  blue: ['#2563eb', '#6ea2ff'],
  violet: ['#7c3aed', '#a78bfa'],
  green: ['#15803d', '#4ec27f'],
  amber: ['#b45309', '#e8a93a'],
  rose: ['#be185d', '#f07aa8'],
  plain: ['#404040', '#d4d4d4'],
};
export const accentOf = (v, dark) =>
  ACCENTS[v === 'theme' ? 'blue' : v]?.[+dark] ?? legible(v, dark ? '#1c1c1c' : '#f6f6f6');
if (store['look:width'] === '1000') store['look:width'] = '1120';
if (store['look:alerts']) {
  if (store['look:alerts'] === 'off')
    for (const k of ['done', 'ask', 'question', 'dm', 'guest']) store[`look:ring.${k}`] = 'off';
  store.removeItem('look:alerts');
}

/* ---------- what a setting is now, and changing it ---------- */
export const get = k => {
  const o = option(k);
  if (o?.at !== 'server' && o?.at !== 'thread') return look(k);
  if (k.startsWith('side.')) return sideLook()[k.slice(5)];
  if (k === 'access') return accessOf(S.settings);
  if (o.at === 'thread') return mineIn(k.slice(2));
  if (seated(k)) return S.settings.lineup.some(s => s.id === S.settings[k]) ? S.settings[k] : '';
  return S.settings?.[k] ?? o.def;
};
// What the open thread has for itself, and what it would have had: what new threads start with.
const seated = k => k === 'builder' || k === 'designer';
const mineIn = k => {
  const t = S.cur;
  if (!t) return;
  if (k === 'access') return accessOf(t);
  if (seated(k)) return t.seats.some(s => soulOf(t, s) === t[k]) ? t[k] : '';
  if (['web', 'files', 'rooms'].includes(k)) return !!t[k];
  return k === 'voices' ? (t.voices ?? 0) : ['mode', 'depth'].includes(k) ? t[k] : t[k] !== false;
};
export const usual = o => {
  if (o.at !== 'thread') return o.def;
  const v = get(o.k.slice(2));
  if (!seated(o.k.slice(2)) || !v) return v;
  const s = S.cur.seats.find(s => s.id === v);
  return s ? soulOf(S.cur, s) : '';
};
export const isSet = o =>
  !['theme', 'widths', 'people', 'words', 'pause'].includes(o.kind) &&
  o.def !== null &&
  (o.at !== 'thread' || !!S.cur) &&
  get(o.k) !== usual(o);
export const alone = () => !!S.cur && !S.guest && !S.cur.room && !S.cur.dm;
export function put(k, v) {
  const c = clean(k, v);
  if (c === undefined) return;
  if (k.startsWith('side.')) return setSide({ [k.slice(5)]: c, ...(k === 'side.sort' ? { order: [], rows: {} } : {}) });
  if (k === 'theme') store.theme = c;
  else if (c === option(k).def) store.removeItem(`look:${k}`);
  else store[`look:${k}`] = c;
  dress();
  badge();
}

/* ---------- on the page ---------- */
const SAY = {
    plain: '',
    round: "ui-rounded, 'SF Pro Rounded', 'Nunito', var(--font)",
    serif: "ui-serif, 'New York', Charter, Georgia, serif",
    mono: 'var(--mono)',
  },
  set = (k, v) => (v ? root.style.setProperty(k, v) : root.style.removeProperty(k));
export function dress() {
  const t = look('theme'),
    dark = skin(t === 'system' ? night.matches : t === 'dark', d => accentOf(look('accent'), d));
  for (const k of [
    'tone',
    'contrast',
    'takes',
    'talk',
    'density',
    'glass',
    'flip',
    'mine',
    'lead',
    'wrap',
    'diff',
    'tall',
    'motion',
    'times',
    'box',
    'steps',
    'faces',
  ])
    root.dataset[k] = look(k);
  root.dataset.hide = OPTIONS.filter(o => o.hide && look(o.k) === 'off')
    .map(o => o.hide)
    .join(' ');
  const m = look('mono');
  set('--size', `${look('size')}px`);
  const line =
    +look(
      'measure',
    ); /* a shorter line narrows everything, the message box too: text on the left under a wide box looks broken */
  set(
    '--wide',
    line ? `min(${look('width')}px, calc(${look('size')}px * ${line * 0.6} + 38px))` : `${look('width')}px`,
  );
  set('--code-size', `${look('code')}px`);
  set('--mono', m && `'${m}', ui-monospace, Menlo, Consolas, monospace`);
  set('--say', SAY[look('font')]);
  set('--measure', '');
  $('text').spellcheck = look('spell') === 'on';
  tabsOf();
  native('theme', { dark, follow: t === 'system' && dark === night.matches });
  native('top', { on: look('top') === 'on' });
  restyle();
  document.dispatchEvent(new Event('dress'));
}
night.addEventListener('change', dress);
again(dress);
// The tabs of the panel, whichever there are. One that is put away still shows for as long as it is open.
const firstTabs = [...$('tabs').querySelectorAll('[role=tab]')];
export const tabs = () => {
  const now = [...$('tabs').querySelectorAll('[role=tab]')],
    l = [...firstTabs, ...now.filter(b => !firstTabs.includes(b))];
  return tabsFrom(
    look('tabs'),
    l.map(b => b.dataset.v),
  ).map(t => {
    const b = l.find(b => b.dataset.v === t.name);
    return { ...t, b, label: b.getAttribute('aria-label') || t.name, there: !b.hidden };
  });
};
function tabsOf() {
  const l = tabs(),
    now = [...$('tabs').querySelectorAll('[role=tab]')];
  if (l.some((t, i) => t.b !== now[i])) for (const t of l) t.b.parentNode.append(t.b);
  for (const t of l) t.b.toggleAttribute('data-off', !t.on);
}
export const setTabs = l =>
  put(
    'tabs',
    l.every(t => t.on) && l.every((t, i) => t.b === firstTabs[i])
      ? ''
      : l.map(t => (t.on ? '' : '-') + t.name).join(','),
  );

/* ---------- the width of the threads ---------- */
export const SIDE = 256,
  sideWidth = () => +store.sideWidth || SIDE;
const wide = w => {
  const v = Math.round(Math.max(200, Math.min(w, 420, innerWidth * 0.4)));
  root.style.setProperty('--side-w', `${v}px`);
  return v;
};
export const freeWidths = () => {
  for (const k of ['sideWidth', 'panelWidth']) store.removeItem(k);
  root.style.removeProperty('--side-w');
  root.style.setProperty('--panel', '360px');
};
function grip() {
  if (+store.sideWidth) wide(+store.sideWidth);
  const g = node('<div id="sideGrip" aria-hidden="true"></div>');
  $('side').append(g);
  g.addEventListener('dblclick', () => {
    store.removeItem('sideWidth');
    root.style.removeProperty('--side-w');
  });
  g.addEventListener('pointerdown', e => {
    if (e.button) return;
    const x = e.clientX,
      w = $('side').offsetWidth,
      way = look('flip') === 'on' ? -1 : 1;
    let to = w,
      due = 0,
      moved = false;
    g.setPointerCapture(e.pointerId);
    document.body.classList.add('dragging');
    g.onpointermove = m => {
      moved ||= Math.abs(m.clientX - x) > 2;
      to = w + way * (m.clientX - x);
      due ||= requestAnimationFrame(() => {
        due = 0;
        if (moved) wide(to);
      });
    };
    g.onpointerup = g.onpointercancel = () => {
      cancelAnimationFrame(due);
      g.onpointermove = g.onpointerup = g.onpointercancel = null;
      if (moved) store.sideWidth = wide(to);
      document.body.classList.remove('dragging');
    };
  });
}

/* ---------- shortcuts ---------- */
const read = () => {
    try {
      return JSON.parse(store.keys ?? '{}');
    } catch {
      return {};
    }
  },
  GUEST = new Set([
    'stop',
    'panel',
    'write',
    'within',
    'top',
    'latest',
    'copylast',
    'board',
    'map',
    'people',
    'recap',
    'files',
    'canvas',
  ]),
  LOCAL = new Set([
    'stop',
    'write',
    'within',
    'top',
    'latest',
    'copylast',
    'more',
    'pinlast',
    ...COMMANDS.filter(c => c.group === 'Code view').map(c => c.id),
  ]),
  PANE = new Set(COMMANDS.filter(c => c.group === 'Side by side').map(c => c.id));
let keys = keysNow(read(), PC),
  CMD = {},
  last = { id: '', at: 0 },
  hearing = null;
export const mineKeys = () => cleanKeys(read(), PC),
  keyOf = id => show(keys[id], PC),
  keysOf = () => keys;
export function setKeys(v) {
  const c = cleanKeys(v, PC);
  if (Object.keys(c).length) store.keys = JSON.stringify(c);
  else store.removeItem('keys');
  hints();
}
// The Mac menu has shortcuts of its own for the main ones. It is told what they are now, and whichever of the two is first counts.
export function hints() {
  keys = keysNow(read(), PC);
  for (const b of document.querySelectorAll('[data-cmd]')) {
    const k = keyOf(b.dataset.cmd),
      sign = b.querySelector('kbd');
    if (sign) {
      sign.textContent = k;
      sign.hidden = !k;
    } else if (k) b.dataset.key = k;
    else delete b.dataset.key;
  }
  if (!S.side && !S.pane) native('keys', { map: keys });
}
export function run(id) {
  const now = performance.now();
  if (last.id === id && now - last.at < 180) return;
  last = { id, at: now };
  if (S.guest && !GUEST.has(id)) return;
  if ((S.side || S.pane) && !LOCAL.has(id)) return parent.room.command(id);
  if (S.deck && LOCAL.has(id) && id !== 'stop') return S.deck.command(id);
  return CMD[id]?.();
}
export const listen = f => {
  hearing = f;
};
const find = e => {
  const k = comboOf(e, PC);
  return k && { k, id: COMMANDS.find(c => keys[c.id] === k)?.id };
};
// In the terminal a PC keeps its plain Ctrl keys: they mean something there.
export const forUs = e => {
  const f = find(e);
  return !!f?.id && !(PC && !/alt|shift/.test(f.k) && f.id !== 'terminal');
};
addEventListener(
  'keydown',
  e => {
    if (hearing) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) hearing(comboOf(e, PC), e);
      return;
    }
    // The keys for several threads come before the text field and the terminal, as long as there is something for them to do.
    if (S.guest || S.side || e.isComposing) return;
    const f = find(e);
    if (!PANE.has(f?.id)) return;
    if (e.repeat) last.id = '';
    if (run(f.id) !== false) {
      e.preventDefault();
      e.stopPropagation();
    }
  },
  true,
);
document.addEventListener('keydown', e => {
  if (e.defaultPrevented || e.isComposing) return;
  const f = find(e);
  if (!f || PANE.has(f.id)) return;
  if (f.id) {
    if (e.repeat && !['next', 'prev'].includes(f.id)) return e.preventDefault();
    e.preventDefault();
    if (e.repeat) last.id = '';
    return run(f.id);
  }
  if (S.inApp && COMMANDS.some(c => c.key && norm(c.key, PC) === f.k)) e.preventDefault(); // moved elsewhere: the menu must not answer to the old keys either
});

// In the Windows app a pane passes on the keys that are for the window around it.
if ((S.side || S.pane) && parent.huddl)
  addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (e.defaultPrevented || !e.ctrlKey || e.altKey || e.metaKey || (k !== 'r' && (k !== 'w' || e.shiftKey))) return;
    e.preventDefault();
    parent.huddl.send(k === 'r' ? 'reload' : 'shut');
  });

/* ---------- telling the user ---------- */
const PLAIN = {
  done: 'A thread has finished.',
  ask: 'Someone needs your yes.',
  question: 'Someone has a question for you.',
  dm: 'You have a private message.',
  guest: 'Someone wrote to you.',
};
export function tell(kind, { thread, title, body }) {
  if (
    rings(kind, look, {
      front: document.hasFocus(),
      here: !!thread && (S.cur?.id === thread || S.deck?.has(thread) || store[`aside:${S.cur?.id}`] === thread),
    })
  )
    sound({ title, body, thread, kind });
}
export function sound({ title, body, thread, kind = 'done' }) {
  if (look('ring.words') === 'off') {
    title = 'Huddl';
    body = PLAIN[kind];
  }
  if (document.hasFocus()) return toast(title, body, thread);
  if (S.inApp) return native('notify', { title, body, thread: thread ?? '', silent: look('ring.sound') === 'off' });
  if (window.Notification?.permission !== 'granted') return;
  const n = new Notification(title, { body, silent: look('ring.sound') === 'off' });
  n.onclick = () => {
    native('front'); // the window may be closed, with only the icon in the corner left
    window.focus();
    if (thread) go(thread);
    n.close();
  };
}
let card, cardTimer;
function toast(title, body, thread) {
  card?.remove();
  clearTimeout(cardTimer);
  card = node(
    `<div id="toast" role="status">${ui.bell}<span class="grow"><b class="cut">${esc(title)}</b><small class="cut">${esc(body)}</small></span>${thread && S.cur?.id !== thread ? '<button class="btn sm">Open</button>' : ''}<button class="ib sm" aria-label="Close">${ui.x}</button></div>`,
  );
  card.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.matches('.btn')) go(thread);
    card.remove();
  };
  document.body.append(card);
  const away = () => {
    cardTimer = setTimeout(() => card.remove(), 6000);
  };
  card.onmouseenter = () => clearTimeout(cardTimer);
  card.onmouseleave = away;
  away();
}
let go = () => {},
  shown = -1;
export const badge = () => {
  const n = look('ring.badge') === 'on' ? [...S.threads.values()].filter(t => !t.archived && asking(t)).length : 0;
  if (n !== shown && !S.side && !S.pane) native('badge', { n: (shown = n) });
};

/* ---------- moving between threads ---------- */
const step = d => {
  const l = order();
  if (!l.length) return;
  const i = l.findIndex(t => t.id === S.cur?.id || t.id === S.cur?.room?.from);
  go(l[i < 0 ? 0 : (i + d + l.length) % l.length].id);
};
const needy = () => {
  const l = [...S.threads.values()].filter(t => !t.archived && asking(t)).sort((a, b) => a.at.localeCompare(b.at)),
    i = l.findIndex(t => t.id === S.cur?.id),
    t = l[(i + 1) % l.length];
  if (!t || t.id === S.cur?.id) return note('Nobody waits for you.');
  go(t.id);
};
const only = () => {
  const c = document.body.classList,
    both = c.contains('noside') && c.contains('noroom'),
    was = store.only;
  if (both) {
    if (was !== 'room') c.remove('noside');
    if (was !== 'side') c.remove('noroom');
  } else {
    store.only = c.contains('noside') ? 'room' : c.contains('noroom') ? 'side' : '';
    c.add('noside', 'noroom');
  }
  store.side = c.contains('noside') ? 'off' : 'on';
  store.panel = c.contains('noroom') ? 'off' : 'on';
  document.dispatchEvent(new Event('widths'));
};
const copyLast = () => {
  const m = S.cur?.messages.findLast(m => m.from !== 'user');
  if (!m) return note('Nobody has answered yet.');
  navigator.clipboard.writeText(m.text).then(
    () => note('Copied'),
    () => note('Could not copy'),
  );
};

// app.js hands over what only it can do.
export function startComfort(o) {
  go = o.open;
  CMD = {
    ...o.commands,
    next: () => step(1),
    prev: () => step(-1),
    needs: needy,
    only,
    copylast: copyLast,
    theme: () => put('theme', root.dataset.theme === 'dark' ? 'light' : 'dark'),
  };
  if (!S.side && !S.pane) grip();
  hints();
  dress();
  addEventListener('storage', e => {
    if (e.key === 'keys') hints();
    if (!e.key || e.key === 'theme' || e.key.startsWith('look:')) {
      dress();
      badge();
    }
  });
}
