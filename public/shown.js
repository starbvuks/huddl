// How a change looks, in the message that reports it: before and after next to each other, and a small picture of it while the work goes on. src/shown.mjs decides what belongs to which message; the pictures themselves are on the canvas.
import { $, S, esc, groupOf, loader, node, note } from './core.js';
import { openPair } from './canvas.js';
import { sizeOf } from './frames.js';
import { neat } from './neat.js';

const all = () => S.cur?.shown ?? [],
  pic = (p, rev, small) => `/api/threads/${groupOf(S.cur).id}/canvas/${p.id}/${rev}${small ? '/s' : ''}`,
  // The small ones next to each other all have one height, so a phone does not tower over the rest.
  tile = p => Math.min(4 / 3, part(p)),
  // How much of a page is shown of it here. A phone is shown whole, of a long page the part that changed.
  part = ({ w, h }) => Math.min(h / w || 1, { phone: 844 / 390, tablet: 1, desktop: 10 / 16 }[sizeOf(w)]);

const one = (p, v, says, tall = part(p)) =>
  `<span class="sn-one"><span class="sn-pic" style="aspect-ratio:1 / ${tall.toFixed(4)}"><img src="${pic(p, v.rev)}" alt="" draggable="false" loading="lazy" decoding="async" data-tall="${(v.h / v.w).toFixed(4)}"></span>${says ? `<small>${says}</small>` : ''}</span>`;
const name = p => `<b class="cut">${esc(neat(p.title))}</b>${p.on ? `<small class="cut">${esc(p.on)}</small>` : ''}`;
const press = (p, cls, inner) =>
  `<button class="${cls} ${sizeOf(p.w)}${p.was ? ' two' : ''}"${cls === 'sn-tile' ? ` style="--r:${tile(p).toFixed(4)}"` : ''} data-do="seenOpen" data-id="${esc(p.id)}" data-rev="${p.rev}" data-was="${p.was?.rev ?? ''}" aria-label="${esc(neat(p.title))}${p.was ? ', before and after' : ''}. Open it large">${inner}</button>`;
function inside(r) {
  if (!r.pics.length) {
    if (!r.wait) return r.why ? `<p class="sn-why">${esc(r.why)}</p>` : '';
    const like = { w: r.wait.w ?? 1280, h: r.wait.w < 600 ? 844 : 4000 },
      box = `<span class="sn-one"><span class="sn-pic" style="aspect-ratio:1 / ${part(like).toFixed(4)}"></span><small>&nbsp;</small></span>`;
    return `<div class="sn-big wait ${sizeOf(like.w)}${r.wait.two ? ' two' : ''}"><span class="sn-name"><b>&nbsp;</b></span><span class="sn-row">${r.wait.two ? box + box : box}</span>${loader('Taking a picture')}</div>`;
  }
  const [p, ...rest] = r.pics.toReversed();
  return `${press(
    p,
    'sn-big',
    `<span class="sn-name">${name(p)}${p.same ? '<small>Looks the same as before</small>' : ''}</span><span class="sn-row">${p.was ? one(p, p.was, 'Before') + one(p, p, 'After') : one(p, p, '')}</span>`,
  )}${rest.length ? `<div class="sn-more">${rest.map(p => press(p, 'sn-tile', `${one(p, p, '', tile(p))}<span class="sn-name">${name(p)}</span>`)).join('')}</div>` : ''}`;
}
/** The part of a message that shows how it looks now. Empty when nothing that can be seen was changed. */
export function seen(m) {
  const r = all().find(r => r.m === m.n),
    html = r && inside(r);
  return html ? `<div class="sn">${html}</div>` : '';
}
/** A record came or changed: its message shows it, or the line of whoever is still at it. */
export function onShown(r, live) {
  if (!r.m) return live(r.by);
  const el = $('list')?.querySelector(`.msg[data-n="${r.m}"]`);
  live(r.by);
  if (!el || el.classList.contains('me')) return;
  const html = seen({ n: r.m }),
    had = el.querySelector(':scope > .sn');
  if (!html) return had?.remove();
  const box = node(html);
  had ? had.replaceWith(box) : el.querySelector(':scope > .reps')?.before(box);
  aim(box);
}
/** The small one in the line of somebody at work. */
export function liveSeen(box, id) {
  const p = all()
      .findLast(r => r.by === id && !r.m)
      ?.pics.at(-1),
    key = p ? `${p.id} ${p.rev}` : '',
    had = box.querySelector(':scope > .sn-live');
  if ((had?.dataset.k ?? '') === key) return;
  if (!p) return had.remove();
  const el = node(
    press(
      p,
      'sn-live',
      `<span class="sn-pic" style="aspect-ratio:1 / ${part(p).toFixed(4)}"><img src="${pic(p, p.rev, true)}" alt="" draggable="false"></span><span class="sn-name">${name(p)}</span>`,
    ),
  );
  el.dataset.k = key;
  had ? had.replaceWith(el) : box.append(el);
}

