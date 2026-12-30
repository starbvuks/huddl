import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { brief } from '../src/brief.mjs';
import { mentions, parsePost, visible } from '../src/post.mjs';
import { recent } from '../src/prompt.mjs';
import { Thread } from '../src/thread.mjs';
import { already, askBlocks, openAsks } from '../public/asks.js';
import { Files, kindOf } from '../src/files.mjs';
import { Store, readFirstRoom } from '../src/store.mjs';
import { groupCursorModels } from '../src/providers.mjs';
import { askedFor, merge, projectRoot, scan } from '../src/recall.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms)),
  until = async ok => {
    for (let i = 0; i < 600 && !ok(); i++) await wait(5);
  };
const SEATS = ['Ann', 'Bob', 'Cy'].map(name => ({
  id: name.toLowerCase(),
  name,
  provider: 'claude',
  model: 'm',
  effort: 'low',
}));
function room(reply, meta = {}, events = []) {
  const saved = [...events],
    sent = [],
    agents = {},
    log = [];
  const t = new Thread({
    id: 't',
    events,
    defaults: { seats: SEATS, depth: 3, ...meta },
    settleMs: 5,
    graceMs: 30,
    againMs: 1,
    save: (_, e) => saved.push(JSON.parse(JSON.stringify(e))),
    emit: (type, d) => sent.push([type, d]),
    agentFor: (seat, text) =>
      (agents[seat.id] = {
        seat,
        text,
        fresh: true,
        reset() {
          this.fresh = true;
        },
        abort() {
          this.fresh = true;
          this.stop?.(new Error('stopped'));
        },
        turn(prompt, onText, onOpen) {
          this.fresh = false;
          log.push({ id: seat.id, prompt, at: Date.now() });
          return new Promise((ok, no) => {
            this.stop = no;
            Promise.resolve(reply(seat.id, prompt, log.filter(l => l.id === seat.id).length, onText, onOpen)).then(
              ok,
              no,
            );
          });
        },
      }),
  });
  const quiet = async () => {
    for (let i = 0, calm = 0; i < 400 && calm < 6; i++) {
      await wait(5);
      calm = t.summary().busy ? 0 : calm + 1;
    }
  };
  return { t, saved, sent, agents, log, quiet };
}

