import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readFile, rm, realpath } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Thread } from '../src/thread.mjs';
import { Rooms, soul } from '../src/rooms.mjs';
import { Work } from '../src/work.mjs';
import { Copies } from '../src/copies.mjs';
import { Build, ofTheMoment } from '../src/build.mjs';
import { everyone } from '../src/floor.mjs';
import { Sense } from '../src/sense.mjs';
import { Turns, heavy, phone, spelt } from '../src/turns.mjs';
import { Intake, lines, parse, together } from '../src/intake.mjs';
const git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' }).trim(),
  wait = ms => new Promise(r => setTimeout(r, ms)),
  until = async f => {
    for (let i = 0; i < 1200 && !f(); i++) await wait(5);
    assert.ok(f(), String(f));
  };
async function project(t, { files = {}, folder = true, hands = false, intake = null, turn = null } = {}) {
  const base = await realpath(await mkdtemp(path.join(os.tmpdir(), 'living-'))),
    root = path.join(base, 'shop'),
    log = [],
    runs = [];
  await mkdir(root);
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 'a@b.c');
  git(root, 'config', 'user.name', 'a');
  for (const [f, s] of Object.entries({
    'price.mjs': 'export const price = 5;\n',
    'name.mjs': "export const name = 'tea';\n",
    ...files,
  }))
    await writeFile(path.join(root, f), s);
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'Start');
  let h;
  const threads = new Map(),
    copies = new Copies({ home: path.join(base, 'copies'), room: 0 }),
    run = (_, by, { command, cwd, why }) =>
      new Promise(ok => {
        runs.push({ command, cwd, why, by });
        const c = spawn(process.platform === 'win32' ? 'sh' : '/bin/sh', ['-c', command], { cwd });
        let out = '';
        c.stdout.on('data', d => {
          out += d;
        });
        c.stderr.on('data', d => {
          out += d;
        });
        c.on('error', e => ok({ ok: false, out: e.message }));
        c.on('close', code => ok({ ok: code === 0, out }));
      });
  let work;
  const build = new Build({ dir: path.join(base, 'builds'), run, peek: (r, c) => copies.peek(r, c) }),
    rooms = new Rooms({ threads, create() {}, catalog: () => [], work: () => work });
  work = new Work({ rooms, copies, build, quickMs: 8000 });
  const seats = ['Ann', 'Bob', 'Cy'].map(n => ({ id: n.toLowerCase(), name: n, provider: n, model: 'm' })),
    agentFor = s => ({
      fresh: true,
      abort() {},
      reset() {},
      turn: async p => {
        log.push([s.id, p]);
        return (await turn?.(s.id, p, h)) ?? 'PASS';
      },
    }),
    main = new Thread({
      id: 'main-thread',
      defaults: { title: 'T', seats, depth: 0, mode: 'open', hands, folder: folder ? root : '' },
      agentFor,
      emit() {},
      save() {},
      settleMs: 2,
      graceMs: 30,
      intake,
      top: () => rooms.top(main),
      work,
      rested() {},
      present: () => Date.now(),
    });
  threads.set(main.id, main);
  t.after(async () => {
    main.halt();
    for (let i = 0; i < 400 && [...build.going.values()].some(g => g.done); i++) await wait(10);
    await wait(50);
    await rm(base, { recursive: true, force: true, maxRetries: 5 });
    for (let i = 0; i < 5; i++) {
      main.halt();
      await wait(20);
    }
  });
  const me = id => soul(main, main.seat(id)),
    job = id => main.jobs.find(j => j.id === id),
    h_ = {
      base,
      root,
      main,
      work,
      build,
      copies,
      runs,
      log,
      me,
      job,
      do: (id, a) => work.tool(main, id, a),
      mine: id => work.mine(main, id)[0],
    };
  h = h_;
  h.change = async (id, f, s, m) => {
    const c = h.mine(id).copy?.path ?? root;
    await writeFile(path.join(c, f), s);
    git(c, 'add', '-A');
    git(c, 'commit', '-qm', m);
    return c;
  };
  return h;
}
// Whoever is asked for something stays at it. If they passed at once, their job would go to somebody else meanwhile.
const busy = () => new Promise(() => {});
const says = (f, re) => `node -e "import('./${f}').then(m => process.exit(${re} ? 0 : 1))"`;

