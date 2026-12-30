import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import * as project from '../src/project.mjs';
import { Shells } from '../src/shells.mjs';
import { WIN } from '../src/platform.mjs';
const git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
async function place(t, repo = true) {
  const dir = await realpath(await mkdtemp(path.join(tmpdir(), 'huddl-code-')));
  t.after(() => rm(dir, { recursive: true, force: true }));
  if (repo) {
    git(dir, 'init', '-q', '-b', 'main');
    git(dir, 'config', 'user.name', 'A');
    git(dir, 'config', 'user.email', 'a@b.c');
    git(dir, 'config', 'commit.gpgsign', 'false');
  }
  return dir;
}

// Windows allows no quotes in a name.
const ODD = process.platform === 'win32' ? 'été x.txt' : 'été "x".txt';
test('a file is found by its name first, then its path, then its letters', () => {
  const l = ['src/core.js', 'app/core.css', 'app/deep/core.js', 'docs/score.md', 'app/corelib/x.js'];
  assert.equal(project.rank(l, 'core.js')[0], 'src/core.js');
  assert.equal(project.rank(l, 'score')[0], 'docs/score.md');
  assert.deepEqual(project.rank(l, 'deep/co'), ['app/deep/core.js']);
  assert.ok(project.rank(l, 'acss').includes('app/core.css'));
  assert.deepEqual(project.rank(l, 'zzz'), []);
});
test('the code tab tells what changed, shows it, and commits only what was picked', async t => {
  const dir = await place(t);
  await writeFile(path.join(dir, 'a.txt'), 'one\ntwo\n');
  await writeFile(path.join(dir, 'old name.txt'), 'same\nsame\nsame\n');
  let s = await project.state(dir);
  assert.equal(s.branch, 'main');
  assert.equal(s.files.length, 2);
  assert.equal(s.commits.length, 0);
  await project.commit(dir, 'First');
  s = await project.state(dir);
  assert.equal(s.files.length, 0);
  assert.equal(s.commits[0].subject, 'First');
  await writeFile(path.join(dir, 'a.txt'), 'one\nthree\nfour\n');
  await writeFile(path.join(dir, ODD), 'new\n');
  git(dir, 'mv', 'old name.txt', 'new name.txt');
  s = await project.state(dir);
  const by = Object.fromEntries(s.files.map(f => [f.path.normalize('NFC'), f]));
  assert.deepEqual([by['a.txt'].add, by['a.txt'].del], [2, 1]);
  assert.equal(by[ODD.normalize('NFC')].kind, 'A');
  assert.equal(by['new name.txt'].from, 'old name.txt');
  assert.match(await project.patch(dir, { file: 'a.txt' }), /-two\n\+three\n\+four/);
  assert.match(await project.patch(dir, {}), /\+new/);
  assert.equal(await project.patch(dir, { file: '../../etc/passwd' }), '');
  await project.commit(dir, 'Only a', ['a.txt']);
  s = await project.state(dir);
  assert.equal(s.commits[0].subject, 'Only a');
  assert.equal(s.files.length, 2);
  assert.match(await project.patch(dir, { hash: s.commits[0].hash }), /\+three/);
  await assert.rejects(project.patch(dir, { hash: '--output=x' }));
  await project.branch(dir, 'feat/x', true);
  assert.equal((await project.state(dir)).branch, 'feat/x');
  await assert.rejects(project.branch(dir, '--force'));
  await assert.rejects(project.commit(dir, '  '));
  assert.deepEqual(await project.state(await place(t, false)), { repo: false });
});
test('pages in the folder open on an address of their own, and nothing else does', async t => {
  const dir = await place(t),
    out = await place(t, false);
  await mkdir(path.join(dir, 'site'));
  await writeFile(path.join(dir, 'site/index.html'), '<title>Hi</title>');
  await writeFile(path.join(dir, '.env'), 'KEY=1');
  await writeFile(path.join(out, 'x.html'), 'secret');
  await symlink(path.join(out, 'x.html'), path.join(dir, 'link.html'));
  const port = 20000 + Math.floor(Math.random() * 20000),
    s = new project.Showing(port);
  t.after(() => s.server.close());
  await new Promise(r => s.server.once('listening', r));
  const at = s.at(dir),
    get = u => fetch(u).then(async r => [r.status, await r.text()]);
  assert.equal(s.at(dir), at);
  assert.deepEqual(await get(`${at}site/`), [200, '<title>Hi</title>']);
  const framed = await new Promise(ok =>
    http.get(`${at}site/`, { headers: { 'sec-fetch-dest': 'iframe' } }, r => {
      let b = '';
      r.on('data', d => (b += d));
      r.on('end', () => ok(b));
    }),
  );
  assert.match(framed, /<script src="\/\.huddl\/inside\.js"><\/script>/);
  assert.match(framed, /<title>Hi<\/title>/); // in the preview, and only there, a page tells how big it is
  for (const u of [
    `${at}.env`,
    `${at}link.html`,
    `${at}..%2f..%2fetc%2fpasswd`,
    `http://127.0.0.1:${port}/nope/site/index.html`,
  ])
    assert.equal((await get(u))[0], 404, u);
  assert.deepEqual(
    await project.pages(dir),
    ['site/index.html', 'link.html'].sort((a, b) => a.split('/').length - b.split('/').length),
  );
  const web = http.createServer((_q, r) =>
    r.writeHead(200, { 'content-type': 'text/html' }).end('<title>My app</title>'),
  );
  t.after(() => web.close());
  await new Promise(r => web.listen(0, '127.0.0.1', r));
  const p = web.address().port;
  assert.deepEqual(
    (await project.running([], [p, 1])).map(x => [x.port, x.title]),
    [[p, 'My app']],
  );
  assert.deepEqual(await project.running([], [p], [p]), []);
  if (!WIN)
    assert.ok(
      (await project.running([await realpath(process.cwd())])).some(x => x.port === p),
      'found by the folder it runs in',
    );
});
test('a terminal runs a real shell, belongs to one thread, and says when it is over', { timeout: 15_000 }, async t => {
  const said = [],
    s = new Shells({ emit: (_type, d) => said.push(d) });
  t.after(() => s.kill());
  const dir = await place(t, false),
    { id } = await s.open('one', dir, { cols: 80, rows: 10 }),
    until = async f => {
      while (!f()) await new Promise(r => setTimeout(r, 20));
    };
  s.type('one', id, 'echo "it is $((40+2))"\r');
  await until(() =>
    said
      .map(d => d.data ?? '')
      .join('')
      .includes('it is 42'),
  );
  assert.equal(s.list('one')[0].n, said.map(d => d.data ?? '').join('').length);
  assert.deepEqual(s.list('two'), []);
  assert.throws(() => s.type('two', id, 'x'));
  s.size('one', id, { cols: 100, rows: 30 });
  s.type('one', id, 'exit\r');
  await until(() => said.some(d => 'over' in d));
  assert.deepEqual(s.list('one'), []);
});

