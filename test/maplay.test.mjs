// The map in the page: how it keeps up with what happens, and where it puts everything, in every size.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  along,
  arrange,
  bends,
  crews,
  curve,
  depth,
  desks,
  lineup,
  strokes,
  tracks,
  way,
  weave,
} from '../public/maplay.js';
import {
  BEATS,
  STROKES,
  blank,
  ended,
  family,
  fitting,
  lines,
  say,
  stage,
  state,
  steps,
  strip,
} from '../public/mapdata.js';
import { OPTIONS, clean, option } from '../public/options.js';

const T0 = Date.parse('2026-12-29T10:00:00Z'),
  iso = m => new Date(T0 + m * 60_000).toISOString();
const person = (id, room, more = {}) => ({ id, name: id, room, on: false, ...more }),
  room = (id, more = {}) => ({ id, title: id, asks: [], recent: [], ...more });
const view = (rooms, people) => ({ rooms, people });

test('the settings know three maps, and Floor is the one you start with', () => {
  assert.equal(option('map').def, 'floor');
  assert.deepEqual(
    option('map').of.map(([k]) => k),
    ['floor', 'weave', 'engine'],
  );
  assert.equal(clean('map', 'weave'), 'weave');
  assert.equal(clean('map', 'globe'), undefined);
  assert.equal(OPTIONS.filter(o => o.k === 'map').length, 1);
});

test('a message is news once, and what the user says starts the lines again', () => {
  const d = blank('t'),
    m = { n: 1, from: 'a', at: iso(0), text: 'hello' };
  d.rooms = [{ id: 't', title: 'T' }];
  assert.ok(say(d, 't', 'a', m, ['b']));
  assert.equal(say(d, 't', 'a', m, ['b']), false);
  assert.equal(d.beats.a.length, 1);
  assert.equal(d.talk.t['a>b'], 1);
  say(d, 't', 'user', { n: 2, from: 'user', who: 'Ann', at: iso(1), text: 'go' }, ['a']);
  assert.deepEqual(d.talk, { t: { 'a>user': 1 } });
  assert.equal(d.ever.t['a>b'], 1);
  assert.equal(d.rooms[0].recent[0].w, 1);
  for (let n = 3; n < 8; n++) say(d, 't', 'a', { n, from: 'a', at: iso(n), text: `x${n}` }, []);
  assert.deepEqual(
    d.rooms[0].recent.map(r => r.m),
    [7, 6, 5, 4, 3, 2, 1],
  );
});

test('steps come in once, stay few, and end the way they ended', () => {
  const d = blank('t');
  const g = (n, s, ms) => ({
    id: 'g1',
    by: 'a',
    open: true,
    job: 'j1',
    last: [{ id: `s${n}`, k: 'run', t: 'npm test', s, at: iso(n), ...(ms ? { ms } : {}) }],
  });
  assert.equal(steps(d, 't', 'a', g(1, 'running')).length, 1);
  assert.equal(steps(d, 't', 'a', g(1, 'running')).length, 0);
  assert.equal(d.beats.a[0].s, 2);
  steps(d, 't', 'a', g(1, 'failed', 900));
  assert.equal(d.beats.a[0].s, 0);
  for (let n = 2; n < 90; n++) steps(d, 't', 'a', g(n, 'done', 10));
  assert.ok(d.beats.a.length <= BEATS && d.jobs.j1.l.length <= STROKES);
  assert.equal(d.jobs.j1.n, 89);
  steps(d, 't', 'a', g(90, 'running'));
  ended(d, 'a', { id: 's90', state: 'failed', ms: 5 });
  assert.equal(d.beats.a.at(-1).s, 0);
});

test('somebody idle in the room they left does not hide that they work in another', () => {
  const d = blank('t');
  state(d, 'a', 'r', { state: 'writing', since: 1 });
  state(d, 'a', 't', { state: 'idle' });
  assert.equal(d.live.a.state, 'writing');
  state(d, 'a', 'r', { state: 'idle' });
  assert.notEqual(d.live.a?.state, 'writing');
});

