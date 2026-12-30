import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
// Every style file is loaded on the same page. Two of them giving looks to the same bare name once put every icon in the Files list on top of its text.
test('no two style files give looks to the same name', () => {
  const dir = new URL('../public/', import.meta.url),
    owner = new Map(),
    twice = [],
    meant = ['select', 'in-col', 'themes', 'shot', 'switch', 'scroll', 'stGrid']; // the settings page, which refines its own parts in comfort.css
  for (const f of readdirSync(dir)
    .filter(f => f.endsWith('.css'))
    .sort())
    for (const [, sel] of readFileSync(new URL(f, dir), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .matchAll(/([^{}]+)\{[^{}]*\}/g))
      for (const one of sel.split(/,(?![^(]*\))/)) {
        const name = one.trim().match(/^\.([\w-]+)$/)?.[1];
        if (!name || (f === 'comfort.css' && meant.includes(name))) continue;
        if (owner.has(name) && owner.get(name) !== f) twice.push(`${name} in ${owner.get(name)} and ${f}`);
        else owner.set(name, f);
      }
  assert.deepEqual(twice, []);
});
