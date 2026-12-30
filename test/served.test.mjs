import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { words } from '../src/platform.mjs';
import { given } from './source.mjs';
// A page file the server does not hand out, or hands out under another's name, is a blank window.
test('every script and style the page asks for is served as itself', async () => {
  const root = new URL('../', import.meta.url),
    read = f => readFileSync(new URL(f, root), 'utf8'),
    asked = new Set();
  execFileSync(process.execPath, ['--check', fileURLToPath(new URL('server.mjs', root))]);
  for (const f of readdirSync(new URL('public/', root)).filter(f => /\.(js|html)$/.test(f)))
    for (const [, name] of read(`public/${f}`).matchAll(
      /(?:from |import\(|href=|src=)['"]\.?\/([\w.-]+\.(?:js|css))['"]/g,
    ))
      if (existsSync(new URL(`public/${name}`, root))) asked.add(name);
  assert.ok(asked.has('maplay.js') && asked.has('map.css'));
  for (const name of asked) {
    const got = await given(name);
    assert.equal(got?.code, 200, name);
    assert.match(got.type, name.endsWith('.css') ? /^text\/css/ : /^text\/javascript/, name);
    assert.equal(got.text, words(read(`public/${name}`)), name);
  }
});
test('nothing but the page is handed out', async () => {
  for (const name of [
    'server.mjs',
    '../server.mjs',
    '%2e%2e/server.mjs',
    'vendor/prompt.txt',
    'index.html',
    'src/desk.mjs',
    'art/..%2f..%2fpackage.png',
  ])
    assert.equal(await given(name), null, name);
});
