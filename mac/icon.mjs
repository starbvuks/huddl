// Draws the icon in the new look: the same two leaning in as icon.svg, both dark now, sharing one grainy glow.
//   node mac/icon.mjs signal out.iconset     the ten pictures iconutil makes a Mac icon from
//   node mac/icon.mjs signal out --windows   icon.ico and icon.png, as windows/icon.sh leaves them
//   node mac/icon.mjs signal site --site     the site's logo, its tab icon, and the big one at the close without its eyes
//   node mac/icon.mjs signal - --tab         the app's own tab icon, as the text that goes into public/index.html
// Every size is drawn for its own pixels instead of being scaled down: the grain is a pattern of whole cells and turns
// to noise when shrunk, so it is drawn from 256 pixels up and the smaller ones get the same bands smooth.
// The look in use is CHOSEN, below: the builds, the site's pictures and the app's tab icon all ask for 'chosen'.
// HUDDL_ICON=signal (or glow, halo) builds another one, and HUDDL_ICON=svg the old yellow tile from icon.svg.
import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import path from 'node:path';

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), stops = list => list.map(([at, h]) => [at, hex(h)]);
const RAINBOW = stops([[0, '#ffffff'], [.06, '#d6f6f0'], [.19, '#84e2cf'], [.33, '#84dc8e'], [.49, '#f4e866'], [.65, '#f3a24b'], [.8, '#cb455b'], [.92, '#521538'], [1, '#09070c']]);
// reach: how far the glow runs before it is dark, in widths of the tile. lean: how much further it runs to the upper right than the lower left.
export const LOOKS = {
  signal: { ramp: stops([[0, '#fffaf0'], [.07, '#ffe9a8'], [.21, '#ffc53a'], [.39, '#e8825a'], [.56, '#c75f95'], [.71, '#a78bfa'], [.86, '#5a6fe2'], [1, '#0d0b1c']]), reach: .4, lean: .55, body: hex('#07060a'), eye: hex('#fff8ea') }, // the colours of the site and the map
  glow: { ramp: RAINBOW, reach: .4, lean: .6, body: hex('#050507'), eye: hex('#f7f5ff') },    // the rainbow, filling the tile
  halo: { ramp: RAINBOW, reach: .215, lean: .3, body: hex('#050507'), eye: hex('#f7f5ff'), rim: .13 },  // the rainbow, close around the two. Its tile is near black, so a faint light rim keeps its edge on a dark Dock or page.
};
export const CHOSEN = 'halo'; // After changing it, draw the kept pictures again: see the end of this file.
const BANDS = 15, CELLS = 110; // the glow in 15 steps, and about 110 cells of grain across the tile at every size that has it
const TILE = 824 / 1024, EDGE = 100 / 1024, ROUND = 186 / 824; // where icon.svg has its tile, so the new icon sits in a Dock like the old one
const BAYER = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21];
// Each figure is a pill that runs out of the bottom of the tile: middle, top, half its width. Each eye: middle, and half its width and height.
const FIGURES = [[.36, .27, .168], [.648, .425, .142]], EYES = [[.346, .43, .04, .062], [.436, .43, .038, .062], [.59, .562, .033, .052], [.666, .562, .035, .052]];

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const box = (u, v, cx, cy, hx, hy, r) => { const x = Math.abs(u - cx) - hx + r, y = Math.abs(v - cy) - hy + r; return Math.hypot(Math.max(x, 0), Math.max(y, 0)) + Math.min(Math.max(x, y), 0) - r; };
const figure = (u, v, [cx, top, half]) => box(u, v, cx, (1.5 + top) / 2, half, (1.5 - top) / 2, half);
// Distance to the two figures, below zero inside them. They melt into each other a little where they touch.
const figures = (u, v) => { const a = figure(u, v, FIGURES[0]), b = figure(u, v, FIGURES[1]), h = Math.max(.05 - Math.abs(a - b), 0) / .05; return Math.min(a, b) - h * h * .0125; };
const colour = (ramp, t) => { for (let i = 1; i < ramp.length; i++) if (t <= ramp[i][0]) { const [a, from] = ramp[i - 1], [b, to] = ramp[i], f = (t - a) / (b - a || 1); return from.map((c, k) => c + (to[k] - c) * f); } return ramp.at(-1)[1]; };
const mix = (from, to, f) => from.map((c, k) => c + (to[k] - c) * f);

// The eyes for one size. Up to 32 pixels a round eye is a grey smear, and the two of a pair run into one bar. So there
// each eye is a block of whole pixels, and a pair is set around its own middle with at least one dark pixel between.
function eyes(size, px, left) {
  if (size > 32) return EYES.map(e => [...e, false]);
  return [EYES.slice(0, 2), EYES.slice(2)].flatMap(pair => {
    const pitch = Math.max(2, Math.round((pair[1][0] - pair[0][0]) * px)), wide = pitch - 1, high = Math.max(2, Math.round((pair[0][3] + pair[1][3]) * px));
    const from = Math.round(left + (pair[0][0] + pair[1][0]) / 2 * px - (pitch + wide) / 2), top = Math.round(left + pair[0][1] * px - high / 2);
    return [0, 1].map(i => [(from + i * pitch + wide / 2 - left) / px, (top + high / 2 - left) / px, wide / 2 / px, high / 2 / px, true]);
  });
}

