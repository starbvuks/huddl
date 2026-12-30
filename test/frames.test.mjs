// The canvas fills itself: what counts as one thing, what may never appear, what is kept, and a comment that reaches whoever makes it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { KEEP, MOST, alike, pagesIn, routeOf, same, sizeOf, theirs, titleOf } from '../src/frames.mjs';
import { soul } from '../src/rooms.mjs';
import { board, paint, wait, until } from './board.mjs';
import { placeOf } from '../public/place.js';

test('one page is one thing, however its address is written, and every width is its own', () => {
  for (const a of [
    'http://localhost:5173/menu',
    'http://127.0.0.1:5174/menu/',
    '/menu.html',
    '/menu/index.html?v=3',
    '/menu?t=1700000000',
  ])
    assert.equal(routeOf(a), '/menu', a);
  assert.equal(routeOf('/index.html'), '/');
  assert.equal(routeOf('/shop?page=2'), '/shop?page=2');
  assert.equal(routeOf('/#/cart'), '/#/cart');
  assert.equal(routeOf('/in?token=abc123&x=1'), '/in?x=1');
  assert.deepEqual([390, 834, 1280].map(sizeOf), ['phone', 'tablet', 'desktop']);
  assert.deepEqual(['/', '/book-a-table', '/posts/12'].map(titleOf), ['Home', 'Book a table', 'Posts 12']);
  const at = (key, w, route, title, file) => ({ auto: true, key, w, page: { route, title, file } }),
    l = [at('page  /site/menu desktop', 1280, '/site/menu', 'Bread', 'site/menu.html')];
  assert.equal(
    same(l, at('page  /menu desktop', 1280, '/menu', 'Bread')),
    l[0],
    'the file and the page served from its folder',
  );
  assert.equal(same(l, at('page  /menu desktop', 1280, '/menu', 'Other')), undefined);
  assert.equal(same(l, at('page  /menu phone', 390, '/menu', 'Bread')), undefined);
  const a = Buffer.alloc(3456, 100),
    b = Buffer.from(a);
  b[9] = 103;
  assert.ok(alike(a.toString('base64'), b.toString('base64')));
  b[9] = 190;
  assert.ok(!alike(a.toString('base64'), b.toString('base64')));
});
test('what a step opened is read from its words, with the widths it looked in', () => {
  const s = pagesIn(
    "await page.setViewportSize({ width: 390, height: 844 }); const at = 'http://localhost:5173'; for (const p of ['/', '/menu', '/tmp/x.png']) { await page.goto(at + p); } await page.setViewportSize({ width: 1440, height: 900 })",
  );
  assert.deepEqual(s.urls, ['http://localhost:5173/', 'http://localhost:5173/menu']);
  assert.deepEqual(s.widths, [390, 1440]);
  assert.deepEqual(pagesIn('  Local:   http://localhost:\x1b[1m5173\x1b[22m/').urls, ['http://localhost:5173/']);
  assert.deepEqual(
    pagesIn('chrome --headless --window-size=390,844 http://127.0.0.1:80801/ https://example.com').urls,
    [],
  );
});
test('a page goes up by itself, once, and gets newer versions when it changes', async t => {
  const h = await board(t);
  await h.step('ann', { kind: 'browser', detail: "await page.goto('http://localhost:5173/menu')" });
  assert.equal(h.up().length, 1);
  const s = h.up()[0];
  assert.equal(s.title, 'Menu');
  assert.equal(s.by, soul(h.main, h.main.seat('ann')));
  await h.step('ann', { kind: 'run', detail: 'curl -s http://127.0.0.1:5173/menu.html' });
  assert.equal(h.up().length, 1);
  assert.equal(h.up()[0].vers.length, 2);
  await writeFile(path.join(h.site, 'style.css'), 'b{}');
  await h.step('bob', { kind: 'file', path: path.join(h.site, 'style.css') });
  assert.equal(h.up()[0].vers.length, 3);
  assert.equal(h.up()[0].name, 'Bob', 'whoever changed it last makes it');
  h.shade = 77;
  await h.step('bob', { kind: 'browser', detail: "goto('http://localhost:5173/menu')" });
  const n = h.up()[0].rev;
  await h.step('bob', { kind: 'browser', detail: "goto('http://localhost:5173/menu')" });
  assert.equal(h.up()[0].rev, n, 'the same picture is no new version');
  delete h.shade;
  await h.step('ann', {
    kind: 'browser',
    detail: "setViewportSize({ width: 390 }); goto('http://localhost:5173/menu')",
  });
  assert.deepEqual(
    h
      .up()
      .map(s => sizeOf(s.w))
      .sort(),
    ['desktop', 'phone'],
  );
  h.sends = () => 'http://localhost:5173/menu';
  await h.step('ann', { kind: 'browser', detail: "goto('http://localhost:5173/old-menu')" });
  assert.equal(h.up().length, 2, 'sent on to a page that is there');
});
test('a page written in the folder goes up without anyone opening it, and taken down it stays down', async t => {
  const h = await board(t);
  await writeFile(path.join(h.site, 'visit.html'), '<!doctype html><title>Visit</title>');
  await h.step('ann', { kind: 'file', path: path.join(h.site, 'visit.html') });
  const s = h.up()[0];
  assert.equal(s.title, 'Visit');
  assert.match(h.shots[0].url, /\/site\/visit\.html$/);
  h.canvas.save(h.main, { ...s, gone: true });
  await h.step('ann', { kind: 'file', path: path.join(h.site, 'visit.html') });
  assert.equal(h.up().length, 0);
  assert.equal(h.main.sheets.length, 1);
});
test('nothing of the user goes up: other sites, other projects, their screen, and what comes from there', async t => {
  const h = await board(t),
    pic = async (name, shade) => {
      await writeFile(path.join(h.site, name), paint(shade));
      return path.join(h.site, name);
    };
  await h.step('ann', {
    kind: 'browser',
    detail: "goto('https://mail.google.com/'); goto('http://localhost:6000/'); goto('http://localhost:4999/')",
  });
  assert.equal(h.shots.length, 0, 'not even looked at');
  await pic('mail.png', 20);
  await h.step('ann', {
    kind: 'browser',
    detail: "goto('http://localhost:6000/'); page.screenshot({ path: 'mail.png' })",
  });
  await pic('screen.png', 40);
  await h.step('ann', { kind: 'run', detail: 'screencapture -x screen.png' });
  await pic('app.png', 60);
  await h.step('ann', { kind: 'mac', detail: 'get_window_state {"out":"app.png"}' });
  await pic('site.png', 80);
  await h.step('ann', { kind: 'run', detail: 'npx playwright screenshot https://bank.example site.png' });
  await writeFile(
    path.join(h.site, 'shoot.mjs'),
    "chromium.launchPersistentContext('/Users/x/Library/Application Support/Google/Chrome')",
  );
  await pic('own.png', 100);
  await h.step('ann', { kind: 'run', detail: 'node shoot.mjs own.png' });
  await pic('copy.png', 120);
  await h.step('ann', { kind: 'run', detail: 'sips -Z 200 screen.png --out copy.png' });
  assert.deepEqual(h.up(), []);
  await pic('again.png', 40);
  await h.step('ann', { kind: 'file', path: path.join(h.site, 'again.png') });
  assert.deepEqual(h.up(), [], 'the same picture under another name');
  await writeFile(path.join(h.base, 'other', 'me.png'), paint(140));
  await h.frames.handed(h.main, 'ann', path.join(h.base, 'other', 'me.png'));
  assert.deepEqual(h.up(), [], 'a file from elsewhere on the disk');
  const dm = h.open('dm', { title: 'x', folder: h.site, side: 'main', dm: 'ann', seats: h.main.meta.seats });
  await h.step('ann', { kind: 'browser', detail: "goto('http://localhost:5173/')" }, dm);
  assert.deepEqual(h.up(), [], 'a private chat');
  assert.ok(theirs({ kind: 'run', detail: 'curl -o a.jpg https://x.example/a.jpg' }));
  assert.ok(
    !theirs({
      kind: 'run',
      detail: 'echo \'<svg xmlns="http://www.w3.org/2000/svg">\' > a.svg; open http://localhost:3000',
    }),
  );
  await pic('hero.png', 160);
  await h.step('ann', { kind: 'run', detail: 'python3 draw.py hero.png' });
  assert.deepEqual(
    h.up().map(s => s.title),
    ['Hero'],
    'what they made does',
  );
  await h.frames.handed(h.main, 'bob', path.join(h.site, 'hero.png'));
  assert.equal(h.up().length, 1, 'handed over, it is still that one');
});
test('six versions at most, no more frames than fit, and nothing left behind', async t => {
  const h = await board(t),
    dir = path.join(h.data, 'canvas', 'main'),
    look = r => h.step('ann', { kind: 'browser', detail: `goto('http://localhost:5173${r}')` });
  for (let i = 0; i < KEEP + 3; i++) {
    await look('/');
    const s = h.up()[0];
    s.vers.at(-1).from = '2020-01-01T00:00:00.000Z';
  }
  const s = h.up()[0];
  assert.equal(s.vers.length, KEEP);
  assert.equal(s.vers.at(-1).rev, KEEP + 3);
  assert.equal((await readdir(dir)).length, KEEP * 2 + 1, 'a large and a small one of each');
  await look('/');
  await look('/');
  assert.equal(h.up()[0].vers.length, KEEP);
  assert.equal(h.up()[0].vers.at(-2).rev, KEEP + 3, 'one change after the other by the same hand is one version');
  assert.equal(h.up()[0].vers.at(-1).rev, KEEP + 5);
  assert.ok(await h.canvas.pic(h.main, s.id, h.up()[0].rev, true));
  assert.equal(await h.canvas.pic(h.main, s.id, 1, true), null);
  assert.equal(await h.frames.pic(h.main, '../../x', 1), null);
  h.canvas.move(h.main, s.id, 10, 20);
  for (let i = 0; i < MOST; i++) await look(`/p${i}`);
  assert.equal(h.up().length, MOST);
  assert.ok(
    h.up().some(x => x.id === s.id),
    'what the user placed is the last to go',
  );
  h.main.edit({ archived: true });
  await until(() => h.up().every(x => x.vers.length === 1));
  // The files follow a moment later, and on a busy machine it is a longer one.
  for (let i = 0; i < 100 && (await readdir(dir)).length !== MOST * 3; i++) await wait(30);
  assert.equal((await readdir(dir)).length, MOST * 3);
  await h.frames.sweep(new Map());
  assert.deepEqual(await readdir(path.join(h.data, 'canvas')), []);
});
test('a comment reaches whoever makes it, with the page and the spot, and shows what became of it', async t => {
  const h = await board(t);
  await h.step('ann', { kind: 'browser', detail: "goto('http://localhost:5173/menu')" });
  const s = h.up()[0];
  h.canvas.comment(h.main, s, { by: 'user', name: 'You', text: 'Larger prices', x: 80, y: 30 });
  await until(() => h.prompts.some(p => p.who === 'ann' && p.p.includes('Larger prices')));
  const said = h.prompts.find(p => p.who === 'ann').p;
  assert.match(said, /80% across, 30% down/);
  assert.match(said, /the page \/menu/);
  assert.match(said, /shows you the spot/);
  assert.ok(!h.prompts.some(p => p.who === 'bob' && p.p.includes('It is yours')));
  await h.step('bob', { kind: 'browser', detail: "goto('http://localhost:5173/menu')" });
  assert.equal(h.up()[0].notes[0].then, undefined, 'somebody else');
  await h.step('ann', { kind: 'browser', detail: "goto('http://localhost:5173/menu')" });
  assert.equal(h.up()[0].notes[0].then, h.up()[0].rev);
  const id = h.up()[0].notes[0].id;
  await h.canvas.tool(h.main, 'ann', { action: 'settle', id: s.id, comment: id, text: 'Prices are 24 px now' });
  const n = h.up()[0].notes[0];
  assert.ok(n.done);
  assert.equal(n.said, 'Prices are 24 px now');
  assert.equal(n.ended.name, 'Ann');
  await assert.rejects(
    h.canvas.tool(h.main, 'ann', { action: 'put', id: s.id, title: 'x', html: '<p>something long enough</p>' }),
    /follows the page/,
  );
  assert.ok(!h.canvas.brief(h.main).includes('Menu'), 'nobody has to read about what goes up by itself');
  const there = await h.canvas.tool(h.main, 'bob', { action: 'look', id: s.id });
  assert.equal(there.content[1].type, 'image');
  await h.canvas.tool(h.main, 'bob', { action: 'comment', id: s.id, text: 'The rows are uneven' });
  await until(() => h.prompts.some(p => p.who === 'ann' && p.p.includes('uneven')));
});
// What the helper reads off a page: a button that sits lower on the next version, or is not there any more.
const scan = (y, there = true) =>
  JSON.stringify({
    w: 1280,
    h: 1200,
    l: [
      { p: '>main1', k: 'main', t: '', b: [0, 0, 1280, 1200] },
      ...(there ? [{ p: '>main1>button1', k: 'button.go', t: 'Order now', b: [128, y, 256, 60] }] : []),
    ],
  });
