import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Thread } from '../src/thread.mjs';
import { Rooms, soul } from '../src/rooms.mjs';
import { Work } from '../src/work.mjs';
import { Copies } from '../src/copies.mjs';
import { task, asking, everyone } from '../src/floor.mjs';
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
            : /look at the whole is over/.test(p)
              ? 'mend'
              : /The last fixes are in/.test(p)
                ? 'last'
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
test('somebody who gets nowhere is let go after a few turns, also while another job waits for its own', async t => {
  const h = await crew(t, () => 'PASS', { names: ['Ann', 'Bob', 'Cy'] }),
    [ann, bob, cy] = ['ann', 'bob', 'cy'].map(id => soul(h.main, h.main.seat(id))),
    job = more => ({ room: h.main.id, rounds: 0, at: new Date().toISOString(), ...more });
  h.main.job(job({ id: 'aaaa', title: 'Paint the shed', state: 'open', by: null, for: bob, not: [ann, bob] }));
  h.main.job(job({ id: 'bbbb', title: 'Mow the lawn', state: 'doing', by: cy, not: [ann, bob] }));
  h.main.carryOn();
  await wait(600);
  const turns = h.by('work').length;
  assert.ok(turns > 0 && turns <= 12, `${turns} turns`);
});
test('a wish to have something made is told from talk about it', () => {
  for (const x of [
    'add a --help flag to split.mjs and run the test',
    'fix the login bug',
    'can you guys build a landing page for it',
    "let's make the app faster, then update the ui",
    'I want you to refactor the server code',
    'ok now implement the api',
    'please get this working, the build is broken',
  ])
    assert.equal(task(x), true, x);
  for (const x of [
    'what do you all think about adding a login page?',
    'brainstorm names for the app',
    'should we fix the bug first?',
    'I made a website once',
    'does that make sense',
    'tell me about your day',
    'why does the test fail?',
    'write me a poem about rain',
  ])
    assert.equal(task(x), false, x);
  assert.equal(task('add dark mode', '/x'), true);
  assert.equal(asking('can you fix it?'), false);
  assert.equal(asking('how is it going?'), true);
  assert.equal(asking('What if it comes back broken? Two sentences.'), true);
  assert.equal(asking('Why is it slow? Fix it.'), false);
  assert.equal(everyone('each of you build a version'), true);
});
test('one leads, one checks, and the others never get a turn', async t => {
  const h = await crew(t, async (id, kind, _p, h) => {
    if (kind === 'lead') {
      await h.do(id, { action: 'add', title: 'Add the flag', take: true });
      await h.do(id, { action: 'done', title: 'Add the flag', result: 'flag added in split.mjs, test passes' });
      return 'The flag is there: run it with --help. @Bob @Cy @Di have a look';
    }
    if (kind === 'news') {
      await h.do(id, { action: 'check', id: h.main.jobs[0].id, ok: true, note: 'ran it' });
      return 'PASS';
    }
    return 'I also think something';
  });
  h.main.say('add a --help flag to split.mjs');
  await h.rest();
  assert.equal(h.main.rest, 'built');
  assert.equal(h.main.jobs[0].state, 'done');
  assert.equal(h.by('lead').length, 1);
  assert.equal(h.by('news').length, 1);
  assert.ok(h.by('chat').length <= 3, JSON.stringify(h.log));
  assert.ok(h.main.messages[0].lead);
});
test('models that keep mentioning each other cannot keep the work talking', async t => {
  const h = await crew(t, (_id, kind) =>
    kind === 'lead' ? 'Done. @Bob what do you think?' : '@Ann @Bob @Cy @Di and you?',
  );
  h.main.say('fix the bug in the app');
  await h.rest();
  assert.equal(h.main.rest, 'built');
  assert.ok(h.main.messages.length <= 10, String(h.main.messages.length));
});
test('several parts are handed out at once, and the lead puts them together', async t => {
  const h = await crew(t, async (id, kind, _p, h) => {
    if (kind === 'lead') {
      const said = await h.do(id, {
        action: 'add',
        titles: ['Write the server', 'Draw the page', 'Write the docs'],
        take: true,
      });
      assert.match(said, /Handed out/);
      await wait(20);
      await h.do(id, { action: 'done', title: 'Write the server', result: 'server is up on a port' });
      return 'PASS';
    }
    if (kind === 'work') {
      const j = h.work.mine(h.main, id)[0];
      await h.do(id, { action: 'done', id: j.id, result: `made it: ${j.title}` });
      return 'PASS';
    }
    if (kind === 'news') {
      for (const j of h.main.jobs.filter(j => j.state === 'check' && j.checker === soul(h.main, h.main.seat(id))))
        await h.do(id, { action: 'check', id: j.id, ok: true, note: 'looked' });
      return 'PASS';
    }
    if (kind === 'mend') return 'All three are in.';
  });
  h.main.say('build the app: a server, a page and the docs');
  await h.rest();
  const made = h.main.jobs.filter(j => !j.look),
    eyes = h.main.jobs.filter(j => j.look),
    lead = soul(h.main, h.main.seat(h.by('lead')[0]));
  assert.equal(made.length, 3);
  assert.ok(h.main.jobs.every(j => j.state === 'done'));
  assert.equal(new Set(made.map(j => j.by)).size, 3);
  assert.deepEqual([h.by('finish').length, h.by('mend').length, h.by('last').length], [1, 1, 0]);
  assert.equal(h.main.messages.length, 2);
  assert.deepEqual(
    eyes.map(j => j.look),
    ['ask', 'seams'],
  );
  assert.equal(new Set(eyes.map(j => j.by)).size, 2);
  assert.ok(eyes.every(j => j.by !== lead)); // two others look at the whole, each from another side
});
test('when the user wants no end, only the lead goes on, until nothing is worth doing', async t => {
  let n = 0;
  const h = await crew(
    t,
    (_id, kind) =>
      kind === 'lead'
        ? 'First version is there.'
        : kind === 'more'
          ? ++n < 3
            ? `Improved it ${n}`
            : 'PASS'
          : 'chatter',
    { depth: -1 },
  );
  h.main.say('make the page load faster');
  await h.rest();
  assert.equal(h.main.rest, 'built');
  assert.equal(h.main.messages.length, 4);
  assert.equal(h.by('chat').length, 0);
});
test('a lead that cannot go on is replaced, and a check nobody does does not hold things up', async t => {
  let bad = null;
  const h = await crew(t, async (id, kind, _p, h) => {
    if (kind === 'lead') {
      if (!bad) {
        bad = id;
        throw new Error('usage limit reached');
      }
      await h.do(id, { action: 'add', title: 'Fix the crash on start', take: true });
      await h.do(id, { action: 'done', title: 'Fix the crash on start', result: 'fixed in app.js' });
      return 'Fixed.';
    }
  });
  h.main.say('fix the crash in the app');
  await h.rest().catch(() => {
    throw new Error(
      JSON.stringify([
        h.log,
        h.main.rest,
        h.main.lead,
        h.main.jobs,
        h.main.meta.seats.map(s => [s.id, h.main.run.get(s.id).state, h.main.run.get(s.id).left]),
      ]),
    );
  });
  assert.equal(h.main.rest, 'built');
  assert.equal(h.main.jobs[0].state, 'done');
  assert.ok(h.main.messages.some(m => m.text === 'Fixed.'));
  assert.notEqual(h.main.messages[0].takes[0], bad);
});
test('people who build at the same time get their own copy, and it comes in as soon as it is done', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'copies-')),
    repo = path.join(dir, 'shop'),
    git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' });
  execFileSync('git', ['init', '-q', '-b', 'main', repo]);
  git('config', 'user.email', 'a@b.c');
  git('config', 'user.name', 'A');
  await writeFile(path.join(repo, 'a.txt'), 'one\n');
  git('add', '-A');
  git('commit', '-qm', 'start');
  t.after(() => rm(dir, { recursive: true, force: true }));
  const h = await crew(t, () => new Promise(() => {}), {
    folder: repo,
    copies: new Copies({ home: path.join(dir, 'copies'), room: 0 }),
  });
  await h.do('ann', { action: 'add', titles: ['Change a', 'Make b'], take: true, for: ['Bob'] });
  await until(() => h.main.jobs.length === 2 && h.main.jobs.every(j => j.copy));
  const [a, b] = h.main.jobs;
  assert.notEqual(a.copy.path, b.copy.path);
  assert.equal(b.by, soul(h.main, h.main.seat('bob')));
  assert.throws(() => h.work.hold(h.main, 'ann', path.join(a.copy.root, 'a.txt')), /Your own copy/);
  h.work.hold(h.main, 'ann', path.join(a.copy.path, 'a.txt'));
  await writeFile(path.join(a.copy.path, 'a.txt'), 'two\n');
  await assert.rejects(h.do('ann', { action: 'done', id: a.id, result: 'a says two now' }), /Commit your work/);
  const commit = (c, m) => execFileSync('git', ['-C', c.path, 'commit', '-qam', m]);
  commit(a.copy, 'two');
  const pass = async j => {
    return h
      .do(h.main.meta.seats.find(s => soul(h.main, s) === j.by).id, {
        action: 'done',
        id: j.id,
        result: 'it is all in there',
      })
      .then(said => {
        assert.equal(h.main.jobs.find(x => x.id === j.id).state, 'done');
        return said;
      });
  };
  assert.match(await pass(a), /It is in, and your copy is gone/);
  assert.equal((await readFile(path.join(repo, 'a.txt'), 'utf8')).replaceAll('\r', ''), 'two\n');
  assert.ok(existsSync(a.copy.path), 'kept for the next job');
  assert.doesNotMatch(git('branch'), /change-a/);
  const bob = soul(h.main, h.main.seat('bob')),
    word = h.work.word(h.main, bob);
  assert.match(word, /Came in meanwhile: "Change a" by Ann\. Where yours meets it, take it into your copy now/);
  assert.match(word, /Everything else is in, and everyone is waiting for yours/);
  assert.equal(h.work.word(h.main, bob), ''); // said once, with whatever Bob does next
  assert.match(word.match(/git merge \$\(git -C "([^"]+)"/)[1], /shop$/);
  await writeFile(path.join(b.copy.path, 'a.txt'), 'three\n');
  commit(b.copy, 'three');
  await assert.rejects(pass(b), /does not fit/);
  assert.equal(h.main.jobs[1].state, 'doing');
  assert.equal((await readFile(path.join(repo, 'a.txt'), 'utf8')).replaceAll('\r', ''), 'two\n');
  assert.equal(git('status', '--porcelain'), '');
  assert.ok(existsSync(b.copy.path));
});
test('a change of mind reaches whoever is building at once, and news about the canvas wakes nobody', async t => {
  let go;
  const held = new Promise(r => {
      go = r;
    }),
    saw = [];
  const h = await crew(t, async (id, kind, p, h) => {
    if (kind === 'lead') {
      await h.do(id, { action: 'add', title: 'Make the app', take: true });
      h.main.act({ id: 'a1', by: id, kind: 'run', title: 'sleep', state: 'running' });
      await held;
      return 'The old app is there.';
    }
    if (/You were in the middle of making/.test(p)) {
      saw.push(p);
      await h.do(id, {
        action: 'done',
        title: 'Make the app',
        result: 'the app asks for a first name and a house number',
      });
      return `Done, with first names. #${h.main.jobs[0].id} is in \`#${h.main.jobs[0].id}\``;
    }
    if (kind === 'news') {
      await wait(20);
      await h.do(id, { action: 'check', id: h.main.jobs[0].id, ok: true, note: 'ran it' });
      return 'PASS';
    }
    return 'I also think something';
  });
  h.main.say('Build a tiny web app for our street in this folder');
  await until(() => h.main.jobs.length);
  const lead = h.main.lead.id;
  for (const s of h.main.meta.seats) h.main.quiet(s.id, 'Someone put a sheet on the canvas');
  h.main.say('Change of mind: no accounts at all, just a first name and house number.');
  await wait(20);
  assert.equal(saw.length, 0);
  h.main.act({ id: 'a1', by: lead, kind: 'run', title: 'sleep', state: 'done' });
  await h.rest();
  go();
  await wait(20);
  assert.equal(saw.length, 1);
  assert.match(saw[0], /no accounts at all/);
  assert.deepEqual(
    h.main.messages.map(m => m.from),
    ['user', 'user', lead],
  );
  assert.equal(h.main.messages[2].text, `Done, with first names. “Make the app” is in \`#${h.main.jobs[0].id}\``);
  assert.ok(
    h.log.filter(l => l[1] === 'chat').every(l => l[0] === lead),
    JSON.stringify(h.log),
  );
  h.main.sheets.push({ id: '7030', title: 'Home' }, { id: 'ab12', title: 'Pay' });
  assert.equal(
    h.work.plain(h.main, 'It is on canvas 7030, for $7030 (7030). See “Pay” (ab12).'),
    'It is on “Home”, for $7030 (7030). See “Pay”.',
  );
});

