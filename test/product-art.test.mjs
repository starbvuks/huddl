import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';

const ROOT = path.join(import.meta.dirname, '..');

function webpSize(data) {
  assert.equal(data.toString('ascii', 0, 4), 'RIFF');
  assert.equal(data.toString('ascii', 8, 12), 'WEBP');
  const chunk = data.toString('ascii', 12, 16);
  if (chunk === 'VP8X') return [1 + data.readUIntLE(24, 3), 1 + data.readUIntLE(27, 3)];
  if (chunk === 'VP8 ') return [data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff];
  if (chunk === 'VP8L') {
    const bits = data.readUInt32LE(21);
    return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
  }
  assert.fail(`unknown WebP chunk: ${chunk}`);
}

test('the shipped product plate is a complete presentation-sized WebP', async () => {
  const data = await readFile(path.join(ROOT, 'site/shots/staged/code-report-angle.webp'));
  assert.deepEqual(webpSize(data), [2400, 1500]);
  assert.equal(data.readUInt32LE(4) + 8, data.length, 'RIFF length must match the whole file');
  assert.ok(data.length > 80_000, 'expected a detailed product scene');
});

test('the encoder takes an explicit browser capture without launching Chrome', async () => {
  const tool = await readFile(path.join(ROOT, 'site/tools/product-art.mjs'), 'utf8');
  assert.doesNotMatch(tool, /--no-sandbox|--headless|chromeCandidates|--screenshot=/);
  const { productArt } = await import('../site/tools/product-art.mjs');
  await assert.rejects(productArt(), /--input/);
  await assert.rejects(productArt(path.join(ROOT, 'site/shots/build.webp')), /PNG/);
});

test('the presentation source uses only local, made-up product captures', async () => {
  const html = await readFile(path.join(ROOT, 'site/product-art.html'), 'utf8');
  const sources = [...html.matchAll(/<img[^>]+src="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(sources.sort(), ['shots/build.webp', 'shots/code.webp', 'shots/report.webp']);
  for (const source of sources) {
    assert.match(source, /^shots\/[a-z-]+\.webp$/);
    assert.ok((await stat(path.join(ROOT, 'site', source))).size > 40_000);
  }
  assert.doesNotMatch(html, /https?:\/\/|\/Users\/|\.env|token|password/i);
});
