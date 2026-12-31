// Being light: what goes over the line, and what the page and the server do when nothing happens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Lines } from '../src/lines.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms));
// A page's end of the line, with the page's own code.
class Source {
  constructor() {
    Source.last = this;
    this.f = new Map();
  }
  addEventListener(t, f) {
    this.f.set(t, f);
  }
  close() {
    this.closed = true;
  }
}
globalThis.EventSource = Source;
globalThis.document = Object.assign(new EventTarget(), { hidden: false });
const { Line } = await import('../public/line.js');
const socket = () =>
  Object.assign(new EventEmitter(), {
    text: '',
    writableNeedDrain: false,
    write(d) {
      this.text += d;
    },
  });
const events = text =>
  text
    .split('\n\n')
    .map(x => [x.match(/^event: (.*)$/m)?.[1], x.match(/^data: (.*)$/m)?.[1]])
    .filter(([t]) => t);
const page = () => {
  const l = new Line(),
    got = [];
  for (const t of ['seat', 'act']) l.addEventListener(t, e => got.push([t, e.data]));
  let at = 0;
  return {
    l,
    got,
    read(res) {
      for (const [type, data] of events(res.text.slice(at))) Source.last.f.get(type)?.({ type, data });
      at = res.text.length;
    },
  };
};
const seat = (live, more = {}) => ({ thread: 't', id: 'ann', state: 'thinking', live, ...more });

test('of a long text only the new part goes out, and the page has all of it', async () => {
  const lines = new Lines(5),
    res = socket(),
    p = page();
  lines.add(res, true);
  let text = 'Hello 👋 ';
  for (let i = 0; i < 40; i++) {
    text += `word ${i} `;
    lines.send('seat', seat(text));
    await wait(7);
    p.read(res);
    assert.equal(p.got.at(-1)[1].live, text);
  }
  assert.ok(res.text.length < text.length * 14, `${res.text.length} for ${text.length}`);
  // Cut in the middle of a sign, written anew, and over.
  for (const live of ['👋'.slice(0, 1), '👋', 'Something else', '', null, 'Again']) {
    lines.send('seat', seat(live));
    await wait(7);
    p.read(res);
    assert.equal(p.got.at(-1)[1].live, live);
    assert.equal(p.got.at(-1)[1].more, undefined);
  }
});

test('a page nobody sees gets no words, but everything else, and the newest when somebody looks', async () => {
  const lines = new Lines(5),
    res = socket();
  lines.add(res, true);
  lines.seen('1', false);
  const before = res.text.length;
  for (let i = 0; i < 30; i++) lines.send('seat', seat('x'.repeat(i + 1)));
  await wait(20);
  assert.equal(res.text.length, before);
  lines.send('act', { thread: 't', act: { state: 'waiting' } });
  assert.deepEqual(
    events(res.text.slice(before)).map(e => e[0]),
    ['act'],
  );
  lines.seen('1', true);
  const last = events(res.text).at(-1);
  assert.equal(last[0], 'seat');
  assert.equal(JSON.parse(last[1]).live, 'x'.repeat(30));
  assert.equal(lines.seen('9', true), false);
});

test('a page that cannot keep up is not written to until it can', async () => {
  const lines = new Lines(5),
    res = socket();
  lines.add(res, true);
  res.writableNeedDrain = true;
  const before = res.text.length;
  for (let i = 0; i < 30; i++) lines.send('seat', seat('x'.repeat(i + 1)));
  await wait(20);
  assert.equal(res.text.length, before);
  res.writableNeedDrain = false;
  res.emit('drain');
  assert.equal(events(res.text.slice(before)).length, 1);
  res.emit('close');
  assert.equal(lines.size, 0);
});

test('a page from before an update gets every text whole', () => {
  const lines = new Lines(1000),
    res = socket();
  lines.add(res, false);
  for (const text of ['One', 'One two']) {
    lines.send('seat', seat(text));
    lines.send('act', { thread: 't', act: {} });
  }
  clearTimeout(lines.timer);
  assert.deepEqual(
    events(res.text)
      .filter(([k]) => k === 'seat')
      .map(([, d]) => JSON.parse(d).live),
    ['One', 'One two'],
  );
});

test('words come before what came after them', () => {
  const lines = new Lines(1000),
    res = socket();
  lines.add(res, true);
  lines.send('seat', seat('One'));
  lines.send('act', { thread: 't', act: {} });
  clearTimeout(lines.timer);
  assert.deepEqual(
    events(res.text).map(e => e[0]),
    ['hello', 'seat', 'act'],
  );
});

test('a page that misses a part takes a new line, and tells the server when it is hidden', async t => {
  const own = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = own;
  });
  globalThis.document = Object.assign(new EventTarget(), { hidden: false });
  const l = new Line(),
    old = Source.last,
    asked = [];
  globalThis.fetch = async (at, o) => asked.push([at, JSON.parse(o.body)]);
  l.addEventListener('seat', () => assert.fail('half a text was shown'));
  old.f.get('hello')({ type: 'hello', data: '{"line":"7"}' });
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(asked, [
    ['/api/line', { id: '7', seen: false }],
    ['/api/line', { id: '7', seen: true }],
  ]);
  old.f.get('seat')({ type: 'seat', data: '{"thread":"t","id":"ann","from":9,"more":"x"}' });
  assert.ok(old.closed);
  assert.notEqual(Source.last, old);
  assert.ok(Source.last.f.has('seat'));
});