test('everyone hears the user at once and nobody sees another first take', async () => {
  const r = room(async (id, _p, n) => {
    await wait(20);
    return n === 1 ? `first from ${id}` : 'PASS';
  });
  r.t.say('hello');
  assert.equal(r.log.length, 3);
  await r.quiet();
  assert.equal(r.t.messages.length, 4);
  assert.ok(r.log.slice(0, 3).every(l => !l.prompt.includes('first from')));
  assert.ok(r.log.slice(3).every(l => l.prompt.includes('first from')));
});
test('a direct question is answered even when replies have run out', async () => {
  const r = room(
    (id, p, n) =>
      id === 'ann' && n === 2
        ? '@Bob why?'
        : id === 'bob' && p.includes('spoke to you')
          ? 'because'
          : n === 1
            ? 'take'
            : 'PASS',
    { depth: 1 },
  );
  r.t.say('go');
  await r.quiet();
  assert.ok(r.t.messages.some(m => m.from === 'bob' && m.text === 'because'));
});
test('a slow reader does not hold up the others', async () => {
  const r = room(async (id, _p, n) => {
    if (id === 'cy' && n === 1) await wait(120);
    return n === 1 ? `take ${id}` : n === 2 ? `reply ${id}` : 'PASS';
  });
  r.t.say('go');
  await wait(90);
  assert.ok(r.t.messages.some(m => m.text === 'reply ann'));
  await r.quiet();
  assert.equal(r.t.messages.find(m => m.text === 'take cy').round, 'first');
});
test('speaking to one person gets only that person first', async () => {
  const r = room((_id, _p, n) => (n === 1 ? 'x' : 'PASS'));
  r.t.say('@Cy you?');
  assert.deepEqual(
    r.log.map(l => l.id),
    ['cy'],
  );
  await r.quiet();
});
test('interrupting keeps partial words and drops late answers', async () => {
  const r = room(async (_id, _p, n, onText) => {
    if (n === 1) {
      onText('half a thought');
      await wait(40);
      return 'LATE';
    }
    return n === 2 ? 'after' : 'PASS';
  });
  r.t.say('one');
  await wait(5);
  r.t.say('two');
  await wait(60);
  await r.quiet();
  assert.equal(r.t.messages.filter(m => m.cut).length, 3);
  assert.ok(!r.t.messages.some(m => m.text === 'LATE'));
  assert.ok(r.t.messages.some(m => m.text === 'after'));
});
test('round table goes one at a time and each hears the last', async () => {
  let now = 0,
    most = 0;
  const r = room(
    async (id, _p, n) => {
      most = Math.max(most, ++now);
      await wait(5);
      now--;
      return n === 1 ? `said ${id}` : 'PASS';
    },
    { mode: 'round' },
  );
  r.t.say('go');
  await r.quiet();
  assert.equal(most, 1);
  assert.match(r.log[2].prompt, /said/);
});
test('the latest thing the user said outranks an older question', async () => {
  const r = room((id, _p, n) => (id === 'ann' && n === 1 ? '@Bob old question?' : 'PASS'), { mode: 'round' });
  r.t.say('one');
  await wait(2);
  r.t.halt();
  r.t.add('ann', '@Bob older?');
  r.t.say('two');
  await r.quiet();
  const p = r.log.filter(l => l.id === 'bob').at(-1).prompt;
  assert.match(p, /The user just said #\d+: answer that first/);
  assert.ok(!p.includes('spoke to you'));
});
test('board lines and reactions are taken out of the text and stored', async () => {
  const r = room((id, _p, n) =>
    id === 'ann' && n === 1 ? 'Look here.\n+idea: a lamp that sulks\n+spark #1' : n === 1 ? 'ok' : 'PASS',
  );
  r.t.say('go');
  await r.quiet();
  const m = r.t.messages.find(x => x.from === 'ann');
  assert.equal(m.text, 'Look here.');
  assert.equal(r.t.board[0].text, 'a lamp that sulks');
  assert.deepEqual(r.t.reactions[0], { n: 1, by: 'ann', kind: 'spark' });
  assert.equal(visible('Hi\n+ide'), 'Hi');
  assert.deepEqual(parsePost('+agree #3').notes, [{ kind: 'agree', n: 3 }]);
});
test('files a model opens are shown, and the switch changes what it is told', async () => {
  const r = room((_id, _p, n, _a, onOpen) => {
    if (n === 1) onOpen('~/a.txt');
    return n === 1 ? 'read it' : 'PASS';
  });
  r.t.say('look');
  await r.quiet();
  assert.deepEqual(r.t.messages[1].opened, ['~/a.txt']);
  assert.equal(r.agents.ann.seat.files, true);
  r.t.edit({ files: false });
  assert.equal(r.agents.ann.seat.files, false);
  assert.match(r.agents.ann.text, /no file tools/);
  assert.match(brief('A', [], true), /only read/);
  assert.match(brief('A', [], true, { hands: true }), /The user sees each step and chose/);
  assert.doesNotMatch(brief('A', [], true), /run a command/);
});
test('changing one model keeps the conversation and replaces only that agent', async () => {
  const r = room((_id, _p, n) => (n === 1 ? 'x' : 'PASS'));
  r.t.say('go');
  await r.quiet();
  const ann = r.agents.ann,
    bob = r.agents.bob;
  r.t.edit({ seats: SEATS.map(s => (s.id === 'bob' ? { ...s, provider: 'kimi', model: 'other' } : s)) });
  assert.equal(r.agents.ann, ann);
  assert.notEqual(r.agents.bob, bob);
  assert.equal(r.t.messages.length, 4);
});
test('one failing model does not stop the others, and can be retried', async () => {
  let ok = false;
  const r = room((id, _p, n) => {
    if (id === 'bob' && !ok) throw new Error('no signal');
    return n < 3 || id === 'bob' ? 'x' : 'PASS';
  });
  r.t.say('go');
  await r.quiet();
  assert.equal(r.t.view('bob').error, 'no signal');
  assert.ok(r.t.messages.some(m => m.from === 'cy'));
  ok = true;
  r.t.retry('bob');
  await r.quiet();
  assert.ok(r.t.messages.some(m => m.from === 'bob'));
});
test('a thread comes back exactly as it was saved', async () => {
  const r = room((id, _p, n) => (n === 1 ? `x\n+question: why ${id}` : 'PASS'));
  r.t.say('go');
  await r.quiet();
  r.t.edit({ title: 'Lamps', named: true });
  const again = room(() => 'PASS', {}, r.saved).t;
  assert.deepEqual(again.messages, r.t.messages);
  assert.deepEqual(again.board, r.t.board);
  assert.equal(again.meta.title, 'Lamps');
});
test('names inside other names are told apart', () =>
  assert.deepEqual(
    mentions('@Grok 2 hi', [
      { id: 'a', name: 'Grok' },
      { id: 'b', name: 'Grok 2' },
    ]),
    ['b'],
  ));
test('storage survives a line cut short and backs up', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'room-')),
    s = new Store(dir);
  await s.load();
  s.append('a', { t: 'msg', n: 1 });
  await s.append('a', { t: 'msg', n: 2 });
  await writeFile(s.file('a'), `${await readFile(s.file('a'), 'utf8')}{"t":"ms`);
  const again = new Store(dir);
  assert.equal((await again.load())[0].events.length, 2);
  await again.append('a', { t: 'msg', n: 3 });
  assert.equal((await new Store(dir).load())[0].events.length, 3);
  await again.backup();
  assert.equal((await readdir(again.backups)).length, 1);
});
test('the first room is read without being changed', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'old-')),
    f = path.join(dir, 'transcript.jsonl'),
    raw = '{"from":"user","text":"hi","at":"2026-12-26T00:00:00Z"}\n{"from":"clau';
  await writeFile(f, raw);
  assert.equal((await readFirstRoom(dir))[0].messages.length, 1);
  assert.equal(await readFile(f, 'utf8'), raw);
});
test('Cursor variants become one model with reasoning levels', () => {
  const [g] = groupCursorModels('grok-4.7-low - Grok 4.7 Low\ngrok-4.7-high-fast - Grok 4.7 High Fast');
  assert.deepEqual(g.efforts, ['low', 'high']);
  assert.equal(g.fast, true);
  assert.equal(g.name, 'Grok 4.7');
});
test('pointing at board items reaches everyone and is kept with the message', async () => {
  const r = room((_id, _p, n) => (n === 1 ? 'x' : 'PASS'));
  r.t.say('thoughts?', [{ kind: 'idea', text: 'a lamp that sulks', by: 'ann', n: 3, id: 'i1' }]);
  await r.quiet();
  assert.ok(r.log.slice(0, 3).every(l => l.prompt.includes('a lamp that sulks')));
  assert.equal(r.t.messages[0].about[0].id, 'i1');
});
test('the board stays small: one line a message, no repeats, done items leave the prompt', async () => {
  const r = room((id, _p, n) =>
    n === 1 ? `ok ${id}\n+idea: a lamp that sulks when ignored\n+question: extra line` : 'PASS',
  );
  r.t.say('go');
  await r.quiet();
  assert.equal(r.t.board.length, 1);
  r.t.finish([r.t.board[0].id], true);
  assert.ok(r.t.board[0].done);
  r.t.say('again');
  await r.quiet();
  assert.ok(
    !r.log.at(-1).prompt.includes('On the shared board') &&
      !r.log.slice(-3).some(l => l.prompt.includes('Latest on the shared board')),
  );
});
test('a muted model stays quiet unless spoken to, and muting does not interrupt', async () => {
  const r = room(async (_id, _p, n) => {
    await wait(15);
    return n === 1 ? 'x' : 'PASS';
  });
  r.t.say('go');
  r.t.edit({ seats: SEATS.map(s => (s.id === 'cy' ? { ...s, muted: true } : s)) });
  await r.quiet();
  assert.ok(!r.t.messages.some(m => m.cut));
  assert.equal(r.t.messages.length, 4);
  const before = r.log.length;
  r.t.say('hi');
  assert.deepEqual(
    r.log.slice(before).map(l => l.id),
    ['ann', 'bob'],
  );
  await r.quiet();
  const b = r.log.length;
  r.t.say('@Cy hi');
  assert.deepEqual(
    r.log.slice(b).map(l => l.id),
    ['cy'],
  );
  await r.quiet();
});
test('a role the user gave stands; without one they decide, and see what the others took', () => {
  const given = brief('A', ['B'], false, { rooms: true, role: 'Tester: break it' });
  assert.match(given, /The user gave you this role: Tester: break it/);
  assert.doesNotMatch(given, /yours to decide; the user left it open/);
  const open = brief('A', ['B'], false, { rooms: true, team: ['B: Backend: the data'] });
  assert.match(open, /Your role is yours to decide/);
  assert.match(open, /Who does what: B: Backend: the data\. Do not take a place someone already has/);
  assert.match(brief('A', ['B'], false, { rooms: true, part: 'Designer: details' }), /You took on: Designer: details/);
  assert.doesNotMatch(brief('A', [], false, { rooms: true, dm: true }), /Your role is yours/);
});
test('role, length and room wishes reach the model', () => {
  const b = brief('A', [], false, { role: 'the skeptic', length: 'short', rules: 'no jargon' });
  assert.match(b, /the skeptic/);
  assert.match(b, /15 to 60/);
  assert.match(b, /no jargon/);
});
test('on auto they talk until most say it is covered', async () => {
  const r = room((id, _p, n) => (n < 4 ? `turn ${n} ${id}` : `last ${id}\n+wrap`), { depth: 0 });
  r.t.say('go');
  await r.quiet();
  const said = r.t.messages.length - 1;
  assert.ok(said >= 9 && said <= 14, String(said));
  assert.ok(!r.t.messages.some(m => m.text.includes('+wrap')));
});
test('auto has no hidden limit: it goes on past ten each, and an hour without the user pauses it', async () => {
  const r = room(() => 'more', { depth: 0 });
  r.t.say('go');
  await until(() => r.t.messages.length >= 70);
  assert.equal(r.t.summary().busy, true);
  r.t.awayMs = 0;
  await r.quiet();
  assert.equal(r.t.summary().busy, false);
  assert.equal(r.t.rest, 'away');
  r.t.awayMs = 1e6;
  const n = r.t.messages.length;
  r.t.more();
  assert.equal(r.t.rest, null);
  await wait(60);
  assert.ok(r.t.messages.length > n);
  r.t.halt();
});
for (const mode of ['open', 'round'])
  test(`until I cut in (${mode}): wrapping, cards, silence and errors do not stop it, the user does`, async () => {
    const r = room(
      (id, p, n) => {
        if (id === 'cy' && n === 2) throw new Error('hiccup');
        if (p.includes('went quiet')) return `new from ${id}`;
        return n === 2 ? `done\n+wrap` : n === 3 && id === 'ann' ? CARD : n % 4 === 0 ? 'more' : 'PASS';
      },
      { depth: -1, mode },
    );
    r.t.retryMs = 10;
    r.t.say('go');
    await until(() => r.t.messages.length >= 40);
    assert.ok(r.t.messages.length >= 40, String(r.t.messages.length));
    assert.equal(r.t.summary().busy, true);
    assert.ok(r.t.messages.some(m => m.text.startsWith('new from')));
    assert.ok(r.log.filter(l => l.id === 'cy').length > 3);
    r.t.halt();
    const n = r.t.messages.length;
    await wait(80);
    assert.equal(r.t.messages.length, n);
    assert.equal(r.t.summary().busy, false);
  });
