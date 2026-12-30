// The one line about a piece of work, and how pictures share their rows. The page's own code runs on a stand-in for the browser.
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
  'IntersectionObserver',
  'EventSource',
  'requestAnimationFrame',
])
  if (!(k in globalThis) || k === 'localStorage')
    Object.defineProperty(globalThis, k, { value: any, configurable: true, writable: true });
const { story } = await import('../public/steps.js'),
  { rowsOf } = await import('../public/results.js');

test('the line says what happened, in the order it happens', () => {
  assert.equal(story({ read: 10, file: 3, check: 34 }, 240_000), 'Read 10 files, changed 3, ran 34 checks, 4 min');
  assert.equal(story({ file: 5, run: 3, check: 34 }, 660_000), 'Changed 5 files, ran 3 commands and 34 checks, 11 min');
  assert.equal(story({ read: 1 }), 'Read 1 file');
  assert.equal(story({ check: 1 }), 'Ran 1 check');
  assert.equal(story({}), 'Worked on it');
});

test('pictures share rows of about the same width, however many there are', () => {
  assert.deepEqual(rowsOf([0.46]), [1]);
  assert.deepEqual(rowsOf([0.46, 1.6, 0.46]), [3]);
  assert.deepEqual(rowsOf([0.46, 1.6, 1, 0.46, 1.6, 1.33, 0.46]), [4, 3]);
  const many = Array.from({ length: 60 }, (_, i) => [0.46, 1.6, 1][i % 3]),
    t = performance.now(),
    l = rowsOf(many);
  assert.equal(
    l.reduce((a, b) => a + b),
    60,
  );
  assert.ok(l.every(k => k > 0 && k < 8));
  assert.ok(performance.now() - t < 200);
});
