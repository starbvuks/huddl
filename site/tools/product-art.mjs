// Capture /product-art.html#code-report-angle in the approved browser at
// 1600 × 1000 CSS pixels, 1.5× density. Save the resulting PNG, then run
// node site/tools/product-art.mjs --input capture.png [--output folder]
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const staged = path.join(import.meta.dirname, '..', 'shots', 'staged');

export async function productArt(input, output = staged) {
  if (!input) throw new Error('--input needs a browser capture PNG');
  const png = await readFile(input);
  if (png.length < 24 || !png.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) ||
      png.toString('ascii', 12, 16) !== 'IHDR' || png.readUInt32BE(16) !== 2400 || png.readUInt32BE(20) !== 1500) {
    throw new Error('Expected a 2400 × 1500 PNG from the browser');
  }
  const options = { timeout: 30_000, maxBuffer: 16 * 1024 * 1024 };
  let webp;
  try {
    webp = execFileSync('cwebp', ['-quiet', '-q', '90', path.resolve(input), '-o', '-'], options);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    webp = execFileSync('ffmpeg', ['-v', 'error', '-i', path.resolve(input), '-c:v', 'libwebp', '-quality', '90', '-f', 'webp', 'pipe:1'], options);
  }
  await mkdir(output, { recursive: true });
  const file = path.join(output, 'code-report-angle.webp');
  await writeFile(file, webp);
  return file;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { parseArgs } = await import('node:util');
  const { values } = parseArgs({ options: { input: { type: 'string' }, output: { type: 'string' } } });
  console.log(await productArt(values.input, values.output));
}
