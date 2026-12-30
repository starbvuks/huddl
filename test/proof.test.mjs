// What a message can show for itself: the checks that ran, what was committed, which files changed, and what an attached file is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkOf, commitOf } from '../src/proof.mjs';
import { gist } from '../src/gist.mjs';
import { Trace } from '../src/trace.mjs';
const run = (title, out, o = {}) => ({
    id: 'a',
    by: 'ann',
    kind: 'run',
    state: 'done',
    title,
    out,
    at: '2026-12-29T10:00:00Z',
    ms: 1000,
    ...o,
  }),
  says = (title, out, o) => {
    const c = checkOf(run(title, out, o));
    return c && [c.by, c.pass, c.fail];
  };
test('checks are counted the way each runner prints them', () => {
  assert.deepEqual(says('npm test', '# tests 36\n# pass 34\n# fail 2\n', { state: 'failed' }), ['npm test', 34, 2]);
  assert.deepEqual(says("/bin/zsh -lc 'cd ~/x && CI=1 node --test test/a.mjs'", 'ℹ pass 5\nℹ fail 0'), [
    'node --test',
    5,
    0,
  ]);
  assert.deepEqual(
    says('npx vitest run', ' Test Files  2 passed (2)\n \x1b[2mTests\x1b[22m  1 failed | 12 passed (13)\n'),
    ['npx vitest', 12, 1],
  );
  assert.deepEqual(says('yarn jest', 'Tests:       2 failed, 1 skipped, 40 passed, 43 total'), ['yarn jest', 40, 2]);
  assert.deepEqual(says('pytest -q', '.....\n5 passed in 0.31s'), ['pytest', 5, 0]);
  assert.deepEqual(says('python -m pytest', '===== 1 failed, 9 passed in 2.1s ====='), ['python -m pytest', 9, 1]);
  assert.deepEqual(
    says(
      'cargo test',
      'test result: ok. 12 passed; 0 failed; 0 ignored\ntest result: ok. 3 passed; 0 failed; 0 ignored',
    ),
    ['cargo test', 15, 0],
  );
  assert.deepEqual(says('swift test', 'Executed 8 tests, with 1 failure (0 unexpected) in 0.2 seconds'), [
    'swift test',
    7,
    1,
  ]);
  assert.deepEqual(says('npx mocha', '  21 passing (40ms)\n  1 failing'), ['npx mocha', 21, 1]);
  assert.deepEqual(says('npx playwright test', '  1 failed\n    a.spec.ts\n  6 passed (12.4s)'), [
    'npx playwright',
    6,
    1,
  ]);
});
test('nothing is called a check that is not one', () => {
  assert.equal(says('cat test/out.txt', '# pass 34'), null);
  assert.equal(says('grep -r "npm test" .', '# pass 3'), null);
  assert.equal(says('npm test', 'done'), null);
  assert.equal(says('npm test', '# pass 0\n# fail 0'), null);
  assert.equal(says('npm test', '# pass 3', { state: 'running' }), null);
  assert.equal(checkOf({ ...run('x', ''), kind: 'file' }), null);
});
test('a commit is known by what git answered', () => {
  assert.deepEqual(
    commitOf(
      run('git add -A && git commit -m "Fit the form"', '[feat/booking 4e81c0a] Fit the form\n 3 files changed'),
    ),
    { on: 'feat/booking', at: '4e81c0a', t: 'Fit the form' },
  );
  assert.equal(commitOf(run('git commit -m x', 'nothing to commit, working tree clean')), null);
  assert.equal(commitOf(run('git log', '[main 4e81c0a] no')), null);
});
test('a finished piece of work says which files, checks and commits it had; an open one names its files, and no commit yet', () => {
  const t = new Trace(),
    put = (id, s, o) =>
      t.act({
        ...run('', ''),
        id,
        after: 1,
        at: new Date(Date.parse('2026-12-29T10:00:00Z') + s * 1000).toISOString(),
        ...o,
      });
  put('f1', 0, { kind: 'file', title: 'a.js', path: '/x/a.js', plus: 3, minus: 1, fresh: true });
  put('f2', 1, { kind: 'file', title: 'a.js', path: '/x/a.js', plus: 2 });
  put('f3', 2, { kind: 'file', title: 'b.js', path: '/x/b.js', plus: 9, undone: true });
  put('c1', 3, { title: 'npm test', out: '# pass 30\n# fail 4', state: 'failed' });
  put('c2', 4, { title: 'npm test', out: '# pass 34\n# fail 0' });
  let g = put('c3', 5, { title: 'git commit -m "Done"', out: '[main abcdef1] Done' });
  assert.deepEqual([t.view(g).files.map(f => f.t), t.view(g).commits], [['a.js'], undefined]);
  assert.deepEqual(t.view(g).last.at(-2).c, { pass: 34, fail: 0 });
  [g] = t.message({ n: 2, from: 'ann', text: 'Done' });
  const v = JSON.parse(JSON.stringify(t.view(g)));
  assert.deepEqual(v.files, [{ id: 'f2', t: 'a.js', plus: 5, minus: 1, fresh: true }]);
  assert.deepEqual(v.checks, [{ id: 'c2', by: 'npm test', pass: 34, fail: 0 }]);
  assert.deepEqual(v.commits, [{ id: 'c3', on: 'main', at: 'abcdef1', t: 'Done' }]);
  assert.deepEqual(v.sum, { file: 1, run: 1, check: 34 });
  assert.equal(t.total().sum.check, 34);
});
test('a file says what it is and how it begins', () => {
  const of = (id, s) => gist(id, Buffer.from(s));
  assert.deepEqual(
    of(
      'a.html',
      '<html><head><title>Book a ride &amp; go</title><style>x{}</style></head><body><h1>Hi</h1><script>bad()</script><p>Where to?</p></body>',
    ),
    { kind: 'Web page', title: 'Book a ride & go', say: 'Hi Where to?' },
  );
  assert.deepEqual(of('a.md', '# Fare rules\n\n- **Airport** adds 4.50\n- Night adds 10 %\n'), {
    kind: 'Notes',
    title: 'Fare rules',
    say: 'Airport adds 4.50 Night adds 10 %',
  });
  assert.deepEqual(of('a.csv', 'name,car,"seats, all"\nAnn,Volvo,4\nBo,Kia,4\n'), {
    kind: 'Table',
    count: '2 rows',
    say: 'name, car, seats, all',
  });
  assert.deepEqual(of('a.js', 'const a = 1;\n\nexport { a };\n'), {
    kind: 'JavaScript',
    count: '3 lines',
    code: 'const a = 1;\nexport { a };',
  });
  assert.deepEqual(of('a.pdf', '%PDF-1.7 x'), { kind: 'PDF' });
  assert.deepEqual(of('a.txt', ''), { kind: 'Text' });
  assert.ok(of('a.md', 'x'.repeat(9000)).say.length < 230);
});
