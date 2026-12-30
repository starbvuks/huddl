import test from 'node:test';
import assert from 'node:assert/strict';
import { Thread } from '../src/thread.mjs';
import { Rooms, soul } from '../src/rooms.mjs';
import { Work } from '../src/work.mjs';
const until = async f => {
  for (let i = 0; i < 600 && !f(); i++) await new Promise(r => setTimeout(r, 5));
  assert.ok(f(), String(f));
};
function room(t, { ear = true } = {}) {
  const threads = new Map(),
    told = [],
    cut = [],
    open = {},
    prompts = [],
    hold = new Set();
  let work, main;
  const rooms = new Rooms({ threads, create() {}, catalog: () => [], work: () => work });
  work = new Work({ rooms, quickMs: 8000 });
  const seats = ['Ann', 'Bob', 'Cy'].map(n => ({ id: n.toLowerCase(), name: n, provider: n, model: 'm' })),
    agentFor = s => {
      let stop;
      return {
        fresh: false,
        abort() {
          cut.push(s.id);
          stop?.(new Error('stopped'));
        },
        reset() {},
        ...(ear
          ? {
              async tell(text, answer) {
                told.push([s.id, text]);
                setTimeout(() => answer?.('Got it, eight it is.'), 5);
                return true;
              },
            }
          : {}),
        turn: p => {
          prompts.push([s.id, p]);
          return new Promise((ok, no) => {
            stop = no;
            if (hold.has(s.id)) {
              hold.delete(s.id);
              open[s.id] = ok;
            } else ok('PASS');
          });
        },
      };
    };
  main = new Thread({
    id: 'main-thread',
    defaults: { title: 'T', seats, depth: 0, mode: 'open', hands: true, files: true },
    agentFor,
    emit() {},
    save() {},
    settleMs: 2,
    graceMs: 20,
    top: () => main,
    work,
    rested() {},
    present: () => Date.now(),
  });
  main.heedMs = 5;
  threads.set(main.id, main);
  t.after(() => main.halt());
  const start = async who => {
    hold.add(who);
    work.save(main, {
      id: `j-${who}`,
      title: 'Set the price to five',
      state: 'doing',
      by: soul(main, main.seat(who)),
      room: main.id,
      made: new Date().toISOString(),
      began: new Date().toISOString(),
    });
    main.go?.();
    main.speak(who, 'work');
    await until(() => open[who]);
  };
  return { main, told, cut, open, prompts, start };
}
test('what the user says to somebody at work is heard without stopping them, and the answer is there at once', async t => {
  const h = room(t);
  await h.start('ann');
  h.main.say('actually make the price eight, not five');
  await until(() => h.main.messages.some(m => m.from === 'ann' && /eight it is/.test(m.text)));
  assert.deepEqual(h.cut, []);
  assert.match(h.told[0][1], /You are not being stopped/);
  assert.match(h.told[0][1], /make the price eight/);
  assert.ok(h.main.run.get('ann').busy);
});
test('a colleague behind them is heard too, and what only one should know goes to that one', async t => {
  const h = room(t);
  await h.start('ann');
  h.main.add('bob', '@Ann the tax is rounded twice in total.mjs');
  await until(() => h.told.length === 1);
  assert.match(h.told[0][1], /Bob to you: @Ann the tax is rounded twice/);
  assert.match(h.told[0][1], /No answer is needed/);
  h.main.whisper('ann', 'Cy changed the same file.');
  await until(() => h.told.length === 2);
  assert.match(h.told[1][1], /For you only: Cy changed the same file/);
  assert.doesNotMatch(h.told[1][1], /rounded twice/);
  assert.deepEqual(h.cut, []);
});
test('whoever cannot be spoken to at work is turned to as before', async t => {
  const h = room(t, { ear: false });
  await h.start('ann');
  h.main.say('actually make the price eight, not five');
  await until(() => h.cut.includes('ann'));
  await until(() => h.prompts.some(([id, p]) => id === 'ann' && /make the price eight/.test(p)));
});
test('for an update everybody ends their step, nobody starts another, and it goes on when no update comes', async t => {
  const h = room(t);
  await h.start('ann');
  assert.equal(h.main.breathe(1000), true);
  await until(() => h.told.length === 1);
  assert.match(h.told[0][1], /puts in an update of itself/);
  const n = h.prompts.length;
  h.open.ann('PASS');
  await until(() => !h.main.talking());
  h.main.whisper('bob', 'Look at this.');
  await new Promise(r => setTimeout(r, 60));
  assert.equal(h.prompts.length, n);
  await until(() => h.prompts.some(([id]) => id === 'ann' && h.prompts.length > n));
});
