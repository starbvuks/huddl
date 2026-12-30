// What a pasted link to the site shows: the site's own first screen, so the headline reads even at thumbnail size.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, '..');

test('the share picture is the first screen at link-preview size, served by the site at the size it says', {
  timeout: 30_000,
}, async () => {
  const port = await new Promise(yes => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => yes(port));
    });
  });
  const server = spawn(process.execPath, [path.join(ROOT, 'site/serve.mjs')], {
    env: { ...process.env, HUDDL_SITE_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  try {
    await new Promise((yes, no) => {
      server.stdout.once('data', yes);
      server.once('exit', () => no(new Error('the site did not start')));
    });
    const page = await (await fetch(`http://127.0.0.1:${port}/`)).text(),
      meta = name => page.match(new RegExp(`<meta property="${name}" content="([^"]*)"`))?.[1];
    assert.equal(meta('og:image'), 'share.png');
    const got = await fetch(`http://127.0.0.1:${port}/${meta('og:image')}`),
      file = Buffer.from(await got.arrayBuffer());
    assert.equal(got.status, 200);
    assert.equal(got.headers.get('content-type'), 'image/png', 'a PNG, which every preview can read');
    assert.equal(file.subarray(1, 4).toString(), 'PNG');
    const wide = file.readUInt32BE(16),
      high = file.readUInt32BE(20);
    assert.deepEqual(
      [meta('og:image:width'), meta('og:image:height')],
      [String(wide), String(high)],
      'the page tells a preview the real size',
    );
    assert.deepEqual([wide, high], [1200, 630], 'the shape previews use, so nothing is cut off');
    assert.match(
      meta('og:image:alt') || '',
      new RegExp(
        page
          .match(/<h1[^>]*>([\s\S]*?)<\/h1>/)[1]
          .replace(/<[^>]+>/g, '')
          .trim(),
      ),
      'its description carries the headline that is in the picture',
    );
    assert.ok(meta('og:image:alt')?.length > 30, 'and it says what is in the picture');
    assert.equal(
      page.match(/<meta name="twitter:card" content="([^"]*)"/)?.[1],
      'summary_large_image',
      'so the picture is shown large, not as a thumbnail',
    );
  } finally {
    server.kill();
  }
});
