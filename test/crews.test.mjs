// Work in a room of its own: one owner, a free main chat, and what the user says finds its way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Thread } from '../src/thread.mjs';
import { Rooms, soul } from '../src/rooms.mjs';
import { Work } from '../src/work.mjs';
import { Crews, nameOf } from '../src/crews.mjs';
import { digs, relates, nods, status, spokenTo } from '../src/floor.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms)),
  until = async (f, what) => {
    for (let i = 0; i < 500 && !f(); i++) await wait(5);
    assert.ok(f(), what ?? String(f));
  };
const BIG = `Build a rental shop app for our depot with these parts:\n- a customer list\n- bookings with a calendar\n- invoices with tax\n- a staff login\n- a stock count\n- a settings screen`;
function house(t, reply, { names = ['Ann', 'Bob', 'Cy', 'Di', 'Ed', 'Flo'], folder = '/tmp/depot' } = {}) {
  const threads = new Map(),
    heard = [];
  let n = 0;
  const agentFor = s => ({
    fresh: true,
    abort() {},
    reset() {
      this.fresh = true;
    },
    async turn(p) {
      this.fresh = false;
      const room = threads.get(s.thread);
      heard.push({ who: s.name, room, p });
      await wait(4);
      return (await reply({ who: s.name, id: s.id, room, main, p, inRoom: room !== main })) ?? 'PASS';
    },
  });
  const open = (id, d) => {
    const x = new Thread({
      id,
      defaults: d,
      agentFor,
      emit() {},
      save() {},
      settleMs: 2,
      graceMs: 30,
      top: () => rooms.top(x),
      kin: () => rooms.family(x),
      work,
      crews,
      rested: r => (r.meta.room?.work ? crews.rested(r) : rooms.rested(r)),
      present: () => Date.now(),
      held: () => !!x.meta.room && !!rooms.top(x).meta.stopped,
    });
    threads.set(id, x);
    return x;
  };
  const rooms = new Rooms({ threads, create: e => open(`room-${++n}`, e), catalog: () => [], work: () => work }),
    work = new Work({ rooms }),
    crews = new Crews({ rooms, work });
  const main = open('main', {
    title: 'Depot',
    depth: 1,
    folder,
    seats: names.map((name, i) => ({ id: `s${i}`, name, provider: `p${i}`, model: 'm' })),
  });
  t.after(() => {
    for (const x of threads.values()) x.halt();
  });
  return { main, rooms, work, crews, threads, heard, at: i => [...threads.values()][i] };
}

test('looking something up is told apart from asking for a view', () => {
  for (const q of [
    'why is the app so slow to open',
    'look into why the login fails on safari',
    'can you guys check the logs and tell me what happened',
    'research the best CRM for a hotel',
    "what's wrong with the build",
  ])
    assert.ok(digs(q, '~/x'), q);
  for (const q of [
    'what do you think about this app idea',
    'should we use sqlite or postgres?',
    'why do people like dogs',
    'i feel bad today',
    'im going to look at the beach',
  ])
    assert.ok(!digs(q, '~/x'), q);
  assert.ok(relates('make the booking calendar darker', BIG) > 0.3);
  assert.equal(relates('fix the typo on the landing site', BIG), 0);
  assert.ok(nods('yes do it'));
  assert.ok(!nods('yes but why is it slow?'));
  assert.ok(status("how's it going"));
  assert.equal(nameOf('hey can you build the login screen for staff now. thanks'), 'Build the login screen for staff');
});

test('big work gets a room with one owner, the main chat stays free, and the result comes back', async t => {
  let go = null;
  const gate = new Promise(r => {
    go = r;
  });
  const h = house(t, async ({ who, inRoom, p }) => {
    if (!inRoom) return `${who} here`;
    if (/settled on you to lead/.test(p)) {
      await gate;
      return 'It is built. Open index.html.';
    }
  });
  h.main.say(BIG);
  await until(() => h.threads.size === 2);
  const r = h.at(1),
    m = h.main.messages[0];
  assert.equal(m.room, r.id);
  assert.equal(m.takes.length, 1);
  assert.equal(r.meta.folder, '/tmp/depot');
  assert.equal(r.meta.seats.length, 4);
  assert.equal(h.main.meta.seats.filter(s => !s.away).length, 2);
  assert.equal(h.heard.filter(x => x.room === h.main).length, 0, 'nobody in the main chat spends a turn on it');
  h.main.say('do you all like the sea?');
  await until(() => h.main.messages.filter(x => / here$/.test(x.text)).length >= 2);
  assert.ok(r.lead, 'talk in the main chat does not touch the work');
  assert.equal(r.messages.length, 1);
  assert.equal(
    h.crews.belongs(h.main, 'what makes a good name for a rental app like this? i like short ones'),
    null,
    'a question of taste is for everyone',
  );
  assert.equal(h.crews.belongs(h.main, 'is the login for staff in there?'), r);
  assert.equal(h.crews.belongs(h.main, 'do you think the booking calendar should show invoices?'), r);
  go();
  await until(() => h.main.messages.some(x => x.was));
  const back = h.main.messages.find(x => x.was);
  assert.equal(back.text, 'It is built. Open index.html.');
  assert.equal(back.room, r.id);
  await until(() => r.meta.archived);
  assert.ok(r.meta.room.work.done);
  assert.ok(h.main.meta.seats.every(s => !s.away));
});

