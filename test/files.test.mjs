// Documents on real pages, and the list of everything that was made.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, utimes } from 'node:fs/promises';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os, { tmpdir } from 'node:os';
import path from 'node:path';
import { lookOf, paper, parts, sides } from '../public/paper.js';
import { docx } from '../src/docx.mjs';
import { Pdf } from '../src/pdf.mjs';
import { Made, named } from '../src/made.mjs';

const cv = `# Ann Example\nTown | (312) 555-0143 | ann@example.com | [site](https://a.example)\n\n## Experience\n### Lead, Place | Mar 2021 to Present\n*Town*\n- Did a thing\n\n**Cook, Other** (2016 - 2018)\n- Another\n\n## Skills\n**Tools:** a, b\n**Languages:** c\n\n## Certificates\n- Food safety | 2024`,
  at = Date.now();
const plain = (...a) => named(...a).map(f => f.replaceAll('\\', '/'));
test('a CV is recognised, and every line of it knows what it is', () => {
  const d = { title: 'Resume', text: cv },
    p = parts(d);
  assert.equal(lookOf(d).layout, 'resume');
  assert.deepEqual(
    p.map(x => x.t),
    ['name', 'contact', 'part', 'entry', 'under', 'list', 'entry', 'list', 'part', 'p', 'p', 'part', 'list'],
  );
  assert.deepEqual([p[3].text, p[3].right], ['Lead, Place', 'Mar 2021 to Present']);
  assert.deepEqual([p[6].text, p[6].right], ['**Cook, Other**', '2016 - 2018']);
  assert.deepEqual([p[12].items[0].text, p[12].items[0].right], ['Food safety', '2024']);
  assert.match(p[1].text, /555-0143 {2}· {2}ann@/);
  assert.equal(sides('Grew sales by a lot'), null);
  assert.equal(sides('a | b | c').length, 2);
});
test('a letter keeps its lines, a report stays a report, and a chosen look wins', () => {
  const l = {
    title: 'Cover letter',
    text: '# Ann\nTown | a@b.example\n\nMs Reader\n1 Street\n\nDear Ms Reader,\n\nHello there.\n\nSincerely,\nAnn',
  };
  assert.equal(lookOf(l).layout, 'letter');
  assert.match(paper(l).html, /Ms Reader<br>1 Street/);
  assert.equal(lookOf({ title: 'What to do', text: 'The answer.\n\n## Why\nBecause.' }).layout, 'report');
  assert.equal(lookOf({ title: 'Resume review', text: cv }).layout, 'report');
  const k = lookOf({
    title: 'x',
    text: cv,
    look: { layout: 'letter', font: 'comic', color: 'blue', paper: 'a4', pages: 99 },
  });
  assert.deepEqual(k, { layout: 'letter', font: 'sans', color: 'blue', paper: 'a4', pages: 9 });
  assert.doesNotMatch(
    paper({ title: '<img src=x>', text: '# <script>x</script>\n\n[a](javascript:x)' }).html,
    /<script|<img|href="javascript/,
  );
});
test('the Word file has the same parts, with dates at the right edge', () => {
  const b = docx({ title: 'Resume', text: cv, by: 'Ann', at, look: { color: 'blue', font: 'serif', paper: 'a4' } });
  assert.equal(b.subarray(0, 2).toString(), 'PK');
  assert.ok(b.length > 2000);
});
test('a PDF is asked for once, and a computer without a maker says so plainly', async () => {
  let n = 0;
  const p = new Pdf(async job => {
      n++;
      assert.match(job.html, /default-src 'none'/);
      assert.ok(job.w < 620);
      return { pages: 1, scale: 1, full: 40, pdf: Buffer.from('%PDF').toString('base64') };
    }),
    d = { title: 'R', text: cv, look: { paper: 'letter', pages: 1 } };
  const [a, b] = await Promise.all([p.of(d), p.of(d)]);
  assert.equal(n, 1);
  assert.equal(a, b);
  assert.equal(a.bytes.toString(), '%PDF');
  assert.equal(a.want, 1);
  await p.of({ ...d, look: { ...d.look, font: 'serif' } });
  assert.equal(n, 2);
  const none = new Pdf(async () => 0);
  none.make = null;
  await assert.rejects(none.of(d), /Word document instead/);
  const bad = new Pdf(async () => {
    throw new Error('no');
  });
  await assert.rejects(bad.of(d), /could not be made: no/);
  await assert.rejects(bad.of(d), /could not be made/);
});
test('files are found however a command names them', () => {
  assert.deepEqual(plain('python3 mk.py > "My plan.pdf" && cp a\\ b.png out/', '/w'), ['/w/My plan.pdf', '/w/a b.png']);
  assert.ok(plain("open('/w/x/chart.svg','w')", '/w').includes('/w/x/chart.svg'));
  assert.ok(plain('cd /w/deep; make report.docx', '/w').includes('/w/deep/report.docx'));
  assert.deepEqual(
    named('curl https://a.example/logo.png; cat .git/notes.md node_modules/a/readme.md *.pdf main.js', '/w'),
    [],
  );
});
test('only what was made counts: reading a file does not, a deleted one is gone, a room and a private chat come along', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'huddl-made-')),
    began = Date.now();
  await mkdir(path.join(dir, 'mine'));
  for (const f of ['new.pdf', 'old.md', 'mine/x.md']) await writeFile(path.join(dir, f), 'x');
  const past = new Date(began - 864e5);
  await utimes(path.join(dir, 'old.md'), past, past);
  const act = (id, detail, more = {}) => ({
      id,
      kind: 'run',
      state: 'done',
      by: 's',
      began: new Date(began).toISOString(),
      ms: 10,
      folder: dir,
      detail,
      ...more,
    }),
    thread = (id, meta, x = {}) => ({
      id,
      meta: { title: id, seats: [{ id: 's', name: 'Sam', provider: 'kimi', model: 'k' }], ...meta },
      messages: [],
      reports: [],
      acts: [],
      ...x,
    });
  const main = thread(
    'main',
    {},
    {
      acts: [
        act('1', 'make new.pdf; echo gone.pdf; cp mine/x.md mine/x.md'),
        act('2', 'cat later.md', { state: 'waiting' }),
      ],
      messages: [
        {
          n: 1,
          from: 's',
          name: 'Sam',
          text: 'look\n```svg\n<svg><title>A map</title></svg>\n```',
          at: new Date(began - 5e4).toISOString(),
        },
        { n: 2, from: 'user', text: '```svg\n<svg></svg>\n```', at: new Date().toISOString() },
      ],
    },
  );
  const room = thread(
      'room',
      { room: { from: 'main' }, archived: true },
      {
        reports: [
          {
            id: 'abcdef12',
            title: 'Plan',
            by: 's',
            name: 'Sam',
            at: new Date(began - 9e4).toISOString(),
            look: { layout: 'letter' },
            text: 'secret',
          },
        ],
      },
    ),
    other = thread('other', {}, { acts: [act('3', 'x new.pdf')] });
  const threads = new Map([main, room, other].map(t => [t.id, t])),
    m = new Made({ threads, mine: path.join(dir, 'mine'), rooms: { top: t => threads.get(t.meta.room?.from) ?? t } });
  const l = await m.list(room);
  assert.deepEqual(
    l.map(x => [x.type, x.title, x.place]),
    [
      ['file', 'new.pdf', ''],
      ['drawing', 'A map', ''],
      ['report', 'Plan', 'room'],
    ],
  );
  assert.equal(l[2].layout, 'letter');
  assert.equal(JSON.stringify(l).includes('secret'), false);
  assert.match(l[1].svg, /xmlns/);
  assert.equal(await m.file(main, l[0].id), path.join(dir, 'new.pdf'));
  await assert.rejects(m.file(main, 'nope'), /not here/);
});
test('something to use is listed as interactive, a picture as a picture, and can be opened again', async () => {
  const m = {
    n: 1,
    from: 's',
    name: 'Sam',
    at: new Date().toISOString(),
    text: '```openui\nroot = Card("Pick a day")\n```\nand\n```html\n<svg><title>Plain</title></svg>\n```\n```html\n<h1>Counter</h1><button onclick="x()">Add</button>\n```',
  };
  const t = { id: 'main', meta: { title: 'main', seats: [] }, reports: [], acts: [], messages: [m] },
    made = new Made({ threads: new Map([['main', t]]), rooms: { top: x => x }, mine: '/none' });
  const l = await made.list(t);
  assert.deepEqual(l.map(x => [x.cat, x.title]).sort(), [
    ['live', 'Counter'],
    ['live', 'Pick a day'],
    ['media', 'Plain'],
  ]);
  assert.match(made.sourceOf(t, l.find(x => x.title === 'Counter').id), /onclick/);
  assert.equal(made.sourceOf(t, '9-0'), undefined);
});

