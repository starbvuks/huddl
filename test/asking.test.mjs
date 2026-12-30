import test from 'node:test';
import assert from 'node:assert/strict';
import { Thread } from '../src/thread.mjs';
import { Rooms, soul } from '../src/rooms.mjs';
import { Work } from '../src/work.mjs';
import { plea } from '../src/asking.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms)),
  until = async f => {
    for (let i = 0; i < 400 && !f(); i++) await wait(5);
    assert.ok(f(), String(f));
  };
const card = (q, ...o) => `\`\`\`ask\n? ${q}\n${o.map(x => `- ${x}`).join('\n')}\n\`\`\``,
  HELD = 'Not sent yet';
// Every model has a list of what it says, turn by turn: a text, or a function of the prompt.
function room(t, says, more = {}) {
  const threads = new Map(),
    prompts = [],
    ids = Object.keys(says);
  let n = 0;
  const agentFor = s => ({
    fresh: true,
    abort() {},
    reset() {},
    async turn(p) {
      this.fresh = false;
      prompts.push({ who: s.id, room: s.thread, p });
      await wait(3 + 6 * ids.indexOf(s.id));
      const f = says[s.id];
      return (typeof f === 'function' ? f(p, s.thread) : f.shift()) ?? 'PASS';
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
      graceMs: 30,
      top: () => rooms.top(x),
      kin: () => rooms.family(x),
      work,
      rested: r => rooms.rested(r),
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
    work = new Work({ rooms });
  const main = open('main-thread', {
    title: 'T',
    seats: ids.map(id => ({ id, name: id[0].toUpperCase() + id.slice(1), provider: id, model: 'm' })),
    depth: 1,
    hands: false,
    ...more,
  });
  t.after(() => {
    for (const x of threads.values()) x.halt();
  });
  return {
    main,
    rooms,
    work,
    prompts,
    threads,
    held: who => prompts.filter(p => p.who === who && p.p.startsWith(HELD)).map(p => p.p),
  };
}
const from = (t, id) => t.messages.filter(m => m.from === id).map(m => m.text);

test('two who want to know the same: the first asks, the other leaves it to them and the rest of its message still goes out', async t => {
  const h = room(t, {
    ann: [`I like it.\n\n${card('Which color should it be?', 'Red', 'Blue')}`],
    bob: [
      `Blue is calmer to look at.\n\nOne thing first:\n${card('What color do you want?', 'Green', 'Blue')}\n+question What color is it?`,
      '+drop',
    ],
    cy: ['Sounds good to me.'],
  });
  h.main.say('A new door');
  await until(() => h.main.messages.length === 4 && !h.main.talking());
  assert.equal(h.main.cards().length, 1);
  assert.equal(h.main.cards()[0].from, 'ann');
  assert.deepEqual(from(h.main, 'bob'), ['Blue is calmer to look at.']);
  const [p] = h.held('bob');
  assert.match(p, /Ann in #2: "Which color should it be\?" \(Red \/ Blue\)\. The user has not answered yet/);
  assert.equal(h.held('ann').length + h.held('cy').length, 0);
  assert.deepEqual(h.main.messages[1].also, [{ id: 'bob' }]);
  assert.equal(h.main.board.length, 0);
});
test('a different question goes out too, and one with nothing but a dropped question stays silent', async t => {
  const h = room(t, {
    ann: [card('Which color?', 'Red', 'Blue')],
    bob: [card('How wide is the frame?', '80 cm', '90 cm'), '+keep'],
    cy: [card('Red or blue?', 'Red', 'Blue'), '+drop'],
  });
  h.main.say('A new door');
  await until(() => h.main.cards().length === 2 && !h.main.talking());
  assert.deepEqual(from(h.main, 'cy'), []);
  assert.deepEqual(
    h.main.messages.map(m => m.from),
    ['user', 'ann', 'bob'],
  );
});
test('the one who is better placed takes the question over, and the first is told', async t => {
  const h = room(t, {
    ann: [card('Which color?', 'Red', 'Blue')],
    bob: [card('Which color, given the red brick?', 'Dark blue', 'White'), '+instead #2'],
  });
  h.main.say('A new door');
  await until(() => h.main.messages.length === 3 && !h.main.talking());
  assert.deepEqual(
    h.main.cards().map(m => m.from),
    ['bob'],
  );
  assert.equal(h.main.messages[1].instead, 3);
  assert.ok(h.main.run.get('ann').news.some(x => /Bob asks the user what you asked in #2, in #3/.test(x.text)));
});
test('three at once: whoever finds yet another question looks once more', async t => {
  const h = room(t, {
    ann: ['What do you want to build?'],
    bob: ['So what are you building?', '+drop'],
    cy: ['Tell me, what would you like to make?', '+drop'],
  });
  h.main.say('hello');
  await until(() => h.held('bob').length && h.held('cy').length && !h.main.talking());
  assert.deepEqual(
    h.main.messages.map(m => m.from),
    ['user', 'ann'],
  );
  assert.deepEqual(h.main.messages[1].also.map(a => a.id).sort(), ['bob', 'cy']);
});
test('what the user answered meanwhile or long ago is not asked again', async t => {
  let go;
  const h = room(t, {
    ann: [card('Which color should the door be?', 'Red', 'Blue')],
    bob: async p => {
      if (p.startsWith(HELD)) return '+drop';
      await go;
      return card('Which color should the door be?', 'Red', 'Blue');
    },
  });
  go = until(() => h.main.messages.some(m => m.from === 'ann')).then(() => {
    h.main.commit({
      t: 'msg',
      n: 3,
      from: 'user',
      text: 'Red',
      at: new Date().toISOString(),
      reply: { n: 2, k: 0, values: ['Red'] },
    });
  });
  h.main.say('A new door');
  await until(() => h.held('bob').length);
  assert.match(h.held('bob')[0], /The user answered: "Red"/);
  assert.match(h.held('bob')[0], /answered this before: "Which color should the door be\?" Red/);
  await until(() => !h.main.talking());
  assert.deepEqual(from(h.main, 'bob'), []);
});
test('while someone leads a build, a question of the others goes to them first', async t => {
  const h = room(t, {
    ann: () => 'PASS',
    bob: p =>
      p.startsWith(HELD)
        ? '+ask'
        : p.includes('A shop') && !h.main.lead
          ? 'PASS'
          : card('Should prices include tax?', 'Yes', 'No'),
  });
  h.main.say('A shop');
  h.main.halt();
  h.main.lead = { id: 'ann', n: 1 };
  h.main.run.get('bob').left = 1;
  await h.main.speak('bob', 'chat');
  assert.match(h.held('bob')[0], /Ann leads this build/);
  assert.equal(h.main.cards().length, 0);
  assert.match(
    from(h.main, 'bob')[0],
    /^@Ann, can you settle this, or ask the user for all of us\? "Should prices include tax\?" \(Yes \/ No\)$/,
  );
  assert.deepEqual(h.main.messages.find(m => m.from === 'bob').to, ['ann']);
});
test('a question left to someone in the main thread: the answer comes back into the room', async t => {
  const h = room(t, { ann: p => (p.startsWith(HELD) ? '+drop' : 'PASS'), bob: () => 'PASS' });
  h.main.say('A shop');
  h.main.halt();
  h.main.add('bob', card('Which currency?', 'Euro', 'Krone'));
  const x = new Thread({
    id: 'side-room',
    defaults: {
      title: 'Prices',
      seats: h.main.meta.seats.map(s => ({ ...s, soul: soul(h.main, s) })),
      depth: 1,
      hands: false,
      room: { from: 'main-thread', by: 'ann', purpose: 'prices' },
    },
    agentFor: s => ({
      fresh: false,
      abort() {},
      reset() {},
      async turn(p) {
        h.prompts.push({ who: s.id, room: 'side-room', p });
        return p.startsWith(HELD)
          ? '+drop'
          : /which you left to them/.test(p)
            ? 'Then krone.'
            : card('What currency do you use?', 'Euro', 'Krone');
      },
    }),
    emit() {},
    save() {},
    settleMs: 2,
    graceMs: 30,
    top: () => h.main,
    kin: () => h.rooms.family(h.main),
  });
  h.threads.set('side-room', x);
  x.run.get('ann').left = 1;
  await x.speak('ann', 'chat');
  assert.deepEqual(
    x.messages.map(m => m.text),
    [],
  );
  assert.match(h.held('ann')[0], /Bob in #2 in the main thread/);
  assert.deepEqual(h.main.messages[1].also, [{ id: 'ann', room: 'side-room', seat: 'ann' }]);
  h.main.reply('Krone', { n: 2, k: 0, values: ['Krone'] });
  await until(() => x.messages.some(m => m.text === 'Then krone.'));
  x.halt();
});
test('only a question to the user at the end of a message counts', () => {
  assert.equal(plea('It is late. What do you want to do first?'), 'What do you want to do first?');
  assert.equal(plea('What do you want? I would start small.'), '');
  assert.equal(plea('Is that not odd?'), '');
  assert.equal(plea('What do you think?', ['bob']), '');
  assert.equal(plea('Done.\n\n```js\nconst a = you?\n```'), '');
  assert.equal(
    plea('Fine. Shall I start? Or do you want a sketch first?'),
    'Shall I start? Or do you want a sketch first?',
  );
});