test('a comment goes with what it is on, version after version, and says so when that is gone', async t => {
  const h = await board(t),
    menu = said => {
      h.said = said;
      return h.step('ann', { kind: 'browser', detail: "goto('http://localhost:5173/menu')" });
    };
  await menu(scan(120));
  const id = h.up()[0].id;
  await h.canvas.tool(h.main, 'bob', { action: 'comment', id, text: 'Too small', on: 'order now' });
  await h.canvas.anchored;
  const note = () => h.up()[0].notes[0];
  assert.deepEqual([note().x, note().y, note().on.t], [14.7, 12.5, 'Order now']);
  await until(() => h.prompts.some(p => p.who === 'ann' && /on "Order now" at 14.7% across/.test(p.p)));
  await menu(scan(720));
  assert.deepEqual(placeOf(note(), h.up()[0]), { x: 14.7, y: 62.5 });
  assert.deepEqual([note().x, note().y, note().rev], [14.7, 12.5, 1], 'where it was made stays written down');
  await menu(scan(0, false));
  assert.equal(placeOf(note(), h.up()[0]), null);
  const look = await h.canvas.tool(h.main, 'ann', { action: 'look', id });
  assert.match(look.content[0].text, /not on the newest version/);
  await menu(scan(300));
  assert.deepEqual(placeOf(note(), h.up()[0]), { x: 14.7, y: 27.5 }, 'it came back, and so does the comment');
  await assert.rejects(
    h.canvas.tool(h.main, 'bob', { action: 'comment', id, text: 'Here', x: 640, y: 300 }),
    /percent/,
  );
  for (let i = 0; i < 9; i++) await menu(scan(300 + i));
  assert.ok(await h.canvas.pic(h.main, id, 1), 'the version an open comment was made on is kept');
  assert.ok(h.up()[0].vers.length <= KEEP);
});
test('several comments in a row reach whoever makes it as one', async t => {
  const h = await board(t);
  await h.step('ann', { kind: 'browser', detail: "goto('http://localhost:5173/menu')" });
  h.canvas.gather = 40;
  const say = text => h.canvas.comment(h.main, h.up()[0], { by: 'user', name: 'You', text, x: 10, y: 10 });
  say('Wrong blue');
  say('Too tight');
  const n = say('Never mind');
  h.canvas.unsay(h.main, h.up()[0], n.id);
  await until(() => h.prompts.some(p => p.who === 'ann' && p.p.includes('Too tight')));
  const told = h.prompts.filter(p => p.who === 'ann' && /left 2 comments/.test(p.p));
  assert.equal(told.length, 1);
  assert.match(told[0].p, /1\. .*Wrong blue\n2\. .*Too tight/);
  assert.ok(!told[0].p.includes('Never mind'));
});
test('a picture shown in the chat is on the canvas, and can be commented on from there', async t => {
  const h = await board(t),
    put = async (name, shade) => {
      const f = await h.canvas.files.add(h.main.id, name, paint(shade));
      return { ...f, src: `/api/threads/main/files/${f.id}` };
    };
  h.canvas.made = { file: async () => null, list: async () => [] };
  const theirs = await put('First look.png', 30),
    mine = await put('phone.png', 60),
    say = (from, files) => h.main.add(from, 'Here', { files });
  say('ann', [theirs]);
  await h.frames.settled();
  assert.deepEqual(
    h.up().map(s => [s.title, s.by]),
    [['First look', 'main-ann']],
  );
  assert.equal((await h.canvas.onCanvas(h.main, theirs.src, true)).id, h.up()[0].id);
  say('user', [mine]);
  await h.frames.settled();
  assert.equal(h.up().length, 1, 'what the user sent is not put up unasked');
  assert.deepEqual(await h.canvas.onCanvas(h.main, mine.src, true), {});
  const at = await h.canvas.onCanvas(h.main, mine.src);
  assert.equal(h.up().find(s => s.id === at.id).by, 'user');
  h.canvas.comment(h.main, h.canvas.find(h.main, at.id), {
    by: 'user',
    name: 'You',
    text: 'Like this one',
    x: 5,
    y: 5,
  });
  await until(() => h.prompts.some(p => p.p.includes('Like this one') && p.p.includes("user's own")));
  assert.equal(
    await h.canvas.onCanvas(h.main, '/api/threads/other/files/aaaaaaaaaaaa.png'),
    null,
    'only from this chat',
  );
  assert.deepEqual(await h.canvas.onCanvas({ ...h.main, meta: { ...h.main.meta, dm: true } }, theirs.src), {
    private: true,
  });
});
test('a page written by a script that never names it still goes up, a checkout of many does not', async t => {
  const h = await board(t);
  execFileSync('git', ['-C', h.site, 'init', '-q']);
  await mkdir(path.join(h.site, 'site'), { recursive: true });
  await writeFile(path.join(h.site, 'site', 'index.html'), '<!doctype html><h1>Buns</h1>');
  await h.step('ann', { kind: 'run', detail: 'SP=/tmp/x; python3 "$SP/make.py"' });
  await until(() => h.up().length === 1);
  assert.ok(h.main.sheets.some(s => s.page?.file.endsWith(path.join('site', 'index.html'))));
  for (let i = 0; i < 20; i++) await writeFile(path.join(h.site, `p${i}.html`), '<!doctype html><p>x');
  await h.step('ann', { kind: 'run', detail: 'git checkout other' });
  await wait(60);
  assert.equal(h.up().length, 1);
});
