// The colours people wear. A colour is a number, its place in the list below, or one of your own as "#rrggbb".
// The page draws with them and the server checks and hands them out, so both read this file.
// Neighbours are far apart on purpose: a room fills up from the front, and nobody is ever given grey.
export const TONES = [
  ['Clay', '#e25f2e'],
  ['Sky', '#2588f8'],
  ['Iris', '#8c6ffa'],
  ['Fern', '#0aa069'],
  ['Honey', '#c38c0a'],
  ['Rose', '#e04892'],
  ['Lagoon', '#029aaa'],
  ['Lime', '#93c22b'],
  ['Cherry', '#c92f3f'],
  ['Cobalt', '#2a46b8'],
  ['Orchid', '#bb4fd8'],
  ['Mint', '#4fd0ab'],
  ['Copper', '#8f5230'],
  ['Lilac', '#b9a6f7'],
  ['Coral', '#ff9a86'],
  ['Olive', '#77791f'],
];
export const NAMES = TONES.map(([name]) => name);
const OWN = /^#[0-9a-f]{6}$/i,
  MOST = 999;
export const MOST_PEOPLE = 16; // in one room

// What was sent, if it is a colour: a place in the list, or one of their own.
export const tone = c =>
  Number.isInteger(c) && c >= 0 && c <= MOST ? c : OWN.test(c) ? String(c).toLowerCase() : undefined;
export const isOwn = c => typeof c === 'string' && OWN.test(c);

// Lightness, strength and hue (OKLCH) as "#rrggbb"; a colour a screen cannot show gets weaker until it can.
export function hex(l, c, h) {
  const a = Math.cos((h * Math.PI) / 180),
    b = Math.sin((h * Math.PI) / 180);
  for (let k = c; ; k -= 0.004) {
    const m = Math.max(0, k),
      x = (l + 0.3963377774 * a * m + 0.2158037573 * b * m) ** 3,
      y = (l - 0.1055613458 * a * m - 0.0638541728 * b * m) ** 3,
      z = (l - 0.0894841775 * a * m - 1.291485548 * b * m) ** 3,
      rgb = [
        4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z,
        -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z,
        -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z,
      ];
    if (m && rgb.some(v => v < -0.0005 || v > 1.0005)) continue;
    return `#${rgb
      .map(v => Math.min(1, Math.max(0, v)))
      .map(v => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)))
      .map(v => v.toString(16).padStart(2, '0'))
      .join('')}`;
  }
}
// The same three numbers of a colour.
export function lch(colour) {
  const [r, g, b] = [1, 3, 5]
      .map(i => Number.parseInt(colour.slice(i, i + 2), 16) / 255)
      .map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)),
    x = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
    y = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    z = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b),
    p = 1.9779984951 * x - 2.428592205 * y + 0.4505937099 * z,
    q = 0.0259040371 * x + 0.7827717662 * y - 0.808675766 * z;
  return [
    0.2104542553 * x + 0.793617785 * y - 0.0040720468 * z,
    Math.hypot(p, q),
    ((Math.atan2(q, p) * 180) / Math.PI + 360) % 360,
  ];
}

// The colour itself. Past the end of the list they are made up as they are needed, each a long way round from the last.
export const paint = (c, at = 0) => {
  const t = tone(c) ?? tone(at) ?? 0;
  if (typeof t === 'string') return t;
  return TONES[t]?.[1] ?? hex([0.62, 0.76, 0.5][t % 3], 0.16, (20 + t * 137.508) % 360);
};
export const toneName = c => (isOwn(c) ? 'Your own' : (NAMES[c] ?? 'Extra'));

// Who usually wears what, so that a maker is easy to spot. Anyone else, and a second one, gets the next that is free.
const USUAL = { claude: 0, codex: 1, cursor: 2, kimi: 3, opencode: 4 };
export function nextTone(people, provider) {
  const worn = new Set(people.map((p, i) => p.color ?? i)),
    own = USUAL[provider];
  if (own !== undefined && !worn.has(own)) return own;
  for (const spare of [new Set(Object.values(USUAL)), new Set()])
    for (let i = 0; i < TONES.length; i++) if (!worn.has(i) && !spare.has(i)) return i;
  let i = TONES.length;
  while (worn.has(i)) i++;
  return i;
}

// A pattern dresses everyone at once: from one hue to another, or steps of the same one.
export const PATTERNS = [
  ['Standard', null],
  [
    'Sunset',
    [
      [0.8, 0.15, 82],
      [0.68, 0.19, 38],
      [0.58, 0.21, 5],
      [0.45, 0.17, 325],
    ],
  ],
  [
    'Ocean',
    [
      [0.83, 0.12, 180],
      [0.68, 0.13, 215],
      [0.56, 0.18, 255],
      [0.38, 0.16, 270],
    ],
  ],
  [
    'Forest',
    [
      [0.85, 0.17, 122],
      [0.66, 0.16, 142],
      [0.52, 0.1, 165],
      [0.42, 0.08, 95],
    ],
  ],
  [
    'Berry',
    [
      [0.8, 0.12, 350],
      [0.62, 0.22, 0],
      [0.52, 0.22, 325],
      [0.42, 0.2, 292],
    ],
  ],
  [
    'Candy',
    [
      [0.82, 0.11, 20],
      [0.86, 0.12, 95],
      [0.84, 0.11, 165],
      [0.78, 0.11, 300],
    ],
  ],
];
export function pattern(name, many) {
  const stops = /** @type {number[][] | undefined} */ (PATTERNS.find(([n]) => n === name)?.[1]);
  if (!stops) return null;
  return Array.from({ length: many }, (_, i) => {
    const at = many < 2 ? 1 : (i / (many - 1)) * (stops.length - 1),
      k = Math.min(stops.length - 2, Math.floor(at)),
      [a, b] = [stops[k], stops[k + 1]],
      turn = ((b[2] - a[2] + 540) % 360) - 180,
      mix = j => a[j] + (b[j] - a[j]) * (at - k);
    return hex(mix(0), mix(1), (a[2] + turn * (at - k) + 360) % 360);
  });
}
// The same people, dressed. Standard gives everyone the colour they would have been handed.
export function dress(people, name) {
  const l = pattern(name, people.length);
  if (l) return people.map((p, i) => ({ ...p, color: l[i] }));
  const done = [];
  for (const p of people) done.push({ ...p, color: nextTone(done, p.provider) });
  return done;
}
