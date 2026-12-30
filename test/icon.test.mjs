// The icon in the new look is drawn by mac/icon.mjs, fresh at every size. These tests look at the pixels it makes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import zlib from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.join(import.meta.dirname, '..'),
  TOOL = path.join(ROOT, 'mac/icon.mjs');
const run = (...args) => spawnSync(process.execPath, [TOOL, ...args], { cwd: ROOT, encoding: 'utf8', timeout: 60_000 });
const tmp = () => mkdtemp(path.join(os.tmpdir(), 'huddl-icon-'));

// Reads a PNG as this tool writes them: 8-bit RGBA, any row filter.
function pixels(file) {
  assert.equal(file.subarray(1, 4).toString(), 'PNG');
  const w = file.readUInt32BE(16),
    h = file.readUInt32BE(20),
    parts = [];
  assert.deepEqual([file[24], file[25]], [8, 6], 'eight bits, with transparency');
  for (let at = 8; at < file.length; ) {
    const n = file.readUInt32BE(at),
      kind = file.subarray(at + 4, at + 8).toString();
    if (kind === 'IDAT') parts.push(file.subarray(at + 8, at + 8 + n));
    at += 12 + n;
  }
  const raw = zlib.inflateSync(Buffer.concat(parts)),
    row = w * 4,
    out = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)];
    for (let i = 0; i < row; i++) {
      const v = raw[y * (row + 1) + 1 + i],
        a = i >= 4 ? out[y * row + i - 4] : 0,
        b = y ? out[(y - 1) * row + i] : 0,
        c = y && i >= 4 ? out[(y - 1) * row + i - 4] : 0;
      const p = a + b - c,
        pa = Math.abs(p - a),
        pb = Math.abs(p - b),
        pc = Math.abs(p - c);
      out[y * row + i] = v + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
    }
  }
  // (u, v) runs 0 to 1 across the yellow-tile area of today's icon: the middle 824 of 1024.
  const at = (u, v) => {
    const x = Math.min(w - 1, Math.floor(((100 + u * 824) / 1024) * w)),
      y = Math.min(h - 1, Math.floor(((100 + v * 824) / 1024) * h)),
      o = (y * w + x) * 4;
    return {
      r: out[o],
      g: out[o + 1],
      b: out[o + 2],
      a: out[o + 3],
      luma: 0.299 * out[o] + 0.587 * out[o + 1] + 0.114 * out[o + 2],
    };
  };
  return { w, h, out, at };
}
// The band across each head where its eyes are, kept inside the body so no glow is in it: tile units. In it, a row
// with two light runs and something dark between them is a pair of eyes.
const HEADS = { left: [0.21, 0.5, 0.39, 0.47], right: [0.52, 0.775, 0.53, 0.6] };
function pairOfEyes(p, [u0, u1, v0, v1]) {
  const col = u => Math.floor(((100 + u * 824) / 1024) * p.w),
    light = (x, y) => {
      const o = (y * p.w + x) * 4;
      return 0.299 * p.out[o] + 0.587 * p.out[o + 1] + 0.114 * p.out[o + 2] > 170;
    };
  for (let y = col(v0); y <= col(v1); y++) {
    let runs = 0,
      was = false;
    for (let x = col(u0); x <= col(u1); x++) {
      const is = light(x, y);
      if (is && !was) runs++;
      was = is;
    }
    if (runs === 2) return true;
  }
  return false;
}
const SET = {
  '16x16': 16,
  '16x16@2x': 32,
  '32x32': 32,
  '32x32@2x': 64,
  '128x128': 128,
  '128x128@2x': 256,
  '256x256': 256,
  '256x256@2x': 512,
  '512x512': 512,
  '512x512@2x': 1024,
};
const LOOKS = ['signal', 'glow', 'halo'];
// Where the picture has only glow: right of the right figure's head, above both. Tile units.
const glowOnly = p => {
  const seen = new Set();
  for (let v = 0.05; v < 0.2; v += 1 / p.h)
    for (let u = 0.2; u < 0.8; u += 1 / p.w) {
      const c = p.at(u, v);
      if (c.a === 255) seen.add((c.r << 16) | (c.g << 8) | c.b);
    }
  return seen.size;
};

test('every look comes out as the ten pictures a Mac icon is made of, each at its own size', async () => {
  for (const look of LOOKS) {
    const dir = path.join(await tmp(), 'i.iconset'),
      made = run(look, dir);
    assert.equal(made.status, 0, made.stderr);
    assert.deepEqual(
      (await readdir(dir)).sort(),
      Object.keys(SET)
        .map(n => `icon_${n}.png`)
        .sort(),
    );
    for (const [name, size] of Object.entries(SET)) {
      const p = pixels(await readFile(path.join(dir, `icon_${name}.png`)));
      assert.deepEqual([p.w, p.h], [size, size], `${look} ${name}`);
    }
    if (process.platform === 'darwin') {
      const icns = path.join(dir, '..', 'Icon.icns'),
        built = spawnSync('iconutil', ['-c', 'icns', dir, '-o', icns], { encoding: 'utf8' });
      assert.equal(built.status, 0, built.stderr);
      assert.equal((await readFile(icns)).subarray(0, 4).toString(), 'icns');
    }
    await rm(path.join(dir, '..'), { recursive: true });
  }
});

