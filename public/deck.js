// Several threads in one window. With one thread this file does nothing but wait; the app draws it the way it always did.
// With two to four, each gets a frame (pane.js) and the page around them keeps the list, the panel and the keys, which follow the pane you are in.
import { look, S, $, ui, esc, node, setHtml, store, menu, note, shut, popFor, link, PC, cmdKey, calm } from './core.js';
import { where, stand } from './pane.js';
import { keyOf } from './comfort.js';
import {
  beside as putBeside,
  drop,
  even,
  fits,
  ids,
  insert,
  MOST,
  need,
  next,
  places,
  pull,
  replace,
  shape,
  shapeOf,
  shapes,
  squeeze,
  swap,
  tidy,
  without,
} from './tiles.js';

const main = $('main'),
  line = d =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`,
  box_ = '<rect width="18" height="18" x="3" y="3" rx="2" />';
// Icons in the manner of Lucide (ISC), which the rest of the app uses.
const ICON = {
  columns: line(`${box_}<path d="M12 3v18" />`),
  rows: line(`${box_}<path d="M3 12h18" />`),
  grid: line(`${box_}<path d="M12 3v18M3 12h18" />`),
  lead: line(`${box_}<path d="M14 3v18M14 12h7" />`),
  top: line(`${box_}<path d="M3 14h18M12 14v7" />`),
  three: line(`${box_}<path d="M9 3v18M15 3v18" />`),
  three_: line(`${box_}<path d="M3 9h18M3 15h18" />`),
  less: line('<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" />'),
};
const SHAPE = {
    columns: 'Side by side',
    rows: 'Stacked',
    grid: 'Grid',
    lead: 'One large, the rest beside it',
    top: 'One large, the rest below it',
  },
  NEW = '~new',
  LIMIT = 'Four is the most. Close one first.';
let air = '',
  ctx = null,
  tree = null,
  focus = '',
  full = false,
  up = false,
  tight = false,
  box = null,
  opening = Promise.resolve(),
  lines = [],
  seen = null,
  noteAt = null;
const frames = new Map(),
  taps = new Set(),
  heard = new Set();
const title = id => S.threads.get(id)?.title ?? 'Thread',
  name = id => {
    const t = S.threads.get(id);
    return t?.dm ? (t.seats[0]?.name ?? t.title) : (t?.title ?? 'Thread');
  },
  of = f => [...frames.values()].find(p => p.f === f),
  way = p => (p?.ready ? p.f.contentWindow?.room?.pane : null),
  now = () => way(frames.get(focus));
const save = () => {
  if (tree && ids(tree).length > 1) store.split = JSON.stringify({ tree, focus, full });
  else store.removeItem('split');
};
const strip = () => box?.firstElementChild,
  area = () => box.children[1],
  whole = () => (S.deck ? tree : S.cur ? { id: S.cur.id } : null);

/* ---------- frames ---------- */
function frame(id) {
  if (frames.has(id)) return frames.get(id);
  const el = node('<section class="tile" hidden><iframe></iframe></section>'),
    p = { id, el, f: el.firstElementChild, ready: false };
  p.done = new Promise(ok => {
    p.ok = ok;
  });
  frames.set(id, p);
  p.f.src = `/?pane#${id}`;
  area().append(el);
  p.late = setTimeout(() => came(p), 4000);
  return p;
}
function came(p) {
  clearTimeout(p.late);
  if (frames.get(p.id) !== p) return;
  const first = !p.ready;
  p.ready = true;
  if (first) {
    p.ok();
    if (p.id === S.cur?.id && ctx.picks().length) way(p)?.takePicks(ctx.picks());
    if (up) p.el.classList.add('new');
  }
  draw();
}
function away(p) {
  clearTimeout(p.late);
  frames.delete(p.id);
  for (const t of taps) if (t.f === p.f) taps.delete(t);
  p.el.remove();
}
// The same frame goes on with another thread. It keeps its place and nothing has to load again.
function reuse(old, id) {
  const p = frames.get(old);
  frames.delete(old);
  if (!p?.ready) {
    if (p) {
      clearTimeout(p.late);
      p.el.remove();
    }
    return frame(id);
  }
  p.id = id;
  frames.set(id, p);
  p.busy = way(p).open(id);
  return p;
}

