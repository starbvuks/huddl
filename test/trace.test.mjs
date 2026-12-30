// What someone did on the way to a result: grouped, counted, kept, and light enough for a very long build.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Thread, light } from '../src/thread.mjs';
import { PAGE, Trace } from '../src/trace.mjs';
import { kindOfLook, sentence, time, wordsOfLook } from '../public/steps.js';
const wait = ms => new Promise(r => setTimeout(r, ms)),
  T0 = Date.parse('2026-12-29T10:00:00Z'),
  at = s => new Date(T0 + s * 1000).toISOString();
const act = (id, s, o = {}) => ({
  id,
  by: 'ann',
  after: 1,
  at: at(s),
  began: at(s),
  ms: 1000,
  state: 'done',
  kind: 'run',
  title: `echo ${id}`,
  detail: '',
  out: '',
  ...o,
});
const look = (id, s, what, o = {}) => ({ id, by: 'ann', after: 1, at: at(s), what, ...o });
function room(reply, events = [], meta = {}) {
  const saved = [...events],
    sent = [],
    t = new Thread({
      id: 't',
      events,
      defaults: {
        seats: ['Ann', 'Bob'].map(name => ({ id: name.toLowerCase(), name, provider: 'claude', model: 'm' })),
        depth: 1,
        ...meta,
      },
      settleMs: 5,
      graceMs: 30,
      againMs: 1,
      save: (_, e) => saved.push(JSON.parse(JSON.stringify(e))),
      emit: (type, d) => sent.push([type, JSON.parse(JSON.stringify(d))]),
      agentFor: seat => ({
        fresh: true,
        reset() {},
        abort() {},
        async turn(p, _say, open) {
          this.fresh = false;
          return reply(seat.id, p, open, t);
        },
      }),
    });
  return {
    t,
    saved,
    sent,
    quiet: async () => {
      for (let i = 0, calm = 0; i < 400 && calm < 6; i++) {
        await wait(5);
        calm = t.summary().busy ? 0 : calm + 1;
      }
    },
  };
}