test('until I cut in rests if everyone passes on a fresh start, and gives up on a model that keeps failing', async () => {
  const r = room(
    id => {
      if (id === 'cy') throw new Error('down');
      return 'PASS';
    },
    { depth: -1 },
  );
  r.t.retryMs = 2;
  r.t.say('go');
  await r.quiet();
  assert.equal(r.t.summary().busy, false);
  assert.equal(r.t.messages.length, 1);
  assert.equal(r.log.filter(l => l.id === 'cy').length, 12);
  assert.equal(r.t.rest, 'error');
});
test('changing the limit or the table mid-talk keeps it going, and a set limit then ends it', async () => {
  const r = room(() => 'more', { depth: 1 });
  r.t.say('go');
  r.t.edit({ depth: -1 });
  await until(() => r.t.messages.length >= 20);
  r.t.edit({ mode: 'round' });
  let n = r.t.messages.length;
  await wait(100);
  assert.ok(r.t.messages.length > n + 5);
  r.t.edit({ mode: 'open' });
  n = r.t.messages.length;
  await wait(100);
  assert.ok(r.t.messages.length > n + 5);
  r.t.edit({ depth: 1 });
  await r.quiet();
  assert.equal(r.t.summary().busy, false);
  assert.equal(r.t.rest, 'limit');
});

