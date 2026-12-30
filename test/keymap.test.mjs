import test from 'node:test';
import assert from 'node:assert/strict';
import { COMMANDS, clean, comboOf, keysNow, norm, refuse, show, usedBy } from '../public/keymap.js';
import { toPC } from '../src/platform.mjs';
import { readFile } from 'node:fs/promises';

const e = (key, more = {}) => ({
  key,
  code: '',
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...more,
});
test('no two shortcuts start on the same keys, on a Mac or a PC, and none of them is taken', () => {
  for (const pc of [false, true]) {
    const l = COMMANDS.filter(c => c.key).map(c => norm(c.key, pc));
    assert.equal(new Set(l).size, l.length);
    for (const k of l) assert.equal(refuse(k, pc), '', k);
  }
});
test('keys are read by where they are once Option or Shift changes the letter', () => {
  assert.equal(comboOf(e('k', { metaKey: true })), 'mod+k');
  assert.equal(comboOf(e('˚', { metaKey: true, altKey: true, code: 'KeyK' })), 'mod+alt+k');
  assert.equal(comboOf(e('E', { metaKey: true, shiftKey: true, code: 'KeyE' })), 'mod+shift+e');
  assert.equal(comboOf(e('ArrowDown', { metaKey: true, altKey: true, code: 'ArrowDown' })), 'mod+alt+down');
  assert.equal(comboOf(e('Meta', { metaKey: true })), '');
  assert.equal(comboOf(e('`', { ctrlKey: true })), 'ctrl+`');
  assert.equal(comboOf(e('`', { ctrlKey: true }), true), 'mod+`');
  assert.equal(comboOf(e('k', { ctrlKey: true }), true), 'mod+k');
  assert.equal(comboOf(e('k', { metaKey: true }), true), '');
  assert.equal(comboOf(e('Dead', { altKey: true, metaKey: true, code: 'KeyN' })), 'mod+alt+n');
});
test('keys that belong to typing or to the system are refused', () => {
  assert.match(refuse('k'), /Command/);
  assert.match(refuse('k', true), /Ctrl/);
  assert.match(refuse('shift+k'), /typing/);
  assert.match(refuse('mod+c'), /Copy/);
  assert.match(refuse('mod+boom'), /cannot/);
  assert.equal(refuse('mod+shift+k'), '');
  assert.equal(refuse('f5'), '');
  assert.equal(refuse('alt+down'), '');
});
test('a choice wins over what had those keys, can be none, and only changes are kept', () => {
  assert.deepEqual(clean({ find: 'mod+k', new: 'mod+shift+n', stop: '', nope: 'mod+y', side: 'x', theme: '' }), {
    new: 'mod+shift+n',
    stop: '',
  });
  const k = keysNow({ new: 'mod+k', stop: '' });
  assert.equal(k.new, 'mod+k');
  assert.equal(k.find, '');
  assert.equal(k.stop, '');
  assert.equal(k.side, 'mod+b');
  assert.equal(usedBy(k, 'mod+k', 'find').id, 'new');
  assert.equal(usedBy(k, 'mod+k', 'new'), null);
  assert.deepEqual(clean(null), {});
  assert.deepEqual(clean([1]), {});
});
test('they are shown the way each system writes them, and the Windows copy leaves the signs alone', async () => {
  assert.equal(show('mod+k'), '⌘K');
  assert.equal(show('mod+alt+down'), '⌥⌘↓');
  assert.equal(show('mod+shift+e'), '⇧⌘E');
  assert.equal(show('ctrl+`'), '⌃`');
  assert.equal(show('mod+k', true), 'Ctrl+K');
  assert.equal(show('mod+alt+down', true), 'Ctrl+Alt+↓');
  assert.equal(show(''), '');
  const src = await readFile(new URL('../public/keymap.js', import.meta.url), 'utf8');
  assert.equal(toPC(src), src);
});
test('panes and pins can be reached from the keyboard, and each of those keys can be changed', () => {
  const k = keysNow({}),
    want = {
      beside: 'mod+\\',
      fill: 'mod+shift+enter',
      even: 'mod+shift+\\',
      leave: 'mod+alt+\\',
      goleft: 'mod+alt+left',
      moveup: 'mod+alt+shift+up',
      pinlast: 'mod+shift+p',
    };
  for (const [id, combo] of Object.entries(want)) {
    assert.equal(norm(k[id]), norm(combo), id);
    assert.equal(refuse(k[id]), '', id);
  }
  assert.equal(comboOf(e('|', { metaKey: true, shiftKey: true, code: 'Backslash' })), norm(want.even));
  assert.equal(comboOf(e('«', { metaKey: true, altKey: true, code: 'Backslash' })), norm(want.leave));
  assert.equal(
    comboOf(e('ArrowUp', { metaKey: true, altKey: true, shiftKey: true, code: 'ArrowUp' })),
    norm(want.moveup),
  );
  assert.equal(keysNow({ beside: 'mod+shift+b' }).beside, 'mod+shift+b');
});
