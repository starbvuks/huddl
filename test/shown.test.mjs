// How a change looks comes with the message that reports it: before and after, once, and a reason where there is no picture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { board, paint, wait } from './board.mjs';
import { parsePost } from '../src/post.mjs';
import { neat } from '../public/neat.js';
import { pageOf, screenOf, surfaceOf } from '../src/shown.mjs';

const SWIFT = 'import SwiftUI\nstruct HomeFeedView: View { var body: some View { Text("Hi") } }';
const put = async (h, name, text) => {
  const f = path.join(h.site, name);
  await mkdir(path.dirname(f), { recursive: true });
  await writeFile(f, text);
  return f;
};
const edits = async (h, by, name, text, on = h.main) =>
  h.step(by, { kind: 'file', path: await put(h, name, text) }, on);
const says = async (h, by, text = 'Done', on = h.main, more = {}) => {
  const m = on.add(by, text, more);
  await h.frames.settled();
  return m;
};
const live = { webAt: async port => (port === 5173 ? '127.0.0.1' : '') };

test('what can be seen is told from what cannot', async () => {
  const on = async (file, text, all = {}) =>
    (
      await surfaceOf(`/p/${file}`, '/p', async f => {
        const at = f.replaceAll('\\', '/'); // as Windows writes it
        return all[at] ?? (at === `/p/${file}` ? text : Promise.reject(new Error()));
      })
    )?.on ?? null;
  assert.equal(await on('a/HomeFeedView.swift', SWIFT), 'app');
  assert.equal(await on('Store.swift', 'import Foundation\nstruct Store {}'), null);
  assert.equal(await on('Feed.kt', '@Composable fun Feed() {}'), 'app');
  assert.equal(await on('Repo.kt', 'class Repo'), null);
  assert.equal(await on('app/res/layout/main.xml', '<x/>'), 'app');
  assert.equal(await on('pom.xml', '<x/>'), null);
  assert.equal(await on('src/Card.tsx', 'x'), 'page');
  assert.equal(await on('src/Card.tsx', 'x', { '/p/package.json': '{"dependencies": {"expo": "1"}}' }), 'app');
  assert.equal(await on('src/util.ts', 'x'), null);
  assert.equal(await on('site.css', 'x'), 'page');
});
test('a file says which page it is, and what a screen is called', () => {
  assert.equal(pageOf('src/app/(shop)/about/page.tsx'), '/about');
  assert.equal(pageOf('app/page.tsx'), '/');
  assert.equal(pageOf('app/items/[id]/page.tsx'), '/');
  assert.equal(pageOf('pages/menu/index.tsx'), '/menu');
  assert.equal(pageOf('src/routes/visit/+page.svelte'), '/visit');
  assert.equal(pageOf('src/components/Card.tsx'), '/');
  assert.equal(screenOf('/x/HomeFeedView.swift'), 'Home feed');
  assert.equal(screenOf('/x/activity_main.xml'), 'Activity main');
});

