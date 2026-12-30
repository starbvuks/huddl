// How several threads share the window. Only arithmetic, no page: the app and the tests use the same.
// A pane is { id }. A row or a column is { dir: 'row' | 'col', kids: [...], size: [...] }, where the sizes add up to 1.
export const MOST = 4,
  LEAST = { w: 264, h: 236 },
  EDGE = 26;
const pane = n => typeof n?.id === 'string',
  sum = a => a.reduce((x, y) => x + y, 0),
  before = side => side === 'left' || side === 'top',
  dirOf = side => (side === 'left' || side === 'right' ? 'row' : 'col'),
  same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const ids = t => (!t ? [] : pane(t) ? [t.id] : t.kids.flatMap(ids));

// Whatever was saved, or is left after a change, comes out whole: every thread once, no row inside a row, no more than fit.
export function tidy(tree, ok = () => true) {
  const seen = new Set(),
    walk = (n, deep) => {
      if (pane(n)) {
        if (!n.id || n.id.length > 60 || seen.has(n.id) || seen.size >= MOST || !ok(n.id)) return null;
        seen.add(n.id);
        return { id: n.id };
      }
      if (deep > 8 || !Array.isArray(n?.kids)) return null;
      const dir = n.dir === 'col' ? 'col' : 'row',
        kids = [],
        size = [];
      n.kids.forEach((k, i) => {
        const x = walk(k, deep + 1),
          s = Number.isFinite(n.size?.[i]) && n.size[i] > 0 ? n.size[i] : 1 / n.kids.length;
        if (!x) return;
        if (x.dir === dir)
          x.kids.forEach((y, j) => {
            kids.push(y);
            size.push(s * x.size[j]);
          });
        else {
          kids.push(x);
          size.push(s);
        }
      });
      if (kids.length < 2) return kids[0] ?? null;
      const all = sum(size);
      return { dir, kids, size: size.map(s => s / all) };
    };
  return walk(tree, 0);
}
export const without = (t, ...gone) => tidy(t, id => !gone.includes(id));
const each = (t, f) => (!t ? t : pane(t) ? f(t) : { ...t, kids: t.kids.map(k => each(k, f)) });
export const swap = (t, a, b) => each(t, n => ({ id: n.id === a ? b : n.id === b ? a : n.id }));
// One thread takes the place of another. Is it already here, the two change places.
export const replace = (t, old, id) =>
  ids(t).includes(id) ? swap(t, old, id) : each(t, n => (n.id === old ? { id } : n));
// Beside one pane, or with no target beside all of them. A thread that is already here moves.
export function insert(t, target, side, id) {
  const rest = without(t, id),
    dir = dirOf(side),
    put = (n, share) => ({
      dir,
      kids: before(side) ? [{ id }, n] : [n, { id }],
      size: before(side) ? [share, 1 - share] : [1 - share, share],
    });
  if (!rest) return { id };
  if (!target) return tidy(put(rest, 1 / ((rest.dir === dir ? rest.kids.length : 1) + 1)));
  if (target === id) return tidy(t);
  return tidy(each(rest, n => (n.id === target ? put(n, 0.5) : n)));
}

