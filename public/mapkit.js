// The small parts all three maps are made of: faces, bars, a question, and the two or three movements that say something just happened.
import { S, esc, ui, mark, manFace, clock, calm } from './core.js';
import { doing, hint, tall, told } from './mapdata.js';
export const ink = p => (p === 'user' || p?.id === 'user' ? '--p:var(--text)' : `--c:${p?.color ?? 'var(--faint)'}`);
export const facing = (p, z, off) =>
  !p || p === 'user' || p.id === 'user'
    ? `<span class="mp-face you" style="--z:${z}px">${manFace('user')}</span>`
    : `<span class="mp-face${p.on && !off ? ' on' : ''}${p.ice ? ' cold' : p.err ? ' wrong' : p.muted ? ' hush' : ''}${p.s.image ? ' photo' : ''}" style="${ink(p)};--z:${z}px">${mark(p.s)}</span>`;
// What somebody is up to, in two or three words.
// Who said something. Two people can share a thread, so theirs is told apart from yours.
export const speaker = (v, b, z) =>
  b.by === 'user'
    ? `<span class="mp-face you" style="--z:${z}px">${manFace(b.w ? 'guest' : 'user')}</span>`
    : facing(v.who(b.by), z, true);
export function does(p) {
  if (p.asks) return 'Waits for you';
  if (p.ice) return p.iceSays;
  if (p.err) return p.err;
  if (p.muted) return 'Muted';
  if (!p.on) return 'Free';
  const b = p.beats.findLast(b => b.k !== 'helper');
  if (!p.state && b) return b.k === 'say' ? 'Writing' : doing(b);
  return b?.s === 2 ? doing(b) : ({ reading: 'Reading along', writing: 'Writing' }[p.state] ?? 'Thinking');
}
// One bar for each thing they did. A step fades towards the floor, something they said is solid all the way down; what failed is only an outline.
export const bars = l =>
  l
    .map(
      b =>
        `<i data-beat="${esc(b.id)}"><u class="${b.k === 'say' ? 'say' : ''}${b.s === 0 ? ' no' : b.s === 3 ? ' yes' : ''}" style="height:${tall(b)}%"></u></i>`,
    )
    .join('');
export const tellBeat = b => told(b, clock);
export const hintBeat = b => hint(b, clock);
export const question = a =>
  `<div class="mp-ask"><p>${esc(a.x)}</p><div>${a.k ? `<button data-do="mapJump" data-r="${esc(a.r)}" data-act-id="${esc(a.id)}">Look</button>` : a.of && !S.guest ? `${a.of.map((o, i) => `<button data-do="mapAnswer" data-r="${esc(a.r)}" data-n="${a.n}" data-i="${i}">${esc(o)}</button>`).join('')}<button class="more" data-do="mapJump" data-r="${esc(a.r)}" data-n="${a.n}" data-ask="1" aria-label="Go to the question" data-tip="Go to the question">${ui['arrow-up']}</button>` : `<button data-do="mapJump" data-r="${esc(a.r)}" data-n="${a.n}" data-ask="1">Answer</button>`}</div></div>`;
// Only what is different touches the page.
export const css = (el, s) => {
  if (el._css !== s) {
    el._css = s;
    el.style.cssText = s;
  }
};
export const still = () => calm() || document.hidden;

/* ---------- movement: only transform and opacity, once, and only for something that happened ---------- */
const OUT = 'cubic-bezier(.22, 1, .36, 1)';
export const hop = (el, px = -7) => {
  if (el && !still())
    el.animate(
      [
        { transform: 'none' },
        { transform: `translateY(${px}px)`, offset: 0.3, easing: 'cubic-bezier(.3, 0, .6, 1)' },
        { transform: 'none' },
      ],
      { duration: 300, easing: 'cubic-bezier(.2, .8, .3, 1)' },
    );
};
export const rise = el => {
  if (el && !still())
    el.animate([{ transform: 'scaleY(.05)' }, { transform: 'scaleY(1.1)', offset: 0.55 }, { transform: 'none' }], {
      duration: 360,
      easing: 'cubic-bezier(.2, .8, .3, 1)',
    });
};
export const shove = (el, x) => {
  if (el && !still()) el.animate([{ translate: `${x}px 0` }, { translate: '0 0' }], { duration: 260, easing: OUT });
};
export const pop = el => {
  if (el && !still()) el.animate([{ transform: 'scale(2.2)' }, { transform: 'none' }], { duration: 420, easing: OUT });
};
// The way along a track, at an even pace.
const along = (l, n = 26) => {
  const far = l.slice(1).map((p, i) => Math.hypot(p[0] - l[i][0], p[1] - l[i][1])),
    all = far.reduce((a, b) => a + b, 0) || 1;
  return Array.from({ length: n + 1 }, (_, i) => {
    let left = (all * i) / n,
      k = 0;
    while (k < far.length - 1 && left > far[k]) left -= far[k++];
    const t = far[k] ? Math.min(1, left / far[k]) : 1;
    return [l[k][0] + (l[k + 1][0] - l[k][0]) * t, l[k][1] + (l[k + 1][1] - l[k][1]) * t];
  });
};
const quad = ([a, q, b], n = 12) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n,
      u = 1 - t;
    return [u * u * a[0] + 2 * u * t * q[0] + t * t * b[0], u * u * a[1] + 2 * u * t * q[1] + t * t * b[1]];
  });
// A message runs from one to the other once.
export function comet(layer, curve, style, track = false) {
  if (still() || layer.querySelectorAll('.mp-dot').length > 5) return;
  const d = document.createElement('b'),
    l = track ? along(curve) : quad(curve);
  d.className = 'mp-dot';
  d.style.cssText = style;
  layer.append(d);
  d.animate(
    l.map(([x, y], i) => ({
      transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`,
      opacity: i && i < l.length - 1 ? 1 : 0,
    })),
    { duration: track ? 1000 : 700, easing: 'cubic-bezier(.45, 0, .2, 1)' },
  ).onfinish = () => d.remove();
}