test('what a reader finds is one job for whoever made it, and it never goes round again', async t => {
  const h = await crew(t, () => new Promise(() => {}), { names: ['Ann', 'Bob', 'Cy', 'Di'] }),
    me = id => soul(h.main, h.main.seat(id)),
    now = id => h.main.jobs.find(j => j.id === id);
  await h.do('ann', {
    action: 'add',
    titles: ['Write the store', 'Draw the page', 'Explain it all'],
    take: true,
    for: ['Bob', 'Cy'],
  });
  const [a, b] = h.main.jobs;
  await until(() => h.main.run.get('cy').busy);
  h.main.run.get('di').busy = false;
  const said = await h.do('bob', {
    action: 'done',
    id: b.id,
    result: 'the page is there',
    heads: 'the store has no way to list all',
  });
  assert.match(said, /It is in/);
  assert.match(said, /Still going: .*Write the store/);
  assert.deepEqual([now(b.id).state, now(b.id).read, now(b.id).reader], ['done', 'going', me('di')]);
  assert.match(
    await h.do('ann', { action: 'note', id: a.id, note: 'the store can save' }),
    /Came in meanwhile: "Draw the page" by Bob \(the store has no way to list all\)/,
  );
  assert.doesNotMatch(await h.do('ann', { action: 'note', id: a.id, note: 'and it can load' }), /Came in meanwhile/); // told once
  assert.equal(h.work.word(h.main, soul(h.main, h.main.seat('ann'))), '');
  h.main.run.get('bob').busy = false;
  await h.do('di', { action: 'check', id: b.id, ok: false, note: 'the page is blank when there is nothing' });
  const fix = h.main.jobs.find(j => j.fix);
  assert.deepEqual([fix.by, fix.state], [me('bob'), 'doing']);
  assert.match(h.work.where(fix), /blank when there is nothing/);
  await h.do('bob', { action: 'done', id: fix.id, result: 'it says so now, with a test' });
  assert.deepEqual([now(fix.id).state, now(fix.id).read], ['done', undefined]);
  assert.equal(h.main.jobs.filter(j => j.fix).length, 1);
  h.main.stop();
});
test('one piece of work goes back once at most, to the same eyes, and the rest is said openly', async t => {
  const h = await crew(t, () => new Promise(() => {})),
    now = () => h.main.jobs[0],
    id = who => h.main.meta.seats.find(s => soul(h.main, s) === who).id;
  await h.do('ann', { action: 'add', title: 'Write the store', take: true });
  const j = now();
  await h.do('ann', { action: 'done', id: j.id, result: 'the store is there' });
  const eye = now().checker;
  await h.do(id(eye), { action: 'check', id: j.id, ok: false, note: 'it forgets on restart' });
  assert.equal(now().state, 'doing');
  await h.do('ann', { action: 'done', id: j.id, result: 'it remembers now' });
  assert.equal(now().checker, eye);
  assert.match(h.work.ask(h.main, now()), /it forgets on restart[\s\S]*Look only at whether that is dealt with/);
  await h.do(id(eye), { action: 'check', id: j.id, ok: false, note: 'only after a clean stop' });
  assert.equal(now().state, 'done');
  assert.match(now().note, /Still open: only after a clean stop/);
  h.main.stop();
});
test('all that is wrong with the whole reaches the lead once, and new parts after that get one last word', async t => {
  let told = '';
  const h = await crew(t, async (id, kind, p, h) => {
    if (kind === 'lead') {
      await h.do(id, { action: 'add', titles: ['Write the server', 'Draw the page'], take: true });
      await h.do(id, { action: 'done', title: 'Write the server', result: 'server is up on a port' });
      return 'PASS';
    }
    if (kind === 'work') {
      const j = h.work.mine(h.main, id)[0];
      if (j.look)
        assert.match(h.work.where(j), j.look === 'ask' ? /build the app: a server and a page/ : /as one diff/);
      await h.do(id, {
        action: 'done',
        id: j.id,
        ok: j.look !== 'ask',
        result: j.look === 'ask' ? 'the page never asks the server' : `looked at: ${j.title}`,
      });
      return 'PASS';
    }
    if (kind === 'news') {
      for (const j of h.main.jobs.filter(j => j.read === 'going' && j.reader === soul(h.main, h.main.seat(id))))
        await h.do(id, { action: 'check', id: j.id, ok: true, note: 'looked' });
      return 'PASS';
    }
    if (kind === 'mend') {
      told = p;
      await h.do(id, {
        action: 'add',
        titles: ['Let the page ask the server', 'Let the server answer the page'],
        for: ['Bob', 'Cy'],
      });
      return 'PASS';
    }
    if (kind === 'last') return 'It works now.';
  });
  h.main.say('build the app: a server and a page');
  await h.rest();
  assert.match(told, /the page never asks the server/);
  assert.doesNotMatch(told, /looked at:/);
  assert.deepEqual([h.by('mend').length, h.by('last').length, h.main.jobs.filter(j => j.look).length], [1, 1, 2]);
  assert.equal(h.main.messages.at(-1).text, 'It works now.');
  assert.equal(h.main.rest, 'built');
});
test('the ground is committed before others start from it, and one long part does not go unnoticed', async t => {
  const h = await crew(t, () => new Promise(() => {}), {
    folder: '/nowhere',
    copies: { loose: async () => dirty, head: async () => 'abc', make: async () => null },
  });
  let dirty = '?? store.mjs';
  h.main.meta.own = { path: '/nowhere', root: '/main', branch: 'feat/x', from: 'main' };
  await assert.rejects(
    h.do('ann', { action: 'add', titles: ['Write the store', 'Draw the page'], take: true }),
    /Commit first/,
  );
  dirty = '';
  await h.do('ann', { action: 'add', titles: ['Write the store', 'Draw the page'], take: true, for: ['Bob'] });
  assert.deepEqual([h.main.lead.id, h.main.lead.base], ['ann', 'abc']);
  await until(() => h.main.run.get('bob').busy);
  const b = h.main.jobs[1];
  await h.do('ann', { action: 'done', title: 'Write the store', result: 'the store is there' });
  for (const r of h.main.run.values())
    if (r !== h.main.run.get('bob')) {
      r.busy = false;
      r.news = [];
    }
  h.work.save(h.main, { ...h.main.jobs[0], read: 'fine' });
  h.work.late(h.main);
  assert.ok(!h.main.jobs[1].late);
  h.work.save(h.main, { ...h.main.jobs[1], began: new Date(Date.now() - 11 * 60_000).toISOString() });
  h.work.late(h.main);
  assert.equal(h.main.jobs.find(j => j.id === b.id).late, true);
  assert.ok(h.main.run.get('ann').busy);
  h.main.stop();
});
for (const names of [
  ['Ann', 'Bob', 'Cy', 'Di'],
  ['Ann', 'Bob', 'Cy', 'Di', 'Ed'],
])
  test(`the look at the whole begins while the last fix is still made, and the lead gets all of it at once (${names.length})`, async t => {
    let order = [],
      fixed,
      finish = '',
      mend = '';
    const looked = new Promise(r => {
      fixed = r;
    });
    const h = await crew(
      t,
      async (id, kind, p, h) => {
        if (kind === 'lead') {
          await h.do(id, {
            action: 'add',
            titles: ['Write the server', 'Draw the page', 'Write the import'],
            take: true,
            for: ['Bob', 'Cy'],
          });
          await h.do(id, { action: 'done', title: 'Write the server', result: 'server is up on a port' });
          return 'PASS';
        }
        if (kind === 'work') {
          const j = h.work.mine(h.main, id)[0],
            w = h.work.where(j);
          if (j.look) {
            order.push(j.look);
            if (j.look === 'seams') {
              assert.match(w, /being fixed right now, so leave it out:\n.*the button is dead/);
              assert.match(w, /but for the last fixes/);
            }
          }
          if (j.fix) {
            order.push('fix');
            await looked;
            order.push('fixed');
          }
          if (j.title === 'Write the import') await until(() => h.main.jobs.some(x => x.fix));
          await h.do(id, {
            action: 'done',
            id: j.id,
            ok: j.look !== 'seams',
            result: j.look === 'seams' ? 'two saves at once lose one' : `finished: ${j.title}`,
          });
          if (j.look === 'seams') {
            if (names[4]) await until(() => h.main.jobs.some(x => x.look === 'ask' && x.state === 'done'));
            fixed();
          }
          return 'PASS';
        }
        if (kind === 'news') {
          for (const j of h.main.jobs.filter(j => j.read === 'going' && j.reader === soul(h.main, h.main.seat(id)))) {
            const bad = j.title === 'Draw the page';
            await h.do(id, { action: 'check', id: j.id, ok: !bad, note: bad ? 'the button is dead' : 'looked' });
          }
          return 'PASS';
        }
        if (kind === 'finish') {
          finish = p;
          return 'It works.';
        }
        if (kind === 'mend') {
          mend = p;
          return 'PASS';
        }
      },
      { names },
    );
    const beat = setInterval(() => h.main.mind(), 10);
    t.after(() => clearInterval(beat));
    h.main.say('build the app: a server, a page and an import');
    await h.rest();
    assert.ok(order.indexOf('seams') > -1 && order.indexOf('seams') < order.indexOf('fixed'), order.join());
    assert.deepEqual(
      h.main.jobs
        .filter(j => j.look)
        .map(j => j.look)
        .sort(),
      ['ask', 'seams'],
    );
    assert.equal(h.by('finish').length, 1);
    const early = /went over the whole already/.test(finish);
    if (names[4]) assert.ok(early);
    assert.match(early ? finish : mend, /two saves at once lose one/);
    assert.equal(h.by('mend').length, early ? 0 : 1);
    assert.equal(h.main.rest, 'built');
  });
