// The artwork behind the window, one still picture for every look. It is worked out here from a few curves and colours, so there is no picture file anywhere.
// Each comes twice: as it is, for the gaps between the panes, and out of focus, for the glass. Drawn on first use, a few lines at a time, so nothing else has to wait.
import { deflateSync, crc32 } from 'node:zlib';

const { abs, cos, exp, floor, hypot, max, min, pow, sin } = Math;
const sat = v => min(max(v, 0), 1),
  soft = (a, b, v) => {
    const t = sat((v - a) / (b - a));
    return t * t * (3 - 2 * t);
  },
  bell = (v, w) => exp((-v * v) / (w * w)),
  mix = (a, b, t) => a + (b - a) * t;
const lin = v => ((v /= 255) <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4)),
  rgb = h => [1, 3, 5].map(i => lin(parseInt(h.slice(i, i + 2), 16)));

// Smooth noise that is the same every time.
const hash = (x, y) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const noise = (x, y) => {
  const i = floor(x),
    j = floor(y),
    a = x - i,
    b = y - j,
    u = a * a * (3 - 2 * a),
    v = b * b * (3 - 2 * b);
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v) * 2 - 1;
};

// Colours along a line, mixed as light, and looked up afterwards.
const ramp = stops => {
  const n = 1024,
    t = new Float32Array((n + 1) * 3),
    l = stops.map(([at, h]) => [at, rgb(h)]);
  for (let i = 0, k = 0; i <= n; i++) {
    const v = i / n;
    while (k < l.length - 2 && v > l[k + 1][0]) k++;
    const [a, p] = l[k],
      [b, q] = l[k + 1],
      s = mix(sat((v - a) / (b - a)), soft(a, b, v), 0.3);
    for (let c = 0; c < 3; c++) t[i * 3 + c] = mix(p[c], q[c], s);
  }
  return (v, o) => {
    const i = ((sat(v) * n) | 0) * 3;
    o[0] = t[i];
    o[1] = t[i + 1];
    o[2] = t[i + 2];
  };
};
const lay = (o, c, a) => {
    o[0] += (c[0] - o[0]) * a;
    o[1] += (c[1] - o[1]) * a;
    o[2] += (c[2] - o[2]) * a;
  },
  glow = (o, c, a) => {
    o[0] += c[0] * a;
    o[1] += c[1] * a;
    o[2] += c[2] * a;
  };

