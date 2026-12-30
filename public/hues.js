// Choosing a colour: the sixteen everyone knows, or one of your own from two sliders or typed in. The same row for the AIs and for you.
import { NAMES, PATTERNS, TONES, dress, hex, isOwn, lch, paint, tone } from './tones.js';

const PLAIN = -1,
  // A slider goes over what looks good and never as far as black, white or grey.
  LOW = 0.36,
  HIGH = 0.9,
  own = (h, l) => hex(l, 0.17, h);
const parts = c => {
  const [l, , h] = lch(paint(c ?? 0));
  return { h: Math.round(h) % 360, l: Math.min(HIGH, Math.max(LOW, l)) };
};
const track = ({ h }) =>
  `linear-gradient(90deg, ${[LOW, (LOW * 2 + HIGH) / 3, (LOW + HIGH * 2) / 3, HIGH].map(l => own(h, l)).join(', ')})`;
const RAINBOW = `linear-gradient(90deg, ${Array.from({ length: 13 }, (_, i) => own(i * 30, 0.68)).join(', ')})`;

export function tones(now, { plain = false } = {}) {
  const mine = isOwn(now),
    p = parts(now),
    dot = (k, c, name, on) =>
      `<button type="button" data-tone="${k}" style="--c:${c}" data-tip="${name}" aria-label="${name}" aria-pressed="${on}"></button>`;
  return `<div class="tones${mine ? ' mine' : ''}" role="group" aria-label="Colour" data-now="${now ?? PLAIN}">${
    plain ? dot(PLAIN, 'var(--solid)', 'Plain', now === undefined) : ''
  }${TONES.map(([, c], i) => dot(i, c, NAMES[i], now === i)).join('')}${dot(
    'own',
    mine ? now : 'transparent',
    'Your own',
    mine,
  )}<div class="tone-own"${mine ? '' : ' hidden'}><input type="range" min="0" max="359" value="${p.h}" data-hue aria-label="Colour" style="--track:${RAINBOW}"><input type="range" min="${LOW * 100}" max="${HIGH * 100}" value="${Math.round(p.l * 100)}" data-shade aria-label="Darker or lighter" style="--track:${track(p)}"><input class="field" data-hex maxlength="7" spellcheck="false" autocomplete="off" aria-label="Colour code" value="${mine ? now : ''}"></div></div>`;
}

// at: an element the row is somewhere in, now or later. seen: while a slider moves. chosen: once it is let go, or a dot was pressed.
export function wireTones(at, { seen = () => {}, chosen }) {
  const rowOf = t => t.closest('.tones'),
    show = (row, c, typed) => {
      row.dataset.now = c ?? PLAIN;
      const mine = isOwn(c);
      row.classList.toggle('mine', mine);
      row.querySelector('.tone-own').hidden = !mine;
      for (const b of row.querySelectorAll('[data-tone]')) {
        const k = b.dataset.tone;
        b.setAttribute('aria-pressed', k === 'own' ? mine : +k === (c ?? PLAIN));
        if (k === 'own') b.style.setProperty('--c', mine ? c : 'transparent');
      }
      if (!mine) return;
      const p = parts(c),
        [hue, shade, code] = ['[data-hue]', '[data-shade]', '[data-hex]'].map(q => row.querySelector(q));
      if (typed) {
        hue.value = p.h;
        shade.value = Math.round(p.l * 100);
      } else code.value = c;
      if (!typed || document.activeElement !== code) code.value = c;
      shade.style.setProperty('--track', track({ h: +hue.value }));
    };
  at.addEventListener('click', e => {
    const b = e.target.closest('[data-tone]');
    if (!b || !at.contains(b)) return;
    e.stopImmediatePropagation();
    const row = rowOf(b),
      k = b.dataset.tone,
      was = tone(/^\d+$/.test(row.dataset.now) ? +row.dataset.now : row.dataset.now),
      c = k === 'own' ? (isOwn(was) ? was : paint(was ?? 1)) : +k < 0 ? undefined : +k;
    show(row, c, true);
    chosen(c);
  });
  const read = t => {
    const row = rowOf(t);
    if (!row) return;
    if (t.matches('[data-hex]')) {
      const c = tone(t.value.startsWith('#') ? t.value.trim() : `#${t.value.trim()}`);
      return isOwn(c) ? { row, c, typed: true } : null;
    }
    if (!t.matches('[data-hue], [data-shade]')) return;
    return { row, c: own(+row.querySelector('[data-hue]').value, +row.querySelector('[data-shade]').value / 100) };
  };
  at.addEventListener('input', e => {
    const r = read(e.target);
    if (!r) return;
    show(r.row, r.c, r.typed);
    seen(r.c);
  });
  at.addEventListener('change', e => {
    const r = read(e.target);
    if (r) return chosen(r.c);
    if (e.target.matches?.('[data-hex]')) e.target.value = rowOf(e.target).dataset.now;
  });
}

// One press colours everyone. Each is shown on the people it is for.
export const patterns = people => {
  const now = JSON.stringify(people.map((p, i) => paint(p.color, i)));
  return `<div class="patterns" role="group" aria-label="Colours for everyone">${PATTERNS.map(([name]) => {
    const l = dress(people, name).map(p => paint(p.color));
    return `<button type="button" data-pattern="${name}" aria-pressed="${JSON.stringify(l) === now}" aria-label="${name}" data-tip="${name}">${l.map(c => `<i style="--c:${c}"></i>`).join('')}</button>`;
  }).join('')}</div>`;
};
