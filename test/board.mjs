// A thread with two people in it and a small site, whose pages are "photographed" without a browser. For the tests of the canvas and of what a message shows.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import path from 'node:path';
import { Frames } from '../src/frames.mjs';
import { Canvas } from '../src/canvas.mjs';
import { Rooms } from '../src/rooms.mjs';
import { Thread } from '../src/thread.mjs';
import { Files } from '../src/files.mjs';
import { png } from '../src/art.mjs';

export const wait = ms => new Promise(r => setTimeout(r, ms)),
  until = async f => {
    for (let i = 0; i < 400 && !f(); i++) await wait(5);
    assert.ok(f(), String(f));
  };
export const paint = (shade, w = 240, h = 180) => png(Buffer.alloc(w * h * 3, shade), w, h);
export async function board(t, more = {}) {
  const base = await realpath(await mkdtemp(path.join(import.meta.dirname, '.tmp-'))),
    data = path.join(base, 'data'),
    site = path.join(base, 'site');
  await mkdir(site);
  await mkdir(path.join(base, 'other'));
  const threads = new Map(),
    prompts = [],
    shots = [],
    ports = new Map([
      [5173, site],
      [6000, path.join(base, 'other')],
    ]);
  let shade = 10,
    n = 0;
  const agentFor = s => ({
    fresh: true,
    abort() {},
    reset() {},
    async turn(p) {
      prompts.push({ who: s.id, p });
      await wait(2);
      return 'PASS';
    },
  });
  const open = (id, defaults) => {
    const x = new Thread({
      id,
      defaults,
      agentFor,
      emit: (type, d) => frames.saw(type, threads.get(d.thread ?? id), d),
      save() {},
      settleMs: 2,
      graceMs: 20,
      top: () => rooms.top(x),
      kin: () => rooms.family(x),
      canvas: y => canvas.brief(y),
      rested() {},
      present: () => Date.now(),
      held: () => false,
    });
    threads.set(id, x);
    return x;
  };
  const rooms = new Rooms({ threads, create: extra => open(`room-${++n}`, extra), catalog: () => [] }),
    files = new Files(data);
  const page = async job => {
    shots.push(job);
    const sign = Buffer.alloc(3456, h.shade ?? (shade += 20)).toString('base64');
    return {
      jpg: paint(shade % 250).toString('base64'),
      small: paint(shade % 250).toString('base64'),
      sign,
      w: job.w,
      h: 1200,
      url: h.sends?.(job.url) ?? job.url,
      title: h.title ?? '',
      said: h.said ?? '',
    };
  };
  const frames = new Frames({
      data,
      rooms,
      files,
      page,
      places: () => [site],
      serving: async () => ports,
      at: dir => `http://127.0.0.1:1/${path.basename(dir)}/`,
      waitMs: 5,
      ...more,
    }),
    canvas = new Canvas({ rooms, files, frames });
  const main = open('main', {
    title: 'Bakery',
    folder: site,
    seats: [
      { id: 'ann', name: 'Ann', provider: 'a', model: 'm' },
      { id: 'bob', name: 'Bob', provider: 'b', model: 'm' },
    ],
    depth: 1,
    hands: false,
  });
  t.after(async () => {
    await frames.settled();
    for (const x of threads.values()) x.halt();
    await rm(base, { recursive: true, force: true });
  });
  let id = 0;
  const step = async (by, a, on = main) => {
    on.act({
      id: `a${++id}`,
      by,
      at: new Date().toISOString(),
      began: new Date(Date.now() - 100).toISOString(),
      ms: 200,
      state: 'done',
      title: '',
      warn: [],
      folder: site,
      ...a,
    });
    await frames.settled();
  };
  const h = {
    base,
    data,
    site,
    threads,
    prompts,
    shots,
    ports,
    frames,
    canvas,
    main,
    rooms,
    step,
    open,
    up: () => main.sheets.filter(s => !s.gone),
  };
  return h;
}