test('what is about the work goes to whoever makes it, also after it is done; something else gets its own people', async t => {
  let go = null;
  const gate = new Promise(r => {
      go = r;
    }),
    h = house(t, async ({ inRoom, room, who }) => {
      if (!inRoom) return 'PASS';
      if (/rental shop/.test(room.messages[0].text) && room.messages.length === 1) {
        await gate;
        return 'Built.';
      }
      return `${who} did that.`;
    });
  h.main.say(BIG);
  await until(() => h.threads.size === 2);
  const a = h.at(1);
  await wait(10);
  h.main.say('rewrite the README for the marketing site');
  await until(() => h.threads.size === 3);
  const b = h.at(2);
  assert.notEqual(soul(a, a.seat(a.lead.id)), b.meta.room.by);
  assert.ok(b.meta.seats.every(s => !a.lead || soul(b, s) !== soul(a, a.seat(a.lead.id))));
  await until(() => h.main.messages.some(m => m.room === b.id && m.was));
  go();
  await until(() => a.meta.archived);
  h.main.say('make the booking calendar darker');
  await until(() => a.messages.some(m => /darker/.test(m.text)));
  assert.ok(!a.meta.archived || a.meta.room.work.done);
  await until(() => h.main.messages.filter(m => m.room === a.id && m.was).length >= 2);
  assert.equal(h.threads.size, 3, 'no new room for a change');
});

test('a question from a room can be answered in the main chat, and the work goes on', async t => {
  const card = 'Which money?\n```ask\n? Which currency\n- Euro\n- Dollar\n```',
    h = house(t, async ({ inRoom, p }) => {
      if (!inRoom) return 'PASS';
      if (/in the middle of making/.test(p)) return 'Done, in euro.';
      if (/settled on you to lead/.test(p)) return card;
    });
  h.main.say(BIG);
  await until(() => h.main.messages.some(m => m.was));
  const q = h.main.messages.find(m => m.was),
    r = h.at(1);
  await wait(60);
  assert.ok(r.lead, 'the work is not over while a question waits');
  assert.ok(!r.meta.archived);
  h.main.reply('Euro', { n: q.n, k: 0, values: ['Euro'] });
  await until(() => h.main.messages.some(m => m.text === 'Done, in euro.'));
  await until(() => r.meta.archived);
  assert.equal(h.main.cards().length, 0);
  assert.equal(h.heard.filter(x => x.room === h.main).length, 0);
});

test('one person looks into something; a yes to what they propose makes it theirs', async t => {
  const h = house(t, async ({ p, who }) =>
    /found out/.test(p)
      ? 'It is the font. I would load it later.'
      : /settled on you to lead/.test(p)
        ? `Done by ${who}.`
        : `${who}: me too`,
  );
  h.main.say('why is the page so slow to load');
  await until(() => h.main.messages.length === 2);
  await until(() => !h.main.building());
  assert.equal(h.heard.length, 1, 'only one of six looked');
  const who = h.main.messages[1].name;
  h.main.say('yes do it');
  await until(() => h.main.messages.some(m => m.text.startsWith('Done by')));
  assert.equal(h.main.messages.at(-1).text, `Done by ${who}.`);
  assert.equal(h.threads.size, 1, 'a small thing needs no room');
});

test('nobody could tell it was work, but the first to say so has it', async t => {
  const h = house(t, async ({ p, who }) =>
    /settled on you/.test(p)
      ? 'Looked it all up: 12.'
      : /same moment/.test(p)
        ? '+mine: read the three contracts'
        : `${who} chat`,
  );
  h.main.say('i keep wondering about our three contracts');
  await until(() => h.main.messages.some(m => /Looked/.test(m.text)));
  await until(() => !h.main.building());
  assert.equal(h.main.messages.filter(m => /Looked/.test(m.text)).length, 1);
  assert.equal(h.main.messages[0].takes.length, 1);
});