// One picture, size pixels wide and high, as red, green, blue and how solid, four bytes a pixel.
// bleed: the tile fills the picture, with no room around it. eyes false: without them, for a page that draws its own.
export function render(name, size, { bleed = false, eyes: seeing = true } = {}) {
  const look = LOOKS[name], out = Buffer.alloc(size * size * 4), px = size * (bleed ? 1 : TILE), soft = .7 / px, cell = size >= 256 ? Math.max(1, Math.round(px / CELLS)) : 0, left = bleed ? 0 : EDGE * size, pupils = seeing ? eyes(size, px, left) : [];
  // How far outside the nearest eye, in pixels: an oval, or a block that ends exactly on its pixels' edges.
  const eye = (u, v) => { let near = 1e9; for (const [x, y, rx, ry, block] of pupils) near = Math.min(near, block ? box(u, v, x, y, rx, ry, 0) * px * 4 : (Math.hypot((u - x) / rx, (v - y) / ry) - 1) * Math.min(rx, ry) * px / 1.4); return near; };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + .5 - left) / px, v = (y + .5 - left) / px, solid = clamp(.5 - box(u, v, .5, .5, .5, .5, ROUND) / (2 * soft)), at = (y * size + x) * 4;
    if (!solid) continue;
    // The glow is worked out once per cell of grain, the figures and eyes per pixel, so their edges stay clean.
    const cx = cell ? Math.floor((x - left) / cell) : 0, cy = cell ? Math.floor((y - left) / cell) : 0, gu = cell ? (cx + .5) * cell / px : u, gv = cell ? (cy + .5) * cell / px : v;
    const t = clamp(Math.max(0, figures(gu, gv)) / (look.reach * Math.max(.25, 1 + look.lean * (gu - gv))));
    let band = t * BANDS;
    if (cell) band = Math.floor(band) + (band % 1 > (BAYER[(cy & 7) * 8 + (cx & 7)] + .5) / 64);
    let c = colour(look.ramp, cell ? band / BANDS : t);
    c = mix(c, look.body, clamp(.5 - figures(u, v) / (2 * soft)));
    c = mix(c, look.eye, clamp(.5 - eye(u, v)));
    if (look.rim) c = mix(c, [255, 255, 255], look.rim * clamp(1 + box(u, v, .5, .5, .5, .5, ROUND) * px / Math.max(1, px * .011)));
    out[at] = Math.round(c[0]); out[at + 1] = Math.round(c[1]); out[at + 2] = Math.round(c[2]); out[at + 3] = Math.round(solid * 255);
  }
  return out;
}

export function png(rgba, size) {
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) rgba.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  const head = Buffer.alloc(13); head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head.set([8, 6, 0, 0, 0], 8);
  const part = (kind, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(kind, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(zlib.crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', zlib.deflateSync(rows, { level: 9 })), part('IEND', Buffer.alloc(0))]);
}

const MAC = { '16x16': 16, '16x16@2x': 32, '32x32': 32, '32x32@2x': 64, '128x128': 128, '128x128@2x': 256, '256x256': 256, '256x256@2x': 512, '512x512': 512, '512x512@2x': 1024 }, WINDOWS = [16, 24, 32, 48, 64, 128, 256];

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [asked, to, how] = process.argv.slice(2), name = asked === 'chosen' ? CHOSEN : asked;
  if (!Object.hasOwn(LOOKS, name || '') || !to) { console.error(`Which look, and where to? node mac/icon.mjs <${Object.keys(LOOKS).join(' | ')}> <folder> [--windows]`); process.exit(1); }
  const drawn = new Map(), picture = size => drawn.get(size) || drawn.set(size, png(render(name, size), size)).get(size);
  if (how !== '--tab') await mkdir(to, { recursive: true });
  if (how === '--windows') {
    // An .ico is a list of pictures: a six-byte head, sixteen bytes about each, then the pictures themselves.
    const head = Buffer.alloc(6 + 16 * WINDOWS.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(WINDOWS.length, 4);
    let at = head.length;
    WINDOWS.forEach((size, i) => { const e = 6 + i * 16, len = picture(size).length; head[e] = head[e + 1] = size % 256; head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6); head.writeUInt32LE(len, e + 8); head.writeUInt32LE(at, e + 12); at += len; });
    await writeFile(path.join(to, 'icon.ico'), Buffer.concat([head, ...WINDOWS.map(picture)]));
    await writeFile(path.join(to, 'icon.png'), picture(256));
  } else if (how === '--site') {
    await writeFile(path.join(to, 'icon.png'), picture(128)); await writeFile(path.join(to, 'icon-32.png'), picture(32));
    await writeFile(path.join(to, 'mascot.png'), png(render(name, 228, { bleed: true, eyes: false }), 228));
  } else if (how === '--tab') console.log('data:image/png;base64,' + png(render(name, 32, { bleed: true }), 32).toString('base64'));
  else for (const [file, size] of Object.entries(MAC)) await writeFile(path.join(to, `icon_${file}.png`), picture(size));
}
// The pictures the project keeps, to draw again when CHOSEN changes:
//   node mac/icon.mjs chosen site --site && zsh windows/icon.sh && node mac/icon.mjs chosen - --tab   (that last text goes into public/index.html)
// and the eyes in site/index.html take the look's eye colour.
