// Where a project is and what runs from it, found without asking anybody.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { servers, whereabouts } from '../src/project.mjs';

const dir = () => realpathSync(mkdtempSync(path.join(tmpdir(), 'huddl-place-')));
const git = (at, ...a) => execFileSync('git', ['-C', at, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a]);

test('the branch, the repository and every copy of a project', async t => {
  const at = dir(),
    copy = `${at}-copy`;
  t.after(() => {
    for (const d of [at, copy]) rmSync(d, { recursive: true, force: true });
  });
  git(at, 'init', '-q', '-b', 'main');
  writeFileSync(path.join(at, 'a'), 'a');
  git(at, 'add', '.');
  git(at, 'commit', '-qm', 'x');
  git(at, 'remote', 'add', 'origin', 'git@github.com:example/shop.git');
  git(at, 'worktree', 'add', '-q', copy, '-b', 'feat/basket');
  const w = await whereabouts(at);
  assert.equal(w.branch, 'main');
  assert.equal(w.repo, 'example/shop');
  assert.deepEqual(
    w.trees.map(x => x.branch),
    ['main', 'feat/basket'],
  );
});

test('a folder without Git has no branch and no repository', async t => {
  const at = dir();
  t.after(() => rmSync(at, { recursive: true, force: true }));
  assert.deepEqual(await whereabouts(at), { branch: '', repo: null, trees: [] });
});

test('what answers from a folder is found, a page by its title', { skip: process.platform === 'win32' }, async t => {
  const at = dir(),
    run = say =>
      new Promise(ok => {
        const c = spawn(
          process.execPath,
          [
            '-e',
            `require('http').createServer((q,r)=>{r.setHeader('content-type',${JSON.stringify(say.type)});r.end(${JSON.stringify(say.body)})}).listen(0,'127.0.0.1',function(){console.log(this.address().port)})`,
          ],
          { cwd: at },
        );
        t.after(() => c.kill());
        c.stdout.once('data', d => ok(+d));
      });
  t.after(() => rmSync(at, { recursive: true, force: true }));
  const [page, plain] = await Promise.all([
    run({ type: 'text/html', body: '<title>The shop</title>' }),
    run({ type: 'application/json', body: '{}' }),
  ]);
  const l = await servers([at]);
  assert.deepEqual(
    l.map(x => [x.port, x.title, x.dir]),
    [
      [page, 'The shop', at],
      [plain, null, at],
    ],
  );
  assert.deepEqual(await servers([at], [], [page, plain]), []);
});
