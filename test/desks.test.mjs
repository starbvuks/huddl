import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Copies } from '../src/copies.mjs';
import { heavy, long } from '../src/turns.mjs';

const project = async (t, room = 0) => {
  const top = await realpath(await mkdtemp(path.join(tmpdir(), 'desks-'))),
    root = path.join(top, 'shop');
  t.after(() => rm(top, { recursive: true, force: true, maxRetries: 5 }));
  await mkdir(root);
  const git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' }).trim();
  git(root, 'init', '-qb', 'main');
  git(root, 'config', 'user.name', 't');
  git(root, 'config', 'user.email', 't@example.com');
  await writeFile(path.join(root, '.gitignore'), 'node_modules/\n.build/\n');
  await writeFile(path.join(root, 'package.json'), '{}');
  await writeFile(path.join(root, 'a.txt'), 'a\n');
  await mkdir(path.join(root, 'node_modules/x'), { recursive: true });
  await writeFile(path.join(root, 'node_modules/x/i.js'), '1');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'one');
  const copies = new Copies({ home: path.join(top, 'worktrees'), room }),
    change = async (c, f, s) => {
      await writeFile(path.join(c.path, f), s);
      git(c.path, 'add', '-A');
      git(c.path, 'commit', '-qm', 'change');
    };
  return { root, git, copies, change };
};
test('the next job sits down where the last one built, on a branch of its own and with what is in by now', async t => {
  const { root, git, copies, change } = await project(t),
    a = await copies.make(root, 'Add a thing', 'aaaa');
  assert.match(path.basename(a.path), /^shop--desk-1$/);
  await mkdir(path.join(a.path, '.build'));
  await writeFile(path.join(a.path, '.build/out'), 'built');
  await change(a, 'a.txt', 'b\n');
  const b = await copies.make(root, 'Add another', 'bbbb');
  assert.match(b.path, /desk-2$/, 'one that is in use is never given away');
  assert.equal((await copies.bring(a)).ok, true);
  assert.ok(existsSync(a.path));
  assert.equal(git(root, 'branch', '--list', a.branch), '');
  const c = await copies.make(root, 'Fix the third', 'cccc');
  assert.equal(c.path, a.path);
  assert.equal(git(c.path, 'branch', '--show-current'), 'fix/fix-third-cccc');
  assert.equal(await readFile(path.join(c.path, '.build/out'), 'utf8'), 'built');
  assert.equal(git(c.path, 'show', 'HEAD:a.txt'), 'b');
  assert.ok(existsSync(path.join(c.path, 'node_modules/x/i.js')));
  await change(c, 'c.txt', 'c');
  assert.equal((await copies.bring(c)).ok, true);
  assert.equal(await readFile(path.join(root, 'c.txt'), 'utf8'), 'c');
  await writeFile(path.join(b.path, 'loose.txt'), 'x');
  assert.equal(await copies.drop(b), false, 'what nobody saved is never cleared away');
  assert.ok(existsSync(path.join(b.path, 'loose.txt')));
});
test('packages are fetched anew when what they come from changed, and nothing is kept when the disk is short of room', async t => {
  const { root, git, copies, change } = await project(t),
    a = await copies.make(root, 'One', 'aaaa');
  await writeFile(path.join(a.path, 'node_modules/x/i.js'), 'old');
  await change(a, 'a.txt', 'b\n');
  await copies.bring(a);
  await writeFile(path.join(root, 'package.json'), '{"name":"x"}');
  git(root, 'commit', '-qam', 'packages');
  const b = await copies.make(root, 'Two', 'bbbb');
  assert.equal(b.path, a.path);
  assert.equal(await readFile(path.join(b.path, 'node_modules/x/i.js'), 'utf8'), '1');
  copies.room = Infinity;
  await change(b, 'a.txt', 'c\n');
  assert.equal((await copies.bring(b)).ok, true);
  assert.ok(!existsSync(b.path));
});
test('at most three wait, and what compiles for minutes has a line of its own', async t => {
  const { root, copies } = await project(t),
    all = [];
  for (const id of ['a', 'b', 'c', 'd', 'e']) all.push(await copies.make(root, 'Job', id));
  assert.equal(new Set(all.map(c => c.path)).size, 5);
  for (const c of all) assert.equal(await copies.drop(c), true);
  assert.equal(all.filter(c => existsSync(c.path)).length, 3);
  for (const c of ['swift test --filter A', 'cd x && xcodebuild -scheme A']) assert.ok(heavy(c) && long(c), c);
  for (const c of ['npm run typecheck', 'node --test a.mjs']) assert.ok(heavy(c) && !long(c), c);
});