test('everybody is in one place, once', () => {
  const l = family(
    [
      { id: 't', seats: [{ id: 'a', away: 'r' }, { id: 'b' }] },
      { id: 'r', seats: [{ id: 'a' }, { id: 'b', away: 'left' }] },
    ],
    (_t, s) => s.id,
  );
  assert.deepEqual(l.map(p => [p.id, p.room]).sort(), [
    ['a', 'r'],
    ['b', 't'],
  ]);
});

test('lines of the whole thread stay, fainter, until somebody speaks again', () => {
  const d = blank('t');
  d.ever = { t: { 'a>b': 4 } };
  assert.deepEqual(lines(d), { of: d.ever, faint: true });
  d.talk = { t: { 'a>b': 1 } };
  assert.equal(lines(d).faint, false);
  assert.equal(lines(d).of, d.talk);
  d.bars = { now: [{ n: 1 }], all: [null, { n: 1 }, null, { n: 2 }] };
  assert.equal(strip(d), d.bars.all);
  d.bars.now = Array(9).fill({ n: 1 });
  assert.equal(strip(d), d.bars.now);
  assert.equal(strip(d, true), d.bars.all);
});

test('a job says where it stands, and what is alive keeps its cylinder', () => {
  const jobs = Array.from({ length: 30 }, (_, i) => ({
      id: `j${i}`,
      title: `Job ${i}`,
      state: i < 25 ? 'done' : i < 28 ? 'doing' : 'open',
      by: 'a',
      at: iso(i),
      after: i === 29 ? ['j25'] : [],
    })),
    at = t => `t${t}`;
  const some = fitting(jobs, () => false, 9).map(j => j.id);
  assert.equal(some.length, 9);
  for (const id of ['j24', 'j25', 'j26', 'j27', 'j28', 'j29']) assert.ok(some.includes(id));
  assert.deepEqual(
    some,
    [...some].sort((a, b) => a.slice(1) - b.slice(1)),
  );
  assert.match(
    stage(jobs[29], jobs, x => x, false, at),
    /Job 25/,
  );
  assert.match(
    stage(jobs[3], jobs, x => x, false, at),
    /^In/,
  );
});

const HOUSES = {
  one: view([room('t')], [person('a', 't')]),
  eight: view(
    [room('t')],
    'abcdefgh'.split('').map(x => person(x, 't')),
  ),
  work: view(
    [room('t'), room('r1'), room('r2'), room('r3'), room('p', { pair: true })],
    [person('a', 'r1'), person('b', 'r1'), person('c', 'r2'), person('d', 'r2'), person('e', 'r3')],
  ),
  asks: view(
    [room('t'), room('r1'), room('r2', { asks: [{}] })],
    [person('a', 'r1'), person('b', 'r1'), person('c', 'r2')],
  ),
  many: view(
    [room('t'), ...'123456'.split('').map(i => room(`r${i}`))],
    '123456ab'.split('').map((x, i) => person(x, `r${(i % 6) + 1}`)),
  ),
};
for (const [name, v] of Object.entries(HOUSES))
  test(`the floor fits in every size: ${name}`, () => {
    for (const W of [262, 300, 376, 460, 536, 700, 1100])
      for (const H of [380, 520, 640, 900]) {
        const { rects, spots, tall } = arrange(v, [W, H]),
          l = Object.entries(rects),
          at = `${name} ${W}x${H}`;
        assert.deepEqual(Object.keys(rects).sort(), v.rooms.map(r => r.id).sort(), at);
        assert.deepEqual(Object.keys(spots).sort(), ['user', ...v.people.map(p => p.id)].sort(), at);
        for (const [id, [x, y, w, h]] of l) {
          assert.ok(
            x >= 0 && x + w <= W + 0.5 && y >= 0 && y + h <= Math.max(H, tall) + 0.5 && w > 60 && h > 30,
            `${at}: ${id} sticks out`,
          );
          for (const [o, [X, Y, w2, h2]] of l)
            if (o !== id)
              assert.ok(
                x + w <= X + 0.5 || X + w2 <= x + 0.5 || y + h <= Y + 0.5 || Y + h2 <= y + 0.5,
                `${at}: ${id} on ${o}`,
              );
        }
        for (const p of [person('user', 't'), ...v.people]) {
          const s = spots[p.id],
            [x, y, w, h] = rects[p.room];
          assert.ok(
            s.x - s.z / 2 >= x - 0.5 && s.x + s.z / 2 <= x + w + 0.5 && s.y - s.z / 2 >= y && s.y + s.z / 2 <= y + h,
            `${at}: ${p.id} outside of the room`,
          );
        }
        const all = Object.entries(spots);
        for (const [i, a] of all)
          for (const [j, b] of all)
            if (i < j) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= (a.z + b.z) / 2 - 1, `${at}: ${i} on ${j}`);
      }
  });

