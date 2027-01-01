// Somebody comes up after an hour of work: they hear what touches them, not every step of everybody.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { late, meanwhile } from '../src/meanwhile.mjs';
import { Thread } from '../src/thread.mjs';

const names = { ann: 'Ann', bob: 'Bob', cat: 'Cat' };
const room = (acts, more = {}) => ({
  acts: acts.map((a, i) => ({ id: `a${i}`, state: 'done', out: 'x'.repeat(5000), ...a })),
  name: id => names[id],
  report: Thread.prototype.report,
  ...more,
});
const file = (by, at, path, more) => ({
    by,
    kind: 'file',
    folder: `~/copies/${at}`,
    path: `~/copies/${at}/${path}`,
    ...more,
  }),
  ids = t => t.acts.filter(a => a.by !== 'ann').map(a => a.id);
const busy = Array.from({ length: 800 }, (_, i) =>
  i % 3
    ? { by: 'bob', kind: 'browser', title: 'the page' }
    : { by: 'cat', kind: 'run', title: `test ${i}`, folder: '~', state: i % 2 ? 'failed' : 'done' },
);
test('eight hundred steps of the others are a few lines', () => {
  const t = room(busy),
    said = meanwhile(t, 'ann', ids(t));
  assert.ok(t.report(ids(t), 'ann', 700).length > 500_000, 'it was everything');
  assert.ok(said.length < 600, said);
  assert.match(said, /Cat ran 267 commands \(133 failed\)/);
  assert.match(said, /Bob looked at or used other things 533 times/);
});
test('what touches their own files is told, also from another copy of the project, and once for each file', () => {
  const t = room([
      file('ann', 'desk-1', 'src/cart.js'),
      ...busy,
      file('bob', 'desk-2', 'src/cart.js'),
      file('bob', 'desk-2', 'src/cart.js'),
      file('bob', 'desk-2', 'src/other.js'),
      { by: 'cat', kind: 'run', title: 'rm x', folder: '~', undone: true, out: '' },
    ]),
    said = meanwhile(t, 'ann', ids(t));
  assert.equal(said.match(/Bob changed src\/cart\.js/g).length, 1);
  assert.match(said, /undone by the user/);
  assert.match(said, /changed 1 file \(src\/cart\.js\)|changed 2 files \(src\/cart\.js, src\/other\.js\)/);
  assert.ok(said.length < 1500);
});
test('work that hangs together with theirs is told, and it never grows past a page', () => {
  const jobs = [{ id: 'j1' }, { id: 'j2', after: ['j1'] }],
    t = room(
      Array.from({ length: 60 }, (_, i) => file('bob', 'desk-2', `src/${'long'.repeat(200)}${i}.js`, { job: 'j1' })),
      {
        work: {
          jobs: () => jobs,
          mine: (_, id) => (id === 'ann' ? [jobs[1]] : []),
          air: { kin: (a, b) => a.after?.includes(b.id) },
        },
      },
    ),
    said = meanwhile(t, 'ann', ids(t));
  assert.match(said, /^- Bob changed src\/long/);
  assert.ok(said.length < 11_000, String(said.length));
});
test('a few steps are told as they are', () => {
  const t = room([{ by: 'bob', kind: 'run', title: 'npm test', folder: '~', out: 'all good' }]);
  assert.equal(meanwhile(t, 'ann', ['a0']), t.report(['a0'], 'ann', 700));
});
test('their own late results: the newest whole, older ones short, and words always', () => {
  const t = room(Array.from({ length: 40 }, (_, i) => ({ by: 'ann', kind: 'run', title: `r${i}`, folder: '~' }))),
    said = late(t, 'ann', [{ text: 'The user gave you a job.' }, ...t.acts.map(a => a.id)]);
  assert.match(said, /The user gave you a job/);
  assert.match(said, /"r39"[\s\S]*x{5000}/);
  assert.doesNotMatch(said, /"r5"/);
  assert.ok(said.length < 30_000);
});
