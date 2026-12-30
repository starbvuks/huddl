// Draws the pictures behind the site with the app's own theme code (src/art.mjs), so the backdrop is Huddl's artwork and not a stock image.
// node site/tools/art.mjs   -> site/art/<look>.webp (960 wide) and site/art/s-<look>.webp (320 wide) for all ten looks
import { ART, pixels, png } from '../../src/art.mjs';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const out = path.join(import.meta.dirname, '..', 'art');
await mkdir(out, { recursive: true });
for (const id of ART) for (const part of [undefined, '-small']) {
  const { raw, w, h } = await pixels(id, true, part), file = path.join(out, `${part ? 's-' : ''}${id}.png`);
  await writeFile(file, png(raw, w, h));
  execFileSync('cwebp', ['-quiet', '-q', part ? '70' : '84', file, '-o', file.replace(/png$/, 'webp')]); await rm(file);
}
console.log(`${ART.length} looks in ${out}`);
