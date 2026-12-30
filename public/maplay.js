// Where everything on the map goes. No page in here, so the tests can lay it out in every size.
import { strides } from './mapdata.js';

const PAD = 8,
  YOU = 60,
  TALL = 340,
  NARROW = 108,
  X0 = 14;

/* ---------- Floor ---------- */
// Everybody in one room still works on different things. So every piece of work under way gets a place of its own, with whoever does it and whoever checks it. The rest stay with the user.
// Somebody is picked, or two of them: everybody lines up, so who talks with whom is seen at once, over their heads and past no name.
export function lineup(v, title) {
  const base = { ...v.rooms[0], title, asks: [], pair: false },
    sums = new Map();
  for (const [k, n] of v.ties) sums.set(k, (sums.get(k) ?? 0) + n);
  return {
    ...v,
    rooms: [base],
    people: v.people.map(p => ({ ...p, room: base.id })),
    ties: [...sums].map(([k, n]) => [k, n, base.id]),
    room: () => base,
    in: () => base.id,
    single: true,
    lined: true,
  };
}
export function desks(v) {
  const base = v.rooms[0],
    at = new Map(),
    of = new Map();
  if (!base || base.pair) return v;
  const here = v.people.filter(p => p.room === base.id),
    live = v.jobs
      .filter(j => j.room === base.id && (j.state === 'doing' || j.state === 'check'))
      .sort((a, b) => String(b.began ?? '').localeCompare(String(a.began ?? ''))),
    sit = (p, j) => {
      if (j && !at.has(p.id)) at.set(p.id, `desk:${j.id}`);
    };
  for (const p of here)
    sit(
      p,
      live.find(j => j.state === 'doing' && j.by === p.id),
    );
  for (const p of here)
    sit(
      p,
      live.find(j => j.state === 'check' && j.checker === p.id),
    );
  for (const p of here)
    sit(
      p,
      live.find(j => j.by === p.id),
    );
  if (!at.size) return v;
  for (const p of here) {
    const k = at.get(p.id);
    if (k) of.set(k, [...(of.get(k) ?? []), p.id]);
  }
  const cards = [...of].map(([id, l]) => {
      const j = live.find(j => `desk:${j.id}` === id);
      return {
        id,
        desk: j.id,
        job: j,
        title: j.title,
        asks: base.asks.filter(a => l.includes(a.by)),
        for: '',
        recent: [],
        last: null,
        count: 0,
      };
    }),
    taken = new Set(cards.flatMap(c => c.asks)),
    rooms = [{ ...base, asks: base.asks.filter(a => !taken.has(a)) }, ...cards, ...v.rooms.slice(1)],
    by = new Map(rooms.map(r => [r.id, r])),
    inn = id => at.get(id) ?? v.in(id);
  return {
    ...v,
    rooms,
    people: v.people.map(p => (at.has(p.id) ? { ...p, room: at.get(p.id) } : p)),
    room: id => by.get(id),
    in: inn,
    single: false,
  };
}
// Rooms share rows by how many people are in them, and together they always fill the floor. `kept` remembers the row of each room, so nothing jumps while people come and go.
const ROW = 48,
  LINE = 19;
