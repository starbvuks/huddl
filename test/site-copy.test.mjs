import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const copy = readFileSync(new URL('../site/COPY.md', import.meta.url), 'utf8');

test('the copy deck covers the whole page and keeps the measured qualifiers', () => {
  for (const section of [
    '## Metadata',
    '## Hero',
    '## The exchange',
    '## Building',
    '## Numbers',
    '## Features',
    '## Privacy',
    '## Questions before downloading',
    '## Closing',
  ])
    assert.ok(copy.includes(section), `missing ${section}`);
  for (const words of [
    'About 16×',
    'made-up 60-question',
    'not a benchmark',
    'no summary',
    '**16** people',
    'Both computers need Tailscale',
    'unsigned',
  ])
    assert.ok(copy.includes(words), `missing qualifier: ${words}`);
});

test('usage and branch promises only cover the setups where they are true', () => {
  assert.match(copy, /Settings shows plan usage when your provider reports it/);
  assert.match(copy, /Cursor and OpenCode show reply counts/);
  assert.doesNotMatch(copy, /Settings shows how much of each plan is used/);

  const conditional = /clean shared project on main with branch builds enabled/g;
  assert.equal(
    copy.match(conditional)?.length,
    2,
    'both the relay and privacy copy scope branches to the supported setup',
  );
  assert.match(copy, /lands on the build branch/);
  assert.match(copy, /Main stays untouched until you bring the finished build in/);
  assert.doesNotMatch(copy, /Builds live on branches/);
});
