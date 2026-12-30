import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm, realpath } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Thread } from '../src/thread.mjs';
import { Rooms, soul } from '../src/rooms.mjs';
import { Work } from '../src/work.mjs';
import { Build } from '../src/build.mjs';
import { Copies } from '../src/copies.mjs';
import { Wisdom, akin, area, came, line, secret, shape } from '../src/wisdom.mjs';
const git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' }).trim(),
  KEY = `sk-${'a1B2c3D4'.repeat(4)}`;
// A project with a till and a stock room, three people, and as many threads as a test wants. Everything is made up and lives in a folder that is thrown away.
async function shop(t) {
  const base_ = await realpath(await mkdtemp(path.join(os.tmpdir(), 'wisdom-'))),
    root = path.join(base_, 'shop'),
    data = path.join(base_, 'data');
  await mkdir(root);
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 'a@b.c');
  git(root, 'config', 'user.name', 'a');
  for (const f of ['src/till/pay.mjs', 'src/till/round.mjs', 'src/stock/count.mjs']) {
    await mkdir(path.dirname(path.join(root, f)), { recursive: true });
    await writeFile(path.join(root, f), 'export const n = 1;\n');
  }
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'Start');
  const threads = new Map(),
    copies = new Copies({ home: path.join(base_, 'copies'), room: 0 }),
    gate = { ok: true, out: '' },
    build = new Build({ dir: path.join(data, 'builds'), run: async () => ({ ...gate }) });
  let work;
  const rooms = new Rooms({ threads, create() {}, catalog: () => [], work: () => work }),
    fresh = () => new Wisdom({ dir: path.join(data, 'wisdom'), build, threads: () => threads.values() });
  let wisdom = fresh();
  work = new Work({ rooms, copies, build, wisdom, quickMs: 8000 });
  const seats = ['Ann', 'Bob', 'Cy'].map(n => ({ id: n.toLowerCase(), name: n, provider: n, model: 'm' })),
    all = [],
    thread = (id, extra = {}) => {
      const x = new Thread({
        id,
        defaults: {
          title: id,
          seats: structuredClone(seats),
          depth: 0,
          mode: 'open',
          hands: false,
          folder: root,
          ...extra,
        },
        agentFor: () => ({
          fresh: true,
          abort() {},
          reset() {},
          turn: () => new Promise(() => {}) /* everyone stays at work: whoever only passes loses the job */,
        }),
        emit() {},
        save() {},
        settleMs: 2,
        graceMs: 30,
        top: () => rooms.top(x),
        work,
        rested() {},
        present: () => Date.now(),
      });
      threads.set(id, x);
      all.push(x);
      return x;
    };
  t.after(async () => {
    for (const x of all) x.halt();
    await new Promise(r => setTimeout(r, 60));
    await rm(base_, { recursive: true, force: true, maxRetries: 5 });
  });
  let n = 0,
    clock = Date.now() - 3600_000;
  const h = {
    root,
    data,
    build,
    work,
    gate,
    thread,
    get wisdom() {
      return wisdom;
    },
    key: () => build.key(root),
    restart() {
      wisdom = fresh();
      work.wisdom = wisdom;
    },
    store: async () => JSON.parse(await readFile(path.join(data, 'wisdom', `${await build.key(root)}.json`), 'utf8')),
    act(x, by, detail, o = {}) {
      const ms = o.ms ?? 12_000,
        at = new Date(clock).toISOString();
      clock += ms + 1000;
      x.acts.push({
        id: `a${++n}`,
        by,
        kind: 'run',
        at,
        began: at,
        ms,
        state: 'done',
        title: detail.slice(0, 160),
        detail,
        out: 'ok',
        folder: root,
        ...o,
      });
    },
    // Someone takes a job, changes a file and calls it done. What came back is what they were told at the start.
    async job(x, by, title, file, { hunch } = {}) {
      await work.tool(x, by, { action: 'add', title, take: true });
      let j = work.mine(x, by)[0];
      const told = work.where(j);
      if (hunch) await work.tool(x, by, { action: 'note', note: 'Began', hunch });
      const f = path.join(j.copy.path, file);
      await writeFile(f, `${await readFile(f, 'utf8')}export const v${++n} = ${n};\n`);
      git(j.copy.path, 'commit', '-qam', title);
      await work.tool(x, by, { action: 'done', id: j.id, result: `${title}, as it was asked`, proof: 'check it' });
      j = x.jobs.find(y => y.id === j.id);
      await wisdom.line;
      return { j, told };
    },
    async read(x, j, note, ok = false) {
      x.job({ ...x.jobs.find(y => y.id === j.id), read: 'going', reader: soul(x, x.seat('cy')) });
      await work.tool(x, 'cy', { action: 'check', id: j.id, ok, note });
      for (const f of x.jobs.filter(y => y.fix && y.state !== 'done' && y.state !== 'dropped'))
        x.job({ ...f, state: 'dropped' });
      await wisdom.line;
    },
  };
  return h;
}