/** Whoever is at work shows what they did just before as well. */
export const own = p => (p?.beats ?? []).filter(b => b.k !== 'helper');
const linesOf = p => (p?.on ? Math.max(0, strides(own(p)).length - 1) : 0) + (p?.helpers?.length ? 1 : 0);
const rowsHigh = (l, top) => {
  const n = l.length + 1,
    more = l.reduce((a, p) => a + linesOf(p), 0) * LINE + 44;
  return Math.max(more + n * ROW, Math.min(top, more + n * 60));
};
export function arrange(v, [W, H], kept = new Map()) {
  const main = v.rooms[0],
    work = v.rooms.slice(1).filter(r => !r.shut && !r.pair),
    low = [
      ...v.rooms.filter(r => r.pair).slice(-2),
      ...v.rooms
        .filter(r => r.shut)
        .sort((a, b) => b.shut - a.shut)
        .slice(0, 3),
    ],
    inn = r => v.people.filter(p => p.room === r.id),
    hot = r => r.asks.length > 0,
    cap = Math.max(2, Math.floor(W / NARROW)),
    rects = {},
    spots = {},
    rows = [];
  const need = r => (hot(r) && W < 560 ? cap : Math.max(hot(r) ? 2 : r.desk ? 1.5 : 1, Math.min(cap, inn(r).length))),
    full = l => l.reduce((n, r) => n + need(r), 0),
    later = [];
  for (const r of work) {
    const i = kept.get(r.id);
    if (i != null && full([...(rows[i] ?? []), r]) <= cap + ([...(rows[i] ?? []), r].some(hot) ? 0 : 1))
      (rows[i] ??= []).push(r);
    else later.push(r);
  }
  for (const r of later) {
    let i = 0;
    while (rows[i] && full([...rows[i], r]) > cap) i++;
    (rows[i] ??= []).push(r);
  }
  for (let i = rows.length - 1; i >= 0; i--) if (!rows[i]?.length) rows.splice(i, 1);
  const foot = low.length * 44,
    lone = !work.length,
    top = H - foot,
    alone = !lone && !inn(main).length && !hot(main),
    gaps = PAD * rows.length,
    unit = Math.min(TALL, alone ? (top - gaps - YOU) / rows.length : (top - gaps) / (rows.length + (lone ? 1 : 0.86)));
  // Every row gets the same height, a row with a question gets what the question needs, and when it is too much the floor scrolls.
  const mainH = alone
      ? YOU
      : lone
        ? W < 560 && !v.lined && !hot(main)
          ? rowsHigh(inn(main), top)
          : Math.max(250, Math.min(top, hot(main) ? 500 : W > 560 ? 560 : 400))
        : Math.max(hot(main) ? 220 : inn(main).length > 1 ? 210 : 140, Math.min(280, top - gaps - unit * rows.length)),
    least = rows.map(l => (l.some(hot) ? (l.length > 1 || W < 330 ? 204 : 180) : l.every(r => r.desk) ? 128 : 136)),
    spare = top - mainH - gaps,
    high = least.map(m => Math.max(m, unit));
  let over = high.reduce((n, h) => n + h, 0) - spare;
  high.forEach((h, i) => {
    if (over > 0.5 && h > least[i]) {
      const cut = Math.min(h - least[i], over / Math.max(1, high.filter((x, k) => k >= i && x > least[k]).length));
      high[i] -= cut;
      over -= cut;
    }
  });
  let y = 0;
  for (const [n, row] of rows.entries()) {
    const h = high[n],
      sum = row.reduce((n, r) => n + need(r) + 0.4, 0);
    let x = 0;
    row.forEach((r, i) => {
      const w = i === row.length - 1 ? W - x : Math.round(((W - PAD * (row.length - 1)) * (need(r) + 0.4)) / sum);
      rects[r.id] = [x, y, w, h];
      x += w + PAD;
    });
    y += h + PAD;
  }
  rects[main.id] = [0, y, W, mainH];
  const end = y + mainH;
  low.forEach((r, i) => {
    rects[r.id] = [0, end + PAD + i * 44, W, 36];
  });
  for (const r of [...work, main]) {
    const [x, y, w, h] = rects[r.id],
      l = [...(r === main ? ['user'] : []), ...inn(r).map(p => p.id)],
      n = l.length,
      a0 = r === main ? 36 : r.desk ? 50 : n > 2 ? 62 : 52,
      a1 = h - (hot(r) ? (w < 230 ? 118 : 92) : 0);
    if (!n) continue;
    if (alone && r === main) {
      spots.user = { x: x + 34, y: y + h / 2, z: 36, cw: 48, rod: 0, floor: h, span: 48, bare: true };
      continue;
    }
    // One room in a narrow panel: a row for each, so there is space for their whole name and for what they do. Whoever works gets the most.
    if (lone && W < 560 && !v.lined && !hot(r)) {
      const extra = new Map(l.map(id => [id, linesOf(inn(r).find(p => p.id === id))])),
        all = [...extra.values()].reduce((a, b) => a + b, 0),
        rh = Math.max(ROW, Math.min(60, (h - a0 - 8 - all * LINE) / n));
      let top = y + a0;
      for (const id of l) {
        const more = extra.get(id),
          high = rh + more * LINE;
        spots[id] = {
          x: x + 52,
          y: top + rh / 2,
          z: 34,
          cw: w - 40,
          rod: 26,
          floor: top - y + rh / 2 + 13,
          span: 100,
          row: { w: w - 35 - 12, top, h: high, more },
        };
        top += high;
      }
      continue;
    }
    // Everybody in one place stands in one line: who talks to whom is an arc over their heads, so no line ever runs through a name.
    if (lone || (n > 2 && w / n >= 50)) {
      const cw = Math.min((w - 16) / n, 190),
        x0 = x + (w - cw * n) / 2,
        z = Math.round(Math.max(22, Math.min(48, cw - 10))),
        slim = cw < 84,
        tight = cw < 50,
        H1 = a1 - a0,
        arc = v.lined ? Math.min(80, H1 * 0.3) : Math.min(34, H1 * 0.2),
        txt = z + (slim ? (tight ? 44 : 30) : 44),
        rod = Math.max(0, Math.min(H1 - arc - txt - 14, W > 560 ? 320 : 200));
      l.forEach((id, i) => {
        spots[id] = {
          x: x0 + cw * (i + 0.5),
          y: y + a1 - rod - txt - 8 + z / 2,
          z,
          cw:
            slim && tight
              ? Math.min(cw * 1.9, 2 * Math.min(x0 + cw * (i + 0.5) - x, x + w - x0 - cw * (i + 0.5)) - 6)
              : slim
                ? cw
                : cw - 6,
          lone: true,
          arc,
          rod,
          floor: a1,
          span: cw,
          slim,
          low: tight && i % 2 === 1,
        };
      });
      continue;
    }
    const per = Math.max(1, Math.min(n, Math.floor(w / 92))),
      lines = Math.ceil(n / per),
      rh = (a1 - a0) / lines,
      z = Math.round(Math.max(28, Math.min(48, rh * 0.3))),
      over = n > 2 ? 11 + LANE * 2 : 0, // for the tracks
      txt = z + 44 + over,
      rod = hot(r) ? 0 : Math.max(0, Math.min(rh - txt - 12, 170));
    l.forEach((id, i) => {
      const row = Math.floor(i / per),
        k = row === lines - 1 ? n - row * per : per;
      spots[id] = {
        x: x + (w / k) * ((i % per) + 0.5),
        y: y + a0 + rh * row + (rh - rod - txt) / 2 + over + z / 2,
        z,
        cw: Math.min(200, w / k) - (lines > 1 ? 24 : 8),
        rod,
        floor: a1 - rh * (lines - 1 - row),
        span: w / k,
      };
    });
  }
  return { rects, spots, tall: end + foot, alone, low, kept: new Map(rows.flatMap((l, i) => l.map(r => [r.id, i]))) };
}
export function curve(a, b, between) {
  if (a.lone || between) {
    const top = p => p.y - p.z / 2 - 7,
      d = Math.abs(b.x - a.x),
      lift = a.lone ? Math.min(a.arc * 1.9, 26 + d * 0.62) : 20,
      k = Math.sign(b.x - a.x) * Math.min(6, d / 8);
    return [
      [a.x + k, top(a)],
      [(a.x + b.x) / 2, Math.min(top(a), top(b)) - lift],
      [b.x - k, top(b)],
    ];
  }
  if (Math.abs(b.x - a.x) < 40 && Math.abs(b.y - a.y) > a.z) {
    const o = a.z / 2 + 8;
    return [
      [a.x + o, a.y],
      [Math.max(a.x, b.x) + o + 56, (a.y + b.y) / 2],
      [b.x + o, b.y],
    ];
  } // One above the other: round the side, past the names.
  const u = Math.hypot(b.x - a.x, b.y - a.y) || 1,
    e = (p, r, s) => [p.x + ((s * (b.x - a.x)) / u) * r, p.y + ((s * (b.y - a.y)) / u) * r],
    A = e(a, a.z / 2 + 8, 1),
    B = e(b, b.z / 2 + 8, -1);
  return [A, [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2 - 0.01], B];
}

