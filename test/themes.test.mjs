// Every theme is measured on the picture that is really drawn: each text against the spot of the artwork where it is hardest to read, through the glass, for every strength.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ART, SPECK, picture, pixels } from '../src/art.mjs';
import { ANSI, INK, NAMES, THEMES, sideOf, sidesOf, wear } from '../public/themes.js';
import { clean, fitted, option } from '../public/options.js';
import { flatCss } from './source.mjs';
import { TONES, hex, lch } from '../public/tones.js';

const read = f => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8'),
  nums = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)),
  over = (top, back, a) => back.map((b, i) => top[i] * a + b * (1 - a));
const BACK = Float64Array.from({ length: 25501 }, (_, i) => {
    const v = i / 25500;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }),
  light = c =>
    0.2126 * BACK[Math.round(c[0] * 100)] +
    0.7152 * BACK[Math.round(c[1] * 100)] +
    0.0722 * BACK[Math.round(c[2] * 100)];
const ratio = (a, b) => {
    const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  },
  part = s => {
    const m = /^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)$/.exec(s);
    return [m.slice(1, 4).map(Number), +m[4]];
  };
const TINTS = {
  blue: ['#2563eb', '#6ea2ff'],
  violet: ['#7c3aed', '#a78bfa'],
  green: ['#15803d', '#4ec27f'],
  amber: ['#b45309', '#e8a93a'],
  rose: ['#be185d', '#f07aa8'],
  plain: ['#404040', '#d4d4d4'],
};
// Names in someone's colour are only made as dark, or as light, as it takes: the limits are in the style files.
const AGENTS = TONES.map(([, c]) => c),
  LIMIT = {
    dark: +/\[data-theme=dark\] \{[^}]*--ink-low: ([\d.]+)/.exec(flatCss(read('app.css')))[1],
    light: +/\[data-theme=light\] \{ --ink-high: ([\d.]+)/.exec(flatCss(read('themes.css')))[1],
  },
  inked = (h, side) => {
    const [l, c, hue] = lch(h);
    return hex(side === 'dark' ? Math.max(l, LIMIT.dark) : Math.min(l, LIMIT.light), c, hue);
  };

// The colour a pane has at its worst: the picture, the grain on it at its strongest, and the veil over both.
const worst = (raw, veil, night, extra) => {
  const [c, a] = part(veil),
    [f, k] = part(extra),
    to = night ? 255 : 0,
    g = SPECK / 255;
  let at = null,
    best = night ? -1 : 9;
  for (let i = 0; i < raw.length; i += 3) {
    const p = over(f, over(c, over([to, to, to], [raw[i], raw[i + 1], raw[i + 2]], g), a), k),
      l = light(p);
    if (night ? l > best : l < best) {
      best = l;
      at = p;
    }
  }
  return at;
};
const report = {};
function must(where, name, colour, back, least) {
  const r = ratio(typeof colour === 'string' ? nums(colour) : colour, back);
  report[where] = Math.min(report[where] ?? 99, least === 3 ? 99 : r);
  assert.ok(r >= least, `${where}: ${name} is ${r.toFixed(2)}, less than ${least}`);
}

test('every theme has its artwork, and every artwork a theme', async () => {
  assert.deepEqual(THEMES.map(t => t.id).sort(), [...ART].sort());
  assert.equal(THEMES.length, 10);
  assert.equal(new Set(THEMES.map(t => t.name)).size, 10);
  for (const bad of ['', 'nobody-dark', 'constructor-dark', 'opal', '../opal-light', 'opal-light-big'])
    assert.equal(picture(bad), null);
  const b = await picture('opal-light-small');
  assert.equal(b.toString('latin1', 1, 4), 'PNG');
  assert.equal(b.readUInt32BE(16), 320);
  assert.ok((await picture('grain')).length < 60_000);
});
test('a theme shows on the side that was asked for, or on the only one it has', () => {
  const of = id => THEMES.find(t => t.id === id);
  assert.equal(sideOf(of('fjord'), true), true);
  assert.equal(sideOf(of('fjord'), false), false);
  assert.equal(sideOf(of('ember'), false), true);
  assert.equal(sideOf(of('opal'), true), false);
  for (const [k, no] of [
    ['art', 'nobody'],
    ['strength', '101'],
    ['strength', '-1'],
    ['panes', 'yes'],
  ])
    assert.equal(clean(k, no), undefined);
  assert.equal(option('art').def, 'plain');
  assert.equal(clean('art', 'opal'), 'opal');
  assert.equal(clean('strength', '35'), '35');
  for (const t of THEMES)
    for (const s of sidesOf(t)) {
      const all = wear(t, s === 'dark'),
        bare = wear(t, s === 'dark', { glass: false });
      assert.deepEqual(
        Object.keys(all).filter(n => !NAMES.includes(n)),
        [],
      );
      assert.ok(!('--far' in bare) && !('--v-main' in bare));
      assert.equal(wear(t, s === 'dark', { grain: false })['--grain'], 'none');
    }
});
for (const t of THEMES)
  for (const side of sidesOf(t))
    test(`everything can be read in ${t.name}, ${side}`, async () => {
      const night = side === 'dark',
        { raw } = await pixels(t.id, night, '-far'),
        c = t[side],
        ink = INK[side],
        to = night ? '#ffffff' : '#000000',
        where = `${t.name} ${side}`;
      const tints = Object.entries(TINTS).map(([k, v]) => [`accent ${k}`, fitted(v[+night], t, night)]),
        words = [
          ['text', c.text],
          ['dim', c.dim],
          ['accent', c.accent],
          ['bad', c.bad],
          ...tints,
          ...Object.entries(ink),
        ],
        who = AGENTS.map(h => [`agent ${h}`, nums(inked(h, side))]);
      const check = (at, plain, hover, marked) => {
        for (const [n, h] of words) must(where, `${n} on ${at}`, h, marked, 4.5);
        must(where, `faint on ${at}`, c.faint, hover, 4.5);
        for (const [n, h] of who) must(where, `${n} on ${at}`, h, plain, 3);
      };
      for (const strength of [0, 35, 70, 100]) {
        const v = wear(t, night, { strength }),
          none = 'rgb(0 0 0 / 0)';
        for (const pane of ['main', 'edge', 'side'])
          check(`${pane} at ${strength}`, ...[none, c.fill, c.fill2].map(f => worst(raw, v[`--v-${pane}`], night, f)));
        // What floats may lie over anything at all, even pure white or black.
        const [p, a] = part(v['--v-pop']),
          pop = over(p, nums(to), a);
        for (const [n, h] of [
          ['text', c.text],
          ['dim', c.dim],
          ['faint', c.faint],
          ['accent', c.accent],
          ['bad', c.bad],
        ])
          must(where, `${n} on a menu`, h, pop, 4.5);
      }
      // Without glass, and what is always solid.
      for (const s of ['bg', 'side', 'card', 'pop']) {
        const b = nums(c[s]),
          on = f => {
            const [x, k] = part(f);
            return over(x, b, k);
          };
        check(`solid ${s}`, b, on(c.fill), on(c.fill2));
      }
      for (const [n, h] of [['accent', c.accent], ...tints])
        must(where, `letters on ${n}`, wear(t, night, { accent: h })['--on-solid'], nums(h), 4.5);
    });
test('the least each theme comes to', c => {
  for (const [k, v] of Object.entries(report)) c.diagnostic(`${k}: ${v.toFixed(2)}`);
  assert.equal(Object.keys(report).length, 13);
});
test('the terminal can be read in every theme', () => {
  const low = [];
  for (const t of THEMES)
    for (const s of sidesOf(t)) {
      const { '--bg': bg } = wear(t, s === 'dark');
      for (const [n, c] of Object.entries(ANSI[s])) {
        const r = ratio(nums(c), nums(bg)),
          quiet = /black|white/i.test(n);
        if (r < (quiet ? 0 : /^bright/.test(n) ? 3 : 4.5)) low.push(`${t.name} ${s} ${n} ${r.toFixed(2)}`);
      }
    }
  assert.deepEqual(low, []);
});
test('the small pictures of the themes find their styles', () => {
  const css = read('themes.css'),
    js = read('prefs.js');
  for (const c of ['skins', 'shotlet', 'dial', 'always']) {
    assert.match(js, new RegExp(`class="${c}"`));
    assert.match(css, new RegExp(`\\.${c}(?![\\w-])`));
  }
  assert.match(js, /data-dial=/);
  assert.doesNotMatch(js, /dataset\.slide|data-slide/);
});
test('the Mac passes on its wish for solid colours', () => {
  assert.match(
    read('../mac/main.swift'),
    /huddlSolid\?\.\(\\\(NSWorkspace\.shared\.accessibilityDisplayShouldReduceTransparency\)\)/,
  );
  assert.match(read('skin.js'), /window\.huddlSolid = /);
});
