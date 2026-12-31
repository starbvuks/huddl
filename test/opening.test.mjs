// Nobody sits in front of silence: the first words of whoever took it are posted before their first step.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Thread } from '../src/thread.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms));
const WORDS = 'There is no written plan yet. I check what the newest build has.';
function room(t, names, turn, more = {}) {
  const told = [],
    seats = names.map(n => ({ id: n.toLowerCase(), name: n, provider: n, model: 'm' })),
    th = new Thread({
      id: 'opening-thread',
      defaults: { title: 'T', seats, depth: 0, mode: 'open', hands: true, files: true },
      agentFor: s => ({
        fresh: false,
        abort() {},
        reset() {},
        async tell(text, answer) {
          told.push([s.id, text]);
          setTimeout(() => answer?.('Two of three tests pass, the last one runs.'), 1);
          return true;
        },
        turn: (p, onText, onOpen) => turn({ id: s.id, p, onText, onOpen, th }),
      }),
      emit() {},
      save() {},
      settleMs: 2,
      graceMs: 20,
      present: () => Date.now(),
      ...more,
    });
  t.after(() => th.halt());
  return { th, told, said: () => th.messages.filter(m => m.from !== 'user').map(m => m.text) };
}

test('what is written before the first step is there at once, and not a second time at the end', async t => {
  let go;
  const { th, said } = room(t, ['Ann'], async ({ onText, onOpen }) => {
    onText(WORDS);
    onOpen('/x/plan.md');
    await new Promise(r => {
      go = r;
    });
    return `${WORDS}\n\nThe build is from Tuesday.`;
  });
  th.say('What is the plan for today?');
  await wait(30);
  assert.deepEqual(said(), [WORDS]);
  go();
  await wait(30);
  assert.deepEqual(said(), [WORDS, 'The build is from Tuesday.']);
});

test('a command counts as a step too, and a few empty words are not posted', async t => {
  for (const [words, posted] of [
    [WORDS, 1],
    ['Let me look.', 0],
    ['PASS', 0],
  ]) {
    const { th, said } = room(t, ['Ann'], async ({ id, onText, th: at }) => {
      onText(words);
      at.act({
        id: crypto.randomUUID(),
        by: id,
        kind: 'run',
        title: 'ls',
        state: 'running',
        at: new Date().toISOString(),
      });
      await wait(40);
      return 'Here it is.';
    });
    th.say('What is the plan for today?');
    await wait(20);
    assert.equal(said().length, posted, words);
    await wait(60);
    assert.equal(said().at(-1), 'Here it is.');
  }
});

test('with several answering at once nobody posts twice', async t => {
  const { th, said } = room(t, ['Ann', 'Bob'], async ({ id, onText, onOpen }) => {
    onText(WORDS);
    onOpen('/x/plan.md');
    await wait(10);
    return `${id} thinks blue.`;
  });
  th.say('Which colour do you all like?');
  await wait(80);
  assert.ok(!said().includes(WORDS));
  th.say('@Bob which one would you take?');
  await wait(80);
  assert.ok(said().includes(WORDS), 'the one who was asked does');
});

test('after a long silence they are asked for a line, and later each time', async t => {
  const { th, told, said } = room(
    t,
    ['Ann'],
    async ({ onOpen }) => {
      onOpen('/x/a');
      await wait(200);
      return 'All three pass.';
    },
    { hushMs: 30 },
  );
  th.say('Do the tests pass?');
  await wait(170);
  assert.ok(told.length >= 1 && told.length <= 2, `${told.length}`);
  assert.match(told[0][1], /has not heard from you/);
  assert.equal(said()[0], 'Two of three tests pass, the last one runs.');
  await wait(120);
  assert.equal(said().at(-1), 'All three pass.');
});

test('one who is asked by name answers alone, until they bring in somebody', async t => {
  const turns = [],
    { th } = room(t, ['Ann', 'Bob', 'Cy'], async ({ id, p }) => {
      turns.push(id);
      return id === 'ann' ? (p.includes('bring in') ? 'Done. @Bob, does it hold?' : 'It is blue.') : 'It holds.';
    });
  th.say('@Ann which colour is it?');
  await wait(90);
  assert.deepEqual(turns, ['ann']);
  th.say('@Ann do it and bring in who you need');
  await wait(90);
  assert.deepEqual(turns.slice(0, 3), ['ann', 'ann', 'bob']);
  assert.ok(!turns.includes('cy'));
});
