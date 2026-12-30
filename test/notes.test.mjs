import test from 'node:test';
import assert from 'node:assert/strict';
import { Notes, rank, read, quiz, pieces } from '../src/notes.mjs';
import { Thread } from '../src/thread.mjs';
const seats = [
  { id: 'a', name: 'Ann', provider: 'claude', model: 'm' },
  { id: 'b', name: 'Bo', provider: 'codex', model: 'm' },
];
const room = (id, meta = {}, prompts = [], bring) =>
  new Thread({
    id,
    defaults: { title: id, seats: structuredClone(seats), depth: 1, hands: false, ...meta },
    settleMs: 1,
    graceMs: 1,
    emit: () => {},
    save: () => {},
    bring,
    agentFor: () => ({
      fresh: true,
      abort() {},
      reset() {
        this.fresh = true;
      },
      async turn(p) {
        prompts.push(p);
        this.fresh = false;
        return 'PASS';
      },
    }),
  });
const talk = (t, ...l) => {
  for (const [from, text] of l)
    t.commit({ t: 'msg', n: t.messages.length + 1, from, text, at: new Date().toISOString() });
};

test('notes are read line by line, and private ones are left behind', () => {
  const l = read(
    'fact | The backup runs at 03:40 every night. | #3, #9 | when do we save copies? schedule safety\nnonsense\n- decided | The font is Karla, not Inter. | #4 | which typeface? | replaces n2\nfact | The user is in therapy on Mondays. | #5 | x\nfact | From the future it was said. | #99 | y',
    10,
  );
  assert.deepEqual(
    l.map(n => [n.kind, n.from, n.old]),
    [
      ['fact', [3, 9], undefined],
      ['decided', [4], 'n2'],
      ['fact', [], undefined],
    ],
  );
  assert.equal(quiz('1. When is the backup? | It is at 03:40. | "03:40" | #3\nbad line')[0].proof, '03:40');
});
test('looking up finds the note by other words, rare ones first, and nothing when nothing fits', () => {
  const l = [
    {
      text: 'The database is Postgres 16 on Fly.io.',
      also: 'which storage backend and hosting provider',
      kind: 'decided',
      n: 1,
    },
    { text: 'The button is green.', also: 'colour', kind: 'fact', n: 2 },
    { text: 'The database backup runs at 03:40.', also: 'when do we save copies', kind: 'fact', n: 3 },
  ];
  assert.equal(rank(l, 'what hosting did we choose for storage?')[0].note.n, 1);
  assert.equal(rank(l, 'when are copies saved')[0].note.n, 3);
  assert.deepEqual(rank(l, 'penguins'), []);
  assert.deepEqual(
    pieces({ n: 1, from: 'a', text: `${'One sentence here. '.repeat(40)}` }).every(p => p.text.length <= 440),
    true,
  );
});
test('what the notes cannot answer is added, what changed is replaced, and nothing is taken twice', async () => {
  const t = room('t1'),
    asked = [];
  talk(
    t,
    ['user', 'Use Karla for the font. The kill switch is in ops/halt.sh by the way.'],
    ['a', 'Karla it is. Deposit stays 150 euros.'],
  );
  const n = new Notes({
    least: 10,
    ask: async (kind, _how, text) => {
      asked.push([kind, text]);
      return kind === 'quiz'
        ? 'Where is the emergency stop? | The kill switch is the script ops/halt.sh. | ops/halt.sh | #1\nWhat is the font? | The font is Karla. | Karla | #1\nMade up? | It is 999. | never said | #1'
        : t.mem.count
          ? 'decided | The font is Lora instead of Karla. | #3 | typeface | replaces n1'
          : 'decided | The font is Karla. | #1 | which typeface did we pick';
    },
  });
  assert.equal(await n.write(t, true), true);
  assert.deepEqual(
    t.mem.items.map(x => x.text),
    ['The font is Karla.', 'The kill switch is the script ops/halt.sh.'],
  );
  assert.deepEqual([t.mem.asked, t.mem.missed, t.mem.upto], [2, 1, 2]);
  assert.equal(await n.write(t, true), false);
  talk(t, ['user', 'Make the font Lora after all.']);
  await n.write(t, true);
  assert.deepEqual(
    t.mem.items.map(x => x.text),
    ['The kill switch is the script ops/halt.sh.', 'The font is Lora instead of Karla.'],
  );
  assert.match(asked.at(-2)[1], /n1: Decided: The font is Karla/);
  assert.match(n.text(t, n.recall(t, 'how do we stop everything in an emergency')), /ops\/halt\.sh/);
  const had = new Set(),
    first = n.recall(t, 'which typeface', { had });
  assert.ok(first.length);
  assert.equal(n.recall(t, 'which typeface', { had }).length, 0);
  assert.equal(n.recall(t, 'which typeface', { since: 1 }).length, 0);
});
test('threads of one project share what they know, private ones and other projects never', async () => {
  const all = [
      room('one', { folder: '~/x' }),
      room('two', { folder: '~/x' }),
      room('other', { folder: '~/y' }),
      room('off', { folder: '~/x', memory: false }),
      room('dm', { folder: '~/x', side: 'one', dm: 'z' }),
    ],
    n = new Notes({ ask: async () => '', kin: t => all.filter(r => r.meta.folder === t.meta.folder) }),
    put = (t, text) =>
      t.commit({ t: 'mem', upto: 1, add: [{ id: 'n1', n: 1, kind: 'fact', text, from: [1] }], gone: [] });
  put(all[0], 'The staging server is called marlin.');
  const ask = t => n.text(t, n.recall(t, 'the staging server name'));
  assert.match(ask(all[1]), /marlin.*from the thread "one"/);
  assert.equal(ask(all[2]), '');
  assert.equal(ask(all[3]), '');
  assert.equal(ask(all[4]), '');
  put(all[3], 'The staging server is called tuna.');
  assert.doesNotMatch(ask(all[1]), /tuna/);
  assert.match(ask(all[3]), /tuna/);
});
test('a turn brings the notes that matter for it, once', async () => {
  const prompts = [],
    calls = [],
    t = room('t2', {}, prompts, (_t, about, o) => {
      calls.push([about, o.since]);
      if (o.had.has('x')) return '';
      o.had.add('x');
      return '- Known: the port is 8421. (#2)';
    });
  const done = async n => {
    for (let i = 0; i < 400 && !(prompts.length >= n && !t.active()); i++) await new Promise(r => setTimeout(r, 10));
    await new Promise(r => setTimeout(r, 40));
  };
  t.say('@Ann which port was it?');
  await done(1);
  t.say('@Ann and again?');
  await done(prompts.length + 1);
  const said = prompts.map(p => (typeof p === 'string' ? p : JSON.stringify(p)));
  assert.match(calls[0][0], /which port/);
  assert.match(said[0], /From earlier[\s\S]*8421/);
  assert.ok(said.length > 1);
  assert.doesNotMatch(said.at(-1), /8421/);
  assert.equal(calls[0][1], 1);
  t.stop();
});
test('a long thread from before there were notes starts near its end', () => {
  const t = room('t3');
  talk(t, ...Array.from({ length: 60 }, () => ['a', 'x'.repeat(5000)]));
  const n = new Notes({});
  assert.ok(n.first(t) > 25 && n.first(t) < 35);
  assert.ok(n.next(t).length < 12);
});
test('a model that only pins something in answer to the user still answers', async () => {
  const t = new Thread({
    id: 't4',
    defaults: { title: 't4', seats: structuredClone(seats), depth: 1, hands: false },
    settleMs: 1,
    graceMs: 1,
    emit: () => {},
    save: () => {},
    agentFor: () => ({
      fresh: true,
      abort() {},
      reset() {},
      async turn() {
        this.fresh = false;
        return '+decided The accent is teal.';
      },
    }),
  });
  t.say('@Ann the accent is teal, just confirm');
  await new Promise(r => setTimeout(r, 40));
  t.stop();
  assert.deepEqual(
    t.messages.slice(1).map(m => [m.from, m.text]),
    [['a', 'The accent is teal.']],
  );
  assert.equal(t.board.length, 1);
});
test('a new thread in a project has its neighbours noted at once, but not private or closed ones', async () => {
  const all = [
      room('p', { folder: '~/x' }),
      room('q', { folder: '~/x', memory: false }),
      room('r', { folder: '~/x', side: 'p' }),
      room('new', { folder: '~/x' }),
    ],
    asked = [];
  for (const t of all.slice(0, 3)) talk(t, ['user', `The word is ${t.id}${t.id}.${' Keep it safe.'.repeat(20)}`]);
  const n = new Notes({
    ask: async (kind, _how, text) => {
      asked.push(text);
      return kind === 'quiz' ? '' : 'fact | The word is pp. | #1 | password';
    },
    kin: () => all,
  });
  await n.ahead(all[3]);
  assert.ok(asked.length);
  assert.ok(asked.every(x => !/qq|rr/.test(x)));
  assert.match(n.text(all[3], n.recall(all[3], 'what is the word')), /pp/);
});
