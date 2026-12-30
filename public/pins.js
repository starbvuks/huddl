// What is pinned: one slim line at the top of the thread that opens to the whole list. A press goes to the thing itself; its time runs out by itself.
import {
  whileSeen,
  look,
  S,
  $,
  esc,
  node,
  ui,
  api,
  menu,
  note,
  setHtml,
  seat,
  byNumber,
  clock,
  ib,
  colorOf,
  mark,
} from './core.js';
import { go } from './chat.js';
import { openReport } from './reports.js';
import { FDO } from './files.js';
import { EASEL } from './canvas.js';
const ICON = {
    message: 'message-circle',
    file: 'file-text',
    path: 'file-text',
    report: 'notebook-text',
    job: 'list-checks',
    sheet: 'frame',
    idea: 'sticky-note',
    link: 'app-window',
  },
  DAY = 86_400_000;
const PIC = /\.(png|jpe?g|gif|webp|avif|svg|bmp|heic)$/i,
  icon = p =>
    ui[p.type?.startsWith('image/') || (p.kind === 'path' && PIC.test(p.ref)) ? 'image' : (ICON[p.kind] ?? 'pin')];
const live = () =>
  (S.cur?.pins ?? [])
    .filter(p => !p.until?.at || new Date(p.until.at) > Date.now())
    .sort((a, b) => b.at.localeCompare(a.at));
// "until 18:30", "until tomorrow", "12 min left"
function left(p) {
  if (!p.until) return '';
  if (!p.until.at) return p.until.title ? `until “${p.until.title}” is in` : 'until the work is in';
  const at = new Date(p.until.at),
    ms = at - Date.now(),
    days = Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / DAY),
    end = at.getHours() === 23 && at.getMinutes() === 59;
  return ms < 3_600_000
    ? `${Math.max(1, Math.ceil(ms / 60_000))} min left`
    : days === 0
      ? end
        ? 'until tonight'
        : `until ${clock(at)}`
      : days === 1
        ? end
          ? 'until tomorrow'
          : `until tomorrow ${clock(at)}`
        : days < 7
          ? `until ${at.toLocaleDateString([], { weekday: 'long' })}`
          : `until ${at.toLocaleDateString([], { day: 'numeric', month: 'short' })}`;
}
const by = p => (p.by === 'user' ? (S.guest ? S.guest.me : 'You') : (seat(p.by)?.name ?? p.name)),
  sign = p =>
    p.by === 'user'
      ? ''
      : seat(p.by)
        ? `<span class="who" style="--c:${colorOf(p.by)}">${mark(seat(p.by))}</span>`
        : '';
let open = false,
  had = new Set(),
  of = null;