test("the tile sits where today's does, and both figures are dark with two light eyes, at 32 pixels and at 1024", async () => {
  for (const look of LOOKS) {
    const dir = await tmp();
    assert.equal(run(look, dir).status, 0);
    for (const name of ['16x16@2x', '512x512@2x']) {
      const p = pixels(await readFile(path.join(dir, `icon_${name}.png`)));
      assert.equal(p.at(-0.08, 0.5).a, 0, 'outside the tile nothing is drawn');
      assert.equal(p.at(-0.08, -0.08).a, 0);
      assert.equal(p.at(0.01, 0.01).a, 0, 'the corner is rounded away');
      assert.equal(p.at(0.5, 0.04).a, 255, "the tile reaches as far as today's");
      for (const [u, v] of [
        [0.36, 0.75],
        [0.65, 0.85],
      ])
        assert.ok(p.at(u, v).luma < 40, `${look} ${name}: a figure is dark at ${u}, ${v}`);
      for (const [who, head] of Object.entries(HEADS))
        assert.ok(pairOfEyes(p, head), `${look} ${name}: the ${who} figure has two light eyes with dark between them`);
      assert.ok(p.at(0.5, 0.2).luma > 90, `${look} ${name}: there is glow above the figures`);
    }
    await rm(dir, { recursive: true });
  }
});

test('at 16 pixels each figure still has two eyes, a dark pixel apart', async () => {
  for (const look of LOOKS) {
    const dir = await tmp();
    assert.equal(run(look, dir).status, 0);
    const p = pixels(await readFile(path.join(dir, 'icon_16x16.png')));
    for (const [who, head] of Object.entries(HEADS))
      assert.ok(pairOfEyes(p, head), `${look}: at 16 pixels the ${who} figure's eyes are two, not one bar`);
    assert.ok(p.at(0.36, 0.8).luma < 45, 'and the body under them is dark');
    await rm(dir, { recursive: true });
  }
});

test('the grain is drawn on the large pictures only: small ones keep the same bands, smooth', async () => {
  for (const look of LOOKS) {
    const dir = await tmp();
    assert.equal(run(look, dir).status, 0);
    const big = glowOnly(pixels(await readFile(path.join(dir, 'icon_512x512@2x.png')))),
      mid = glowOnly(pixels(await readFile(path.join(dir, 'icon_128x128@2x.png')))),
      small = glowOnly(pixels(await readFile(path.join(dir, 'icon_32x32@2x.png'))));
    assert.ok(
      big <= 16 && mid <= 16,
      `${look}: with grain the glow is made of a few flat colours, not ${big} and ${mid}`,
    );
    assert.ok(small > 30, `${look}: without grain the glow at 64 pixels runs through many colours, not ${small}`);
    await rm(dir, { recursive: true });
  }
});

test('for Windows it writes one icon file with seven sizes, and the picture beside it', async () => {
  const dir = await tmp(),
    made = run('signal', dir, '--windows');
  assert.equal(made.status, 0, made.stderr);
  const ico = await readFile(path.join(dir, 'icon.ico')),
    sizes = [];
  assert.deepEqual([ico.readUInt16LE(0), ico.readUInt16LE(2), ico.readUInt16LE(4)], [0, 1, 7]);
  for (let i = 0; i < 7; i++) {
    const e = 6 + i * 16,
      size = ico[e] || 256,
      len = ico.readUInt32LE(e + 8),
      off = ico.readUInt32LE(e + 12),
      p = pixels(ico.subarray(off, off + len));
    assert.deepEqual([p.w, p.h], [size, size]);
    sizes.push(size);
  }
  assert.deepEqual(sizes, [16, 24, 32, 48, 64, 128, 256]);
  assert.equal(pixels(await readFile(path.join(dir, 'icon.png'))).w, 256);
  await rm(dir, { recursive: true });
});

test('a look it does not know is refused, with the ones it has', async () => {
  const dir = await tmp(),
    made = run('sparkle', dir);
  assert.notEqual(made.status, 0);
  assert.match(made.stderr, /signal.*glow.*halo/);
  assert.deepEqual(await readdir(dir), []);
  await rm(dir, { recursive: true });
});

test('the look in use is Halo, and it is named in one place', async () => {
  const { CHOSEN } = await import(pathToFileURL(TOOL)),
    dir = await tmp(),
    other = await tmp();
  assert.equal(CHOSEN, 'halo');
  assert.equal(run('chosen', dir).status, 0);
  assert.equal(run('halo', other).status, 0);
  assert.ok(
    (await readFile(path.join(dir, 'icon_32x32.png'))).equals(await readFile(path.join(other, 'icon_32x32.png'))),
    'asked for the chosen look, the tool draws Halo',
  );
  await rm(dir, { recursive: true });
  await rm(other, { recursive: true });
});

