// The sizes of the preview, what is typed into its address bar, and what is told about a page.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asked, fails, heard, kindsOf, news, sayEl, sayFound, sayLog, sayNet } from '../public/preview-news.js';
import { SIZES, fitAll, sizeNow, whereTo } from '../public/preview-sizes.js';

test('a size has a name, can be turned, and one of your own stays within reason', () => {
  assert.equal(sizeNow({}).kind, 'full');
  assert.equal(sizeNow({ size: 'a phone nobody makes' }).kind, 'full', 'one that is gone from the list');
  const { w, h } = sizeNow({ size: 'iPhone SE' });
  assert.deepEqual([w, h], [375, 667]);
  assert.deepEqual(sizeNow({ size: 'iPhone SE', turned: true }).w, 667);
  assert.deepEqual(sizeNow({ size: 'free', w: 20, h: 99_999 }), { name: 'Own size', kind: 'free', w: 240, h: 2600 });
  assert.equal(new Set(SIZES.map(s => s.name)).size, SIZES.length);
});
test('several sizes fit next to each other, and never get too small to read', () => {
  const l = [
    { w: 400, h: 800 },
    { w: 1200, h: 800 },
  ];
  assert.ok(fitAll(l, 1000, 900) * 1600 + 72 <= 1000.01);
  assert.equal(fitAll(l, 200, 900), 0.2);
  assert.equal(fitAll(l, 9000, 9000), 1);
});
test('the address bar takes a place, a server of this Mac, or a site that opens elsewhere', () => {
  const now = 'http://127.0.0.1:5173/shop?a=1';
  assert.deepEqual(whereTo('/about#x', now), { path: '/about#x' });
  assert.deepEqual(whereTo('about', now), { path: '/about' });
  assert.deepEqual(whereTo('?b=2', now), { path: '/shop?b=2' });
  assert.deepEqual(whereTo('visit.html', now), { path: '/visit.html' });
  assert.deepEqual(whereTo('localhost:3000/a', now), { port: 3000, path: '/a' });
  assert.deepEqual(whereTo('example.com', now), { out: 'https://example.com' });
  assert.equal(whereTo('javascript:alert(1)', now)?.out, undefined);
  assert.equal(whereTo('file:///etc/passwd', now), null);
  assert.equal(whereTo('  ', now), null);
});
test('what goes wrong is counted once, and the same line again is only counted up', () => {
  const n = news();
  heard(n, { level: 'info', text: 'hello' });
  heard(n, { level: 'info', text: 'hello' });
  assert.deepEqual([n.logs.length, n.logs[0].n, n.bad], [1, 2, 0]);
  heard(n, { level: 'made up', text: 'x' });
  assert.equal(n.logs[1].level, 'info');
  asked(n, { id: 1, url: '/api', method: 'POST' });
  assert.equal(fails(n.nets.get('1')), false, 'still on its way');
  asked(n, { id: 1, url: '/api', method: 'POST', status: 500, body: 'no oven' });
  asked(n, { id: 1, url: '/api', method: 'POST', status: 500 });
  assert.equal(n.bad, 1);
  heard(n, { level: 'error', text: 'Could not load /a.png' });
  asked(n, { id: 2, url: '/a.png', status: 0, heard: true });
  assert.equal(n.bad, 2, 'the picture was counted when the page complained');
  assert.match(sayNet(n, '1', 'Shop').about, /POST \/api\nanswered 500\nno oven/);
  assert.match(sayLog(n, n.logs.at(-1).id, 'Shop').about, /On Shop:\nCould not load/);
  assert.equal(sayLog(n, 'gone', 'Shop'), undefined);
  for (let i = 0; i < 900; i++) heard(n, { text: `line ${i}` });
  assert.ok(n.logs.length <= 400, 'a page that never stops talking does not fill the memory');
});
test('an element goes along with the words, what was tried and where it is in the code', () => {
  const n = news();
  n.el = {
    tag: 'p',
    path: 'main > p',
    text: 'From 4.20',
    name: '',
    file: 'src/Card.jsx:12',
    names: ['Card'],
    html: '<p>',
  };
  assert.equal(sayEl(n, ' ', 'Shop'), null, 'nothing was said and nothing tried');
  n.tried.set('font-size', ['17px', '24px']);
  const x = sayEl(n, '', 'Shop');
  assert.match(x.text, /Make it so/);
  assert.match(x.about, /“From 4.20” on Shop\nIn src\/Card.jsx:12, Card\nTried out:\nfont-size: 17px → 24px\nmain > p/);
  assert.equal(sayEl(n, 'Bigger', 'Shop').text, 'Bigger');
});
test('checks come grouped, the worst first, and unknown ones are left out', () => {
  const n = news();
  n.found = [
    { what: 'title', path: '' },
    { what: 'nonsense', path: 'a' },
    ...Array.from({ length: 10 }, (_, i) => ({ what: 'contrast', path: `p${i}`, more: '1.8, needs 4.5' })),
  ];
  assert.deepEqual(
    kindsOf(n.found).map(([k]) => k),
    ['contrast', 'title'],
  );
  assert.match(sayFound(n, 'Shop').about, /Hard to read: p0 1\.8.* and 2 more/);
});
