import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asked, can, few, laneOf, lanes, placed } from '../public/lanes.js';
const T = m => new Date(Date.UTC(2026, 0, 1, 10, m)).toISOString(),
  ask = (n, text) => ({ n, from: 'user', text, at: T(n) }),
  job = (id, o) => ({ id, title: id, state: 'open', n: 1, made: T(1), ...o }),
  ids = l => l.groups.map(g => g.jobs.map(j => j.id));

test('a job stands in the column its state says', () => {
  const of = o => laneOf(job('a', o));
  assert.deepEqual(
    ['open', 'doing', 'check', 'done', 'dropped', 'offered'].map(state => of({ state })),
    ['next', 'doing', 'check', 'done', null, null],
  );
  assert.equal(of({ state: 'paused', resumeState: 'open' }), 'next');
  assert.equal(of({ state: 'paused', resumeState: 'doing' }), 'doing');
  assert.equal(of({ state: 'paused', resumeState: 'check' }), 'check');
  assert.equal(of({ look: 'ask', state: 'doing' }), 'check');
  assert.equal(of({ look: 'ask', state: 'open' }), 'next');
  assert.equal(of({ look: 'ask', state: 'done' }), null);
});
test('the parts of one request stand together, with a heading only when there are several', () => {
  const messages = [ask(1, 'Build the site.'), ask(5, 'Fix the menu. It jumps.')],
    one = lanes({ messages, jobs: [job('a'), job('b')], here: 'x' });
  assert.deepEqual(
    one[0].groups.map(g => g.title),
    [''],
  );
  const two = lanes({
    messages,
    here: 'x',
    jobs: [
      job('a', { made: T(1) }),
      job('b', { n: 5, made: T(2) }),
      job('c', { made: T(3) }),
      job('d', { added: true, made: T(4) }),
    ],
  });
  assert.deepEqual(ids(two[0]), [['a', 'c'], ['b'], ['d']]);
  assert.deepEqual(
    two[0].groups.map(g => [g.title, g.n]),
    [
      ['Build the site.', 1],
      ['Fix the menu.', 5],
      ['Added by you', null],
    ],
  );
});
test('a column with only the newest request needs no heading, one with an older request does', () => {
  const l = lanes({
    messages: [ask(1, 'Build the site.'), ask(5, 'Fix the menu.')],
    here: 'x',
    jobs: [job('a', { n: 5 }), job('b', { n: 5, state: 'doing' }), job('c', { state: 'done', landed: T(3) })],
  });
  assert.deepEqual(
    l.map(c => c.groups.map(g => g.title)),
    [[''], [''], [], ['Build the site.']],
  );
});
test('next follows the order the user gave, done has the latest on top', () => {
  const l = lanes({
    messages: [ask(1, 'Go')],
    here: 'x',
    jobs: [
      job('a', { made: T(1) }),
      job('b', { made: T(2), rank: 1 }),
      job('c', { state: 'done', landed: T(3) }),
      job('d', { state: 'done', landed: T(9) }),
    ],
  });
  assert.deepEqual(ids(l[0]), [['b', 'a']]);
  assert.deepEqual(ids(l[3]), [['d', 'c']]);
});
test('a heading says what was asked, not who was spoken to', () => {
  assert.equal(
    asked('@Claude you take the lead on this one. We need a download site that looks good. More.'),
    'We need a download site that looks good.',
  );
  assert.equal(asked('Fix the menu. It jumps.'), 'Fix the menu.');
  assert.equal(asked('@Muse fix the menu'), 'fix the menu');
});
test('moving a card, and showing only the first', () => {
  assert.deepEqual(placed(['a', 'b', 'c'], 'c', 'a'), ['c', 'a', 'b']);
  assert.deepEqual(placed(['a', 'b', 'c'], 'a', null), ['b', 'c', 'a']);
  assert.deepEqual(
    few([{ jobs: [1, 2] }, { jobs: [3] }, { jobs: [4] }], 3).map(g => g.jobs),
    [[1, 2], [3]],
  );
});
test('what is being checked or through cannot change hands', () => {
  assert.deepEqual(
    ['open', 'doing', 'check', 'done'].map(state => can({ state }).give),
    [true, true, false, false],
  );
  assert.equal(can({ state: 'doing', look: 'ask' }).give, false);
  assert.equal(can({ state: 'open' }).move, true);
  assert.equal(can({ state: 'doing' }).move, false);
});
