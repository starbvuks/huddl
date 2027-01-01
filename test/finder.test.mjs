// Finding a project wherever it lies, and looking through the folders of a computer.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { before, after, describe, test } from 'node:test';
import { Finder, pasted } from '../src/app/finder.mjs';
import { likeness, rank, slips, spoken, twins, words } from '../src/find/rank.mjs';
import { drives, readme, walk } from '../src/find/walk.mjs';
import { startOwn } from '../src/platform.mjs';

let home = '';
const put = (p, text = '') => {
  const at = path.join(home, p);
  mkdirSync(path.dirname(at), { recursive: true });
  writeFileSync(at, text);
};
const git = (p, url) => {
  put(`${p}/.git/HEAD`, 'ref: refs/heads/main');
  if (url) put(`${p}/.git/config`, `[remote "origin"]\n\turl = ${url}\n`);
};
const look = async (from = [home], o = {}) => {
  const got = { projects: [], folders: [] };
  const end = await walk({
    from,
    tell: x => {
      got.projects.push(...x.projects);
      got.folders.push(...x.folders);
    },
    ...o,
  });
  const all = got.projects.map(p => ({ ...p, name: path.basename(p.path), project: true }));
  return { end, ...got, all: [...all, ...got.folders.map(p => ({ path: p, name: path.basename(p), project: false }))] };
};
before(() => {
  home = realpathSync(mkdtempSync(path.join(tmpdir(), 'huddl-find-')));
  put(
    'Desktop/My Shop/package.json',
    '{"name":"shop","description":"Orders and invoices","dependencies":{"next":"1","react":"1"}}',
  );
  put('Desktop/My Shop/node_modules/left/package.json', '{}');
  put('source/repos/InvoiceTool/InvoiceTool.sln');
  put('source/repos/InvoiceTool/README.md', '[![x](y)](z)\n# InvoiceTool\nMakes PDFs from a spreadsheet.\n');
  git('dev/weather-bot', 'https://me:hidden-word@github.com/me/stormy.git');
  put('dev/weather-bot/requirements.txt');
  git('dev/mono');
  put('dev/mono/apps/web/package.json', '{"dependencies":{"vue":"1"}}');
  // Somebody keeps a package.json in the folder above all their projects.
  put('all/package.json', '{}');
  git('all/work/clients/bakery');
  put('Documents/Taxes 2025/a.txt');
  put('AppData/Local/thing/package.json', '{}');
  put('go/pkg/mod/lib/go.mod');
});
after(() => rmSync(home, { recursive: true, force: true }));

