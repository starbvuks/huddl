// The shipped use pictures, checked as files. Regeneration is a separate capture; this proof never opens a window or compiles a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, '..');
const USE = path.join(ROOT, 'site', 'shots', 'use');
const NAMES = ['window', 'talk', 'build', 'phone', 'six'];

const webpSize = buf => {
  assert.equal(buf.toString('ascii', 0, 4), 'RIFF');
  assert.equal(buf.toString('ascii', 8, 12), 'WEBP');
  const kind = buf.toString('ascii', 12, 16);
  if (kind === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
  if (kind === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
  if (kind === 'VP8L') {
    const b = buf.readUInt32LE(21);
    return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 };
  }
  throw new Error(`unknown webp chunk ${kind}`);
};

test('the shipped use pictures match their index and the corrected room', async () => {
  const index = JSON.parse(await readFile(path.join(USE, 'index.json'), 'utf8'));
  assert.equal(index.look, 'crosslight');
  assert.equal(index.room, 'Offline mode: where do we start?');
  assert.ok(index.messages >= 16, `the room needs a long thread, saw ${index.messages}`);
  assert.match(index.seen, /both think they saved/);
  assert.match(index.seen, /Fair\. A week assumes one device/);
  assert.doesNotMatch(index.seen, /Fair —/);
  assert.match(index.seen, /14 passed/);
  assert.match(index.seen, /Undo this change/);
  assert.doesNotMatch(index.seen, /\/Users\/|idea-room/i);
  assert.doesNotMatch(JSON.stringify(index), /undertow/i);

  const build = index.framing?.build;
  assert.equal(build?.trace, 'full-width');
  assert.equal(build?.heading, true);
  assert.equal(build?.undo, true);
  assert.equal(build?.passed, true);
  assert.ok(build?.diffShare >= 0.7, `build diff share ${build?.diffShare}`);
  assert.equal(index.framing?.talk, 'later replies by number');

  assert.equal(index.pictures.length, NAMES.length);
  for (const name of NAMES) {
    const entry = index.pictures.find(p => p.file === `${name}.webp`);
    assert.ok(entry, `${name}.webp is missing from the index`);
    const buf = await readFile(path.join(USE, `${name}.webp`));
    assert.ok(buf.length > (name === 'phone' ? 20_000 : 40_000), `${name}.webp is too small to be the app`);
    assert.equal(entry.bytes, buf.length, `${name}.webp is not the file the index names`);
    assert.equal(entry.sha256, createHash('sha256').update(buf).digest('hex'), `${name}.webp does not match the index`);
    const size = webpSize(buf);
    assert.equal(entry.width, size.w);
    assert.equal(entry.height, size.h);
    const min = name === 'phone' ? { w: 390, h: 800 } : { w: 1400, h: 800 };
    assert.ok(size.w >= min.w && size.h >= min.h, `${name}.webp is ${size.w}x${size.h}`);
  }
});

test('the launch and download panes show the indexed Crosslight captures at their native dimensions', async () => {
  const page = await readFile(path.join(ROOT, 'site', 'index.html'), 'utf8');
  const pane = name => {
    const figure = page.split(`<figure class="pane ${name}"`)[1]?.split('</figure>')[0];
    assert.ok(figure, `missing ${name} pane`);
    return figure;
  };
  for (const [slot, file] of [
    ['f2', 'six'],
    ['left', 'talk'],
    ['mid', 'window'],
    ['mid', 'phone'],
    ['right', 'build'],
  ]) {
    const phone = file === 'phone';
    const tag = pane(slot).match(phone ? /<source [^>]+>/ : /<img [^>]+>/)?.[0];
    assert.ok(tag?.includes(`${phone ? 'srcset' : 'src'}="shots/use/${file}.webp"`), `${slot} should show ${file}`);
    if (phone) assert.match(tag, /media="\(max-width: 760px\)"/);
    const { w, h } = webpSize(await readFile(path.join(USE, `${file}.webp`)));
    assert.ok(tag.includes(`width="${w}"`) && tag.includes(`height="${h}"`), file);
  }
});