test('everybody in one room: each piece of work under way gets its own place, the rest stay with the user', () => {
  const j = (id, by, state, more = {}) => ({ id, title: id, by, state, room: 't', ...more }),
    v = {
      ...view(
        [room('t', { asks: [{ by: 'c', r: 't' }] })],
        'abcde'.split('').map(x => person(x, 't')),
      ),
      jobs: [
        j('one', 'a', 'doing'),
        j('two', 'b', 'check', { checker: 'd' }),
        j('three', 'c', 'doing'),
        j('old', 'e', 'done'),
      ],
      in: () => 't',
    },
    d = desks(v);
  assert.deepEqual(
    d.people.map(p => p.room),
    ['desk:one', 'desk:two', 'desk:three', 'desk:two', 't'],
  );
  assert.deepEqual(
    d.rooms.map(r => r.asks.length),
    [0, 0, 0, 1],
  );
  assert.equal(d.rooms.length, 4);
  assert.equal(desks({ ...v, jobs: [] }).rooms.length, 1);
  for (const [W, H] of [
    [290, 420],
    [467, 700],
    [467, 1240],
    [900, 860],
  ]) {
    const { rects, tall } = arrange(d, [W, H]);
    for (const [id, [, , , h]] of Object.entries(rects)) assert.ok(h <= 340, `${id} ${h}`);
    assert.ok(tall <= Math.max(H, 700));
  }
});
test('whoever is picked is seen with everybody they talk with, wherever those sit', () => {
  const v = {
      ...view([room('t'), room('r')], [person('a', 't'), person('b', 'r')]),
      ties: [
        ['a>b', 2, 't'],
        ['a>b', 3, 'r'],
      ],
    },
    l = lineup(v, 'Who a talks with'),
    { rects, spots } = arrange(l, [360, 420]);
  assert.deepEqual(l.ties, [['a>b', 5, 't']]);
  assert.deepEqual(Object.keys(rects), ['t']);
  assert.equal(new Set(Object.values(spots).map(s => s.y)).size, 1);
  assert.equal(v.people[1].room, 'r');
});
test('three or more in one place always have room for the lines over their heads', () => {
  for (const [W, H] of [
    [360, 700],
    [467, 1240],
    [900, 860],
  ]) {
    const v = view([room('t'), room('r')], [...'abcd'].map(x => person(x, 't')).concat(person('e', 'r'))),
      { rects, spots } = arrange(v, [W, H]),
      [t] = tracks([{ ids: [...'abcd'] }], spots, rects.t);
    assert.ok(t.rows[0].y - rects.t[1] > 30, `${W}x${H} under the title: ${t.rows[0].y - rects.t[1]}`);
    // One person's own lines are arcs, and they need more.
    const one = arrange(
        {
          ...view(
            [room('t')],
            v.people.map(p => ({ ...p, room: 't' })),
          ),
          lined: true,
        },
        [W, H],
      ),
      [, [, y]] = curve(one.spots.user, one.spots.d),
      [[, a]] = curve(one.spots.user, one.spots.d);
    assert.ok(one.spots.a.arc >= 40, `${W}x${H}: ${one.spots.a.arc}`);
    assert.ok((y + a) / 2 - one.rects.t[1] > 30, `${W}x${H} under the title`);
  }
});
test('a room keeps its row while people come and go, and a question gets a row of its own', () => {
  const v = HOUSES.work,
    a = arrange(v, [376, 640]),
    without = view(
      v.rooms,
      v.people.filter(p => p.id !== 'e'),
    ),
    b = arrange(without, [376, 640], a.kept);
  for (const r of ['r1', 'r2', 'r3']) assert.equal(b.kept.get(r), a.kept.get(r));
  const q = arrange(HOUSES.asks, [376, 640]);
  assert.equal(q.rects.r2[2], 376);
});

