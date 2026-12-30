import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Live, counted, drafted, loose, splice, stretch } from '../src/live.mjs';
import { changes } from '../src/project.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms)),
  until = async (f, what) => {
    for (let i = 0; i < 300 && !f(); i++) await wait(15);
    assert.ok(f(), what);
  };
test('a file can be read while the model is still writing it', () => {
  const whole = JSON.stringify({ path: 'a.js', content: 'say("hi")\n\tüber \u0001 \\ end 😀' });
  let last = '';
  for (let i = 1; i <= whole.length; i++) {
    const d = drafted('Write', loose(whole.slice(0, i)));
    if (!d) continue;
    assert.equal(d.path, 'a.js'.slice(0, d.path.length));
    assert.ok(d.next.startsWith(last), `${i}: ${d.next}`);
    last = d.next;
  }
  assert.equal(last, JSON.parse(whole).content);
  assert.deepEqual(drafted('Edit', { file_path: 'x', old_string: 'a', new_string: 'b' }), {
    path: 'x',
    edits: [{ old: 'a', now: 'b', all: false }],
  });
  assert.equal(drafted('Bash', { command: 'ls' }), null);
  assert.equal(drafted('Read', { path: 'x' }), null);
});
test('changes travel as the one piece that differs', () => {
  for (const [a, b] of [
    ['', 'abc'],
    ['abc', ''],
    ['abcabc', 'abcXabc'],
    ['aaa', 'aa'],
    ['one\ntwo\n', 'one\n2\ntwo\n'],
  ]) {
    const s = splice(a, b);
    assert.equal(a.slice(0, s.from) + s.put + a.slice(s.from + s.cut), b);
  }
  assert.deepEqual(counted('a\nb\n', 'a\nc\nd\n'), [2, 1]);
  assert.deepEqual(counted('', 'a\nb\n'), [2, 0]);
  assert.deepEqual(counted('a\nb\n', ''), [0, 2]);
});
test('it shows who writes what: typed, by a command, in a copy, and brought in', async t => {
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'live-'))),
    home = path.join(dir, 'app'),
    copy = path.join(dir, 'copy');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(home);
  const git = (...a) =>
    execFileSync('git', ['-C', home, '-c', 'user.name=T', '-c', 'user.email=t@t.t', ...a], { stdio: 'pipe' });
  git('init', '-q');
  writeFileSync(path.join(home, 'a.js'), 'one\n');
  writeFileSync(path.join(home, '.gitignore'), 'secret.txt\n');
  git('add', '-A');
  git('commit', '-qm', 'x');
  git('worktree', 'add', '-q', copy, '-b', 'feat/x');
  const seat = id => ({ id, name: id }),
    top = {
      id: 'top',
      meta: { folder: home, seats: [seat('ann'), seat('bob')] },
      jobs: [],
      acts: [],
      run: new Map([
        ['ann', { busy: true }],
        ['bob', { busy: false }],
      ]),
      seat(id) {
        return this.meta.seats.find(s => s.id === id);
      },
    },
    rooms = { top: () => top, family: () => [top], ever: () => [top] };
  let two = true;
  const live = new Live({
      rooms,
      changes,
      places: () => [{ dir: home }, ...(two ? [{ dir: copy, by: 'top-bob', title: 'Part two' }] : [])],
    }),
    res = new EventEmitter(),
    docs = new Map();
  let people = [];
  t.after(() => live.close());
  res.write = s => {
    for (const m of s.matchAll(/event: (\w+)\ndata: (.*)\n\n/g)) {
      const d = JSON.parse(m[2]);
      if (m[1] === 'all') {
        people = d.people;
        for (const f of d.files) docs.set(f.k, f);
      }
      if (m[1] === 'people') people = d.people;
      if (m[1] === 'drop') docs.delete(d.k);
      if (m[1] === 'file') {
        const f = docs.get(d.k) ?? { text: '' };
        docs.set(d.k, { ...f, ...d, text: f.text.slice(0, d.from) + d.put + f.text.slice(d.from + d.cut) });
      }
    }
  };
  await live.open(top, res);
  assert.equal(docs.size, 0);
  assert.equal(people.find(p => p.id === people[0].id).doing, 'think');
  const A = path.join(home, 'a.js'),
    ann = people[0].id;
  const said = JSON.stringify({ file_path: A, content: 'one\ntwo\nthree\n' });
  live.typing(top, 'ann', 'k1', 'Write', said.slice(0, -9));
  await until(() => docs.get(A)?.text.startsWith('one\ntwo'), 'words show before the file exists on disk');
  assert.equal(docs.get(A).by[0], ann);
  assert.equal(docs.get(A).base, 'one\n');
  assert.ok(docs.get(A).typing);
  live.typing(top, 'ann', 'k1', 'Write', said);
  writeFileSync(A, 'one\ntwo\nthree\n');
  live.typed(top, 'ann', 'k1');
  await until(() => docs.get(A).text === 'one\ntwo\nthree\n' && docs.get(A).add === 2);
  live.typing(top, 'ann', 'k2', 'Edit', JSON.stringify({ file_path: A, old_string: 'two', new_string: 'never' }));
  await until(() => /never/.test(docs.get(A).text));
  live.typed(top, 'ann', 'k2');
  await until(() => docs.get(A).text === 'one\ntwo\nthree\n', 'what was refused goes away again');
  top.acts.push({ id: '1', by: 'ann', kind: 'run', state: 'running', title: 'make it', at: new Date().toISOString() });
  writeFileSync(path.join(home, 'made.css'), 'a{}\n');
  writeFileSync(path.join(home, 'secret.txt'), 'x');
  await until(() => docs.has(path.join(home, 'made.css')));
  assert.equal(docs.get(path.join(home, 'made.css')).by[0], ann);
  assert.ok(!docs.has(path.join(home, 'secret.txt')));
  live.hands('mine.css', 'b{}\n');
  writeFileSync(path.join(home, 'mine.css'), 'b{}\n');
  await until(() => docs.has(path.join(home, 'mine.css')));
  assert.equal(
    docs.get(path.join(home, 'mine.css')).by[0],
    'user',
    'what the user saves is theirs, whoever is running something',
  );
  const B = path.join(copy, 'b.js');
  writeFileSync(B, 'bob\n');
  await until(() => docs.has(B));
  assert.equal(docs.get(B).by[0], 'top-bob');
  assert.equal(docs.get(B).title, 'Part two');
  writeFileSync(path.join(home, 'b.js'), 'bob\n');
  await until(() => docs.has(path.join(home, 'b.js')));
  assert.equal(docs.get(path.join(home, 'b.js')).by[0], 'top-bob', 'brought in, still theirs');
  two = false;
  await until(() => !docs.has(B));
  await until(() => people[0].doing === 'run');
  res.emit('close');
  assert.equal(live.on.size, 0, 'nobody looks: nothing is watched');
});