test('done is what Huddl has seen work: without a proof it asks once, a proof that fails goes back, one that holds comes in by itself', async t => {
  const h = await project(t);
  await h.do('ann', { action: 'live', folder: h.root, url: 'http://127.0.0.1:1', refresh: 'cp price.mjs shown.txt' });
  await h.do('ann', { action: 'add', title: 'Make the price seven', take: true });
  const j = h.mine('ann');
  assert.ok(j.copy, 'a copy, also when nobody else builds');
  assert.match(h.work.where(j), /you give a proof/);
  await h.change('ann', 'price.mjs', 'export const price = 6;\n', 'Raise the price');
  await assert.rejects(
    h.do('ann', { action: 'done', id: j.id, result: 'The price is seven now' }),
    /Give in proof the one command/,
  );
  const proof = says('price.mjs', 'm.price === 7');
  await assert.rejects(
    h.do('ann', { action: 'done', id: j.id, result: 'The price is seven now', proof }),
    /does not hold yet/,
  );
  assert.equal(h.job(j.id).state, 'doing');
  assert.match(await readFile(path.join(h.root, 'price.mjs'), 'utf8'), /5/);
  await h.change('ann', 'price.mjs', 'export const price = 7;\n', 'Seven');
  const said = await h.do('ann', { action: 'done', id: j.id, result: 'The price is seven now', proof });
  assert.match(said, /Huddl saw it work/);
  assert.match(said, /127\.0\.0\.1:1/);
  assert.equal(h.job(j.id).state, 'done');
  assert.match(await readFile(path.join(h.root, 'price.mjs'), 'utf8'), /7/);
  await until(() => existsSync(path.join(h.root, 'shown.txt')));
});
test('the ground committed straight into the project is there at once, and waits for nobody to sign it off', async t => {
  const h = await project(t, { turn: busy }),
    give = (role, title, after = []) => ({ title, words: 'All of it.', of: '', after, role, all: 'Menu; Cart' });
  h.work.give(h.main, h.main.add('user', 'All of it.'), [
    { ...give('ground', 'The ground'), for: h.me('ann') },
    give('share', 'Menu', [1]),
    give('walk', 'Tried like a user: Menu', [2]),
  ]);
  const of = role => h.main.jobs.find(j => j.role === role),
    id = j => h.main.meta.seats.find(s => h.me(s.id) === j.by).id;
  await until(() => of('ground').copy);
  await writeFile(path.join(h.root, 'ground.mjs'), 'export const ground = 1;\n');
  git(h.root, 'add', '-A');
  git(h.root, 'commit', '-qm', 'Lay the ground');
  await h.do(id(of('ground')), { action: 'done', id: of('ground').id, result: 'The ground is there and starts.' });
  assert.equal(of('ground').state, 'done');
  await until(() => of('share').copy);
  await h.change(id(of('share')), 'menu.mjs', 'export const menu = 1;\n', 'Menu');
  const proof = says('menu.mjs', 'm.menu === 1');
  await h.do(id(of('share')), { action: 'done', id: of('share').id, result: 'The menu is there.', proof });
  assert.equal(of('share').state, 'done');
  await until(() => of('walk').copy);
  await h.do(id(of('walk')), { action: 'done', id: of('walk').id, result: 'Went through it, all of it is right.' });
  assert.equal(of('walk').state, 'done');
  assert.equal(of('walk').read, undefined, 'nothing was changed, so there is nothing to read');
});
test('what worked once is tried again: a change that would break it does not come in', async t => {
  const h = await project(t, { turn: busy }),
    p1 = says('price.mjs', 'm.price === 7');
  await h.do('ann', { action: 'live', folder: h.root });
  await h.do('ann', { action: 'add', title: 'Make the price seven', take: true });
  await h.change('ann', 'price.mjs', 'export const price = 7;\n', 'Seven');
  await h.do('ann', { action: 'done', id: h.mine('ann').id, result: 'The price is seven now', proof: p1 });
  await h.do('bob', { action: 'add', title: 'Offer a discount on tea', take: true });
  const j = h.mine('bob');
  await h.change('bob', 'price.mjs', 'export const price = 4, off = 3;\n', 'Discount');
  await assert.rejects(
    h.do('bob', {
      action: 'done',
      id: j.id,
      result: 'There is a discount now',
      proof: says('price.mjs', 'm.off === 3'),
    }),
    /breaks something that worked: "Make the price seven"/,
  );
  assert.match(await readFile(path.join(h.root, 'price.mjs'), 'utf8'), /7/);
  assert.equal(h.job(j.id).state, 'doing');
});
test('a full build of something older is not waited for: it is tried when the new part is in', async t => {
  const h = await project(t, { turn: busy }),
    p1 = `${says('price.mjs', 'm.price === 7')} # make`;
  await h.do('ann', { action: 'live', folder: h.root });
  await h.do('ann', { action: 'add', title: 'Make the price seven', take: true });
  await h.change('ann', 'price.mjs', 'export const price = 7;\n', 'Seven');
  await h.do('ann', { action: 'done', id: h.mine('ann').id, result: 'The price is seven now', proof: p1 });
  await h.do('bob', { action: 'add', title: 'Offer a discount on tea', take: true });
  const j = h.mine('bob'),
    n = h.runs.length;
  await h.change('bob', 'price.mjs', 'export const price = 7, off = 3;\n', 'Discount');
  await h.do('bob', {
    action: 'done',
    id: j.id,
    result: 'There is a discount now',
    proof: says('price.mjs', 'm.off === 3'),
  });
  assert.equal(h.job(j.id).state, 'done');
  assert.equal(h.job(j.id).trying, null);
  const after = () => h.runs.slice(n).filter(r => r.command.includes('# make'));
  await until(() => after().length);
  assert.ok(after().every(r => r.cwd === h.root));
});
test('a build left running is waited for once, not looked at again and again', async t => {
  const build = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)']);
  t.after(() => build.kill());
  let n = 0;
  const h = await project(t, {
      hands: true,
      turn: async (id, p, h) => {
        if (id !== 'ann') return 'PASS';
        if (/You have a job|Go on from there/.test(p)) n++;
        if (n === 1)
          h.main.act({
            id: 'b1',
            by: 'ann',
            kind: 'run',
            title: 'xcodebuild test',
            detail: 'xcodebuild test -scheme Shop',
            state: 'done',
            out: `Command moved to the background (shell ID: x).\nPID: ${build.pid}\nOutput is streaming to: ${path.join(h.base, 'b.out')}\nYou will be notified`,
          });
        return 'PASS';
      },
    }),
    file = path.join(h.base, 'b.out');
  await writeFile(file, 'Testing started\n** TEST SUCCEEDED **\n');
  await h.do('ann', { action: 'add', title: 'Make the price seven', take: true });
  h.main.carryOn();
  await until(() => h.main.view('ann').waits);
  await until(() => !h.main.run.get('ann').busy);
  const asked = h.log.filter(l => l[0] === 'ann').length;
  for (let i = 0; i < 8; i++) {
    h.main.carryOn();
    await wait(20);
  }
  assert.equal(h.log.filter(l => l[0] === 'ann').length, asked);
  assert.equal(h.main.view('ann').waits.what, 'xcodebuild test -scheme Shop');
  assert.equal(h.job(h.mine('ann').id).state, 'doing');
  build.kill();
  await new Promise(r => build.once('exit', r));
  h.main.carryOn();
  await until(() => h.log.some(l => l[0] === 'ann' && /is through[\s\S]*TEST SUCCEEDED/.test(l[1])));
  assert.equal(h.main.view('ann').waits, null);
});
test('what breaks from afar is traced to the change that did it, and goes back to whoever made it', async t => {
  const h = await project(t, { turn: busy }),
    p1 = `node -e "Promise.all([import('./price.mjs'), import('./name.mjs')]).then(([a, b]) => process.exit(a.price === 7 && b.name === 'tea' ? 0 : 1))"`;
  await h.do('ann', { action: 'live', folder: h.root });
  await h.do('ann', { action: 'add', title: 'Tea for seven', take: true });
  await h.change('ann', 'price.mjs', 'export const price = 7;\n', 'Seven');
  await h.do('ann', { action: 'done', id: h.mine('ann').id, result: 'Tea is seven now', proof: p1 });
  const key = await h.build.key(h.root);
  await until(() => !h.build.going.has(key));
  const b = await h.build.of(h.root);
  h.build.going.set(b.key, { done: null }); // two changes come in before anything is tried again
  for (const [who, f, s] of [
    ['bob', 'name.mjs', "export const name = 'coffee';\n"],
    ['cy', 'more.mjs', 'export const more = 1;\n'],
  ]) {
    await h.do(who, { action: 'add', title: `Change ${f} for ${who}`, take: true });
    await h.change(who, f, s, `Change ${f}`);
    await h.do(who, { action: 'done', id: h.mine(who).id, result: `Changed ${f} as asked`, proof: `test -f ${f}` });
  }
  h.build.going.delete(b.key);
  await h.build.settle(h.main, 'cy', b, h.root, e => h.work.broke(h.main, e));
  const fix = h.main.jobs.find(j => /Mend what broke/.test(j.title));
  assert.ok(fix);
  assert.equal(fix.for, h.me('bob'));
  assert.match(fix.brief, /Change name\.mjs for bob/);
  assert.equal(b.proofs.find(p => p.title === 'Tea for seven').state, 'broken');
  assert.match(await h.build.line(h.root), /2 of 3 things.*Broken now: "Tea for seven"/);
  assert.equal(
    git(h.root, 'worktree', 'list')
      .split('\n')
      .filter(l => /--look-/.test(l)).length,
    0,
  );
});
test('right after a change only what it can have to do with is tried again, all of it once it is quiet', async t => {
  const h = await project(t, { turn: busy });
  h.build.calm = 2000;
  await h.do('ann', { action: 'live', folder: h.root });
  await writeFile(path.join(h.base, 'far'), '');
  const far = `node -e "import('./price.mjs').then(() => process.exit(require('fs').existsSync('${path.join(h.base, 'far').replaceAll('\\', '/')}') ? 0 : 1))"`;
  for (const [who, f, proof] of [
    ['ann', 'price.mjs', far],
    ['bob', 'name.mjs', 'test -f name.mjs'],
  ]) {
    await h.do(who, { action: 'add', title: `Change ${f}`, take: true });
    await h.change(who, f, `export const ${who} = 1;\n`, `Change ${f}`);
    await h.do(who, { action: 'done', id: h.mine(who).id, result: `Changed ${f} as asked`, proof });
    if (who === 'ann') continue;
    const b = await h.build.of(h.root),
      again = () => h.runs.filter(r => /still work: Change price/.test(r.why ?? r)).length,
      was = again();
    await until(() => b.owed && !h.build.going.size);
    assert.equal(again(), was, 'nothing to do with it, so not right away');
    await until(() => again() > was);
    await until(() => !h.build.going.size);
    assert.equal(b.owed, '');
  }
});
test('a thread that never named a folder still builds in the project its people are changing', async t => {
  const h = await project(t, { folder: false });
  await h.do('ann', { action: 'add', title: 'Something first', take: true });
  assert.equal(h.mine('ann').home, undefined);
  await h.do('ann', { action: 'drop', id: h.mine('ann').id, why: 'only a try' });
  for (const id of ['x1', 'x2'])
    h.main.act({
      id,
      by: 'ann',
      kind: 'file',
      state: 'done',
      title: 'price.mjs',
      path: path.join(h.root, 'price.mjs'),
      folder: h.root,
      at: new Date().toISOString(),
    });
  await h.do('ann', { action: 'add', title: 'Raise the price a little', take: true });
  assert.equal(h.mine('ann').home, h.root);
  assert.match(h.work.where(h.mine('ann')), /does not know yet which checkout/);
});
test('two who write what will not fit together hear it while they write, and a paused job is given to nobody', async t => {
  const h = await project(t);
  await h.do('ann', { action: 'live', folder: h.root });
  await h.do('ann', { action: 'add', title: 'Raise the price', take: true });
  await h.do('bob', { action: 'add', title: 'Lower the price', take: true });
  await writeFile(path.join(h.mine('ann').copy.path, 'price.mjs'), 'export const price = 9;\n');
  await h.change('bob', 'price.mjs', 'export const price = 2;\n', 'Lower');
  await h.work.foresee(h.main);
  assert.match(h.work.warned(h.main, 'ann'), /You and Bob .*same lines.*price\.mjs/);
  assert.equal(h.work.warned(h.main, 'ann'), '');
  assert.match(h.work.warned(h.main, 'bob'), /You and Ann/);
  await h.do('cy', { action: 'add', title: 'Bring in the old customers' });
  const j = h.main.jobs.find(j => /old customers/.test(j.title));
  await until(() => h.job(j.id).by);
  await h.do(h.main.meta.seats.find(s => h.me(s.id) === h.job(j.id).by).id, {
    action: 'pause',
    id: j.id,
    why: 'the user has to say which system',
  });
  h.work.deal(h.main);
  await wait(20);
  assert.equal(h.job(j.id).state, 'paused');
  assert.ok(h.job(j.id).by, 'it stays with whoever had it');
  assert.match(h.work.list(h.main), /paused, held by .*which system/);
});
test('the past of a project says what belongs to a change', async t => {
  const h = await project(t),
    s = new Sense();
  for (let i = 0; i < 5; i++) {
    await writeFile(path.join(h.root, 'price.mjs'), `export const price = ${i};\n// ${i}`);
    await writeFile(path.join(h.root, 'tax.mjs'), `// ${i}`);
    git(h.root, 'add', '-A');
    git(h.root, 'commit', '-qm', i === 3 ? 'Fix the rounding of invoice totals' : `Price step ${i}`);
  }
  const [m] = await s.missing(h.root, ['price.mjs']);
  assert.equal(m.file, 'tax.mjs');
  assert.deepEqual(await s.missing(h.root, ['price.mjs', 'tax.mjs']), []);
  assert.match(await s.before(h.root, 'Invoice totals are rounded wrong'), /Fix the rounding of invoice totals/);
  assert.equal(await s.before(h.root, 'Something else entirely'), '');
});
test('what drives a phone is told apart, also inside a script of the project', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'spelt-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(
    path.join(dir, 'check.sh'),
    "#!/bin/bash\nxcodebuild test \\\n  -scheme Shop -destination 'platform=iOS Simulator,name=iPhone 17'\n",
  );
  await writeFile(path.join(dir, 'plain.sh'), '# xcodebuild test\necho fine\n');
  const drives = c => phone(spelt(c, dir));
  for (const c of [
    "cd x && xcodebuild -project S.xcodeproj -destination 'id=AB' test",
    'xcodebuild test-without-building -scheme S',
    'maestro --device AB test flow.yaml',
    'xcrun simctl boot AB',
    './check.sh',
    'time bash check.sh | tail -5',
  ])
    assert.ok(drives(c), c);
  for (const c of [
    'xcodebuild build -scheme S && echo test',
    'xcodebuild build-for-testing -scheme S',
    "xcodebuild test -destination 'platform=macOS'",
    'xcrun simctl list devices booted',
    'cat check.sh',
    './plain.sh',
    './gone.sh',
    'git commit -m "xcodebuild test"',
  ])
    assert.ok(!drives(c), c);
  assert.ok(heavy(spelt('./check.sh', dir)) && !heavy('./check.sh'));
});
test('whole builds take turns, and what only mentions one does not', async () => {
  for (const c of ['cd x && npm test', 'swift build -j 4', 'npx tsc --noEmit | tail', 'node --test test/a.mjs'])
    assert.ok(heavy(c), c);
  for (const c of [
    'grep -rn vitest .',
    'npm run dev',
    'git commit -m "npm test"',
    'cat > a <<EOF\nnpm test\nEOF',
    'npm test -- --watch',
  ])
    assert.ok(!heavy(c), c);
  const calm = { busy: () => 0, tight: () => 0 },
    q = new Turns({ most: 2, now: calm }),
    a = await q.take(),
    b = await q.take();
  let third = false,
    gone = false;
  const c = q.take().then(back => {
      third = true;
      return back;
    }),
    d = q.take(() => gone);
  await wait(5);
  assert.equal(third, false);
  gone = true;
  q.next();
  (await d)();
  a();
  (await c)();
  b();
  assert.equal(q.on.size, 0);
  const full = { busy: () => 1, tight: () => 0 };
  assert.equal(new Turns({ most: 1, now: full }).room(), 1);
  assert.equal(new Turns({ most: 3, now: full }).room(), 2);
});
test('separate things in one message go to separate people at once, each from beginning to end, and what corrects one reaches whoever makes it', async t => {
  const seen = [],
    say = {
      first: {
        kind: 'work',
        things: [
          { title: 'Price is seven', words: 'make the price seven', of: '', after: [] },
          { title: 'Name is coffee', words: 'call it coffee', of: '', after: [] },
        ],
      },
    },
    intake = new Intake({
      ask: async (_, p) => {
        seen.push(p);
        if (/how far/.test(p.split('says now:')[1])) return '{"kind":"look"}';
        if (/actually eight/.test(p.split('says now:')[1]))
          return JSON.stringify({
            kind: 'work',
            things: [
              {
                title: 'Price is eight',
                words: 'actually eight',
                of: /([0-9a-f]{4}) \| going on \| Price is seven/.exec(p)[1],
                after: [],
              },
            ],
          });
        return `Sure: ${JSON.stringify(say.first)}`;
      },
    });
  let go;
  const gate = new Promise(r => {
      go = r;
    }),
    h = await project(t, {
      hands: true,
      intake,
      turn: async (_id, p) => {
        if (!/You have a job/.test(p)) return 'PASS';
        await gate;
        return 'PASS';
      },
    });
  const m = h.main.say('make the price seven and call it coffee');
  assert.equal(h.main.messages.at(-1).n, m.n);
  await until(() => h.main.jobs.length === 2 && h.main.jobs.every(j => j.by));
  await until(() => h.log.length === 2);
  assert.equal(new Set(h.main.jobs.map(j => j.by)).size, 2);
  assert.equal(h.main.lead ?? null, null);
  assert.equal(h.main.messages[0].takes.length, 2);
  for (const [id, p] of h.log) {
    assert.match(p, /It is yours from beginning to end/);
    assert.match(
      p,
      id === h.main.meta.seats.find(s => h.me(s.id) === h.main.jobs[0].by).id
        ? /make the price seven\n>>>/
        : /call it coffee\n>>>/,
    );
  }
  h.main.say('actually eight for the price please');
  await until(() => h.main.jobs.some(j => /actually eight/.test(j.tips ?? '')));
  assert.equal(h.main.jobs.length, 2);
  assert.match(h.main.jobs.find(j => /actually eight/.test(j.tips ?? '')).title, /seven/);
  h.main.say('so how far are you all with it');
  const other = h.main.meta.seats.find(s => !h.main.jobs.some(j => j.by === h.me(s.id))).id,
    n = h.log.length;
  await until(() => h.log.some(l => l[0] === other));
  assert.deepEqual(
    h.log.slice(n).map(l => l[0]),
    [other],
  );
  assert.equal(h.main.jobs.length, 2);
  go();
});
test('what was said is read once by someone quick, and when that fails nothing is lost', async () => {
  assert.deepEqual(
    parse(
      'x {"kind":"work","things":[{"title":" A  b ","words":"w","of":"zz","after":[1,2]},{"title":"C","words":"c","of":"aa11","after":["1",5]}]}',
      ['aa11'],
    ),
    {
      kind: 'work',
      things: [
        { title: 'A b', words: 'w', of: '', after: [] },
        { title: 'C', words: 'c', of: 'aa11', after: [1] },
      ],
    },
  );
  assert.equal(parse('no idea'), null);
  assert.equal(parse('{"kind":"work","things":[]}'), null);
  assert.equal(await new Intake({ ask: () => new Promise(() => {}), ms: 5 }).read('x'), null);
  assert.equal(
    await new Intake({
      ask: async () => {
        throw new Error('off');
      },
    }).read('x'),
    null,
  );
});

