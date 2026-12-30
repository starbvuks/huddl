import test from 'node:test';
import assert from 'node:assert/strict';
import { Build, bunched, homed } from '../src/build.mjs';
import { hands, parse } from '../src/intake.mjs';

const x = (title, small, after = [], of = '') => ({ title, words: title, small, of, after });
test('small things go to one pair of hands, large ones to people of their own', () => {
  assert.deepEqual(
    hands([x('a', true), x('b', true), x('c', true)]).map(y => [y.title, y.after]),
    [['a; b; c', []]],
  );
  assert.deepEqual(
    hands([x('a', true), x('Big', false), x('b', true), x('Late', false, [2, 3])]).map(y => [y.title, y.after]),
    [
      ['a; b', []],
      ['Big', []],
      ['Late', [2, 1]],
    ],
  );
  assert.deepEqual(
    hands([x('a', true), x('Big', false), x('b', true, [2])]).map(y => [y.title, y.after]),
    [
      ['a', []],
      ['Big', []],
      ['b', [2]],
    ],
    'what waits for something large is not pulled in front of it',
  );
  assert.deepEqual(
    hands([x('a', true, [], 'j1'), x('b', true)]).map(y => y.title),
    ['a', 'b'],
    'a word to work that is going on stays with that work',
  );
  assert.equal(hands(Array.from({ length: 8 }, (_, i) => x(`t${i}`, true))).length, 2);
  assert.deepEqual(
    hands([x('one', true, [], ''), x('two', true, [1])]).map(y => [y.title, y.after]),
    [['one; two', []]],
  );
});
test('a sorter that says nothing about size keeps things apart', () => {
  const out = parse(
    JSON.stringify({
      kind: 'work',
      things: [
        { title: 'A', words: 'a' },
        { title: 'B', words: 'b' },
      ],
    }),
  );
  assert.deepEqual(
    out.things.map(y => [y.title, !!y.small]),
    [
      ['A', false],
      ['B', false],
    ],
  );
  assert.equal(
    parse(
      JSON.stringify({
        kind: 'work',
        things: [
          { title: 'A', words: 'a', size: 'small' },
          { title: 'B', words: 'b', size: 'small' },
        ],
      }),
    ).things.length,
    1,
  );
});
test('a check runs in the copy it checks, whichever copy it was written down in', () => {
  const all = ['/w/shop', '/w/copies/shop--desk-1', '/w/shop-old'],
    c =
      "swift test --package-path Kit --scratch-path /w/shop/Kit/.build -j 4 --filter 'A|B' && cat /w/shop-old2/x /w/shop/y";
  assert.equal(
    homed(c, '/w/copies/shop--desk-1', all),
    "swift test --package-path Kit --scratch-path /w/copies/shop--desk-1/Kit/.build --filter 'A|B' && cat /w/shop-old2/x /w/copies/shop--desk-1/y",
  );
  assert.equal(
    homed('node /w/shop/in/one/t.mjs', '/w/shop/in/one', ['/w/shop', '/w/shop/in/one']),
    'node /w/shop/in/one/t.mjs',
  );
  assert.equal(homed('make -j 4', '/a', ['/a', '/b']), 'make -j 4');
});
test('a few builds at once, the rest wait their turn, quick checks do not', async () => {
  let on = 0,
    most = 0,
    quick = 0;
  const b = new Build({
    dir: '/nowhere',
    run: async (_t, _by, q) => {
      if (q.command === 'node x') {
        quick++;
        return { ok: true };
      }
      most = Math.max(most, ++on);
      await new Promise(r => setTimeout(r, 15));
      on--;
      return { ok: true };
    },
  });
  await Promise.all([
    ...Array.from({ length: 8 }, (_, i) => b.try(null, null, `swift test --filter T${i}`, `/nowhere/${i}`, '')),
    b.try(null, null, 'node x', '/nowhere', ''),
  ]);
  assert.equal(most, 3);
  assert.equal(quick, 1);
  assert.equal(b.active, 0);
  assert.equal(b.building, 0);
});
test('two builds in one folder never wait for each other, and what somebody waits for goes first', async () => {
  const log = [],
    on = new Set();
  const b = new Build({
    dir: '/nowhere',
    run: async (_t, _by, q) => {
      assert.ok(!on.has(q.cwd), 'one at a time in a folder');
      on.add(q.cwd);
      log.push(q.cwd);
      await new Promise(r => setTimeout(r, 120));
      on.delete(q.cwd);
      return { ok: true };
    },
  });
  await Promise.all([
    ...['/a', '/b', '/c', '/a', '/d'].map((d, i) => b.try(null, null, `swift test --filter L${i}`, d, '', true)),
    b.try(null, null, 'swift test --filter Now', '/e', ''),
  ]);
  assert.equal(log.length, 6);
  assert.ok(log.indexOf('/e') <= 3, log.join());
  assert.equal(b.busy.size, 0);
});
test('plain runs of the same package are one run, everything else stays as it is', () => {
  const all = [
      "swift test --package-path Kit --scratch-path /w/Kit/.build --disable-sandbox -j 4 --filter 'A|B'",
      'swift test --package-path Kit --disable-sandbox --no-parallel --filter C',
      'IDLE=1 swift test --package-path Kit --disable-sandbox --filter D',
      'swift test --package-path Kit --filter E && echo ok',
      'swift test --package-path Kit --disable-sandbox --filter "$X"',
      'swift test --package-path Kit --disable-sandbox',
      'node x.mjs',
      'swift test --package-path Kit --disable-sandbox --filter C',
    ],
    got = bunched(all);
  assert.deepEqual(got[0], {
    command: "swift test --package-path Kit --disable-sandbox --no-parallel --filter 'A|B' --filter C",
    from: [all[0], all[1], all[7]],
  });
  assert.deepEqual(
    got
      .slice(1)
      .map(x => x.command)
      .sort(),
    [all[2], all[3], all[4], all[5], all[6]].sort(),
  );
  for (const x of got.slice(1)) assert.deepEqual(x.from, [x.command]);
});
