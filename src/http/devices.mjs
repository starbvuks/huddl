// What the page asks about simulators and phones, and what it does with one. These addresses stand behind the same doors as every other (serve.mjs): this Mac only, this page only. Guests have no way here at all.
import { address } from '../devices/tool.mjs';
import { clean } from '../text.mjs';

const LATE = 6e6, // this much waiting to be sent means the page is behind
  MOVES = ['set', 'press', 'close', 'reset'],
  // How each thing is held against what may be asked for: only plain words get further.
  VALUE = {
    look: v => (v === 'dark' ? 'dark' : 'light'),
    text: String,
    turn: v => (['portrait', 'landscape'].includes(v) ? v : 'next'),
    bar: v => v === true,
    memory: () => true,
    place: v => {
      if (!v) return null;
      const [lat, lng] = [Number(v.lat), Number(v.lng)];
      if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) throw new Error('That is not a place.');
      return { lat, lng };
    },
    may: v => ({ what: String(v?.what), how: String(v?.how), app: String(v?.app) }),
  };
const folderOf = (app, id) => {
  const t = app.threads.get(String(id ?? ''));
  return t && !t.guest() ? app.devices.folder(t) : '';
};
/** The user keeps a picture of the screen: it lies with the files of the thread and goes up on the canvas, with what they said about a spot. */
async function keep(app, b) {
  const { canvas, devices, files, threads } = app,
    t = threads.get(String(b.thread ?? ''));
  if (!t || t.guest()) throw new Error('Open a thread first.');
  const d = await devices.awake(String(b.id)),
    { bytes, app: front } = b.frozen ? frozen(devices, b) : await devices.shot(d.id),
    title = `${front && front !== 'com.apple.springboard' ? front.split('.').at(-1) : 'Screen'} on ${d.name}`,
    file = await files.add(t.id, `${title}.png`, bytes);
  devices.keep(t.id, { file: file.id, title, by: 'user', device: d.name });
  const s = canvas.add(t, file, title);
  return { t, sheet: s.id, rev: s.rev, src: `/api/threads/${t.id}/files/${file.id}`, title };
}
// While somebody writes a comment the screen may move on. What they comment on is the picture they see, which waits here.
function frozen(devices, b) {
  const f = devices.still?.get(String(b.frozen));
  if (!f || f.id !== b.id) throw new Error('That picture is gone. Point at the spot again.');
  return f;
}

/** @type {Record<string, (ask: import('./get.mjs').Ask) => any>} */
export const GET_DEVICES = {
  '/api/devices': async ({ app, asked, json }) =>
    json(await app.devices.view(folderOf(app, asked.get('thread')), asked.get('thread') ?? '')),
  '/api/devices/builds': async ({ app, asked, json }) =>
    json(await app.devices.builds(folderOf(app, asked.get('thread')))),
  '/api/devices/apps': ({ app, asked, json, end }) =>
    told(end, async () => json(await app.devices.does(asked.get('id'), 'apps'))),
  '/api/devices/state': ({ app, asked, json, end }) =>
    told(end, async () =>
      json({ ...(await app.devices.does(asked.get('id'), 'state')), app: await app.devices.front(asked.get('id')) }),
    ),
  '/api/devices/tree': ({ app, asked, json, end }) =>
    told(end, async () => json(await app.devices.tree(asked.get('id')))),
  // One picture. With `hold` it is kept for a while, so that a comment is about exactly this one.
  '/api/devices/shot': ({ app: { devices }, asked, end }) =>
    told(end, async () => {
      const id = asked.get('id'),
        s = await devices.shot(id),
        hold = asked.get('hold');
      if (hold) {
        devices.still ??= new Map();
        devices.still.set(hold.slice(0, 40), { id, ...s });
        while (devices.still.size > 4) devices.still.delete(devices.still.keys().next().value);
      }
      return end(200, s.bytes, s.bytes[0] === 0x89 ? 'image/png' : 'image/jpeg');
    }),
  // The screen as it moves, and between the pictures what the page has to know. It ends when the page goes.
  '/api/devices/live': ({ app: { devices }, asked, res, end }) =>
    told(end, async () => {
      let view = null,
        late = false;
      const early = [],
        take = b => {
          if (!res.headersSent) return void early.push(b);
          if (late && res.writableLength > LATE / 4) return; // these pictures are lost, and a whole one follows
          if (late) {
            late = false;
            view?.again();
            return;
          }
          res.write(b);
          late = res.writableLength > LATE;
        };
      view = await devices.watch(asked.get('id'), {
        key: String(asked.get('view') ?? '').slice(0, 40),
        jpeg: asked.has('jpeg'),
        take,
      });
      res.on('close', view.stop);
      if (res.destroyed) return view.stop();
      res.writeHead(200, {
        'content-type': 'application/octet-stream',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      });
      res.flushHeaders();
      for (const b of early.splice(0)) res.write(b);
    }),
};
const told = async (end, f) => {
  try {
    return await f();
  } catch (e) {
    return end(409, e.message);
  }
};