/* ---------- drawing ---------- */
const state = t =>
  t?.asks || t?.cards
    ? `<span class="needs">${ui['circle-question-mark']}</span>`
    : t?.busy
      ? '<span class="spin"></span>'
      : t && t.id !== focus && ctx.seen(t) < t.count
        ? '<span class="dot"></span>'
        : ui[t?.dm ? 'lock' : t?.room ? 'door-open' : 'message-circle'];
function drawStrip() {
  if (!S.deck || strip().hidden) return;
  const all = ids(tree);
  setHtml(
    strip(),
    `<span class="when-hidden"><span class="lights"></span><button class="ib" data-do="side" data-tip="Show threads" data-cmd="side" data-key="${keyOf('side')}" aria-label="Show threads">${ui['panel-left']}</button></span><div class="tiletabs" role="tablist" aria-label="Open threads">${all.map(id => `<span class="tiletab${id === focus ? ' on' : ''}"><button role="tab" data-do="tileGo" data-id="${esc(id)}" aria-selected="${id === focus}"><span class="state">${state(S.threads.get(id))}</span><span class="cut">${esc(name(id))}</span></button><button class="ib sm" data-do="tileClose" data-id="${esc(id)}" aria-label="Close ${esc(name(id))}">${ui.x}</button></span>`).join('')}</div>${full ? `<button class="ib" data-do="tileFill" data-tip="Show all panes" data-cmd="fill" data-key="${keyOf('fill')}" aria-label="Show all panes">${ICON.less}</button>` : ''}<button class="ib" data-do="panel" data-tip="Room panel" data-cmd="panel" data-key="${keyOf('panel')}" aria-label="Room panel">${ui['panel-right']}</button>`,
  );
}
// The most width the panes can have: a wide room panel gives way before they do.
const spare = () => innerWidth - $('side').offsetWidth - ($('room').offsetWidth && innerWidth > 1000 ? 290 : 0);
function draw() {
  if (!S.deck) return;
  if (!up) {
    if (!ids(tree).every(id => frames.get(id)?.ready)) return;
    up = true;
    main.classList.add('decked');
    box.classList.add('up');
    hush();
    ctx.arrived();
  }
  const min = need(tree);
  main.style.minWidth = spare() >= min.w ? `${min.w}px` : '';
  const here = tidy(tree, id => frames.get(id)?.ready);
  if (!here) return;
  const many = ids(tree).length > 1,
    w = main.clientWidth;
  tight = !fits(here, w, main.clientHeight);
  const one = many && (full || tight);
  strip().hidden = !one;
  box.classList.toggle('one', one);
  drawStrip();
  const h = area().clientHeight,
    at = places(here, w, h),
    hidden = getComputedStyle($('side')).display === 'none',
    closed = getComputedStyle($('room')).display === 'none',
    root = document.documentElement,
    r = navigator.windowControlsOverlay?.getTitlebarAreaRect?.();
  for (const p of at.panes) {
    const f = frames.get(p.id),
      s = f.el.style,
      on = p.id === focus,
      [x, y, x2, y2] = one ? [0, 0, w, h] : [p.x, p.y, p.x + p.w, p.y + p.h].map(Math.round);
    f.el.hidden = false;
    f.el.classList.toggle('back', one && !on);
    f.el.inert = one && !on;
    Object.assign(s, { left: `${x}px`, top: `${y}px`, width: `${x2 - x}px`, height: `${y2 - y}px` });
    f.f.title = title(p.id);
    way(f)?.dress({
      focused: on || one,
      lone: one,
      corner: !one && !x && !y && hidden,
      end: !one && !y && x2 >= w - 1,
      low: one || y > 0,
      big: root.classList.contains('full'),
      zoom: root.style.getPropertyValue('--zoom'),
      controls: PC && !one && !y && x2 >= w - 1 && closed && r?.right ? innerWidth - r.right : 0,
    });
    // Only now it has the size it will be read at.
    if (f.at !== undefined && f.ready) {
      way(f)?.stand(f.at);
      delete f.at;
    }
  }
  lines = one ? [] : at.bars;
  while (area().querySelectorAll(':scope > .tilebar').length < lines.length) area().append(bar());
  for (const [i, el] of [...area().querySelectorAll(':scope > .tilebar')].entries()) {
    const b = lines[i];
    if (!b) {
      el.remove();
      continue;
    }
    const row = b.dir === 'row';
    el._bar = b;
    el.className = `tilebar ${b.dir}${el._held ? ' held' : ''}`;
    el.setAttribute('aria-orientation', row ? 'vertical' : 'horizontal');
    el.setAttribute('aria-valuenow', Math.round((100 * b.got[b.i]) / b.whole));
    Object.assign(
      el.style,
      row
        ? { left: `${Math.round(b.x)}px`, top: `${b.y}px`, width: '', height: `${b.long}px` }
        : { left: `${b.x}px`, top: `${Math.round(b.y)}px`, width: `${b.long}px`, height: '' },
    );
  }
}
// The line between two panes: pull it, press the arrows on it, or click it twice to even out.
function bar() {
  const el = node(
      '<div class="tilebar" role="separator" tabindex="0" aria-label="Resize the panes" aria-valuemin="0" aria-valuemax="100"></div>',
    ),
    level = () => {
      tree = even(tree, el._bar.path);
      draw();
      save();
    };
  el.addEventListener('pointerdown', e => {
    if (e.button) return;
    const b = el._bar,
      was = tree,
      row = b.dir === 'row',
      from = row ? e.clientX : e.clientY;
    if (!ids(tree).every(id => frames.get(id)?.ready)) return;
    let at = b.got[b.i],
      due = 0;
    const start = at;
    el.setPointerCapture(e.pointerId);
    document.body.classList.add('dragging', `tiling-${b.dir}`);
    el._held = true;
    draw();
    el.onpointermove = m => {
      at = start + (row ? m.clientX : m.clientY) - from;
      due ||= requestAnimationFrame(() => {
        due = 0;
        if (Math.abs(at - start) < 2 && tree === was) return;
        tree = pull(was, b, at);
        draw();
      });
    };
    el.onpointerup = el.onpointercancel = () => {
      cancelAnimationFrame(due);
      el.onpointermove = el.onpointerup = el.onpointercancel = null;
      document.body.classList.remove('dragging', 'tiling-row', 'tiling-col');
      el._held = false;
      draw();
      if (Math.abs(at - start) >= 2) {
        tree = pull(was, b, at);
        draw();
        save();
      }
    };
  });
  el.addEventListener('dblclick', level);
  el.addEventListener('keydown', e => {
    const b = el._bar,
      d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (e.key === 'Enter') {
      e.preventDefault();
      return level();
    }
    if (!d || cmdKey(e) || (b.dir === 'row') !== /Left|Right/.test(e.key)) return;
    e.preventDefault();
    tree = pull(tree, b, b.got[b.i] + d * 24, 0);
    draw();
    save();
  });
  return el;
}

