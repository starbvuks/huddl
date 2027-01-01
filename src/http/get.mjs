// What the page asks for. One table for all of Huddl, one for what belongs to a thread.
import { KNOWN } from '../links.mjs';
import { mapOf, reelOf, runOf } from '../map.mjs';
import * as opened from '../open.mjs';
import { refresh } from '../platform.mjs';
import * as project from '../project.mjs';
import { tally } from '../recap.mjs';
import { asMarkdown } from '../app/threads.mjs';
import { see } from '../app/see.mjs';
import { hasBringin, plainly } from './post.mjs';
import { GET_DEVICES } from './devices.mjs';
import { attachedFile, canvasFile, madeFile, reportFile } from './files.mjs';

/**
 * One request, with everything a route needs to answer it. Routes for a thread also get `t`, the thread, and `rest`,
 * what comes after its name in the address.
 * @typedef {import('./reply.mjs').Reply & {
 *   app: import('../app/create.mjs').App,
 *   req: import('node:http').IncomingMessage,
 *   res: import('node:http').ServerResponse,
 *   url: URL,
 *   asked: URLSearchParams,
 *   t?: any,
 *   rest?: string[],
 *   b?: any,
 * }} Ask
 */

/** @type {Record<string, (ask: Ask) => any>} */
export const GET = {
  ...GET_DEVICES,
  '/events': ({ app, res, asked }) => {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    app.outbox.add(res, asked.has('parts'));
    if (app.settings.now.ready || app.threads.size) app.measure().catch(() => {});
  },
  '/links/back': signedIn,
  '/api/state': ({ app, json }) => {
    const all = [...app.threads.values()],
      aside = t => t.meta.side && !t.meta.dm;
    return json({
      setup: !app.settings.now.ready && !app.threads.size,
      threads: all.filter(t => !aside(t)).map(t => t.summary()),
      sides: all.filter(t => aside(t) && !t.meta.archived).map(t => t.summary()),
      settings: app.settings.now,
      catalog: app.catalog,
      usage: app.meters(),
      checks: app.build.active,
    });
  },
  '/api/search': ({ app, asked, json }) => json(search(app.threads, asked.get('q') ?? '')),
  '/api/skills': async ({ app, json }) => json(await app.skills.view()),
  '/api/memory': ({ app, json }) => json(app.memory.items),
  '/api/links': ({ app, json }) => json({ ...app.links.now(), known: KNOWN }),
  '/api/links/found': async ({ app, json }) => json(await app.found.view()),
  '/api/learned': ({ app, json }) => {
    const { wisdom } = app.work;
    return json(wisdom.projects().map(p => wisdom.list(p.key)));
  },
  '/api/notes': ({ app, json }) =>
    json(
      [...app.threads.values()]
        .filter(t => app.notes.open(t) && t.mem.items.length)
        .map(t => ({
          thread: t.id,
          title: t.meta.title,
          folder: app.rooms.top(t).meta.folder ?? '',
          asked: t.mem.asked,
          missed: t.mem.missed,
          items: t.mem.items.map(({ id, kind, text, n }) => ({ id, kind, text, n })),
        })),
    ),
  '/api/projects': async ({ app, asked, json }) =>
    json(
      asked.has('named')
        ? { rows: await app.finder.meant(asked.get('named')) }
        : await app.finder.search(asked.get('q') ?? '', asked.has('few') ? 6 : 40),
    ),
  '/api/folders': async ({ app, asked, json }) =>
    json(await (asked.has('new') ? app.finder.toBegin() : app.finder.browse(asked.get('p') ?? ''))),
  '/api/setup': async ({ app, json }) => json(await app.setup.status()),
  '/api/keys': ({ app, json }) => json(app.keys.view()),
  '/api/agents': async ({ app, json }) => {
    await refresh();
    return json(app.agents.view());
  },
  '/api/usage': ({ app, json }) => json(app.meters()),
  '/api/spend': async ({ app, asked, json }) => json(await app.spend.view(Object.fromEntries(asked))),
  '/api/efforts': async ({ app, asked, json, end }) => {
    const p = asked.get('provider');
    return ['kimi', 'opencode'].includes(p) || app.keys.has(p) || app.agents.has(p)
      ? json(await app.providers.efforts(p, asked.get('model')))
      : end(400, 'Bad request');
  },
};

/** `/api/me/PICTURE`: a picture the user chose for themselves. */
export async function myPicture({ app, bytes, end }, id) {
  const picture = await app.me.get(id);
  return picture
    ? bytes(picture.type, picture.b, { 'content-security-policy': "default-src 'none'" })
    : end(404, 'Not found');
}