/* ---------- budgets: what it may cost. Each limit is two to four times what was measured (bench/README.md), so it catches a new habit, not a busy computer. ---------- */
const { serve } = await import('../bench/rig.mjs'),
  { TEAM } = await import('../bench/seed.mjs'),
  here = path.join(import.meta.dirname, '..');
const listen = async s => {
  const r = await fetch(`${s.url}/events?parts`, { headers: { 'sec-fetch-site': 'same-origin' } }),
    got = { text: '' };
  (async () => {
    for await (const d of r.body.pipeThrough(new TextDecoderStream())) got.text += d;
  })().catch(() => {});
  for (let i = 0; i < 100 && !got.text.includes('"line"'); i++) await wait(20);
  got.id = got.text.match(/"line":"(\d+)"/)[1];
  return got;
};

test('starting, resting and five at work stay within their budgets', async t => {
  const s = await serve(here);
  t.after(() => s.close());
  const up = await s.told();
  assert.ok(up.cpu < 900, `starting with 50 threads took ${up.cpu.toFixed(0)} ms of processor time`);
  await wait(1500);
  // Another program on the same computer can make one look too long, never three in a row.
  let rest = Infinity,
    b;
  for (let i = 0; i < 3 && rest >= 20; i++) {
    const a = await s.told();
    await wait(4000);
    b = await s.told();
    rest = Math.min(rest, b.cpu - a.cpu);
  }
  assert.ok(rest < 20, `at rest it worked ${rest.toFixed(0)} ms in 4 seconds`);

  const one = await listen(s),
    two = await listen(s);
  await s.post('/api/line', { id: two.id, seen: false });
  await s.post(`/api/threads/${TEAM}/say`, { text: '@everyone Say how you would make the page' });
  await wait(4000);
  const c = await s.told(),
    all = events(one.text),
    words = all.filter(([k]) => k === 'seat'),
    size = l => l.reduce((n, [, d]) => n + d.length, 0) / l.length;
  assert.ok(words.length > 60, `only ${words.length} times words`);
  assert.ok(size(words) < 450, `${size(words).toFixed(0)} letters each time somebody writes a few`);
  assert.ok(size(all) < 550, `${size(all).toFixed(0)} letters for each event`);
  assert.ok(c.cpu - b.cpu < 400, `five at work took ${(c.cpu - b.cpu).toFixed(0)} ms in 4 seconds`);
  assert.equal(events(two.text).filter(([k]) => k === 'seat').length, 0, 'words went to a page nobody sees');
  assert.ok(events(two.text).some(([k]) => k === 'message'));
  assert.equal((await s.post('/api/line', { id: two.id, seen: true })).status, 204);
  for (let i = 0; i < 50 && !two.text.includes('event: seat'); i++) await wait(20);
  const back = events(two.text).filter(([k]) => k === 'seat');
  assert.ok(
    back.length >= 5 && JSON.parse(back[0][1]).live.length > 200,
    'the whole text comes when somebody looks again',
  );
});

test('the page does not grow unnoticed, and nothing holds a layer or draws for nobody', async () => {
  const pub = path.join(here, 'public'),
    read = f => readFile(path.join(pub, f), 'utf8'),
    html = await read('index.html'),
    sum = { js: 0, css: 0 },
    seen = new Set(),
    walk = async f => {
      if (seen.has(f) || f.startsWith('vendor/')) return;
      seen.add(f);
      const s = await read(f);
      sum[f.endsWith('.css') ? 'css' : 'js'] += Buffer.byteLength(s);
      if (f.endsWith('.js'))
        for (const [, x] of s.matchAll(/(?:^|\n)(?:import|export)[^'";]*?['"]\.\/([\w./-]+)['"]/g)) await walk(x);
      else
        assert.doesNotMatch(s, /animation:[^;}]*\b(both|forwards)\b/, `${f}: an entrance that holds on keeps a layer`);
    };
  for (const [, x] of html.matchAll(/(?:src|href)="\/([\w./-]+\.(?:js|css))"/g)) await walk(x);
  assert.ok(seen.size > 30, `only ${seen.size} files`);
  assert.ok(!seen.has('spend.js') && !seen.has('spend.css'), 'the Usage page comes when it is opened');
  // Read from this computer, so it is reading and compiling that counts, not the way here.
  assert.ok(sum.js < 1_250_000, `the page reads ${sum.js} bytes of script before it shows`);
  assert.ok(sum.css < 330_000, `and ${sum.css} bytes of style`);
  assert.doesNotMatch(await readFile(path.join(here, 'windows/main.cjs'), 'utf8'), /backgroundThrottling: false/);
});