test('when everyone has their hands full, the next thing waits its turn', async t => {
  let go = null;
  const gate = new Promise(r => {
      go = r;
    }),
    h = house(
      t,
      async ({ inRoom, p, room }) => {
        if (!inRoom) return 'PASS';
        if (
          /settled on you to lead/.test(p) &&
          /rental/.test(p.split('For you only')[0]) &&
          room.meta.title !== 'Later'
        ) {
          if (!room.jobs.length) {
            for (const s of room.meta.seats)
              h.work.save(room, {
                id: `j${s.id}`,
                title: `part ${s.id}`,
                state: 'doing',
                by: soul(room, s),
                from: soul(room, s),
                room: room.id,
                rounds: 0,
                part: true,
                made: new Date().toISOString(),
              });
          }
          await gate;
          for (const j of h.work.live(room)) h.work.save(room, { ...j, state: 'dropped' });
          return 'Built.';
        }
        return 'README is there.';
      },
      { names: ['Ann', 'Bob', 'Cy'] },
    );
  h.main.say(BIG);
  await until(() => h.threads.size === 2 && h.work.live(h.main).length === 3);
  h.main.say('rewrite the README for the marketing site');
  await until(() => h.main.meta.queue?.length === 1);
  assert.equal(h.threads.size, 2);
  go();
  await until(() => h.threads.size === 3, 'it starts when someone is free');
  assert.equal(h.main.meta.queue.length, 0);
});

test('a change while the lead waits for the others does not cost the work its lead', async t => {
  let asked = 0;
  const h = house(t, async ({ inRoom, p, room, id }) => {
    if (!inRoom) return 'PASS';
    if (/settled on you to lead/.test(p)) {
      h.work.save(room, {
        id: 'p1',
        title: 'The calendar',
        state: 'doing',
        by: soul(
          room,
          room.meta.seats.find(s => s.id !== id),
        ),
        room: room.id,
        made: new Date().toISOString(),
      });
      return 'I split it. The rest is being made.';
    }
    if (/darker/.test(p) && !asked++) return 'Noted, darker.';
    return 'All of it is in.';
  });
  h.main.say(BIG);
  await until(() => h.threads.size === 2 && h.at(1).messages.some(m => /split it/.test(m.text)));
  const r = h.at(1),
    lead = r.lead.id;
  await until(() => !r.run.get(lead).busy);
  h.main.say('make the booking calendar darker');
  await until(() => r.messages.some(m => m.from === 'user' && /darker/.test(m.text)));
  assert.equal(r.lead?.id, lead);
});

test('everyone means everyone, also while two of them are building', async t => {
  let go = null;
  const gate = new Promise(r => {
      go = r;
    }),
    h = house(
      t,
      async ({ who, p }) => {
        if (/keep at it/.test(p) && !/darker/.test(p)) await gate;
        return `${who} did it.`;
      },
      { names: ['Ann', 'Bob', 'Cy', 'Di'] },
    ),
    N = h.main.meta.seats.map(s => s.name),
    id = i => h.main.meta.seats[i].id;
  for (const i of [0, 1])
    h.work.save(h.main, {
      id: `j${i}`,
      title: `Part ${i}`,
      state: 'doing',
      by: soul(h.main, h.main.meta.seats[i]),
      room: 'main',
      made: new Date().toISOString(),
    });
  h.main.say('Ann and Bob: keep at it');
  await until(() => h.main.run.get(id(0)).busy && h.main.run.get(id(1)).busy);
  const m = h.main.say('Everyone, change your own file so the text is darker.');
  assert.equal(m.takes, undefined, 'nobody is left out');
  await until(() => [2, 3].every(i => h.main.messages.some(x => x.from === id(i))));
  go();
  assert.deepEqual(spokenTo('Ann adds a counter, Bob writes the page and Cy should fix the tests', N), [
    'ann',
    'bob',
    'cy',
  ]);
  assert.deepEqual(spokenTo('- Ann: tests\n- Di: page', N), ['ann', 'di']);
  assert.deepEqual(spokenTo('Ann says it works, Bob likes it', N), []);
});

test('the main chat always hears how it ended, also when nobody is known to lead any more', async t => {
  let go = null;
  const gate = new Promise(r => {
      go = r;
    }),
    h = house(t, async ({ inRoom, p }) => {
      if (!inRoom) return 'PASS';
      if (/settled on you to lead/.test(p)) {
        await gate;
        return 'The shop is ready. Run npm start.';
      }
    });
  h.main.say(BIG);
  await until(() => h.threads.size === 2);
  const r = h.at(1),
    real = h.crews.relay;
  h.crews.relay = () => {};
  t.after(() => {
    h.crews.relay = real;
  });
  go();
  await until(() => r.meta.archived);
  const back = h.main.messages.filter(m => m.was);
  assert.equal(back.length, 1);
  assert.equal(back[0].text, 'The shop is ready. Run npm start.');
});