test('a long list of what is wrong is fixed by two: the maker, and whoever found it', async t => {
  const h = await crew(t, () => new Promise(() => {})),
    me = id => soul(h.main, h.main.seat(id));
  await h.do('ann', { action: 'add', titles: ['Write the store', 'Draw the page'], take: true, for: ['Bob'] });
  await until(() => h.main.jobs[1].by === me('bob'));
  await h.do('bob', { action: 'done', title: 'Draw the page', result: 'the page is there' });
  const page = h.main.jobs.find(j => j.title === 'Draw the page'),
    ask = () =>
      h.work.ask(
        h.main,
        h.main.jobs.find(j => j.id === page.id),
        true,
      );
  h.work.save(h.main, { ...page, read: 'going', reader: me('cy') });
  assert.doesNotMatch(ask(), /share the fixing/);
  h.work.save(h.main, {
    ...h.main.jobs.find(j => j.id === page.id),
    commit: 'abc1234',
    read: 'going',
    reader: me('cy'),
  });
  assert.match(ask(), /share the fixing: Bob's half in note/);
  for (const r of h.main.run.values()) r.busy = false;
  const said = await h.do('cy', {
    action: 'check',
    id: page.id,
    ok: false,
    note: 'the button is dead',
    yours: 'the server takes a price below nothing',
  });
  assert.match(said, /Bob gets the rest/);
  const fixes = h.main.jobs.filter(j => j.fix);
  assert.deepEqual(
    fixes.map(j => j.for),
    [me('bob'), me('cy')],
  );
  assert.match(fixes[0].brief, /the button is dead\nCy fixes this meanwhile, so leave it alone: the server takes/);
  assert.match(fixes[1].brief, /You found this yourself: the server takes a price below nothing\nBob fixes the rest/);
  await until(() => fixes.every(f => h.main.jobs.find(j => j.id === f.id).by === f.for));
  h.main.stop();
});