/* ---------- who works together ---------- */
// Any number of people, one line. Who talks with whom among eight people is up to 28 pairs, and nobody can read 28 lines: whoever works
// together hangs on one track over their heads, a second group gets a track of its own, and nobody is on two.
const RECENT_MS = 20 * 60_000,
  WEAK = 0.5;
/** near: { "a>b": [weight, when] } in one room. all: who is in it. Gives back groups of two and more, the busiest first. */
export function crews(near, all) {
  const l = Object.entries(near ?? {}).map(([k, [w, t]]) => [...k.split('>'), w, t]),
    ref = Math.max(0, ...l.map(x => x[3])),
    of = new Map(),
    out = new Set();
  for (const [a, b, w] of l
    .filter(x => all.includes(x[0]) && all.includes(x[1]) && ref - x[3] <= RECENT_MS)
    .sort((x, y) => y[2] - x[2])) {
    const A = of.get(a),
      B = of.get(b);
    if (A && A === B) {
      A.w += w;
      continue;
    }
    // Two groups who exchanged a word are still two groups.
    if (A && B && w <= WEAK * Math.min(A.top, B.top)) continue;
    const g = {
      ids: [...(A?.ids ?? [a]), ...(B?.ids ?? [b])],
      w: (A?.w ?? 0) + (B?.w ?? 0) + w,
      top: Math.max(A?.top ?? 0, B?.top ?? 0, w),
    };
    out.delete(A);
    out.delete(B);
    out.add(g);
    for (const id of g.ids) of.set(id, g);
  }
  return [...out].sort((x, y) => y.w - x.w).map(g => ({ ids: all.filter(id => g.ids.includes(id)), w: g.w }));
}
export const LANE = 6;
const LANES = 3,
  BEND = 7;