/* ---------- opening, arranging, closing ---------- */
const PANES = {
  // open() in app.js asks here first. A thread that is in view gets the focus, any other takes the place of the one you are in.
  show(id) {
    if (id !== focus) {
      if (!ids(tree).includes(id)) {
        const old = focus;
        tree = replace(tree, old, id);
        reuse(old, id);
      }
      focus = id;
    }
    draw();
    save();
  },
  sync() {
    const p = now();
    if (p) ctx.takePicks(p.picks());
  },
  give: l => now()?.takePicks(l),
  has: id => ids(tree).includes(id),
  id: () => focus,
  // These wait until the pane has the thread they are about.
  later(f) {
    const p = frames.get(focus);
    p?.done
      .then(() => p.busy)
      .then(() => {
        const w = way(p);
        if (w) f(w);
      });
  },
  go(n) {
    this.later(p => p.go(n));
  },
  insert(s) {
    this.later(p => p.insert(s));
  },
  upload(l) {
    this.later(p => p.upload(l));
  },
  paths(l) {
    this.later(p => p.paths(l));
  },
  run(what, data) {
    this.later(p => p.run(what, data));
  },
  rename: async id => {
    await aim(id);
    PANES.later(p => p.rename());
  },
  focus() {
    this.later(p => p.focus());
  },
  strip: drawStrip,
  draw,
  page: id => frames.get(id)?.f.contentDocument,
  command: id => frames.get(focus)?.f.contentWindow?.room?.command?.(id),
  // Threads that are gone leave without a hole. False when nothing is left, so the app picks another.
  leave(...gone) {
    const l = ids(tree),
      rest = without(tree, ...gone);
    if (!l.some(id => gone.includes(id))) return false;
    if (!rest) {
      end();
      return false;
    }
    const left = ids(rest);
    if (left.length === 1) {
      exit(left[0]);
      return true;
    }
    const at = l.indexOf(focus);
    tree = rest;
    for (const id of gone) if (frames.has(id)) away(frames.get(id));
    if (!left.includes(focus)) {
      const to = left[Math.min(at, left.length - 1)];
      aim(to).then(() => PANES.focus());
    } else draw();
    save();
    return true;
  },
};
function aim(id) {
  if (id === focus && S.cur?.id === id) return opening;
  focus = id;
  draw();
  save();
  return (opening = ctx.open(id));
}
function hush(back) {
  const n = $('note');
  if (back) {
    noteAt?.replaceWith(n);
    noteAt = null;
    return;
  }
  if (noteAt) return;
  noteAt = document.createComment('note');
  n.replaceWith(noteAt);
  box.append(n);
}
function enter(t, id, { back = false } = {}) {
  const cur = S.cur?.id,
    at = back ? undefined : where();
  box?.remove();
  frames.clear();
  for (const t of taps) if (!t.f.closest('#aside')) taps.delete(t);
  up = false;
  full = false;
  tree = t;
  focus = id;
  box = node('<div id="deck"><header class="top drag tilestrip" hidden></header><div class="tiles"></div></div>');
  main.append(box);
  S.deck = PANES;
  seen ??= new ResizeObserver(() => draw());
  seen.observe(main);
  $('text').focus = () => S.deck?.focus();
  if (back) main.classList.add('decked');
  for (const x of ids(t)) {
    const p = frame(x);
    if (x === cur) p.at = at;
  }
  save();
  if (!back)
    Promise.all(ids(t).map(x => frames.get(x)?.done)).then(() => {
      if (S.deck && focus === id) (opening = ctx.open(id)).then(() => PANES.focus());
    });
}
// Back to one thread: its pane fills the window while the page behind it draws the same thing, and then steps aside.
async function exit(id) {
  const old = box,
    p = frames.get(id),
    at = way(p)?.where() ?? null,
    typing = way(p)?.typing(),
    inside = old.contains(document.activeElement);
  for (const x of [...frames.values()]) if (x !== p) away(x);
  if (p) Object.assign(p.el.style, { left: 0, top: 0, width: '100%', height: '100%' });
  old.classList.add('over');
  old.querySelectorAll('.tilebar').forEach(b => {
    b.remove();
  });
  strip().hidden = true;
  end(true);
  try {
    await ctx.back(id);
    if (!S.deck) stand(at);
  } finally {
    old.remove();
  }
  if (!S.deck && (inside || typing)) {
    $('text').focus({ preventScroll: true });
    if (typing) $('text').setSelectionRange(...typing);
  }
}
function end(keep) {
  S.deck = null;
  hush(true);
  delete $('text').focus;
  seen?.unobserve(main);
  main.classList.remove('decked');
  main.style.minWidth = '';
  frames.clear();
  if (!keep) {
    for (const t of taps) if (!t.f.closest('#aside')) taps.delete(t);
    box.remove();
  }
  box = null;
  tree = null;
  focus = '';
  up = full = false;
  save();
}
// Everything that changes who is where ends up here.
function arrange(t, id, { grab = true } = {}) {
  if (!S.deck) return ids(t).length < 2 ? ctx.open(id) : enter(t, id);
  const was = ids(tree),
    gone = was.filter(x => !ids(t).includes(x)),
    fresh = !was.includes(id);
  if (full && ids(t).length > 1) full = false;
  tree = t;
  if (fresh && gone.length === 1) reuse(gone[0], id);
  else for (const x of ids(t)) frame(x);
  draw();
  save();
  const p = frames.get(id);
  return p.done.then(() => S.deck && frames.get(id) === p && aim(id)).then(() => grab && S.deck && PANES.focus());
}
export function beside(id) {
  if (S.guest || !S.cur) return;
  const t = whole();
  if (ids(t).includes(id)) return S.deck ? aim(id).then(() => PANES.focus()) : note('That one is already open');
  if (ids(t).length >= MOST) return note(LIMIT);
  const [w, h] = [Math.max(main.clientWidth, spare()), main.clientHeight],
    by = S.deck ? focus : S.cur.id,
    side = look('split.side'),
    there = side !== 'auto' && insert(t, by, side, id);
  arrange(there && fits(there, w, h) ? there : putBeside(t, by, id, w, h), id);
}