describe('what a team learns', { concurrency: 4 }, () => {
  // each has a project of its own
  test('a command is kept as it can be said again, and only when how it ended is known', () => {
    const top = path.resolve('/p/shop'),
      s = c => shape(c, top, top)?.c ?? null;
    assert.equal(s(`cd ${top} && npm test 2>&1 | tail -20`), 'npm test');
    assert.equal(shape('npm test | tail -5', top, top).piped, true);
    assert.equal(s('git add -A && npm test'), 'npm test');
    assert.equal(shape('cd web && npm test', top, top).dir, 'web');
    assert.equal(
      s(`node --test ${path.join(top, 'test/a.test.mjs')}`),
      `node --test ${path.join('test', 'a.test.mjs')}`,
    );
    for (const c of [
      'git status',
      'npm test || true',
      'npm test; echo done',
      'npm start &',
      'node -e "1"',
      'cd /elsewhere && npm test',
      'ls',
    ])
      assert.equal(s(c), null, c);
    assert.ok(akin('npm run test', 'npm run test:unit'));
    assert.ok(akin('pytest -q', 'python3 -m pytest -q'));
    assert.ok(!akin('npm run build', 'npm run test'));
    assert.ok(!akin('node --test test/a.test.mjs', 'node --test test/b.test.mjs'));
  });
  test('what looks like a secret is not kept', () => {
    for (const c of [
      `API_KEY=${KEY} npm test`,
      'npm test --token abc',
      'PASSWORD=x npm test',
      'curl -u me:pw http://a',
      'npm run seed postgres://me:pw@host/db',
      'npm run x -- 9f8e7d6c5b4a39281706f5e4d3c2b1a0',
    ])
      assert.ok(secret(c), c);
    for (const c of ['npm test', 'node --test test/auth.test.mjs', 'npm run test:unit -- --runInBand'])
      assert.ok(!secret(c), c);
    assert.equal(line(`It fails with token=${KEY}`), '');
    assert.match(line('Looks good. The token is not refreshed after an hour.'), /^The token is not refreshed/);
    assert.match(
      line(
        'Reviewed src/dates.ts and test/dates.test.ts. All three runs passed. Found a parseDay regression for valid inputs.',
      ),
      /^Found a parseDay regression/,
    );
    assert.match(
      line(
        'Looked at src/a.ts; ran the tests (9 of 9 pass). The named risk is fine: GET /health never takes a token. Wrong, both in src/a.ts: 1. Rounding drift refuses a token that is due. Each take adds a bit.',
      ),
      /^Rounding drift refuses a token/,
    );
    assert.equal(line('Reviewed it all. Everything works fine.'), '');
    assert.ok(line(Array(60).fill('wrong').join(' ')).split(' ').length <= 25);
    assert.equal(area('src/till/deep/pay.mjs'), 'src/till');
    assert.equal(area('pay.mjs'), '.');
  });
  test('the second job in a project starts with the command that worked and its time, in another thread too', async t => {
    const h = await shop(t),
      one = h.thread('thread-one'),
      two = h.thread('thread-two');
    h.act(one, 'ann', 'npm run tests', { state: 'failed', out: 'npm error Missing script: "tests"', ms: 400 });
    h.act(one, 'ann', 'npm test 2>&1 | tail -20', { out: '# pass 12\n# fail 0' });
    h.act(one, 'ann', 'npm test');
    h.act(one, 'ann', 'npm test | tail -3', { out: 'something else' });
    h.act(one, 'ann', 'git status');
    const { told } = await h.job(two, 'bob', 'Round the total to five cents', 'src/till/round.mjs');
    assert.match(told, /Works here: npm test \(2 times, usually 12 s\)/);
    assert.match(
      told,
      /Not like this: npm run tests \("npm error Missing script: 'tests'"\)\. This worked right after: npm test/,
    );
    assert.doesNotMatch(told, /git status/);
    assert.match(told, /most likely to go wrong/);
    h.act(two, 'cy', 'make lint-everything', { ms: 3000 });
    const again = await h.job(one, 'ann', 'Print the receipt', 'src/till/pay.mjs');
    assert.doesNotMatch(again.told, /make lint/, 'nothing that does not fit');
    assert.match(again.told, /npm test \(2 times/, 'nothing is counted twice');
    assert.match(
      (await h.job(two, 'cy', 'Make lint pass everywhere', 'src/till/pay.mjs')).told,
      /make lint-everything \(once, 3 s\)/,
    );
  });
  test('a mistake that happens again is told to the next person there, and to nobody elsewhere', async t => {
    const h = await shop(t),
      x = h.thread('thread-one');
    for (const [by, title] of [
      ['ann', 'Round the total'],
      ['bob', 'Give change in coins'],
    ]) {
      const { j } = await h.job(x, by, title, 'src/till/round.mjs');
      await h.read(
        x,
        j,
        'I ran it. Negative amounts are rounded the wrong way in src/till/round.mjs, a refund loses a cent.',
      );
    }
    const there = await h.job(x, 'ann', 'Take cards at the till', 'src/till/pay.mjs'),
      other = await h.job(x, 'bob', 'Warn when stock runs low', 'src/stock/count.mjs');
    assert.match(
      there.told,
      /Went wrong here before, 2 times \(src\/till\/round\.mjs\): "Negative amounts are rounded the wrong way/,
    );
    assert.doesNotMatch(other.told, /Went wrong here/);
    const [m] = h.wisdom.list(await h.key()).mistakes;
    assert.equal(m.n, 2);
    const said = there.told.slice(there.told.indexOf('\nWhat this team')).split('\nBefore you begin')[0];
    assert.ok(said.length <= 900 && said.trim().split('\n').length <= 7);
  });
  test('a hunch goes to the reader first, and counts when it came true and against when something else went wrong', async t => {
    const h = await shop(t),
      x = h.thread('thread-one'),
      track = async who =>
        h.wisdom.list(await h.key()).people.find(p => p.who.startsWith(who) && p.area === 'src/till') ?? { weight: 0 };
    const a = await h.job(x, 'ann', 'Round the total', 'src/till/round.mjs', {
      hunch: 'Negative refunds round the wrong way, in round.mjs',
    });
    assert.equal(a.j.hunch, 'Negative refunds round the wrong way, in round.mjs');
    assert.match(h.work.ask(x, a.j, true), /most likely to go wrong: "Negative refunds.*Look there first/);
    assert.doesNotMatch(h.work.where({ ...a.j, guess: true }), /most likely to go wrong/);
    await h.read(x, a.j, 'Negative refunds end up a cent short in src/till/round.mjs.');
    const right = await track('ann');
    assert.equal(right.right, 1);
    const b = await h.job(x, 'bob', 'Print the receipt', 'src/till/pay.mjs', {
      hunch: 'Long names could overflow the paper',
    });
    await h.read(x, b.j, 'The date is missing at the top.');
    const wrong = await track('bob');
    assert.equal(wrong.wrong, 1);
    assert.ok(right.weight > wrong.weight);
    const c = await h.job(x, 'ann', 'Open the drawer', 'src/till/pay.mjs', { hunch: 'The drawer could jam' });
    await h.read(x, c.j, 'All fine.', true);
    assert.equal((await track('ann')).wrong, 0, 'a fear that did not come true is no mistake');
    assert.ok(!came('The total breaks', 'The total has no date', 'Show the total'));
  });
  test('a proof that fails and something that breaks later are learned too', async t => {
    const h = await shop(t),
      x = h.thread('thread-one');
    Object.assign(h.gate, { ok: false, out: 'at foo\nAssertionError: expected 5 to equal 7 cents' });
    await assert.rejects(
      h.job(x, 'ann', 'Round the total', 'src/till/round.mjs', { hunch: 'Cents are expected to equal the coins' }),
      /does not hold yet/,
    );
    const j = h.work.mine(x, 'ann')[0];
    await h.wisdom.line;
    await assert.rejects(
      h.work.tool(x, 'ann', { action: 'done', id: j.id, result: 'Rounded now, really', proof: 'check it' }),
    );
    await h.wisdom.line;
    let k = h.wisdom.list(await h.key());
    assert.equal(k.mistakes.length, 1);
    assert.equal(k.mistakes[0].n, 1, 'one job is one mistake');
    assert.match(k.mistakes[0].text, /proof did not hold: AssertionError: expected 5/);
    Object.assign(h.gate, { ok: true, out: '' });
    await h.work.tool(x, 'ann', { action: 'done', id: j.id, result: 'Rounded now, really', proof: 'check it' });
    await h.wisdom.line;
    k = h.wisdom.list(await h.key());
    assert.deepEqual([k.people[0].ok, k.people[0].right], [1, 1]);
    const { commit } = x.jobs.find(y => y.id === j.id);
    assert.ok(commit);
    h.work.broke(x, {
      kind: 'proof',
      proof: { title: 'Refunds work', command: 'x', files: ['src/till/round.mjs'] },
      by: { commit, title: 'Round the total', who: j.by },
      out: 'Error: refund lost',
    });
    await h.wisdom.line;
    k = h.wisdom.list(await h.key());
    assert.equal(k.people[0].bad, 1);
    assert.ok(k.mistakes.some(m => /Broke “Refunds work”/.test(m.text)));
  });
  test('two jobs make no expert; many do, gently, and a name somebody gave still counts', async t => {
    const h = await shop(t),
      x = h.thread('thread-one'),
      p = h.wisdom.get(await h.key()),
      past = (who, n, bad = false) => {
        for (let i = 0; i < n; i++)
          p.jobs.push({
            id: `${who}${i}${bad}`,
            title: `Old ${who} ${i}`,
            who: `${who} ${who[0].toUpperCase()}${who.slice(1)} m`,
            areas: ['src/till'],
            files: ['src/till/pay.mjs'],
            in: true,
            bad,
            at: new Date().toISOString(),
          });
      };
    h.wisdom.at.set(x.id, p.key);
    const job = { id: 'q', title: 'Fix src/till/pay.mjs' },
      w = id => h.work.knows(x, job, x.seat(id));
    past('bob', 2);
    past('cy', 2, true);
    assert.ok(w('bob') < 0.1);
    past('bob', 10);
    past('cy', 4, true);
    assert.ok(w('bob') > 0.2 && w('bob') <= 0.35);
    assert.ok(w('cy') < 0);
    assert.equal(w('ann'), 0);
    assert.equal(h.work.knows(x, { id: 'r', title: 'Count the stock' }, x.seat('bob')), 0);
    assert.equal(h.work.checker(x, soul(x, x.seat('ann')), [], { ...job, files: ['src/till/pay.mjs'] }).id, 'bob');
    assert.match(
      h.wisdom.lines(p, x, { ...job, by: soul(x, x.seat('ann')) }),
      /Knows src\/till best so far: Bob \(12 of 12/,
    );
    await h.work.tool(x, 'ann', { action: 'add', title: 'Tidy src/till/pay.mjs', for: ['Cy'] });
    const j = x.jobs.at(-1);
    for (let i = 0; i < 200 && !x.jobs.find(y => y.id === j.id).by; i++) await new Promise(r => setTimeout(r, 5));
    assert.equal(x.jobs.find(y => y.id === j.id).by, soul(x, x.seat('cy')));
  });
  test('private chats, side chats and threads shared with a guest teach nothing and are told nothing', async t => {
    const h = await shop(t),
      main = h.thread('thread-one');
    for (const [id, extra] of [
      ['side-one-x', { side: main.id }],
      ['dm-one-xxx', { side: main.id, dm: 'thread-o-ann' }],
      ['guest-one-x', { guest: { name: 'Eve' } }],
      ['once-shared', { shared: true }],
      ['off-memory', { memory: false }],
      ['pair-one-x', { room: { from: main.id, pair: ['a', 'b'] } }],
    ]) {
      const x = h.thread(id, extra);
      h.act(x, 'ann', `npm run test:${id}`);
      assert.equal(await h.wisdom.before(x, { id: 'z', title: 'Test it all' }, h.root), null, id);
      assert.equal(h.wisdom.weigh(x, { id: 'z', title: 'Test it all' }, x.seat('ann')), 0);
      await h.wisdom.found(
        x,
        { id: 'z', title: 'Z', home: h.root, files: ['src/till/pay.mjs'] },
        'This is wrong and secretly so',
      );
    }
    h.act(main, 'ann', 'npm test');
    const { told } = await h.job(main, 'bob', 'Test it all', 'src/till/pay.mjs');
    assert.match(told, /Works here: npm test/);
    assert.doesNotMatch(JSON.stringify(await h.store()), /test:|secretly/);
  });
  test('a secret in a command never reaches the disk', async t => {
    const h = await shop(t),
      x = h.thread('thread-one');
    h.act(x, 'ann', `API_KEY=${KEY} npm test`);
    h.act(x, 'ann', 'npm test --token hunter2');
    h.act(x, 'ann', 'npm test');
    const { j } = await h.job(x, 'bob', 'Test it all', 'src/till/pay.mjs');
    await h.read(x, j, `It is wrong: the key ${KEY} is printed`);
    const text = JSON.stringify(await h.store());
    assert.doesNotMatch(text, /sk-|hunter2/);
    assert.match(text, /npm test/);
  });
  test('it survives a restart, belongs to every checkout of the project, and leaves nothing in the project', async t => {
    const h = await shop(t),
      one = h.thread('thread-one');
    h.act(one, 'ann', 'npm test');
    await h.job(one, 'ann', 'Round the total', 'src/till/round.mjs');
    h.restart();
    const { told } = await h.job(h.thread('thread-two'), 'bob', 'Count again', 'src/stock/count.mjs');
    assert.match(told, /npm test \(once, 12 s\)/);
    const other = path.join(path.dirname(h.root), 'shop--other');
    git(h.root, 'worktree', 'add', '-q', '-b', 'other', other);
    assert.match(await h.wisdom.before(one, { id: 'z', title: 'Something new' }, other), /npm test/);
    assert.equal(git(h.root, 'status', '--porcelain'), '');
    assert.deepEqual(await readdir(path.join(h.data, 'wisdom')), [`${await h.key()}.json`]);
  });
  test('the user can see what is known and take it back for good', async t => {
    const h = await shop(t),
      x = h.thread('thread-one');
    h.act(x, 'ann', 'npm test');
    await h.job(x, 'ann', 'Round the total', 'src/till/round.mjs');
    const key = await h.key();
    assert.deepEqual(
      h.wisdom.projects().map(p => [p.key, p.name]),
      [[key, 'shop']],
    );
    const [c] = h.wisdom.list(key).commands;
    assert.equal(c.c, 'npm test');
    assert.equal(c.usual, 12_000);
    await h.wisdom.forget(key, c.id);
    h.act(x, 'ann', 'npm test');
    h.restart();
    assert.equal(await h.wisdom.before(x, { id: 'z', title: 'Something new' }, h.root), '');
    assert.equal(h.wisdom.list(key).commands.length, 0);
    await h.wisdom.forget(key, 'all');
    assert.equal(h.wisdom.list(key).people.length, 0);
  });
});
test('it stays small and quick', async t => {
  const h = await shop(t),
    x = h.thread('thread-one'),
    p = h.wisdom.get(await h.key());
  for (let i = 0; i < 2000; i++) h.act(x, 'ann', `npm run job${i} -- --only=${'abc'.repeat(30)}`, { ms: 1 });
  for (let i = 0; i < 400; i++) {
    p.jobs.push({
      id: `j${i}`,
      title: `Make thing ${i} better at the till`,
      who: 'ann Ann m',
      areas: ['src/till'],
      files: Array(12).fill(`src/till/some-long-name-${i}.mjs`),
      in: true,
      at: new Date().toISOString(),
    });
    p.faults.push({
      id: `f${i}`,
      text: `Thing ${i} is wrong when it is empty`,
      areas: ['src/till'],
      files: [`src/till/f${i}.mjs`],
      n: 1,
      at: new Date().toISOString(),
      jobs: [],
    });
  }
  await h.wisdom.before(x, { id: 'z', title: 'Make the till better' }, h.root);
  const took = [];
  for (let i = 0; i < 15; i++) {
    h.act(x, 'ann', 'npm test');
    const at = performance.now(),
      said = await h.wisdom.before(x, { id: `z${i}`, title: 'Make the till better' }, h.root);
    took.push(performance.now() - at);
    assert.ok(said.length <= 900 && said.trim().split('\n').length <= 7);
  }
  const mid = took.sort((a, b) => a - b)[7];
  t.diagnostic(`a job start: ${mid.toFixed(2)} ms`);
  assert.ok(mid < 25, `${mid} ms`);
  assert.ok(JSON.stringify(await h.store()).length <= 150_000);
  assert.ok((await h.store()).cmds.length <= 80);
});