test('a new branch can be sent, and what it would ask for is known before anything goes out', async t => {
  const top = await realpath(await mkdtemp(path.join(tmpdir(), 'pull-'))),
    home = path.join(top, 'home.git'),
    dir = path.join(top, 'work');
  t.after(() => rm(top, { recursive: true, force: true }));
  const git = (...a) =>
    execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', home]);
  await mkdir(dir);
  execFileSync('git', ['init', '-q', '-b', 'main', dir]);
  await writeFile(path.join(dir, 'a.txt'), 'a');
  git('add', '.');
  git('commit', '-qm', 'First');
  git('remote', 'add', 'origin', home);
  await project.push(dir);
  assert.equal((await project.state(dir)).ahead, 0);
  git('switch', '-qc', 'feat/thing');
  await writeFile(path.join(dir, 'b.txt'), 'b');
  git('add', '.');
  git('commit', '-qm', 'Add the thing');
  assert.equal((await project.state(dir)).ahead, 1, 'a branch nobody has yet still counts what is unsent');
  assert.equal(await project.pull(dir), null, 'not on GitHub: nothing to ask');
  await assert.rejects(project.request(dir, { title: 'x' }), /project on GitHub/);
  await assert.rejects(project.request(dir, {}), /title/);
  await project.push(dir);
  assert.match(execFileSync('git', ['-C', home, 'branch'], { encoding: 'utf8' }), /feat\/thing/);
  assert.equal((await project.state(dir)).ahead, 0);
});
test('a project on GitHub is told apart from anything else', () => {
  for (const u of [
    'https://github.com/a/b.git',
    'git@github.com:a/b.git',
    'ssh://git@github.com/a/b',
    'https://github.com/a/b/\n',
  ])
    assert.equal(project.github(u), 'a/b');
  for (const u of ['https://gitlab.com/a/b', 'https://evil.example/github.com/a/b', '', undefined])
    assert.equal(project.github(u), null);
});

test('how an open request stands: the last run of each check, whether it still fits, and what readers said', () => {
  const pr = { number: 4, url: 'https://github.com/a/b/pull/4', title: 'x' },
    run = (name, status, conclusion, startedAt = '1') => ({
      name,
      workflowName: 'W',
      status,
      conclusion,
      startedAt,
      detailsUrl: `https://x/${name}`,
    });
  assert.deepEqual(
    project.stand({
      ...pr,
      statusCheckRollup: [
        run('test', 'COMPLETED', 'FAILURE'),
        run('test', 'COMPLETED', 'SUCCESS', '2'),
        run('lint', 'IN_PROGRESS', ''),
        { context: 'old style', state: 'ERROR', targetUrl: 'javascript:1' },
        run('skip', 'COMPLETED', 'SKIPPED'),
      ],
      mergeable: 'CONFLICTING',
      reviewDecision: 'CHANGES_REQUESTED',
    }),
    { ...pr, clash: true, review: 'changes', checks: { all: 4, going: 1, bad: [{ name: 'old style', url: '' }] } },
  );
  assert.deepEqual(
    project.stand({ ...pr, statusCheckRollup: null, mergeable: 'MERGEABLE', reviewDecision: '', isDraft: true }),
    { ...pr, draft: true, checks: { all: 0, going: 0, bad: [] } },
  );
});