test('a count is said the way a person says it, what changed first', () => {
  assert.equal(sentence({ run: 6, file: 4, read: 9 }, 180_000).text, 'Changed 4 files, ran 6 commands, 3 min');
  assert.equal(sentence({ run: 6, file: 4, read: 9 }, 180_000).more, 'read 9 files');
  assert.equal(sentence({ read: 1 }, 4000).text, 'Read 1 file, 4 s');
  assert.equal(sentence({}, 0).text, 'Worked on it');
  assert.equal(time(3_900_000), '1 h 5 min');
  assert.equal(time(59_600), '1 min');
  assert.deepEqual(
    ['? tax rules', 'https://www.a.com/x/', 'skill pdf', 'canvas Home', '/a/b.png', '/a/b.js'].map(o => [
      kindOfLook(o),
      wordsOfLook(o),
    ]),
    [
      ['search', 'tax rules'],
      ['page', 'a.com/x'],
      ['skill', 'pdf'],
      ['canvas', '“Home” on the canvas'],
      ['see', 'b.png'],
      ['read', 'b.js'],
    ],
  );
});
test('steps of one person belong together until they say what came of it, and lead to that message', () => {
  const t = new Trace();
  t.look(look('l1', 0, '/x/a.js'));
  t.act(act('a1', 5, { kind: 'file', title: '~/x/a.js', path: '/x/a.js', plus: 3, minus: 1 }));
  t.act(act('a2', 9, { kind: 'file', title: '~/x/a.js', path: '/x/a.js', plus: 2, minus: 0 }));
  t.act(act('b1', 6, { by: 'bob', after: 1 }));
  t.act(act('a3', 60, { state: 'failed' }));
  t.message({ n: 2, from: 'ann', text: 'done', at: at(62) });
  t.act(act('a4', 70, { after: 2 }));
  const [a, b, c] = t.views();
  assert.equal(t.groups.length, 3);
  assert.deepEqual(
    [a.by, a.m, a.n, a.sum, a.plus, a.minus, a.bad, a.open],
    ['ann', 2, 4, { read: 1, file: 1, run: 1 }, 5, 1, 1, false],
    'the same file changed twice is one file',
  );
  assert.equal(b.by, 'bob');
  assert.equal(b.open, true);
  assert.equal(c.m, null);
  assert.equal(a.last.length, 0);
  assert.equal(c.last[0].t, 'echo a4');
});
test('the user cutting in, another job and a long silence each begin a new part; taking a job does not', () => {
  const t = new Trace();
  t.look(look('l', 0, '/a'));
  t.act(act('a', 1, { job: 'j1' }));
  t.act(act('b', 2, { job: 'j1' }));
  assert.equal(t.groups.length, 1);
  assert.equal(t.views()[0].job, 'j1');
  t.act(act('c', 3, { job: 'j2' }));
  assert.equal(t.groups.length, 2);
  assert.equal(t.message({ n: 2, from: 'user', text: 'wait', at: at(4) }).length, 1);
  t.act(act('d', 5, { job: 'j2', after: 2 }));
  assert.equal(t.groups.length, 3);
  t.act(act('e', 5 + 40 * 60, { job: 'j2', after: 2 }));
  assert.equal(t.groups.length, 4);
  t.act(act('f', 6 + 40 * 60, { state: 'running', ms: 0 }));
  t.act(act('g', 6 + 90 * 60, {}));
  assert.equal(t.groups.length, 4, 'one long command is no silence');
});
test('a step that ends is the same step, and what people do to each other is not work', () => {
  const t = new Trace();
  t.act(act('a', 0, { state: 'running', ms: undefined }));
  assert.equal(t.views()[0].on, 1);
  t.act(act('a', 0, { ms: 240_000 }));
  const v = t.views()[0];
  assert.equal(v.n, 1);
  assert.equal(v.on, 0);
  assert.equal(v.to - v.from, 240_000);
  assert.equal(t.act(act('r', 1, { kind: 'room' })), null);
  assert.equal(t.act(act('m', 1, { kind: 'memory' })), null);
  assert.equal(t.views()[0].n, 1);
});
test('a refused, undone or failed change does not count as a changed file', () => {
  const t = new Trace(),
    f = (id, o) => t.act(act(id, 1, { kind: 'file', path: `/${id}`, plus: 5, ...o }));
  f('a', {});
  f('b', { undone: true });
  f('c', { state: 'denied' });
  f('d', { state: 'failed' });
  const v = t.views()[0];
  assert.deepEqual([v.sum, v.plus, v.bad, v.n], [{ file: 1 }, 5, 1, 4]);
});
test('conversations from before this show what is known of them', () => {
  const t = new Trace();
  t.message({ n: 1, from: 'user', text: 'x', at: at(0) });
  t.act(act('a', 1));
  t.message({ n: 2, from: 'ann', text: 'y', at: at(9), opened: ['/a.js', '? cats'] });
  t.message({ n: 3, from: 'bob', text: 'z', at: at(9), opened: ['https://a.com'] });
  t.message({ n: 4, from: 'bob', text: 'z', at: at(9) });
  const l = t.views();
  assert.equal(l.length, 2);
  assert.deepEqual(l[0].sum, { run: 1, read: 1, search: 1 });
  assert.deepEqual([l[1].m, l[1].sum], [3, { page: 1 }]);
});
test('thousands of steps stay small until somebody opens them, and open a piece at a time', () => {
  const t = new Trace(),
    began = performance.now();
  for (let i = 0; i < 6000; i++) {
    t.view(t.act(act(`s${i}`, i, { state: 'running', out: 'x'.repeat(400) })));
    if (i % 20 === 0) t.view(t.act(act(`s${i}`, i, { out: 'x'.repeat(400) })));
    if (i % 1500 === 1499) t.message({ n: 2 + i, from: 'ann', text: 'part', at: at(i) });
  }
  assert.ok(performance.now() - began < 4000, `${performance.now() - began} ms`);
  assert.equal(t.groups.length, 4);
  assert.ok(JSON.stringify(t.views()).length < 4000);
  const id = t.groups[1].id,
    end = t.page(id);
  assert.equal(end.all, 1500);
  assert.equal(end.steps.length, PAGE);
  assert.equal(end.from, 1300);
  assert.equal(end.steps.at(-1).id, 's2999');
  assert.equal(t.page(id, 0).steps[0].id, 's1500');
  assert.equal(end.steps[0].out, undefined);
  assert.equal(t.page('nope'), null);
});
test('what they open shows at once, is saved, and stands with their message after a restart', async () => {
  const r = room((id, _p, open, t) => {
    if (id !== 'ann') return 'PASS';
    open('/x/a.js');
    open('/x/a.js');
    open('? prices');
    t.act(act('q', 0, { at: new Date().toISOString(), began: new Date().toISOString(), after: t.messages.at(-1).n }));
    return 'Here it is.';
  });
  r.t.say('look');
  await r.quiet();
  const live = r.sent.filter(([k]) => k === 'trace').map(([, d]) => d.group);
  assert.equal(live[0].open, true);
  assert.deepEqual(
    live[0].last.map(s => s.t),
    ['a.js'],
  );
  assert.equal(live.at(-1).m, 2);
  assert.deepEqual(live.at(-1).sum, { read: 1, search: 1, run: 1 });
  assert.ok(
    r.sent.findIndex(([k, d]) => k === 'trace' && d.group.m === 2) <
      r.sent.findIndex(([k, d]) => k === 'message' && d.message.n === 2),
    'it is closed before the message arrives',
  );
  assert.equal(r.saved.filter(e => e.t === 'look').length, 2);
  const again = room(() => 'PASS', r.saved);
  assert.deepEqual(again.t.detail().trace, r.t.detail().trace);
  assert.equal(again.t.trace.step('q').a.title, 'echo q');
});
test('taking a message back takes the steps after it along, but not a file that is still changed', () => {
  const ev = [
    { t: 'meta', title: 'x', seats: [{ id: 'ann', name: 'Ann' }] },
    { t: 'msg', n: 1, from: 'user', text: 'a', at: at(0) },
    { t: 'act', ...act('a', 1) },
    { t: 'msg', n: 2, from: 'ann', text: 'b', at: at(2) },
    { t: 'msg', n: 3, from: 'user', text: 'c', at: at(3) },
    { t: 'act', ...act('b', 4, { after: 3 }) },
    { t: 'act', ...act('c', 5, { after: 3, kind: 'file', path: '/c' }) },
    { t: 'look', ...look('l', 6, '/z', { after: 3 }) },
    { t: 'cut', n: 3 },
  ];
  const { t } = room(() => 'PASS', ev),
    l = t.detail().trace;
  assert.deepEqual(
    l.map(g => [g.m, g.n, g.after]),
    [
      [2, 1, 1],
      [null, 1, 2],
    ],
  );
  assert.equal(t.trace.step('b'), null);
  assert.ok(t.trace.step('c'));
});
test('the page gets the long output of a step only when it asks', () => {
  const a = act('a', 0, { out: 'x'.repeat(9000) });
  assert.equal(light(a).out, '');
  assert.equal(light(a).light, true);
  assert.equal(light({ ...a, state: 'running' }).out.length, 9000);
  assert.equal(a.out.length, 9000);
  assert.equal(light(act('b', 0, { out: 'ok' })).out, 'ok');
});
