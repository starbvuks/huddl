// Comments that stay on what they point at. A page is remembered by its elements, a picture by what it looks like around the spot, so that a newer version can be searched for the same place.
import { kindOf } from './files.mjs';
import { placeOf } from '../public/place.js';

const TALL = 240; // in a box taller than this, a spot keeps its distance to the nearer edge instead of its share of the height

/* ---------- pages ---------- */
// Runs inside the page, after it was laid out: every element someone could point at, in CSS pixels.
export const SCAN = `
const root = document.documentElement, body = document.body, list = [];
const words = e => (e.alt || e.getAttribute('aria-label') || e.placeholder || e.textContent || '').replace(/\\s+/g, ' ').trim();
const walk = (el, path) => {
  const seen = {};
  for (const e of el.children) {
    const tag = e.localName, n = (seen[tag] = (seen[tag] || 0) + 1), at = path + '>' + tag + n;
    if (['script', 'style', 'template', 'noscript', 'br'].includes(tag)) continue;
    const r = e.getBoundingClientRect(), text = words(e);
    if (r.width >= 4 && r.height >= 4 && getComputedStyle(e).visibility !== 'hidden')
      list.push({ p: at, k: tag + (e.id ? '#' + e.id : [...e.classList].slice(0, 2).map(c => '.' + c).join('')), t: text.length > 160 ? '' : text.slice(0, 80), b: [r.left + scrollX, r.top + scrollY, r.width, r.height].map(Math.round) });
    if (tag !== 'svg' && list.length < 1500) walk(e, at);
  }
};
if (body) walk(body, '');
return JSON.stringify({ w: root.clientWidth, h: Math.max(root.scrollHeight, body ? body.scrollHeight : 0), l: list });`;