test('a line between two who stand above each other goes past the names', () => {
  const [p, q, e] = curve({ x: 100, y: 50, z: 40 }, { x: 100, y: 200, z: 40 });
  assert.ok(p[0] > 120 && e[0] > 120 && q[0] > p[0] + 40);
});

test('ribbons lie side by side, bend when somebody goes, and a face finds its own at every depth', () => {
  const start = { a: 't', b: 't', c: 't' },
    run = {
      start,
      from: T0,
      rows: [
        { k: 'say', by: 'a', to: ['b'], at: T0 + 1e6, x: 'hi' },
        { k: 'move', at: T0 + 2e6, where: { ...start, b: 'r' } },
        { k: 'did', by: 'b', at: T0 + 4e6, from: T0 + 3e6, n: 12 },
        { k: 'move', at: T0 + 5e6, where: { ...start, b: null } },
        { k: 'say', by: 'c', to: ['user'], at: T0 + 6e6, x: 'done' },
      ],
    };
  const { rows, H, B, right } = weave(run, ['a', 'b', 'c'], ['t', 'r'], { B: 22, G: 14, tall: 500 });
  assert.ok(H >= 500);
  for (const r of rows) {
    const x = Object.values(r.xs).sort((p, q) => p - q);
    for (let i = 1; i < x.length; i++) assert.ok(x[i] - x[i - 1] >= B);
    assert.ok(x.at(-1) + B < right);
  }
  assert.equal(rows[1].x, 'hi', 'what was said stays what was said');
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i].y <= rows[i - 1].y, 'the newest is on top');
  for (const id of ['user', 'a', 'c']) {
    const way = bends(rows, id);
    for (let i = 0, was = along(way, 0); i < H; i++) {
      const x = along(way, i);
      assert.ok(Math.abs(x - was) < 6, `${id} jumps at ${i}`);
      was = x;
    }
    for (const r of rows) assert.ok(Math.abs(along(way, r.y) - r.xs[id]) < 1.5, `${id} beside the ribbon at ${r.k}`);
  }
  assert.equal(along(bends(rows, 'b'), 0), undefined, 'who left has no ribbon now');
  assert.equal(depth(rows, rows.at(-1).at + 5), rows.at(-1).y);
  assert.ok(depth(rows, T0 + 35e5) > depth(rows, T0 + 45e5));
});