/* ---------- letting go of a thread somewhere in the window ---------- */
let mark = null,
  ghost = null,
  spot = null;
const WORDS = {
  left: ['Open on the left', 'Move to the left'],
  right: ['Open on the right', 'Move to the right'],
  top: ['Open above', 'Move above'],
  bottom: ['Open below', 'Move below'],
};
// A side that only has the room once the panel next to it gives way counts too.
function reach(t, id, x, y, w, h) {
  const got = drop(t, id, x, y, w, h),
    W = spare();
  if ((got && WORDS[got.how]) || W <= w) return got;
  const k = w / W,
    more = drop(t, id, x / k, y, W, h);
  return more && WORDS[more.how] ? { ...more, box: { ...more.box, x: more.box.x * k, w: more.box.w * k } } : got;
}
// True while the pointer is over the conversations. Shows where the thread would go.
export function over(id, x, y) {
  const r = main.getBoundingClientRect(),
    t = whole();
  if (!t || S.guest || x < r.left || x >= r.right || y < r.top || y >= r.bottom) {
    clearMark();
    return false;
  }
  id ||= NEW;
  const top = S.deck && !strip().hidden ? strip().offsetHeight : 0,
    h = r.height - top,
    one = S.deck && !strip().hidden;
  spot = one ? squeeze(t, focus, id, x - r.left, r.width, h) : reach(t, id, x - r.left, y - r.top - top, r.width, h);
  if (spot && !one && !S.deck && spot.how === 'in')
    spot = squeeze(
      t,
      S.cur.id,
      id,
      x - r.left,
      r.width,
      h,
      !fits(insert(t, S.cur.id, 'right', id), Math.max(r.width, spare()), h) &&
        !fits(insert(t, S.cur.id, 'bottom', id), r.width, h),
    );
  if (!spot) {
    clearMark();
    return true;
  }
  if (!mark) {
    mark = node('<div id="landing"><span></span></div>');
    document.body.append(mark);
  }
  const b = spot.box;
  Object.assign(mark.style, {
    left: `${r.left + b.x + 6}px`,
    top: `${r.top + top + b.y + 6}px`,
    width: `${b.w - 12}px`,
    height: `${b.h - 12}px`,
  });
  const says =
    WORDS[spot.how]?.[+ids(t).includes(id)] ?? `${spot.how === 'swap' ? 'Swap with' : 'In place of'} ${name(spot.on)}`;
  if (mark.firstChild.textContent !== says) mark.firstChild.textContent = says;
  return true;
}
export const landing = () => !!spot;
const clearMark = () => {
  mark?.remove();
  mark = null;
  spot = null;
};
export async function letGo(id, keep, make) {
  const s = spot;
  if (!keep || !s) return clearMark();
  mark.classList.add('set');
  const m = mark;
  mark = null;
  spot = null;
  try {
    let t = s.tree;
    if (!id) {
      id = await make();
      t = ids(whole()).includes(id) ? whole() : swap(t, NEW, id);
    }
    await Promise.race([arrange(t, id), new Promise(r => setTimeout(r, 4000))]);
    if (S.deck && !up)
      await Promise.race([Promise.all([...frames.values()].map(p => p.done)), new Promise(r => setTimeout(r, 4000))]);
  } catch (e) {
    note(e.message);
  } finally {
    m.classList.add('out');
    setTimeout(() => m.remove(), calm() ? 0 : 160);
  }
}