test('both builds draw the chosen look unless told another, or the old one', async () => {
  const mac = await readFile(path.join(ROOT, 'mac/build.sh'), 'utf8'),
    win = await readFile(path.join(ROOT, 'windows/icon.sh'), 'utf8');
  for (const [name, text] of [
    ['mac/build.sh', mac],
    ['windows/icon.sh', win],
  ]) {
    assert.match(text, /HUDDL_ICON:-chosen/, `${name} draws the chosen look when nothing is said`);
    assert.doesNotMatch(text, /HUDDL_ICON:-(signal|glow|halo)/, `${name} does not name a look of its own`);
    assert.match(
      text,
      /== svg[^\n]*\n?[^\n]*icon\.svg|icon\.svg[^\n]*== svg/,
      `${name} keeps today's drawing for HUDDL_ICON=svg`,
    );
  }
});

test('the Windows icon kept in the project is the new one', async () => {
  const { render, CHOSEN } = await import(pathToFileURL(TOOL)),
    ico = await readFile(path.join(ROOT, 'windows/icon.ico'));
  for (let i = 0; i < ico.readUInt16LE(4); i++) {
    const e = 6 + i * 16,
      size = ico[e] || 256,
      off = ico.readUInt32LE(e + 12),
      p = pixels(ico.subarray(off, off + ico.readUInt32LE(e + 8)));
    assert.ok(p.out.equals(render(CHOSEN, size)), `the ${size} pixel picture in icon.ico is drawn by mac/icon.mjs`);
  }
  assert.ok(pixels(await readFile(path.join(ROOT, 'windows/icon.png'))).out.equals(render(CHOSEN, 256)));
});

test('the site serves the new icon as its logo and tab icon, and the big one keeps its live eyes', {
  timeout: 30_000,
}, async () => {
  const { render, CHOSEN, LOOKS } = await import(pathToFileURL(TOOL)),
    { spawn } = await import('node:child_process'),
    net = await import('node:net');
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
    const get = async file => {
      const r = await fetch(`http://127.0.0.1:${port}/${file}`);
      assert.equal(r.status, 200, `${file} is served`);
      return r;
    };
    const page = await (await get('')).text(),
      picture = async file => {
        const r = await get(file);
        assert.equal(r.headers.get('content-type'), 'image/png');
        return pixels(Buffer.from(await r.arrayBuffer()));
      };
    assert.doesNotMatch(page, /icon\.svg|fill="#FFC53A"/i, 'nothing on the page still shows the yellow tile');
    const tab = page.match(/<link rel="icon" href="([^"]+)"/)[1],
      logos = [...page.matchAll(/class="brand"[^>]*><img src="([^"]+)"/g)].map(m => m[1]);
    assert.ok(
      (await picture(tab)).out.equals(render(CHOSEN, 32)),
      'the tab icon is the 32 pixel drawing, with its eyes on whole pixels',
    );
    assert.equal(logos.length, 2, 'the logo is at the top and at the foot');
    for (const logo of logos)
      assert.ok((await picture(logo)).out.equals(render(CHOSEN, 128)), 'the logo beside the name is the new icon');
    // The big one at the close: the picture has no eyes, the page draws them so they can follow the pointer and blink.
    const mascot = page.match(/id="mascot"[^>]*>\s*(<svg[\s\S]*?<\/svg>)/)[1],
      art = await picture(mascot.match(/<image href="([^"]+)"/)[1]);
    assert.ok(
      art.out.equals(render(CHOSEN, 228, { bleed: true, eyes: false })),
      'its picture fills the tile and leaves the eyes out',
    );
    const pairs = [...mascot.matchAll(/<g class="eyes" fill="([^"]+)">((?:<ellipse[^>]*>)+)<\/g>/g)];
    assert.equal(pairs.length, 2, 'two pairs of eyes are drawn by the page');
    for (const [, fill, both] of pairs) {
      assert.equal(
        fill.toLowerCase(),
        '#' + LOOKS[CHOSEN].eye.map(c => c.toString(16).padStart(2, '0')).join(''),
        'both figures are dark now, so both pairs of eyes are light, in the colour the icon gives them',
      );
      for (const [, cx, cy] of both.matchAll(/cx="([\d.]+)" cy="([\d.]+)"/g)) {
        const o = (Math.floor((cy / 824) * 228) * 228 + Math.floor((cx / 824) * 228)) * 4;
        assert.ok(art.out[o] < 30 && art.out[o + 1] < 30, `the eye at ${cx}, ${cy} sits on a dark figure`);
      }
    }
  } finally {
    server.kill();
  }
});

test('the app itself shows the new icon on its tab', async () => {
  const { render, CHOSEN } = await import(pathToFileURL(TOOL)),
    page = await readFile(path.join(ROOT, 'public/index.html'), 'utf8');
  const data = page.match(/<link rel="icon" href="data:image\/png;base64,([^"]+)"/);
  assert.ok(data, 'the tab icon is a picture kept in the page, so it needs no request');
  assert.ok(
    pixels(Buffer.from(data[1], 'base64')).out.equals(render(CHOSEN, 32, { bleed: true })),
    'and it is the 32 pixel drawing',
  );
});