/** Where the track of each group runs. box: the room. Each comes with its rows, and the edge they are joined along when there is more than one. */
export function tracks(groups, spots, [x, , w]) {
  const used = new Map();
  let rails = 0;
  // In rows the track runs down the side of the faces, like a branch in the history of a project.
  if (Object.values(spots).some(s => s.row))
    return groups.map((g, i) => {
      const l = g.ids
        .filter(id => spots[id])
        .map(id => ({ id, y: spots[id].y, foot: spots[id].x - spots[id].z / 2 - 4 }));
      return { ...g, down: true, x: x + 23 - LANE * Math.min(i, LANES - 1), l: l.sort((a, b) => a.y - b.y) };
    });
  return groups.map(({ ids, ...more }) => {
    const by = new Map();
    for (const id of ids)
      if (spots[id]) by.set(Math.round(spots[id].y), [...(by.get(Math.round(spots[id].y)) ?? []), id]);
    const rows = [...by].sort((a, b) => a[0] - b[0]).map(([, l]) => l.sort((a, b) => spots[a].x - spots[b].x)),
      n = rails,
      rail = rows.length > 1 ? (n % 2 ? x + w - 7 - LANE * (n >> 1) : x + 7 + LANE * (n >> 1)) : null;
    if (rail !== null) rails++;
    return {
      ...more,
      ids,
      rail,
      rows: rows.map(l => {
        const y = Math.round(spots[l[0]].y),
          a = Math.min(rail ?? Infinity, spots[l[0]].x),
          b = Math.max(rail ?? -Infinity, spots[l.at(-1)].x),
          taken = used.get(y) ?? [];
        let lane = 0;
        while (lane < LANES - 1 && taken.some(t => t.lane === lane && t.a <= b && t.b >= a)) lane++;
        used.set(y, [...taken, { lane, a, b }]);
        const top = Math.min(...l.map(id => spots[id].y - spots[id].z / 2));
        return {
          y: top - 11 - lane * LANE,
          l: l.map(id => ({ id, x: spots[id].x, foot: spots[id].y - spots[id].z / 2 - 4 })),
        };
      }),
    };
  });
}
/** The lines of one track: d, and the colours along it as [id, 0..1] from p to q. */
export function strokes({ rows, rail, down, x, l }) {
  const n = v => +v.toFixed(1),
    out = [];
  if (down) {
    const [a, b] = [l[0], l.at(-1)],
      r = Math.min(BEND, a.foot - x);
    return [
      {
        d: `M${n(a.foot)} ${n(a.y)}H${n(x + r)}Q${n(x)} ${n(a.y)} ${n(x)} ${n(a.y + r)}V${n(b.y - r)}Q${n(x)} ${n(b.y)} ${n(x + r)} ${n(b.y)}H${n(b.foot)}`,
        p: [x, a.y],
        q: [x, b.y],
        along: l.map(s => [s.id, (s.y - a.y) / (b.y - a.y || 1)]),
      },
      ...l
        .slice(1, -1)
        .map(s => ({ d: `M${n(s.foot)} ${n(s.y)}H${n(x)}`, p: [x, s.y], q: [s.foot, s.y], along: [[s.id, 0]] })),
    ];
  }
  for (const [i, { y, l }] of rows.entries()) {
    const right = rail !== null && rail > l[0].x,
      ends = rail === null ? [l[0], l.at(-1)] : right ? [l[0], null] : [null, l.at(-1)],
      a = ends[0]?.x ?? rail,
      b = ends[1]?.x ?? rail,
      r = Math.min(BEND, (b - a) / 2, Math.max(1, l[0].foot - y)),
      edge = i === 0 || i === rows.length - 1,
      side = i === 0 ? 1 : -1;
    const start = ends[0]
        ? `M${n(a)} ${n(l[0].foot)}V${n(y + r)}Q${n(a)} ${n(y)} ${n(a + r)} ${n(y)}`
        : edge
          ? `M${n(a)} ${n(y + side * r)}Q${n(a)} ${n(y)} ${n(a + r)} ${n(y)}`
          : `M${n(a)} ${n(y)}`,
      end = ends[1]
        ? `H${n(b - r)}Q${n(b)} ${n(y)} ${n(b)} ${n(y + r)}V${n(l.at(-1).foot)}`
        : edge
          ? `H${n(b - r)}Q${n(b)} ${n(y)} ${n(b)} ${n(y + side * r)}`
          : `H${n(b)}`;
    out.push({ d: start + end, p: [a, y], q: [b, y], along: l.map(s => [s.id, (s.x - a) / (b - a || 1)]) });
    for (const s of l)
      if (s !== ends[0] && s !== ends[1])
        out.push({ d: `M${n(s.x)} ${n(s.foot)}V${n(y)}`, p: [s.x, y], q: [s.x, s.foot], along: [[s.id, 0]] });
  }
  if (rail !== null) {
    const a = rows[0].y,
      b = rows.at(-1).y,
      end = rail > rows[0].l[0].x ? -1 : 0;
    out.push({
      d: `M${n(rail)} ${n(a + BEND)}V${n(b - BEND)}`,
      p: [rail, a],
      q: [rail, b],
      along: rows.map(r => [r.l.at(end).id, (r.y - a) / (b - a || 1)]),
    });
  }
  return out;
}
/** The way from one to the other along the track they are both on. */
export function way({ rows, rail, down, x, l }, from, to) {
  if (down) {
    const [a, b] = [from, to].map(id => l.find(s => s.id === id));
    return a && b
      ? [
          [a.foot, a.y],
          [x, a.y],
          [x, b.y],
          [b.foot, b.y],
        ]
      : null;
  }
  const at = id => {
      for (const r of rows) for (const s of r.l) if (s.id === id) return [r, s];
      return null;
    },
    A = at(from),
    B = at(to);
  if (!A || !B) return null;
  return [
    [A[1].x, A[1].foot],
    [A[1].x, A[0].y],
    ...(A[0] === B[0]
      ? []
      : [
          [rail, A[0].y],
          [rail, B[0].y],
        ]),
    [B[1].x, B[0].y],
    [B[1].x, B[1].foot],
  ];
}