/* ---------- what the panes may ask of the window ---------- */
const at = node('<i id="tileAt" aria-hidden="true"></i>');
at.focus = () => now()?.focus();
let last = { name: '', at: 0 };
const HOME = {
  tap(f, say, lost) {
    const t = { f, say, lost };
    taps.add(t);
    setTimeout(() => {
      if (taps.has(t) && !link.down) say('hello', {});
    });
    return {
      want: type => {
        if (heard.has(type)) return;
        heard.add(type);
        ctx.events.addEventListener(type, e => {
          for (const x of [...taps])
            if (x.f.isConnected) x.say(type, e.data);
            else taps.delete(x);
        });
      },
      end: () => taps.delete(t),
    };
  },
  ready(f) {
    const p = of(f);
    if (p) came(p);
  },
  touch(f, what) {
    const p = of(f);
    if (!p) return;
    if (what !== '' && popFor(at)) {
      last = { name: what && at.dataset.do === what ? what : '', at: performance.now() };
    }
    if (what !== '') {
      shut();
      for (const x of frames.values()) if (x !== p) way(x)?.shut();
    }
    if (p.id !== focus) aim(p.id);
  },
  async up(f, what, data, r) {
    const p = of(f);
    if (!p || (last.name === what && performance.now() - last.at < 400)) return;
    aim(p.id);
    await opening;
    const b = f.getBoundingClientRect();
    for (const k of Object.keys(at.dataset)) delete at.dataset[k];
    Object.assign(at.dataset, data, { do: what });
    Object.assign(at.style, {
      left: `${b.left + (r?.left ?? 0)}px`,
      top: `${b.top + (r?.top ?? 0)}px`,
      width: `${r?.width ?? 0}px`,
      height: `${r?.height ?? 0}px`,
    });
    ctx.DO[what]?.(at);
  },
  air(f, on) {
    const p = of(f);
    if (on === undefined) return !!p && air === p.id;
    const was = air;
    air = on ? p.id : '';
    if (on && was && was !== air) way(frames.get(was))?.studio();
  },
  picks(f, l) {
    if (of(f)?.id === S.cur?.id) ctx.takePicks(l);
  },
  zoom: (src, alt) => ctx.zoom(src, alt),
  fill: f => {
    const p = of(f);
    if (p) aim(p.id).then(() => press(['fill']));
  },
  close: f => {
    const p = of(f);
    if (p) PANES.leave(p.id);
  },
  lift(f) {
    const p = of(f);
    if (!p || !strip().hidden) return false;
    const t = S.threads.get(p.id);
    ghost = node(
      `<div class="ghost tileghost"><div class="row"><span class="state">${ui[t?.room ? 'door-open' : 'message-circle']}</span><span class="cut grow">${esc(name(p.id))}</span></div></div>`,
    );
    ghost._p = p;
    document.body.append(ghost);
    p.el.classList.add('lifted');
    document.body.classList.add('lifting');
    return true;
  },
  carry(f, x, y) {
    if (!ghost) return;
    const r = f.getBoundingClientRect();
    x += r.left;
    y += r.top;
    ghost.style.transform = `translate(${x + 12}px, ${y + 10}px)`;
    const on = over(ghost._p.id, x, y);
    ghost.classList.toggle('no', !on || !spot);
  },
  letGo(keep) {
    if (!ghost) return;
    const p = ghost._p;
    ghost.remove();
    ghost = null;
    p.el.classList.remove('lifted');
    document.body.classList.remove('lifting');
    letGo(p.id, keep);
  },
};

