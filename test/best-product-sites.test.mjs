import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = rel => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const docPath = new URL('../docs/BEST-PRODUCT-SITES-LAYOUT-TYPE-TILT.md', import.meta.url);

test('best-product-sites doc exists and is grounded in live pages', () => {
  assert.ok(existsSync(docPath), 'docs/BEST-PRODUCT-SITES-LAYOUT-TYPE-TILT.md missing');
  const text = readFileSync(docPath, 'utf8');
  // Every measured claim must name its live source.
  for (const url of [
    'https://www.trysynara.com/',
    'https://paseo.sh/',
    'https://linear.app/',
    'https://www.raycast.com/',
    'https://attio.com/',
    'https://bloom.security/',
  ])
    assert.ok(text.includes(url), `missing source ${url}`);
  // The concrete, checkable values Claude/Kimi build from.
  for (const needle of [
    'perspective:1600px',
    'rotateY(18deg)',
    '2.25rem',
    'clamp(64px',
    'Instrument Serif',
    'font-stretch:62%',
    '214px',
    'prefers-reduced-motion',
  ])
    assert.ok(text.includes(needle), `missing measured value ${needle}`);
  // It must say what to delete, not only what to add.
  assert.ok(text.includes('What to delete'), 'no deletion list');
  assert.ok(text.length > 3000, 'doc too thin to use as-is');
});

test('doc names the real sign-ins, cross-checked against README and providers', () => {
  const readme = read('README.md');
  const providers = read('src/providers.mjs');
  // Ground truth first: these are the sign-ins/providers the app actually has.
  assert.match(readme, /Claude, Codex, Cursor, Kimi and OpenCode with the sign-ins they already have/);
  for (const label of [
    "claude: 'Claude'",
    "codex: 'Codex'",
    "cursor: 'Cursor'",
    "kimi: 'Kimi'",
    "opencode: 'OpenCode'",
  ])
    assert.ok(providers.includes(label), `providers.mjs missing ${label}`);
  const text = readFileSync(docPath, 'utf8').replace(/\s+/g, ' ');
  assert.ok(text.includes('Claude, Codex, Cursor, Kimi and OpenCode'), 'doc must list the real sign-ins');
  assert.ok(!text.includes('Claude / Codex / Grok / Kimi'), 'doc must not present Grok/Muse Ember as sign-ins');
  assert.ok(text.includes('not sign-ins'), 'doc must say Grok and Muse Ember are not sign-ins');
});

test('Signal research identifies the pre-redesign hero and the separate scroll effect', () => {
  // Scope the evidence to the recorded snapshot so this also runs in a source archive.
  const sections = readFileSync(docPath, 'utf8').split(/^## /m);
  const baseline = sections.find(section => section.split('\n')[0].includes('70ead8c'));
  assert.ok(baseline, 'Identify the measured Signal revision in the baseline heading');
  const text = baseline.replace(/\s+/g, ' ');
  assert.match(text, /<div class="win rise">.*shots\/hero\.webp/, 'Record the original hero wrapper and asset');
  assert.match(text, /later scenes.*\.turn.*ends flat/, 'Scope the scroll rotation to the later shots');
  assert.ok(
    text.includes('cannot be explained by') || text.includes('not explained by'),
    'doc must separate capture quality from the proposed angle',
  );
});

test('Paseo tilt claim is qualified: inline transform is not a proven resting state', () => {
  const text = readFileSync(docPath, 'utf8');
  assert.ok(text.includes('does not prove'), 'doc must qualify what Paseo inline HTML proves');
  assert.ok(
    text.includes('after motion ends') || text.includes('rendered'),
    'doc must say to verify the rendered end state',
  );
  assert.ok(!text.includes('Paseo settles *at* the angle'), 'doc must not assert Paseo settles at the angle');
});