export function drawPins(news) {
  const box = $('pins'),
    l = live();
  if (of !== S.cur?.id) {
    of = S.cur?.id;
    open = false;
    had = new Set(l.map(p => p.id));
  }
  box.hidden = !l.length;
  if (!l.length) {
    open = false;
    had.clear();
    return setHtml(box, '');
  }
  if (!box.querySelector('.pn-bar')) {
    box._html = null;
    box.innerHTML =
      '<div class="pn-bar"><span class="pn-sign"></span><div class="pn-row"></div></div><div class="pn-list scroll" role="list" hidden></div>';
  }
  const [bar, all] = box.children,
    row = bar.querySelector('.pn-row');
  setHtml(bar.querySelector('.pn-sign'), ui.pin);
  setHtml(
    row,
    `${l
      .slice(0, 12)
      .map(
        p =>
          `<button class="pn${news && !had.has(p.id) ? ' new' : ''}" data-do="pinGo" data-id="${esc(p.id)}" data-tip="${esc([p.why, by(p), left(p)].filter(Boolean).join(' · '))}">${icon(p)}<span class="cut">${esc(p.title)}</span>${p.until?.at && left(p) ? `<small>${esc(left(p))}</small>` : ''}</button>`,
      )
      .join('')}`,
  );
  bar.querySelector('.pn-all')?.remove();
  bar.append(
    node(
      `<button class="pn-all" data-do="pinList" aria-expanded="${open}" aria-label="${l.length} pinned, show all"><span></span>${ui['chevron-down']}</button>`,
    ),
  );
  had = new Set(l.map(p => p.id));
  fit();
  all.hidden = !open;
  if (open)
    setHtml(
      all,
      l
        .map(
          p =>
            `<div class="pn-item" role="listitem"><button class="pn-go" data-do="pinGo" data-id="${esc(p.id)}"><span class="pn-icon">${icon(p)}</span><span class="grow"><b class="cut">${esc(p.title)}</b>${p.why ? `<span class="pn-why">${esc(p.why)}</span>` : ''}<small>${sign(p)}${esc(by(p))}<i>·</i><span class="cut">${esc(left(p) || 'for good')}</span></small></span></button>${S.guest ? '' : `<span class="pn-do">${p.until ? ib('check', 'Keep it for good', `data-do="pinKeep" data-id="${esc(p.id)}"`) : ''}${ib('calendar-clock', 'How long', `data-do="pinUntil" data-id="${esc(p.id)}"`)}${ib('pin-off', 'Unpin', `data-do="pinDrop" data-id="${esc(p.id)}"`)}</span>`}</div>`,
        )
        .join(''),
    );
}
// As many as fit on one line; the button at the end says how many there are.
function fit() {
  const box = $('pins'),
    row = box.querySelector('.pn-row');
  if (!row || box.hidden) return;
  let shown = 0,
    used = 0;
  row.classList.add('sizing');
  for (const b of row.children) b.hidden = false;
  const end = row.clientWidth,
    wide = [...row.children].map(b => b.offsetWidth);
  row.classList.remove('sizing');
  for (let i = 0; i < wide.length; i++) {
    used += Math.min(wide[i], 220) + 2;
    if (shown === i && (!i || used <= end)) shown++;
  }
  for (const [i, b] of [...row.children].entries()) {
    b.hidden = i >= shown;
    b.style.minWidth = shown > 1 ? `${Math.min(wide[i], 220)}px` : '';
  }
  const more = live().length - shown,
    s = box.querySelector('.pn-all > span');
  s.textContent = look('pins') === 'off' ? `${live().length} pinned` : more > 0 ? `+${more}` : '';
}
new ResizeObserver(() => requestAnimationFrame(fit)).observe($('pins'));
whileSeen(15_000, () => {
  if (S.cur?.pins?.some(p => p.until?.at)) drawPins();
});
const shut = back => {
  if (!open) return;
  open = false;
  drawPins();
  if (back) $('pins').querySelector('.pn-all')?.focus();
};
document.addEventListener('pointerdown', e => {
  if (open && !e.target.closest('#pins, #pop')) shut();
});
document.addEventListener(
  'keydown',
  e => {
    if (e.key === 'Escape' && open && !document.querySelector('#pop')) {
      e.stopImmediatePropagation();
      shut(true);
    }
  },
  true,
);

const get = b => (S.cur.pins ?? []).find(p => p.id === b.dataset.id),
  send = (id, body) => api(`threads/${S.cur.id}/pins`, { id, ...body }).catch(e => note(e.message));
const same = (p, t) =>
    p.kind === t.kind &&
    (t.kind === 'message' ? p.n === t.n : t.kind === 'file' ? p.n === t.n && p.ref === t.ref : p.ref === t.ref),
  pinned = t => live().find(p => same(p, t) || (t.kind === 'made' && p.kind === 'path' && p.title === t.title));
const add = t =>
  api(`threads/${S.cur.id}/pins`, {
    do: 'add',
    ...(look('pins.for') === 'good' ? {} : { until: look('pins.for') }),
    ...t,
  }).then(
    () => note('Pinned at the top'),
    e => note(e.message),
  );
export const PINS = {
  pinList: () => {
    open = !open;
    drawPins();
    if (open) $('pins').querySelector('.pn-go')?.focus({ focusVisible: false });
  },
  pinGo: b => {
    const p = get(b);
    if (!p) return;
    shut();
    if (p.kind === 'report') return openReport(p.in ?? S.cur.id, p.ref);
    if (p.kind === 'sheet') return EASEL.sheetOpen({ dataset: { id: p.ref } });
    if (p.kind === 'path') return FDO.fileAt({ dataset: { path: p.ref } });
    if (p.kind === 'link') return window.open(p.ref, '_blank', 'noopener');
    if (p.kind === 'job') return document.dispatchEvent(new CustomEvent('tojob', { detail: p.ref }));
    if (p.n && byNumber(p.n)) return go(p.n);
    document.dispatchEvent(new CustomEvent('tojob', { detail: null }));
  },
  pinDrop: b => send(b.dataset.id, { do: 'drop' }),
  pinKeep: b => send(b.dataset.id, { do: 'keep' }),
  pinUntil: b => {
    const p = get(b),
      at = (label, until) => ({ label, icon: ui['calendar-clock'], run: () => send(p.id, { do: 'until', until }) });
    if (p)
      menu(
        b,
        [
          { head: 'Keep it' },
          at('For two hours', '2h'),
          at('Until tonight', 'tonight'),
          at('Until tomorrow', 'tomorrow'),
          at('For a week', '7d'),
          { label: 'For good', icon: ui.pin, on: !p.until, run: () => send(p.id, { do: 'keep' }) },
        ],
        { end: true },
      );
  },
};
const OF = {
    file: 'the file',
    path: 'the file',
    made: 'it',
    report: 'the report',
    link: 'the link',
    sheet: 'the canvas',
    job: 'the job',
    idea: 'the idea',
  },
  call = t => (OF[t.kind] ? ` ${OF[t.kind]}` : '');