/* ---------- keys and menus ---------- */
function press([what, side]) {
  if (S.guest || !S.cur) return false;
  if (what === 'beside') {
    if (S.deck && ids(tree).length >= MOST) note(LIMIT);
    else ctx.pick();
    return true;
  }
  if (!S.deck) return false;
  const l = ids(tree),
    one = !strip().hidden;
  if (what === 'close') PANES.leave(focus);
  if (what === 'even') {
    tree = even(tree);
    draw();
    save();
  }
  if (what === 'fill') {
    if (tight) {
      full = false;
      note('The window is too small to show them all');
    } else full = !full;
    draw();
    save();
    PANES.focus();
  }
  if (what === 'go') {
    const to = one
      ? l[(l.indexOf(focus) + (side === 'left' || side === 'top' ? l.length - 1 : 1)) % l.length]
      : next(tree, focus, side);
    if (to) aim(to).then(() => PANES.focus());
  }
  if (what === 'move' && !one) {
    const n = next(tree, focus, side),
      t = n ? swap(tree, focus, n) : insert(tree, null, side, focus);
    if (fits(t, area().clientWidth, area().clientHeight)) {
      tree = t;
      draw();
      save();
    }
  }
  return true;
}
// What the shortcuts in keymap.js do here. They answer false when there is nothing to do, so the keys keep their old meaning.
export const PANE_CMD = {
  beside: () => press(['beside']),
  fill: () => press(['fill']),
  even: () => press(['even']),
  leave: () => press(['close']),
  ...Object.fromEntries(
    Object.entries({ left: 'left', right: 'right', up: 'top', down: 'bottom' }).flatMap(([k, side]) => [
      [`go${k}`, () => press(['go', side])],
      [`move${k}`, () => press(['move', side])],
    ]),
  ),
};
const shapeMenu = b => {
  const l = ids(tree),
    is = shapeOf(tree),
    w = Math.max(main.clientWidth, spare()),
    all = shapes(l.length),
    good = all.filter(k => fits(shape(k, l), w, main.clientHeight));
  menu(b, [
    { head: 'Arrange' },
    ...(good.length ? good : all).map(k => ({
      label: SHAPE[k],
      icon: l.length > 2 && k === 'columns' ? ICON.three : l.length > 2 && k === 'rows' ? ICON.three_ : ICON[k],
      on: is === k,
      run: () => {
        full = false;
        tree = shape(k, k === 'lead' || k === 'top' ? [focus, ...l.filter(x => x !== focus)] : l);
        draw();
        save();
        if (tight) note('The window is too small for that');
      },
    })),
    '-',
    { label: 'Even out', icon: ui['arrow-left-right'], key: keyOf('even'), run: () => press(['even']) },
  ]);
};
// What a thread's own menu gets.
export function paneItems(b, id) {
  if (S.guest) return [];
  const t = whole();
  if (!t) return [];
  if (!S.deck)
    return [
      id === S.cur.id
        ? { label: 'Open another beside it', icon: ICON.columns, key: keyOf('beside'), run: () => press(['beside']) }
        : { label: 'Open beside', icon: ICON.columns, run: () => beside(id) },
    ];
  if (!ids(t).includes(id)) return [{ label: 'Open beside', icon: ICON.columns, run: () => beside(id) }];
  const more = ids(t).length < MOST;
  return [
    '-',
    ...(more
      ? [
          {
            label: 'Open another beside it',
            icon: ICON.columns,
            key: keyOf('beside'),
            run: () => aim(id).then(() => press(['beside'])),
          },
        ]
      : []),
    { label: 'Arrange the panes', icon: ICON.lead, run: () => shapeMenu(b) },
    {
      label: full ? 'Show all panes' : 'Fill the window',
      icon: full ? ICON.less : ui.maximize,
      key: keyOf('fill'),
      run: () => aim(id).then(() => press(['fill'])),
    },
    {
      label: 'Close the others',
      icon: ui.minus,
      run: () => aim(id).then(() => PANES.leave(...ids(tree).filter(x => x !== id))),
    },
    {
      label: 'Close this pane',
      sub: 'The thread stays in the list',
      icon: ui.x,
      key: keyOf('leave'),
      run: () => PANES.leave(id),
    },
    '-',
  ];
}
export const paneActions = () =>
  S.guest
    ? []
    : [
        ['Open a thread beside this one', ICON.columns, () => press(['beside']), keyOf('beside')],
        ...(S.deck
          ? [
              [
                'Arrange the panes',
                ICON.lead,
                () => {
                  const p = frames.get(focus)?.f.getBoundingClientRect();
                  Object.assign(at.style, {
                    left: `${(p?.left ?? 0) + 12}px`,
                    top: `${p?.top ?? 0}px`,
                    width: '1px',
                    height: '44px',
                  });
                  delete at.dataset.pane;
                  shapeMenu(at);
                },
              ],
              ['Even out the panes', ui['arrow-left-right'], () => press(['even']), keyOf('even')],
              [
                full ? 'Show all panes' : 'Fill the window with this pane',
                full ? ICON.less : ui.maximize,
                () => press(['fill']),
                keyOf('fill'),
              ],
              ['Close this pane', ui.x, () => press(['close']), keyOf('leave')],
            ]
          : []),
      ];
