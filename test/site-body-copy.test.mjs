import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');

test('the body uses the new product-specific copy and keeps its factual boundaries', () => {
  for (const words of [
    'A build changes hands. You can watch it happen.',
    'In a clean shared project on main with branch builds enabled, one leads and hands out the parts.',
    'lands on the build branch as soon as it is finished',
    'Main stays untouched until you bring the finished build in.',
    'less for Claude to read in a new room',
    'In one made-up 60-question project chat, Huddl’s notes answered 44. A running summary answered 32.',
    'The evaluation scripts are not in the repository. Treat this as a rough check, not a benchmark.',
    'of the text, for more of the answers',
    'characters kept verbatim when a model starts fresh with no summary',
    'Give six of them one launch',
    'The same question, answered once',
    'Watch the code, not a progress bar',
    'A plan you can actually keep',
    'When prose needs a chart',
    'No Huddl cloud in the middle',
    'Settings shows plan usage when your provider reports it; Cursor and OpenCode show reply counts.',
    'then starts each new thread, room and private chat as a copy.',
    'Characters per question.',
    'Unless you set a number of replies, an hour without you pauses the room.',
    'The Windows installer is unsigned, so Windows warns once.',
  ])
    assert.ok(page.includes(words), `missing copy: ${words}`);
});

test('every feature title in the deck replaces the old generic one', () => {
  for (const old of [
    'They split the work between them',
    'Five of them want to know. You are asked once',
    'Watch the files fill up as they type',
    'The answer arrives as a document',
    'Some answers are a chart',
  ])
    assert.ok(!page.includes(old), `old feature title remains: ${old}`);
});