const CARD = 'Tell me.\n```ask\n? Which?\n- Red\n- Blue\n```';
test('a card is read into the right controls', () => {
  const [c] = askBlocks(
    'Hi\n```ask\n? One?\n- a\n- b\n? Many?\n[ ] a\n- [ ] b\n? Order?\n1. a\n2. b\n? How much?\n0..10 calm | wild\n? Say it\ntext: anything\n```\nbye',
  );
  assert.deepEqual(
    c.map(q => q.type),
    ['one', 'many', 'rank', 'scale', 'text'],
  );
  assert.deepEqual(c[1].options, ['a', 'b']);
  assert.deepEqual([c[3].min, c[3].max, c[3].low, c[3].high], [0, 10, 'calm', 'wild']);
  assert.equal(c[4].hint, 'anything');
  assert.deepEqual(askBlocks('no card'), []);
  assert.equal(askBlocks('```ask\nJust words')[0][0].type, 'text');
});
test('the room rests while a card waits, and an answer wakes everyone', async () => {
  const r = room(
    (id, p, n) => (id === 'ann' && n === 1 ? CARD : p.includes('just answered') ? `thanks ${id}` : 'more'),
    { depth: 0 },
  );
  r.t.say('go');
  await r.quiet();
  const before = r.t.messages.length,
    card = r.t.messages.find(m => m.from === 'ann');
  assert.ok(before <= 8, `kept talking: ${before}`);
  assert.deepEqual(
    openAsks(r.t.messages).map(m => m.n),
    [card.n],
  );
  assert.ok(r.log.some(l => l.id === 'bob' && l.prompt.includes("Ann's card")));
  r.t.reply('Red', { n: card.n, k: 0, values: ['Red'] });
  assert.equal(openAsks(r.t.messages).length, 0);
  await wait(30);
  for (const id of ['ann', 'bob', 'cy']) assert.ok(r.t.messages.some(m => m.text === `thanks ${id}`));
  assert.ok(r.log.some(l => l.id === 'ann' && l.prompt.includes('the card you put up')));
  r.t.halt();
});
test('answering while others are still writing cuts nobody off', async () => {
  const r = room(async (id, p, n) => {
    if (id === 'ann') return n === 1 ? CARD : 'PASS';
    if (n === 1) {
      await wait(60);
      return `take ${id}`;
    }
    return p.includes('just answered') ? `heard ${id}` : 'PASS';
  });
  r.t.say('go');
  await wait(15);
  r.t.reply('Blue', { n: 2, k: 0, values: ['Blue'] });
  await wait(80);
  await r.quiet();
  assert.ok(!r.t.messages.some(m => m.cut));
  for (const id of ['bob', 'cy']) {
    assert.ok(r.t.messages.some(m => m.text === `take ${id}`));
    assert.ok(r.t.messages.some(m => m.text === `heard ${id}`));
  }
});
test('an answer at a round table is heard by all', async () => {
  const r = room(
    async (id, p, n) => {
      await wait(8);
      return p.includes('just answered') ? `heard ${id}` : n === 1 ? (id === 'bob' ? CARD : 'x') : 'PASS';
    },
    { mode: 'round' },
  );
  r.t.say('go');
  while (!r.t.messages.some(m => m.text === CARD)) await wait(2);
  r.t.reply('Red', { n: r.t.messages.find(m => m.text === CARD).n, k: 0, values: ['Red'] });
  await wait(120);
  await r.quiet();
  for (const id of ['ann', 'bob', 'cy'])
    assert.ok(
      r.t.messages.some(m => m.text === `heard ${id}`),
      id,
    );
});