/* ---------- the pictures: x runs from 0 to 1.6, y from 0 at the top to 1 ---------- */
const LOOKS = {
  // A band of daylight split into its colours, bending past the edge of something black.
  eclipse: () => {
    const r = ramp([
      [0, '#07060b'],
      [0.12, '#16050d'],
      [0.3, '#8e1a2c'],
      [0.44, '#f23a40'],
      [0.57, '#ff7d2a'],
      [0.68, '#f7d53c'],
      [0.77, '#9be56a'],
      [0.84, '#3fcf9f'],
      [0.9, '#1688bd'],
      [0.94, '#1b3a86'],
      [0.962, '#e8a63a'],
      [0.978, '#b3262c'],
      [1, '#07060b'],
    ]);
    return (x, y, o) => {
      const c = 1.17 - 0.44 * soft(0.1, 1.75, x) - 0.36 * bell(x + 0.12, 0.42) + 0.05 * sin(x * 2.6 + 0.4),
        w = 0.3 + 0.2 * soft(1.3, 0, x) - 0.12 * bell(x - 0.72, 0.3);
      r((y - c + w) / w, o);
    };
  },
  // Two beams crossing in deep blue air.
  crosslight: () => {
    const air = ramp([
        [0, '#0b1a3c'],
        [0.32, '#123f8e'],
        [0.62, '#1f6ad6'],
        [0.8, '#0d3f86'],
        [1, '#020409'],
      ]),
      wine = rgb('#1b0208'),
      ice = rgb('#e6f1fb'),
      cyan = rgb('#46c8f0'),
      teal = rgb('#0e7f8c'),
      night = rgb('#020308');
    return (x, y, o) => {
      air(y * 0.92 + 0.06 * (1 - x / 1.6), o);
      lay(o, wine, soft(0.55, 1.75, x + (1 - y) * 0.7 - 0.35) * soft(0.75, 0.1, y) * 0.96);
      const low = 0.93 - 0.2 * x;
      lay(o, night, soft(-0.03, 0.05, y - low));
      glow(o, teal, soft(0.95, 1.5, x) * bell(y - 0.9, 0.16) * 0.34);
      const b = y - (0.93 - 0.2 * x),
        wide = 0.06 + 0.1 * x;
      lay(o, cyan, soft(-wide - 0.05, -wide * 0.2, b) * soft(0.012, -0.012, b) * (0.35 + 0.5 * soft(1.7, 0.1, x)));
      const a = y - (0.5 + 0.2 * x),
        thin = 0.055 - 0.024 * x;
      lay(o, ice, soft(-thin, -thin * 0.1, a) * soft(thin * 0.5, 0, a) * (0.62 + 0.36 * soft(1.6, 0.2, x)));
    };
  },
  // Milky light falling through a cut stone, in long slanted streaks.
  opal: () => {
    const base = ramp([
        [0, '#cfdcfb'],
        [0.3, '#e3e8fe'],
        [0.55, '#d5e6fd'],
        [0.8, '#e9e2fd'],
        [1, '#c7d8fa'],
      ]),
      mint = rgb('#a5f3ea'),
      butter = rgb('#ffe9b8'),
      lilac = rgb('#ddccff'),
      sky = rgb('#8fb0f8'),
      white = rgb('#fbfdff');
    return (x, y, o) => {
      const a = x * 0.52 + y * 0.85,
        l = x * 0.85 - y * 0.52,
        s = noise(a * 5.2 + 3, l * 0.55),
        t = noise(a * 13 + 40, l * 0.8 + 7),
        k = noise(a * 34, l * 1.1 + 20);
      base(0.5 + 0.5 * s, o);
      lay(o, sky, soft(0.12, 0.8, noise(a * 4.1 + 11, l * 0.5 + 3) + 0.12 * t) * 0.72);
      lay(o, mint, soft(0.08, 0.7, noise(a * 3.4 + 27, l * 0.45) + 0.2 * t) * 0.85);
      lay(o, lilac, soft(0.1, 0.8, noise(a * 4.6 + 60, l * 0.6)) * 0.75);
      lay(o, butter, soft(0.3, 0.85, noise(a * 7.5 + 81, l * 0.6 + 9) + 0.15 * k) * 0.8);
      lay(o, white, soft(0.25, 0.95, t + 0.35 * k) * 0.5);
    };
  },
  // A fire seen through ribbed glass.
  ember: () => {
    const f = ramp([
        [0, '#04050c'],
        [0.1, '#16070f'],
        [0.24, '#5a1222'],
        [0.4, '#c72a3a'],
        [0.58, '#ea5a3e'],
        [0.76, '#dd9a3a'],
        [1, '#d9b548'],
      ]),
      up = ramp([
        [0, '#02030a'],
        [0.45, '#5a1420'],
        [1, '#d0683a'],
      ]),
      q = [0, 0, 0];
    return (x, y, o) => {
      const s = x * 3.1 + 0.2,
        n = floor(s),
        m = abs((s - n) * 2 - 1),
        tip = 0.42 + 0.16 * hash(n, 5) + 0.16 * bell(x - 0.85, 0.4),
        k = pow(m, 0.9) * 0.52 + tip;
      f((y - k) / 0.66, o);
      const rib = pow(0.5 + 0.5 * cos(x * 157), 1.6),
        g = 0.62 + 0.5 * rib;
      o[0] *= g;
      o[1] *= g;
      o[2] *= g;
      const h = noise(x * 5.2 + 8, 2) * 0.5 + 0.5;
      up(h * (0.35 + 0.8 * soft(0.7, 1.6, x)) * soft(0.62, 0, y), q);
      glow(o, q, 0.8 * g);
    };
  },
  // Pale metal, melted, with ink where it folds.
  quicksilver: () => {
    const r = ramp([
      [0, '#f3eef6'],
      [0.44, '#efe6f3'],
      [0.56, '#ecd3ee'],
      [0.66, '#d4a2ec'],
      [0.76, '#8a55d8'],
      [0.86, '#4a2596'],
      [1, '#2c1656'],
    ]);
    return (x, y, o) => {
      const u = x * 1.15 + 0.26 * noise(x * 1.3 + 5, y * 2.1),
        v = y * 2.3 + x * 0.55 + 0.42 * noise(x * 1.6 + 9, y * 1.7 + 4),
        n = noise(u * 1.5 + 2.2, v * 1.25 + 6.4) + 0.34 * noise(u * 2.6 + 14, v * 2.8),
        edge = 0.1 * soft(0.4, 1.1, y) + 0.06;
      r(0.36 + n * 0.62 + edge, o);
      const sheen = bell(n - 0.02, 0.1) * 0.5;
      o[0] = mix(o[0], 1, sheen * 0.5);
      o[1] = mix(o[1], 0.98, sheen * 0.5);
      o[2] = mix(o[2], 1, sheen * 0.5);
    };
  },
  // Big leaves against wet glass.
  glasshouse: d => {
    const base = d
        ? ramp([
            [0, '#123322'],
            [0.3, '#1f4a26'],
            [0.55, '#0f5a46'],
            [0.78, '#07344a'],
            [1, '#04152c'],
          ])
        : ramp([
            [0, '#dcefdc'],
            [0.3, '#c9e8c6'],
            [0.55, '#c4eddd'],
            [0.78, '#b9dfe6'],
            [1, '#c3d8ee'],
          ]),
      mint = rgb(d ? '#8fe8c2' : '#f2fff8'),
      leaf = rgb(d ? '#4fa968' : '#8fd59a'),
      sea = rgb(d ? '#0a3f86' : '#94bfe6'),
      lime = rgb(d ? '#7fae3a' : '#d6e78c');
    return (x, y, o) => {
      const w = 0.07 * noise(x * 1.4, y * 1.6 + 3),
        a = y + 0.34 * x + w;
      base(a * 0.82 + 0.08 * noise(x * 2, y * 2.2 + 8), o);
      const crease = (at, wide, k, c) => {
        const e = a - at - 0.05 * sin(x * 2.4 + at * 9);
        lay(o, c, (e > 0 ? bell(e, wide * 0.16) : bell(e, wide)) * k);
      };
      crease(0.62, 0.16, 0.5, leaf);
      crease(0.78, 0.1, d ? 0.55 : 0.8, mint);
      crease(0.97, 0.2, 0.5, leaf);
      crease(1.02, 0.06, d ? 0.6 : 0.85, mint);
      lay(o, sea, bell(hypot((x - 1.25) * 0.8, y - 0.78), 0.34) * 0.62);
      lay(o, lime, bell(hypot(x * 0.85 - 0.1, y - 0.98), 0.3) * 0.62);
    };
  },
  // Hills in the half dark, with the last light along one ridge.
  fjord: d => {
    const c = (
        d
          ? ['#0f6a60', '#0a4a44', '#062b2e', '#04171b', '#8ea6d6', '#7f97a4']
          : ['#c2eee4', '#a3e2d6', '#8bd2d0', '#7bbdca', '#eef4ff', '#cfe0fa']
      ).map(rgb),
      rim = rgb(d ? '#c8d98a' : '#ffe9a0'),
      cold = rgb(d ? '#6fb2ee' : '#8fb8f5'),
      hill = (o, y, at, wide, col, k = 1) => lay(o, col, soft(-0.004, wide, y - at) * k);
    return (x, y, o) => {
      o[0] = c[0][0];
      o[1] = c[0][1];
      o[2] = c[0][2];
      lay(o, c[1], soft(-0.5, 0.4, noise(x * 1.2 + 2, y * 2.4)));
      hill(o, y, 0.2 + 0.1 * sin(x * 2.1 + 2.4), 0.24, c[1]);
      hill(o, y, 0.42 - 0.13 * sin(x * 1.7 + 0.5), 0.16, c[2]);
      hill(o, y, 0.56 - 0.07 * sin(x * 2.5 + 1.9), 0.2, c[3]);
      const r = 0.77 - 0.075 * sin(x * 1.5 + 0.7),
        e = y - r;
      hill(o, y, r, 0.05, c[2], 0.8);
      lay(o, soft(0.2, 1.3, x) > 0.5 ? cold : rim, 0);
      const t = soft(0.15, 1.25, x),
        ray = [mix(rim[0], cold[0], t), mix(rim[1], cold[1], t), mix(rim[2], cold[2], t)];
      lay(o, ray, (e > 0 ? bell(e, 0.035) : bell(e, 0.008)) * 0.86);
      const m = 0.9 - 0.03 * sin(x * 2 + 2);
      lay(o, c[4], soft(-0.02, 0.14, y - m) * (d ? 0.62 : 0.95));
      lay(o, c[5], soft(0.04, 0.2, y - m) * 0.4);
    };
  },
  // Sun, tiles and parasols, poured together.
  lido: () => {
    const r = ramp([
      [0, '#f8f4e2'],
      [0.3, '#f4f1d8'],
      [0.4, '#f6d98a'],
      [0.48, '#f7ae4a'],
      [0.57, '#f2693a'],
      [0.68, '#ee4f9c'],
      [0.77, '#f3b6cf'],
      [0.83, '#f1f2d2'],
      [0.89, '#35cdb6'],
      [0.95, '#1f5fe0'],
      [1, '#1a3fd8'],
    ]);
    return (x, y, o) => {
      const w = 0.1 * noise(x * 1.5 + 1, y * 1.8 + 5),
        q = hypot((x - 0.2) * 0.74, (y + 0.16) * 1.02) + 0.1 * sin(x * 3.1 + y * 1.3) + w;
      r((q - 0.28) / 1.02, o);
    };
  },
  // Dark water folding over itself, lit from underneath.
  undertow: () => {
    const r = ramp([
      [0, '#05060c'],
      [0.22, '#0b0616'],
      [0.4, '#2c0650'],
      [0.56, '#5a0c8c'],
      [0.7, '#b8105c'],
      [0.8, '#e2505a'],
      [0.87, '#a58aa4'],
      [0.925, '#a9bce2'],
      [0.965, '#3b4660'],
      [1, '#05060c'],
    ]);
    return (x, y, o) => {
      const b = 0.3 * noise(x * 1.1 + 3, y * 0.9 + 1),
        f = y * 1.9 - x * 0.62 + 0.34 * sin(x * 2.2 + 0.3) + b + 0.55,
        n = floor(f),
        t = f - n;
      r(pow(t, n >= 1 ? 1.25 : 1.9), o);
      const k = 0.3 + 0.7 * soft(0.5, 1.2, f);
      o[0] *= k;
      o[1] *= k;
      o[2] *= k;
    };
  },
  // Shallow water over sand, going deep on one side.
  lagoon: d => {
    const r = d
        ? ramp([
            [0, '#0a4a4e'],
            [0.22, '#0f6f68'],
            [0.42, '#1d8f8c'],
            [0.6, '#1467a8'],
            [0.8, '#0a3a86'],
            [1, '#081c4c'],
          ])
        : ramp([
            [0, '#a6e4dd'],
            [0.2, '#b4f0db'],
            [0.4, '#d3f5ea'],
            [0.58, '#bfe8f7'],
            [0.78, '#86c3f4'],
            [1, '#5fa2ee'],
          ]),
      plum = rgb(d ? '#6d2c50' : '#c6a6dc');
    return (x, y, o) => {
      const a = (x * 0.44 + y * 0.8) / 1.5 + 0.05 * noise(x * 1.7, y * 1.4 + 2) + 0.03 * sin(x * 3 - y * 2);
      r(a * 1.02, o);
      lay(o, plum, bell(hypot(x - 1.62, (y - 0.86) * 1.3), 0.32) * 0.8);
    };
  },
};
export const ART = Object.keys(LOOKS);