const DO = {
  input: ({ devices }, b) => devices.input(b.id, b.list),
  boot: async ({ devices }, b) => void (await devices.boot(b.id)),
  off: ({ devices }, b) => devices.shut(b.id, { user: true }),
  take: ({ devices }, b) => devices.take(b.id),
  give: ({ devices }, b) => devices.give(b.id),
  logs: async ({ devices }, b) => ({ app: await devices.logs(b.id, String(b.view), b.on === true) }),
  open: async (app, b) => {
    const folder = folderOf(app, b.thread);
    let what = b.app;
    if (b.file) {
      // Only something that was built out of the folder of this thread, by the list Huddl made of it.
      if (!(await app.devices.builds(folder)).some(x => x.file === b.file))
        throw new Error('That is not there any more.');
      what = (await app.devices.install(b.id, b.file)) || what;
    }
    await app.devices.open(b.id, String(what ?? ''), { by: 'user', thread: String(b.thread ?? ''), folder });
    return { app: what };
  },
  link: ({ devices }, b) => devices.does(b.id, 'link', address(b.url)),
  push: ({ devices }, b) =>
    devices.does(b.id, 'push', String(b.app), {
      aps: { alert: { title: clean(b.title, 80), body: clean(b.text, 300) }, sound: 'default' },
    }),
  change: ({ devices }, b) => {
    if (!Object.hasOwn(VALUE, b.what)) throw new Error('That cannot be set here.');
    return devices.does(b.id, 'set', b.what, VALUE[b.what](b.to));
  },
  move: ({ devices }, b) => {
    if (!MOVES.includes(b.what) || b.what === 'set') throw new Error('That cannot be done here.');
    return devices.does(b.id, b.what, String(b.to));
  },
  keep: async (app, b) => {
    const { t: _, ...k } = await keep(app, b);
    return k;
  },
  comment: async (app, b) => {
    const { canvas, threads } = app,
      text = String(b.text ?? '').trim();
    if (text.length < 2) throw new Error('Write the comment, in text.');
    const t = threads.get(String(b.thread ?? '')),
      k = b.sheet ? { t, sheet: String(b.sheet) } : await keep(app, b);
    if (!k.t || k.t.guest()) throw new Error('Open a thread first.');
    k.t.go();
    const s = canvas.find(k.t, k.sheet),
      n = canvas.comment(k.t, s, {
        by: 'user',
        name: 'You',
        text: b.about ? `${text}\n(on ${clean(b.about, 160)})` : text,
        x: b.x,
        y: b.y,
      });
    return { sheet: s.id, rev: s.rev, note: n.id };
  },
  film: async (app, b) => {
    const bytes = await app.devices.film(b.id, b.on === true);
    if (!bytes) return {};
    const t = app.threads.get(String(b.thread ?? ''));
    if (!t || t.guest()) throw new Error('Open a thread first.');
    const d = await app.devices.find(b.id),
      title = `Film of ${d.name}`,
      file = await app.files.add(t.id, `${title}.mp4`, bytes);
    app.devices.keep(t.id, { file: file.id, title, by: 'user', device: d.name });
    return { title };
  },
};
/** Everything the page does with a device comes in here, with a name for it in `do`. */
export const POST_DEVICES = {
  '/api/devices': ({ app, b, json, end }) =>
    told(end, async () => {
      if (typeof b.id !== 'string' || !Object.hasOwn(DO, b.do)) return end(400, 'Bad request');
      const r = await DO[b.do](app, b);
      return r === undefined ? end(204) : json(r ?? {});
    }),
};