/* ---------- from shares to places ---------- */
export function need(t, least = LEAST) {
  if (pane(t)) return { ...least };
  const l = t.kids.map(k => need(k, least)),
    row = t.dir === 'row',
    f = (k, along) => (along ? sum(l.map(x => x[k])) : Math.max(...l.map(x => x[k])));
  return { w: f('w', row), h: f('h', !row) };
}
export const fits = (t, w, h, least = LEAST) => {
  const n = need(t, least);
  return n.w <= w && n.h <= h;
};
// Every pane gets its share, but never less than it needs: the others give way.
function deal(whole, size, least) {
  const out = Array(size.length).fill(null);
  if (sum(least) >= whole) return least.map(l => (l * whole) / sum(least));
  for (;;) {
    const open = size.map((_s, i) => i).filter(i => out[i] === null),
      left = whole - sum(out.filter(x => x !== null)),
      all = sum(open.map(i => size[i])),
      low = open.filter(i => (size[i] / all) * left < least[i] - 0.01);
    if (!low.length) {
      for (const i of open) out[i] = (size[i] / all) * left;
      return out;
    }
    for (const i of low) out[i] = least[i];
  }
}
// panes: { id, x, y, w, h }. bars, the lines between them: { path, i, dir, x, y, long, from, whole, lo, hi }, where lo and hi are how far the line can go.
export function places(t, w, h, least = LEAST) {
  const panes = [],
    bars = [],
    walk = (n, x, y, w, h, path) => {
      if (pane(n)) return panes.push({ id: n.id, x, y, w, h });
      const row = n.dir === 'row',
        low = n.kids.map(k => need(k, least)[row ? 'w' : 'h']),
        got = deal(row ? w : h, n.size, low);
      let at = 0;
      n.kids.forEach((k, i) => {
        if (i)
          bars.push({
            path,
            i: i - 1,
            dir: n.dir,
            x: row ? x + at : x,
            y: row ? y : y + at,
            long: row ? h : w,
            from: at - got[i - 1],
            both: got[i - 1] + got[i],
            whole: row ? w : h,
            lo: low[i - 1],
            hi: got[i - 1] + got[i] - low[i],
            got,
          });
        if (row) walk(k, x + at, y, got[i], h, [...path, i]);
        else walk(k, x, y + at, w, got[i], [...path, i]);
        at += got[i];
      });
    };
  if (t) walk(t, 0, 0, w, h, []);
  return { panes, bars };
}
const reach = (t, path, f) =>
  path.length ? { ...t, kids: t.kids.map((k, i) => (i === path[0] ? reach(k, path.slice(1), f) : k)) } : f(t);
// The line after pane i goes to `at`, counted from where that pane begins. Near the middle, a third or two thirds it settles there.
export function pull(t, bar, at, snap = 7) {
  const marks = [bar.both / 2, ...[1 / 3, 1 / 2, 2 / 3].map(f => f * bar.whole - bar.from)]
      .filter(m => Math.abs(m - at) <= snap)
      .sort((a, b) => Math.abs(a - at) - Math.abs(b - at)),
    to = Math.min(Math.max(marks[0] ?? at, bar.lo), Math.max(bar.lo, bar.hi));
  return reach(t, bar.path, n => ({
    ...n,
    size: bar.got.map((g, i) => (i === bar.i ? to : i === bar.i + 1 ? bar.both - to : g) / bar.whole),
  }));
}
// Everyone the same, in one row or column or in all of them.
export const even = (t, path) =>
  path
    ? reach(t, path, n => ({ ...n, size: n.kids.map(() => 1 / n.kids.length) }))
    : pane(t)
      ? t
      : { ...t, size: t.kids.map(() => 1 / t.kids.length), kids: t.kids.map(k => even(k)) };
// Who is next to this one on a side: the closest, and of those the one that shares the most of the edge.
export function next(t, id, side) {
  const { panes } = places(t, 1200, 1200, { w: 0, h: 0 }),
    a = panes.find(p => p.id === id);
  if (!a) return null;
  const row = dirOf(side) === 'row',
    [s, l, o, m] = row ? ['x', 'w', 'y', 'h'] : ['y', 'h', 'x', 'w'];
  const gap = b => (before(side) ? a[s] - (b[s] + b[l]) : b[s] - (a[s] + a[l])),
    share = b => Math.min(a[o] + a[m], b[o] + b[m]) - Math.max(a[o], b[o]);
  return (
    panes
      .filter(b => b !== a && gap(b) > -1 && share(b) > 1)
      .sort((x, y) => gap(x) - gap(y) || share(y) - share(x) || x[o] - y[o])[0]?.id ?? null
  );
}

/* ---------- ready-made arrangements ---------- */
const line = (dir, l) => ({ dir, kids: l, size: l.map(() => 1 / l.length) }),
  led = (dir, l) => ({ dir, kids: [l[0], line(dir === 'row' ? 'col' : 'row', l.slice(1))], size: [0.6, 0.4] });
