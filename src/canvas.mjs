// The canvas: a board of everything visual that is being made. Pages, pictures and drawings go up by themselves (src/frames.mjs); a sketch can be put up by hand. Whoever makes something keeps changing it; everyone else, and the user, pins comments on it.
import { readFile } from 'node:fs/promises';
import { soul } from './rooms.mjs';
import { ID, kindOf } from './files.mjs';
import { clean } from './text.mjs';
import { ACTIONS } from './canvas-actions.mjs';
import { MOST, from } from './sheet.mjs';
import { SCAN, spotOf, spotted, uri } from './marks.mjs';
import { madeOn, placeOf } from '../public/place.js';
// What is drawn can run its own scripts but reaches nothing: no internet, no storage, no room.
export const SEALED =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; form-action 'none'; base-uri 'none'";
export class Canvas {
  // gather: how long whoever makes it waits for the next comment, so that several in a row reach them as one.
  constructor({ rooms, files, shot = null, page = null, frames = null, gather = 0 }) {
    this.rooms = rooms;
    this.files = files;
    this.shot = shot;
    this.page = page;
    this.frames = frames;
    this.gather = gather;
    this.shots = new Map();
    this.due = new Map();
  }
  all(t) {
    return this.rooms.top(t).sheets;
  }
  live(t) {
    return this.all(t).filter(s => !s.gone);
  }
  hand(t) {
    return this.live(t).filter(s => !s.auto);
  }
  find(t, id) {
    const s =
      this.live(t).find(s => s.id === clean(id, 20)) ??
      this.live(t).find(s => s.title.toLowerCase() === clean(id, 80).toLowerCase());
    if (!s)
      throw new Error(
        `There is nothing on the canvas with that id. ${this.live(t).length ? `There now:\n${this.list(t)}` : 'It is empty.'}`,
      );
    return s;
  }
  open(s) {
    return s.notes.filter(n => !n.done);
  }
  list(t) {
    return this.live(t)
      .map(s => this.line(s))
      .join('\n');
  }
  line(s) {
    const n = this.open(s).length;
    return `- ${s.id} "${s.title}" by ${s.name}, version ${s.vers?.length || s.rev}, ${s.w} wide${s.page ? `, the page ${s.page.route}` : ''}${n ? `, ${n} open comment${n > 1 ? 's' : ''}` : ''}`;
  }
  // What everyone is told without asking: what was put up by hand and what has a comment waiting. The rest fills in by itself and would only be read over and over.
  brief(t) {
    const l = this.live(t).filter(s => !s.auto || this.open(s).length);
    return [
      ...l.map(s => this.line(s)),
      ...(this.live(t).length > l.length ? ['- and pages and pictures made here, which go up by themselves'] : []),
    ].join('\n');
  }
  // Everyone hears that something changed; only the maker is woken, and only by a comment.
  hear(t, but, text) {
    for (const r of this.rooms.family(t))
      if (!r.meta.room?.pair) for (const s of r.meta.seats) if (soul(r, s) !== but && !s.away) r.quiet(s.id, text);
  }
  save(t, s) {
    this.rooms.top(t).sheet(s);
    return s;
  }
  // Pictures in a page are written as src="file:ID", with the id of an attachment here, and travel inside it.
  async whole(t, s) {
    if (s.file || s.auto) {
      const b = await this.picture(t, s);
      return `<!doctype html><meta charset="utf-8"><style>html,body{margin:0}img{display:block;width:100%}</style>${b ? `<img alt="" src="${uri(b)}">` : ''}`;
    }
    let out = s.html;
    for (const id of new Set([...out.matchAll(/file:([a-f0-9]{12}\.[a-z0-9]{1,8})/g)].map(m => m[1]))) {
      if (!ID.test(id)) continue;
      let b = null;
      for (const at of [this.rooms.top(t), ...this.rooms.family(t)])
        if ((b ??= await readFile(this.files.at(at.id, id)).catch(() => null))) break;
      if (b)
        out = out.replaceAll(
          `file:${id}`,
          `data:image/${id.split('.')[1].replace('jpg', 'jpeg')};base64,${b.toString('base64')}`,
        );
    }
    const seal = `<meta http-equiv="Content-Security-Policy" content="${SEALED}">`;
    return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">${seal}<script>addEventListener('error', e => { window.__trouble ??= String(e.message).slice(0, 300); });</script>${out.replace(/^\s*<!doctype[^>]*>/i, '')}`; // the seal comes before anything the page can say
  }
  // The picture itself, where it is one.
  async picture(t, s) {
    return s.auto
      ? (this.frames?.pic(t, s.id, s.rev) ?? null)
      : readFile(this.files.at(s.file.at, s.file.id)).catch(() => null);
  }
  // For the board: a version of something, large or small. What was put up by hand gets its pictures the first time someone looks.
  async pic(t, id, rev, small) {
    const s = this.all(t).find(s => s.id === id);
    if (!s || !this.frames) return null;
    const had = await this.frames.pic(t, id, rev, small);
    if (had || s.auto || rev !== s.rev) return had;
    await (s.file ? this.picture(t, s).then(b => b && this.frames.drawn(t, s, b)) : this.look(t, s));
    return this.frames.pic(t, id, rev, small);
  }
  // One spot of it from close by, marked.
  async spot(t, s, n) {
    if (!this.shot) return null;
    const rev = placeOf(n, s) ? s.rev : madeOn(n, s),
      at = placeOf(n, s, rev),
      { w, h } = s.vers?.find(v => v.rev === rev) ?? s,
      src =
        rev !== s.rev
          ? await this.frames?.pic(t, s.id, rev)
          : s.html
            ? await this.look(t, s).then(p => p && Buffer.from(p.png, 'base64'))
            : await this.picture(t, s);
    if (!src || !at) return null;
    const W = 720,
      H = 480,
      k = Math.max(W / w, Math.min(1.4, W / Math.min(w, 760))),
      y = Math.min(Math.max(0, h * k - H), Math.max(0, (at.y / 100) * h * k - H / 2)),
      x = Math.min(Math.max(0, w * k - W), Math.max(0, (at.x / 100) * w * k - W / 2));
    return this.shot({
      w: W,
      h: H,
      html: `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;overflow:hidden;background:#888}img{position:absolute;left:${-x}px;top:${-y}px;width:${w * k}px}i{position:absolute;left:${(at.x / 100) * w * k - x - 17}px;top:${(at.y / 100) * h * k - y - 17}px;width:28px;height:28px;border:3px solid #ff2d78;border-radius:50%;box-shadow:0 0 0 2px #fff,inset 0 0 0 2px #fff}</style><img src="${uri(src)}"><i></i>`,
    }).catch(() => null);
  }
  async look(t, s) {
    if (s.auto) {
      const b = await this.picture(t, s);
      return b && { png: b.toString('base64'), type: kindOf(b)[0] };
    }
    if (!this.shot) return null;
    const key = `${s.id} ${s.rev}`,
      had = this.shots.get(key);
    if (had) return had;
    const p = this.whole(t, s)
      .then(html => this.shot({ html, w: s.w, h: s.h, look: SCAN }))
      .catch(() => null);
    this.shots.set(key, p);
    if (this.shots.size > 30) this.shots.delete(this.shots.keys().next().value);
    const got = await p;
    if (!got) this.shots.delete(key);
    else if (this.frames) await this.frames.drawn(t, s, Buffer.from(got.png, 'base64'), got.said).catch(() => {});
    return got;
  }
  async seen(t, s, text) {
    const p = await this.look(t, s);
    return {
      content: [
        {
          type: 'text',
          text: `${text}${p?.trouble ? `\nIts script stopped with: ${p.trouble}` : ''}${p ? '\nThis is how it looks.' : ''}`,
        },
        ...(p ? [{ type: 'image', data: p.png, mimeType: p.type ?? 'image/png' }] : []),
      ],
    };
  }
  // What each action does is in canvas-actions.mjs.
  async tool(t, by, a) {
    const seat = t.seat(by);
    if (!Object.hasOwn(ACTIONS, a.action)) throw new Error('Actions: look, read, put, edit, comment, settle, remove.');
    return ACTIONS[a.action](this, { t, by, seat, me: soul(t, seat), a });
  }
  settle(t, s, id, done, { by = 'user', name = 'You', said = '' } = {}) {
    const words = clean(said, 300);
    return this.save(t, {
      ...s,
      notes: s.notes.map(n =>
        n.id === id
          ? {
              ...n,
              done,
              ended: done ? { by, name, at: new Date().toISOString() } : null,
              ...(words ? { said: words } : {}),
            }
          : n,
      ),
    });
  }
  // Where the user put it, it stays. Without a place it goes back into the row it belongs to.
  move(t, id, x, y) {
    const s = this.find(t, id),
      n = v => Math.round(Math.min(60_000, Math.max(-60_000, +v)));
    if (x !== null && !(Number.isFinite(+x) && Number.isFinite(+y))) throw new Error('That is not a place.');
    return this.save(t, { ...s, x: x === null ? null : n(x), y: x === null ? null : n(y) });
  }
  // Something the user puts up. It is everyone's to change.
  add(t, file, title) {
    if (!ID.test(String(file?.id ?? '')) || !/^image\/(png|jpeg|webp|gif)$/.test(file.type ?? ''))
      throw new Error('Only a picture can go up this way.');
    if (this.hand(t).length >= MOST) throw new Error('The canvas is full. Take something down first.');
    const w = Math.min(1920, Math.max(280, Math.round(+file.w) || 1280)),
      s = this.save(t, {
        id: crypto.randomUUID().slice(0, 4),
        title: clean(title, 80) || 'A picture',
        by: 'user',
        name: 'The user',
        seat: 'user',
        rev: 1,
        at: new Date().toISOString(),
        last: 'The user',
        w,
        h: Math.min(6000, Math.max(120, Math.round((w * (+file.h || w * 0.66)) / (+file.w || w)))),
        open: true,
        made: new Date().toISOString(),
        of: { id: '', title: '' },
        file: { id: file.id, at: t.id, type: file.type },
        notes: [],
      });
    this.hear(t, 'user', `The user put a picture "${s.title}" (${s.id}) up on the canvas.`);
    return s;
  }
  restore(t, id) {
    const s = this.all(t).find(s => s.id === clean(id, 20) && s.gone && !s.void);
    if (!s) throw new Error('That one is not there any more.');
    if (this.hand(t).length >= MOST) throw new Error('The canvas is full. Take something down first.');
    this.save(t, { ...s, gone: false, at: new Date().toISOString() });
    this.hear(t, 'user', `The user brought "${s.title}" (${s.id}) back to the canvas.`);
    return s;
  }
  // A picture anywhere in the chat, by the address it is shown under: the file itself, and who made it.
  async source(t, src) {
    const [, at, kind, id] = String(src).match(/^\/api\/threads\/([\w-]+)\/(files|made)\/([\w.-]+)(?:\?.*)?$/) ?? [],
      from = this.rooms.family(t).find(x => x.id === at);
    if (!from) return null;
    if (kind === 'files') {
      if (!ID.test(id)) return null;
      const m = from.messages.find(m => m.files?.some(f => f.id === id)),
        act = !m && from.acts.find(a => a.file?.id === id);
      if (!m && !act) return null;
      return {
        file: this.files.at(from.id, id),
        by: m ? m.from : act.by,
        title: m ? m.files.find(f => f.id === id).name : act.title,
        key: `shared ${id}`,
      };
    }
    const file = await this.made.file(from, id).catch(() => null),
      item = file && (await this.made.list(from)).find(x => x.id === id);
    return file && { file, by: item?.by ?? 'user', title: item?.title ?? file.split(/[\\/]/).pop(), key: `made ${id}` };
  }
  // That picture as something on the canvas, so that a comment has something to stay on. With look it only says whether it is there.
  async onCanvas(t, src, look = false) {
    if (!this.frames?.counts(t)) return { private: true };
    const [, id, rev] = String(src).match(/\/canvas\/([\w-]+)\/(\d+)/) ?? [];
    if (id) return { id, rev: +rev };
    const a = await this.source(t, src);
    if (!a) return null;
    if (look) return (await this.frames.held(t, a.file)) ?? {};
    const who = this.frames.who(t, a.by) ?? { by: 'user', name: 'The user', seat: 'user' };
    return this.frames.adopt(t, a.file, {
      ...who,
      of: this.frames.of(t, { by: a.by }),
      key: a.key,
      title: clean(a.title, 80).replace(/\.\w{3,4}$/, ''),
    });
  }
  // rev: the version they were looking at, when that is not the newest.
  comment(t, s, { by, name, text, x = null, y = null, rev = s.rev }) {
    const said = String(text ?? '')
      .trim()
      .slice(0, 1200);
    if (said.length < 2) throw new Error('Write the comment, in text.');
    const to = by === 'user' || s.by !== by ? this.reach(t, s) : null, // on the user's own picture it is still something to do for somebody
      n = {
        id: crypto.randomUUID().slice(0, 4),
        by,
        name,
        text: said,
        ...(spotOf(x, y) ?? { x: null, y: null }),
        at: new Date().toISOString(),
        rev: s.vers?.some(v => v.rev === rev) ? rev : s.rev,
        told: false,
        ...(to ? { to } : {}),
      };
    this.save(t, { ...s, notes: [...s.notes, n].slice(-80) });
    this.anchored = this.frames?.anchor(t, s.id, n.id).catch(() => {});
    this.pass(t, s.id, by);
    return n;
  }
  // The user takes back a comment of their own.
  unsay(t, s, id) {
    this.save(t, { ...s, notes: s.notes.filter(n => n.id !== id || n.by !== 'user') });
  }
  // The same comment, on the place that was meant.
  aim(t, s, n, at, text) {
    const said = String(text ?? '').trim(),
      { on, now, ...rest } = n,
      next = { ...rest, ...(at ?? {}), rev: s.rev, ...(said.length > 1 ? { text: said.slice(0, 1200) } : {}) };
    this.save(t, { ...s, notes: s.notes.map(x => (x.id === n.id ? next : x)) });
    this.anchored = this.frames?.anchor(t, s.id, n.id).catch(() => {});
    return next;
  }
  // Somebody who goes over a picture leaves one comment after the other. They arrive together, a moment after the last one, and at the latest after five times that.
  pass(t, id, by) {
    if (!this.gather) return void Promise.resolve(this.anchored).then(() => this.told(t, id, by)); // after what it is on was found, which is part of the message
    const key = `${this.rooms.top(t).id} ${id} ${by}`,
      had = this.due.get(key),
      first = had?.first ?? Date.now(),
      timer = setTimeout(
        () => {
          this.due.delete(key);
          this.told(t, id, by);
        },
        Math.min(this.gather, Math.max(0, first + 5 * this.gather - Date.now())),
      );
    clearTimeout(had?.timer);
    timer.unref?.();
    this.due.set(key, { first, timer });
  }
  told(t, id, by) {
    const s = this.live(t).find(s => s.id === id),
      fresh = s?.notes.filter(n => n.told === false && n.by === by && !n.done) ?? [];
    if (!fresh.length) return;
    this.save(t, { ...s, notes: s.notes.map(n => (fresh.includes(n) ? { ...n, told: true } : n)) });
    const user = by === 'user',
      to = fresh.at(-1).to,
      many = fresh.length > 1,
      which = `"${s.title}" (${s.id})`,
      line = many
        ? `${user ? 'The user' : fresh[0].name} left ${fresh.length} comments on ${which}:\n${fresh.map((n, i) => `${i + 1}. (${n.id})${spotted(n, s)}: ${n.text}`).join('\n')}`
        : `${user ? 'The user' : fresh[0].name} commented on ${which}${spotted(fresh[0], s)}: ${fresh[0].text}`,
      eye = fresh.find(n => n.x !== null);
    if (to)
      this.rooms.tell(
        t,
        to,
        `${line}${from(s)}\n${s.by === to ? `${many ? 'They are' : 'It is'} yours.` : s.by === 'user' ? "The picture is the user's own, and this is for you to act on." : 'Whoever made it is not here, so it falls to you.'} ${user ? 'Do it now' : 'Do it now if they are right, or say why not'}${s.auto ? '; the canvas shows the change by itself' : ', with the tool canvas'}. ${eye ? `canvas look with id ${s.id} and comment ${eye.id} shows you the spot${many ? ', and so for each of them' : ''}. ` : ''}Then settle ${many ? 'each comment' : `the comment (${fresh[0].id})`} and say in text, in a few words, what you did.`,
      );
    if (user) this.hear(t, to ?? s.by, line);
  }
  // Comments that were written just before Huddl went down are still passed on.
  wake(t) {
    for (const s of this.live(t))
      for (const by of new Set(s.notes.filter(n => n.told === false && !n.done).map(n => n.by))) this.pass(t, s.id, by);
  }
  // Whoever makes it. If they are not here any more, it goes to whoever leads, or to the first one who can hear it.
  reach(t, s) {
    const all = this.rooms.people(t),
      on = p => p.in.length && !p.seat.ice;
    if (all.some(p => p.id === s.by && on(p))) return s.by;
    const top = this.rooms.top(t),
      lead = top.lead && soul(top, top.seat(top.lead.id) ?? { id: top.lead.id });
    return (all.find(p => p.id === lead && on(p)) ?? all.find(on))?.id ?? s.by;
  }
}
