import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parsePost } from '../src/post.mjs';
import { Thread } from '../src/thread.mjs';
import { Rooms, soul } from '../src/rooms.mjs';
import { Work } from '../src/work.mjs';
import { full } from '../src/platform.mjs';
import { Copies, needs } from '../src/copies.mjs';
import { shareOut, task, steers, spokenTo } from '../src/floor.mjs';
import { Going } from '../src/going.mjs';
import { Desk } from '../src/desk.mjs';
const wait = ms => new Promise(r => setTimeout(r, ms)),
  until = async f => {
    for (let i = 0; i < 600 && !f(); i++) await wait(5);
    assert.ok(f(), String(f));
  };
async function crew(
  t,
  reply,
  { depth = 0, folder = '', mode = 'open', copies = null, names = ['Ann', 'Bob', 'Cy', 'Di'] } = {},
) {
  const threads = new Map(),
    log = [];
  let work;
  const agentFor = s => ({
    fresh: true,
    abort() {},
    reset() {},
    async turn(p) {
      this.fresh = false;
      const kind = /settled on you to lead/.test(p)
        ? 'lead'
        : /You have a job that is not finished/.test(p)
          ? 'work'
          : /Every part is done/.test(p)
            ? 'finish'
            : /until they cut in\. Look again/.test(p)
              ? 'more'
              : /For you only/.test(p)
                ? 'news'
                : 'chat';
      log.push([s.id, kind]);
      await wait(3);
      return (await reply(s.id, kind, p, h)) ?? 'PASS';
    },
  });
  const seats = names.map(n => ({ id: n.toLowerCase(), name: n, provider: n.toLowerCase(), model: 'm' })),
    rooms = new Rooms({ threads, create: () => {}, catalog: () => [], work: () => work });
  work = new Work({ rooms, copies });
  const main = new Thread({
    id: 'main-thread',
    defaults: { title: 'T', seats, depth, mode, hands: false, folder },
    agentFor,
    emit() {},
    save() {},
    settleMs: 2,
    graceMs: 30,
    top: () => rooms.top(main),
    work,
    rested: r => rooms.rested(r),
    present: () => Date.now(),
  });
  threads.set(main.id, main);
  const h = {
    main,
    work,
    log,
    do: (id, a) => work.tool(main, id, a),
    rest: () => until(() => main.rest && !main.talking()),
    by: k => log.filter(l => l[1] === k).map(l => l[0]),
  };
  t.after(() => main.halt());
  return h;
}
// Big projects, long builds and small fixes.
const never = () => new Promise(() => {}),
  file = (id, p, plus, at = new Date().toISOString()) => ({
    id,
    by: 'ann',
    kind: 'file',
    title: p,
    path: p,
    plus,
    minus: 0,
    state: 'done',
    at,
  }),
  ran = (id, detail, more = {}) => ({
    id,
    by: 'ann',
    kind: 'run',
    title: detail,
    detail,
    state: 'done',
    at: new Date().toISOString(),
    ...more,
  });
const only = (h, id) => {
  for (const s of h.main.meta.seats) h.main.run.get(s.id).state = 'idle';
  h.main.pick = () => [id];
};

