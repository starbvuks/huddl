// One of several threads in the window. It is this same app in a frame of its own, so its feed, draft, scroll and live updates are never mixed up with another's.
// What belongs to the whole window (the list, the room panel, search, documents) is done by the window around it: deck.js.
import { S, $, shut, popFor } from './core.js';
import { Line } from './line.js';
import { go, scroll } from './chat.js';
import { picked, takePicks } from './panel.js';

// A side chat hears the news the same way, when it lies in a window that has them.
const home = S.pane || (S.side && parent !== window) ? parent.room?.deck : null,
  me = () => window.frameElement;
// All panes hear the news through the one line the window has. A browser allows six lines to one server, and each pane with its own would use them up.
class Wire extends EventTarget {
  constructor() {
    super();
    this.onerror = null;
    this.tap = home.tap(
      me(),
      // The window and the other panes hold the same event, so each pane keeps a copy of its own.
      (type, data) => this.dispatchEvent(new MessageEvent(type, { data: structuredClone(data) })),
      () => this.onerror?.(),
    );
    addEventListener('pagehide', () => this.tap.end());
  }
  addEventListener(type, f) {
    this.tap.want(type);
    super.addEventListener(type, f);
  }
}
export const wire = () => (home?.tap ? new Wire() : new Line());

// Where someone is in a conversation, so it can go on in the same place in another frame. null: at the end.
export function where() {
  if (scroll.stick) return null;
  const top = $('feed').getBoundingClientRect().top,
    el = [...$('list').querySelectorAll('.msg[data-n]')].find(e => e.getBoundingClientRect().bottom > top + 1);
  return el ? { n: +el.dataset.n, y: el.getBoundingClientRect().top - top } : null;
}
export function stand(at) {
  const feed = $('feed');
  if (!at) {
    scroll.stick = true;
    feed.scrollTop = feed.scrollHeight;
    return;
  }
  go(at.n);
  const el = $('list').querySelector(`.msg[data-n="${at.n}"]`);
  if (!el) return;
  el.classList.remove('flash');
  feed.scrollTo({
    top: feed.scrollTop + el.getBoundingClientRect().top - feed.getBoundingClientRect().top - at.y,
    behavior: 'instant',
  });
}

const UP = [
  'open',
  'dm',
  'new',
  'settings',
  'palette',
  'side',
  'panel',
  'tab',
  'reports',
  'digest',
  'asides',
  'asideOn',
  'threadMenu',
  'report',
  'fileOpen',
  'sharedOpen',
  'fileAt',
  'fileShow',
  'fileApp',
  'sheetOpen',
  'invite',
];
export function startPane({ DO, open, insert, upload, paths, studio }) {
  const root = document.documentElement,
    text = $('text'),
    head = document.querySelector('#main > header');
  for (const n of UP)
    DO[n] = b =>
      home.up(
        me(),
        n,
        { ...b?.dataset, ...(n === 'threadMenu' ? { id: S.cur.id, pane: '1' } : {}) },
        b?.getBoundingClientRect?.(),
      );
  Object.assign(DO, {
    zoom: b => {
      const i = b.querySelector('img');
      home.zoom(i.src, i.alt);
    },
    paneFill: () => home.fill(me()),
    paneClose: () => home.close(me()),
  });
  for (const k of ['pointerdown', 'focusin'])
    document.addEventListener(
      k,
      e => home.touch(me(), k === 'pointerdown' ? e.target.closest?.('[data-do]')?.dataset.do : ''),
      true,
    );

  // A pane changes height all the time. Who was reading the end still is afterwards.
  new ResizeObserver(() => {
    if (scroll.stick) $('feed').scrollTop = $('feed').scrollHeight;
  }).observe($('feed'));

  // The top of a pane is its handle: pulling it takes the thread somewhere else.
  let drag = null;
  const over = keep => {
    const d = drag;
    drag = null;
    if (!d?.on) return;
    home.letGo(keep);
    const stop = e => {
      e.stopPropagation();
      e.preventDefault();
    };
    addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', stop, true), 60);
  };
  head.addEventListener('pointerdown', e => {
    if (e.button || e.ctrlKey || e.target.closest('.ib, input, .when-hidden')) return;
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!e.buttons) return over(false);
    if (!drag.on) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6 || !home.lift(me())) return;
      drag.on = true;
      head.setPointerCapture(e.pointerId);
      getSelection().removeAllRanges();
      shut();
    }
    home.carry(me(), e.clientX, e.clientY);
  });
  addEventListener('pointerup', () => over(true));
  addEventListener('pointercancel', () => over(false));
  addEventListener(
    'keydown',
    e => {
      if (e.key === 'Escape' && drag?.on) {
        e.stopImmediatePropagation();
        over(false);
      }
    },
    true,
  );
  head.addEventListener('dblclick', e => {
    if (!e.target.closest('button, input')) home.fill(me());
  });

  return {
    open,
    go,
    insert,
    upload,
    paths,
    where,
    stand,
    shut: () => {
      if (!popFor(text)) shut();
    },
    focus: () => text.focus({ preventScroll: true }),
    typing: () => (document.activeElement === text ? [text.selectionStart, text.selectionEnd] : null),
    picks: () => [...picked],
    takePicks,
    run: (name, data) => DO[name]?.(Object.assign(text.dataset, data) && text),
    rename: () => DO.rename(),
    studio,
    // How it stands among the others: which one you are in, and what of the window's top it has to leave room for.
    dress: ({ focused, lone, corner, end, low, big, zoom, controls }) => {
      for (const [k, v] of Object.entries({ focused, lone, corner, end, low, full: big }))
        root.classList.toggle(k, !!v);
      root.style.setProperty('--zoom', zoom || 1);
      root.style.setProperty('--controls', `${controls || 0}px`);
    },
  };
}
