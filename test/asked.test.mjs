// What the user asked for, what became of it, and from a line of code back to their words.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { asked, filesOf, takeBack } from '../src/asked.mjs';
import { why } from '../src/why.mjs';

const said = (n, text) => ({ n, from: 'user', text, at: `2026-12-01T0${n}:00:00Z` }),
  job = (id, n, state, more = {}) => ({
    id,
    n,
    title: `Job ${id}`,
    state,
    by: 'a',
    made: `2026-12-01T0${n}:10:00Z`,
    ...more,
  });

test('what was asked for', async t => {
  await t.test('each thing they asked for has the state of what came of it, the newest first', () => {
    const messages = [
        said(1, 'A shop'),
        said(2, 'yes'),
        said(3, 'A cart'),
        said(4, 'Dark mode'),
        said(5, 'Search'),
        { n: 6, from: 'a', text: 'Done' },
      ],
      jobs = [
        job('a1', 1, 'done', { landed: '2026-12-01T02:00:00Z' }),
        job('a2', 1, 'done', { landed: '2026-12-01T03:00:00Z' }),
        job('b1', 3, 'doing'),
        job('b2', 3, 'done', { landed: '2026-12-01T03:30:00Z' }),
        job('c1', 4, 'open'),
        job('d1', 5, 'done', { landed: '2026-12-01T05:30:00Z' }),
        job('x1', 5, 'dropped'),
        job('x2', 5, 'done', { look: 'all' }),
      ],
      l = asked({
        messages,
        jobs,
        here: 't',
        proofs: [
          { id: 'd1', state: 'broken', breaks: [{ title: 'New header' }] },
          { id: 'a1', state: 'works' },
        ],
      });
    assert.deepEqual(
      l.map(a => [a.n, a.state, a.jobs.length]),
      [
        [5, 'broken', 1],
        [4, 'waiting', 1],
        [3, 'doing', 2],
        [1, 'there', 2],
      ],
    );
    assert.equal(l[0].jobs[0].since, 'New header');
    assert.equal(l[3].when, '2026-12-01T03:00:00Z');
    assert.ok(l[3].jobs[0].holds);
  });
  await t.test('a piece nobody had thought of stands with everything they said that it rests on', () => {
    const l = asked({
      messages: [said(1, 'A shop'), said(2, 'It must be quick')],
      jobs: [job('a1', 2, 'doing', { ahead: { said: [1, 2], missing: 'Nothing measures it yet' } })],
      here: 't',
    });
    assert.deepEqual(
      l.map(a => a.n),
      [2, 1],
    );
    assert.equal(l[1].jobs[0].missing, 'Nothing measures it yet');
  });
  await t.test('what was only talked about is told apart, until they have it made', () => {
    const messages = [said(1, 'The menu could have pictures of every coffee'), said(2, 'go on')];
    assert.deepEqual(
      asked({ messages, jobs: [], here: 't' }).map(a => [a.n, a.state]),
      [[1, 'talk']],
    );
    const jobs = [
      { id: 'z', state: 'open', added: true, made: messages[0].at, words: '#1: The menu could have pictures' },
    ];
    assert.deepEqual(
      asked({ messages, jobs, here: 't' }).map(a => [a.n, a.state]),
      [[1, 'waiting']],
    );
  });
  await t.test('taking something back names its words and its commits', () => {
    const [a] = asked({
      messages: [said(1, 'A shop')],
      jobs: [job('a1', 1, 'done', { commit: 'abc1234' })],
      here: 't',
    });
    assert.match(takeBack(a), /#1: A shop[\s\S]*"Job a1" \(commit abc1234\)/);
    const again = state =>
      asked({
        messages: [said(1, 'A shop'), said(2, 'A cart')],
        jobs: [
          job('a1', 1, 'done'),
          job('b1', 2, 'done'),
          { id: 'z', state, added: true, made: a.at, words: takeBack(a) },
        ],
        here: 't',
      }).map(x => x.state);
    assert.deepEqual(again('doing'), ['there', 'leaving']);
    assert.deepEqual(again('done'), ['there', 'gone']);
  });

  const dir = mkdtempSync(path.join(tmpdir(), 'huddl-why-')),
    run = (...a) =>
      execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(),
    git = async a => run(...a),
    put = (f, text) => writeFileSync(path.join(dir, f), text),
    commit = title => {
      run('add', '-A');
      run('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', title);
      return run('rev-parse', '--short', 'HEAD');
    };
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  run('init', '-qb', 'main');
  put('shop.js', 'old\n');
  const start = commit('From before');
  // One brings a cart while another, who merges that in first, adds a search.
  run('checkout', '-qb', 'cart');
  put('shop.js', 'old\ncart\n');
  const cart = commit('Add the cart');
  run('checkout', '-qb', 'search', start);
  put('search.js', 'find\n');
  commit('Add the search');
  run('-c', 'user.name=t', '-c', 'user.email=t@t', 'merge', '-q', '--no-edit', 'cart');
  const search = run('rev-parse', '--short', 'HEAD');
  run('checkout', '-q', 'main');
  run('merge', '-q', '--ff-only', 'search');
  put('shop.js', 'old\ncart\nnew\n');
  const jobs = [
    { id: 'cart', state: 'done', commit: cart, base: start, landed: '2026-12-01T01:00:00Z' },
    { id: 'search', state: 'done', commit: search, base: cart, landed: '2026-12-01T02:00:00Z' },
  ];
  await t.test('a line leads to the work that brought it, however the branches were joined', async () => {
    assert.equal((await why(git, 'shop.js', 2, jobs)).job, 'cart');
    assert.equal((await why(git, 'search.js', 1, jobs)).job, 'search');
  });
  await t.test(
    'a line from before is nobody’s, a new one is not committed yet, and one that is not there is nothing',
    async () => {
      const old = await why(git, 'shop.js', 1, jobs);
      assert.deepEqual([old.job, old.title], ['', 'From before']);
      assert.ok((await why(git, 'shop.js', 3, jobs)).fresh);
      assert.equal(await why(git, 'shop.js', 99, jobs), null);
    },
  );
  await t.test('work from before that was written down is told by when it was written', async () => {
    const past = jobs.map(({ base, ...j }) => ({ ...j, made: '2020-01-01T00:00:00Z' }));
    assert.equal((await why(git, 'shop.js', 2, past)).job, 'cart');
    assert.equal(
      (
        await why(
          git,
          'shop.js',
          2,
          past.map(j => ({ ...j, made: '2099-01-01T00:00:00Z' })),
        )
      ).job,
      '',
    );
  });
  await t.test('the files of a piece of work are its own, not what it took in from others', async () => {
    assert.deepEqual(await filesOf(git, jobs, 'search'), [{ path: 'search.js', plus: 1, minus: 0 }]);
    assert.deepEqual(
      await filesOf(
        git,
        jobs.map(({ base, ...j }) => j),
        'search',
      ),
      [{ path: 'search.js', plus: 1, minus: 0 }],
    );
    assert.deepEqual(await filesOf(git, jobs, 'nobody'), []);
  });
});