/* ---------- Weave ---------- */
// `run` is what happened, oldest first. Each row gets a height and a place for everybody; `ids` are the people who have a ribbon.
export function weave(run, ids, order, { B, G, tall }) {
  const place = where => {
    const x = { user: X0 };
    let c = X0 + B;
    for (const r of order) {
      const l = ids.filter(id => where[id] === r);
      if (!l.length) continue;
      if (r !== order[0]) c += G;
      for (const id of l) {
        x[id] = c;
        c += B;
      }
    }
    return x;
  };
  const rows = [{ k: 'start', at: run.from || run.rows[0]?.at || 0, xs: place(run.start), where: run.start }];
  for (const e of run.rows) {
    const l = rows.at(-1),
      turn = !!e.where,
      xs = turn ? place(e.where) : l.xs;
    if (e.k === 'move' && l.turn && e.at - l.at < 4000) {
      l.xs = xs;
      l.where = e.where;
      continue;
    }
    if (e.k === 'move' && same(l.xs, xs)) continue;
    rows.push({ ...e, turn, xs, where: e.where ?? l.where });
  }
  for (const [i, r] of rows.entries()) {
    const w = rows[i - 1]?.xs;
    r.told = ['say', 'room', 'in'].includes(r.k);
    const go = w ? Math.max(0, ...Object.keys(r.xs).map(k => (w[k] === undefined ? 0 : Math.abs(r.xs[k] - w[k])))) : 0;
    r.dy = Math.max(
      r.told ? 28 : r.k === 'did' ? Math.min(40, 5 + r.n * 1.4) : 0,
      go ? Math.min(92, 40 + go * 0.5) : 0,
    );
  }
  // Little that happened is spread out, so the ribbons always reach the floor.
  const sum = rows.reduce((n, r) => n + r.dy, 64),
    air = Math.max(0, Math.min(18, (tall - sum) / Math.max(1, rows.length - 1)));
  let y = 18;
  for (let i = rows.length - 1; i >= 0; i--) {
    rows[i].y = y;
    y += rows[i].dy + (i ? air : 0);
  }
  const H = Math.max(y + 46, tall),
    right = Math.max(...rows.map(r => Math.max(...Object.values(r.xs)))) + B + 10;
  return { rows, H, right, B };
}
const same = (a, b) => {
  const k = Object.keys(a);
  return k.length === Object.keys(b).length && k.every(i => a[i] === b[i]);
};
// Where on the way down a moment is.
export function depth(rows, at) {
  let a = 0,
    b = rows.length - 1;
  if (at >= rows[b].at) return rows[b].y;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (rows[m].at <= at) a = m;
    else b = m;
  }
  const A = rows[a],
    Z = rows[b] ?? A;
  return Z.at === A.at ? A.y : A.y + (Z.y - A.y) * Math.max(0, Math.min(1, (at - A.at) / (Z.at - A.at)));
}
// The bends of one ribbon, from the top down: [from y, to y, from x, to x]. Between two of them it runs straight.
export function bends(rows, id) {
  const out = [];
  const top = rows.at(-1).xs[id];
  for (let i = rows.length - 1; i > 0; i--) {
    const b = rows[i - 1].xs[id],
      a = rows[i].xs[id];
    if (a === b) continue;
    const y0 = rows[i].y + 2,
      y1 = Math.max(y0 + 1, rows[i - 1].y - 2);
    out.push([y0, y1, a, b]);
  }
  return { top, l: out };
}
// Exactly where a ribbon is at one height, or nothing where it does not run. The faces ride on this while you scroll.
export function along({ top, l }, y) {
  let x = top;
  for (const [y0, y1, a, b] of l) {
    if (y < y0) return x;
    if (y <= y1) {
      if (a === undefined || b === undefined) return y < (y0 + y1) / 2 ? a : b;
      const f = (y - y0) / (y1 - y0);
      let p = 0,
        q = 1;
      for (let i = 0; i < 18; i++) {
        const t = (p + q) / 2,
          u = 1 - t,
          h = 1.5 * u * u * t + 1.5 * u * t * t + t * t * t;
        if (h < f) p = t;
        else q = t;
      }
      const t = (p + q) / 2,
        u = 1 - t;
      return a * (u * u * u + 3 * u * u * t) + b * (3 * u * t * t + t * t * t);
    }
    x = b;
  }
  return x;
}