/** @type {Record<string, (ask: Ask) => any>} */
export const GET_THREAD = {
  canvas: ({ app, t, rest, res }) => canvasFile(app, t, rest, res),
  reports: ({ app, t, rest, res }) => reportFile(app, t, rest, res),
  files: ({ app, t, rest, res }) => attachedFile(app, t, rest, res),
  made: async ({ app, t, rest: [id], req, res, json }) =>
    id ? madeFile(app, t, id, req, res) : json(await app.made.list(t)),
  guest: ({ app, t, json }) => json(app.guests.view(t.id)),
  export: ({ t, end }) =>
    end(200, asMarkdown(t), 'text/markdown', {
      'content-disposition': `attachment; filename="${t.meta.title.replace(/[^\w -]/g, '').trim() || 'thread'}.md"`,
    }),

  // What happened, and how it is going.
  trace: ({ t, rest: [id], asked, json, end }) => {
    const got = id ? t.trace.page(id, asked.has('from') ? +asked.get('from') : undefined) : t.trace.views();
    return got ? json(got) : end(404, 'Not found');
  },
  step: ({ t, rest: [id], json, end }) => {
    const act = t.acts.find(a => a.id === id) ?? t.trace.step(id)?.l;
    return act ? json(act) : end(404, 'Not found');
  },
  map: ({ app: { rooms }, t, asked, json }) => {
    const number = k => {
      const x = asked.get(k);
      return x && Number.isFinite(+x) ? +x : undefined;
    };
    if (asked.has('reel')) return json(reelOf(rooms, t, number('reel')));
    if (asked.has('run')) return json(runOf(rooms, t, number('before')));
    return json(mapOf(rooms, t, number('at')));
  },
  // From a private chat only itself is counted, and never the other way round.
  recap: ({ app: { rooms }, t, asked, json }) => {
    const counted = t.meta.side || t.meta.room ? [t] : rooms.ever(t).filter(r => !r.meta.room?.pair && !r.meta.side);
    return json(tally(counted, asked.get('since')));
  },
  // Conversations with Claude, Codex or T3 Code in this project, and one that was brought in, to read. The user's own, so not where a guest is.
  bringin: async ({ app, t, rest: [id], json, end }) => {
    if (!hasBringin(t)) return end(404, 'Not found');
    if (!id) return plainly(async () => json({ list: await app.bringin.list(t) }))(/** @type {any} */ ({ end }));
    const got = await app.bringin.read(t, id);
    return got ? json(got) : end(404, 'Not found');
  },
  live: ({ app, t, res }) => {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    res.write(': here\n\n');
    return app.live.open(t, res);
  },

  // The folder it works in.
  ide: ({ app, t, rest: [what], asked, json, end, res }) =>
    app.ide.get(t, what, asked, { json, none: () => end(204), res }),
  tree: async ({ app, t, json }) => json(await project.tree(app.places.of(t))),
  text: async ({ app, t, asked, json, end }) => {
    const got = await opened.read(app.places.of(t), asked.get('p'), asked.get('was') ?? '');
    return got ? json(got) : end(204);
  },
  paths: async ({ app, t, asked, json }) => json(await project.paths(app.places.of(t), asked.get('q') ?? '')),
  code: async ({ app, t, json }) => json(await app.places.code(t)),
  pull: async ({ app, t, json }) => json(await project.pull(app.places.of(t))),
  previews: async ({ app, t, json }) => json(await app.places.previews(t)),
  about: async ({ app, t, json }) => json(await app.places.about(t)),
  see: async ({ app, t, asked, json }) =>
    json(
      await see(app, t, {
        url: asked.get('url') ?? '',
        w: asked.get('w'),
        h: asked.get('h'),
        dark: asked.has('dark') ? asked.get('dark') === '1' : undefined,
        el: asked.get('el'),
      }),
    ),
  shells: ({ app, t, json }) => json(app.shells.list(app.rooms.top(t).id)),
  patch: async ({ app, t, asked, end }) => {
    const id = asked.get('copy'),
      job = id && app.places.copiesOf(t).find(j => j.id === id);
    if (id && !job) return end(409, 'That copy has been brought in already.');
    const file = asked.get('file') || undefined,
      hash = asked.get('hash') || undefined;
    return end(200, await project.patch(job ? job.copy.path : app.places.of(t), { file, hash, base: job?.copy.base }));
  },
};

// The app the user connects sends their browser back here after the sign-in.
async function signedIn({ app, asked, end }) {
  const safe = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`),
    tell = (title, text, code = 200) =>
      end(
        code,
        `<!doctype html><meta charset="utf-8"><title>Huddl</title><style>body{font:16px/1.5 system-ui;display:grid;place-content:center;min-height:90vh;margin:0;text-align:center;background:#111;color:#eee}p{color:#aaa;margin:6px 0}@media(prefers-color-scheme:light){body{background:#fff;color:#111}p{color:#666}}</style><b>${title}</b><p>${text}</p>`,
        'text/html',
      );
  try {
    return tell(`${safe(await app.links.back(asked))} is connected`, 'You can close this page and go back to Huddl.');
  } catch (e) {
    return tell('That did not work', safe(e.message), 400);
  }
}

function search(threads, words) {
  const q = words.trim().toLowerCase(),
    hits = [];
  if (q.length > 1)
    for (const t of threads.values())
      for (const m of t.messages.toReversed()) {
        const { text } = [m, ...(m.brought?.asks ?? [])].find(x => x.text.toLowerCase().includes(q)) ?? {};
        if (!text) continue;
        const i = text.toLowerCase().indexOf(q);
        hits.push({
          thread: t.meta.dm ? t.id : (t.meta.side ?? t.id),
          ...(t.meta.side && !t.meta.dm ? { side: t.id } : {}),
          title: t.meta.title,
          n: m.n,
          at: m.at,
          name: m.from === 'user' ? (m.who ?? 'You') : t.name(m.from),
          text: around(text, i),
        });
        if (hits.length > 60) break;
      }
  return hits.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30);
}
// The words before and after a hit, starting with a whole one.
function around(text, i) {
  const cut = i > 40,
    piece = text.slice(Math.max(0, i - 40), i + 160);
  return `${cut ? '…' : ''}${(cut ? piece.replace(/^\S*\s/, '') : piece).replace(/\s+/g, ' ')}`;
}