test('what changes the work reaches whoever builds, however it is put; a plain question does not disturb them', async t => {
  for (const [say, hit] of [
    ['No accounts at all, just a first name.', 1],
    ['Could we make the header blue?', 1],
    ['What if the header was blue?', 1],
    ['Make the header blue, ok?', 1],
    ["Shouldn't the header be blue?", 1],
    ['Actually drop the login. Does that work?', 1],
    ['Everyone: drop the login.', 1],
    ['Bob, drop the login.', 1],
    ['@Bob drop the login', 1],
    ['Ann, drop the login.', 1],
    ['@Ann drop the login', 1],
    ['How long will this take?', 0],
    ['What does a service worker do?', 0],
    ['@Bob what is the capital of Peru?', 0],
    ['Bob, tell me a joke about it.', 0],
  ]) {
    const saw = [],
      h = await crew(t, async (id, _kind, p) => {
        if (id === 'ann') {
          if (/You were in the middle of making/.test(p)) saw.push(p);
          return never();
        }
        return 'fine';
      });
    only(h, 'ann');
    h.main.say('Build a tiny web app for our street in this folder');
    await until(() => h.main.lead?.id === 'ann');
    h.main.pick = (_x, ids) => [ids[0]];
    h.main.say(say);
    await wait(25);
    assert.equal(saw.length, hit, say);
    if (!hit || /Bob/.test(say))
      assert.ok(
        h.log.some(l => l[0] === 'bob'),
        say,
      );
    if (/^@?Bob/.test(say)) assert.ok(!h.log.some(l => l[0] === 'cy' || l[0] === 'di'), say);
    h.main.stop();
  }
  assert.deepEqual(spokenTo('Codex and Kimi, build it. Grok, look this up.', ['Codex', 'Kimi', 'Grok', 'Claude']), [
    'codex',
    'kimi',
    'grok',
  ]);
  assert.deepEqual(spokenTo('Codex said it works', ['Codex']), []);
  for (const s of [
    'Looks good so far.',
    'ok nice, thanks!',
    'keep going',
    'One of you: which databases would that be a problem on? short',
    'What is a cookie? Two sentences.',
  ])
    assert.equal(steers(s), false, s);
  for (const s of ['Looks good, but no login.', 'the header is ugly', 'Can it be blue? Make it bigger too.'])
    assert.equal(steers(s), true, s);
});
test('a question is answered also when everyone is busy making something', async t => {
  const saw = [],
    h = await crew(
      t,
      async (id, _kind, p) => {
        if (/You were in the middle of making/.test(p)) saw.push(id);
        return never();
      },
      { names: ['Ann', 'Bob'] },
    );
  only(h, 'ann');
  h.main.say('Build a tiny web app for our street in this folder');
  await until(() => h.main.lead);
  await h.do('ann', { action: 'add', titles: ['Draw the page', 'Store the names'], take: true, for: ['Bob'] });
  await until(() => h.main.run.get('bob').busy);
  h.main.say('How far are you?');
  await wait(30);
  assert.deepEqual(saw, ['ann']);
  h.main.stop();
});
test('everyone who is making a part hears a change, and only the lead answers for all', async t => {
  const saw = {},
    h = await crew(t, async (id, _kind, p) => {
      if (/You were in the middle of making/.test(p)) saw[id] = p;
      return never();
    });
  only(h, 'ann');
  h.main.say('Build a tiny web app for our street in this folder');
  await until(() => h.main.lead);
  await h.do('ann', { action: 'add', titles: ['Draw the page', 'Store the names'], take: true, for: ['Bob'] });
  await until(() => h.main.run.get('bob').busy);
  h.main.say('Use first names only');
  await until(() => saw.ann && saw.bob);
  assert.match(saw.ann, /you answer for everyone who is building/);
  assert.match(saw.bob, /your part \("Store the names"\)/);
  assert.match(saw.bob, /Ann answers for all/);
  assert.ok(!h.main.run.get('cy').busy);
  h.main.stop();
});
test('a part that needs another waits for it, starts by itself, and everyone has the same agreement', async t => {
  const h = await crew(t, never),
    add = {
      action: 'add',
      titles: ['Write the store', 'Write the page on top of the store', 'Write the guide'],
      after: ['', '1', '1,2'],
      shared: 'store.get(id) returns a name or null',
      take: true,
    };
  await h.do('ann', add);
  const [a, b, c] = h.main.jobs,
    now = j => h.main.jobs.find(x => x.id === j.id);
  assert.deepEqual([b.after, c.after], [[a.id], [a.id, b.id]]);
  await wait(20);
  assert.deepEqual([now(a).state, now(b).state, now(c).state], ['doing', 'open', 'open']);
  assert.match(h.work.list(h.main, 'bob'), /starts by itself when/);
  await assert.rejects(h.do('bob', { action: 'take', id: b.id }), /needs "Write the store" first/);
  await h.do('ann', { action: 'done', id: a.id, result: 'the store is there' });
  await until(() => now(b).state === 'doing'); /* at once, not after a check */
  assert.equal(now(c).state, 'open');
  assert.match(h.work.where(now(b)), /store\.get\(id\) returns/);
  const own = h.main.meta.seats.find(s => soul(h.main, s) === now(b).by).id;
  await h.do('ann', { action: 'share', shared: 'store.get(id) returns undefined when there is none' });
  if (own !== 'ann')
    await assert.rejects(
      h.do(own, { action: 'done', id: b.id, result: 'the page is there' }),
      /has changed since you began/,
    );
  await h.do(own, { action: 'done', id: b.id, result: 'the page is there' });
  assert.equal(now(b).state, 'done');
  await assert.rejects(
    h.do('ann', { action: 'add', titles: ['One thing to do', 'Another thing entirely'], after: ['2', '1'] }),
    /wait for each other/,
  );
  h.main.stop();
});
test('a check waits for nobody who is busy making something else', async t => {
  const h = await crew(t, never, { names: ['Ann', 'Bob', 'Cy'] }),
    me = id => soul(h.main, h.main.seat(id));
  for (const [who, title] of [
    ['ann', 'Write the store'],
    ['bob', 'Draw the page'],
    ['cy', 'Explain it all'],
  ])
    await h.do(who, { action: 'add', title, take: true });
  h.main.carryOn();
  await until(() => h.main.run.get('bob').busy && h.main.run.get('cy').busy);
  const [a] = h.main.jobs,
    now = () => h.main.jobs.find(j => j.id === a.id);
  await h.do('ann', { action: 'done', id: a.id, result: 'the store is there' });
  const first = now().checker,
    other = first === me('bob') ? 'cy' : 'bob';
  h.work.save(h.main, { ...h.main.jobs.find(j => j.by === me(other)), state: 'dropped' });
  h.main.run.get(other).busy = false;
  h.main.carryOn();
  assert.equal(now().checker, me(other));
  assert.ok(h.main.run.get(other).busy);
  assert.ok(!h.main.run.get(first === me('bob') ? 'bob' : 'cy').news.some(x => x.check));
  h.main.stop();
});
test('what others finished comes into a copy before it counts as done', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'long-')),
    repo = path.join(dir, 'shop'),
    git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' });
  execFileSync('git', ['init', '-q', '-b', 'main', repo]);
  git('config', 'user.email', 'a@b.c');
  git('config', 'user.name', 'A');
  await writeFile(path.join(repo, 'a.txt'), 'one\n');
  git('add', '-A');
  git('commit', '-qm', 'start');
  t.after(() => rm(dir, { recursive: true, force: true }));
  const copies = new Copies({ home: path.join(dir, 'copies'), room: 0 }),
    x = await copies.make(repo, 'Do x', 'aaaa'),
    y = await copies.make(repo, 'Do y', 'bbbb'),
    put = async (c, f, s) => {
      await writeFile(path.join(c.path, f), s);
      execFileSync('git', ['-C', c.path, 'add', '-A']);
      execFileSync('git', ['-C', c.path, 'commit', '-qm', f]);
    };
  await put(x, 'x.txt', 'x\n');
  await put(y, 'y.txt', 'y\n');
  assert.deepEqual((await copies.meet(x)).files, []);
  assert.ok((await copies.bring(x)).ok);
  const m = await copies.meet(y);
  assert.deepEqual(m.files, ['x.txt']);
  assert.ok(existsSync(path.join(y.path, 'x.txt')));
  assert.deepEqual((await copies.meet({ ...y, base: m.base })).files, []);
  assert.equal(
    execFileSync('git', ['-C', y.path, 'diff', '--name-only', m.base], { encoding: 'utf8' }).trim(),
    'y.txt',
  );
  await writeFile(path.join(repo, 'a.txt'), 'mine\n');
  const h = await crew(t, never, { folder: repo, copies });
  await h.do('ann', {
    action: 'add',
    titles: ['Change the first thing', 'Add another thing'],
    take: true,
    for: ['Bob'],
  });
  await until(() => h.main.jobs.every(j => j.copy));
  assert.match(h.work.where(h.main.jobs[0]), /There, a\.txt has changes nobody committed/);
  assert.equal(await readFile(path.join(repo, 'a.txt'), 'utf8'), 'mine\n');
  h.main.stop();
});
test('notes on a job reach whoever carries on, and what nobody can do is said instead of left lying', async t => {
  const got = {},
    h = await crew(
      t,
      async (id, _kind, p) => {
        (got[id] ??= []).push(p);
        return never();
      },
      { names: ['Ann', 'Bob'] },
    );
  await h.do('ann', { action: 'add', title: 'Make the importer', take: true });
  const id = h.main.jobs[0].id,
    now = () => h.main.jobs.find(j => j.id === id);
  await h.do('ann', { action: 'note', note: 'reading works, dates are still wrong' });
  h.work.release(h.main, soul(h.main, h.main.seat('ann')), 'Ann cannot go on: usage limit');
  h.main.carryOn();
  await until(() => now().by === soul(h.main, h.main.seat('bob')) && got.bob);
  assert.match(got.bob.at(-1), /dates are still wrong/);
  assert.match(got.bob.at(-1), /Ann worked on it before you/);
  h.work.release(h.main, soul(h.main, h.main.seat('bob')), 'Bob did not get further with it');
  h.main.carryOn();
  assert.equal(now().state, 'dropped');
  await until(
    () =>
      (got.ann ?? []).some(p => /Everyone here tried/.test(p)) ||
      h.main.run.get('ann').news.length ||
      h.main.run.get('bob').news.length,
  );
  h.main.stop();
});
test('a small fix that was tried costs one model, anything else gets a second look', async t => {
  const go = async (acts, more = { folder: '/x' }) => {
    const h = await crew(
      t,
      async (id, kind) => {
        if (id === 'ann' && kind === 'lead') {
          for (const a of acts()) h.main.act(a);
          return 'It was the sign. Fixed.';
        }
        return 'PASS';
      },
      more,
    );
    only(h, 'ann');
    h.main.say('The total is broken, fix it in this folder');
    await wait(60);
    return h;
  };
  let h = await go(() => [file('f1', 'sum.js', 2), ran('r1', 'npm test')]);
  assert.deepEqual([...new Set(h.log.map(l => l[0]))], ['ann']);
  assert.equal(h.main.jobs.length, 0);
  assert.equal(h.main.rest, 'built');
  h = await go(() => [file('f1', 'sum.js', 2), ran('r1', 'git diff')]);
  assert.equal(h.main.jobs.length, 1);
  assert.ok(h.log.some(l => l[0] !== 'ann'));
  h.main.stop();
  h = await go(() => [file('f1', 'sum.js', 200), ran('r1', 'npm test')]);
  assert.equal(h.main.jobs.length, 1);
  h.main.stop();
  h = await go(() => []);
  assert.equal(h.main.jobs.length, 0);
  assert.ok(
    shareOut('Tests and docs too. Split it up between you.') &&
      shareOut('divide the work among yourselves') &&
      !shareOut('split the bill evenly'),
  );
  const three = 'Next, split between three of you: 1) the export gets a note column, 2) search finds the note.';
  assert.ok(shareOut(three) && task(three, '/x') && !task(three, ''));
  assert.ok(shareOut('break it into three parts') && !shareOut('three of you think it is fine'));
  assert.equal(task('the login button does nothing when I press it', '/x'), true);
  assert.equal(task('why does checkout crash when the cart is empty?', '/x'), true);
  assert.equal(task('my marriage is not working', ''), false);
  assert.equal(task('what do you think of the crash?', '/x'), false);
});
test('a build goes on past an hour without the user, and is picked up after a restart', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'going-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const h = await crew(t, never);
  only(h, 'ann');
  h.main.say('Build a tiny web app for our street in this folder');
  await until(() => h.main.lead);
  await h.do('ann', { action: 'add', titles: ['Draw the page', 'Store the names'], take: true, for: ['Bob'] });
  await until(() => h.main.run.get('bob').busy);
  h.main.awayMs = 0;
  assert.equal(h.main.away(), false);
  const threads = new Map([['main-thread', h.main]]),
    g = new Going({ file: path.join(dir, 'g.json'), threads, mac: false, tell: m => told.push(m) }),
    told = [];
  g.look();
  assert.deepEqual(
    told.filter(m => 'awake' in m),
    [{ awake: true }],
  );
  g.close();
  assert.deepEqual(told.at(-1), { awake: false });
  h.main.halt();
  assert.equal(h.main.lead, null);
  const n = h.log.length,
    back = new Going({ file: path.join(dir, 'g.json'), threads, mac: false });
  assert.deepEqual(back.back(), ['main-thread']);
  await until(() => h.main.run.get('ann').busy && h.main.run.get('bob').busy);
  assert.equal(h.main.lead.id, 'ann');
  assert.ok(h.log.length > n);
  h.main.halt();
  h.main.stop();
  assert.deepEqual(new Going({ file: path.join(dir, 'g.json'), threads, mac: false }).back(), []);
});
test('Stop ends the commands that run on the computer', async t => {
  let ended = 0;
  const h = await crew(t, never),
    d = Object.assign(Object.create(Desk.prototype), { jobs: new Map([['r1', { stop: () => ended++ }]]) });
  h.main.act(ran('r1', 'sleep 99', { state: 'running' }));
  h.main.act(ran('r2', 'rm x', { state: 'waiting' }));
  d.quell(h.main);
  assert.equal(ended, 1);
  assert.match(d.jobs.get('r1').stopped, /user stopped/);
  assert.equal(h.main.acts.find(a => a.id === 'r2').state, 'waiting');
});
test('a build in a shared project gets its own branch with what it needs to run, and only the user brings it in', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'own-')),
    repo = path.join(dir, 'shop'),
    git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' }).trim(),
    sh = s => execFileSync(process.platform === 'win32' ? 'sh' : '/bin/sh', ['-c', s], { cwd: repo });
  t.after(() => rm(dir, { recursive: true, force: true }));
  execFileSync('git', ['init', '-q', '-b', 'main', repo]);
  git('config', 'user.email', 'a@b.c');
  git('config', 'user.name', 'A');
  sh(
    "mkdir -p web/node_modules/x .trail/cache; echo 1 > web/node_modules/x/i.js; echo hi > .trail/cache/a.md; echo rules > AGENTS.md; echo k=1 > web/.env; echo a > web/tokens.css; echo s > web/Secrets.xcconfig; printf 'node_modules\\nAGENTS.md\\n.env\\ntokens.css\\nSecrets.xcconfig\\n.trail/cache\\n' > .gitignore; echo one > web/a.txt; git add -A; git commit -qm start",
  );
  const copies = new Copies({ home: path.join(dir, 'copies'), room: 0 }),
    web = path.join(repo, 'web');
  assert.equal(await copies.own(web, 'Add a cart', 'aaaa'), null, 'a small project of their own stays where it is');
  git('remote', 'add', 'origin', repo);
  const own = await copies.own(web, 'Add a cart to the shop', 'aaaa'),
    has = f => existsSync(path.join(own.path, f));
  assert.equal(own.branch, 'feat/add-cart-shop-aaaa');
  assert.equal(own.sub, 'web');
  assert.equal(own.from, 'main');
  assert.ok(has('AGENTS.md') && has('web/tokens.css'));
  assert.ok(!has('web/.env') && !has('web/Secrets.xcconfig'));
  if (process.platform === 'darwin') assert.ok(has('web/node_modules/x/i.js') && has('.trail/cache/a.md'));
  assert.equal(execFileSync('git', ['-C', own.path, 'status', '--porcelain'], { encoding: 'utf8' }), '');
  await writeFile(path.join(own.path, 'web/b.txt'), 'new');
  await assert.rejects(copies.land(own), /not committed yet/);
  execFileSync('git', ['-C', own.path, 'add', '-A']);
  execFileSync('git', ['-C', own.path, 'commit', '-qm', 'cart']);
  assert.equal(await copies.waiting(own), 1);
  assert.ok(!existsSync(path.join(web, 'b.txt')));
  assert.equal(await copies.tidy(own), false);
  assert.ok(existsSync(own.path));
  await writeFile(path.join(web, 'a.txt'), 'mine');
  await assert.rejects(copies.land(own), /changes of its own/);
  git('checkout', '-q', '--', '.');
  git('switch', '-qc', 'other');
  await assert.rejects(copies.land(own), /on other right now/);
  assert.equal(await copies.own(web, 'Another thing', 'bbbb'), null);
  git('switch', '-q', 'main');
  assert.ok(await copies.land(own));
  assert.ok(existsSync(path.join(web, 'b.txt')));
  await assert.rejects(copies.land(own), /already/);
  await writeFile(path.join(web, 'c.txt'), 'later');
  git('add', '-A');
  git('commit', '-qm', 'later');
  await copies.fresh(own);
  assert.ok(has('web/c.txt'), 'it goes on from what main is now');
  assert.equal(await copies.tidy(own), true);
  assert.ok(!existsSync(own.path));
  assert.ok(existsSync(path.join(web, 'node_modules/x/i.js')));
  assert.deepEqual(needs(['a/node_modules/', 'dist/', 'x/.env.local', 'ok.json', 'id.pem', 'tokens.css']), {
    dirs: ['a/node_modules/'],
    files: ['ok.json', 'tokens.css'],
  });
});
test('a build waits for its place, everything it was told is still there, and Stop holds', async t => {
  let go;
  const h = await crew(t, never, { folder: '/x' });
  only(h, 'ann');
  h.main.place = () =>
    new Promise(r => {
      go = r;
    });
  h.main.say('Build a tiny web app in this folder');
  await wait(20);
  assert.equal(h.log.length, 0);
  assert.ok(h.main.active());
  assert.equal(h.main.run.get('ann').state, 'thinking');
  go();
  await until(() => h.main.run.get('ann').busy);
  assert.deepEqual(
    h.log.map(l => l[0]),
    ['ann'],
  );
  h.main.stop();
  const k = await crew(t, never, { folder: '/x' });
  only(k, 'ann');
  k.main.place = () =>
    new Promise(r => {
      go = r;
    });
  k.main.say('Build a tiny web app in this folder');
  k.main.stop();
  go();
  await wait(20);
  assert.equal(k.log.length, 0);
  assert.ok(!k.main.active());
});
test('one model in two rooms does not change the same file twice', async t => {
  const h = await crew(t, never, { folder: '/x' });
  h.work.jobs(h.main);
  const other = Object.assign(Object.create(Object.getPrototypeOf(h.main)), h.main, {
    id: 'other',
    seat: i => ({ ...h.main.seat(i), soul: soul(h.main, h.main.seat(i)) }),
  });
  await h.do('ann', { action: 'add', title: 'Fix the header', take: true });
  h.main.run.get('ann').busy = true;
  h.work.hold(h.main, 'ann', '/x/a.css');
  h.work.hold(h.main, 'ann', '/x/a.css');
  assert.throws(() => h.work.hold(other, 'ann', '/x/a.css'), /changing that file yourself/);
  h.work.hold(other, 'ann', '/x/b.css');
  h.main.run.get('ann').busy = false;
  h.work.hold(other, 'ann', '/x/a.css'); // nobody is at it there any more, so it is not in the way
});
test('in another room someone only talks about their own job, and what is agreed there reaches them where they do it', async t => {
  const h = await crew(t, never, { folder: '/x' });
  h.work.jobs(h.main);
  const other = Object.assign(Object.create(Object.getPrototypeOf(h.main)), h.main, {
    id: 'other',
    meta: { ...h.main.meta, title: 'Ann and Bob', room: { from: h.main.id } },
    seat: i => ({ ...h.main.seat(i), soul: soul(h.main, h.main.seat(i)) }),
  });
  other.meta.seats = h.main.meta.seats.map(s => ({ ...s, soul: soul(h.main, s) }));
  await h.do('ann', { action: 'add', title: 'Fix the header', take: true });
  const [j] = h.work.live(h.main);
  assert.equal(h.work.apart(h.main, 'ann'), '');
  assert.equal(h.work.apart(other, 'bob'), '');
  h.main.run.get('ann').busy = true;
  assert.match(
    h.work.apart(other, 'ann'),
    /"Fix the header" is being done in the room "T", where you are at work on it right now.*change nothing/,
  );
  h.main.run.get('ann').busy = false;
  assert.doesNotMatch(h.work.apart(other, 'ann'), /right now/);
  assert.equal(h.work.apart(Object.assign(Object.create(other), { meta: { ...other.meta, side: 'ann' } }), 'ann'), '');
  assert.match(
    await h.work.tool(other, 'ann', { action: 'note', id: j.id, note: 'Bob needs the title as an h1.' }),
    /where you are doing the job/,
  );
  assert.match(
    h.work.word(h.main, soul(h.main, h.main.seat('ann'))),
    /From you, in the room "Ann and Bob": Bob needs the title as an h1\./,
  );
  assert.doesNotMatch(h.work.word(h.main, soul(h.main, h.main.seat('ann'))), /h1/);
});
test('a job whose copy already holds work is not given back by accident', async t => {
  const dropped = [],
    copies = { state: async () => ({ ahead: 2, loose: '' }), drop: async c => dropped.push(c), forget() {} },
    h = await crew(t, never, { folder: '/x', copies });
  h.work.jobs(h.main);
  h.work.save(h.main, {
    id: 'aaaa',
    title: 'The interface',
    state: 'doing',
    by: soul(h.main, h.main.seat('ann')),
    from: soul(h.main, h.main.seat('bob')),
    room: h.main.id,
    at: new Date().toISOString(),
    copy: { path: '/c/a', root: '/x', base: 'b' },
  });
  await assert.rejects(
    h.do('ann', { action: 'drop', id: 'aaaa', why: 'I may not write here', open: true }),
    /already holds 2 commits.*call it done/,
  );
  assert.equal(h.work.live(h.main)[0].by, soul(h.main, h.main.seat('ann')));
  await h.do('ann', { action: 'drop', id: 'aaaa', why: 'The list is there, the form is missing', open: true });
  assert.notEqual(h.work.jobs(h.main).find(j => j.id === 'aaaa').by, soul(h.main, h.main.seat('ann')));
  assert.equal(dropped.length, 0);
});
test('a folder written with ~ reaches the programs in full, and a new folder reaches everyone', async t => {
  const made = [],
    h = await crew(t, never, {
      folder: '~/code/shop',
      copies: {
        make: async f => {
          made.push(f);
          return null;
        },
      },
    }),
    first = h.main.run.get('ann').agent;
  assert.equal(full('~/code/shop'), path.join(os.homedir(), 'code/shop'));
  assert.equal(full(''), '');
  await h.do('ann', { action: 'add', titles: ['Write the store', 'Draw the page'], take: true });
  assert.ok(made.length && made.every(f => f === full('~/code/shop')));
  h.main.stop();
  h.main.run.get('bob').busy = true;
  const bob = h.main.run.get('bob').agent;
  h.main.run.get('ann').news = [{ text: 'x' }];
  h.main.edit({ folder: '~/code/other' });
  assert.notEqual(h.main.run.get('ann').agent, first);
  assert.equal(h.main.run.get('ann').news.length, 1);
  assert.equal(h.main.run.get('bob').agent, bob, 'who is busy finishes first');
  const now = h.main.run.get('ann').agent;
  h.main.edit({ folder: path.join(os.homedir(), 'code/other') });
  assert.equal(h.main.run.get('ann').agent, now, 'the same place written another way changes nothing');
  h.main.run.get('bob').busy = false;
  h.main.speak('bob', 'chat');
  assert.notEqual(h.main.run.get('bob').agent, bob);
  h.main.stop();
});
test('a pass left under a real message is not shown', () => {
  assert.equal(parsePost('It is in.\n\nPASS').text, 'It is in.');
  assert.equal(parsePost('PASS').text, 'PASS');
  assert.equal(parsePost('The tests PASS').text, 'The tests PASS');
});
test('a copy goes completely, also when something in it is in the way', {
  skip: process.platform === 'win32',
}, async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'gone-')),
    repo = path.join(dir, 'shop'),
    git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' }).trim(),
    home = path.join(dir, 'copies');
  t.after(() => {
    execFileSync('/bin/chmod', ['-R', 'u+rwx', dir]);
    return rm(dir, { recursive: true, force: true });
  });
  execFileSync('git', ['init', '-q', '-b', 'main', repo]);
  git('config', 'user.email', 'a@b.c');
  git('config', 'user.name', 'A');
  await writeFile(path.join(repo, 'a.txt'), '1');
  await writeFile(path.join(repo, '.gitignore'), 'cache\n');
  git('add', '-A');
  git('commit', '-qm', 'start');
  const copies = new Copies({ home, room: Infinity }),
    c = await copies.make(repo, 'Paint it', 'cccc'),
    stuck = path.join(c.path, 'cache');
  execFileSync(process.platform === 'win32' ? 'sh' : '/bin/sh', [
    '-c',
    `mkdir '${stuck}' && echo 1 > '${stuck}/x' && chmod 555 '${stuck}'`,
  ]);
  assert.equal(await copies.drop(c), true);
  assert.ok(!existsSync(c.path));
  assert.equal(git('branch', '--list', c.branch), '');
  assert.doesNotMatch(git('worktree', 'list'), /paint/);
});

