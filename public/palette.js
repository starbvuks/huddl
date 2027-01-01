// The search window: threads, messages, actions and settings behind one field.
import { $, MODES, S, ago, api, brings, cmdKey, esc, hideTip, mark, note, shut, ui } from './core.js';
import { go } from './chat.js';
import { get, keyOf, run } from './comfort.js';
import { beside, paneActions } from './deck.js';
import { iceActions } from './ice.js';
import { COMMANDS } from './keymap.js';
import { OPTIONS, search } from './options.js';
import { TABS } from './panel.js';
import { PINS, pinLast } from './pins.js';
import { offered, set } from './prefs.js';
import { openSettings, sections } from './settings.js';

let app; // what app.js lends: its actions, opening threads and side chats, and what a command looks like
export function startPalette(lent) {
  app = lent;
}

/* ---------- what can be found ---------- */
// The commands that need a thread come last in the list, under a name of their own. "find" is this window itself.
const LATER = ['rename', 'pin', 'archive'],
  ELSEWHERE = ['find', 'top', 'latest', 'pinlast', ...LATER],
  CLEARER = { asides: 'Side chat', digest: 'Catch me up' };
const nameOf = c => CLEARER[c.id] ?? (c.group === 'Room panel' ? `Open ${c.name.toLowerCase()}` : c.name);
const action = (label, icon, run, key) => ({
  g: 'Actions',
  label,
  icon: ui[icon] ?? icon ?? '',
  key,
  run: () => run(),
});

function actions() {
  const { DO, ICON, TAB, can, patch, startAside } = app,
    commands = COMMANDS.filter(c => !ELSEWHERE.includes(c.id) && c.group !== 'Side by side' && can(c.id));
  return [
    ...commands.map(c =>
      action(nameOf(c), ICON[c.id] ?? TABS[TAB[c.id] ?? c.id]?.[1] ?? 'chevron-right', () => run(c.id), keyOf(c.id)),
    ),
    action('Pin the last answer', 'pin', () => pinLast(true), keyOf('pinlast')),
    ...(S.cur.pins?.length ? [action('Show what is pinned', 'pin', PINS.pinList)] : []),
    ...(brings() ? [action('Bring in a conversation', 'history', () => DO.bringIn($('text')), undefined)] : []),
    action('Make a document', 'file-text', () =>
      DO.newDoc(S.deck || $('reportsBtn').hidden ? $('text') : $('reportsBtn')),
    ),
    ...iceActions().map(a => action(...a)),
    action('Your profile', 'user', () => openSettings('you')),
    action('AI accounts', 'link', () => openSettings('link')),
    ...paneActions().map(a => action(...a)),
    ...S.cur.seats.map(s => action(`Side chat with ${s.name}`, 'message-circle', () => startAside(s.id))),
    ...Object.entries(MODES).map(([mode, [name, , icon]]) => action(name, icon, () => patch({ mode }))),
    ...LATER.map(id => action(COMMANDS.find(c => c.id === id).name, ICON[id], () => run(id), keyOf(id))),
    ...sections().map(([id, name, icon]) => action(`Settings: ${name}`, icon, () => openSettings(id))),
  ];
}
/** A setting that is on or off changes right here, and the window stays. The others open where they are. */
function settings(q, changed) {
  if (q.length < 2) return [];
  const isOn = o => [true, 'on'].includes(get(o.k)),
    turn = o => {
      const on = !isOn(o);
      set(o.k, o.at === 'server' ? on : on ? 'on' : 'off');
      setTimeout(changed, 80);
    },
    here = OPTIONS.filter(o => offered(o) && o.at !== 'thread');
  return search(q, here)
    .slice(0, 5)
    .map(o => ({
      g: 'Settings',
      icon: ui['sliders-horizontal'],
      label: o.name,
      ...(o.kind === 'switch' && !o.keep
        ? { sub: o.sub, end: isOn(o) ? 'On' : 'Off', stay: true, run: () => turn(o) }
        : { sub: `In ${o.pageName}`, run: () => openSettings(o.page, o.k) }),
    }));
}
/** The newest threads with these words in the title. Beside another thread, only those that are not on the screen. */
function threads(q, next) {
  const free = t => !(t.archived || t.id === S.cur.id || S.deck?.has(t.id));
  return [...S.threads.values()]
    .filter(t => t.title.toLowerCase().includes(q) && (!next || free(t)))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, next ? 12 : q ? 6 : 5)
    .map(t => ({
      g: 'Threads',
      icon: t.dm ? mark(t.seats[0]) : ui[t.archived ? 'archive' : 'message-circle'],
      label: t.title,
      end: ago(t.at),
      run: other => (next || (other && !S.guest) ? beside(t.id) : app.open(t.id)),
    }));
}
const message = hit => ({
  g: 'Messages',
  icon: ui.quote,
  label: hit.text,
  sub: `${hit.name} in ${hit.title}${hit.side ? ', on the side' : ''}`,
  end: `#${hit.n}`,
  run: async () => {
    if (S.cur?.id !== hit.thread) await app.open(hit.thread);
    if (hit.side) return S.sides.has(hit.side) ? app.openAside(hit.side) : note('That side chat was put away');
    setTimeout(() => go(hit.n), 60);
  },
});

