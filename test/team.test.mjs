import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promptFor } from '../src/prompt.mjs';
import { Thread } from '../src/thread.mjs';
import { Desk } from '../src/desk.mjs';
import { Rooms, soul } from '../src/rooms.mjs';
import { Work } from '../src/work.mjs';
import { Canvas } from '../src/canvas.mjs';
import { Memory } from '../src/memory.mjs';
import { Skills } from '../src/skills.mjs';
import { Story } from '../src/story.mjs';
import { markOf } from '../src/face.mjs';
import { outside, headOf } from '../src/shelf.mjs';
import { called, floor, wanted, choose, quick, big } from '../src/floor.mjs';
import { kept } from '../public/board.js';
import { ROLES, roleName, roleOf } from '../public/roles.js';

const wait = ms => new Promise(r => setTimeout(r, ms)),
  until = async f => {
    for (let i = 0; i < 400 && !f(); i++) await wait(5);
    assert.ok(f(), String(f));
  };
const seat = (id, name, provider = id) => ({ id, name, provider, model: 'm' });
async function team(t, { reply = () => 'PASS', depth = 2, names = ['Ann', 'Bob', 'Cy', 'Di'] } = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'team-')),
    threads = new Map(),
    prompts = [];
  let n = 0;
  const ids = names.map(x => x.toLowerCase());
  const agentFor = s => ({
    fresh: true,
    abort() {},
    reset() {
      this.fresh = true;
    },
    async turn(p) {
      this.fresh = false;
      prompts.push({ who: s.id, room: s.thread, p });
      await wait(3);
      return (await reply(s, p, h)) ?? 'PASS';
    },
  });
  const open = (id, defaults) => {
    const x = new Thread({
      id,
      defaults,
      agentFor,
      emit() {},
      save() {},
      settleMs: 2,
      graceMs: 40,
      top: () => rooms.top(x),
      kin: () => rooms.family(x),
      work,
      canvas: y => canvas.list(y),
      rested: r => rooms.rested(r),
      present: () => Date.now(),
      held: () => !!x.meta.room && !!rooms.top(x).meta.stopped,
    });
    threads.set(id, x);
    return x;
  };
  const rooms = new Rooms({
      threads,
      create: extra => open(`room-${++n}-id`, extra),
      catalog: () => [],
      work: () => work,
    }),
    work = new Work({ rooms }),
    canvas = new Canvas({ rooms, files: { at: () => '/nowhere' } });
  const main = open('main-thread', {
      title: 'Harbor',
      seats: ids.map((id, i) => seat(id, names[i])),
      depth,
      hands: false,
    }),
    desk = new Desk({
      data: dir,
      port: 4749,
      thread: id => threads.get(id),
      rooms,
      work,
      canvas,
      holdMs: 20,
      neo: () => ({ list: async () => [] }),
      cua: { start: async () => {}, kill() {} },
    });
  const call = async (r, who, name, args = {}) => {
    const x = await desk.serve(desk.door(r.id, who).split('/').pop(), {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name, arguments: args },
    });
    return { text: x.body.result.content[0].text, bad: !!x.body.result.isError };
  };
  t.after(async () => {
    for (const x of threads.values()) x.halt();
    await rm(dir, { recursive: true, force: true });
  });
  const h = {
    main,
    rooms,
    work,
    canvas,
    threads,
    prompts,
    call,
    dir,
    room: x => [...threads.values()].find(y => y.meta.title === x),
    heard: (r, who) =>
      prompts
        .filter(p => p.room === r.id && p.who === who)
        .map(p => p.p)
        .join('\n'),
  };
  return h;
}