describe('what lies where', () => {
  test('on a whole drive, what programs brought along is not a project', async () => {
    const d = path.join(home, 'Desktop', 'drive');
    put('Desktop/drive/tools/nginx/html/index.html');
    put('Desktop/drive/tools/zstd/zstd.sln');
    git('Desktop/drive/tools/own');
    put('Desktop/drive/julia-1.10/base/x.csproj');
    put('Desktop/drive/stuff/index.html');
    put('Desktop/drive/work/client/package.json', '{}');
    const names = got => got.projects.map(p => path.basename(p.path)).sort();
    assert.deepEqual(names(await look([d], { drives: [d] })), ['client', 'own']);
    assert.ok(names(await look([d])).includes('html'));
    rmSync(d, { recursive: true, force: true });
  });
  test('projects of every kind are found, and nothing that programs keep for themselves', async () => {
    const { projects, folders, end } = await look(),
      by = Object.fromEntries(projects.map(p => [path.relative(home, p.path).replaceAll('\\', '/'), p]));
    assert.ok(end.whole);
    assert.deepEqual(Object.keys(by).sort(), [
      'Desktop/My Shop',
      'all',
      'all/work/clients/bakery',
      'dev/mono',
      'dev/mono/apps/web',
      'dev/weather-bot',
      'source/repos/InvoiceTool',
    ]);
    assert.equal(by['Desktop/My Shop'].kind, 'Next.js');
    assert.equal(by['source/repos/InvoiceTool'].kind, '.NET');
    assert.equal(by['source/repos/InvoiceTool'].about, 'Makes PDFs from a spreadsheet.');
    assert.equal(by['dev/weather-bot'].repo, 'stormy');
    assert.equal(by['dev/mono/apps/web'].in, path.join(home, 'dev/mono'));
    assert.equal(by['all/work/clients/bakery'].in, undefined);
    assert.ok(folders.includes(path.join(home, 'Documents', 'Taxes 2025')));
    assert.ok(!JSON.stringify(projects).includes('hidden-word'), 'a password in an address is never kept');
  });
  test('the hidden links of a PC into AppData are not followed, a link to a folder elsewhere is', async () => {
    const other = realpathSync(mkdtempSync(path.join(tmpdir(), 'huddl-find-link-')));
    try {
      for (const d of ['home', 'AppData/Local/Programs/thing', 'far/Kite'])
        mkdirSync(path.join(other, d), { recursive: true });
      for (const d of ['AppData/Local/Programs/thing', 'far/Kite'])
        writeFileSync(path.join(other, d, 'package.json'), '{}');
      symlinkSync(path.join(other, 'AppData/Local'), path.join(other, 'home/Local Settings'), 'junction');
      symlinkSync(path.join(other, 'far'), path.join(other, 'home/far'), 'junction');
      const got = [];
      await walk({
        from: [path.join(other, 'home')],
        tell: f => got.push(...f.projects.map(p => path.basename(p.path))),
      });
      assert.deepEqual(got, ['Kite']);
    } finally {
      rmSync(other, { recursive: true, force: true });
    }
  });
  test('it stops at its limit and says so', async () => {
    assert.equal((await look([home], { most: 3 })).end.whole, false);
  });
  test('a README is read past its badges and the name', () => {
    assert.equal(
      readme('# Shop\n\n<p align="center"><img src=x></p>\n\nSells **shoes** in [Riga](x).', 'shop'),
      'Sells shoes in Riga.',
    );
    assert.equal(readme('# Shop\n', 'shop'), '');
  });
  test('the drives of a PC', { skip: process.platform !== 'win32' }, async () => {
    assert.ok((await drives()).own.includes('C:\\'));
  });
});

describe('what somebody means', () => {
  const first = async q => rank((await look()).all, q, { home })[0]?.name;
  test('names, however they are typed', async () => {
    for (const [q, name] of [
      ['shop', 'My Shop'],
      ['myshop', 'My Shop'],
      ['my shp', 'My Shop'],
      ['invoice tool', 'InvoiceTool'],
      ['invocie', 'InvoiceTool'],
      ['weatherbot', 'weather-bot'],
      ['bot weather', 'weather-bot'],
      ['stormy', 'weather-bot'],
      ['clients bakery', 'bakery'],
      ['taxes', 'Taxes 2025'],
      ['spreadsheet', 'InvoiceTool'],
      ['vue', 'web'],
    ])
      assert.equal(await first(q), name, q);
    assert.equal(await first('zzzzqq'), undefined);
  });
  test('words and slips', () => {
    assert.deepEqual(words('blue-MoonStone_iOSApp2'), ['blue', 'moon', 'stone', 'i', 'os', 'app2']);
    assert.equal(slips('notebook', 'notebok'), 1);
    assert.equal(slips('ab', 'ba'), 1);
    assert.equal(slips('short', 'something'), 3);
    assert.equal(likeness(['shop'], 'Shop'), 100);
  });
  test('what the user works on comes first, and a second copy of a project after it', () => {
    const day = 864e5,
      now = Date.now(),
      a = { path: '/a/shop', name: 'shop', project: true, origin: 'me/shop', times: 3, used: now - day },
      b = { path: '/b/shop-old', name: 'shop-old', project: true, origin: 'me/shop', when: now },
      c = { path: '/c/other', name: 'other', project: true, when: now - 90 * day };
    const l = twins([b, c, a], now);
    assert.equal(b.of, '/a/shop');
    assert.deepEqual(
      rank(l, '', { now }).map(p => p.name),
      ['shop', 'other'],
    );
    assert.deepEqual(
      rank(l, 'shop', { now }).map(p => p.name),
      ['shop', 'shop-old'],
    );
  });
  test('a message that names a project', () => {
    const p = (name, more = {}) => ({ path: `/x/${name}`, name, project: true, ...more }),
      l = [p('weather-bot'), p('app', { times: 2 }), p('mono'), p('Rainbook', { times: 1 })];
    assert.deepEqual(
      spoken(l, 'Fix the weather bot please').map(x => x.name),
      ['weather-bot'],
    );
    assert.deepEqual(
      spoken(l, 'the app of rainbook is slow').map(x => x.name),
      ['Rainbook'],
    );
    assert.deepEqual(spoken(l, 'a mono sound'), []);
  });
  test('a path as people paste it', () => {
    assert.equal(pasted(' "C:\\Users\\Me\\My Shop" '), 'C:\\Users\\Me\\My Shop');
    if (process.platform !== 'win32') assert.equal(pasted('file:///a/My%20Shop'), '/a/My Shop');
  });
});