test('what was committed since the work began still counts, and older work does not', () => {
  const now = Date.parse('2026-01-01T12:00:00Z'),
    at = m => ({ made: new Date(now - m * 60_000).toISOString() });
  assert.equal(stretch([], now), null);
  assert.equal(stretch([at(5), at(30), at(60), at(300)], now), at(60).made);
  assert.equal(stretch([at(2000)], now), null);
});
test('committed work carries the name of who made it, also from a room that is closed', async t => {
  const home = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'huddl-live-'))),
    run = (...a) =>
      execFileSync('git', ['-C', home, '-c', 'user.name=T', '-c', 'user.email=t@t', ...a], {
        env: {
          ...process.env,
          GIT_COMMITTER_DATE: a.at(-1) === 'old' ? '2020-01-01T00:00:00Z' : new Date().toISOString(),
        },
      });
  t.after(() => rmSync(home, { recursive: true, force: true }));
  run('init', '-q');
  writeFileSync(path.join(home, 'a.js'), 'one\n');
  run('add', '-A');
  run('commit', '-qm', 'old');
  writeFileSync(path.join(home, 'a.js'), 'one\ntwo\n');
  run('commit', '-qam', 'new');
  const seat = id => ({ id, name: id, soul: `top-${id}` }),
    room = (id, acts) => ({
      id,
      meta: { folder: home, seats: [seat('ann'), seat('bob')] },
      jobs: [],
      acts,
      run: new Map(),
      seat(id) {
        return this.meta.seats.find(s => s.id === id);
      },
    }),
    top = room('top', []),
    shut = room('shut', [
      { id: '1', by: 'bob', kind: 'file', state: 'done', path: '/gone/copy/a.js', at: new Date().toISOString() },
    ]);
  const live = new Live({
      rooms: { top: () => top, family: () => [top], ever: () => [top, shut] },
      changes,
      places: () => [{ dir: home, since: new Date(Date.now() - 3600_000).toISOString() }],
    }),
    res = new EventEmitter();
  let all;
  t.after(() => live.close());
  res.write = s => {
    all ??= JSON.parse(s.match(/event: all\ndata: (.*)/)[1]);
  };
  await live.open(top, res);
  assert.deepEqual(
    all.files.map(f => [f.path, f.by, f.add, f.del]),
    [['a.js', ['top-bob'], 1, 0]],
  );
});