test('paused work keeps its owner, notes and dependencies until explicitly resumed', async t => {
  const h = await crew(t, never),
    room = h.main,
    get = id => room.jobs.find(j => j.id === id);
  await h.do('ann', { action: 'add', titles: ['Repair fixtures', 'Rehearse a ride'], take: true, after: ['', '1'] });
  const [job, next] = room.jobs,
    id = job.id,
    owner = room.run.get('ann');
  await h.do('ann', { action: 'note', id, note: 'Fixtures ready' });
  await assert.rejects(h.do('bob', { action: 'pause', id }), /owner/);
  owner.on = id;
  owner.stretch = 10;
  owner.pushed = 10;
  await h.do('ann', { action: 'pause', id, why: 'Waiting for approval' });
  const saved = structuredClone(get(id));
  assert.equal(saved.state, 'paused');
  assert.match(h.work.list(room, 'bob'), /paused.*Ann.*Waiting for approval/i);
  for (let i = 0; i < 15; i++) room.carryOn();
  h.work.release(room, job.by, 'out of turns');
  await h.do('bob', { action: 'add', title: job.title, take: true });
  assert.equal(room.jobs.length, 2);
  assert.deepEqual(get(id), saved);
  assert.equal(get(next.id).state, 'open');
  assert.deepEqual(h.log, []);
  await assert.rejects(h.do('bob', { action: 'take', id: next.id }), /needs/);
  for (const action of ['take', 'done', 'drop', 'check']) await assert.rejects(h.do('ann', { action, id }), /paused/);
  await assert.rejects(h.do('bob', { action: 'resume', id }), /owner/);
  await h.do('ann', { action: 'resume', id });
  await until(() => h.by('work').length);
  assert.deepEqual(h.by('work'), ['ann']);
  assert.equal(owner.stretch, 1);
  assert.equal(get(id).by, job.by);
  assert.deepEqual(get(id).log, ['Fixtures ready']);
  assert.equal(get(next.id).state, 'open');
});
test('a paused review survives replay without a stale check or automatic approval', async t => {
  const h = await crew(t, never),
    room = h.main;
  await h.do('ann', { action: 'add', title: 'Check a booking', take: true });
  const { id } = room.jobs[0];
  for (const r of room.run.values()) r.busy = true;
  await h.do('ann', { action: 'done', id, result: 'Saved the booking' });
  const review = room.jobs[0],
    queued = () => [...room.run.values()].flatMap(r => r.news).filter(n => n.check === id);
  assert.equal(queued().length, 1);
  await h.do('ann', { action: 'pause', id });
  assert.equal(queued().length, 0);
  const fresh = await crew(t, never);
  fresh.main.job(JSON.parse(JSON.stringify(room.jobs[0])));
  for (let i = 0; i < 5; i++) fresh.main.carryOn();
  fresh.work.release(fresh.main, review.checker, 'away');
  assert.equal(fresh.main.jobs[0].state, 'paused');
  assert.deepEqual(fresh.log, []);
  await fresh.do('ann', { action: 'resume', id });
  assert.equal(fresh.main.jobs[0].state, 'check');
  assert.equal(fresh.main.jobs[0].checker, review.checker);
  await until(() => fresh.log.length);
  assert.equal(fresh.log.length, 1);
});
test('pausing an open job survives completion of the prerequisite', async t => {
  const h = await crew(t, never);
  await h.do('ann', { action: 'add', titles: ['Fix calendar', 'Print receipts'], take: true, after: ['', '1'] });
  const [a, b] = h.main.jobs;
  await h.do('ann', { action: 'pause', id: b.id });
  await h.do('ann', { action: 'done', id: a.id, result: 'Fixed the calendar' });
  assert.equal(h.main.jobs[0].state, 'done');
  h.main.carryOn();
  assert.equal(h.main.jobs[1].state, 'paused');
  assert.equal(h.main.jobs[1].by, null);
  await h.do('ann', { action: 'resume', id: b.id });
  await until(() => h.main.jobs[1].state === 'doing');
});