test('the same question from two models needs only one answer', () => {
  const card = q => `\`\`\`ask\n? ${q}\n- 3 to 4\n- 5 to 6\n\`\`\``,
    ms = [
      { n: 1, from: 'user', text: 'go' },
      { n: 2, from: 'ann', text: card('How many people, including you?') },
      { n: 3, from: 'bob', text: card('How many people including yourself?') },
      { n: 4, from: 'cy', text: card('Where is it?') },
    ];
  assert.deepEqual(
    openAsks(ms).map(m => m.n),
    [3, 4],
  );
  ms.push({ n: 5, from: 'user', text: '5 to 6', reply: { n: 2, k: 0, values: ['5 to 6'] } });
  assert.equal(already(ms, askBlocks(ms[2].text)[0][0], 3), '5 to 6');
  assert.deepEqual(
    openAsks(ms).map(m => m.n),
    [4],
  );
});

test('pictures reach every model as pictures and text files as text', async () => {
  const seen = [];
  const r = room((_id, _p, n) => (n === 1 ? 'x' : 'PASS'));
  r.t.load = f => ({ path: `/x/${f.id}`, ...(f.type === 'text/plain' ? { text: 'the plan is lamps' } : {}) });
  const f0 = r.agents.ann.turn;
  for (const a of Object.values(r.agents)) {
    const turn = a.turn;
    a.turn = function (p, x, y, pics) {
      seen.push(pics?.map(q => q.path));
      return turn.call(this, p, x, y);
    };
  }
  r.t.say(
    'look',
    [],
    [
      { id: 'a.png', name: 'cat.png', type: 'image/png', size: 9 },
      { id: 'b.txt', name: 'plan.txt', type: 'text/plain', size: 17 },
    ],
  );
  await r.quiet();
  assert.ok(f0);
  assert.deepEqual(seen.slice(0, 3), [['/x/a.png'], ['/x/a.png'], ['/x/a.png']]);
  assert.ok(seen.slice(3).every(s => !s.length));
  assert.match(r.log[0].prompt, /picture "cat.png", which is image 1/);
  assert.match(r.log[0].prompt, /the plan is lamps/);
});
test('added files are stored by what they really are', async () => {
  const f = new Files(await mkdtemp(path.join(tmpdir(), 'files-'))),
    a = await f.add('t', '../../evil.png', Buffer.from('<script>hi</script>'));
  assert.equal(a.type, 'text/plain');
  assert.equal(a.name, 'evil.png');
  assert.equal(f.load('t', a).text, '<script>hi</script>');
  assert.equal(f.clean('t', [{ ...a, type: 'image/png' }])[0].type, 'text/plain');
  assert.deepEqual(f.clean('t', [{ id: '../../x' }, { id: 'aaaaaaaaaaaa.png' }]), []);
  assert.equal(kindOf(Buffer.from('%PDF-1.7'))[0], 'application/pdf');
  await assert.rejects(f.add('t', 'x', Buffer.alloc(0)));
});

