// Review the rendered page alongside these checks. Compare the approved Signal
// frame, heading face and layout, then judge the shots against a populated Huddl
// window. An exported perspective render can replace the CSS depth check.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = file => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const html = (await read('site/index.html')).replace(
  /<!--[\s\S]*?-->|<(script|style|template)\b[^>]*>[\s\S]*?<\/\1>/gi,
  '',
);
const css = (await read('site/site.css')).replace(/\/\*[\s\S]*?\*\//g, '');
const words = html
  .replace(/<(nav|footer)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
  .replace(/<[^>]+>|&nbsp;|&#160;/g, ' ')
  .replace(/\s+/g, ' ');

test('Signal gives the product pictures depth beyond a flat rotation', () => {
  assert.match(html, /<(?:img|source|video)\b[^>]*\b(?:src|srcset|poster|data-shot)=["'](?:\.?\/)?shots\//i);
  const styles = `${css} ${[...html.matchAll(/\sstyle=["']([^"']+)["']/gi)].map(m => m[1]).join(' ')}`;
  const tilts = [...styles.matchAll(/rotate[XY]\(\s*([^)]*)\)/gi)];
  assert.ok(
    tilts.some(
      ([, angle]) => /var\(|calc\(/i.test(angle) || (Number.isFinite(parseFloat(angle)) && parseFloat(angle) !== 0),
    ) || /(?:rotate3d|matrix3d)\(|\brotate:\s*[xy]\s+[-.]?[1-9]/i.test(styles),
    'Show at least one view tilted into depth. Check its framing and readability in the browser.',
  );
});

test('the comparison explains what was measured and against what', async () => {
  // The measured numbers moved from the README into the list of features; the site may quote either.
  const readme = (await Promise.all(['README.md', 'docs/FEATURES.md'].map(read))).join('\n');
  const evidence = new Set(
    [...html.matchAll(/\sdata-proof=["]([^"]+)["]/g)]
      .map(([, source]) => source.trim())
      .filter(source => /\d/.test(source) && readme.includes(source)),
  );
  assert.ok(evidence.size >= 2, 'Repeating a single numeric source does not add evidence');
  assert.match(
    words,
    /\d[\d,.]*\s*(?:%|×|x\b|of\b|\/|times\b|fewer\b|less\b|more\b|vs\b)|\b(?:versus|compared (?:with|to)|instead of|down from|vs\.?)\s+\d/i,
    'Give a reader a comparison or denominator in visible copy',
  );
  assert.match(
    words,
    /\b(?:questions?|answers?|text|tokens?|messages?|context|reading|time|minutes?|seconds?|cost|accuracy|tasks?|requests?)\b/i,
  );
});

test('Huddl describes multiple ways models work together beyond ordinary chat', () => {
  assert.match(words, /\bHuddl\b/i);
  const capabilities = [
    /independent(?:ly)?|blind\b|before .{0,50}(?:read|see|hear)|without seeing/i,
    /\b(?:review|check|verify|challenge|disagree|critique|push back|double-check)(?:s|ed|ing)?\b/i,
    /\b(?:side rooms?|breakouts?|private rooms?|split up|subrooms?|worktrees?|parallel|separate branches)\b/i,
    /\b(?:map|drag)\b.{0,100}\b(?:talk|spoke|speaking|conversation|messages?|said|who|whom)\b/i,
    /\b(?:hand off|handoff|take over|assign|delegate|pick up where)\b/i,
  ];
  assert.ok(
    capabilities.filter(pattern => pattern.test(words)).length >= 2,
    'Describe distinct interactions. Repeating one feature or listing model names is insufficient.',
  );
});