/* ---------- the window ---------- */
function rowsHtml(rows, at) {
  const row = (r, i) =>
    `<button class="opt${r.sub ? ' two' : ''}${i === at ? ' on' : ''}" data-r="${i}">${r.icon}<span class="grow cut">${esc(r.label)}${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</span>${r.key ? `<kbd>${r.key}</kbd>` : r.end ? `<span class="num">${r.end}</span>` : ''}</button>`;
  return rows.map((r, i) => (r.g !== rows[i - 1]?.g ? `<h4>${r.g}</h4>` : '') + row(r, i)).join('');
}
/** Opens the window, or closes it. `next`: only threads, and the one that is picked opens beside what is there. */
export function palette(next) {
  next = next === true;
  const box = $('palette');
  if (box.open) return box.close();
  const says = next ? 'Open which thread beside this one?' : 'Search threads, messages and actions';
  box.innerHTML = `<label class="find">${ui.search}<input placeholder="${says}" aria-label="${says}" autocomplete="off"></label><div class="results scroll"></div>`;
  const input = box.querySelector('input'),
    out = box.querySelector('.results'),
    every = next ? [] : actions();
  let rows = [],
    at = 0, // the row Enter picks
    hits = [],
    asked = 0;

  const draw = () => {
    const q = input.value.trim().toLowerCase();
    rows = threads(q, next);
    if (!next)
      rows.push(
        ...(q ? hits.map(message) : []),
        ...every.filter(a => a.label.toLowerCase().includes(q)).slice(0, q ? 6 : 8),
        ...settings(q, draw),
      );
    at = Math.min(at, Math.max(0, rows.length - 1));
    out.innerHTML = rowsHtml(rows, at) || '<p class="quiet pad">Nothing found.</p>';
    out.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  };
  const pick = other => {
    const row = rows[at];
    if (row?.stay) return row.run();
    box.close();
    row?.run(other);
  };
  input.oninput = async () => {
    at = 0;
    draw();
    const turn = ++asked,
      q = input.value.trim();
    if (q.length < 2) {
      hits = [];
      return;
    }
    const found = await api(`search?q=${encodeURIComponent(q)}`).catch(() => []);
    if (turn !== asked) return;
    hits = found.slice(0, 8);
    draw();
  };
  box.onkeydown = e => {
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      at = (at + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % Math.max(1, rows.length);
      draw();
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      pick(cmdKey(e));
    }
  };
  box.onclick = e => {
    if (e.target === box) return box.close();
    const row = e.target.closest('[data-r]');
    if (!row) return;
    at = +row.dataset.r;
    pick(cmdKey(e));
    input.focus();
  };
  hideTip();
  shut();
  draw();
  box.showModal();
  input.focus();
}
