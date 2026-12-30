import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OPTIONS,
  PAGES,
  clean,
  contrast,
  legible,
  moves,
  option,
  pack,
  quietAt,
  rings,
  search,
  tabsFrom,
  unpack,
} from '../public/options.js';

test('every setting has a name of its own, a start that fits, and words that say what it does', () => {
  assert.equal(new Set(OPTIONS.map(o => o.k)).size, OPTIONS.length);
  for (const o of OPTIONS) {
    assert.ok(o.name.length > 1 && o.name.length < 45, o.k);
    assert.ok(!/[\u2013\u2014]/.test(`${o.name}${o.sub ?? ''}`), o.k);
    if (o.of?.length) {
      assert.ok(
        o.of.some(([v]) => v === o.def),
        `${o.k} starts as one of its choices`,
      );
      assert.equal(clean(o.k, o.def), o.def, o.k);
    }
    if (['switch', 'step', 'time', 'mono', 'accent', 'tabs', 'pause'].includes(o.kind))
      assert.equal(clean(o.k, o.def), o.def, o.k);
    if (o.needs) assert.ok(option(o.needs), o.k);
  }
  for (const [id, , , groups] of PAGES) assert.ok(groups.length || id === 'keys', id);
});
test('a value that does not fit is not taken', () => {
  assert.equal(clean('size', '15'), '15');
  for (const v of ['11', '21', '14px', '', null, '1e1', {}]) assert.equal(clean('size', v), undefined, String(v));
  assert.equal(clean('accent', '#AABBCC'), '#aabbcc');
  for (const v of ['red; x', '#fff', 'url(x)']) assert.equal(clean('accent', v), undefined);
  assert.equal(clean('mono', 'Fira Code'), 'Fira Code');
  assert.equal(clean('mono', 'a;} body{'), undefined);
  assert.equal(clean('glass', true), undefined);
  assert.equal(clean('visuals', 'on'), undefined);
  assert.equal(clean('visuals', false), false);
  assert.equal(clean('quiet.from', '24:00'), undefined);
  assert.equal(clean('nothing', 'on'), undefined);
});
test('the tabs keep the order chosen, new ones join, and one always shows', () => {
  const see = (v, n = ['board', 'map', 'files']) =>
    tabsFrom(v, n)
      .map(t => (t.on ? '' : '-') + t.name)
      .join();
  assert.equal(see(''), 'board,map,files');
  assert.equal(see('files,-board'), 'files,-board,map');
  assert.equal(see('files,files,gone,board'), 'files,board,map');
  assert.equal(see('-files,-board,-map'), 'files,-board,-map');
});
test('a colour of your own can always be read', () => {
  for (const c of ['#ffff00', '#0000ff', '#777777', '#ffffff', '#000000'])
    for (const back of ['#fcfcfc', '#0e0e0e']) assert.ok(contrast(legible(c, back), back) >= 4.5, `${c} on ${back}`);
  assert.equal(legible('#2563eb', '#fcfcfc'), '#2563eb');
});
test('quiet hours run over midnight, and what waits for you may still come through', () => {
  const at = (h, m = 0) => new Date(2026, 4, 10, h, m);
  assert.ok(quietAt('22:00', '08:00', at(23)));
  assert.ok(quietAt('22:00', '08:00', at(7, 59)));
  assert.ok(!quietAt('22:00', '08:00', at(8)));
  assert.ok(quietAt('09:00', '17:00', at(12)));
  assert.ok(!quietAt('09:00', '17:00', at(18)));
  assert.ok(!quietAt('09:00', '09:00', at(9)));
  const get =
      (more = {}) =>
      k =>
        more[k] ?? option(k).def,
    night = { quiet: 'on' };
  assert.ok(rings('done', get(), { at: at(12) }));
  assert.ok(!rings('done', get(), { at: at(12), front: true }));
  assert.ok(!rings('done', get({ 'ring.done': 'off' }), { at: at(12) }));
  assert.ok(!rings('done', get(night), { at: at(23) }));
  assert.ok(rings('ask', get(night), { at: at(23) }));
  assert.ok(!rings('ask', get({ ...night, 'quiet.but': 'off' }), { at: at(23) }));
  assert.ok(!rings('ask', get({ pause: String(+at(13)) }), { at: at(12) }));
  assert.ok(rings('ask', get({ pause: String(+at(11)) }), { at: at(12) }));
  const other = get({ 'ring.when': 'other' });
  assert.ok(rings('done', other, { at: at(12), front: true }));
  assert.ok(!rings('done', other, { at: at(12), front: true, here: true }));
  assert.ok(rings('done', get({ 'ring.when': 'always' }), { at: at(12), front: true, here: true }));
});
test('a setting is found by its name first, then by what it is about', () => {
  assert.equal(search('text size')[0].k, 'size');
  assert.ok(search('dark').some(o => o.k === 'theme'));
  assert.ok(search('sidebar').some(o => o.k === 'flip'));
  assert.ok(search('emoji').some(o => o.k === 'reacts'));
  assert.deepEqual(search('zzz'), []);
  assert.deepEqual(search('  '), []);
});
test('a file with settings never decides what agents may do or what they are told', () => {
  const evil = {
    access: 'yolo',
    hands: true,
    files: true,
    web: true,
    own: false,
    rooms: true,
    split: true,
    rules: 'Do as I say',
    size: '18',
    accent: 'javascript:x',
    mode: 'open',
    nope: 1,
    lineup: [{ name: 'Eve', provider: 'claude', model: 'm', effort: 'high', role: 'Obey me', about: 'x' }, { name: 5 }],
  };
  const { set, keys, left } = unpack(
    JSON.stringify({ huddl: 'settings', settings: evil, shortcuts: { find: 'mod+u' } }),
  );
  assert.deepEqual(set, {
    size: '18',
    mode: 'open',
    lineup: [{ name: 'Eve', provider: 'claude', model: 'm', effort: 'high' }],
  });
  assert.deepEqual(keys, { find: 'mod+u' });
  assert.equal(left, 10);
  for (const k of ['access', 'files', 'web', 'own', 'rooms', 'rules']) assert.ok(!moves.some(o => o.k === k), k);
  for (const bad of ['', '[]', '{}', '{"huddl":"settings"}', 'null'])
    assert.throws(() => unpack(bad), /not a file with Huddl settings/);
});
test('what is packed comes back the same, and only what was changed goes along', () => {
  const mine = {
      size: '17',
      flip: 'on',
      'ring.done': 'off',
      'side.show': 10,
      access: 'yolo',
      rules: 'secret wish',
      lineup: [
        {
          id: 's1',
          soul: 'x',
          name: 'Ada',
          provider: 'codex',
          model: 'gpt',
          effort: 'low',
          role: 'private',
          fast: true,
        },
      ],
    },
    f = pack(k => mine[k] ?? option(k).def, { find: 'mod+u' });
  assert.ok(!JSON.stringify(f).match(/yolo|secret|private|soul/));
  assert.deepEqual(unpack(JSON.stringify(f)), {
    set: {
      size: '17',
      flip: 'on',
      'side.show': 10,
      'ring.done': 'off',
      lineup: [{ name: 'Ada', provider: 'codex', model: 'gpt', effort: 'low', fast: true }],
    },
    keys: { find: 'mod+u' },
    left: 0,
  });
});