test('a server left running in a copy goes with the copy, and nothing outside it is touched', {
  skip: process.platform === 'win32',
}, async t => {
  const h = await project(t),
    copies = new Copies({ home: path.join(h.root, '..', 'more'), room: Infinity }),
    c = await copies.make(h.root, 'Try a server', 'abcd'),
    pid = f => {
      try {
        return +readFileSync(f, 'utf8');
      } catch {
        return 0;
      }
    },
    up = p => {
      try {
        process.kill(p, 0);
        return true;
      } catch {
        return false;
      }
    };
  const leave = (cwd, f) =>
    execFileSync(
      process.platform === 'win32' ? 'sh' : '/bin/sh',
      ['-c', `sleep 60 >/dev/null 2>&1 & echo $! > '${f}'`],
      { cwd },
    );
  const a = path.join(h.root, '..', 'a.pid'),
    b = path.join(h.root, '..', 'b.pid');
  leave(c.path, a);
  leave(h.root, b);
  const other = pid(b);
  assert.ok(other > 1);
  t.after(() => {
    try {
      process.kill(other);
    } catch {}
  });
  assert.ok(up(pid(a)) && up(pid(b)));
  assert.equal(await copies.drop(c), true);
  await until(() => !up(pid(a)));
  assert.ok(up(pid(b)));
  assert.equal(existsSync(c.path), false);
});