test('whoever works together is one group, whatever their number, and a stray word joins no two groups', () => {
  const at = T0,
    near = {
      'a>b': [4, at],
      'b>c': [3, at],
      'a>c': [2, at],
      'd>e': [3, at],
      'c>d': [1, at],
      'f>g': [5, at - 60 * 60_000],
    };
  const l = crews(near, ['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  assert.deepEqual(
    l.map(g => g.ids),
    [
      ['a', 'b', 'c'],
      ['d', 'e'],
    ],
  );
  assert.deepEqual(crews({}, ['a', 'b']), []);
  assert.deepEqual(crews({ 'a>z': [3, at] }, ['a', 'b']), [], 'somebody who is not in the room');
  const all = [...'abcdefgh'],
    web = Object.fromEntries(all.flatMap((a, i) => all.slice(i + 1).map(b => [`${a}>${b}`, [2, at]])));
  assert.deepEqual(crews(web, all)[0].ids, all);
});

test('a group is one track over the heads, down the side of the rows, and round the edge when there are more rows', () => {
  const spot = (x, y) => ({ x, y, z: 40 }),
    row = { a: spot(40, 100), b: spot(120, 100), c: spot(200, 100), d: spot(280, 100) },
    two = tracks([{ ids: ['a', 'c'] }, { ids: ['b', 'd'] }], row, [0, 0, 320, 300]);
  assert.notEqual(two[0].rows[0].y, two[1].rows[0].y, 'two tracks on top of each other');
  assert.ok(
    two.every(t => t.rows[0].y < 100 - 20 - 4),
    'a track runs through a face',
  );
  assert.equal(
    strokes(tracks([{ ids: ['a', 'b', 'c', 'd'] }], row, [0, 0, 320, 300])[0]).length,
    3,
    'one line and two stems',
  );
  const [t] = tracks([{ ids: ['a', 'e'] }], { a: spot(40, 100), e: spot(200, 250) }, [0, 0, 320, 400]);
  assert.ok(t.rail < 20, 'it is joined along the edge');
  const l = way(t, 'a', 'e');
  assert.deepEqual([l[0][0], l.at(-1)[0]], [40, 200]);
  for (const s of strokes(t)) assert.doesNotMatch(s.d, /NaN|Infinity/);
  assert.equal(way(t, 'a', 'nobody'), null);
});

test('one room in a narrow panel is a row for each, all of them inside it, with more space for who works', () => {
  const people = [...'abcdefg'].map((id, i) =>
      person(id, 'main', { on: i === 2, beats: [{ k: 'say' }, { k: 'read', x: 'a.js' }, { k: 'run', x: 'npm test' }] }),
    ),
    L = arrange(view([room('main', { main: true })], people), [360, 760]),
    [, y, , h] = L.rects.main,
    rows = ['user', ...people.map(p => p.id)].map(id => L.spots[id].row);
  assert.ok(rows.every(Boolean));
  rows.forEach((r, i) => {
    if (i) assert.ok(Math.abs(r.top - rows[i - 1].top - rows[i - 1].h) < 0.01);
  });
  assert.ok(rows.at(-1).top + rows.at(-1).h <= y + h + 0.5);
  assert.ok(rows[3].h > rows[2].h);
  const wide = arrange(view([room('main', { main: true })], people), [900, 760]);
  assert.ok(!wide.spots.a.row);
  const many = [...'abcdefghijklmnop'].map(id => person(id, 'main'));
  const M = arrange(view([room('main', { main: true })], many), [360, 500]);
  assert.ok(M.tall >= 17 * 48, 'sixteen people are squeezed instead of scrolled');
});

test('what is said to a few ties them together, what is said to everybody does not', () => {
  const d = blank('t');
  say(d, 't', 'a', { n: 1, at: iso(1), text: 'x' }, ['b', 'c']);
  say(d, 't', 'b', { n: 2, at: iso(2), text: 'x' }, ['a', 'user']);
  say(d, 't', 'c', { n: 3, at: iso(3), text: 'x' }, ['a', 'b', 'd', 'e']);
  assert.deepEqual(Object.keys(d.near.t).sort(), ['a>b', 'a>c']);
  assert.equal(d.near.t['a>b'][0], 1.5);
  say(d, 't', 'user', { n: 4, at: iso(4), text: 'x' }, ['a']);
  assert.deepEqual(d.near, {});
});