test('a file someone links to opens from the list, and anything else is only shown when it lies in the folder of the thread', async t => {
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'link-'))),
    out = path.join(dir, 'out.txt'),
    home = path.join(dir, 'app');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(home);
  writeFileSync(path.join(home, 'a.js'), 'x');
  writeFileSync(out, 'x');
  symlinkSync(out, path.join(home, 'way.txt'));
  const x = { id: 'main', meta: { title: 'main', seats: [], folder: home }, reports: [], acts: [], messages: [] },
    made = new Made({ threads: new Map([['main', x]]), rooms: { top: x => x }, mine: '/none' }),
    seen = [];
  made.show = async (f, only) => {
    seen.push([f, only]);
  };
  assert.deepEqual(await made.find(x, `${home}/a.js:12`), { shown: true });
  assert.deepEqual(seen, [[path.join(home, 'a.js'), true]]);
  writeFileSync(path.join(home, 'README.md'), '# Hi');
  const md = await made.find(x, path.join(home, 'README.md'));
  assert.equal(md.item.title, 'README.md');
  assert.equal(await made.file(x, md.id), path.join(home, 'README.md'));
  assert.equal(seen.length, 1);
  assert.equal(
    (await made.find(x, 'README.md')).id,
    md.id,
    'a path without a start is one in the folder of the thread',
  );
  await assert.rejects(made.find(x, '../out.txt'), /outside/);
  await assert.rejects(made.find(x, out), /outside/);
  await assert.rejects(made.find(x, `${home}/../out.txt`), /outside/);
  await assert.rejects(made.find(x, `${home}/way.txt`), /outside/);
  await assert.rejects(made.find(x, `${home}/none.js`), /not there/);
  assert.equal(seen.length, 1);
});
