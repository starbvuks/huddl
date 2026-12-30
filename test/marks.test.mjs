// A comment stays on what it points at, whatever happens to the page or the picture around it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SCAN, follow, named, seek, spotOf, under } from '../src/marks.mjs';
import { madeOn, placeOf, strayed } from '../public/place.js';
import { Pdf } from '../src/pdf.mjs';
import { png } from '../src/art.mjs';

const helper = process.env.HUDDL_PDF || fileURLToPath(new URL('../bin/huddl-pdf', import.meta.url)),
  real = { skip: existsSync(helper) ? false : 'the Mac helper is not built' };
const box = (p, k, t, ...b) => ({ p, k, t, b });
const one = {
    w: 1000,
    h: 2000,
    l: [
      box('>main1', 'main', '', 0, 0, 1000, 2000),
      box('>main1>h11', 'h1.big', 'Boats that leave on time', 100, 100, 600, 80),
      box('>main1>button1', 'button.go', 'Download', 100, 300, 160, 40),
      box('>main1>section1', 'section.prices', '', 0, 800, 1000, 900),
    ],
  },
  two = {
    w: 1000,
    h: 3000,
    l: [
      box('>main1', 'main', '', 0, 0, 1000, 3000),
      box('>main1>h11', 'h1.big', 'Boats that leave when they should', 100, 1100, 500, 80),
      box('>main1>button1', 'button.menu', 'Menu', 900, 20, 60, 40),
      box('>main1>button2', 'button.go', 'Download', 100, 1300, 200, 60),
      box('>main1>section1', 'section.prices', '', 0, 1800, 1000, 1000),
    ],
  };

test('a spot moves with the element it is on', () => {
  const at = (x, y) => follow(under(one, x, y, one), two, two);
  assert.deepEqual(at(18, 16), { x: 20, y: 44.3 }, 'the button is further down, larger, and no longer the first one');
  assert.deepEqual(at(40, 7), { x: 35, y: 38 }, 'a heading that says something else is still that heading');
  assert.deepEqual(at(50, 45), { x: 50, y: 63.3 }, 'in a tall part it keeps its distance to the nearer edge');
  const gone = { ...two, l: two.l.filter(e => e.t !== 'Download') };
  assert.equal(follow(under(one, 18, 16, one), gone, gone), null, 'what is gone is nowhere, not somewhere else');
});
test('a place can be named by the words on it, a class or a tag', () => {
  assert.deepEqual(named(one, 'download', one), { x: 16, y: 16 });
  assert.deepEqual(named(one, 'leave on time', one), { x: 16, y: 7 });
  assert.deepEqual(named(one, '.prices', one), { x: 6, y: 43 });
  assert.equal(named(one, 'Imprint', one), null);
});
test('percent, shares of one, and never pixels', () => {
  assert.deepEqual(spotOf(33.33, 8), { x: 33.3, y: 8 });
  assert.deepEqual(spotOf(0.42, 0.9), { x: 42, y: 90 });
  assert.deepEqual(spotOf(0, 0), { x: 0, y: 0 });
  assert.equal(spotOf(undefined, null), null);
  assert.throws(() => spotOf(640, 220), /percent/);
});
test('a comment is drawn on its own version, and on a newer one only where its spot was found', () => {
  const vers = [
      { rev: 1, at: '2026-01-01' },
      { rev: 3, at: '2026-01-03' },
    ],
    sheet = { rev: 3, at: '2026-01-03', vers },
    note = { x: 10, y: 20, at: '2026-01-02', rev: 1 };
  assert.deepEqual(placeOf(note, sheet, 1), { x: 10, y: 20 });
  assert.equal(placeOf(note, sheet), null);
  assert.ok(strayed(note, sheet));
  assert.deepEqual(placeOf({ ...note, now: { rev: 3, x: 11, y: 40 } }, sheet), { x: 11, y: 40 });
  assert.equal(placeOf({ ...note, now: { rev: 3, lost: true } }, sheet), null);
  assert.equal(madeOn({ ...note, rev: undefined }, sheet), 1, 'one that never wrote down its version');
  assert.ok(!strayed({ x: null }, sheet), 'about all of it');
});

const page = (top, name) =>
  `<!doctype html><style>body{margin:0;font:18px system-ui}header{height:${top}px;background:#dde}h1{margin:40px}button{margin:40px;padding:12px 30px}section{height:700px;background:#f6f6f6}</style><header></header><main><h1>Boats that leave on time</h1><button class="go">${name}</button><section></section></main>`;
test('on real pages', real, async () => {
  const pdf = new Pdf(),
    scan = html => pdf.shot({ html, w: 1000, h: 800, look: SCAN }).then(p => JSON.parse(p.said)),
    [a, b] = await Promise.all([scan(page(40, 'Download')), scan(page(400, 'Get it now'))]),
    was = named(a, 'Download', a),
    now = follow(under(a, was.x, was.y, a), b, b),
    want = named(b, 'Get it now', b);
  assert.ok(Math.abs(now.x - want.x) < 3 && Math.abs(now.y - want.y) < 1.5, JSON.stringify([was, now, want]));
});
// Noise, so that no two places look the same, with one part that can be changed.
const picture = (dy, change = false, w = 480, h = 360) => {
  const b = Buffer.alloc(w * h * 3, 240);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = y - dy,
        cell = Math.imul(Math.imul((x >> 3) + 7, 374761393) ^ Math.imul((v >> 3) + 3, 668265263), 1274126177),
        spot = change && Math.hypot(x - 240, v - 120) < 12;
      if (v >= 0 && v < 240) b.fill(spot ? 255 : (cell >>> 15) & 255, (y * w + x) * 3, (y * w + x) * 3 + 3);
    }
  return png(b, w, h);
};
test('on real pictures: where it was, moved, changed on the very spot, and gone', real, async () => {
  const shot = job => new Pdf().shot(job),
    spots = [{ x: 50, y: 33.3 }],
    find = to => seek(shot, picture(0), to, spots).then(l => l[0]),
    [same, moved, changed, gone] = await Promise.all([
      find(picture(0)),
      find(picture(80)),
      find(picture(80, true)),
      find(png(Buffer.alloc(480 * 360 * 3, 90), 480, 360)),
    ]),
    near = (p, x, y) => p && Math.abs(p.x - x) < 1.5 && Math.abs(p.y - y) < 1.5;
  assert.ok(near(same, 50, 33.3), JSON.stringify(same));
  assert.ok(near(moved, 50, 55.5), JSON.stringify(moved));
  assert.ok(near(changed, 50, 55.5), JSON.stringify(changed));
  assert.equal(gone, null);
});
