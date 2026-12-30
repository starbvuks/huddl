// Two numbers on the site said more, or less, than the app does: "16×" stood there bare, though it is
// 63,000 / 4,000 = 15.75 and holds for Claude's start only, and "8 models in one thread" quoted a
// sentence in the documents while the app lets 16 people into a thread.
import { MOST_PEOPLE } from '../public/tones.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = f => readFile(new URL('../' + f, import.meta.url), 'utf8');
const page = await read('site/index.html');
const words = s =>
  s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&times;/g, '×')
    .replace(/\s+/g, ' ');

test('the 16× figure says it is about that much, and that it is Claude who reads less', () => {
  const fig = words(
    /<p class="fig">[\s\S]*?<\/p>/.exec(/<article class="exhibit warm[\s\S]*?<\/article>/.exec(page)[0])[0],
  );
  assert.match(fig, /about 16×/i, 'the figure is rounded from 15.75, so it says about');
  assert.match(fig, /Claude/, "the figure is Claude's, not every model's");
});

test('the numbers section shows the room limit the app enforces', () => {
  const counts = /<ul class="counts\b[^"]*">([\s\S]*?)<\/ul>/.exec(page.replace(/<!--[\s\S]*?-->/g, ''))?.[1] ?? '';
  const limits = [...counts.matchAll(/<li>([\s\S]*?)<\/li>/g)]
    .map(([, item]) =>
      words(item)
        .trim()
        .match(/^(?:up to )?(\d+) (?:models|people|AIs) in (?:one|a) (?:thread|room)\b/i),
    )
    .filter(Boolean);
  assert.deepEqual(
    limits.map(match => Number(match[1])),
    [MOST_PEOPLE],
  );
  for (const [, n, what] of words(page).matchAll(
    /\b(\d+|eight|sixteen) (models|people|AIs) in (?:one|a) (?:thread|room)/gi,
  )) {
    const said = { eight: 8, sixteen: 16 }[n.toLowerCase()] ?? Number(n);
    assert.equal(said, MOST_PEOPLE, `the page says ${said} ${what}, the app allows ${MOST_PEOPLE}`);
  }
});

test('the facts sheet quotes the current People limit and gives the site its proof', async () => {
  const facts = await read('site/FACTS.md');
  const people = (await read('docs/FEATURES.md')).split('\n').find(line => line.startsWith('- **People**'));
  assert.ok(people && facts.includes('> ' + people));
  assert.ok(facts.includes('up to ' + MOST_PEOPLE + ' AI participants'));
  assert.doesNotMatch(facts, /up to (?:8|eight) AI participants/i);
  const proof = 'data-proof="add up to sixteen"';
  assert.ok(facts.includes(proof) && page.includes(proof));
});
