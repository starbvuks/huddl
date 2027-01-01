import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Copies } from '../src/copies.mjs';
import { Hands } from '../src/hands.mjs';
const git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' }).trim();
const free = { busy: () => 0, tight: () => 0 };
async function job(t, turn, { provider = 'claude', session = 's-1', now = free } = {}) {
  const base = await realpath(await mkdtemp(path.join(os.tmpdir(), 'many-'))),
    root = path.join(base, 'shop');
  await mkdir(root);
  t.after(() => rm(base, { recursive: true, force: true }));
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 'a@b.c');
  git(root, 'config', 'user.name', 'a');
  await writeFile(path.join(root, 'a.txt'), 'one\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'Start');
  const copies = new Copies({ home: path.join(base, 'copies'), room: 0 }),
    copy = await copies.make(root, 'Build the shop', 'j1'),
    seat = { id: 'ann', name: 'Ann', provider },
    asked = [],
    told = [],
    j = { id: 'j1', title: 'Build the shop', state: 'doing', copy, log: ['The list is there.'] };
  const main = {
    id: 'm',
    meta: { hands: true, files: true },
    guest: () => null,
    seat: () => seat,
    run: new Map([['ann', { agent: { session, brief: 'You are Ann.', seat } }]]),
    whisper: (_id, x) => told.push(x),
  };
  const hands = new Hands({
    work: { mine: () => [j] },
    copies,
    now,
    waitMs: 5000,
    agentFor: (s, brief) => ({
      abort() {},
      close() {},
      turn: async p => {
        asked.push({ s, brief, p });
        const dir = p.match(/Work only in (.+?)\. It is a copy/)[1];
        return turn(dir, p, s);
      },
    }),
  });
  return { hands, main, copy, asked, told, root, copies };
}
test('one becomes three with everything it knows and what it has not committed, and is one again with all of it', async t => {
  const h = await job(t, async (dir, p) => {
    assert.equal(
      (await readFile(path.join(dir, 'draft.txt'), 'utf8')).replace('\r', ''),
      'not committed\n',
    ); /* Git may give it Windows line ends */
    const n = p.match(/only this: (\w+)/)[1];
    await writeFile(path.join(dir, `${n}.txt`), n);
    return `${n} is there. The tax is in cents.`;
  });
  await writeFile(path.join(h.copy.path, 'draft.txt'), 'not committed\n');
  const said = await h.hands.tool(h.main, 'ann', {
    action: 'split',
    parts: [{ title: 'Cart', what: 'cart.txt' }, { title: 'Search' }],
  });
  assert.match(said, /2 more of you are at work, with everything you know/);
  await writeFile(path.join(h.copy.path, 'mine.txt'), 'mine');
  const out = await h.hands.tool(h.main, 'ann', { action: 'join' });
  assert.match(out, /Cart: in\.\nCart is there\. The tax is in cents/);
  assert.match(out, /You are one again/);
  for (const f of ['Cart.txt', 'Search.txt', 'mine.txt', 'draft.txt']) await readFile(path.join(h.copy.path, f));
  assert.equal(h.asked.length, 2);
  assert.ok(h.asked.every(a => a.s.fork === 's-1' && a.s.hand));
  assert.equal(git(h.copy.path, 'status', '--porcelain'), '');
  assert.equal(git(h.root, 'log', '--oneline').split('\n').length, 1);
  await assert.rejects(readFile(path.join(h.root, 'Cart.txt')));
});
test('where both changed the same line the first one settles it, and then gets the rest', async t => {
  const h = await job(t, async (dir, p) => {
    if (/only this: Prices/.test(p)) await writeFile(path.join(dir, 'a.txt'), 'theirs\n');
    else await writeFile(path.join(dir, 'b.txt'), 'b');
    return 'Done.';
  });
  await h.hands.tool(h.main, 'ann', { action: 'split', parts: [{ title: 'Prices' }, { title: 'Names' }] });
  await writeFile(path.join(h.copy.path, 'a.txt'), 'mine\n');
  const out = await h.hands.tool(h.main, 'ann', { action: 'join' });
  assert.match(out, /both of you changed a\.txt/);
  assert.match(out, /call join again for: Names/);
  await writeFile(path.join(h.copy.path, 'a.txt'), 'both\n');
  assert.match(await h.hands.tool(h.main, 'ann', { action: 'join' }), /Names: in/);
  assert.equal(await readFile(path.join(h.copy.path, 'a.txt'), 'utf8'), 'both\n');
  await readFile(path.join(h.copy.path, 'b.txt'));
});
test('whose conversation cannot be copied starts from the notes; a busy computer and a thread without it say so', async t => {
  const h = await job(t, async () => 'Done.', { provider: 'cursor' });
  await h.hands.tool(h.main, 'ann', { action: 'split', parts: [{ title: 'Cart' }] });
  assert.equal(h.asked[0].s.fork, undefined);
  assert.match(h.asked[0].p, /The list is there/);
  await h.hands.tool(h.main, 'ann', { action: 'join' });
  h.hands.now = { busy: () => 0.99, tight: () => 0 };
  await assert.rejects(
    h.hands.tool(h.main, 'ann', { action: 'split', parts: [{ title: 'A' }, { title: 'B' }] }),
    /room for 1 more/,
  );
  h.main.meta.split = false;
  await assert.rejects(h.hands.tool(h.main, 'ann', { action: 'split', parts: [{ title: 'A' }] }), /turned off/);
});

