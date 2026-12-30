import test from 'node:test';
import assert from 'node:assert/strict';
import { Thread } from '../src/thread.mjs';
import { Rooms, soul } from '../src/rooms.mjs';
import { Work } from '../src/work.mjs';
import { Drive } from '../src/drive.mjs';
const wait = ms => new Promise(r => setTimeout(r, ms)),
  until = async f => {
    for (let i = 0; i < 600 && !f(); i++) await wait(5);
    assert.ok(f(), String(f));
  };
function room(t, turn, { depth = 0, answerMs = 60, hands = true } = {}) {
  const threads = new Map(),
    log = [];
  let work, main;
  const rooms = new Rooms({ threads, create() {}, catalog: () => [], work: () => work });
  work = new Work({ rooms, quickMs: 8000 });
  const seats = ['Ann', 'Bob', 'Cy'].map(n => ({ id: n.toLowerCase(), name: n, provider: n, model: 'm' })),
    agentFor = s => ({
      fresh: true,
      abort() {},
      reset() {},
      turn: async p => {
        log.push([s.id, p]);
        return (await turn(s.id, p, { main, work, log })) ?? 'PASS';
      },
    });
  main = new Thread({
    id: 'main-thread',
    defaults: { title: 'T', seats, depth, mode: 'open', hands, files: true },
    agentFor,
    emit() {},
    save() {},
    settleMs: 2,
    graceMs: 20,
    top: () => main,
    work,
    rested() {},
    present: () => Date.now(),
    driver: new Drive({ work, answerMs }),
  });
  threads.set(main.id, main);
  t.after(() => main.halt());
  return { main, work, log, asked: () => log.filter(([, p]) => /has stopped|sees nothing left/.test(p)) };
}
const done = (h, title) => {
  const now = new Date().toISOString();
  return h.work.save(h.main, {
    id: Math.random().toString(36).slice(2, 8),
    title,
    state: 'done',
    by: 'ann',
    room: h.main.id,
    made: now,
    began: now,
    landed: now,
  });
};
test('what is merged but not in the hands of the user gets somebody who finishes it, and two have to agree that nothing is left', async t => {
  let took = 0;
  const h = room(t, (_id, p, { main, work }) => {
    if (/Everybody has stopped/.test(p) && !took++) {
      done({ main, work }, 'Install the new version');
      return 'It is installed and open.';
    }
  });
  h.main.say('Make it read the screen as soon as it opens.');
  done(h, 'Read the screen at launch');
  await until(() => h.asked().length === 3);
  await wait(80);
  const a = h.asked();
  assert.match(a[0][1], /Merged is not finished/);
  assert.match(a[0][1], /Read the screen at launch/);
  assert.match(a[0][1], /Make it read the screen as soon as it opens/);
  assert.match(a[1][1], /Everybody has stopped/);
  assert.match(a[2][1], /sees nothing left to do/);
  assert.notEqual(a[1][0], a[2][0]);
  assert.equal(h.asked().length, 3);
  assert.ok(!h.main.active());
});
test('a question nobody answers does not stop the team, and one just asked gets its time', async t => {
  let asked = 0,
    at;
  const h = room(
    t,
    id => {
      if (id === 'ann' && !asked++) {
        at = Date.now();
        return 'The servers are down.\n```ask\n? Start the servers again?\n- Yes, start them\n- Leave them off\n```';
      }
    },
    { answerMs: 200 },
  );
  done(h, 'Dark map');
  h.main.say('Finish the map for the show.');
  await until(() => h.asked().length);
  assert.ok(Date.now() - at >= 195, `${Date.now() - at}`);
  assert.match(h.asked()[0][1], /Start the servers again\?/);
  assert.match(h.asked()[0][1], /get as far as possible without it/);
});
test('talk is left alone, and so is a thread with a set number of replies or without work', async t => {
  const a = room(t, () => {});
  a.main.say('What do you think of tea?');
  const b = room(t, () => {}, { depth: 2 });
  done(b, 'One');
  b.main.say('Go');
  const c = room(t, () => {}, { hands: false });
  done(c, 'One');
  c.main.say('Build it');
  await wait(150);
  for (const h of [a, b, c]) assert.equal(h.asked().length, 0);
});
test('somebody who only goes round in circles does not keep it going for ever', async t => {
  const h = room(t, (id, p, { main }) => {
    if (/has stopped|sees nothing left/.test(p)) {
      main.acts.push({
        id: Math.random().toString(36),
        by: id,
        kind: 'run',
        state: 'done',
        at: new Date().toISOString(),
      });
      return `Looked again ${Math.random()}`;
    }
  });
  done(h, 'One');
  h.main.say('Build the whole thing please');
  await until(() => h.asked().length >= 6);
  await wait(200);
  assert.ok(h.asked().length <= 14, `${h.asked().length}`);
  assert.ok(!h.main.active());
});
const making = (h, by, more = {}) => {
  const now = new Date().toISOString();
  return h.work.save(h.main, {
    id: Math.random().toString(36).slice(2, 8),
    title: 'Ride from end to end',
    state: 'doing',
    by: by && soul(h.main, h.main.seat(by)),
    room: h.main.id,
    made: now,
    began: now,
    ...more,
  });
};
const stands = (h, ms = 0) => {
  h.main.driver.standMs = ms;
  h.main.driver.againMs = 40;
  return () => h.log.filter(([, p]) => /have nothing to do while the work goes on/.test(p));
};
test('while one is at it and the others stand around, one of those is asked what can be done meanwhile', async t => {
  const h = room(t, () => {}),
    asked = stands(h, 30);
  h.main.messages.push({
    n: 1,
    from: 'user',
    text: 'Get three rides through from booking to payment.',
    at: new Date().toISOString(),
  });
  making(h, 'ann');
  assert.equal(h.main.driver.spare(h.main), false);
  await wait(40);
  assert.equal(h.main.driver.spare(h.main), true);
  await until(() => asked().length === 1);
  const [id, p] = asked()[0];
  assert.notEqual(id, 'ann');
  assert.match(p, /You, (Bob|Cy) have nothing/);
  assert.match(p, /Ride from end to end/);
  assert.match(p, /three rides through/);
  assert.match(p, /exactly PASS/);
});
test('nobody is asked when there is work to hand out, when only one is free, or in a thread that only talks', async t => {
  const a = room(t, () => {});
  stands(a);
  making(a, 'ann');
  making(a, null, { state: 'open' });
  const b = room(t, () => {});
  stands(b);
  making(b, 'ann');
  making(b, 'bob');
  const c = room(t, () => {}, { hands: false });
  stands(c);
  making(c, 'ann');
  for (const h of [a, b, c]) {
    h.main.messages.push({ n: 1, from: 'user', text: 'Build it all', at: new Date().toISOString() });
    h.main.driver.spare(h.main);
    assert.equal(h.main.driver.spare(h.main), false);
  }
});
test('when nothing comes of asking it is asked less and less, and as before once something does', async t => {
  const h = room(t, async id => {
      if (id === 'ann') await wait(600);
    }),
    asked = stands(h);
  h.main.messages.push({ n: 1, from: 'user', text: 'Build it all', at: new Date().toISOString() });
  making(h, 'ann');
  const d = h.main.driver,
    s = () => h.main.idling;
  assert.equal(d.spare(h.main), true);
  await until(() => asked().length === 1 && !h.main.run.get(s().by)?.busy);
  d.spare(h.main);
  assert.equal(s().gap, 80);
  await wait(90);
  assert.equal(d.spare(h.main), true);
  await until(() => asked().length === 2);
  making(h, 'bob', { state: 'done', made: new Date(Date.now() + 5).toISOString(), landed: new Date().toISOString() });
  await until(() => !h.main.run.get(s().by)?.busy);
  d.spare(h.main);
  assert.equal(s().gap, 40);
});
test('nobody takes anything away from somebody who makes many things as one and is still in full flow', async t => {
  const h = room(t, () => {});
  stands(h);
  h.main.messages.push({ n: 1, from: 'user', text: 'Build it all', at: new Date().toISOString() });
  const j = making(h, 'ann', { pieces: ['A', 'B', 'C'] });
  h.main.driver.spare(h.main);
  assert.equal(h.main.driver.spare(h.main), false);
  h.work.save(h.main, { ...j, began: new Date(Date.now() - 11 * 60_000).toISOString() });
  assert.equal(h.main.driver.spare(h.main), true);
});