describe('looking around', () => {
  const made = (begin = undefined) =>
    new Finder({
      data: home,
      threads: new Map([
        [
          '1',
          {
            meta: {
              title: 'Rain alarm',
              folder: path.join(home, 'dev/weather-bot'),
              created: new Date().toISOString(),
            },
            messages: [],
          },
        ],
      ]),
      begin: begin ?? (() => startOwn('-e')),
    });
  test('a project made since the last look is there before all of it has been looked through again', async () => {
    let turn = 0;
    const say = (names, stay) =>
        `console.log(${JSON.stringify(JSON.stringify({ projects: names.map(n => ({ path: path.join(home, n), when: 1, sure: true })) }))});setTimeout(() => {}, ${stay})`,
      f = made((_file, _args) => startOwn('-e', [turn++ ? say(['Brand New'], 4000) : say(['Old One'], 0)])),
      has = async name => (await f.search(name)).rows.some(r => r.name === name);
    await f.look(0);
    assert.ok(await has('Old One'));
    assert.ok(!(await has('Brand New')));
    f.look(0);
    for (let i = 0; i < 60 && !(await has('Brand New')); i++) await new Promise(r => setTimeout(r, 50));
    const got = await f.search('Brand New');
    assert.ok(got.looking && got.rows[0].name === 'Brand New');
    assert.ok(await has('Old One'), 'what was known stays');
  });
  test('a project made while it was already looking is looked for once more, and only once', async () => {
    let turn = 0;
    const say = (names, stay) =>
        `console.log(${JSON.stringify(JSON.stringify({ projects: names.map(n => ({ path: path.join(home, n), when: 1, sure: true })) }))});setTimeout(() => {}, ${stay})`,
      f = made(() => startOwn('-e', [turn++ ? say(['Old One', 'Late One'], 0) : say(['Old One'], 300)]));
    const going = f.look(0);
    await new Promise(r => setTimeout(r, 5));
    assert.ok((await f.search('late one')).looking);
    await going;
    let got = { looking: true, rows: [] };
    for (let i = 0; i < 100 && got.looking; i++) {
      got = await f.search('late one');
      await new Promise(r => setTimeout(r, 30));
    }
    assert.equal(got.rows[0]?.name, 'Late One');
    for (let i = 0; i < 5; i++) await f.search('nothing like it');
    assert.equal(turn, 3, 'one more for words nothing fits, however often the page asks');
    await f.look(0);
    rmSync(path.join(home, 'places.json'), { force: true });
  });
  test('a folder, what is in it, and the way back', async () => {
    const f = made(),
      d = await f.browse(path.join(home, 'dev'));
    assert.deepEqual(
      d.rows.map(r => r.name),
      ['mono', 'weather-bot'],
    );
    assert.equal(d.rows[1].project, true, 'a folder a thread works in is known');
    assert.ok(d.can);
    assert.equal(d.crumbs.at(-1).name, 'dev');
    assert.ok(d.places.some(p => p.name === 'Home'));
    await assert.rejects(f.browse(path.join(home, 'nothing')), /There is no folder/);
  });
  test('a typed path goes on by itself, and a file stands for its folder', async () => {
    const f = made(),
      names = async q => (await f.search(q)).rows.map(r => r.name);
    assert.deepEqual(
      await names(path.join(home, 'D')),
      process.platform === 'linux' ? ['Desktop', 'Documents'] : ['Desktop', 'dev', 'Documents'],
    );
    assert.deepEqual(await names(path.join(home, 'dev') + path.sep), ['dev', 'mono', 'weather-bot']);
    assert.deepEqual(await names(`"${path.join(home, 'Desktop', 'My Shop', 'package.json')}"`), ['My Shop']);
  });
  test('the name of a thread finds its folder', async () => {
    assert.equal((await made().search('rain alarm')).rows[0]?.name, 'weather-bot');
  });
  test('a new folder, but never one outside or with a name that cannot be', async () => {
    const f = made(),
      { path: at } = await f.make(home, 'Fresh start');
    assert.match(at, /Fresh start$/);
    for (const bad of ['', '..', 'a/b', 'a\\b', 'what?', 'dot.'])
      await assert.rejects(f.make(home, bad), /cannot be called/);
    await assert.rejects(f.make(home, 'Fresh start'), /there already/);
  });
  test('what was found is kept for the next start, and a search that cannot start changes nothing', async () => {
    const one = JSON.stringify({
        projects: [{ path: path.join(home, 'dev/mono'), kind: 'Go', when: 1, sure: true }],
        folders: [],
      }),
      say = path.join(home, 'say.mjs');
    writeFileSync(say, `console.log(${JSON.stringify(one)})`);
    const f = made(() => startOwn(say));
    await f.ready;
    await f.look(true);
    assert.equal(JSON.parse(readFileSync(path.join(home, 'places.json'), 'utf8')).projects.length, 1);
    const later = made(() => startOwn(path.join(home, 'not-there.mjs')));
    await later.ready;
    await later.look(true);
    assert.equal((await later.search('mono')).rows[0]?.kind, 'Go');
  });
  test('the search is a program of its own that answers line by line', () => {
    const out = execFileSync(
      process.execPath,
      [path.resolve('src/find/walk.mjs'), JSON.stringify({ known: [path.join(home, 'dev/mono')], ms: 1 })],
      {
        env: { ...process.env, HOME: home, USERPROFILE: home, APPDATA: path.join(home, 'AppData') },
        encoding: 'utf8',
      },
    );
    const l = out
      .trim()
      .split('\n')
      .map(x => JSON.parse(x));
    assert.ok(l.some(x => x.projects?.some(p => p.path === path.join(home, 'dev/mono'))));
    assert.ok(l.at(-1).end);
  });
});

test('hundreds of projects arrive whole, also when whoever reads is slow', async t => {
  const many = realpathSync(mkdtempSync(path.join(tmpdir(), 'many-')));
  t.after(() => rmSync(many, { recursive: true, force: true }));
  for (let i = 0; i < 900; i++) {
    const at = path.join(many, 'code', `project-with-a-long-name-${i}`);
    mkdirSync(at, { recursive: true });
    writeFileSync(path.join(at, 'package.json'), '{}');
  }
  const c = spawn(process.execPath, ['src/find/walk.mjs', '{"known":[],"ms":30000}'], {
    env: { ...process.env, HOME: many, USERPROFILE: many },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  let text = '';
  c.stdout.setEncoding('utf8').on('data', d => {
    text += d;
  });
  c.stdout.pause();
  setTimeout(() => c.stdout.resume(), 1200);
  await new Promise(done => c.once('close', done));
  const paths = text
    .trim()
    .split('\n')
    .flatMap(l => JSON.parse(l).projects ?? [])
    .filter(x => x.path.startsWith(many));
  assert.equal(paths.length, 900);
});
