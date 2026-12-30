// The thinking of the code view: finding, the tree, panes and tabs, and two people in one file.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aim,
  cleanName,
  closeTab,
  diffLines,
  dockOf,
  docksOf,
  fileTab,
  findFiles,
  fresh,
  hitsIn,
  landing,
  moveTab,
  moveTool,
  openTab,
  pattern,
  pinTab,
  plant,
  readTab,
  rowsOf,
  secretish,
  sift,
  splitTab,
  sweep,
  weave,
  whole,
} from '../public/ide-core.js';

test('names: what may be one, what looks like a secret, and a place in a file', () => {
  assert.equal(cleanName(' ./src//a.js '), 'src/a.js');
  assert.equal(cleanName('new folder/b'), 'new folder/b');
  for (const s of ['..', 'a/../b', '', '/', 'a/\0b']) assert.equal(cleanName(s), '', JSON.stringify(s));
  for (const s of ['.env', 'app/.env.local', 'server.key', 'config/credentials.json', '.ssh/id_rsa', 'secrets.yaml'])
    assert.ok(secretish(s), s);
  for (const s of ['.env.example', 'environment.js', 'src/keys.js', 'secret-garden.md', 'tokens.css'])
    assert.ok(!secretish(s), s);
  assert.deepEqual(aim('app.js:12:3'), { name: 'app.js', line: 12, col: 3 });
  assert.deepEqual(aim(':40'), { name: '', line: 40, col: 0 });
  assert.deepEqual(aim('app.js:'), { name: 'app.js', line: 0, col: 0 });
});
test('a file is found by its name first, then by letters in order, and among twenty thousand at once', () => {
  const l = [
      'src/app.js',
      'src/application/index.js',
      'public/app.css',
      'docs/apple.md',
      'src/core.js',
      'test/app.test.mjs',
    ],
    q = s => findFiles(l, s).map(f => f.path);
  assert.equal(q('app.js')[0], 'src/app.js');
  assert.equal(q('app')[0].split('/').pop().startsWith('app.'), true);
  assert.equal(q('scj')[0], 'src/core.js');
  assert.deepEqual(q('zzz'), []);
  assert.deepEqual(findFiles(['a/x.js'], 'x')[0].at, [2]);
  assert.equal(findFiles(l, '', 5, ['src/core.js'])[0].path, 'src/core.js');
  const many = Array.from({ length: 20_000 }, (_, i) => `packages/p${i % 90}/src/part${i % 13}/module-${i}.ts`);
  const t = performance.now();
  assert.equal(findFiles(many, 'module-19999')[0].path, many[19_999]);
  assert.ok(performance.now() - t < 400);
});
test('the tree: folders first, numbers in order, single folders on one row, closed ones cost nothing', () => {
  const root = plant(['b.js', 'a/x/y/one.js', 'a/x/y/two.js', 'c/10.js', 'c/9.js']);
  assert.deepEqual(
    rowsOf(root, new Set()).map(r => r.name),
    ['a/x/y', 'c', 'b.js'],
  );
  assert.deepEqual(
    rowsOf(root, new Set(['a/x/y', 'c'])).map(r => [r.path, r.deep]),
    [
      ['a/x/y', 0],
      ['a/x/y/one.js', 1],
      ['a/x/y/two.js', 1],
      ['c', 0],
      ['c/9.js', 1],
      ['c/10.js', 1],
      ['b.js', 0],
    ],
  );
  assert.equal(rowsOf(root, new Set(), true).length, 7);
  assert.deepEqual(sift(['src/a.js', 'src/b.css'], 'SRC css'), ['src/b.css']);
});
test('patterns colour the same words the server finds', () => {
  assert.deepEqual(hitsIn('a.b axb', pattern({ q: 'a.b' })), [[0, 3]]);
  assert.deepEqual(hitsIn('a.b axb', pattern({ q: 'a.b', re: true })), [
    [0, 3],
    [4, 7],
  ]);
  assert.deepEqual(hitsIn('Cat cat concat', pattern({ q: 'cat', word: true, exact: true })), [[4, 7]]);
  assert.equal(pattern({ q: '(', re: true }), null);
  assert.deepEqual(hitsIn('aaa', pattern({ q: 'x*', re: true })), []);
});
test('tabs open, take the place of a peek, move, split and close without leaving anything behind', () => {
  let s = fresh();
  const a = fileTab('', 'src/a.js'),
    b = fileTab('j1', 'b:c.js');
  assert.deepEqual(readTab(b), { kind: 'file', place: 'j1', path: 'b:c.js' });
  assert.equal(readTab('who:x-y').who, 'x-y');
  s = openTab(s, a, { peek: true });
  s = openTab(s, b, { peek: true });
  assert.deepEqual(
    s.groups.g1.tabs.map(t => t.id),
    ['all', b],
  );
  s = pinTab(s, b);
  s = openTab(s, a, { peek: true });
  assert.deepEqual(
    s.groups.g1.tabs.map(t => [t.id, !!t.peek]),
    [
      ['all', false],
      [b, false],
      [a, true],
    ],
  );
  s = openTab(s, a);
  assert.ok(!s.groups.g1.tabs.some(t => t.peek));
  s = splitTab(s, 'g1', a, 'right');
  assert.equal(s.on, 'g2');
  assert.deepEqual(s.groups.g2.tabs, [{ id: a }]);
  assert.deepEqual(
    s.groups.g1.tabs.map(t => t.id),
    ['all', b],
  );
  s = moveTab(s, 'g1', b, 'g2', 0);
  assert.deepEqual(
    s.groups.g2.tabs.map(t => t.id),
    [b, a],
  );
  s = moveTab(s, 'g2', b, 'g2', 2);
  assert.deepEqual(
    s.groups.g2.tabs.map(t => t.id),
    [a, b],
  );
  s = closeTab(s, 'g1', 'all');
  assert.deepEqual(Object.keys(s.groups), ['g2']);
  assert.deepEqual(s.tree, { id: 'g2' });
  assert.equal(splitTab(s, 'g2', a, 'left', { copy: true }).groups.g2.tabs.length, 2);
  s = sweep(s, id => id === a);
  assert.deepEqual(s.groups.g2.tabs, [{ id: a }]);
  assert.deepEqual(closeTab(s, 'g2', a), fresh());
});
test('what was kept comes back whole, whatever happened to it', () => {
  assert.deepEqual(whole(null), fresh());
  assert.deepEqual(whole({ tree: { id: 'g9' }, groups: {} }), fresh());
  const s = whole({
    tree: { dir: 'row', kids: [{ id: 'g1' }, { id: 'g2' }, { id: 'g3' }], size: [1, 1, 1] },
    on: 'g3',
    groups: { g1: { tabs: [{ id: 'all' }, { id: 'all' }, { id: 7 }, { id: 'evil' }], on: 'x' }, g2: { tabs: [] } },
  });
  assert.deepEqual(s, { tree: { id: 'g1' }, on: 'g1', groups: { g1: { tabs: [{ id: 'all' }], on: 'all' } } });
});
test('a tab you drag lands beside a pane or in it', () => {
  let s = openTab(fresh(), fileTab('', 'a'));
  const least = { w: 200, h: 120 };
  assert.equal(landing(s, 'g1', 'all', 790, 300, 800, 600, least).how, 'right');
  assert.equal(landing(s, 'g1', 'all', 400, 300, 800, 600, least), null);
  s = splitTab(s, 'g1', 'all', 'right');
  assert.deepEqual((({ how, on }) => [how, on])(landing(s, 'g2', 'all', 200, 300, 800, 600, least)), ['in', 'g1']);
  assert.equal(landing(s, 'g2', 'all', 600, 300, 800, 600, least), null);
});
test('the tools are always somewhere, once', () => {
  let d = docksOf(null);
  assert.equal(dockOf(d, 'terminal'), 'low');
  d = moveTool(d, 'checks', 'low', 0);
  assert.deepEqual(d.low.tools, ['checks', 'terminal']);
  assert.equal(d.low.open, true);
  d = moveTool(d, 'files', 'far');
  assert.equal(d.main.on, 'find');
  const kept = docksOf(JSON.parse(JSON.stringify(d)));
  assert.deepEqual(kept, d);
  assert.equal(dockOf(docksOf({ main: { tools: ['files', 'files', 'x'] } }), 'changes'), 'main');
});
test('two people in one file: apart both stand, on the same lines someone has to choose', () => {
  const base = 'a\nb\nc\nd\ne\nf\n';
  assert.equal(weave(base, 'a\nB\nc\nd\ne\nf\n', 'a\nb\nc\nd\nE\nf\nnew\n'), 'a\nB\nc\nd\nE\nf\nnew\n');
  assert.equal(weave(base, 'x\na\nb\nc\nd\ne\nf\n', 'a\nb\nc\nd\nf\n'), 'x\na\nb\nc\nd\nf\n');
  assert.equal(weave(base, 'a\n1\nc\nd\ne\nf\n', 'a\n2\nc\nd\ne\nf\n'), null);
  assert.equal(weave(base, 'a\nb\nC\nd\ne\nf\n', 'a\nB\nc\nd\ne\nf\n'), null, 'right next to each other');
  assert.equal(weave(base, base, 'z'), 'z');
  assert.equal(weave(base, 'm', base), 'm');
  // Whatever two people change, what comes out has every line of both, or nothing.
  const lines = n => Array.from({ length: n }, (_, i) => `line ${i}`);
  let r = 7;
  const rnd = n => (r = (r * 48271) % 2147483647) % n;
  for (let k = 0; k < 200; k++) {
    const o = lines(40),
      one = () => {
        const l = [...o],
          i = rnd(40);
        if (rnd(2)) l.splice(i, rnd(3), `edit ${k} ${rnd(1e6)}`);
        else l[i] = `turn ${k} ${rnd(1e6)}`;
        return l;
      },
      a = one(),
      b = one(),
      w = weave(o.join('\n'), a.join('\n'), b.join('\n'));
    if (w === null) continue;
    for (const l of [...a, ...b]) if (!l.startsWith('line')) assert.ok(w.split('\n').includes(l));
    const gone = o.filter(l => !a.includes(l) || !b.includes(l));
    for (const l of o) assert.equal(w.split('\n').includes(l), !gone.includes(l));
  }
  const big = lines(10_000),
    t = performance.now();
  assert.equal(diffLines(big, big.with(5000, 'x')).length, 1);
  assert.ok(performance.now() - t < 200);
});

test('a pane shows people in one tab, whoever you follow, and files beside it', () => {
  let s = fresh();
  s = openTab(s, 'who:claude');
  s = openTab(s, 'f::a.js');
  s = openTab(s, 'who:codex');
  assert.deepEqual(
    s.groups.g1.tabs.map(t => t.id),
    ['who:codex', 'f::a.js'],
  );
  assert.equal(s.groups.g1.on, 'who:codex');
  const kept = {
    tree: { id: 'g1' },
    on: 'g1',
    groups: { g1: { on: 'who:grok', tabs: ['all', 'who:claude', 'f::a.js', 'who:grok'].map(id => ({ id })) } },
  };
  assert.deepEqual(
    whole(kept).groups.g1.tabs.map(t => t.id),
    ['f::a.js', 'who:grok'],
    'what was kept from before is tidied too',
  );
});
