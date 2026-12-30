// Made-up threads to measure with: a long talk, a team at work, a full canvas, and enough of them to fill the list. The same every time.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { prose } from './cast.mjs';

const T0 = Date.parse('2026-12-01T09:00:00Z'),
  iso = m => new Date(T0 + m * 60_000).toISOString(),
  id = n => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
export const LONG = id(1),
  TEAM = id(2),
  WALL = id(3),
  QUIET = id(4);
const NAMES = [
  ['claude', 'Claude', 'claude'],
  ['codex', 'Codex', 'codex'],
  ['grok', 'Grok', 'cursor'],
  ['kimi', 'Kimi', 'kimi'],
  ['muse', 'Muse', 'opencode'],
];
const seats = NAMES.map(([id, name, provider]) => ({ id, soul: `s-${id}`, name, provider, model: 'm', effort: '' }));

/* ---------- pictures, without any tool: a page with blocks and lines on it ---------- */
const chunk = (type, data) => {
  const b = Buffer.alloc(12 + data.length);
  b.writeUInt32BE(data.length);
  b.write(type, 4, 'latin1');
  data.copy(b, 8);
  b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length);
  return b;
};
export function png(w, h, seed) {
  const raw = Buffer.alloc((w * 3 + 1) * h, 246),
    hue = [(seed * 53) % 200, (seed * 91) % 200, (seed * 137) % 200];
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const at = y * (w * 3 + 1) + 1 + x * 3,
        fx = x / w,
        fy = y / h,
        block = fy < 0.12 || (fx > 0.55 && fy > 0.2 && fy < 0.6),
        line = !block && fx > 0.06 && fx < 0.9 && (y >> 3) % 3 === 0 && (x * 7 + seed * y) % 11 > 3;
      if (block) for (let k = 0; k < 3; k++) raw[at + k] = (hue[k] + ((x + y) >> 4)) & 255;
      else if (line) raw.fill(70, at, at + 3);
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w);
  head.writeUInt32BE(h, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ---------- threads ---------- */
const meta = (title, more = {}) => ({
    t: 'meta',
    v: 2,
    title,
    named: true,
    created: iso(0),
    seats,
    mode: 'open',
    depth: 0,
    access: 'yolo',
    files: true,
    hands: true,
    rooms: false,
    web: false,
    memory: false,
    split: false,
    pair: false,
    further: false,
    stopped: true,
    ...more,
  }),
  msg = (n, from, text, more = {}) => ({ t: 'msg', n, from, text, at: iso(n), round: 'chat', ...more }),
  act = (n, by, i, more = {}) => ({
    t: 'act',
    id: `a${n}-${i}`,
    by,
    after: n,
    at: iso(n + 0.1 * i),
    began: iso(n + 0.1 * i),
    ms: 1200 + 300 * i,
    state: i === 3 ? 'failed' : 'done',
    kind: i % 2 ? 'file' : 'run',
    title: i % 2 ? `~/shop/part-${i}.mjs` : `node --test part-${i}`,
    why: 'See that it holds',
    detail: '+const price = 5;\n-const price = 4;\n'.repeat(12),
    out: 'ok 1 - it holds\n'.repeat(30),
    folder: '~/shop',
    ...(i % 2 ? { path: `~/shop/part-${i}.mjs`, plus: 12, minus: 12 } : {}),
    ...more,
  });
// The user asks, then they talk it over: words, lists, code, and what they did on the way.
const talk = (count, { steps = 0, size = 500 } = {}) => {
  const out = [];
  for (let n = 1; n <= count; n++) {
    const who = n % 12 === 1 ? 'user' : NAMES[n % 5][0],
      s = NAMES.find(x => x[0] === who);
    if (s && n % 3 === 0) for (let i = 0; i < steps; i++) out.push(act(n - 1, who, i));
    out.push(
      who === 'user'
        ? msg(n, 'user', prose(n, 90).replace(/^##.*\n+/, ''))
        : msg(
            n,
            who,
            prose(n, size + ((n * 37) % size)) +
              (n % 9 === 0 ? `\n\n\`\`\`js\n${'export const price = 5; // a line of code\n'.repeat(8)}\`\`\`` : ''),
            { name: s[1], provider: s[2], model: 'm' },
          ),
    );
  }
  return out;
};
const job = (i, state) => ({
  t: 'job',
  id: `j${i}`,
  title: `${['The menu', 'The price list', 'The opening hours', 'The map', 'The gallery'][i % 5]}, part ${1 + ((i / 5) | 0)}`,
  words: prose(i, 160).replace(/^##.*\n+/, ''),
  n: 1,
  made: iso(1),
  by: state === 'open' ? null : `s-${NAMES[i % 5][0]}`,
  state,
  at: iso(2 + i),
  rounds: 0,
  ...(state === 'done' ? { result: 'It is there and it holds' } : {}),
});
const sheet = i => {
  const w = [1280, 390, 900][i % 3],
    h = [845, 844, 600][i % 3];
  return {
    t: 'sheet',
    id: `s${i}`,
    title: `Page ${i + 1}`,
    by: `s-${NAMES[i % 5][0]}`,
    name: NAMES[i % 5][1],
    seat: NAMES[i % 5][0],
    rev: 1,
    at: iso(i + 1),
    made: iso(i + 1),
    last: NAMES[i % 5][1],
    w,
    h,
    auto: true,
    kind: 'page',
    key: `page ${i}`,
    of: { id: `j${i % 6}`, title: `Work ${1 + (i % 6)}` },
    notes: [],
    vers: [{ rev: 1, at: iso(i + 1), from: iso(i + 1), by: `s-${NAMES[i % 5][0]}`, name: NAMES[i % 5][1], w, h }],
  };
};

export async function seed(data, { long = 1000, frames = 60, threads = 50, setup = {} } = {}) {
  const dir = path.join(data, 'threads'),
    put = (id, events) =>
      writeFile(path.join(dir, `${id}.jsonl`), `${events.map(e => JSON.stringify(e)).join('\n')}\n`);
  await mkdir(dir, { recursive: true });
  await writeFile(
    path.join(data, 'settings.json'),
    JSON.stringify({ ready: true, naming: 'no', own: false, tidy: 0, roomDays: 0, ...setup }),
  );
  await put(LONG, [meta('A long talk'), ...talk(long, { steps: 4 })]);
  await put(TEAM, [
    meta('A team at work'),
    ...talk(60, { steps: 6 }),
    ...Array.from({ length: 24 }, (_, i) => job(i, i < 5 ? 'doing' : i < 7 ? 'check' : i < 12 ? 'open' : 'done')),
  ]);
  await put(WALL, [meta('A full canvas'), ...talk(12), ...Array.from({ length: frames }, (_, i) => sheet(i))]);
  await put(QUIET, [meta('A quiet talk'), ...talk(40, { steps: 3 })]);
  for (let i = 5; i <= threads; i++) await put(id(i), [meta(`Made up ${i}`), ...talk(12 + (i % 9), { steps: 2 })]);
  const wall = path.join(data, 'canvas', WALL);
  await mkdir(wall, { recursive: true });
  const kinds = [0, 1, 2].map(i => {
    const { w, h } = sheet(i),
      k = Math.min(1, 1100 / w);
    return [
      [Math.round(w * k), Math.round(h * k)],
      [480, Math.round((480 * h) / w)],
    ];
  });
  for (let i = 0; i < frames; i++)
    for (const [k, end] of ['', '-s'].entries())
      await writeFile(path.join(wall, `s${i}-1${end}`), png(...kinds[i % 3][k], i + 1));
}
if (process.argv[1] === import.meta.filename) {
  await seed(process.argv[2]);
  console.log('Threads are ready');
}