test('how many answers the user wants is read from how they say it', () => {
  assert.equal(wanted('one of you reply to me on this'), 1);
  assert.equal(
    wanted(
      'split the work so nobody doubles up, one fixes the rounding, one draws a screen, and whoever is free checks the others',
    ),
    null,
  );
  assert.equal(wanted('one of you fixes the tests, another draws the screen'), null);
  assert.equal(wanted('one of you draws it'), 1);
  assert.equal(wanted('Claude and Kimi, talk privately, just the two of you, about colour'), null);
  const names = ['Claude', 'Kimi', 'Mr. Moss'];
  for (const s of ['Next: Kimi, look it up', 'Claude and Kimi, talk', 'do it. Mr. Moss: draw'])
    assert.ok(called(s, names), s);
  for (const s of ['one of you check what Claude said', 'is Kimi right?']) assert.ok(!called(s, names), s);
  assert.equal(wanted('whoever knows css, fix the header'), 1);
  assert.equal(
    wanted(`${'here is a long note about many things that matter to me '.repeat(4)} and could someone check the logs`),
    null,
  );
  assert.equal(wanted('can someone check the logs?'), 1);
  assert.equal(wanted('two of you look at this'), 2);
  assert.equal(wanted('what do you all think'), null);
  assert.equal(wanted('one of you said this earlier, why?'), null);
});
test('when the user wants one answer, exactly one speaks and it is settled before anyone starts', async t => {
  const h = await team(t, { depth: 1, reply: (s, p) => (p.includes('settled on you') ? `${s.name} here` : 'PASS') });
  const m = h.main.say('one of you tell me what a neap tide is');
  assert.equal(m.takes.length, 1);
  await until(() => !h.main.active());
  assert.deepEqual(
    h.main.messages.map(x => x.from),
    ['user', m.takes[0]],
  );
  assert.equal(h.prompts.filter(p => p.p.includes('settled on you')).length, 1);
});
test('the one it fell to can hand it to someone better, once', async t => {
  const h = await team(t, {
    depth: 1,
    reply: (s, p) => (p.includes('settled on you') ? (s.id === 'cy' ? 'Cy answers' : '+give @Cy') : 'PASS'),
  });
  h.main.pick = () => ['ann'];
  h.main.say('one of you explain');
  await until(() => h.main.messages.length > 1);
  assert.equal(h.main.messages[1].from, 'cy');
  assert.deepEqual(h.main.messages[0].takes, ['cy']);
});
test('only a couple of voices at a time, but whoever is addressed always', () => {
  const o = { people: 6, busy: 0, last: id => +id, must: () => false };
  assert.deepEqual(floor(['5', '1', '3'], o), ['1', '3']);
  assert.deepEqual(floor(['5', '1', '3'], { ...o, must: () => true }), ['5', '1', '3']);
  assert.deepEqual(floor(['5', '1'], { ...o, busy: 2 }), []);
});
test('a job has one owner, someone else checks it, and it can come back', async t => {
  const h = await team(t);
  await h.call(h.main, 'ann', 'work', { action: 'add', title: 'Write the tide table', take: true });
  const j = h.main.jobs[0];
  assert.equal(j.state, 'doing');
  assert.match((await h.call(h.main, 'bob', 'work', { action: 'take', id: j.id })).text, /Ann has that one/);
  assert.match(
    (await h.call(h.main, 'bob', 'work', { action: 'add', title: 'write the tide table please' })).text,
    /already there/,
  );
  assert.match(
    (await h.call(h.main, 'ann', 'work', { action: 'done', id: j.id, result: 'It is in ~/tides.md, 31 rows' })).text,
    /is checking it/,
  );
  const c = h.main.jobs[0].checker;
  assert.notEqual(c, soul(h.main, h.main.seat('ann')));
  const who = h.main.meta.seats.find(s => soul(h.main, s) === c).id;
  assert.ok((await h.call(h.main, 'ann', 'work', { action: 'check', id: j.id, ok: true, note: 'fine' })).bad);
  await h.call(h.main, who, 'work', { action: 'check', id: j.id, ok: false, note: 'row 12 is wrong' });
  assert.equal(h.main.jobs[0].state, 'doing');
  await until(() => h.heard(h.main, 'ann').includes('row 12 is wrong'));
});
test('two people never change the same file at once', async t => {
  const h = await team(t);
  await h.call(h.main, 'ann', 'work', { action: 'add', title: 'Fix the header', take: true });
  h.work.hold(h.main, 'ann', '/x/a.css');
  assert.throws(() => h.work.hold(h.main, 'bob', '/x/a.css'), /Ann is changing that file/);
  h.work.hold(h.main, 'bob', '/x/b.css');
  await h.call(h.main, 'ann', 'work', { action: 'done', result: 'header fixed in a.css', title: 'Fix the header' });
  h.work.hold(h.main, 'bob', '/x/a.css');
});
test('two of them can talk alone, and nobody else hears or sees it', async t => {
  const h = await team(t, {
    reply: (s, p) => (p.includes('SECRETLY') && s.thread.startsWith('room') ? 'understood +wrap\n+wrap' : 'PASS'),
  });
  const r = await h.call(h.main, 'ann', 'rooms', {
    action: 'talk',
    people: ['Bob'],
    say: 'SECRETLY, I think the plan is wrong',
  });
  assert.equal(r.bad, false, r.text);
  const p = [...h.threads.values()].find(x => x.meta.room?.pair);
  await until(() => p.messages.some(m => m.from === 'bob'));
  await until(() => !p.active());
  assert.ok(!h.prompts.some(x => ['cy', 'di'].includes(x.who) && x.p.includes('SECRETLY')));
  assert.ok(!(await h.call(h.main, 'cy', 'rooms', { action: 'look' })).text.includes('Ann and Bob'));
  assert.match((await h.call(h.main, 'bob', 'rooms', { action: 'look' })).text, /private chat with Ann/);
  assert.ok(!JSON.stringify(h.main.acts).includes('SECRETLY'));
  assert.ok((await h.call(p, 'bob', 'rooms', { action: 'send', room: 'main', say: 'x' })).bad);
  await h.call(h.main, 'bob', 'rooms', { action: 'talk', people: ['Ann'], say: 'again' });
  assert.equal([...h.threads.values()].filter(x => x.meta.room?.pair).length, 1);
});
test('a room is entered by permission, can have admins, and closes with what came out of it', async t => {
  const h = await team(t, { depth: 0 });
  await h.call(h.main, 'ann', 'rooms', { action: 'create', room: 'Tides', purpose: 'the table', people: ['Bob'] });
  const r = h.room('Tides');
  assert.equal(h.main.seat('ann').away, r.id, 'whoever goes there leaves the main room');
  await until(() => h.heard(h.main, 'bob').includes('invites you'));
  await h.call(h.main, 'bob', 'rooms', {
    action: 'answer',
    id: /id "(r\d+)"/.exec(h.heard(h.main, 'bob'))[1],
    yes: true,
  });
  assert.ok(h.main.seat('bob').away);
  assert.ok((await h.call(h.main, 'cy', 'rooms', { action: 'ask_to_join', room: 'Tides' })).bad, 'a reason is needed');
  await h.call(h.main, 'cy', 'rooms', { action: 'ask_to_join', room: 'Tides', why: 'I know the harbour' });
  assert.ok(!r.seat('cy'));
  await until(() => h.heard(r, 'ann').includes('I know the harbour'));
  const id = /id "(r\d+)"/.exec(h.heard(r, 'ann'))[1];
  assert.ok((await h.call(r, 'bob', 'rooms', { action: 'answer', id, yes: true })).bad);
  await h.call(r, 'ann', 'rooms', { action: 'run', room: 'Tides', admins: ['Bob'] });
  assert.equal(r.meta.room.admins.length, 1);
  await h.call(r, 'ann', 'rooms', { action: 'answer', id, yes: false, why: 'enough people' });
  await until(() => h.heard(h.main, 'cy').includes('enough people'));
  await until(() => !r.active());
  assert.ok((await h.call(r, 'bob', 'rooms', { action: 'run', room: 'Tides', close: true })).bad);
  const c = await h.call(r, 'bob', 'rooms', {
    action: 'run',
    room: 'Tides',
    close: true,
    outcome: 'Low water is at six, see table.',
  });
  assert.equal(c.bad, false, c.text);
  assert.ok(r.meta.archived);
  const m = h.main.messages.at(-1);
  assert.match(m.text, /Low water is at six/);
  assert.equal(m.via, 'Tides');
  assert.equal(h.main.seat('ann').away, undefined);
});
test('a room is not closed under work that is still going on', async t => {
  const h = await team(t);
  await h.call(h.main, 'ann', 'rooms', { action: 'create', room: 'Tides', purpose: 'the table' });
  const r = h.room('Tides');
  await h.call(r, 'ann', 'work', { action: 'add', title: 'Measure', take: true });
  assert.match(
    (await h.call(r, 'ann', 'rooms', { action: 'run', room: 'Tides', close: true, outcome: 'all is done here' })).text,
    /still going on/,
  );
  assert.ok(!r.meta.archived);
});
test('a question stays until it is answered or skipped, whatever else the user writes', async t => {
  const card = '```ask\n? Which harbour do you mean?\n- North\n- South\n```';
  const h = await team(t, {
    depth: 1,
    reply: (s, p) => (s.id === 'ann' && !p.includes('anything else') ? card : 'PASS'),
  });
  h.main.say('@Ann plan it');
  await until(() => h.main.cards().length === 1);
  h.main.say('anything else going on?');
  assert.equal(h.main.cards().length, 1);
  h.main.skip([h.main.cards()[0].n]);
  assert.equal(h.main.cards().length, 0);
});
test('cutting in does not break off someone in the middle of a job', async t => {
  let go;
  const held = new Promise(r => {
    go = r;
  });
  const h = await team(t, {
    reply: async (s, p) => {
      if (s.id === 'ann' && p.includes('build it')) {
        await held;
        return 'built';
      }
      return 'PASS';
    },
  });
  h.main.say('@Ann build it');
  await until(() => h.main.run.get('ann').busy);
  await h.call(h.main, 'ann', 'work', { action: 'add', title: 'Build it', take: true });
  h.main.say('how is the weather?');
  assert.ok(h.main.run.get('ann').busy);
  go();
  await until(() => h.main.messages.some(m => m.text === 'built'));
});
test('the canvas: everyone sees it, the maker changes it, the others pin comments', async t => {
  const h = await team(t);
  const put = await h.call(h.main, 'ann', 'canvas', {
    action: 'put',
    title: 'Login',
    html: '<h1>Hello there, sailor</h1>',
    width: 390,
  });
  assert.equal(put.bad, false, put.text);
  const s = h.main.sheets[0];
  assert.ok((await h.call(h.main, 'bob', 'canvas', { action: 'edit', id: s.id, old: 'Hello', new: 'Hi' })).bad);
  await h.call(h.main, 'bob', 'canvas', { action: 'comment', id: s.id, text: 'too loud', x: 50, y: 10 });
  await until(() => h.heard(h.main, 'ann').includes('too loud'));
  await h.call(h.main, 'ann', 'canvas', { action: 'edit', id: s.id, old: 'Hello', new: 'Hi' });
  assert.equal(h.main.sheets[0].rev, 2);
  assert.match(h.main.sheets[0].html, /Hi there/);
  await h.call(h.main, 'ann', 'canvas', { action: 'settle', id: s.id, comment: h.main.sheets[0].notes[0].id });
  assert.ok(h.main.sheets[0].notes[0].done);
  assert.match(h.main.sheets[0].html, /Hi there/);
  const page = await h.canvas.whole(h.main, { html: '<head><script>x</script></head>' });
  assert.ok(page.indexOf('Content-Security-Policy') < page.indexOf('<script>x'));
});
test('a mark is rebuilt from plain shapes and carries nothing else', () => {
  assert.equal(
    markOf('<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5" fill="red" onload="x()"/></svg>'),
    '<circle cx="12" cy="12" r="5" fill="currentColor"/>',
  );
  assert.throws(() => markOf('<image href="http://x"/>'), /only simple shapes/);
  assert.throws(() => markOf('hello'), /at least one shape/);
  assert.ok(!markOf('<path d="M0 0L5 5" stroke="url(#a)" transform="url(1)"/>').includes('url'));
});
test('links are only fetched from the open web', async () => {
  for (const u of [
    'http://127.0.0.1:4749/',
    'http://192.168.1.1/',
    'http://[::1]/',
    'http://[::ffff:127.0.0.1]/',
    'file:///etc/passwd',
    'http://169.254.169.254/',
    'http://a:b@1.1.1.1/',
    'http://1.1.1.1:8080/',
  ])
    assert.equal(await outside(u), null, u);
  assert.ok(await outside('https://1.1.1.1/'));
  assert.deepEqual(
    headOf(
      '<title>x</title><meta property="og:title" content="A &amp; B"><meta content="/i.png" property="og:image">',
      'https://a.b/c',
    ),
    { title: 'A & B', about: '', site: '', image: 'https://a.b/i.png' },
  );
});
test('what carries over is short, plain and never private', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'mem-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const m = await new Memory(dir).load();
  await m.add('Likes short answers', { by: 'claude' });
  await assert.rejects(m.add('They are depressed', { by: 'claude' }), /private/);
  await m.add('My therapist is on Tuesdays', { by: 'user' });
  assert.equal(m.items.length, 2);
  assert.match(m.text(), /- Likes short answers/);
  assert.equal((await new Memory(dir).load()).items.length, 2);
  await m.drop(m.items[0].id);
  assert.equal(m.items.length, 1);
});
test('skills are found, opened, and never lead outside their folder', async t => {
  const home = await mkdtemp(path.join(os.tmpdir(), 'skills-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const d = path.join(home, '.claude/skills/tide-charts');
  await mkdir(d, { recursive: true });
  await writeFile(
    path.join(d, 'SKILL.md'),
    '---\nname: tide-charts\ndescription: >\n  Draw clean tide\n  charts\n---\nUse blue.',
  );
  let off = [];
  const s = new Skills({ home, off: () => off });
  assert.match(await s.tool({ find: 'a chart of the tide' }), /tide-charts: Draw clean tide charts/);
  assert.match(await s.tool({ read: 'tide-charts' }), /Use blue/);
  await assert.rejects(s.tool({ read: 'tide-charts', file: '../../../x' }), /not part/);
  off = ['tide-charts'];
  await assert.rejects(s.tool({ read: 'tide-charts' }), /turned it off/);
});
test('every agent is told the skills its own app does not show, once each, with those of plugins', async t => {
  const home = await mkdtemp(path.join(os.tmpdir(), 'skills-')),
    put = async (f, s) => {
      await mkdir(path.dirname(path.join(home, f)), { recursive: true });
      await writeFile(path.join(home, f), s);
    },
    skill = (name, more = '') =>
      `---\nname: ${name}\ndescription: Does ${name}. And more.\n${more}---\nBody of ${name}, see $\{CLAUDE_PLUGIN_ROOT}/x.md`,
    box = '.claude/plugins/cache/shop/folder/1.0.0';
  t.after(() => rm(home, { recursive: true, force: true }));
  await put('.claude/skills/one/SKILL.md', skill('one'));
  await put('.agents/skills/two/SKILL.md', skill('two'));
  await symlink(path.join(home, '.agents/skills/two'), path.join(home, '.claude/skills/two-too'), 'junction');
  await put('.cursor/skills/three/SKILL.md', skill('three'));
  await put('.claude/skills/mine/SKILL.md', skill('mine', 'disable-model-invocation: true\n'));
  await put(`${box}/skills/fold/SKILL.md`, skill('fold'));
  await put(`${box}/.claude-plugin/plugin.json`, '{"name":"folder","commands":"./c"}');
  await put(
    '.claude/plugins/installed_plugins.json',
    JSON.stringify({ plugins: { 'folder@shop': [{ installPath: path.join(home, box) }] } }),
  );
  let off = [];
  const s = new Skills({ home, off: () => off }),
    told = (who, full = true) => [...s.brief(who, full).matchAll(/^- ([\w-]+(?::[\w-]+)?)/gm)].map(m => m[1]);
  await s.list();
  assert.deepEqual(told('claude'), ['three']);
  assert.deepEqual(told('codex'), ['folder:fold', 'one', 'three']);
  assert.deepEqual(told('cursor'), ['folder:fold']);
  assert.deepEqual(told('kimi'), ['folder:fold', 'one', 'three']);
  assert.deepEqual(told('somebody'), ['folder:fold', 'one', 'three', 'two-too'].sort());
  assert.deepEqual(told('claude', false).length, 4, 'without its own app around it, it sees none by itself');
  off = ['one'];
  assert.deepEqual(told('codex'), ['folder:fold', 'three']);
  assert.match(await s.tool({ read: 'fold' }), /Body of fold, see .*1\.0\.0\/x\.md/);
  assert.deepEqual(s.called('/folder:fold this and /mine'), ['folder:fold', 'mine']);
  const v = (await s.view()).find(x => x.id === 'folder:fold');
  assert.deepEqual([v.plugin, v.runs, v.dir, v.root], ['folder', true, undefined, undefined]);
  s.all = Array.from({ length: 900 }, (_, i) => ({ id: `skill-${i}`, about: 'x'.repeat(300), at: [] }));
  s.at = Date.now();
  assert.ok(s.brief('kimi', true).length < 5100);
  assert.match(s.brief('kimi', true), /and \d+ more \(find\)$/);
});
test('a long thread keeps a short record, and someone fresh gets that instead of everything', async t => {
  const h = await team(t);
  for (let i = 0; i < 60; i++) h.main.add(i % 6 ? 'ann' : 'user', `line ${i} ${'x'.repeat(200)}`);
  const st = new Story({
    ask: async (_how, text) => `What the user wants: tides. ${'y'.repeat(100)} saw ${text.length}`,
    near: 3000,
    step: 3000,
  });
  await st.write(h.main);
  assert.ok(h.main.story.upto > 40 && h.main.story.upto < 60);
  const p = promptFor(h.main, 'bob', 'chat');
  assert.match(p, /What happened here up to #/);
  assert.ok(p.includes('line 59'));
  assert.equal(st.due(h.main).length, 0);
});
test('the board keeps what mattered and sets the rest aside', () => {
  const b = Array.from({ length: 40 }, (_, i) => ({ id: `${i}`, kind: 'idea', text: `t${i}`, by: 'ann', n: i })),
    k = kept(
      [
        ...b,
        { id: 'u', kind: 'idea', text: 'mine', by: 'user', n: 99 },
        { id: 'd', kind: 'decided', text: 'blue', by: 'bob', n: 98 },
      ],
      [
        { n: 3, by: 'bob', kind: 'spark' },
        { n: 3, by: 'cy', kind: 'spark' },
        { n: 5, by: 'cy', kind: '🔥' },
      ],
    );
  assert.ok(k.open.some(i => i.id === '3'));
  assert.ok(k.open.some(i => i.id === 'u'));
  assert.ok(k.open.length <= 8);
  assert.equal(k.decided.length, 1);
  assert.ok(k.aside.length > 30);
  assert.ok(!k.aside.some(i => Number.isNaN(k.worth(i))));
});

test('something with many sides is led by whoever thinks it through, not by whoever types fastest', () => {
  const p = [
    { id: 'fast', text: 'server rental booking', quick: true },
    { id: 'deep', text: '' },
  ];
  assert.deepEqual(choose('build the rental booking server', p, 1), ['deep']);
  assert.deepEqual(
    choose(
      'build the rental booking server',
      p.map(x => ({ ...x, quick: false })),
      1,
    ),
    ['fast'],
  );
  assert.ok(quick({ model: 'kimi-code/k3.1-pro-highspeed' }));
  assert.ok(!quick({ model: 'claude-opus-5-6' }));
  assert.ok(big('word '.repeat(130)));
  assert.ok(big('- a\n- b\n- c\n- d\n- e'));
  assert.ok(!big('fix the login bug'));
});
test('they can take on a role of their own, unless the user gave them one', async t => {
  const h = await team(t);
  await h.call(h.main, 'ann', 'about_me', { role: 'Backend: the data' });
  assert.equal(h.main.seat('ann').part, 'Backend: the data');
  assert.match((await h.call(h.main, 'ann', 'about_me')).text, /Your role, by your own choice: Backend: the data/);
  h.main.edit({ seats: h.main.meta.seats.map(s => (s.id === 'bob' ? { ...s, role: 'Skeptic: doubt it' } : s)) });
  assert.equal(h.main.seat('ann').part, 'Backend: the data');
  const r = await h.call(h.main, 'bob', 'about_me', { role: 'Boss: all of it' });
  assert.ok(r.bad);
  assert.match(r.text, /The user gave you your role here/);
});
test('the roles to choose from all differ and say how to work', () => {
  const l = ROLES.flatMap(g => g.roles);
  assert.equal(new Set(l.map(r => r.title)).size, l.length);
  assert.ok(l.length > 15 && l.every(r => r.text.length < 200 && r.line && roleOf(r.text) === r));
  assert.equal(roleName(l[0].text), l[0].title);
  assert.equal(roleName('Backend: the data'), 'Backend');
  assert.equal(roleName('ask hard questions'), 'ask hard questions');
});
