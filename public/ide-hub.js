// What the parts of the code view share: which thread and folder it is about, and a few ways to reach each other.
import { S, api, look, person, colorOf } from './core.js';
export const hub = {
  id: '',
  box: null,
  places: [],
  place: '',
  docks: null,
  wins: null,
  changed: new Map(),
  kit: null,
  soon: () => {},
  open: () => {},
  show: () => {},
  ask: () => {},
};
export const get = (what, q = {}) =>
    api(`threads/${hub.id}/ide/${what}${Object.keys(q).length ? `?${new URLSearchParams(q)}` : ''}`),
  post = b => api(`threads/${hub.id}/ide`, b);
export const placeOf = id => hub.places.find(p => p.id === id),
  placeAt = dir => hub.places.find(p => p.dir === dir);
export const who = id => {
  if (id === 'user') return { name: 'You', color: 'var(--text)' };
  const s = person(id);
  return { name: s?.name ?? 'Someone', color: s ? colorOf(s.from ?? s.id) : 'var(--faint)' };
};
// Whose folder it is, in as few words as there is room for.
export const placeName = p =>
  !p?.id
    ? hub.places[0]?.dir.split(/[\\/]/).pop() || 'The project'
    : p.by
      ? `${who(p.by).name}: ${p.title || p.branch}`
      : p.title || p.branch || 'A copy';
export const cnt = (a, d) => `<span class="cnt">${a ? `<ins>+${a}</ins>` : ''}${d ? `<del>−${d}</del>` : ''}</span>`;
// What changed in one folder, by path. Filled by the Changes tool, read by the tree and the tabs.
export const marksOf = place => hub.changed.get(place) ?? new Map();
export const on = k => look(`ide.${k}`) === 'on',
  opt = k => look(`ide.${k}`);
// A long list that only ever has the rows you can see, however many there are.
export class Rows {
  constructor(el, h, draw) {
    this.el = el;
    this.h = h;
    this.draw = draw;
    this.n = 0;
    el.classList.add('vrows');
    this.inner = document.createElement('div');
    el.append(this.inner);
    this.from = this.to = -1;
    el.addEventListener('scroll', () => this.paint(), { passive: true });
    this.eye = new ResizeObserver(() => this.paint());
    this.eye.observe(el);
  }
  set(n) {
    this.n = n;
    this.inner.style.height = `${n * this.h}px`;
    this.paint(true);
  }
  paint(again) {
    if (!this.n && !again) return; // what stands there while the list is on its way stays
    const top = this.el.scrollTop,
      from = Math.max(0, Math.floor(top / this.h) - 8),
      to = Math.min(this.n, Math.ceil((top + this.el.clientHeight) / this.h) + 8);
    if (!again && from === this.from && to === this.to) return;
    this.from = from;
    this.to = to;
    let h = '';
    for (let i = from; i < to; i++) h += this.draw(i, i * this.h);
    if (h !== this.html || again === 'all') {
      this.html = h;
      this.inner.innerHTML = h;
    }
  }
  show(i) {
    const y = i * this.h,
      e = this.el;
    if (y < e.scrollTop) e.scrollTop = y;
    else if (y + this.h > e.scrollTop + e.clientHeight) e.scrollTop = y + this.h - e.clientHeight;
    this.paint();
  }
  middle(i) {
    const y = i * this.h,
      e = this.el;
    if (y < e.scrollTop + this.h || y + 2 * this.h > e.scrollTop + e.clientHeight)
      e.scrollTop = Math.max(0, y - e.clientHeight / 2);
    this.paint();
  }
  end() {
    this.eye.disconnect();
  }
}
export const guest = () => !!S.guest;