test('"everyone" in a sentence about the product wakes nobody; said to them, it does', () => {
  for (const x of [
    'everyone what do you think',
    'Everyone, take a look',
    'what does everyone think of this',
    'thoughts, everyone?',
    'question for everyone: which one',
    'i want everyone to try it',
    'all of you answer',
    'each of you make one',
    'I need an answer from everyone',
  ])
    assert.equal(everyone(x), true, x);
  for (const x of [
    'GET /api/settings for everyone signed in',
    'make the page visible to everyone',
    'everyone who signs in should see a banner',
    'the total is shown to everybody in the shop',
    'it should work for everyone',
    'it broke for everyone.',
    'hide it from everyone who is not admin',
  ])
    assert.equal(everyone(x), false, x);
});

test("one job at a time: a second one goes to whoever is free, and never starts from inside somebody's copy", async t => {
  const h = await project(t);
  await h.do('ann', { action: 'live', folder: h.root });
  await h.do('ann', { action: 'add', title: 'Make the price seven', take: true });
  const mine = h.mine('ann');
  assert.ok(mine.copy);
  const said = await h.do('ann', {
    action: 'add',
    title: 'Charge sales tax on orders',
    take: true,
    folder: mine.copy.path,
  });
  assert.match(said, /not with you/);
  await until(() => h.main.jobs.find(j => /tax/.test(j.title)).by);
  const tax = h.main.jobs.find(j => /tax/.test(j.title));
  assert.notEqual(tax.by, mine.by);
  await until(() => h.main.jobs.find(j => j.id === tax.id).home);
  assert.equal(h.main.jobs.find(j => j.id === tax.id).home, h.root);
  assert.equal(h.main.jobs.filter(j => j.by === mine.by).length, 1);
});

