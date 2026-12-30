// What the settings promise has to be kept somewhere, and the styles have to survive Cmd + and - in WebKit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { OPTIONS, PAGES } from '../public/options.js';
import { COMMANDS } from '../public/keymap.js';
import { braces, flatCss } from './source.mjs';
const dir = new URL('../public/', import.meta.url),
  read = f => readFileSync(new URL(f, dir), 'utf8'),
  files = readdirSync(dir),
  css = files
    .filter(f => f.endsWith('.css'))
    .map(f => flatCss(read(f)))
    .join('\n'),
  js = files
    .filter(f => f.endsWith('.js') && f !== 'options.js')
    .map(read)
    .join('\n'),
  server = [
    'app/settings',
    'app/threads',
    'app/talk',
    'app/places',
    'app/housekeeping',
    'http/post',
    'tidy',
    'thread',
    'hands',
  ]
    .map(f => readFileSync(new URL(`../src/${f}.mjs`, import.meta.url), 'utf8'))
    .join('\n');

test('no setting is there for show: each one is read or styled somewhere', () => {
  const dead = OPTIONS.filter(o => {
    const k = o.k.replace(/^t\./, '');
    if (o.hide) return !css.includes(`[data-hide~=${o.hide}]`);
    if (/^(ring|quiet|side)\b/.test(k)) return false;
    if (k.startsWith('ide.') && new RegExp(`\\b(on|opt)\\('${k.slice(4)}'\\)`).test(js)) return false;
    return (
      ![js, o.at ? server : ''].some(
        s => s.includes(`'${k}'`) || new RegExp(`[.{, ]${k.replace('.', '\\.')}\\b`).test(s),
      ) && !css.includes(`[data-${k}=`)
    );
  }).map(o => o.k);
  assert.deepEqual(dead, []);
});
test('every shortcut does something', () => {
  const app = read('app.js'),
    ide = read('ide.js'),
    comfort = read('comfort.js'),
    at = [
      app.slice(app.indexOf('const CMD = {')),
      ide.slice(ide.indexOf('export const IDE_CMD')),
      comfort.slice(comfort.indexOf('export function startComfort')),
      braces(read('panel.js'), 'const TABS =').replace('digest', 'recap'),
      braces(read('deck.js'), 'export const PANE_CMD =')
        // biome-ignore lint/suspicious/noTemplateCurlyInString: as deck.js writes it
        .replaceAll('go${k}', 'goleft goright goup godown')
        // biome-ignore lint/suspicious/noTemplateCurlyInString: as deck.js writes it
        .replaceAll('move${k}', 'moveleft moveright moveup movedown'),
    ].join('\n');
  for (const c of COMMANDS) assert.ok(new RegExp(`\\b${c.id}\\b`).test(at), `${c.id} is in the list but does nothing`);
});
test('panes, work steps, pins and ice have their controls', () => {
  const groups = new Map(PAGES.flatMap(p => p[3].map(g => [g[0], g[1].length])));
  for (const g of ['Threads side by side', 'Work in the chat', 'Pins', 'On ice']) assert.ok(groups.get(g) > 0, g);
});
test('rules by the size of a box are in rem, since WebKit forgets the zoom for px', () => {
  assert.deepEqual(css.match(/@container[^{]*\d(px)[^{]*\{/g) ?? [], []);
  assert.match(css, /textarea::placeholder \{ max-width: 100%/);
});
