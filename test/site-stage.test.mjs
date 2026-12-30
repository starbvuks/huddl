// The feature stage turns one picture of the app toward the reader, on a backdrop cut into the dark pane the section
// is. The backdrop runs to the pane's right edge, and the picture has to end inside the pane at every width. This
// works out where both end from the numbers in the CSS.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../site/site.css', import.meta.url), 'utf8');
const px = (re, what) => {
  const m = re.exec(css);
  assert.ok(m, `site.css no longer says ${what}`);
  return m.slice(1).map(Number);
};
const clamp = (lo, v, hi) => Math.min(Math.max(v, lo), hi);

test("on the feature stage every picture ends inside the pane it stands in, and the backdrop reaches that pane's edge", () => {
  const backdrop = /\.js \.show::after \{[^}]*\}/.exec(css)?.[0] ?? '';
  assert.match(
    backdrop,
    /right: calc\(-1 \* var\(--in\)\)/,
    'the backdrop runs to the edge of the pane at every width',
  );

  const [wide] = px(/--wide: (\d+)px/, 'how wide the page is');
  const [padLo, padVw, padHi] = px(/--pad: clamp\((\d+)px, ([\d.]+)vw, (\d+)px\)/, 'the space beside a pane');
  const [inLo, inVw, inHi] = px(/--in: clamp\((\d+)px, ([\d.]+)vw, (\d+)px\)/, 'the padding inside a pane');
  const pane = /\.js \.feat \.pane \{[^}]*\}/.exec(css)?.[0] ?? '';
  const [left] = /left: ([\d.]+)%/.exec(pane)?.slice(1).map(Number) ?? [];
  const [lo, vwPart, hi] = /width: calc\(clamp\((\d+)px, ([\d.]+)vw, (\d+)px\)/.exec(pane)?.slice(1).map(Number) ?? [];
  const [depth, turn] = px(
    /\.js \.feat\.on \.pane \{[^}]*perspective\((\d+)px\) rotateY\(([\d.]+)deg\)/,
    'how the picture rests',
  );
  assert.ok(left && lo && vwPart && hi, 'the picture has a place and a width on the stage');

  for (let vw = 981; vw <= 2400; vw += 7) {
    const pad = clamp(padLo, (padVw * vw) / 100, padHi),
      inner = clamp(inLo, (inVw * vw) / 100, inHi),
      stage = Math.min(wide, vw - 2 * pad - 2 * inner),
      start = (vw - stage) / 2 + (left / 100) * stage,
      edge = (vw + stage) / 2 + inner,
      width = clamp(lo, (vwPart * vw) / 100, hi),
      angle = (turn * Math.PI) / 180,
      // Turned about its left edge, with the eye at that edge: the far side shrinks toward it.
      seen = (width * Math.cos(angle) * depth) / (depth + width * Math.sin(angle));
    assert.ok(
      start + seen <= edge - 16,
      `at ${vw}px wide the picture ends at ${Math.round(start + seen)}, the pane at ${Math.round(edge)}`,
    );
  }
});