test('a side chat reads the main room, stays with one person, and the main room never sees it', async () => {
  const main = room(() => 'PASS');
  main.t.say('main topic');
  await main.quiet();
  const before = main.t.messages.length,
    asked = main.log.length;
  const r = room(id => `hi from ${id}`, {
    side: 'main',
    depth: 0,
    seats: SEATS.map(s => ({ ...s, muted: s.id !== 'bob' })),
  });
  r.t.main = () => main.t;
  r.t.say('just us');
  await r.quiet();
  assert.deepEqual(
    r.t.messages.map(m => m.from),
    ['user', 'bob'],
  );
  assert.match(r.log[0].prompt, /main room so far[\s\S]*main topic/);
  assert.match(r.log[0].prompt, /talking with you/);
  assert.match(r.agents.bob.text, /side chat/);
  assert.doesNotMatch(main.agents.bob.text, /side chat/);
  main.t.add('ann', 'later news');
  r.t.say('and?');
  await r.quiet();
  const p = r.log.at(-1).prompt;
  assert.match(p, /New in the main room[\s\S]*later news/);
  assert.ok(!p.includes('main topic'));
  assert.equal(main.t.messages.length, before + 1);
  assert.equal(main.log.length, asked);
});
test('naming someone in a side chat brings them in, whoever names them', async () => {
  const seats = SEATS.map(s => ({ ...s, muted: s.id !== 'bob' })),
    r = room(
      (id, _p, n) => (id === 'bob' && n === 1 ? '@Cy what do you think?' : n === 1 ? `new here, ${id}` : 'PASS'),
      { side: 'main', depth: 0, seats },
    );
  r.t.say('ask someone');
  await r.quiet();
  assert.deepEqual(r.t.heard(), ['bob', 'cy']);
  assert.ok(r.t.messages.some(m => m.from === 'cy'));
  assert.ok(!r.log.some(l => l.id === 'ann'));
  r.t.say('@Ann you too');
  await r.quiet();
  assert.deepEqual(r.t.heard(), ['ann', 'bob', 'cy']);
  assert.ok(r.t.messages.some(m => m.from === 'ann'));
  assert.equal(r.saved.findLast(e => e.seats).seats.find(s => s.id === 'ann').muted, false);
});
test('sending something from a side chat to the room cuts nobody off', async () => {
  const r = room(
    async (id, p, n) => {
      await wait(n === 1 ? 40 : 1);
      return n === 1 ? `full take ${id}` : p.includes('worth sharing') ? `heard it ${id}` : 'PASS';
    },
    { depth: 0 },
  );
  r.t.say('go');
  await wait(10);
  r.t.carry({ from: 'bob', text: 'worth sharing' }, 'Bob');
  await r.quiet();
  const t = r.t.messages;
  assert.ok(!t.some(m => m.cut));
  assert.equal(t.filter(m => m.text.startsWith('full take')).length, 3);
  assert.equal(t.filter(m => m.text.startsWith('heard it')).length, 3);
  assert.equal(t[1].about[0].by, 'bob');
});

