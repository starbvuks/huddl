// The code view's side of the server, on real folders with real Git.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Ide, globs } from '../src/ide.mjs';
import { problemsIn } from '../src/problems.mjs';

const T = {},
  WIN = process.platform === 'win32';
async function made(t, { repo = true } = {}) {
  const box = await realpath(await mkdtemp(path.join(tmpdir(), 'ide-'))),
    dir = path.join(box, 'app'),
    at = p => path.join(dir, p),
    git = (...a) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.t', '-c', 'core.autocrlf=false', ...a], {
        cwd: dir,
        stdio: 'pipe',
      }).toString();
  t.after(() => rm(box, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  await mkdir(at('src/deep'), { recursive: true });
  await writeFile(at('src/a.js'), 'const Apple = 1;\nconst pear = 2;\n');
  await writeFile(at('src/deep/b.ts'), 'let apple;\n');
  await writeFile(at('README.md'), 'An apple a day\n');
  await writeFile(at('.gitignore'), 'out\n.env\n');
  await writeFile(path.join(box, 'outside.txt'), 'apple outside');
  if (repo) {
    git('init', '-q');
    git('add', '-A');
    git('commit', '-qm', 'x');
  }
  const told = [],
    acts = [],
    ide = new Ide({
      places: () => [{ id: '', dir }],
      acts: () => acts,
      told: (_, _p, text) => told.push(text),
      data: path.join(box, 'data'),
    });
  return { box, dir, at, git, ide, told, acts };
}

test('files are listed, renamed, put aside and brought back, and never outside the project', async t => {
  const { box, at, ide, told } = await made(t),
    one = await ide.tree(T, '');
  assert.deepEqual(one.files.toSorted(), ['.gitignore', 'README.md', 'src/a.js', 'src/deep/b.ts']);
  assert.equal(await ide.tree(T, '', one.stamp), null, 'nothing is sent when nothing changed');
  assert.deepEqual(await ide.rename(T, { path: 'src/a.js', to: 'src/new/c.js' }), { path: 'src/new/c.js' });
  assert.ok((await ide.tree(T, '')).files.includes('src/new/c.js'));
  assert.ok(!(await ide.tree(T, '')).files.includes('src/a.js'));
  await assert.rejects(ide.rename(T, { path: 'README.md', to: 'src/new/c.js' }), /already/);
  await assert.rejects(ide.rename(T, { path: 'src', to: 'src/in/it' }), /itself/);
  for (const to of ['../x', '/', '', 'a/../../b', '.git/hooks/x'])
    await assert.rejects(ide.rename(T, { path: 'README.md', to }), /name does not work|not in this project/, to);
  for (const p of ['../outside.txt', path.join(box, 'outside.txt'), '.git/config', '.', ''])
    await assert.rejects(ide.remove(T, { path: p }), /not in this project|Say which/, p);
  const { id } = await ide.remove(T, { path: 'src/new' });
  assert.equal(await stat(at('src/new')).catch(() => null), null);
  await ide.restore(T, { id });
  assert.match(await readFile(at('src/new/c.js'), 'utf8'), /Apple/);
  await assert.rejects(ide.restore(T, { id }), /any more/);
  await assert.rejects(ide.restore(T, { id: '../../x' }), /any more/);
  assert.equal(told.length, 3);
  assert.throws(() => ide.place(T, 'nope'), /brought in/);
  if (!WIN) {
    await symlink(box, at('away'));
    await assert.rejects(ide.file(T, '', 'away/outside.txt'), /leads out/);
    await assert.rejects(ide.rename(T, { path: 'README.md', to: 'away/x.md' }), /leads out/);
    await assert.rejects(ide.remove(T, { path: 'away/outside.txt' }), /leads out/);
    assert.equal(await readFile(path.join(box, 'outside.txt'), 'utf8'), 'apple outside');
  }
});
test('what looks like a secret opens only on purpose and is never found by a search', async t => {
  const { at, ide } = await made(t);
  await writeFile(at('.env'), 'KEY=apple123456');
  await writeFile(at('server.pem'), 'apple');
  assert.deepEqual(await ide.file(T, '', '.env'), { path: '.env', secret: true });
  assert.equal((await ide.file(T, '', '.env', { sure: true })).text, 'KEY=apple123456');
  const got = await ide.search(T, { q: 'apple' });
  assert.ok(!got.files.some(f => /env|pem/.test(f.path)), JSON.stringify(got));
});
test('searching in files: letters, whole words, patterns, some files only, and in a folder without Git', async t => {
  const { at, ide } = await made(t),
    names = async o => (await ide.search(T, o)).files.map(f => f.path).toSorted();
  await writeFile(at('src/fresh.js'), 'pineapple\n');
  await mkdir(at('out'));
  await writeFile(at('out/x.js'), 'apple');
  assert.deepEqual(await names({ q: 'apple' }), ['README.md', 'src/a.js', 'src/deep/b.ts', 'src/fresh.js']);
  assert.deepEqual(await names({ q: 'Apple', exact: true }), ['src/a.js']);
  assert.deepEqual(await names({ q: 'apple', word: true, exact: true }), ['README.md', 'src/deep/b.ts']);
  assert.deepEqual(await names({ q: 'p[a-z]+r', re: true }), ['src/a.js']);
  assert.deepEqual(await names({ q: 'apple', where: '*.ts, README.md' }), ['README.md', 'src/deep/b.ts']);
  assert.deepEqual(await names({ q: 'apple', where: 'src, !deep' }), ['src/a.js', 'src/fresh.js']);
  assert.deepEqual((await ide.search(T, { q: 'pear' })).files, [{ path: 'src/a.js', lines: [[2, 'const pear = 2;']] }]);
  await assert.rejects(ide.search(T, { q: '(', re: true }), /pattern/);
  assert.deepEqual(await names({ q: '--help' }), []);
  assert.deepEqual(globs('../x'), []);
  const plain = await made(t, { repo: false });
  assert.deepEqual((await plain.ide.search(T, { q: 'apple' })).files.map(f => f.path).toSorted(), [
    'README.md',
    'src/a.js',
    'src/deep/b.ts',
  ]);
});
test('what changed since you looked: exact, over commits too, and nothing is written into the project', async t => {
  const { at, git, ide } = await made(t);
  assert.equal((await ide.since(T, '')).at, null);
  await writeFile(at('src/a.js'), 'mine already\n');
  await writeFile(at('loose.txt'), 'was here\n');
  const objects = async () => (await readdir(at('.git/objects'))).toSorted().join(),
    was = await objects(),
    index = await readFile(at('.git/index'));
  assert.ok((await ide.look(T, '')).at);
  assert.deepEqual((await ide.since(T, '')).files, [], 'what was changed before you looked is not new');
  assert.equal(await objects(), was);
  assert.deepEqual(await readFile(at('.git/index')), index);
  await writeFile(at('src/a.js'), 'mine already\ntheirs\n');
  await writeFile(at('new.txt'), 'n\n');
  await rm(at('README.md'));
  git('add', '-A');
  git('commit', '-qm', 'they committed');
  await writeFile(at('loose.txt'), 'was here\nmore\n');
  assert.deepEqual(
    (await ide.since(T, '')).files.map(f => [f.path, f.kind, f.add, f.del]),
    [
      ['loose.txt', 'M', 1, 0],
      ['new.txt', 'A', 1, 0],
      ['README.md', 'D', 0, 1],
      ['src/a.js', 'M', 1, 0],
    ].toSorted((a, b) => a[0].localeCompare(b[0])),
  );
  assert.equal((await ide.was(T, '', 'src/a.js')).text, 'mine already\n');
  assert.equal((await ide.was(T, '', 'loose.txt')).text, 'was here\n');
  assert.equal((await ide.was(T, '', 'new.txt')).text, '');
  await ide.look(T, '');
  assert.deepEqual((await ide.since(T, '')).files, []);
  const plain = await made(t, { repo: false });
  assert.equal((await plain.ide.look(T, '')).at, null);
});
test('the newest run of each check counts, with the places it names', async t => {
  const { dir, ide, acts } = await made(t),
    run = (id, at, out, state = 'done') =>
      acts.push({
        by: 's',
        name: 'Codex',
        a: { id, kind: 'run', state, title: 'npm test', folder: dir, at: `2026-01-01T0${at}:00:00Z`, out },
      });
  run(
    '1',
    1,
    `not ok 1 - adds up\n  Error: 3 is not 4\n      at Test (file://${dir}/src/a.js:2:7)\n# pass 1\n# fail 1`,
    'failed',
  );
  let [c] = await ide.checks(T);
  assert.deepEqual([c.ok, c.pass, c.fail, c.problems[0].path, c.problems[0].line], [false, 1, 1, 'src/a.js', 2]);
  run('2', 2, '# pass 2\n# fail 0');
  [c] = await ide.checks(T);
  assert.deepEqual([c.id, c.ok, c.problems.length], ['2', true, 0]);
  assert.equal((await ide.checks(T)).length, 1);
});
test('problems are read the way each tool writes them', () => {
  const one = (out, root) => problemsIn(out, root).map(p => [p.path, p.line, p.col, p.level, p.text]);
  assert.deepEqual(one("src/a.ts(12,3): error TS2322: Type 'x' is wrong."), [
    ['src/a.ts', 12, 3, 'error', "TS2322: Type 'x' is wrong."],
  ]);
  assert.deepEqual(one('\x1b[96msrc/a.ts\x1b[0m:\x1b[93m4\x1b[0m:\x1b[93m9\x1b[0m - \x1b[91merror\x1b[0m TS1: No.'), [
    ['src/a.ts', 4, 9, 'error', 'TS1: No.'],
  ]);
  assert.deepEqual(one('/w/app/Sources/A.swift:7:5: warning: unused', '/w/app'), [
    ['Sources/A.swift', 7, 5, 'warning', 'unused'],
  ]);
  assert.deepEqual(one('./pkg/x.go:3:2: undefined: y'), [['pkg/x.go', 3, 2, 'error', 'undefined: y']]);
  assert.deepEqual(one('error[E0308]: mismatched types\n  --> src/main.rs:5:18\n   |'), [
    ['src/main.rs', 5, 18, 'error', 'error[E0308]: mismatched types'],
  ]);
  assert.deepEqual(
    one(
      '/w/app/src/b.js\n  3:10  error  "x" is not defined  no-undef\n  4:1  warning  Too long\n\n2 problems',
      '/w/app',
    ),
    [
      ['src/b.js', 3, 10, 'error', '"x" is not defined'],
      ['src/b.js', 4, 1, 'warning', 'Too long'],
    ],
  );
  assert.deepEqual(
    one(
      'Traceback (most recent call last):\n  File "/w/app/m.py", line 9, in <module>\n    go()\n  File "/usr/lib/python3/json.py", line 1, in go\n    x\nValueError: bad',
      '/w/app',
    ),
    [['m.py', 9, 0, 'error', 'ValueError: bad']],
  );
  assert.deepEqual(
    one(
      'TypeError: x is not a function\n    at go (/w/app/node_modules/q/i.js:1:1)\n    at run (/w/app/src/c.js:8:2)\n    at node:internal/x:1:1',
      '/w/app',
    ),
    [['src/c.js', 8, 2, 'error', 'TypeError: x is not a function']],
  );
  assert.deepEqual(one('Listening on http://127.0.0.1:3000/index.html\n12:30:11 built in 3.2s\nall good'), []);
});