test('a new file somebody left lying in the project never keeps finished work out, and is never lost', async t => {
  const top = await realpath(await mkdtemp(path.join(tmpdir(), 'stray-'))),
    root = path.join(top, 'shop');
  t.after(() => rm(top, { recursive: true, force: true }));
  const g = (dir, ...a) =>
    execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  execFileSync('git', ['init', '-q', '-b', 'main', root]);
  g(root, 'config', 'user.email', 'a@b.c');
  g(root, 'config', 'user.name', 'a');
  await writeFile(path.join(root, 'a.txt'), 'a\n');
  g(root, 'add', '-A');
  g(root, 'commit', '-qm', 'Start');
  const copies = new Copies({ home: path.join(top, 'worktrees'), room: 0 }),
    put = async (c, s) => {
      await writeFile(path.join(c.path, 'spec.txt'), s);
      g(c.path, 'add', '-A');
      g(c.path, 'commit', '-qm', 'Spec');
    };
  const one = await copies.make(root, 'One', 'aa11');
  await put(one, 'same\n');
  await writeFile(path.join(root, 'spec.txt'), 'same\n');
  assert.equal((await copies.merge(one)).ok, true);
  assert.equal(g(root, 'status', '--porcelain'), '');
  g(root, 'rm', '-q', 'spec.txt');
  g(root, 'commit', '-qm', 'Without');
  const two = await copies.make(root, 'Two', 'bb22');
  await put(two, 'mine\n');
  await writeFile(path.join(root, 'spec.txt'), 'theirs\n');
  const r = await copies.merge(two);
  assert.equal(r.ok, false);
  assert.match(r.say, /spec\.txt.*git merge [0-9a-f]{12}/s);
  assert.equal(await readFile(path.join(root, 'spec.txt'), 'utf8'), 'theirs\n');
  const aside = r.say.match(/git merge ([0-9a-f]{12})/)[1];
  try {
    g(two.path, 'merge', '--no-edit', aside);
  } catch {}
  await put(two, 'mine\ntheirs\n');
  assert.equal((await copies.merge(two)).ok, true);
  assert.equal((await readFile(path.join(root, 'spec.txt'), 'utf8')).replaceAll('\r', ''), 'mine\ntheirs\n');
});
test('on Windows packages come along as a real copy, but not when some of them only point elsewhere', {
  skip: process.platform !== 'win32',
}, async t => {
  const { root, copies } = await project(t),
    a = await copies.make(root, 'One', 'aaaa');
  await writeFile(path.join(a.path, 'node_modules/x/i.js'), 'changed');
  assert.equal(await readFile(path.join(root, 'node_modules/x/i.js'), 'utf8'), '1');
  await mkdir(path.join(root, 'node_modules/@me'));
  await mkdir(path.join(root, 'own'));
  await symlink(path.join(root, 'own'), path.join(root, 'node_modules/@me/own'), 'junction');
  const b = await copies.make(root, 'Two', 'bbbb');
  assert.ok(!existsSync(path.join(b.path, 'node_modules')));
});

test('a merge that was cut off never keeps later work out, and nothing uncommitted is lost', async t => {
  const { root, git, copies, change } = await project(t),
    note = path.join(root, '.git/MERGE_AUTOSTASH'),
    old = new Date(Date.now() - 60_000),
    words = async f => (await readFile(path.join(root, f), 'utf8')).replaceAll('\r', ''),
    leave = async () => {
      await writeFile(note, `${git(root, 'stash', 'create')}\n`);
      await utimes(note, old, old);
    };
  await writeFile(path.join(root, 'mine.txt'), 'one\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'two');
  // Cut off before the changes were put aside: they are still in the folder.
  const a = await copies.make(root, 'Add a thing', 'aaaa');
  await change(a, 'a.txt', 'b\n');
  await writeFile(path.join(root, 'mine.txt'), 'not committed\n');
  await leave();
  assert.throws(() => git(root, 'merge', '--autostash', a.branch), 'Git itself refuses');
  assert.equal((await copies.bring(a)).ok, true);
  assert.equal(await words('a.txt'), 'b\n');
  assert.equal(await words('mine.txt'), 'not committed\n');
  assert.ok(!existsSync(note));
  assert.equal(git(root, 'stash', 'list'), '', 'what is in the folder needs no second copy');
  // Cut off after they were put aside: they are gone from the folder and come back.
  const b = await copies.make(root, 'Add another', 'bbbb');
  await change(b, 'a.txt', 'c\n');
  await leave();
  git(root, 'checkout', '--', 'mine.txt');
  assert.equal((await copies.bring(b)).ok, true);
  assert.equal(await words('mine.txt'), 'not committed\n');
  // Somebody wrote on since: theirs stays, the older words are kept in the stash.
  const c = await copies.make(root, 'Add a third', 'cccc');
  await change(c, 'a.txt', 'd\n');
  await leave();
  await writeFile(path.join(root, 'mine.txt'), 'newer\n');
  assert.equal((await copies.bring(c)).ok, true);
  assert.equal(await words('mine.txt'), 'newer\n');
  assert.match(git(root, 'stash', 'list'), /Kept by Huddl/);
  assert.match(git(root, 'show', 'stash@{0}:mine.txt'), /not committed/);
});
test('a merge somebody is in the middle of is left alone', async t => {
  const { root, git, copies } = await project(t),
    note = path.join(root, '.git/MERGE_AUTOSTASH');
  await writeFile(path.join(root, 'a.txt'), 'x\n');
  await writeFile(note, `${git(root, 'stash', 'create')}\n`);
  assert.equal(await copies.mend(root), false, 'it may be going on this second');
  const old = new Date(Date.now() - 60_000);
  await utimes(note, old, old);
  await writeFile(path.join(root, '.git/MERGE_HEAD'), `${git(root, 'rev-parse', 'HEAD')}\n`);
  assert.equal(await copies.mend(root), false, 'there are conflicts somebody is solving');
  assert.ok(existsSync(note));
});
test('work comes in although somebody holds the folder for a moment', async t => {
  const { root, git, copies, change } = await project(t),
    a = await copies.make(root, 'Add a thing', 'aaaa'),
    lock = path.join(root, '.git/index.lock');
  await change(a, 'b.txt', 'b\n');
  await writeFile(path.join(root, 'a.txt'), 'not committed\n');
  await writeFile(lock, '');
  setTimeout(() => rm(lock), 900);
  assert.equal((await copies.bring(a)).ok, true);
  assert.equal((await readFile(path.join(root, 'b.txt'), 'utf8')).replaceAll('\r', ''), 'b\n');
  assert.equal((await readFile(path.join(root, 'a.txt'), 'utf8')).replaceAll('\r', ''), 'not committed\n');
  assert.equal(git(root, 'stash', 'list'), '');
});