export const DECK_DO = {
  tileGo: b => aim(b.dataset.id).then(() => PANES.focus()),
  tileClose: b => PANES.leave(b.dataset.id),
  tileFill: () => press(['fill']),
};

/* ---------- start ---------- */
// Settings, a document or the canvas can lie over all panes. The keys then belong to what is on top, and go back to the pane once it is closed.
const COVER = ['settings', 'reader', 'easel'],
  cover = () => {
    if (!S.deck) return;
    const on = COVER.some(id => !$(id).hidden);
    if (box.inert === on) return;
    const a = document.activeElement;
    box.inert = on;
    if (on && box.contains(a)) {
      a.blur();
      window.focus();
    } else if (!on && (!a || a === document.body || COVER.some(id => $(id).contains(a)))) PANES.focus();
  };
// DOWN: what sits in the page behind the panes and has to happen in the pane instead.
const DOWN = ['needsLook', 'askLook', 'studio', 'openFile', 'shell', 'folder', 'newDoc', 'writeReport'];
export function startDeck(o) {
  ctx = o;
  for (const n of DOWN) {
    const own = ctx.DO[n];
    if (own) ctx.DO[n] = (b, e) => (S.deck ? PANES.run(n, b === $('text') ? {} : { ...b?.dataset }) : own(b, e));
  }
  document.body.append(at);
  for (const id of COVER) new MutationObserver(cover).observe($(id), { attributeFilter: ['hidden'] });
  ctx.events.addEventListener('error', () => {
    for (const t of taps) t.lost();
  });
  document.addEventListener(
    'pointerdown',
    () => {
      if (S.deck) for (const p of frames.values()) way(p)?.shut();
    },
    true,
  );
  return HOME;
}
// After a reload the window looks as it was left. A thread that was put away meanwhile is simply not there. Returns the thread to open, or nothing for one pane.
export function restore(first) {
  const good = id => {
    const t = S.threads.get(id);
    return !!t && !t.archived;
  };
  if (S.deck) {
    const gone = ids(tree).filter(id => !good(id));
    if (gone.length) PANES.leave(...gone);
    return;
  }
  if (!first || S.guest) return;
  if (look('split.back') === 'off') return store.removeItem('split');
  let was;
  try {
    was = JSON.parse(store.split ?? 'null');
  } catch {}
  const t = tidy(was?.tree, good),
    want = location.hash.slice(1);
  if (ids(t).length < 2 || (good(want) && !ids(t).includes(want))) {
    if (was) store.removeItem('split');
    return;
  }
  const id = ids(t).includes(want) ? want : ids(t).includes(was.focus) ? was.focus : ids(t)[0];
  enter(t, id, { back: true });
  full = !!was.full;
  save();
  return id;
}