/* ---------- the part of a long page that changed ---------- */
const load = src =>
  new Promise((ok, no) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = no;
    i.src = src;
  });
const W = 120,
  spots = new Map();
// How far down the first difference is, in widths of the page.
async function spot(p) {
  const [a, b] = await Promise.all([load(pic(p, p.was.rev, true)), load(pic(p, p.rev, true))]),
    H = Math.round(Math.min(a.height / a.width, b.height / b.width) * W),
    of = i => {
      const c = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true });
      c.drawImage(i, 0, 0, W, (i.height / i.width) * W);
      return c.getImageData(0, 0, W, H).data;
    },
    [x, y] = [of(a), of(b)];
  for (let i = 0; i < x.length; i += 4)
    if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 48)
      return Math.floor(i / 4 / W) / W;
  return 0;
}
function aim(box) {
  const b = box.querySelector('.sn-big.two[data-was]'),
    p =
      b &&
      all()
        .flatMap(r => r.pics)
        .find(p => p.id === b.dataset.id && p.rev === +b.dataset.rev && p.was);
  if (!p || p.h / p.w <= part(p) + 0.01) return;
  const k = `${p.id} ${p.was.rev} ${p.rev}`;
  if (!spots.has(k))
    spots.set(
      k,
      spot(p).catch(() => 0),
    );
  spots.get(k).then(at => {
    for (const i of b.querySelectorAll('img')) {
      const room = +i.dataset.tall - part(p),
        down = Math.min(Math.max(0, at - part(p) * 0.2), room);
      if (room > 0) i.style.objectPosition = `0 ${((100 * down) / room).toFixed(2)}%`;
    }
  });
}
// A picture that did not come is asked for once more. One that is not there any more leaves nothing behind: no empty frame, and no "before" on its own.
document.addEventListener(
  'error',
  e => {
    const i = e.target;
    if (!(i instanceof HTMLImageElement) || !i.closest('.sn, .sn-live')) return;
    if (!i.dataset.again) {
      i.dataset.again = '1';
      setTimeout(() => {
        if (i.isConnected) i.src = `${i.src}?again`;
      }, 1500);
      return;
    }
    const b = i.closest('.sn-big, .sn-tile, .sn-live'),
      row = i.closest('.sn-row'),
      box = i.closest('.sn'),
      was = row?.children.length === 2 && row.firstElementChild.contains(i);
    if (was) {
      row.firstElementChild.remove();
      row.querySelector('small')?.remove();
      b.classList.remove('two');
      b.dataset.was = '';
      return;
    }
    b.remove();
    const more = box?.querySelector('.sn-more');
    if (more && !more.children.length) more.remove();
    if (box && !box.children.length) box.remove();
  },
  true,
);
/** Messages that were just drawn: long pages turn to what changed. */
export const aimIn = el => {
  const box = el.querySelector(':scope > .sn');
  if (box) aim(box);
};
export const SEEN = {
  seenOpen: b => {
    if (!openPair(b.dataset.id, +b.dataset.was || null, +b.dataset.rev)) note('It is not on the canvas any more.');
  },
};