// The entry in a menu: pins it, or takes it down when it is up.
export const pinItems = t => {
  if (S.guest || !t) return [];
  const p = pinned(t);
  return [
    p
      ? { label: `Unpin${call(t)}`, icon: ui['pin-off'], run: () => send(p.id, { do: 'drop' }) }
      : { label: `Pin${call(t)} to the top`, icon: ui.pin, run: () => add(t) },
  ];
};
// What is under the pointer, as something that can be pinned.
function what(t) {
  const m = t.closest('#list .msg[data-n]'),
    n = +m?.dataset.n,
    f = m && t.closest('.shared .pic, .shared .doc'),
    id = f && (f.dataset.f ?? f.querySelector('img')?.src ?? '').split('/').pop();
  if (f && byNumber(n)?.files?.some(x => x.id === id)) return { kind: 'file', n, ref: id };
  const r = t.closest('[data-do=report]');
  if (r) return { kind: 'report', ref: r.dataset.id, ...(r.dataset.t !== S.cur.id ? { in: r.dataset.t } : {}) };
  const at = t.closest('[data-do=fileAt][data-path], .picture[data-path]');
  if (at) return { kind: 'path', ref: at.dataset.path };
  const a = t.closest('.body a[href], .lcard');
  if (a && /^https?:/.test(a.href))
    return {
      kind: 'link',
      ref: a.href,
      title: a.querySelector('b')?.textContent ?? (a.textContent === a.href ? '' : a.textContent),
    };
  const s = t.closest('.sheetcard[data-id]');
  if (s) return { kind: 'sheet', ref: s.dataset.id };
  const j = t.closest('.job[data-job]');
  if (j && S.cur.jobs?.some(x => x.id === j.dataset.job)) return { kind: 'job', ref: j.dataset.job };
  const made = t.closest('[data-do=fileOpen]');
  if (made) {
    const d = made.querySelector('[data-do=fileTalk]'),
      title = made.querySelector('.words, .cap')?.textContent;
    return S.cur.reports?.some(x => x.id === made.dataset.id) || made.querySelector('[data-do=reportSave]')
      ? { kind: 'report', ref: made.dataset.id, ...(made.dataset.t !== S.cur.id ? { in: made.dataset.t } : {}) }
      : /^\d+-\d+$/.test(made.dataset.id)
        ? d && made.dataset.t === S.cur.id
          ? { kind: 'message', n: +d.dataset.n }
          : null
        : { kind: 'made', ref: made.dataset.id, title };
  }
  const i = t.closest('#board .item'),
    id_ = i?.querySelector('[data-id]')?.dataset.id;
  if (id_ && S.cur.board?.some(x => x.id === id_)) return { kind: 'idea', ref: id_ };
  return m ? { kind: 'message', n } : null;
}
export const pinsFor = t => pinItems(what(t));
// The shortcut takes the message under the pointer, or the last thing somebody here said.
let over = null;
document.addEventListener(
  'pointermove',
  e => {
    over = e.target;
  },
  { passive: true },
);
export function pinLast(last) {
  if (S.guest || !S.cur) return;
  const el = !last && over?.isConnected && over.closest?.('#list .msg[data-n]'),
    n = el ? +el.dataset.n : S.cur.messages.findLast(m => m.from !== 'user' && m.text)?.n;
  if (!n) return note('There is nothing to pin yet');
  pinItems({ kind: 'message', n })[0].run();
}
document.addEventListener('dress', () => {
  if (S.cur) fit();
});