const SHAPES = {
  columns: l => line('row', l),
  rows: l => line('col', l),
  grid: l => line('col', [line('row', l.slice(0, 2)), line('row', l.slice(2))]),
  lead: l => led('row', l),
  top: l => led('col', l),
};
export const shapes = n =>
  n < 2
    ? []
    : n === 2
      ? ['columns', 'rows']
      : n === 3
        ? ['columns', 'rows', 'lead', 'top']
        : ['columns', 'rows', 'grid', 'lead', 'top'];
export const shape = (kind, l) =>
  l.length < 2 ? (l[0] ? { id: l[0] } : null) : tidy(SHAPES[kind](l.map(id => ({ id }))));
const bones = t => (pane(t) ? 0 : [t.dir, t.kids.map(bones)]);
export const shapeOf = t => (t && shapes(ids(t).length).find(k => same(bones(shape(k, ids(t))), bones(t)))) || null;

/* ---------- where something you drag would land ---------- */
const land = (to, w, h, least, id) => places(to, w, h, least).panes.find(p => p.id === id);
// Returns { tree, how, on, box }: the arrangement after letting go here, in words, whose place it concerns, and the exact spot the thread gets. Null where it can go nowhere.
export function drop(t, id, x, y, w, h, least = LEAST) {
  const all = ids(t),
    here = all.includes(id),
    more = here || all.length < MOST,
    at = places(t, w, h, least).panes.find(p => x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h);
  if (!at || (all.length === 1 && here)) return null;
  const go = (target, side) => {
    const tree = insert(t, target, side, id);
    return same(tree, tidy(t)) || !fits(tree, w, h, least)
      ? null
      : { tree, how: side, on: target, box: land(tree, w, h, least, id) };
  };
  if (more && all.length > 1) {
    const rim = [
      ['left', x],
      ['right', w - x],
      ['top', y],
      ['bottom', h - y],
    ]
      .filter(([s, d]) => d < EDGE && (dirOf(s) === 'row' ? at.h < h - 2 : at.w < w - 2))
      .sort((a, b) => a[1] - b[1])[0];
    if (rim) {
      const g = go(null, rim[0]);
      if (g) return g;
    }
  }
  if (at.id === id) return null;
  if (more) {
    const l = [
      ['left', (x - at.x) / at.w],
      ['right', (at.x + at.w - x) / at.w],
      ['top', (y - at.y) / at.h],
      ['bottom', (at.y + at.h - y) / at.h],
    ]
      .filter(([, d]) => d < 0.3)
      .sort((a, b) => a[1] - b[1]);
    for (const [side] of l) {
      const g = go(at.id, side);
      if (g) return g;
    }
  }
  const tree = replace(t, at.id, id);
  return { tree, how: here ? 'swap' : 'in', on: at.id, box: land(tree, w, h, least, id) };
}
// With only one of them in sight there are no sides to show: the outer parts add the thread, the middle takes the place of the one you see.
export function squeeze(t, focus, id, x, w, h, room = true) {
  const all = ids(t);
  if (id === focus) return null;
  const side =
    all.includes(id) || all.length >= MOST || !room ? null : x < w * 0.3 ? 'left' : x > w * 0.7 ? 'right' : null;
  if (side)
    return {
      tree: insert(t, focus, side, id),
      how: side,
      on: focus,
      box: { id, x: side === 'left' ? 0 : w / 2, y: 0, w: w / 2, h },
    };
  return {
    tree: replace(t, focus, id),
    how: all.includes(id) ? 'swap' : 'in',
    on: focus,
    box: { id, x: 0, y: 0, w, h },
  };
}
// Where "open beside" puts it: next to the one you are in if that has the room, or else where there is the most of it.
export function beside(t, focus, id, w, h, least = LEAST) {
  const order = places(t, w, h, least).panes.sort(
    (a, b) => (b.id === focus) - (a.id === focus) || b.w * b.h - a.w * a.h,
  );
  for (const p of order)
    for (const side of p.w >= p.h * 0.9 ? ['right', 'bottom'] : ['bottom', 'right']) {
      const tree = insert(t, p.id, side, id);
      if (fits(tree, w, h, least)) return tree;
    }
  return insert(t, focus, 'right', id);
}