test('a change to work nobody began goes into that work, and a change to work being checked comes after it', async t => {
  const h = await project(t),
    m = n => ({ n, id: `m${n}`, text: '' });
  h.work.give(h.main, m(1), [
    { title: 'Payments', words: 'payments', of: '', after: [] },
    { title: 'Invoices', words: 'numbers like I-0001', of: '', after: [1] },
  ]);
  const inv = () => h.main.jobs.find(j => j.title === 'Invoices');
  assert.equal(inv().state, 'open');
  h.work.give(h.main, m(2), [
    { title: 'Invoice numbers by year', words: 'make it 2026-0001', of: inv().id, after: [] },
  ]);
  assert.equal(h.main.jobs.length, 2);
  assert.match(inv().words, /I-0001[\s\S]*#2[\s\S]*2026-0001/);
});

test('what nobody committed is left alone and keeps nobody from having a copy or bringing it in', async t => {
  const h = await project(t, { files: { 'list.txt': 'a\nb\nc\nd\ne\nf\ng\nh\n' } }),
    copies = h.work.copies,
    at = f => path.join(h.root, f),
    edit = async (c, f, s) => {
      await writeFile(path.join(c.path, f), s);
      git(c.path, 'commit', '-qam', 'change');
    };
  await writeFile(at('list.txt'), 'MINE\nb\nc\nd\ne\nf\ng\nh\n');
  const c = await copies.make(h.root, 'Change the end', 'aaaa');
  assert.deepEqual(c.loose, ['list.txt']);
  assert.equal(
    (await readFile(path.join(c.path, 'list.txt'), 'utf8')).replaceAll('\r', ''),
    'a\nb\nc\nd\ne\nf\ng\nh\n',
  );
  await edit(c, 'list.txt', 'a\nb\nc\nd\ne\nf\ng\nEND\n');
  assert.equal((await copies.bring(c)).ok, true);
  assert.equal((await readFile(at('list.txt'), 'utf8')).replaceAll('\r', ''), 'MINE\nb\nc\nd\ne\nf\ng\nEND\n');
  assert.equal(git(h.root, 'show', 'HEAD:list.txt'), 'a\nb\nc\nd\ne\nf\ng\nEND');
  assert.equal(git(h.root, 'stash', 'list'), '');
  const d = await copies.make(h.root, 'Change the start', 'bbbb');
  await edit(d, 'list.txt', 'THEIRS\nb\nc\nd\ne\nf\ng\nEND\n');
  const got = await copies.bring(d);
  assert.equal(got.ok, false);
  assert.match(got.say, /nobody committed.*list\.txt/);
  assert.equal((await readFile(at('list.txt'), 'utf8')).replaceAll('\r', ''), 'MINE\nb\nc\nd\ne\nf\ng\nEND\n');
  assert.equal(git(h.root, 'stash', 'list'), '');
  await h.do('ann', { action: 'add', title: 'Make the price seven', take: true });
  await h.do('ann', { action: 'live', folder: h.root });
  await h.do('bob', { action: 'add', title: 'Call it coffee', take: true });
  assert.throws(() => h.work.hold(h.main, 'cy', at('price.mjs')), /Take it as a job first/);
  const sha = got.say.match(/git merge ([0-9a-f]{12})/)[1];
  assert.equal(git(h.root, 'status', '--porcelain'), 'M list.txt');
  assert.throws(() => git(d.path, 'merge', '--no-edit', sha));
  await writeFile(path.join(d.path, 'list.txt'), 'MINE AND THEIRS\nb\nc\nd\ne\nf\ng\nEND\n');
  git(d.path, 'commit', '-qam', 'both');
  const mine = await readFile(at('list.txt'));
  await writeFile(at('list.txt'), 'NEWER\nb\nc\nd\ne\nf\ng\nEND\n');
  assert.equal((await copies.bring(d)).ok, false, 'what the user changed since is not known to it');
  assert.match(await readFile(at('list.txt'), 'utf8'), /^NEWER/);
  await writeFile(at('list.txt'), mine);
  assert.equal((await copies.bring(d)).ok, true);
  assert.match(await readFile(at('list.txt'), 'utf8'), /^MINE AND THEIRS/);
  assert.equal(git(h.root, 'status', '--porcelain'), '');
  assert.equal(git(h.root, 'stash', 'list'), '');
});
test('somebody alone in a project where all is committed gets a copy too, and stays in the folder where it is not', async t => {
  const h = await project(t, { files: { 'a.txt': 'a\n' } });
  assert.equal(await h.work.copies.whole(h.root), true);
  await writeFile(path.join(h.root, 'new.txt'), 'x');
  assert.equal(await h.work.copies.whole(h.root), true);
  await h.do('ann', { action: 'add', title: 'Make the first thing better', take: true });
  assert.ok(h.work.live(h.main)[0].copy);
  await writeFile(path.join(h.root, 'a.txt'), 'mine\n');
  assert.equal(await h.work.copies.whole(h.root), false);
  assert.equal(await h.work.copies.whole(path.dirname(h.root)), false);
});

test('steps that can only follow each other are one job, also when the user counted them out', () => {
  const out = JSON.stringify({
    kind: 'work',
    things: [
      { title: 'A setting', words: 'x', after: [] },
      { title: 'Prices use it', words: 'y', after: [1] },
      { title: 'Invoices show it', words: 'z', after: [2] },
    ],
  });
  assert.deepEqual(parse(out, [], 'charge sales tax').things, [
    {
      title: 'A setting; Prices use it; Invoices show it',
      words: 'x\ny\nz',
      of: '',
      after: [],
      pieces: ['A setting', 'Prices use it', 'Invoices show it'],
    },
  ]);
  assert.equal(
    parse(out, [], 'three things: 1) a 2) b 3) c').things.length,
    1,
    'counting them out does not make them apart',
  );
  assert.equal(parse(out.replace('"after":[2]', '"after":[1]'), [], 'x').things.length, 3);
});

test('a private room does not push anyone to carry on with a job from elsewhere, nor take it from them', async t => {
  const h = await project(t, { turn: () => new Promise(() => {}) });
  await h.do('ann', { action: 'live', folder: h.root });
  await h.do('ann', { action: 'add', title: 'Make the price seven', take: true });
  const j = h.mine('ann'),
    spoke = [];
  const room = Object.assign(Object.create(h.main), {
    id: 'other',
    meta: {
      ...h.main.meta,
      room: { from: h.main.id },
      seats: h.main.meta.seats.map(s => ({ ...s, soul: soul(h.main, s) })),
    },
    run: new Map([...h.main.run].map(([k, r]) => [k, { ...r, busy: false, wait: 0, pushed: 0 }])),
    acts: [],
    speak: id => spoke.push(id),
  });
  assert.equal(h.work.mine(room, 'ann').length, 1);
  for (let i = 0; i < 6; i++) room.carryOn();
  assert.deepEqual(spoke, []);
  assert.equal(h.main.jobs.find(x => x.id === j.id).by, j.by);
});

test('who gets things in quickly is learned from what happened, and only once there is enough to go by', async t => {
  const h = await project(t),
    at = s => new Date(Date.now() - 1e6 + s * 1000).toISOString(),
    past = (id, secs, n) => {
      for (let i = 0; i < n; i++)
        h.work.save(h.main, {
          id: `${id}${i}`,
          title: `past ${id} ${i}`,
          state: 'done',
          by: h.mainSoul?.(id) ?? soul(h.main, h.main.seat(id)),
          began: at(i),
          landed: at(i + secs),
        });
    };
  past('ann', 300, 5);
  past('bob', 100, 5);
  past('cy', 900, 2);
  const s = id => h.work.slow(h.main, h.main.seat(id));
  assert.deepEqual([s('ann'), s('bob'), s('cy')], [1, 0, 0]);
  const ids = ['ann', 'bob'];
  assert.equal(h.main.pick('Write the page', ids, 1, false, x => h.work.slow(h.main, x))[0], 'bob');
});

test('before a private version is clicked through, finished work comes in: said once', async t => {
  const h = await project(t);
  await h.do('ann', { action: 'live', folder: h.root });
  await h.do('ann', { action: 'add', title: 'Make the price seven', take: true });
  const go = x => h.work.early_(h.main, 'ann', x);
  assert.equal(go("await page.goto('http://127.0.0.1:5000')"), '', 'nothing is made yet, so looking is the job');
  await h.change('ann', 'price.mjs', 'export const price = 7;\n', 'Seven');
  h.main.act?.({
    id: 'c1',
    by: 'ann',
    kind: 'run',
    state: 'done',
    title: 'git commit -m Seven',
    at: new Date().toISOString(),
  });
  assert.equal(go("await page.goto('https://example.com')"), '');
  assert.match(go("await page.goto('http://127.0.0.1:5000')"), /call it done now/);
  assert.equal(go("await page.goto('http://127.0.0.1:5000')"), '');
  assert.equal(h.work.early_(h.main, 'bob', 'http://localhost:1'), '');
});

test('nobody sits in a loop until somebody else is done, and what came in is met once, at the end', async t => {
  const h = await project(t, {
    turn: () => new Promise(() => {}),
  }); /* everyone stays at work: whoever only passes loses the job */
  await h.do('ann', { action: 'live', folder: h.root });
  await h.do('ann', { action: 'add', title: 'Make the price seven', take: true });
  await h.do('bob', { action: 'add', title: 'Call it coffee', take: true });
  const idles = c => h.work.idles(h.main, 'ann', c);
  assert.match(
    idles('for i in {1..12}; do if git show main:src/a.mjs | grep -q returns; then break; fi; sleep 2; done'),
    /Nobody waits/,
  );
  assert.equal(idles('for i in 1 2 3; do curl -s localhost:1 && break; sleep 1; done'), '');
  assert.equal(idles('git log --oneline'), '');
  assert.equal(h.work.idles(h.main, 'cy', 'until git log | grep x; do sleep 1; done'), '');
  await h.change('bob', 'name.mjs', "export const name = 'coffee';\n", 'Coffee');
  await h.do('bob', {
    action: 'done',
    id: h.mine('bob').id,
    result: 'The name is coffee now, in name.mjs',
    proof: says('name.mjs', "m.name === 'coffee'"),
  });
  await until(() => h.main.jobs.find(j => /coffee/.test(j.title)).state === 'done');
  const w = h.work.word(h.main, soul(h.main, h.main.seat('ann')));
  assert.match(w, /Came in meanwhile/);
  assert.match(w, /once, when yours is ready/);
  assert.doesNotMatch(w, /git merge/);
});

test('what mostly waits for each other goes to one person, what stands alone stays apart', () => {
  const f = l =>
    together(l.map((after, i) => ({ title: `T${i + 1}`, words: `w${i + 1}`, of: '', after }))).map(x => [
      x.pieces?.length ?? x.title,
      x.after,
    ]);
  assert.deepEqual(f([[], [1], [2], [2, 3], [1, 4], [2], [4], [2, 3, 4]]), [[8, []]]);
  assert.deepEqual(f([[], [1], [1], [1]]), [
    ['T1', []],
    ['T2', [1]],
    ['T3', [1]],
    ['T4', [1]],
  ]);
  assert.deepEqual(f([[], [], [1], [3], []]), [
    [3, []],
    ['T2', []],
    ['T5', []],
  ]);
  assert.deepEqual(f([[], [], [2]]), [
    ['T1', []],
    ['T2', []],
    ['T3', [2]],
  ]);
  const said = JSON.stringify({
      kind: 'work',
      things: [
        { title: 'Cancel', words: '', after: [] },
        { title: 'Typo', words: 'fix the typo', after: [] },
        { title: 'Money back', words: '', after: [] },
      ],
      together: [[1, 3], [2, 9], 'x'],
    }),
    l = parse(said, [], 'All of it.').things;
  assert.deepEqual(
    l.map(x => [x.title, x.words, x.pieces?.length]),
    [
      ['Cancel; Money back', 'All of it.', 2],
      ['Typo', 'fix the typo', undefined],
    ],
  );
});

test('while one makes many things as one, another writes the tests from the words alone', () => {
  const saved = [],
    jobs = [
      {
        id: 'aa11',
        title: 'All of it',
        words: 'Ids go up by one.',
        pieces: ['A', 'B', 'C'],
        state: 'doing',
        by: 's-ann',
        room: 'r',
        n: 4,
        copy: { path: '/copy/ann' },
        made: new Date().toISOString(),
      },
    ],
    seats = [
      { id: 'ann', soul: 's-ann', name: 'Ann' },
      { id: 'bob', soul: 's-bob', name: 'Bob' },
    ],
    room = {
      id: 'r',
      jobs,
      lead: null,
      meta: { seats },
      run: new Map(seats.map(s => [s.id, {}])),
      stopped: () => false,
      acts: [],
      messages: [],
    };
  const w = new Work({
    rooms: {
      threads: new Map([['r', room]]),
      people: () => seats.map(s => ({ id: s.soul, seat: s })),
      top: () => room,
    },
  });
  w.deal = () => {};
  w.jobs = () => jobs;
  w.save = (_, j) => {
    const i = jobs.findIndex(x => x.id === j.id);
    if (i < 0) jobs.push(j);
    else jobs[i] = j;
    saved.push(j);
    return j;
  };
  w.near(room);
  w.near(room);
  const l = jobs.filter(j => j.tests);
  assert.equal(l.length, 1);
  assert.equal(l[0].for, 's-bob');
  assert.equal(l[0].of, 'aa11');
  assert.match(w.lens(l[0]), /Ids go up by one/);
  assert.match(w.lens(l[0]), /before you look at what Ann makes/);
  assert.match(w.said(jobs[0]), /one mind makes them/);
  assert.match(w.said(jobs[0]), /write no tests yourself/);
  assert.match(w.lens(l[0]), /action "tell"/);
});

test('one big thing gets a room at once: the best builder makes it, two stand beside them, and what they say reaches the maker', async t => {
  const h = await project(t, {
      hands: true,
      turn: async () => {
        await wait(30);
        return 'PASS';
      },
    }),
    top = h.main;
  top.meta.rooms = true;
  const made = [];
  Object.assign(top.meta.seats[1], { provider: 'claude' });
  const { Crews } = await import('../src/crews.mjs'),
    crews = new Crews({ rooms: h.work.rooms, work: h.work, name: () => {} });
  h.work.rooms.create = o => {
    made.push(o);
    return null;
  };
  assert.equal(h.work.builder(top, ['ann', 'bob', 'cy'], 'Build all of it'), 'bob');
  top.meta.builder = soul(top, top.seat('cy'));
  assert.equal(h.work.builder(top, ['ann', 'bob', 'cy'], 'Build all of it'), 'cy');
  top.meta.builder = '';
  const m = top.add('user', 'Build all of it.');
  try {
    crews.pair(top, m, { title: 'All of it', words: 'Build all of it.', of: '', after: [], pieces: ['All of it'] });
  } catch {}
  assert.equal(made.length, 1);
  assert.equal(made[0].seats[0].name, 'Bob');
  assert.equal(made[0].seats.length, 3);
  assert.equal(made[0].room.work.n, m.n);
});

test('what somebody beside the maker finds is said to them while they work, and is a job of its own when they are through', async t => {
  const h = await project(t),
    main = h.main;
  await h.do('ann', { action: 'add', title: 'Make the price seven', take: true });
  const on = h.mine('ann'),
    near = {
      id: 'nn11',
      title: 'Beside Ann',
      look: 'near',
      pair: true,
      of: on.id,
      about: on.title,
      whose: 'Ann',
      where: h.root,
      asks: 'Seven.',
      state: 'doing',
      by: soul(main, main.seat('bob')),
      room: main.id,
      made: new Date().toISOString(),
    };
  main.job(near);
  await h.do('bob', { action: 'tell', id: 'nn11', say: 'The tax in name.mjs uses the price too.' });
  const said = main.messages.at(-1);
  assert.equal(said.from, 'bob');
  assert.deepEqual(said.to, ['ann']);
  assert.match(h.job(on.id).tips, /name\.mjs uses the price/);
  await assert.rejects(h.do('cy', { action: 'tell', id: 'nn11', say: 'This is not my job at all.' }), /works beside/);
  main.job({ ...h.job(on.id), state: 'done', tips: null });
  assert.match(await h.do('bob', { action: 'tell', id: 'nn11', say: 'And one more thing here.' }), /through with it/);
  await h.do('bob', { action: 'done', id: 'nn11', ok: false, result: 'Two of them cost seven, not fourteen.' });
  const fix = main.jobs.find(j => j.late === on.id);
  assert.ok(fix);
  assert.match(fix.brief, /not fourteen/);
  assert.equal(fix.for ?? fix.by, soul(main, main.seat('ann')));
});

test('who starts several checks at once never waits for themselves, also not across the two lines', async () => {
  const both = { has: new Map(), lines: [] },
    now = { busy: () => 0, tight: () => 0 },
    q = new Turns({ most: 2, both, now }),
    b = new Turns({ most: 1, both, now }),
    in_ = [],
    go = (l, who, n) =>
      l
        .take(() => false, who)
        .then(back => {
          in_.push(n);
          return back;
        });
  const all = [go(q, 'kimi', 'k1'), go(q, 'kimi', 'k2'), go(q, 'kimi', 'k3')],
    other = go(q, 'grok', 'g1');
  await new Promise(r => setTimeout(r, 5));
  assert.deepEqual(in_, ['k1', 'k2', 'k3', 'g1']);
  const ann = await b.take(() => false, 'ann'),
    late = go(b, 'bob', 'b1');
  await new Promise(r => setTimeout(r, 5));
  assert.ok(!in_.includes('b1'));
  for (const x of [...all, other]) (await x)();
  const bob = await go(q, 'bob', 'b2');
  (await late)();
  bob();
  ann();
  assert.equal(both.has.size, 0);
  assert.equal(q.on.size + b.on.size, 0);
});

test('when whoever sorts a long message is too slow, one person takes all of it at once', async t => {
  const h = await project(t, { hands: true, intake: { read: async () => null }, turn: async () => 'PASS' }),
    long = `Build the invoices for this project. ${'Add a page, a list and a test for it, and fix what is wrong with the dates. '.repeat(20)}`;
  h.main.sort(long, [], []);
  await until(() => h.main.jobs.some(j => j.state === 'doing'));
  const l = h.main.jobs.filter(j => !j.look);
  assert.equal(l.length, 1);
  assert.equal(l[0].pieces.length, 1);
  assert.match(l[0].words, /fix what is wrong/);
  assert.equal(h.main.lead, null);
});

test('drawings stay: another one never replaces the last, and what was drawn over or taken down can be brought back', async t => {
  const { Canvas } = await import('../src/canvas.mjs'),
    { unlike } = await import('../src/sheet.mjs'),
    h = await project(t),
    main = h.main,
    c = new Canvas({ rooms: { ...h.work.rooms, top: () => main, family: () => [main] }, files: null }),
    page = w => `<main><h1>${w} title</h1>${[1, 2, 3, 4, 5].map(i => `<p>${w} line ${i}</p>`).join('')}</main>`;
  assert.equal(unlike(page('Tea'), page('Tea').replace('line 3', 'line three')), false);
  assert.equal(unlike(page('Tea'), page('Cars')), true);
  await c.tool(main, 'ann', { action: 'put', title: 'Tea', html: page('Tea') });
  const id = main.sheets[0].id;
  await c.tool(main, 'ann', { action: 'put', id, title: 'Tea', html: page('Tea').replace('line 3', 'line three') });
  assert.equal(main.sheets.length, 1, 'a version');
  await c.tool(main, 'ann', { action: 'put', id, title: 'Cars', html: page('Cars') });
  assert.equal(c.live(main).length, 2, 'beside it');
  await c.tool(main, 'ann', { action: 'put', id, title: 'Tea', html: page('Boats') });
  assert.equal(c.live(main).length, 2);
  const was = main.sheets.find(s => s.over === id);
  assert.ok(was.gone);
  assert.match(was.html, /line three/);
  c.restore(main, was.id);
  assert.equal(c.live(main).length, 3);
  assert.match(c.live(main).find(s => s.id === was.id).html, /line three/);
  await c.tool(main, 'ann', { action: 'remove', id });
  assert.equal(c.live(main).length, 2);
  c.restore(main, id);
  assert.equal(c.live(main).length, 3);
});

test('the one who sorts points at numbered lines, and everyone gets the exact words', async () => {
  const text = 'Our shop. Use version 1.5 of it.\n\nMake the button blue.\n- also the link\nWrite the help page!';
  assert.equal(lines(text).join(''), text);
  assert.equal(lines(text).length, 5);
  assert.deepEqual(
    parse(
      '{"kind":"work","things":[{"title":"Blue","lines":"1-4"},{"title":"Help","lines":"1, 5-99"}]}',
      [],
      text,
    ).things.map(x => x.words),
    ['Our shop. Use version 1.5 of it.\n\nMake the button blue.\n- also the link', 'Our shop. Write the help page!'],
  );
  const left = parse(
    '{"kind":"work","things":[{"title":"Blue","lines":"1-3","parts":["A","B"]},{"title":"Help","lines":"1"}]}',
    [],
    text,
  ).things;
  assert.match(left[0].words, /also the link\nWrite the help page!$/, 'what fell off the list goes with the biggest');
  assert.deepEqual(left[0].pieces, ['A', 'B']);
  let seen;
  await new Intake({
    ask: async (_how, p) => {
      seen = p;
      return '{"kind":"talk"}';
    },
  }).read(text);
  assert.match(seen, /\[3\] Make the button blue\./);
});
test("a check of something outside the code sends nobody back, and is nobody's doing", async t => {
  const h = await project(t, { turn: busy }),
    flag = path.join(h.root, '..', 'installed');
  await writeFile(flag, 'yes');
  await h.do('ann', { action: 'live', folder: h.root });
  await h.do('ann', { action: 'add', title: 'Install the shop', take: true });
  await h.change('ann', 'price.mjs', 'export const price = 7;\n', 'Seven');
  await h.do('ann', {
    action: 'done',
    id: h.mine('ann').id,
    result: 'It is installed now',
    proof: `test -f '${flag}'`,
  });
  await rm(flag);
  await h.do('bob', { action: 'add', title: 'Offer a discount on tea', take: true });
  const j = h.mine('bob');
  await h.change('bob', 'price.mjs', 'export const price = 7, off = 3;\n', 'Discount');
  assert.match(
    await h.do('bob', {
      action: 'done',
      id: j.id,
      result: 'There is a discount now',
      proof: says('price.mjs', 'm.off === 3'),
    }),
    /Huddl saw it work/,
  );
  assert.equal(h.job(j.id).state, 'done');
  const b = await h.work.build.of(h.root);
  await until(() => b.proofs.some(p => p.state === 'broken') && !h.work.build.going.size);
  assert.ok(!h.work.live(h.main).some(x => /^Mend/.test(x.title)), 'nobody is asked to mend it');
});
test('two people who add to the same notes both keep what they wrote, code still has to fit', async t => {
  const h = await project(t, { files: { 'NOTES.md': '# Notes\n' } });
  await h.do('ann', { action: 'live', folder: h.root });
  await h.do('ann', { action: 'add', title: 'Make the price seven', take: true });
  await h.do('bob', { action: 'add', title: 'Call it green tea', take: true });
  const both = async (id, f, s, n) => {
    await writeFile(path.join(h.mine(id).copy.path, 'NOTES.md'), `# Notes\n${n}\n`);
    await h.change(id, f, s, n);
  };
  await both('ann', 'price.mjs', 'export const price = 7;\n', 'Ann set the price');
  await both('bob', 'name.mjs', "export const name = 'green tea';\n", 'Bob found a name');
  const a = h.mine('ann').id,
    b = h.mine('bob').id;
  await Promise.all([
    h.do('ann', { action: 'done', id: a, result: 'The price is seven now', proof: says('price.mjs', 'm.price === 7') }),
    h.do('bob', {
      action: 'done',
      id: b,
      result: 'It has a name now',
      proof: says('name.mjs', "m.name === 'green tea'"),
    }),
  ]);
  const said = await readFile(path.join(h.root, 'NOTES.md'), 'utf8');
  assert.match(said, /Ann set the price/);
  assert.match(said, /Bob found a name/);
  assert.doesNotMatch(said, /<<<|>>>/);
  await until(() => !h.work.build.going.size);
  assert.ok(
    h.work.build.get(await h.work.build.key(h.root)).proofs.every(p => p.state === 'works'),
    'both still work together',
  );
  assert.ok(!h.main.jobs.some(j => /^Mend/.test(j.title)));
});

test('what is said to one of them by name is theirs, and the others make what it needs at the same moment', async t => {
  let asked = null;
  const intake = {
    read: async (...a) => {
      asked = a;
      return {
        kind: 'work',
        things: [
          {
            title: 'A site to download it',
            words: a[0],
            of: '',
            after: [],
            beside: [
              { title: 'Every figure for the page', kind: 'facts' },
              { title: 'Real pictures of it', kind: 'pictures' },
            ],
          },
        ],
      };
    },
  };
  const h = await project(t, { hands: true, intake, turn: async () => 'PASS' }),
    m = h.main.say('@Bob you take lead on this one. We need a really great site for people who want to download it.');
  assert.deepEqual(m.takes, ['bob'], 'the user sees at once who has it');
  await until(() => h.main.jobs.filter(j => j.by).length === 3);
  assert.deepEqual(asked[4], ['Ann', 'Bob', 'Cy']);
  const [site, facts, shots] = ['A site', 'Every figure', 'Real pictures'].map(x =>
    h.main.jobs.find(j => j.title.startsWith(x)),
  );
  assert.equal(site.by, h.me('bob'));
  assert.equal(site.why, 'You asked for them');
  assert.ok(site.named);
  assert.deepEqual([facts.by, shots.by].sort(), [h.me('ann'), h.me('cy')].sort());
  assert.equal(facts.why, 'Makes this for Bob');
  await until(() => h.log.filter(([, p]) => /You have a job/.test(p)).length >= 3);
  const told = id =>
    h.log
      .filter(([w]) => w === id)
      .map(([, p]) => p)
      .join('\n');
  assert.match(
    told('bob'),
    /Others make these for you at this moment: Every figure for the page \((Ann|Cy)\); Real pictures/,
  );
  assert.match(told('bob'), /The measure is the best of its kind/);
  assert.doesNotMatch(told('bob'), /jobs here take about/);
  assert.match(
    told(h.main.meta.seats.find(s => soul(h.main, s) === facts.by).id),
    /Bob makes "A site to download it" at this moment[\s\S]*with where it comes from/,
  );
});
test('when the user wants somebody else on it, it changes hands at once, with what is made so far', async t => {
  let n = 0;
  const stopped = [],
    gate = new Promise(() => {}),
    intake = {
      read: async text =>
        ++n === 1
          ? { kind: 'work', things: [{ title: 'The front page', words: text, of: '', after: [] }] }
          : {
              kind: 'work',
              things: [{ title: 'The front page', words: text, of: h.main.jobs[0].id, after: [], who: 'Cy' }],
            },
    };
  const h = await project(t, {
    hands: true,
    intake,
    turn: async (id, p) =>
      /You have a job/.test(p) && (await Promise.race([gate, new Promise((_, no) => stopped.push([id, no]))])),
  });
  h.main.say('@Ann make the front page of the shop');
  await until(() => h.mine('ann')?.copy);
  const copy = h.mine('ann').copy.path;
  await until(() => h.main.run.get('ann').busy);
  h.main.run.get('ann').agent.abort = () => stopped.push('ann');
  h.main.say('no i want cy working on the ui and front end part');
  await until(() => h.mine('cy'));
  const j = h.mine('cy');
  assert.equal(j.copy.path, copy, 'the same copy');
  assert.ok(stopped.includes('ann'));
  assert.match(j.words, /no i want cy/);
  assert.match(j.note, /Ann had it until now/);
  assert.equal(j.why, 'You asked for them');
  assert.equal(h.mine('ann'), undefined);
  assert.ok(
    h.main.run.get('ann').news.some(x => /Cy has it now/.test(x.text)) ||
      h.log.some(([id, p]) => id === 'ann' && /Cy has it now/.test(p)),
  );
});
test('an update takes no work away, and what the user gave to one by name is never quietly passed on', async t => {
  const h = await project(t, { hands: true, turn: async () => 'PASS' });
  h.main.go();
  await h.do('ann', { action: 'add', title: 'The front page', take: true });
  const j = h.mine('ann');
  h.main.breathe();
  for (let i = 0; i < 12; i++) h.main.carryOn();
  assert.equal(h.mine('ann')?.id, j.id, 'pausing is not failing');
  assert.equal(h.main.run.get('ann').pushed ?? 0, 0);
  clearTimeout(h.main.pausingT);
  h.main.pausing = false;
  h.work.save(h.main, { ...h.mine('ann'), for: h.me('ann'), named: true });
  h.main.run.get('ann').pushed = 99;
  h.main.carryOn();
  assert.equal(h.mine('ann')?.id, j.id);
});
test('who should make it and what others can add is read from the answer, and nothing else is believed', () => {
  const said = o =>
    parse(
      JSON.stringify({
        kind: 'work',
        things: [{ title: 'Site', parts: [], lines: '', size: 'large', of: '', after: [], ...o }],
      }),
      [],
      'Make a site',
      ['Claude', 'Kimi'],
    ).things[0];
  assert.equal(said({ who: '@claude' }).who, 'Claude');
  assert.equal(said({ who: 'Somebody' }).who, undefined);
  assert.deepEqual(
    said({ beside: [{ title: 'Figures', kind: 'facts' }, { title: '' }, { title: 'X', kind: 'odd' }] }).beside,
    [
      { title: 'Figures', kind: 'facts' },
      { title: 'X', kind: 'look' },
    ],
  );
  assert.equal(said({ size: 'small', beside: [{ title: 'Figures', kind: 'facts' }] }).beside, undefined);
});

test('what comes next starts on top of a part that is only being tried, and comes in after it', async t => {
  const h = await project(t, { turn: busy });
  h.work.quickMs = 50;
  const [a] = h.work.live(h.main);
  assert.equal(a, undefined);
  await h.do('ann', { action: 'add', title: 'Make the price seven', take: true });
  const first = h.mine('ann'),
    flag = path.join(h.base, 'go');
  await h.change('ann', 'price.mjs', 'export const price = 7;\n', 'Seven');
  const slow = `while [ -d '${h.base}' ] && [ ! -f '${flag}' ]; do sleep 0.05; done; ${says('price.mjs', 'm.price === 7')}`;
  await h.do('ann', { action: 'done', id: first.id, result: 'The price is seven now', proof: slow });
  assert.equal(h.job(first.id).state, 'check');
  h.work.save(h.main, {
    id: 'next',
    title: 'Take a tenth off the price',
    after: [first.id],
    state: 'open',
    by: null,
    from: null,
    room: h.main.id,
    rounds: 0,
    made: new Date().toISOString(),
  });
  h.work.deal(h.main);
  await until(() => h.job('next').copy);
  const j = h.job('next'),
    who = h.main.seats?.find?.(s => s.id) ?? h.main.meta.seats.find(s => h.me(s.id) === j.by);
  assert.equal(j.over, first.id);
  assert.match(await readFile(path.join(j.copy.path, 'price.mjs'), 'utf8'), /7/, 'it has what is not in yet');
  assert.match(h.work.where(j), /"Make the price seven" is already in it/);
  await h.change(who.id, 'price.mjs', 'export const price = 7;\nexport const off = 0.1;\n', 'A tenth off');
  await h.do(who.id, {
    action: 'done',
    id: 'next',
    result: 'A tenth comes off now',
    proof: says('price.mjs', 'm.off === 0.1'),
  });
  await wait(900);
  assert.equal(h.job('next').state, 'check', 'it holds, and waits for what it stands on');
  assert.doesNotMatch(await readFile(path.join(h.root, 'price.mjs'), 'utf8'), /7/);
  await writeFile(flag, '');
  await until(() => h.job('next').state === 'done');
  assert.equal(h.job(first.id).state, 'done');
  assert.ok(h.job(first.id).landed <= h.job('next').landed);
  assert.match(await readFile(path.join(h.root, 'price.mjs'), 'utf8'), /7;[\s\S]*off = 0\.1/);
});
test('what was built on a part that was dropped does not bring that part in', async t => {
  const h = await project(t);
  h.work.quickMs = 50;
  await h.do('ann', { action: 'add', title: 'Make the price seven', take: true });
  const first = h.mine('ann');
  await h.change('ann', 'price.mjs', 'export const price = 7;\n', 'Seven');
  await h.do('ann', { action: 'done', id: first.id, result: 'The price is seven now', proof: 'sleep 3' });
  h.work.save(h.main, {
    id: 'next',
    title: 'Call it coffee',
    after: [first.id],
    state: 'open',
    by: null,
    from: null,
    room: h.main.id,
    rounds: 0,
    made: new Date().toISOString(),
  });
  h.work.deal(h.main);
  await until(() => h.job('next').copy);
  const who = h.main.meta.seats.find(s => h.me(s.id) === h.job('next').by).id;
  await h.change(who, 'name.mjs', "export const name = 'coffee';\n", 'Coffee');
  await h.do(who, {
    action: 'done',
    id: 'next',
    result: 'It is coffee now',
    proof: says('name.mjs', "m.name === 'coffee'"),
  });
  h.work.save(h.main, { ...h.job(first.id), state: 'dropped' });
  await until(() => h.job('next').state === 'doing');
  assert.match(h.job('next').note, /was dropped/);
  assert.doesNotMatch(await readFile(path.join(h.root, 'price.mjs'), 'utf8'), /7/);
});
test('what they say a second time becomes one thing with all their words, goes first, and is held against them', async t => {
  let n = 0;
  const asked = [],
    first = { title: 'A nicer home screen', of: '', after: [] },
    intake = {
      read: async (...a) => {
        asked.push(a[5].map(m => m.n));
        n++;
        return { kind: 'work', things: [{ ...first, words: a[0], ...(n > 1 ? { said: [a[5][0].n] } : {}) }] };
      },
    },
    h = await project(t, { hands: true, intake, turn: busy }),
    a = h.main.say('the home screen looks weak, make it better');
  await until(() => h.main.jobs.length === 1 && h.main.jobs[0].by);
  const id = h.main.jobs[0].id,
    who = h.main.meta.seats.find(s => soul(h.main, s) === h.job(id).by).id;
  await h.do(who, { action: 'add', title: 'Rename the helpers in name.mjs' });
  assert.equal(h.main.jobs.at(-1).n, a.n, 'a part of it is for the same message');
  const b = h.main.say('home screen is still slop, all of it');
  await until(() => h.job(id).said);
  assert.deepEqual(asked, [[], [a.n]]);
  assert.deepEqual(h.job(id).said, [a.n, b.n], 'whoever is at it goes on with the whole of it');
  assert.equal(h.main.jobs.filter(j => !j.look).length, 2);
  assert.match(
    h.job(id).tips ?? h.log.map(l => l[1]).join('\n'),
    /said this 2 times now[\s\S]*home screen looks weak[\s\S]*still slop/,
  );
  h.main.job({ ...h.job(id), tips: null });
  await h.change(who, 'price.mjs', 'export const price = 6;\n', 'Better');
  const done = () =>
    h.do(who, { action: 'done', id, result: 'The home screen is new', proof: says('price.mjs', 'm.price === 6') });
  await assert.rejects(done, /said this 2 times[\s\S]*would they say it again/);
  await done().catch(e => assert.doesNotMatch(e.message, /would they say it again/));
  const eye = h.main.meta.seats.find(s => soul(h.main, s) === h.job(id).checker);
  if (h.job(id).state === 'check') await h.do(eye.id, { action: 'check', id, ok: true, note: 'It looks good to me' });
  await until(() => h.job(id).state === 'done');
  h.main.say('no, the home screen is still not there');
  await until(() => h.main.jobs.at(-1).said?.length && h.main.jobs.at(-1).id !== id && h.main.jobs.at(-1).by);
  assert.notEqual(h.main.jobs.at(-1).by, h.me(who), 'somebody else has a go');
});
test('a check that only holds for one change does not forbid the next, and an old one can be taken away', async t => {
  assert.ok(ofTheMoment('git diff --exit-code v1 HEAD -- app/'));
  assert.ok(ofTheMoment('test -z "$(git diff --name-only v1 HEAD -- app/)"'));
  assert.ok(!ofTheMoment('npm test && git status'));
  const h = await project(t, { hands: true, turn: busy }),
    land = (proof, job) =>
      h.build.landed(h.main, 'ann', {
        root: h.root,
        commit: 'c',
        before: 'b',
        title: `Keep ${job}`,
        files: ['price.mjs'],
        proof,
        job,
        who: 'Ann',
      });
  await land('git diff --exit-code HEAD -- price.mjs', 'aaaa');
  await land(says('price.mjs', 'm.price === 5'), 'bbbb');
  const b = await h.build.of(h.root);
  assert.deepEqual(
    b.proofs.map(p => p.id),
    ['bbbb'],
  );
  await assert.rejects(h.do('ann', { action: 'drop', id: 'bbbb' }), /no such job/);
  assert.match(
    await h.do('ann', { action: 'drop', id: 'bbbb', why: 'The price is meant to change' }),
    /not checked any more/,
  );
  assert.deepEqual(h.build.near(b, ['price.mjs']), []);
  assert.equal(b.proofs[0].gone.who, 'Ann');
});
