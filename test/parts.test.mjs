// What the work card and the board say about who does what. All of it comes from the jobs and steps that exist.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resultOf,
  cardOf,
  command,
  doing,
  far,
  first,
  now,
  requestOf,
  requests,
  rowOf,
  title,
} from '../public/parts.js';
const T = Date.parse('2026-12-29T12:00:00Z'),
  ago = m => new Date(T - m * 60_000).toISOString(),
  NAME = { a: 'Claude', b: 'Kimi', c: 'Muse' };
const ctx = (jobs, o = {}) => ({
    jobs,
    T,
    name: s => NAME[s] ?? null,
    now: () => ({ busy: true, state: 'thinking' }),
    ...o,
  }),
  job = (id, o) => ({ id, title: `Part ${id}`, state: 'open', by: null, made: ago(50), ...o });
const user = (n, min, o = {}) => ({ n, from: 'user', at: ago(min), text: 'x', ...o });

test('a job belongs to the message it came from, wherever it is made', () => {
  const messages = [
      user(1, 60),
      user(2, 55, { room: 'r1' }),
      { n: 3, from: 'a', at: ago(54), text: 'hm' },
      user(4, 20),
      user(5, 19, { reply: { n: 3, values: ['yes'] } }),
    ],
    of = (j, jobs = []) => requestOf(j, { messages, jobs: [j, ...jobs], here: 't' });
  assert.equal(of(job('1', { n: 1, room: 't' })), 1);
  assert.equal(
    of(job('2', { n: 1, room: 'r1' })),
    2,
    'the number counts in the room, the message is the one that opened it',
  );
  assert.equal(of(job('3', { made: ago(30), room: 't' })), 2, 'the last thing the user asked before it');
  assert.equal(of(job('4', { made: ago(10), room: 't' })), 4, 'a pressed answer asks for nothing new');
  assert.equal(of(job('5', { look: 'near', of: '1', made: ago(10), room: 't' }), [job('1', { n: 1, room: 't' })]), 1);
  assert.equal(of(job('6', { added: true, room: 't' })), null, 'a card from the board stands for itself');
  assert.equal(of(job('7', { made: ago(90) })), null);
  const all = requests({ messages, jobs: [job('1', { n: 1, room: 't' }), job('2', { room: 'r1' })], here: 't' });
  assert.deepEqual(
    [...all].map(([n, l]) => [n, l.length]),
    [
      [1, 1],
      [2, 1],
    ],
  );
  assert.equal(requests({ messages, jobs: [job('2', { room: 'r1', n: 1 })], here: 't', inside: true }).size, 0);
});
test('a command is said for somebody who reads none, their own reason first', () => {
  assert.equal(command('node shoot.mjs --light', 'Take the light picture again.'), 'Take the light picture again');
  assert.equal(command('cd /x/y && npm test'), 'Running the tests');
  assert.equal(command('/bin/zsh -lc "git commit -m x"'), 'Saving the work');
  assert.equal(command('node tools/shoot.mjs --light'), 'Running shoot.mjs');
  assert.equal(command('rg -n foo src'), 'Looking through the files');
  assert.equal(command('frobnicate'), 'Running a command');
  assert.equal(doing({ k: 'file', t: '~/site/index.html' }), 'Changing index.html');
  assert.equal(doing({ k: 'file', t: 'a.md', fresh: true }), 'Writing a.md');
  assert.equal(doing({ k: 'page', t: '127.0.0.1:4173' }), 'Looking at the running page');
  assert.equal(doing({ k: 'page', t: 'linear.app/docs/a?b' }), 'Reading linear.app');
  assert.equal(doing(null), '');
  assert.equal(now({ busy: true, held: true, step: { k: 'run', t: 'x' } }), 'Waits for your OK');
  assert.equal(now({ busy: true, state: 'thinking' }), 'Thinking');
  assert.equal(now({ busy: false }, true), 'Stopped');
  assert.equal(now({ busy: false }), 'Not on it right now');
  assert.equal(now({ error: 'x' }), 'Ran into a problem');
});
test('time is held against what they said themselves, and never made up', () => {
  assert.deepEqual(far(16 * 60_000, 20), { text: '16 of 20 min', part: 0.8 });
  assert.equal(far(22 * 60_000, 15).text, '22 min, said 15');
  assert.equal(far(22 * 60_000, 15).over, true);
  assert.equal(far(6 * 60_000).text, '6 min');
  assert.equal(far(6 * 60_000).part, undefined);
  assert.equal(far(20_000).text, 'just begun');
  assert.equal(far(NaN).text, '');
  assert.equal(far(70 * 60_000, 90).text, '1 h 10 min of 1 h 30 min');
});
test('the first sentence is a whole sentence, without the signs around it', () => {
  assert.equal(first('It is in. And more.'), 'It is in.');
  assert.equal(first('Version 2.5 of file.js works, e.g. here. Next one'), 'Version 2.5 of file.js works, e.g. here.');
  assert.equal(
    first('**Bold** and `code` at [a link](https://a.b/c.d) now\nand on'),
    'Bold and code at a link now and on',
  );
  assert.equal(first(`${'x'.repeat(30)} ${'y'.repeat(300)}`), `${'x'.repeat(30)}…`);
  assert.equal(first(null), '');
});
test('a row says whose it is, what happens, why and how far', () => {
  const jobs = [
      job('1', { state: 'doing', by: 'a', began: ago(16), minutes: 20, why: 'You asked for Claude.' }),
      job('2', { after: ['1', '3'], for: 'b' }),
      job('3', { state: 'check', by: 'b', checker: 'c', began: ago(9) }),
      job('4', {}),
      job('5', { state: 'paused', by: 'c', pauseReason: 'the key is missing.' }),
      job('6', { state: 'done', by: 'c', result: 'Six pictures. All real.', began: ago(30), landed: ago(9) }),
    ],
    c = ctx(jobs, {
      now: s => ({
        busy: true,
        state: 'thinking',
        step: s === 'c' ? { k: 'run', t: 'npm test' } : { k: 'see', t: 'phone.png' },
      }),
    }),
    r = jobs.map(j => rowOf(j, c));
  assert.deepEqual(
    [r[0].name, r[0].says, r[0].why, r[0].time, r[0].part],
    ['Claude', 'Looking at phone.png', 'You asked for Claude', '16 of 20 min', 0.8],
  );
  assert.deepEqual([r[1].kind, r[1].name, r[1].says], ['next', 'Kimi', 'Waits for Claude and Kimi']);
  assert.equal(r[2].says, 'Muse checks it: running the tests');
  assert.equal(r[3].says, 'Whoever is free');
  assert.equal(r[4].says, 'On hold: the key is missing');
  assert.deepEqual([r[5].says, r[5].time], ['Six pictures.', '21 min']);
  assert.equal(
    rowOf(job('7', { after: ['4'] }), c).says,
    'Waits for “Part 4”',
    'nobody has that one, so it is called by its name',
  );
  assert.equal(title({ look: 'near', tests: true, whose: 'Claude', title: 'x' }), "The tests for Claude's part");
  assert.equal(title({ look: 'seams', title: 'x' }), 'Reads the whole for what could break');
});
test('the card counts what is through, and folds when everything is', () => {
  const done = (id, by) => job(id, { state: 'done', by, began: ago(40), landed: ago(10), result: 'In.' }),
    jobs = [
      done('1', 'a'),
      done('2', 'b'),
      job('3', { state: 'doing', by: 'c', began: ago(5) }),
      job('4', { state: 'dropped' }),
      job('5', { state: 'doing', by: 'b', look: 'near', whose: 'Muse', began: ago(4) }),
    ];
  const c = cardOf(jobs, ctx(jobs));
  assert.equal(c.head, '2 at work, 2 of 3 parts in');
  assert.equal(c.over, false);
  assert.deepEqual(
    c.rows.map(r => r.title),
    ['Part 3', "Tries Muse's part while it is made"],
  );
  assert.equal(c.done.length, 2);
  const all = [done('1', 'a'), done('2', 'b')];
  assert.deepEqual(
    [cardOf(all, ctx(all)).head, cardOf(all, ctx(all)).over, cardOf(all, ctx(all)).took],
    ['Both parts are in', true, '30 min'],
  );
  const last = cardOf(all, ctx(all, { closing: 'a' }));
  assert.equal(last.over, false, 'not over before the user was told');
  assert.equal(last.rows[0].title, 'Puts it together and tells you');
  assert.equal(cardOf([done('1', 'a')], ctx([])).head, 'Claude did this');
  assert.equal(cardOf([job('1', { state: 'dropped' })], ctx([])), null);
  assert.equal(
    cardOf([job('1', { state: 'doing', by: 'a' })], ctx([], { stopped: true, now: () => ({}) })).head,
    'Stopped',
  );
});
test('the message with the result is the first full one after the last part, best from whoever led', () => {
  const messages = [
      user(1, 60),
      { n: 2, from: 'a', at: ago(50) },
      { n: 3, from: 'b', at: ago(9) },
      { n: 4, from: 'a', at: ago(8) },
      { n: 5, from: 'c', at: ago(7) },
      user(6, 5),
      { n: 7, from: 'a', at: ago(4) },
    ],
    q = o => resultOf({ messages, n: 1, landed: T - 10 * 60_000, lead: 'a', real: () => true, ...o });
  assert.equal(q({}), 4);
  assert.equal(q({ lead: 'x' }), 3);
  assert.equal(q({ real: m => m.n !== 4 }), 3);
  assert.equal(q({ landed: T }), null, 'nothing was said since');
  assert.equal(resultOf({ messages, n: 6, landed: 0, lead: 'x', real: () => true }), 7);
});
test('a long tail of parts that only wait is counted, not listed', () => {
  const l = n =>
      Array.from({ length: n }, (_, i) => ({
        id: `t${i}`,
        title: `Part ${i}`,
        state: 'open',
        made: new Date(i * 1000).toISOString(),
      })),
    c = { jobs: [], name: () => null, now: () => null, T: 0 };
  const five = cardOf(l(5), c),
    nine = cardOf(l(9), c);
  assert.deepEqual([five.rows.length, five.later], [5, 0]);
  assert.deepEqual([nine.rows.length, nine.later, nine.n], [4, 5, 9]);
});