test('a fresh start hears far more than 60 messages, and always what the user said', async () => {
  const all = Array.from({ length: 1500 }, (_, i) => ({
      n: i + 1,
      from: i % 10 ? 'bob' : 'user',
      text: `${i % 10 ? 'model' : 'user'} line ${i + 1} ${'x'.repeat(600)}`,
    })),
    { lines, left } = recent(all, 300_000, 60_000);
  assert.ok(lines.length > 450);
  assert.equal(lines.at(-1).n, 1500);
  assert.equal(lines.length + left, 1500);
  assert.ok(lines.filter(m => m.n < 900).length > 50 && lines.filter(m => m.n < 900).every(m => m.from === 'user'));
  assert.equal(recent([{ from: 'bob', text: 'y'.repeat(9e5) }], 100, 100).lines.length, 1);
});
test('cutting in does not make anyone miss what they were answering', async () => {
  const r = room(async (_id, _p, n) => {
    if (n === 1) await wait(200);
    return 'PASS';
  });
  r.t.say('the first thing');
  await wait(10);
  for (const a of Object.values(r.agents))
    a.abort = function () {
      this.stop?.(new Error('stopped'));
    };
  r.t.say('the second thing');
  const p = r.log.slice(3).map(l => l.prompt);
  assert.equal(p.length, 3);
  assert.ok(
    p.every(x => x.includes('the first thing') && x.includes('the second thing') && x.startsWith('New in the room')),
  );
  await r.quiet();
});
test('a model that lost its own memory is told everything again, once', async () => {
  let r;
  r = room(
    (id, _p, n) => {
      if (id === 'ann' && n === 2) {
        r.agents.ann.fresh = true;
        throw new Error('no such session');
      }
      return n < 4 ? `m${n} ${id}` : 'PASS';
    },
    { depth: 1 },
  );
  r.t.say('remember this');
  await r.quiet();
  const third = r.log.filter(l => l.id === 'ann')[2];
  assert.match(third.prompt, /The room so far[\s\S]*remember this/);
  assert.ok(!r.sent.some(([k, d]) => k === 'seat' && d.state === 'error'));
});
test('a model can look something up before it speaks, and the search is not a message', async () => {
  const asked = [],
    r = room((id, p, n) =>
      id !== 'ann' ? 'PASS' : n === 1 ? '+find the fruit' : p.includes('MANGO') ? 'It was a mango.' : 'PASS',
    );
  r.t.find = async q => {
    asked.push(q);
    return 'MANGO';
  };
  r.t.say('which fruit?');
  await r.quiet();
  assert.deepEqual(asked, ['the fruit']);
  assert.equal(r.t.messages.length, 2);
  assert.equal(r.t.messages[1].text, 'It was a mango.');
  assert.deepEqual(r.t.messages[1].opened, ['? the fruit']);
});
test('looking up: words, projects, and folders that are off limits', async () => {
  assert.deepEqual(askedFor('in ~/code/app: where is it saved?'), { dir: '~/code/app', query: 'where is it saved?' });
  assert.deepEqual(askedFor('"the time in Rome: noon"'), { query: 'the time in Rome: noon' });
  assert.match(
    scan(
      [
        { n: 1, from: 'user', text: 'the secret is mango' },
        { n: 2, from: 'user', text: 'the weather' },
      ],
      x => x,
      'secret mango',
    ),
    /#1[\s\S]*mango/,
  );
  assert.equal(merge('## #1 a\n\nx', '## #1 a\n\nx\n\n## #2 b\n\ny'), '## #1 a\n\nx\n\n## #2 b\n\ny');
  assert.equal(merge('', ''), '');
  const home = await mkdtemp(path.join(tmpdir(), 'recall-'));
  for (const d of ['p/.git', 'p/src', '.ssh', 'Library/x/.git', 'plain'])
    await mkdir(path.join(home, d), { recursive: true });
  assert.ok((await projectRoot('~/p/src', home)).endsWith(`${path.sep}p`));
  for (const bad of ['~', '~/.ssh', '~/Library/x', '~/plain', '/etc', '~/nope', '~/p/../.ssh'])
    await assert.rejects(projectRoot(bad, home), undefined, bad);
  await rm(home, { recursive: true });
});

test('a hiccup is tried again quietly, what trying cannot fix is shown at once', async () => {
  let n = 0;
  const why = [],
    ok = room(
      (id, p) => {
        if (id !== 'ann') return 'PASS';
        if (++n < 3) throw new Error('its process stopped');
        assert.match(p, /hello there/);
        return 'Here I am.';
      },
      { depth: 1 },
    );
  ok.t.oops = (s, _e, k) => why.push([s.id, k]);
  ok.t.say('hello there');
  await ok.quiet();
  assert.deepEqual(
    ok.t.messages.filter(m => m.from === 'ann').map(m => m.text),
    ['Here I am.'],
  );
  assert.deepEqual(why, [
    ['ann', 1],
    ['ann', 2],
  ]);
  assert.equal(ok.t.view('ann').error, null);
  let tries = 0;
  const no = room(
    id => {
      if (id !== 'ann') return 'PASS';
      tries++;
      throw new Error('You have hit your usage limit');
    },
    { depth: 1 },
  );
  no.t.say('hello');
  await no.quiet();
  assert.equal(tries, 1);
  assert.match(no.t.view('ann').error, /usage limit/);
});