const holds = ([x, y, w, h], px, py) => px >= x && px <= x + w && py >= y && py <= y + h;
const size = ([, , w, h]) => w * h;
const tagOf = k => k.split(/[.#]/)[0];

// What is under a spot: the smallest element there, and where in it. x and y are percent of a page that is w by h.
export function under(map, x, y, { w, h }) {
  const px = (x / 100) * w,
    py = (y / 100) * h,
    hit = map?.l.filter(e => holds(e.b, px, py)).sort((a, b) => size(a.b) - size(b.b))[0];
  if (!hit) return null;
  const [left, top, wide, high] = hit.b,
    down = py - top;
  return {
    p: hit.p,
    k: hit.k,
    t: hit.t,
    x: Math.round(px),
    y: Math.round(py),
    fx: round((px - left) / wide),
    ...(high <= TALL
      ? { fy: round(down / high) }
      : down <= high / 2
        ? { top: Math.round(down) }
        : { end: Math.round(high - down) }),
  };
}
// The same element on another version, by its words, its name and its position in the page. Two of the three have to agree.
export function follow(on, map, { w, h }) {
  let best = null,
    most = 0;
  for (const e of map?.l ?? []) {
    const score =
      (on.t && e.t === on.t ? 4 : alikeWords(on.t, e.t) ? 2 : 0) +
      (e.p === on.p ? 3 : 0) +
      (e.k === on.k ? 2 : tagOf(e.k) === tagOf(on.k) ? 1 : 0);
    if (score < 5) continue;
    const away = Math.abs(e.b[0] - on.x) + Math.abs(e.b[1] - on.y),
      worth = score - Math.min(0.9, away / 10_000); // of two that fit equally well, the nearer one
    if (worth > most) [best, most] = [e, worth];
  }
  if (!best) return null;
  const [left, top, wide, high] = best.b,
    down =
      on.fy !== undefined ? on.fy * high : on.top !== undefined ? Math.min(on.top, high) : Math.max(0, high - on.end);
  return percent(left + on.fx * wide, top + down, w, h);
}
// Where something is that is named by the words on it, or by its tag, class or id.
export function named(map, said, { w, h }) {
  const want = flat(said),
    all = map?.l ?? [],
    hit =
      nearest(all.filter(e => flat(e.t) === want)) ??
      nearest(all.filter(e => want.length > 2 && flat(e.t).includes(want))) ??
      all.find(
        e =>
          e.k.toLowerCase() === want ||
          e.k
            .toLowerCase()
            .split(/(?=[.#])/)
            .includes(want),
      );
  if (!hit) return null;
  const [left, top, wide, high] = hit.b;
  return percent(left + Math.min(wide / 2, 60), top + Math.min(high / 2, 60), w, h);
}
const nearest = l => l.sort((a, b) => size(a.b) - size(b.b))[0] ?? null,
  flat = s =>
    String(s ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase(),
  round = v => Math.round(v * 1000) / 1000,
  percent = (x, y, w, h) => {
    const at = { x: Math.round((1000 * x) / w) / 10, y: Math.round((1000 * y) / h) / 10 };
    return at.x < 0 || at.y < 0 || at.x > 100 || at.y > 100 ? null : at;
  };
function alikeWords(a, b) {
  const A = new Set(flat(a).split(' ').filter(Boolean)),
    B = new Set(flat(b).split(' ').filter(Boolean));
  if (A.size < 3 || B.size < 3) return false;
  return [...A].filter(w => B.has(w)).length / Math.max(A.size, B.size) >= 0.5;
}

/* ---------- pictures ---------- */
// Runs in a page that holds the two pictures. For each spot it looks for the same patch in the newer one: first where it was, then everywhere, then with more around it, for when the spot itself is what was changed.
const SEEK = `
const [a, b] = await Promise.all([...document.images].map(async i => {
  await i.decode();
  const w = 320, h = Math.max(1, Math.round(w * i.naturalHeight / i.naturalWidth)), c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, l = new Float32Array(w * h);
  for (let n = 0; n < l.length; n++) l[n] = 0.3 * d[n * 4] + 0.59 * d[n * 4 + 1] + 0.11 * d[n * 4 + 2];
  return { w, h, l };
}));
const cut = (x, y, r) => { const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r); return { x0, y0, w: Math.min(a.w, x + r) - x0, h: Math.min(a.h, y + r) - y0, dx: x - x0, dy: y - y0 }; };
const ready = (p, step) => {
  const v = []; let sum = 0;
  for (let y = 0; y < p.h; y += step) for (let x = 0; x < p.w; x += step) { const n = a.l[(p.y0 + y) * a.w + p.x0 + x]; v.push(n); sum += n; }
  const mean = sum / v.length; let q = 0;
  for (let i = 0; i < v.length; i++) { v[i] -= mean; q += v[i] * v[i]; }
  return { v, q, step };
};
const like = (p, t, x0, y0) => {
  if (x0 < 0 || y0 < 0 || x0 + p.w > b.w || y0 + p.h > b.h) return -1;
  let sum = 0, sq = 0, both = 0, i = 0;
  for (let y = 0; y < p.h; y += t.step) for (let x = 0; x < p.w; x += t.step) { const n = b.l[(y0 + y) * b.w + x0 + x]; sum += n; sq += n * n; both += n * t.v[i++]; }
  const q = sq - sum * sum / i;
  return t.q < i * 6 || q < i * 6 ? 0 : both / Math.sqrt(t.q * q);
};
const out = [];
for (const s of spots) {
  const x = Math.round(s.x / 100 * a.w), y = Math.round(s.y / 100 * a.h); let got = null;
  for (const [r, least] of [[18, 0.86], [48, 0.68]]) {
    const p = cut(x, y, r), fine = ready(p, 1), rough = ready(p, r > 20 ? 6 : 3);
    if (like(p, fine, p.x0, p.y0) >= least) { got = { x, y }; break; }
    let top = [];
    for (let v = 0; v + p.h <= b.h; v += 2) for (let u = 0; u + p.w <= b.w; u += 2) {
      const n = like(p, rough, u, v);
      if (n > 0.4 && (top.length < 8 || n > top[7].n)) { top.push({ n, u, v }); top.sort((m, o) => o.n - m.n); top.length = Math.min(8, top.length); }
    }
    let best = { n: 0 };
    for (const c of top) for (let v = c.v - 2; v <= c.v + 2; v++) for (let u = c.u - 2; u <= c.u + 2; u++) { const n = like(p, fine, u, v), worth = n - 0.04 * (Math.abs(u - p.x0) / b.w + Math.abs(v - p.y0) / b.h); if (worth > (best.worth ?? 0)) best = { n, worth, u, v }; } // of several that look the same, the nearest
    if (best.n >= least) { got = { x: best.u + p.dx, y: best.v + p.dy }; break; }
  }
  out.push(got && { x: Math.round(1000 * got.x / b.w) / 10, y: Math.round(1000 * got.y / b.h) / 10 });
}
return JSON.stringify(out);`;

export const uri = b => `data:${kindOf(b)[0]};base64,${b.toString('base64')}`;

// Where each spot of one picture is in another. null for the ones that are not there any more, and for all of them when nothing here can look.
export async function seek(shot, was, now, spots) {
  if (!shot || !was || !now) return spots.map(() => null);
  const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:"><img alt="" src="${uri(was)}"><img alt="" src="${uri(now)}">`,
    got = await shot({ html, w: 400, h: 300, blind: true, look: `const spots = ${JSON.stringify(spots)};${SEEK}` });
  return JSON.parse(got.said);
}

/* ---------- what a model says ---------- */
// Percent, as asked. Some models answer in shares of one; whoever answers in pixels is told, instead of being put in a corner.
export function spotOf(x, y) {
  if (x === undefined || x === null || x === '' || y === undefined || y === null || y === '') return null;
  const [a, b] = [+x, +y];
  if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b < 0 || a > 100 || b > 100)
    throw new Error(
      'x and y are percent of the whole thing: 0 0 is the top left corner, 100 100 the bottom right one. Not pixels.',
    );
  const share = a <= 1 && b <= 1 && !(Number.isInteger(a) && Number.isInteger(b));
  return { x: round1(share ? a * 100 : a), y: round1(share ? b * 100 : b) };
}
const round1 = v => Math.round(v * 10) / 10;
// Where a comment points, in words: what is there, and where that is.
export const spotted = (n, s) => {
  if (n.x === null) return '';
  const at = placeOf(n, s),
    what = n.on?.t ? ` on "${n.on.t.slice(0, 60)}"` : '';
  return at ? `${what} at ${at.x}% across, ${at.y}% down` : `${what}, a spot that is not on the newest version`;
};
