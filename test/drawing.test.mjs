// The guide to drawing that everybody carries: the blocks used most are in it, and the rest is a file they can open.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { shortGuide } from '../src/drawing.mjs';
import { brief } from '../src/brief.mjs';

const whole = await readFile(new URL('../public/vendor/prompt.txt', import.meta.url), 'utf8');

test('the short guide has the rules and the common blocks, as the library writes them, and says where the rest is', () => {
  const short = shortGuide(whole, '/a/prompt.txt');
  assert.ok(short.length < whole.length / 3, `${short.length} of ${whole.length}`);
  for (const b of 'CardHeader TextContent Callout Table Col BarChart HorizontalBarChart LineChart Series PieChart Steps StepsItem ListBlock ListItem Separator'.split(
    ' ',
  ))
    assert.ok(short.includes(`\n${b}(`), b);
  for (const s of [
    'Two ways to draw',
    '```html',
    'every program must define `root',
    'Arguments are POSITIONAL',
    '/a/prompt.txt',
  ])
    assert.ok(short.includes(s), s);
  assert.ok(!short.includes('SnippetCardBlock('));
  assert.equal(shortGuide('something else', '/a'), 'something else');
});
test('one that cannot open files gets the whole guide', () => {
  const me = { id: 'a', name: 'Ann', provider: 'claude', model: 'm' },
    say = (files, hands) => brief(me, [], files, { hands, visual: 'SHORT GUIDE', blind: 'WHOLE GUIDE' });
  for (const [files, hands] of [
    [true, false],
    [false, true],
  ])
    assert.match(say(files, hands), /SHORT GUIDE$/);
  assert.match(say(false, false), /WHOLE GUIDE$/);
});