/* ---------- from curves to a picture ---------- */
const pause = () => new Promise(setImmediate),
  W = 960,
  H = 600,
  SW = 320,
  SH = 200;
async function draw(id, dark, w, h) {
  const f = LOOKS[id](dark),
    px = new Float32Array(w * h * 3),
    o = [0, 0, 0];
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 3) {
      f(((x + 0.5) / w) * 1.6, (y + 0.5) / h, o);
      px[i] = o[0];
      px[i + 1] = o[1];
      px[i + 2] = o[2];
    }
    if (y % 16 === 15) await pause();
  }
  return px;
}
// Out of focus: three boxes one after the other are as good as a real blur, and the edge goes on past the picture.
function blur(px, w, h, r) {
  const run = (from, to, n, m, step, jump) => {
    for (let l = 0; l < m; l++)
      for (let c = 0; c < 3; c++) {
        const at = l * jump + c,
          v = i => from[at + min(n - 1, max(0, i)) * step];
        let s = 0;
        for (let i = -r; i <= r; i++) s += v(i);
        for (let i = 0; i < n; i++) {
          to[at + i * step] = s / (2 * r + 1);
          s += v(i + r + 1) - v(i - r);
        }
      }
  };
  const a = px,
    b = new Float32Array(px.length);
  for (let k = 0; k < 3; k++) {
    run(a, b, w, h, 3, w * 3);
    run(b, a, h, w, w * 3, 3);
  }
  return a;
}
const BACK = Float32Array.from({ length: 4097 }, (_, i) => {
  const v = i / 4096;
  return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * pow(v, 1 / 2.4) - 0.055);
});
// Light to bytes. Half a step of noise goes in before rounding, so a slow change of colour never shows as stripes.
const bytes = (px, w, h) => {
  const out = Buffer.allocUnsafe(w * h * 3);
  for (let i = 0; i < out.length; i++) {
    const v = sat(px[i]) * 4096,
      k = v | 0,
      s = k < 4096 ? mix(BACK[k], BACK[k + 1], v - k) : 255,
      p = (i / 3) | 0;
    out[i] = max(0, min(255, s + hash(p % w, ((p / w) | 0) + 7919 * (i % 3))));
  }
  return out;
};
const chunk = (t, d) => {
  const b = Buffer.alloc(d.length + 12);
  b.writeUInt32BE(d.length);
  b.write(t, 4, 'latin1');
  d.copy(b, 8);
  b.writeUInt32BE(crc32(b.subarray(4, d.length + 8)), d.length + 8);
  return b;
};
export function png(raw, w, h, see) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w);
  head.writeUInt32BE(h, 4);
  head.set([8, see ? 6 : 2, 0, 0, 0], 8);
  const p = see ? 4 : 3,
    n = w * p,
    rows = Buffer.alloc((n + 1) * h);
  for (let y = 0; y < h; y++) {
    const at = y * (n + 1);
    rows[at] = 1;
    for (let i = 0; i < n; i++) rows[at + 1 + i] = raw[y * n + i] - (i < p ? 0 : raw[y * n + i - p]);
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(rows, { level: 3 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// The bytes of one picture, for the tests as well: they look for the worst spot in it.
export async function pixels(id, dark, part) {
  const far = part === '-far',
    w = part ? SW : W,
    h = part ? SH : H,
    px = await draw(id, dark, w, h);
  return { w, h, raw: bytes(far ? blur(px, w, h, 7) : px, w, h) };
}
// The grain is one small tile of light and dark specks, faint enough to feel more than to see.
export const SPECK = 9;
const grain = png(
  Buffer.from(
    Array.from({ length: 160 * 160 }, (_, i) => {
      const v = hash(i % 160, ((i / 160) | 0) + 90001) + hash(i % 160, ((i / 160) | 0) + 70001) - 1;
      return [v > 0 ? 255 : 0, v > 0 ? 255 : 0, v > 0 ? 255 : 0, Math.round(abs(v) * SPECK)];
    }).flat(),
  ),
  160,
  160,
  true,
);
const made = new Map();
export function picture(name) {
  const [, id, tone, far] = /^([a-z]+)-(dark|light)(-far|-small)?$/.exec(name) ?? [];
  if (name === 'grain') return grain;
  if (!Object.hasOwn(LOOKS, id ?? '')) return null;
  if (!made.has(name))
    made.set(
      name,
      pixels(id, tone === 'dark', far).then(({ raw, w, h }) => png(raw, w, h)),
    );
  return made.get(name);
}
