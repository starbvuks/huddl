// What a guest may see and do in the one thread that is shared with them. src/guests.mjs is the door, this is what is behind it.
import { addFile, attachedFile, canvasFile, reportFile } from '../http/files.mjs';
import { page } from '../http/page.mjs';
import { PAGE_POLICY, replyTo } from '../http/reply.mjs';
import { emoji } from '../post.mjs';
import { say, stopAll } from './talk.mjs';
import { catchUp } from './threads.mjs';

/** @param {import('./create.mjs').App} app */
export const visitors = app => ({
  page,
  headers: { 'content-security-policy': PAGE_POLICY },
  serve: {
    // Only what was made in the talk itself: no files on this computer, nothing from rooms or private chats.
    get: (t, parts, _url, _req, res) => {
      const rest = parts.slice(4);
      if (parts[3] === 'canvas') return canvasFile(app, t, rest, res, true);
      if (parts[3] === 'reports') return reportFile(app, t, rest, res);
      if (parts[3] === 'files') return attachedFile(app, t, rest, res);
      return replyTo(res).end(404, 'Not found');
    },
    skip: (t, b) => {
      const ns = (Array.isArray(b.ns) ? b.ns : []).filter(Number.isInteger).slice(0, 200);
      if (ns.length) t.skip(ns);
    },
    digest: async t => {
      if (t.messages.length) await catchUp(app, t);
    },
    // The names of the models that spoke here. Which others the user has is not for guests.
    names: t => {
      const used = new Set([...t.messages, ...t.meta.seats].map(x => `${x.provider} ${x.model}`)),
        named = p => p.models.filter(m => used.has(`${p.id} ${m.id}`)).map(({ id, name }) => ({ id, name }));
      return app.catalog?.map(p => ({ id: p.id, models: named(p) })).filter(p => p.models.length) ?? null;
    },
    made: async (t, id) => {
      if (id) return /^\d+-\d+$/.test(id) ? app.made.sourceOf(t, id) : undefined;
      const list = await app.made.list(t);
      return list
        .filter(f => f.thread === t.id && f.type !== 'file')
        .map(({ folder, path, ...f }) => ({ ...f, place: '' }));
    },
    upload: (t, req) => addFile(app, t, req),
    say: (t, b, name) => say(app, t, b, name),
    stop: t => stopAll(app, t),
    more: t => t.more(),
    react: (t, b) => {
      const kind = ['spark', 'agree', 'doubt'].includes(b.kind) ? b.kind : emoji(b.kind);
      if (kind && Number.isInteger(b.n)) t.note('guest', { kind, n: b.n });
    },
    comment: (t, b, name) => {
      const s = app.canvas.find(t, b.id);
      if (s.auto) return;
      t.go();
      app.canvas.comment(t, s, { by: 'guest', name, text: b.text, x: b.x, y: b.y });
    },
  },
});
