// How a message is laid out. The page's own code runs here on a stand-in for the browser, since only the text it makes is looked at.
import test from 'node:test';
import assert from 'node:assert/strict';
const any = new Proxy(class {}, {
  get: (_, k) => (k === Symbol.toPrimitive ? () => '' : any),
  apply: () => any,
  construct: () => any,
  set: () => true,
  has: () => true,
});
for (const k of [
  'document',
  'window',
  'location',
  'localStorage',
  'addEventListener',
  'matchMedia',
  'ResizeObserver',
  'EventSource',
  'requestAnimationFrame',
])
  if (!(k in globalThis) || k === 'localStorage')
    Object.defineProperty(globalThis, k, { value: any, configurable: true, writable: true });
const { answer } = await import('../public/answer.js'),
  html = (t, own) => answer(t, s => s.replaceAll('<', '&lt;'), own).join('');

test('a finished message: title, way to see it, pictures side by side, points, files', () => {
  const h = html(
    '## It is in\n\nYou asked for a calendar.\n\n[Open the shop](http://127.0.0.1:5173/)\n\n![Week](/tmp/a.png)\n![Invoice](/tmp/b.png)\n\n1. One\n   - inner\n2. Two\n\n[plan.md](/tmp/shop/plan.md)',
  );
  assert.match(h, /^<h4 class="h2">It is in<\/h4><p>You asked for a calendar.<\/p><div class="gos">/);
  assert.match(
    h,
    /class="go here"[^>]*href="http:\/\/127\.0\.0\.1:5173\/"|href="http:\/\/127\.0\.0\.1:5173\/"[^>]*class="go here"/,
  );
  assert.equal(h.match(/data-path="\/tmp\/[ab]\.png"/g).length, 2);
  assert.match(
    h,
    /<div class="shots" style="max-width:\d+px"><div class="hd-line"><button style="--r:1\.600;flex-grow:160" class="pic picture"/,
  );
  assert.match(h, /<ol[^>]*><li>One<ul><li>inner<\/li><\/ul><\/li><li>Two<\/li><\/ol>/);
  assert.match(h, /plan\.md/);
  assert.match(h, /data-path="\/tmp\/shop\/plan\.md"/);
});
test('a table keeps its sides, a tick is a tick, a line stays a line', () => {
  const h = html('| A | B |\n|---|---:|\n| x | 1 |\n\n- [x] done\n- [ ] open\n\nfirst\nsecond');
  assert.match(h, /<th class="right">B<\/th>/);
  assert.match(h, /<td class="right">1<\/td>/);
  assert.match(h, /class="tick on"/);
  assert.match(h, /first<br>second/);
});
test('a sentence right under a list is not part of the last point', () =>
  assert.match(html('- a\n- b\nThat is all.'), /<\/ul><p>That is all\.<\/p>/));
test('what the user writes is never turned into buttons or pictures', () => {
  const h = html('[Open](http://127.0.0.1:1/)\n\n![a](/tmp/a.png)', true);
  assert.doesNotMatch(h, /class="gos"|class="shots/);
});
test('nothing in a message can become a tag of its own', () => {
  for (const t of [
    '<img src=x onerror=alert(1)>',
    '![<b>](/tmp/"><img src=x onerror=1>.png)',
    '[a"onmouseover="x](http://a.b/)',
    '[x](javascript:alert(1))',
    '```\n<script>1</script>\n```',
  ]) {
    const h = html(t);
    assert.doesNotMatch(h, /<script|<img src=x|<b>\]|"onmouseover="|href="javascript:/, h);
  }
});
