// The story between the messages: what counts as one line, what it says, who took over from whom, and what is left of what they tell each other.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stretches, talk, told } from '../public/told.js';
import { passed } from '../public/passes.js';
import { Trace } from '../src/trace.mjs';
const T0 = Date.parse('2026-12-29T10:00:00Z'),
  at = s => new Date(T0 + s * 1000).toISOString(),
  g = (id, o) => ({
    id,
    by: 'ann',
    job: 'j',
    start: 1,
    after: 1,
    m: null,
    from: T0,
    to: T0 + 1000,
    sum: {},
    plus: 0,
    minus: 0,
    ...o,
  });

test('one person at one job between two messages for the user is one line, whatever they say to each other meanwhile', () => {
  const ns = [1, 2, 3, 4, 5],
    real = n => n === 1 || n === 4,
    l = stretches(
      [
        g('a', { start: 1, m: 2 }),
        g('b', { start: 2, m: 3 }),
        g('c', { start: 1, by: 'bob' }),
        g('d', { start: 3, m: 4 }),
        g('e', { start: 4, open: true }),
      ],
      { ns, real },
    );
  assert.deepEqual(
    l.map(s => [s.by, s.at, s.groups.map(x => x.id).join('')]),
    [
      ['ann', 1, 'ab'],
      ['bob', 1, 'c'],
      ['ann', 4, 'e'],
    ],
    'what led to a message for the user is told there',
  );
  assert.equal(l[2].open, true);
  const back = stretches([g('a', { from: T0 }), g('b', { from: T0 + 9000 })], {
    ns,
    real,
    passes: [{ id: 'j', to: 'ann', at: at(5) }],
  });
  assert.equal(back.length, 2, 'they had it, gave it away and got it back');
});
test('a line says what is different now, and only then what was looked at', () => {
  const f = (t, o) => ({ t, ...o }),
    say = (...l) => told({ groups: l }).text;
  assert.equal(say(g('a', { sum: { file: 1 }, files: [f('~/x/a.md', { fresh: true })] })), 'wrote a.md');
  assert.equal(
    say(
      g('a', {
        sum: { file: 2, read: 9 },
        files: [f('x/a.js'), f('b.js', { fresh: true })],
        checks: [{ pass: 9, fail: 0 }],
      }),
      g('b', { sum: { file: 1 }, files: [f('x/a.js')] }),
    ),
    'changed a.js and b.js, 9 checks pass',
    'the same file twice is one file',
  );
  assert.equal(
    say(g('a', { sum: { file: 9 }, files: 'abcdefgh'.split('').map(x => f(`${x}.js`)) })),
    'changed a.js, b.js and 7 more files',
  );
  assert.equal(say(g('a', { sum: { check: 5 }, checks: [{ pass: 3, fail: 2 }] })), '2 of 5 checks fail');
  assert.deepEqual(
    [
      say(g('a', { sum: { run: 2 }, why: 'Take the pictures again.' })),
      told({ groups: [g('a', { sum: {}, why: 'x' })] }).aim,
    ],
    ['Take the pictures again', true],
  );
  assert.equal(
    say(
      g('a', { sum: { page: 2 }, pages: ['https://linear.app/x', 'https://www.paseo.sh', 'http://localhost:3000/'] }),
    ),
    'read',
    'the pages follow as links',
  );
  assert.equal(say(g('a', { sum: { read: 20, search: 1 } })), 'looked through 20 files');
  assert.equal(say(g('a', { sum: { run: 3 } })), 'ran 3 commands');
});
test('pictures, pages and files are known while the work still goes on', () => {
  const t = new Trace(),
    look = (id, what) => t.look({ id, by: 'ann', after: 1, at: at(1), what });
  look('1', '/x/a.png');
  look('2', 'https://linear.app');
  look('3', '/x/a.png');
  t.act({
    id: '4',
    by: 'ann',
    after: 2,
    at: at(2),
    kind: 'file',
    state: 'done',
    title: 'site.css',
    path: '/x/site.css',
    plus: 4,
  });
  t.act({
    id: '5',
    by: 'ann',
    after: 3,
    at: at(3),
    kind: 'picture',
    state: 'done',
    title: 'A cat',
    file: { id: 'abc.png' },
  });
  t.act({ id: '6', by: 'ann', after: 3, at: at(3), kind: 'run', state: 'done', title: 'x', why: 'See it' });
  const [v] = t.views();
  assert.equal(v.open, true);
  assert.deepEqual(
    [v.pics, v.pages, v.files.map(f => f.t), v.why, v.start, v.after],
    [[{ p: '/x/a.png' }, { f: 'abc.png' }], ['https://linear.app'], ['site.css'], 'See it', 1, 3],
  );
});
test('a job that changes hands is told once, with why', () => {
  const had = new Map(),
    j = { id: 'j', title: 'Pictures', by: 'ann' },
    go = o => passed(had, { ...j, ...o }, at(1));
  assert.equal(go({}), null);
  assert.equal(go({ by: null, note: 'Plan used up' }), null);
  assert.deepEqual(go({ by: 'bob' }), {
    id: 'j',
    from: 'ann',
    to: 'bob',
    at: at(1),
    note: 'Plan used up',
    title: 'Pictures',
    room: null,
  });
  assert.equal(go({ by: 'bob', state: 'check' }), null);
  assert.equal(go({ by: null, note: 'x' }), null);
  assert.equal(go({ by: 'bob' }), null, 'the same person took it up again');
  assert.equal(go({ by: 'cy', why: 'Cy sees pictures' }).note, 'Cy sees pictures');
  assert.equal(passed(had, { id: 'k', look: 'near', by: 'ann' }), null);
});
test('what one tells another keeps its first sentence, without the names in front', () => {
  assert.deepEqual(
    talk('@Claude the dark hero is in shots/hero-dark.png. The light one is next.', ['Claude', 'Kimi']),
    { line: 'The dark hero is in shots/hero-dark.png.', more: true },
  );
  assert.deepEqual(talk('@Kimi @Grok and @Codex: done.', ['Kimi', 'Grok', 'Codex']), { line: 'Done.', more: false });
  assert.equal(talk('@Claude 2 is wrong', ['Claude', 'Claude 2']).line, 'Is wrong');
  assert.equal(talk('@Kimiko hi', ['Kimi']).line, '@Kimiko hi');
});