test('a component nobody opened a page for: the running server is looked at, with how it was before', async t => {
  const h = await board(t, live);
  await h.step('ann', { kind: 'run', detail: 'cat src/Card.jsx' }); // the turn begins, nothing is changed yet
  assert.equal(h.shots.length, 1, 'how it is before');
  assert.equal(h.up().length, 0, 'and nothing of that is on the canvas');
  await edits(h, 'ann', 'src/Card.jsx', 'export default 1');
  const open = h.main.shown[0];
  assert.equal(open.m, null, 'the work is still going on, and there is a picture already');
  assert.equal(open.pics.length, 1);
  const m = await says(h, 'ann');
  const [r] = h.main.shown;
  assert.equal(r.m, m.n);
  assert.deepEqual(r.files, ['Card']);
  assert.equal(r.pics[0].title, 'Home');
  assert.deepEqual([r.pics[0].was.rev, r.pics[0].rev], [1, 2]);
  assert.equal(h.up().length, 1, 'one frame with two versions');
  assert.deepEqual(
    h.up()[0].vers.map(v => v.rev),
    [1, 2],
  );
  for (const rev of [1, 2]) assert.ok(await h.frames.pic(h.main, r.pics[0].id, rev));
  assert.equal((h.main.detail().shown ?? []).length, 1);
});
test('the next piece of work is compared with the last, and what a message shows is kept', async t => {
  const h = await board(t, live),
    all = [];
  for (let i = 0; i < 9; i++) {
    await edits(h, 'ann', 'src/Card.jsx', `export default ${i}`);
    all.push(await says(h, 'ann', `Done ${i}`));
  }
  const recs = h.main.shown;
  assert.equal(recs.length, 9);
  assert.equal(recs[0].pics[0].was, null);
  for (let i = 1; i < 9; i++) assert.equal(recs[i].pics[0].was.rev, recs[i - 1].pics[0].rev);
  for (const r of recs) assert.ok(await h.frames.pic(h.main, r.pics[0].id, r.pics[0].rev), `version ${r.pics[0].rev}`);
  h.main.rewind(all[5].n);
  assert.equal(h.main.shown.length, 5, 'what is taken back takes its pictures along');
});
test('several changes of one piece of work are one before and one after', async t => {
  const h = await board(t, live);
  await edits(h, 'ann', 'src/Card.jsx', '1');
  await says(h, 'ann');
  for (const x of ['2', '3', '4']) await edits(h, 'ann', 'src/Card.jsx', x);
  await says(h, 'ann');
  const r = h.main.shown[1];
  assert.equal(r.pics.length, 1);
  assert.equal(r.pics[0].was.rev, h.main.shown[0].pics[0].rev);
  assert.equal(r.pics[0].rev, h.up()[0].rev);
});
test('a page without a server is compared with the last commit', async t => {
  const h = await board(t, { at: (_dir, rev) => `http://127.0.0.1:1/${rev ? 'then' : 'now'}/` });
  const git = (...a) => execFileSync('git', ['-C', h.site, '-c', 'user.name=T', '-c', 'user.email=t@t', ...a]);
  await put(h, 'index.html', '<!doctype html><link rel="stylesheet" href="site.css"><h1>Bread</h1>');
  await put(h, 'site.css', 'h1 { color: red }');
  git('init', '-q');
  git('add', '.');
  git('commit', '-qm', 'One');
  await edits(h, 'bob', 'site.css', 'h1 { color: blue }');
  await says(h, 'bob');
  assert.deepEqual(
    h.shots.map(s => s.url),
    ['http://127.0.0.1:1/now/index.html', 'http://127.0.0.1:1/then/index.html'],
  );
  const [p] = h.main.shown[0].pics;
  assert.deepEqual([p.was.rev, p.rev], [1, 2]);
});
test('no picture: the message says why in a few words, and a late one still arrives', async t => {
  const h = await board(t, { webAt: async () => '' });
  await edits(h, 'ann', 'src/Card.jsx', '1');
  await says(h, 'ann');
  assert.match(h.main.shown[0].why, /not running/);
  await edits(h, 'bob', 'App/HomeFeedView.swift', SWIFT);
  await says(h, 'bob');
  assert.match(h.main.shown[1].why, /Not run since/);
  await edits(h, 'bob', 'src/util.ts', '1');
  await says(h, 'bob');
  assert.equal(h.main.shown.length, 2, 'nothing to see, nothing said');
});
test('a page that sends to a sign-in elsewhere or does not answer says so', async t => {
  let fail = 'it left the project';
  const h = await board(t, {
    ...live,
    page: async () => {
      throw new Error(fail);
    },
  });
  await edits(h, 'ann', 'src/Card.jsx', '1');
  await says(h, 'ann');
  assert.match(h.main.shown[0].why, /sign-in/);
  fail = 'it answered 500';
  await edits(h, 'ann', 'src/Card.jsx', '2');
  await says(h, 'ann');
  assert.match(h.main.shown[1].why, /did not open/);
  assert.equal(h.main.detail().shown[1].wait, undefined);
});
test('a change nobody can see shows the page as it is', async t => {
  const h = await board(t, { ...live, page: async j => ({ ...SAME, url: j.url, w: j.w }) });
  await edits(h, 'ann', 'src/Card.jsx', '1');
  await says(h, 'ann');
  await edits(h, 'ann', 'src/Card.jsx', '2');
  await says(h, 'ann');
  const [p] = h.main.shown[1].pics;
  assert.equal(p.same, true);
  assert.equal(p.was, null);
  assert.equal(h.up()[0].vers.length, 1);
});
const SAME = {
  jpg: paint(90).toString('base64'),
  small: paint(90).toString('base64'),
  sign: Buffer.alloc(3456, 90).toString('base64'),
  h: 900,
  title: '',
  said: '',
};
test('a command that names a site on the web still shows the page it wrote', async t => {
  const h = await board(t);
  const f = await put(h, 'visit.html', '<!doctype html><title>Visit</title>');
  await h.step('ann', {
    kind: 'run',
    detail: `cat > visit.html <<'X'\n<link href="https://fonts.googleapis.com/css2?family=Inter" rel="stylesheet">\nX`,
  });
  await says(h, 'ann');
  assert.equal(h.main.shown[0].pics.length, 1);
  assert.ok((await readFile(f, 'utf8')).length);
});
test('an app that is started again is photographed, before and after, and anything else on that screen is not', async t => {
  let shade = 40,
    front = 'com.bakery.Shop';
  const h = await board(t, { screen: async () => ({ bytes: paint(shade, 390, 844), w: 390, h: 844, app: front }) }),
    ran = async () => {
      h.frames.look(
        h.frames.ran({
          id: 'x',
          name: 'iPhone 17 Pro',
          app: 'com.bakery.Shop',
          folder: h.site,
          thread: 'main',
          by: 'ann',
        }),
      );
      await h.frames.settled();
    };
  await edits(h, 'ann', 'App/HomeFeedView.swift', SWIFT);
  await ran();
  await says(h, 'ann');
  let [p] = h.main.shown[0].pics;
  assert.deepEqual([p.title, p.on, p.was], ['Shop', 'iPhone 17 Pro', null]);
  shade = 200;
  await edits(h, 'ann', 'App/HomeFeedView.swift', `${SWIFT}\n`);
  await says(h, 'ann');
  assert.match(h.main.shown[1].why, /Not run since/);
  await ran(); // the picture comes later and still finds its message
  [p] = h.main.shown[1].pics;
  assert.deepEqual([p.was.rev, p.rev], [1, 2]);
  assert.equal(h.main.shown[1].why, '');
  assert.equal(h.up().length, 1);
  shade = 120;
  front = 'com.apple.mobilesafari';
  await edits(h, 'ann', 'App/HomeFeedView.swift', `${SWIFT}\n\n`);
  await ran();
  await says(h, 'ann');
  assert.equal(h.main.shown[2].pics.length, 0);
});
test('what a room made is told in the main chat with all its pictures', async t => {
  const h = await board(t, live);
  const r = h.open('room-x', {
    title: 'Cards',
    folder: h.site,
    seats: h.main.meta.seats.map(s => ({ ...s, soul: `main-${s.id}` })),
    room: { from: 'main', by: 'main-ann' },
    hands: false,
    depth: 1,
  });
  await edits(h, 'ann', 'src/Card.jsx', '1', r);
  await says(h, 'ann', 'One', r);
  await edits(h, 'bob', 'src/Card.jsx', '2', r);
  const last = await says(h, 'bob', 'Two', r);
  const m = await says(h, 'ann', 'Two', h.main, { room: r.id, was: last.n });
  const [x] = h.main.shown;
  assert.equal(x.m, m.n);
  assert.equal(x.pics.length, 1);
  assert.equal(x.pics[0].rev, h.up()[0].rev);
  assert.equal(h.main.shown.length, 1);
});
test('waiting for a picture is said while it lasts, and never kept', async t => {
  const h = await board(t, { ...live, waitMs: 60 });
  h.main.act({
    id: 'z',
    by: 'ann',
    at: new Date().toISOString(),
    state: 'done',
    kind: 'file',
    title: '',
    warn: [],
    path: await put(h, 'src/A.jsx', '1'),
  });
  await wait(30);
  const m = h.main.add('ann', 'Done');
  await wait(10);
  assert.equal(h.main.detail().shown[0].wait.w, 1280);
  assert.equal(h.main.detail().shown[0].m, m.n);
  assert.equal('wait' in h.main.shown[0], false);
  await h.frames.settled();
  assert.equal(h.main.detail().shown[0].wait, undefined);
  assert.equal(h.main.shown[0].pics.length, 1);
});
test('a page is called by its name and what is chosen on it, not by its address', () => {
  assert.equal(
    neat('Reservations part=overview&record=5edd5121-50bf-4117-a70c-d63dc74391c1&tab=live'),
    'Reservations, overview, live',
  );
  assert.equal(neat('Jobs days=&show=done'), 'Jobs, done');
  assert.equal(neat('Jobs days='), 'Jobs');
  assert.equal(neat('Book a table'), 'Book a table');
  assert.equal(neat('Menu page=2&dark=true'), 'Menu, dark');
});
test('an answer that came twice is said once', () => {
  const a = 'The booking page has room to breathe now, and the dark look matches it on every screen.';
  assert.equal(parsePost(`${a}\n\n${a}`).text, a);
  assert.equal(parsePost(`${a}\n\nTwo.\n\n${a}\n\nTwo.`).text, `${a}\n\nTwo.`);
  assert.equal(parsePost('Yes.\n\nYes.').text, 'Yes.\n\nYes.');
});
test('a picture that a message shows stays, however often the page changes after it', async t => {
  const h = await board(t, live);
  for (let i = 0; i < 28; i++) {
    await edits(h, 'ann', 'src/Card.jsx', `export default ${i}`);
    await says(h, 'ann', `Done ${i}`);
  }
  for (const { pics } of h.main.shown)
    for (const p of pics)
      for (const v of [p, p.was]) if (v) assert.ok(await h.frames.pic(h.main, p.id, v.rev), `version ${v.rev}`);
});
