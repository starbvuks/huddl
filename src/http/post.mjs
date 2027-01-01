// What the page asks Huddl itself to do. What it asks of one thread is in post-thread.mjs.
import { tidy } from '../../public/arrange.js';
import { LINEUP } from '../app/settings.mjs';
import { createThread, importFirstRoom } from '../app/threads.mjs';
import { KNOWN, pasted } from '../links.mjs';
import { clean as whoAmI } from '../me.mjs';
import { full, refresh } from '../platform.mjs';
import { POST_DEVICES } from './devices.mjs';
import { readBytes } from './reply.mjs';

/** @typedef {import('./get.mjs').Ask} Ask */

/** Lets the user read what went wrong as it is: it is about what they asked for, not a fault. */
/** Conversations from outside belong to the thread itself, and only while nobody else is in it. */
export const hasBringin = t => !t.guest() && !t.meta.room && !t.meta.side && !t.meta.dm;
export const plainly =
  (route, code = 409) =>
  async (/** @type {Ask} */ ask) => {
    try {
      return await route(ask);
    } catch (e) {
      return ask.end(code, e.message);
    }
  };

/**
 * A route that answers nothing did what it was asked to, and the page is told so with an empty answer.
 * @type {Record<string, (ask: Ask) => any>}
 */
export const POST = {
  ...POST_DEVICES,
  // Whether somebody looks at the page.
  '/api/line': ({ app, b, end }) => end(app.outbox.seen(String(b.id), b.seen === true) ? 204 : 404),
  '/api/threads': async ({ app, b, json }) => {
    const folder = b.folder ? await app.places.folder(b.folder) : '',
      t = createThread(app, folder ? { folder } : {});
    if (folder) app.notes.ahead(t);
    if (t.meta.hands && t.meta.files) warmUp(app, t);
    return json(t.detail());
  },
  '/api/folders': async ({ app, b, json }) =>
    json(
      await (b.web
        ? app.finder.bring(b.web, b.in)
        : b.project
          ? app.finder.project({ name: b.name, at: b.in })
          : app.finder.make(b.in, b.name)),
    ),
  '/api/memory': async ({ app: { memory }, b, json, end }) => {
    if (b.do === 'add') await memory.add(b.text);
    else if (b.do === 'edit') await memory.edit(String(b.id), String(b.text ?? ''));
    else if (b.do === 'drop') await memory.drop(String(b.id));
    else return end(400, 'Bad request');
    return json(memory.items);
  },
  '/api/learned': async ({ app, b, end }) => {
    const { wisdom } = app.work;
    if (!wisdom.projects().some(p => p.key === b.key) || typeof b.id !== 'string') return end(404, 'Not found');
    await wisdom.forget(b.key, b.id);
  },
  '/api/notes': ({ app, b, end }) => {
    const t = app.threads.get(b.thread);
    if (!t) return end(404, 'Not found');
    t.commit({ t: 'mem', add: [], gone: b.id === 'all' ? t.mem.items.map(n => n.id) : [String(b.id)] });
  },
  '/api/links': async ({ app: { links, found }, b, json, end }) => {
    const id = String(b.id ?? '');
    if (b.do === 'add')
      for (const x of b.paste ? pasted(String(b.paste).slice(0, 60_000)) : [b])
        await links.add({ name: x.name, url: x.url, command: x.command, args: x.args, keys: x.keys });
    else if (b.do === 'bring') await found.bring(b.ids);
    else if (b.do === 'key') await links.key(id, b.keys);
    else if (b.do === 'who') await links.allow(id, b.who);
    else if (b.do === 'drop') await links.drop(id);
    else if (b.do === 'turn') await links.turn(id, b.on);
    else if (b.do === 'signin') await links.signin(id);
    else if (b.do === 'again') {
      links.calm(id);
      await links.close(id);
      await links.start(id).catch(() => {});
    } else return end(400, 'Nothing to do.');
    return json({ ...links.now(), known: KNOWN });
  },
  '/api/skills': async ({ app, b, json }) => {
    const off = new Set(app.settings.now.skillsOff ?? []);
    for (const id of (Array.isArray(b.ids) ? b.ids : [b.id]).map(String)) {
      if (b.on) off.delete(id);
      else off.add(id);
    }
    await app.settings.change({ skillsOff: [...off].slice(0, 2000) }, { tell: false });
    return json(await app.skills.view());
  },
  '/api/catalog': async ({ app, json }) => json(await app.loadCatalog()),
  '/api/usage': async ({ app, json }) => {
    app.answers.forget();
    await app.measure(true);
    return json(app.meters());
  },
  '/api/budgets': plainly(({ app, b, json, end }) => {
    if (b.seat) {
      const t = app.threads.get(String(b.thread ?? ''));
      if (!t) return end(404, 'Not found');
      app.budgets.own(t, String(b.seat), b.at ?? null);
    } else app.budgets.set(String(b.id ?? ''), String(b.label ?? ''), b.at ?? null);
    return json(app.meters());
  }),
  '/api/keys': plainly(async ({ app, b, json, end }) => {
    if (b.do === 'add') await app.keys.add(b);
    else if (b.do === 'remove') await app.keys.remove(String(b.id));
    else return end(400, 'Bad request');
    app.loadCatalog().catch(() => {});
    return json(app.keys.view());
  }, 400),
  '/api/agents': plainly(async ({ app, b, json, end }) => {
    const { agents, providers, setup } = app;
    let id = String(b.id ?? '');
    if (b.do === 'add') {
      agents.add(id);
      setup.connect(id); // straight on: installed where it is missing, then its sign-in
    } else if (b.do === 'own') id = await agents.own({ name: b.name, line: b.line }, x => providers.tryOut(x));
    else if (b.do === 'remove') {
      agents.remove(id);
      app.loadCatalog(true).catch(() => {});
    } else return end(400, 'Bad request');
    if (b.do === 'own') app.loadCatalog(true).catch(() => {});
    return json({ id, list: agents.view() });
  }, 400),
  '/api/setup': async ask => {
    const { app, b, json, end } = ask,
      { setup } = app,
      id = String(b.id);
    switch (b.do) {
      case 'connect':
        return void setup.connect(id);
      case 'again':
        return void setup.again(id);
      case 'code':
        return void setup.byCode(id);
      case 'update':
        app.providers.renew(); // what runs keeps its own file busy on Windows
        app.providers.afresh();
        return void setup.update(id);
      case 'leave':
        return void setup.leave(id);
      case 'change':
        return void setup.change(id);
      case 'cancel':
        return void setup.cancel(id);
      case 'type':
        return void setup.type(id, String(b.code ?? ''));
      case 'window':
        return void (await setup.inWindow(id, b.out === true));
      case 'check':
        await refresh();
        app.providers.renew();
        app.providers.afresh();
        app.measure(true).catch(() => {});
        return json(await app.loadCatalog(true));
      case 'ready':
        return firstThread(ask);
      default:
        return end(400, 'Bad request');
    }
  },
  '/api/import': async ({ app, json }) => json({ count: await importFirstRoom(app, app.firstRoom) }),
  '/api/me': async ({ app, b, json }) => {
    const was = app.settings.now.me,
      now = whoAmI(b, was);
    if (was?.image && !now.image) await app.me.drop(was.image);
    await app.settings.change({ me: now });
    return json(now);
  },
  '/api/side': async ({ app, b, json }) => {
    await app.settings.change({ side: tidy(b) });
    return json({});
  },
  '/api/settings': async ({ app, b, json }) => {
    await app.settings.change(app.settings.forAll(b));
    if ('tidy' in b) app.tidyUp();
    if ('offscreen' in b) app.quiet.look();
    return json(app.settings.now);
  },
};