test('pausing work suppresses a retry of the failed turn', async t => {
  let attempts = 0;
  const h = await crew(t, async (_id, kind) => {
    if (kind !== 'work') return;
    if (++attempts === 1) {
      await h.do('ann', { action: 'pause', id: h.main.jobs[0].id });
      throw new Error('temporary');
    }
  });
  h.main.againMs = 1;
  await h.do('ann', { action: 'add', title: 'Run the rehearsal', take: true });
  h.main.carryOn();
  await until(() => attempts && !h.main.run.get('ann').busy);
  assert.equal(attempts, 1);
  assert.equal(h.main.jobs[0].state, 'paused');
});

test('a user pause during a copy check survives the pending handoff', async t => {
  const h = await crew(t, never);
  await h.do('ann', { action: 'add', title: 'Merge a paused change', take: true });
  const [job] = h.main.jobs;
  h.work.save(h.main, { ...job, copy: { path: '/fake' } });
  h.work.copies = {
    state: async () => ({}),
    meet: async () => {
      h.work.setPaused(h.main, { action: 'pause', id: job.id });
      return { files: [] };
    },
  };
  await assert.rejects(h.do('ann', { action: 'done', id: job.id, result: 'Saved in my copy' }), /paused/);
  assert.equal(h.main.jobs[0].state, 'paused');
  assert.equal(h.main.jobs[0].by, job.by);
});

test('a paused job, and what waits for it, never keeps a room quiet that the user wants going', async t => {
  const asked = [],
    h = await crew(
      t,
      async (id, _kind, p) => {
        if (/The room went quiet/.test(p)) asked.push([id, p]);
        return 'PASS';
      },
      { depth: -1 },
    );
  const add = (title, extra = {}) =>
    h.work.save(h.main, {
      id: title.slice(0, 4),
      title,
      state: 'open',
      by: null,
      from: 'main-tha-ann',
      room: 'main-thread',
      rounds: 0,
      made: new Date().toISOString(),
      at: new Date().toISOString(),
      ...extra,
    });
  add('one: look at the booking', { state: 'paused', pauseReason: 'the browser was refused' });
  add('two: tell the user', { after: ['one:'] });
  assert.equal(h.main.building(), false);
  h.main.say('go on');
  await h.rest();
  assert.ok(asked.length, 'somebody is asked what is left');
  assert.match(asked[0][1], /one: look at the booking.*the browser was refused/);
  assert.match(asked[0][1], /announced and nobody started/);
  add('thre: something that can go on');
  assert.equal(h.main.building(), true);
});
