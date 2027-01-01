// The site for people who want to download Huddl: it has to open, carry everything it shows, and claim only what the project's own pages say.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { MOST_PEOPLE } from '../public/tones.js';

const ROOT = path.join(import.meta.dirname, '..'),
  SITE = path.join(ROOT, 'site');
const at = f => readFile(path.join(ROOT, f), 'utf8');
const [page, css, js, stage, halo] = await Promise.all(
  ['index.html', 'site.css', 'site.js', 'stage.js', 'halo.js'].map(f => at(`site/${f}`)),
);
const docs = (await Promise.all(['README.md', 'docs/FEATURES.md', 'CHANGELOG.md'].map(at))).join('\n');
const attr = name => [...page.matchAll(new RegExp(`\\s${name}="([^"]+)"`, 'g'))].map(m => m[1]);
const words = s =>
  s
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|\u00a0/g, ' ')
    .replace(/\s+/g, ' ');
const text = words(page);

test('the site carries every file it points at', async () => {
  const local = [
    ...[...attr('src'), ...attr('href')].filter(u => !/^(https?:|mailto:|#|data:)/.test(u)),
    ...[...css.matchAll(/url\(['"]?([^'")]+)/g)].map(m => m[1]).filter(u => !u.startsWith('data:')),
    ...[...js.matchAll(/^ {2}\['([a-z]+)', '/gm)].map(m => `art/s-${m[1]}.webp`),
  ];
  assert.ok(local.length > 20, 'styles, script, icon, fonts, looks and pictures');
  for (const u of new Set(local))
    assert.ok((await stat(path.join(SITE, u.split(/[?#]/)[0]))).size > 0, `${u} is missing or empty`);
  const marks = await at('site/marks.svg');
  for (const [, id] of `${page}${stage}`.matchAll(/marks\.svg#([a-z]+)/g))
    assert.ok(marks.includes(`id="${id}"`), `there is no mark for ${id}`);
});

test('nothing on the site is loaded from somewhere else', () => {
  assert.deepEqual(
    attr('src').filter(u => /^https?:/.test(u)),
    [],
    'no picture or script from another server',
  );
  assert.doesNotMatch(css, /url\(\s*['"]?https?:|@import/);
  for (const s of [js, stage, halo]) assert.doesNotMatch(s, /\bfetch\(|import\(|XMLHttpRequest|sendBeacon/);
});

test('every measured number says where it comes from, and the project says the same', () => {
  const figures = [...page.matchAll(/<div class="figure" data-proof="([^"]+)"><b>([^<]+)<\/b>/g)];
  assert.equal(figures.length, 3);
  for (const [, proof, big] of figures) {
    assert.ok(docs.includes(proof), `no page of the project says "${proof}"`);
    assert.ok(proof.includes(big.split(' ')[0]), `"${big}" is not the number in "${proof}"`);
  }
  assert.match(text, /made-up project/, 'the memory test was done on an invented project, and the page says so');
});

test('the page promises nothing Huddl does not do', () => {
  // Each of these read as a promise, a guess about the visitor, or something the measurements do not show.
  for (const gone of [/nowhere else/i, /already pay for/i, /\bfaster\b/i, /\bcheaper\b/i, /keeps going without you/i])
    assert.doesNotMatch(text.replace('It goes nowhere else unless you connect an app', ''), gone);
  assert.match(text, /A message costs about as many turns as there are agents/, 'a room costs more, and it says so');
  assert.match(text, /a good net, not a guarantee/, 'the list of risky things can miss one');
  assert.match(text, /where its maker reports it/, 'not every provider reports how much of a plan is used');
  assert.match(text, /Mac, over Tailscale/, 'sharing a thread needs both');
  assert.match(text, /In a Git project, main stays as it is/, 'branches only where there is Git');
  assert.match(text, /Neither download is signed yet/);
  assert.match(text, /on an invented project/, 'the work in the window is made up');
  assert.match(text, new RegExp(MOST_PEOPLE === 16 ? 'Sixteen seats' : `${MOST_PEOPLE} seats`));
});

test('the facts sheet quotes the current People limit', async () => {
  const facts = await at('site/FACTS.md'),
    people = (await at('docs/FEATURES.md')).split('\n').find(line => line.startsWith('- **People**'));
  assert.ok(people && facts.includes(`> ${people}`));
  assert.ok(facts.includes(`up to ${MOST_PEOPLE} AI participants`));
});

test('the headline stands alone and is the same everywhere', () => {
  const h1 = words(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(page)[1]).trim();
  assert.equal(h1, 'Take your workflow back');
  assert.match(page, /<title>Huddl: take your workflow back<\/title>/);
  assert.match(page, /<meta property="og:title" content="Huddl: take your workflow back">/);
  assert.equal([...page.matchAll(/<h1/g)].length, 1);
});

test('each download button leads straight to its file on the newest full release', () => {
  const buttons = [...page.matchAll(/<a\b[^>]*data-download="(mac|win)"[^>]*>/g)];
  assert.ok(buttons.length >= 4, 'at the top and at the end, for both');
  for (const [tag, kind] of buttons)
    assert.match(
      tag,
      kind === 'mac' ? /latest\/download\/Huddl-Mac-arm64\.zip"/ : /latest\/download\/Huddl-Windows\.exe"/,
    );
  assert.match(js, /latest\/download\/Huddl-Mac-arm64\.zip/);
  assert.match(js, /latest\/download\/Huddl-Windows\.exe/);
});

test('every part of the page can be reached, and every picture says what it shows', () => {
  const ids = new Set(attr('id'));
  for (const u of attr('href').filter(u => u.startsWith('#'))) assert.ok(ids.has(u.slice(1)), `${u} leads nowhere`);
  for (const [tag] of page.matchAll(/<img\b[^>]*>/g)) assert.match(tag, /\salt="/, tag);
  for (const [tag] of page.matchAll(/<img\b[^>]*src="shots\/[^>]*>/g)) {
    assert.ok(/alt="([^"]*)"/.exec(tag)[1].length > 20, tag);
    assert.match(tag, /width="\d+" height="\d+"/, 'its place is kept while it loads');
  }
  const questions = [...page.matchAll(/<details[\s\S]*?<\/details>/g)];
  assert.ok(questions.length >= 6);
  for (const [q] of questions) assert.ok(words(q.replace(/<summary[\s\S]*?<\/summary>/, '')).trim().length > 20);
});

test('the story works without the running app: a picture for each step, and no motion for who wants none', () => {
  const steps = [...page.matchAll(/<article class="step(?! last)[^"]*"[\s\S]*?<\/article>/g)];
  assert.equal(steps.length, 14);
  for (const [s] of steps) assert.match(s, /<h2>[\s\S]+<p>[\s\S]+<img src="shots\/s\d+\.webp"/);
  assert.equal(
    [...stage.matchAll(/^ {2}\{ till: /gm)].length,
    steps.length + 2,
    'one camera for each, the top and the end',
  );
  assert.match(js, /prefers-reduced-motion: reduce/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(stage, /location\.replace\('\?still'\)/, 'a copy without site/app shows the pictures');
});

test('the made-up project in the window names nobody real and reaches no model', async () => {
  const live = (
    await Promise.all(
      ['clock.js', 'story.js', 'acts.js', 'code.js', 'screens.js', 'world.json', 'lowsun.html'].map(f =>
        at(`site/live/${f}`),
      ),
    )
  ).join('\n');
  assert.doesNotMatch(live, /\/Users\/(?!you\b)[a-z]|@gmail\.com|127\.0\.0\.1:4749/i);
  assert.match(live, /window\.EventSource = class/, 'its server is played by the page');
});

test('the site opens on this computer only, and gives out nothing but its own files', async () => {
  const port = await new Promise(yes => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => yes(port));
    });
  });
  const child = spawn(process.execPath, [path.join(SITE, 'serve.mjs')], {
    env: { ...process.env, HUDDL_SITE_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  try {
    await new Promise((yes, no) => {
      child.stdout.once('data', yes);
      child.once('exit', () => no(new Error('the site did not start')));
    });
    const get = f => fetch(`http://127.0.0.1:${port}/${f}`);
    const home = await get('');
    assert.equal(home.status, 200);
    assert.match(await home.text(), /<title>Huddl/);
    assert.equal((await get('shots/app.webp')).headers.get('content-type'), 'image/webp');
    for (const f of ['..%2Fpackage.json', 'tools/live.mjs', 'FACTS.md']) assert.equal((await get(f)).status, 404, f);
  } finally {
    child.kill();
  }
});