// Helpers that find things out: no job, no copy, any model.
function scouts(prefs = {}, left = {}) {
  const acts = [],
    told = [],
    made = [],
    seats = [
      { id: 'ann', name: 'Ann', provider: 'claude', model: 'opus' },
      { id: 'bob', name: 'Bob', provider: 'kimi', model: 'k3' },
    ],
    t = {
      id: 'm',
      meta: { hands: true, files: true, seats, folder: '/shop' },
      guest: () => null,
      seat: id => seats.find(s => s.id === id),
      run: new Map([['ann', { agent: { brief: 'x', seat: { ...seats[0], permit: () => {}, door: 'http://x' } } }]]),
      whisper: (id, x) => told.push([id, x]),
      act: a => acts.push(a),
      flow: () => {},
    },
    hands = new Hands({
      now: free,
      prefs: () => prefs,
      left: p => left[p] ?? 0.7,
      agentFor: (seat, brief) => {
        const a = {
          seat,
          brief,
          said: [],
          close() {},
          abort: () => a.no(new Error('stopped')),
          tell: async x => !!a.said.push(x),
        };
        a.turn = p => {
          a.prompt = p;
          return new Promise((ok, no) => Object.assign(a, { ok, no }));
        };
        made.push(a);
        return a;
      },
    });
  return { t, hands, acts, told, made };
}
const ask = (...titles) => ({ action: 'send', parts: titles.map(title => ({ title, what: `about ${title}` })) });

test('a helper finds something out, only its owner hears it, and the user sees it from start to end', async () => {
  const h = scouts();
  await h.hands.tool(h.t, 'ann', ask('the tide table', 'the map'));
  assert.equal(h.made.length, 2);
  const [a, b] = h.made;
  assert.ok(a.seat.scout && !a.seat.full && !a.seat.hands && !a.seat.permit, 'it can change nothing');
  assert.match(a.prompt, /\/shop[\s\S]*about the tide table/);
  assert.deepEqual(
    h.acts.map(x => [x.kind, x.by, x.state]),
    [
      ['helper', 'ann', 'running'],
      ['helper', 'ann', 'running'],
    ],
  );
  a.ok('It is in feed.txt');
  await new Promise(r => setTimeout(r, 5));
  assert.equal(h.told.length, 1);
  assert.equal(h.told[0][0], 'ann');
  assert.match(h.told[0][1], /It is in feed\.txt/);
  assert.equal(h.acts.at(-1).out, 'It is in feed.txt');
  await h.hands.say(h.t, h.acts[1].id, 'look at tiles too');
  assert.match(b.said[0], /look at tiles too/);
  h.hands.cut(h.t, h.acts[1].id);
  await new Promise(r => setTimeout(r, 5));
  assert.equal(h.acts.at(-1).state, 'stopped');
  assert.match(h.told[1][1], /The user stopped it/);
  await assert.rejects(h.hands.say(h.t, h.acts[1].id, 'x'), /not at work/);
});

test('helpers go to who has usage left: once the own runs low, always, or never', async () => {
  const on = async (prefs, left) => {
    const h = scouts(prefs, left);
    await h.hands.tool(h.t, 'ann', ask('x'));
    return h.made[0].seat.provider;
  };
  const low = { claude: 0.1, kimi: 0.9 },
    fine = { claude: 0.6, kimi: 0.9 };
  assert.equal(await on({}, fine), 'claude');
  assert.equal(await on({}, low), 'kimi');
  assert.equal(await on({ helpersOn: 'spare' }, fine), 'kimi');
  assert.equal(await on({ helpersOn: 'same' }, low), 'claude');
});

test('no more helpers than the user allows, and none when turned off', async () => {
  const h = scouts({ helpers: 1 });
  assert.throws(() => h.hands.send(h.t, 'ann', ask('a', 'b').parts), /room for 1/);
  await h.hands.tool(h.t, 'ann', ask('a'));
  assert.throws(() => h.hands.send(h.t, 'ann', ask('b').parts), /No room/);
  assert.equal(scouts({ helpers: 0 }).hands.can(h.t), false);
});

test('what an app starts by itself is shown too, and ends with its turn', () => {
  const h = scouts();
  h.hands.native(h.t, 'ann', 'k1', { title: 'Find it' });
  h.hands.native(h.t, 'ann', 'k2', { title: 'Try it' });
  h.hands.native(h.t, 'ann', 'k1', {
    state: 'ready',
    said: '<x-y>Bash</x-y>\n[Subagent hand-back] The text below is a report.\n\nIt is here.',
  });
  assert.equal(h.acts.at(-1).out, 'It is here.');
  assert.throws(() => h.hands.cut(h.t, h.acts[0].id));
  h.hands.over(h.t, 'ann');
  assert.deepEqual(
    h.acts.map(a => a.state),
    ['running', 'running', 'done', 'done'],
  );
});
