// Looking at one thing, large: a mock-up, a picture. It fills the room there is and sits in the middle of it, and it can be made larger and smaller the same way everywhere: the buttons, a pinch, Cmd and + or -, a double click.
import { setHtml, ib } from './core.js';
let last = null;
/** The window a picture is opened in takes the shape of the picture, as large as the screen allows. */
export function shaped(el, { w, h, most = 1 }) {
  if (!w || !h) return;
  const page = h / w > 1.5 && w > 800; // a long page is read at its width
  el.classList.add('shaped');
  el.style.setProperty('--a', page ? 1.45 : Math.max(w / h, 0.5));
  el.style.setProperty('--pw', `${Math.round(w * most)}px`);
  el.style.setProperty('--ph', `${Math.round(h * most)}px`);
}
export const unshaped = el => el.classList.remove('shaped');
// box: what scrolls. inner: what is sized. bar: where the buttons go. dims: () => ({ w, h, most }), most being how far it may grow by itself.
export function stage({ box, inner, bar, dims, sized = () => {}, pad = 48, whole = false }) {
  let size = 0;
  const me = {
    fit,
    by,
    box,
    reset: () => {
      size = 0;
    },
  };
  // A screen or a picture is all in view. A long page fills the width instead, or nobody could read it.
  function own() {
    const d = dims();
    if (!d?.w || !d.h) return 0;
    const k = (box.clientWidth - pad) / d.w,
      l = (box.clientHeight - pad - (d.over ?? 0)) / d.h,
      long = d.h / d.w > 2.4 || l < Math.min(k, 1) * 0.5;
    return Math.max(0.05, long ? Math.min(k, d.most > 1 ? 1.3 : 1) : Math.min(k, l, d.most));
  }
  // Whatever is under the pointer stays under it.
  function fit(at = null) {
    const d = dims(),
      k = size || own();
    if (!d || !k || !box.clientWidth) return;
    const was = inner.offsetWidth,
      r = inner.getBoundingClientRect(),
      fx = at && r.width ? (at.x - r.left) / r.width : 0,
      fy = at && r.height ? (at.y - r.top) / r.height : 0;
    inner.style.width = `${Math.round(d.w * k)}px`;
    sized(k);
    if (at && was) {
      const n = inner.getBoundingClientRect();
      box.scrollLeft += n.left + fx * n.width - at.x;
      box.scrollTop += n.top + fy * n.height - at.y;
    }
    setHtml(
      bar,
      `${ib('minus', 'Smaller', 'data-zoom="-1"')}<button type="button" class="num" data-zoom="0" data-tip="${size ? 'Fit it to the window' : 'Show it at its real size'}">${Math.round(k * 100)}%</button>${ib('plus', 'Larger', 'data-zoom="1"')}`,
    );
  }
  const middle = () => {
    const b = box.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  };
  function by(n, at = middle()) {
    const k = size || own();
    const least = whole ? Math.min(own() || 0.1, 1) : 0.1;
    size = n === 0 ? (size ? 0 : 1) : Math.min(5, Math.max(least, Math.abs(n) === 1 ? k * 1.2 ** n : k * n));
    if (whole && size <= least) size = 0;
    fit(at);
  } // one picture, opened to be looked at, is never smaller than what fits
  bar.onclick = e => {
    const b = e.target.closest('[data-zoom]');
    if (b) {
      e.preventDefault();
      e.stopPropagation();
      by(+b.dataset.zoom);
    }
  };
  box.addEventListener(
    'wheel',
    e => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      by(Math.exp(-Math.max(-40, Math.min(40, e.deltaY)) * 0.012) || 1.0001, { x: e.clientX, y: e.clientY });
    },
    { passive: false },
  );
  // Larger than the window: it is dragged about like a sheet of paper.
  let hold = null;
  box.addEventListener('pointerdown', e => {
    if (!me.drags || e.button || (box.scrollWidth <= box.clientWidth && box.scrollHeight <= box.clientHeight)) return;
    hold = { x: e.clientX + box.scrollLeft, y: e.clientY + box.scrollTop, moved: false };
    box.setPointerCapture(e.pointerId);
  });
  box.addEventListener('pointermove', e => {
    if (!hold) return;
    const x = hold.x - e.clientX,
      y = hold.y - e.clientY;
    hold.moved ||= Math.hypot(x - box.scrollLeft, y - box.scrollTop) > 3;
    box.scrollTo(x, y);
    box.classList.add('held');
  });
  for (const k of ['pointerup', 'pointercancel'])
    box.addEventListener(k, () => {
      me.moved = hold?.moved;
      hold = null;
      box.classList.remove('held');
    });
  new ResizeObserver(() => fit()).observe(box);
  last = me;
  return me;
}
// Cmd and +, - or 0 mean what is looked at, not the whole app, while something is open.
export function stageKey(n) {
  if (
    !last?.box.isConnected ||
    (last.when && !last.when()) ||
    (!last.box.offsetParent && !last.box.closest('dialog[open]'))
  )
    return false;
  if (n === 0) {
    last.reset();
    last.fit();
  } else last.by(n);
  return true;
}
export const onStage = (s, when) => {
  last = s;
  if (when) last.when = when;
}; // when: only while that holds, for something that shares the window
