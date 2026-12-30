// Where everything on the canvas lies. Only numbers, no page: the board draws by it and the tests check it.
// The board has its own measure: half the size of the real thing, so a phone next to a desktop looks like one.
const HALF = 0.5,
  ROW = 900,
  GAP = 32,
  APART = 72,
  UNDER = 96,
  GROUP = 130,
  HEAD = 84;
export const sizeOf = w => (w < 600 ? 'phone' : w < 1000 ? 'tablet' : 'desktop'),
  SIZE = { desktop: 0, tablet: 1, phone: 2 };
// How large one lies there. Something long shows its beginning; all of it is there once it is opened.
export function dims(s) {
  if (s.kind === 'page' || s.html || (!s.auto && !s.file)) {
    const w = Math.round(Math.min(s.w * HALF, 760));
    return { w, h: Math.round(Math.max(60, Math.min((s.h * w) / s.w, w * (s.w < 600 ? 2.17 : 1.1)))) };
  }
  const w = Math.min(560, Math.max(150, s.w * HALF)),
    k = Math.min(1, 520 / ((s.h * w) / s.w)),
    small = s.h / s.w > 2.4 ? 1 : k;
  return { w: Math.round(w * small), h: Math.round(Math.min((s.h * w * small) / s.w, 520)) };
}
const made = s => s.made ?? s.at,
  hits = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
// How many columns: one in a narrow panel, which is read downwards; otherwise as many as show everything at its largest. What is there now stays unless another number is clearly better, or the board would rearrange itself all the time.
export function columns(sheets, W, H, now = 0) {
  if (W < 700) return 1;
  const size = n => {
    const r = plan(sheets, n).all;
    return r ? Math.min(W / r.w, H / r.h, 0.5) : 0.5;
  };
  let best = 2;
  for (let n = 3; n < 9; n++) if (size(n) > size(best) * 1.02) best = n;
  return now > 1 && size(best) < size(now) * 1.35 ? now : best;
}
// One group for each piece of work, in the order they began, each as wide as a desktop with its phone. A group keeps its column, so what grows only pushes down what is under it. The widths of one page stand next to each other.
// What the user moved lies where they put it (x and y: how far from its place in the row), and its place stays free: nothing else shifts because of it.
export function plan(sheets, cols = 3) {
  const at = new Map(),
    groups = new Map();
  for (const s of sheets) {
    const g = s.of?.id ?? '';
    if (!groups.has(g)) groups.set(g, { id: g, title: s.of?.title ?? '', all: [] });
    groups.get(g).all.push({ s, ...dims(s) });
  }
  const out = [],
    first = g => g.all.map(i => made(i.s)).sort()[0],
    l = [...groups.values()].sort((a, b) => (first(a) < first(b) ? -1 : 1)),
    span = Math.max(1, Math.floor(cols / (l.length || 1))),
    most = span * ROW + (span - 1) * APART,
    down = Array(Math.max(1, Math.floor(cols / span))).fill(0);
  for (const [n, g] of l.entries()) {
    const units = new Map();
    for (const i of g.all) {
      const k = i.s.page ? `${i.s.page.at ?? ''} ${i.s.page.route}` : i.s.id;
      units.set(k, [...(units.get(k) ?? []), i]);
    }
    const col = n % down.length,
      left = col * (most + GROUP),
      head = down[col] + HEAD;
    let x = 0,
      y = 0,
      h = 0,
      w = 0;
    for (const u of [...units.values()]
      .map(u => u.sort((a, b) => SIZE[sizeOf(a.s.w)] - SIZE[sizeOf(b.s.w)]))
      .sort(
        (a, b) => Math.min(...a.map(i => Date.parse(made(i.s)))) - Math.min(...b.map(i => Date.parse(made(i.s)))),
      )) {
      const long = u.reduce((n, i) => n + i.w + GAP, -GAP);
      if (x && x + long > most) {
        x = 0;
        y += h + UNDER;
        h = 0;
      }
      for (const i of u) {
        at.set(i.s.id, {
          x: left + x + (i.s.x ?? 0),
          y: head + y + (i.s.y ?? 0),
          w: i.w,
          h: i.h,
          ...(i.s.x || i.s.y ? { put: true } : {}),
        });
        x += i.w + GAP;
        h = Math.max(h, i.h);
      }
      w = Math.max(w, x - GAP);
      x += APART - GAP;
    }
    out.push({ id: g.id, title: g.title, n: g.all.length, x: left, y: down[col], head, w, h: HEAD + y + h });
    down[col] += HEAD + y + h + GROUP;
  }
  return { at, groups: out, all: around([...out, ...at.values()]) };
}
export function around(l) {
  if (!l.length) return null;
  const x = Math.min(...l.map(p => p.x)),
    y = Math.min(...l.map(p => p.y));
  return { x, y, w: Math.max(...l.map(p => p.x + p.w)) - x, h: Math.max(...l.map(p => p.y + p.h)) - y };
}
// v: { x, y, z }, the corner of the board that is in the corner of the window, and how large. W, H: the window.
export const sight = (at, v, W, H, more = 0) => {
  const eye = { x: v.x - more / v.z, y: v.y - more / v.z, w: (W + 2 * more) / v.z, h: (H + 2 * more) / v.z };
  return [...at].filter(([, p]) => hits(p, eye)).map(([id]) => id);
};
export const LEAST = 0.06,
  MOST = 3;
export const held = z => Math.min(MOST, Math.max(LEAST, z));
// Closer or further away: whatever is under the pointer stays under it.
export const zoomed = (v, z, px, py) => {
  z = held(z);
  return { x: v.x + px / v.z - px / z, y: v.y + py / v.z - py / z, z };
};
export function fitted(r, W, H, pad = 40, most = 1) {
  if (!r || !W || !H) return { x: 0, y: 0, z: 0.5 };
  const p = Math.min(pad, W * 0.06 + 8),
    z = held(Math.min(most, (W - 2 * p) / r.w, (H - 2 * p) / r.h));
  return { x: r.x - (W / z - r.w) / 2, y: r.y - (H / z - r.h) / 2, z };
}
// The next one in that direction, for the arrow keys.
export function toward(at, id, dx, dy) {
  const a = at.get(id);
  if (!a) return at.keys().next().value ?? null;
  let best = null,
    least = Infinity;
  const cx = a.x + a.w / 2,
    cy = a.y + a.h / 2;
  for (const [k, p] of at) {
    if (k === id) continue;
    const x = p.x + p.w / 2 - cx,
      y = p.y + p.h / 2 - cy,
      on = x * dx + y * dy,
      off = Math.abs(x * dy) + Math.abs(y * dx);
    if (on <= 4 || off > on * 2.5) continue;
    const n = on + off * 2;
    if (n < least) {
      least = n;
      best = k;
    }
  }
  return best;
}
// The small picture is 480 wide. It does until it is shown larger than that.
export const large = (w, dots = 1) => w * dots > 520;