/** The user's own picture. It comes as it is, not as JSON. */
export async function changeMyPicture({ app: { me, settings }, req, json, end }) {
  const bytes = await readBytes(req, 2e6);
  if (!bytes) return end(413, 'That picture is too large.');
  const image = await me.put(bytes, settings.now.me?.image);
  await settings.change({ me: { ...settings.now.me, image } });
  return json(settings.now.me);
}

// Claude takes a moment to wake up, so it does while the user is still writing.
function warmUp({ desk, providers }, t) {
  for (const s of t.meta.seats)
    if (s.provider === 'claude')
      providers.ready({
        ...s,
        web: t.meta.web,
        rooms: t.mine(),
        folder: full(t.meta.folder),
        door: desk.door(t.id, s.id),
      });
}
// Setup is done: everyone who is connected gets a seat, and the first thread opens.
// What was installed a moment ago may not name its models yet: it is asked again before anybody is turned away.
async function firstThread({ app, json, end }) {
  const { keys, providers, settings, setup } = app,
    over = Date.now() + 45_000;
  let lineup, connected;
  while (true) {
    const now = await setup.status(),
      catalog = await app.loadCatalog(true);
    lineup = setup.lineup(catalog, LINEUP, now, keys.list);
    connected = keys.list.length || now.some(t => t.ready);
    if (lineup.length || !connected || Date.now() > over) break;
    const why = catalog.filter(p => p.error).map(p => `${p.id}: ${p.error}`);
    console.error('No models yet:', why.join(' / '));
    await new Promise(r => setTimeout(r, 1500));
    providers.renew();
  }
  if (!lineup.length)
    return end(
      400,
      connected
        ? 'It is connected, but it does not name its models yet. Try again in a minute.'
        : 'Connect at least one first.',
    );
  await settings.change({ lineup, ready: true });
  return json(createThread(app).detail());
}
