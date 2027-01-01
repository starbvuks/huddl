// What the page asks of one thread: `/api/threads/ID/NAME`. A route that answers nothing did what it was asked to.
import { board } from '../board.mjs';
import * as opened from '../open.mjs';
import { HOME, WIN } from '../platform.mjs';
import * as project from '../project.mjs';
import { soul } from '../rooms.mjs';
import { say, sayAgain, stopAll, talkOf } from '../app/talk.mjs';
import { branchOff, catchUp, sideChat } from '../app/threads.mjs';
import { emoji } from '../post.mjs';
import { MOST_PEOPLE } from '../../public/tones.js';
import { connect, part } from '../together.mjs';
import { hasBringin, plainly } from './post.mjs';

/** @typedef {import('./get.mjs').Ask} Ask */

const BAD = 'Bad request',
  GONE = 'They are not in this room.',
  ANSWERED = 'That was already answered.',
  NO_MESSAGE = 'That message is not here any more.';

/** Changes the thread itself: its name, its people, its folder, what may be done in it. */
export async function edit({ app, t, b, end }) {
  const { copies, desk, places, rooms, settings } = app,
    p = settings.forThread(b);
  if (typeof b.folder === 'string')
    Object.assign(p, { folder: b.folder ? await places.folder(b.folder) : '', own: null });
  if (p.folder && b.began === true) p.began = p.folder;
  if (p.archived === false && t.meta.archived) p.back = new Date().toISOString();
  if (p.seats) p.seats = p.seats.map(s => sameSeat(t.seat(s.id), s, b.about?.[s.id]));
  if (p.seats?.some(s => s.ice) && !p.seats.some(s => !s.muted && s.away !== 'left'))
    return end(409, 'Somebody has to stay awake. Bring one back first.');

  if (p.archived && t.meta.room) rooms.close(t);
  else {
    const before = new Map(t.meta.seats.map(x => [x.id, x]));
    t.edit(p);
    if (p.archived && t.meta.own) copies.tidy(t.meta.own).catch(() => {});
    if (p.archived) for (const r of rooms.family(t)) if (r !== t) rooms.close(r);
    for (const s of p.seats ?? []) changedEverywhere(rooms, t, before.get(s.id), s);
  }
  // What the user allows here holds in the rooms too.
  const shared = ['hands', 'access', 'web', 'files', 'rooms', 'memory', 'folder', 'own'].filter(k => k in p),
    withRooms = [...rooms.family(t), ...rooms.dms(t)];
  if (!t.meta.room && !t.meta.side && shared.length)
    for (const r of withRooms) if (r !== t) r.edit(Object.fromEntries(shared.map(k => [k, p[k]])));
  if (p.seats && !t.meta.side) rooms.follow(t);
  if ('access' in p) for (const r of places.everyRoom(t)) desk.release(r);
  if (b.hands === false) for (const r of t.meta.room || t.meta.side ? [t] : withRooms) desk.clear(r);
}
// The page knows only a part of what a seat carries. The rest stays with whoever sat there already.
const CARRIED = ['soul', 'about', 'part', 'notes', 'known', 'away', 'mark', 'image', 'ice'];
const sameSeat = (old, seat, about) =>
  old
    ? {
        ...Object.fromEntries(CARRIED.filter(k => old[k] !== undefined).map(k => [k, old[k]])),
        ...seat,
        ...(old.ice ? { muted: true } : {}),
        ...(typeof about === 'string' ? { about: about.trim().slice(0, 600) } : {}),
      }
    : seat;
// What someone takes along into every room they sit in: who they are and which model they run on.
const WORN = ['name', 'color', 'provider', 'model', 'effort', 'fast'];
function changedEverywhere(rooms, t, before, now) {
  const other = before ? WORN.filter(k => before[k] !== now[k]) : [];
  if (!other.length) return;
  const who = soul(t, now),
    look = Object.fromEntries(other.map(k => [k, now[k]]));
  for (const r of rooms.family(t))
    if (r !== t && rooms.seatOf(r, who)) r.people(r.meta.seats.map(s => (soul(r, s) === who ? { ...s, ...look } : s)));
}

/** @type {Record<string, (ask: Ask) => any>} */
export const POST_THREAD = {
  /* ---------- the talk ---------- */
  say: ({ app, t, b, end }) => {
    app.places.mend(t);
    const wrong = say(app, t, b);
    if (wrong) return end(400, wrong);
  },
  queue: plainly(({ app: { places, queue }, t, b, json }) => {
    places.mend(t);
    const id = String(b.id);
    if (b.do === 'now') queue.now(t, id);
    else if (b.do === 'drop') queue.drop(t, id);
    else if (b.do === 'edit') queue.edit(t, id, b.text);
    else if (b.do === 'move') queue.move(t, id, b.to);
    else return json({ sent: queue.put(t, b) });
  }),
  skip: ({ t, b }) => {
    const ns = (Array.isArray(b.ns) ? b.ns : []).filter(Number.isInteger).slice(0, 200);
    if (ns.length) t.skip(ns);
  },
  stop: ({ app, t }) => stopAll(app, t),
  more: ({ t }) => void t.more(),
  retry: ({ t, b }) => void t.retry(b.seat),
  react: ({ t, b }) => {
    const kind = ['spark', 'agree', 'doubt'].includes(b.kind) ? b.kind : emoji(b.kind);
    if (kind) t.note('user', { kind, n: b.n });
  },
  digest: async ({ app, t, end }) => {
    if (!t.messages.length) return end(400, 'Nothing to catch up on yet.');
    await catchUp(app, t);
  },
  // What was done to files since a message, and undoing it.
  since: async ({ app, t, b, json, end }) => {
    const { desk } = app,
      m = t.messages.find(m => m.n === b.n),
      all = talkOf(app, t);
    if (!m) return end(404, NO_MESSAGE);
    if (!b.undo) return json({ files: desk.since(all, m.at).map(x => x.a.title) });
    if (t.active()) return end(409, 'They are still working. Stop them first.');
    return json(await desk.undoSince(all, m.at));
  },
  // Taking a message back and saying it differently.
  again: async ({ app, t, b, json, end }) => {
    const m = t.messages.find(m => m.n === b.n);
    if (!m) return end(404, NO_MESSAGE);
    if (m.from !== 'user' || m.who) return end(400, 'Only your own messages can be changed.');
    if (!String(b.text ?? '').trim() && !m.files?.length) return end(400, 'Say something first.');
    return json(await sayAgain(app, t, m, b));
  },
  bringin: plainly(async ({ app, t, b, json, end }) =>
    hasBringin(t) ? json(await app.bringin.bring(t, b.key)) : end(404, 'Not found'),
  ),
  // Carrying on somewhere else from a message.
  branch: async ({ app, t, b, json, end }) => {
    const at = t.messages.find(m => m.n === b.n);
    if (!at || t.meta.side) return end(404, NO_MESSAGE);
    return json({ id: (await branchOff(app, t, at)).id });
  },

  /* ---------- the people in it ---------- */
  aside: ({ app, t, b, json, end }) => {
    const seat = t.seat(b.seat);
    if (!seat || t.meta.side) return end(400, GONE);
    return json(sideChat(app, t, seat).detail());
  },
  dm: ({ app, t, b, json, end }) =>
    t.meta.side ? end(400, 'You are already talking privately.') : json(app.rooms.dm(t, String(b.soul ?? '')).detail()),
  // Out of a private chat into the room.
  share: ({ app, t, b, end }) => {
    if (t.meta.dm) return end(400, 'This stays between the two of you.');
    const room = app.threads.get(t.meta.side),
      m = t.messages.find(x => x.n === b.n);
    if (!room || !m?.text) return end(400, 'That cannot be sent to the room.');
    room.carry(m, t.name(m.from));
  },
  face: plainly(async ({ app, t, b, end }) => {
    if (!t.seat(b.seat)) return end(404, GONE);
    await app.rooms.dress(t, b.seat, { image: String(b.image ?? 'none'), ...(b.image ? {} : { mark: 'none' }) });
  }),
  back: ({ t, b }) => {
    const seat = t.seat(b.seat);
    if (seat) t.back([seat.id]);
  },
  fresh: ({ t, b, end }) => {
    if (!t.seat(b.seat)) return end(404, GONE);
    if (!t.anew(b.seat)) return end(409, 'They are in the middle of something. Try again when they are done.');
  },
  move: plainly(({ app, t, b }) => void app.rooms.carryTo(t, String(b.soul ?? ''), String(b.to ?? ''))),
  ice: plainly(({ app: { ice }, t, b }) => {
    const ids = (Array.isArray(b.seats) ? b.seats : [b.seat]).map(String).slice(0, MOST_PEOPLE);
    if (b.back) ice.back(t, ids, { calm: b.calm === true });
    else ice.put(t, ids, b.until ?? null).catch(e => console.error('On ice:', e.message));
  }),
  together: plainly(({ app: { rooms }, t, b, json }) => {
    const [one, other] = [String(b.a ?? ''), String(b.b ?? '')];
    if (!b.off) return json(connect(rooms, t, one, other));
    part(rooms, t, one, other);
  }),
  guest: async ({ app, t, b, json, end }) => {
    if (t.meta.side || t.meta.room) return end(400, 'Invite someone to the thread itself.');
    if (WIN) return end(409, 'Sharing a thread works on a Mac only, for now.');
    if (b.do === 'invite') await letIn(app, t, b);
    else if (b.do === 'renew') await app.guests.renew(t.id);
    else if (b.do === 'end') await letOut(app, t);
    else return end(400, BAD);
    return json(app.guests.view(t.id));
  },

  /* ---------- what they do, and what they may ---------- */
  act: async ({ app: { desk }, t, b, end }) => {
    const id = String(b.id ?? '');
    t.touched = Date.now();
    switch (b.do) {
      case 'undo':
        return desk.undo(t, id).then(
          () => {},
          e => end(409, e.message),
        );
      case 'allow':
      case 'always':
        if (!t.acts.some(a => a.id === id && a.state === 'waiting')) return end(409, ANSWERED);
        desk.allow(t, id, false, b.do === 'always').catch(e => console.error('A request failed:', e.message));
        return;
      case 'deny':
        return desk.deny(t, id, String(b.note ?? '')) ? undefined : end(409, ANSWERED);
      case 'stop':
        return desk.stop(t, id) ? undefined : end(409, ANSWERED);
      default:
        return end(409, ANSWERED);
    }
  },
  trust: ({ t, b }) => {
    const trust = { ...t.meta.trust },
      without = list => (list ?? []).filter(x => x !== b.folder);
    if (b.kind === 'file' || b.kind === 'tool') trust[b.kind] = without(trust[b.kind]);
    else if (['run', 'browser', 'mac', 'device'].includes(b.kind)) trust[b.kind] = b.on === true;
    t.edit({ trust });
  },
  job: plainly(({ app, t, b }) => void board(app.work, t, b)),
  later: plainly(({ app: { later }, t, b, json }) => {
    if (b.do === 'add') return json(later.add(t, 'user', b));
    if (b.do === 'now') later.now_(t, String(b.id));
    else later.drop(t, String(b.id));
  }),

  /* ---------- what is kept: files, documents, the canvas, the board ---------- */
  made: plainly(async ({ app: { made, places }, t, b, json }) => {
    if (b.do === 'home') return void (await made.show(await places.folderOf(t, String(b.path ?? '')), true));
    if (b.do === 'find') return json(await made.find(t, String(b.path ?? ''), b.quiet === true));
    await made.open(t, String(b.id), b.do === 'show');
  }),
  look: ({ t, b, json }) => {
    const { text, ...report } = t.restyle(String(b.id), b);
    return json(report);
  },
  // One of the helpers somebody sent: tell it something, or stop it.
  helper: plainly(async ({ app: { hands }, t, b }) => {
    if (b.stop) hands.cut(t, String(b.act));
    else await hands.say(t, String(b.act), b.text);
  }),
  attach: async ({ app, t, b, json }) => json(await app.files.addPath(t.id, String(b.path ?? ''))),
  canvas: async ({ app: { canvas, files }, t, b, json, end }) => {
    if (b.do === 'add') {
      const [file] = files.clean(t.id, [b.file]);
      return file ? void canvas.add(t, file, b.title) : end(400, BAD);
    }
    if (b.do === 'restore') return void canvas.restore(t, b.id);
    if (b.do === 'on') return json((await canvas.onCanvas(t, b.src, true)) ?? { none: true });
    const at = b.src ? await canvas.onCanvas(t, b.src) : { id: b.id, rev: b.rev };
    if (!at?.id) return end(409, 'That picture cannot be commented on.');
    const sheet = canvas.find(t, at.id);
    if (b.do === 'comment') {
      t.go();
      const n = canvas.comment(t, sheet, { by: 'user', name: 'You', text: b.text, x: b.x, y: b.y, rev: at.rev });
      return json({ id: sheet.id, rev: n.rev, note: n.id });
    }
    if (b.do === 'unsay') canvas.unsay(t, sheet, b.comment);
    else if (b.do === 'settle') canvas.settle(t, sheet, b.comment, b.done !== false);
    else if (b.do === 'move') canvas.move(t, sheet.id, b.x ?? null, b.y);
    else if (b.do === 'remove') canvas.save(t, { ...sheet, gone: true });
    else return end(400, BAD);
  },
  pins: plainly(async ({ app: { pins }, t, b, json }) => {
    t.touched = Date.now();
    if (b.do === 'add') return json(await pins.add(t, 'user', b));
    pins.change(t, String(b.id), b);
  }),
  // An idea or a question for the board. From a side chat it goes to the board of the room.
  pin: ({ app, t, b, end }) => {
    const text = String(b.text ?? '').trim();
    if (!text) return end(400, 'Write something first.');
    const room = app.threads.get(t.meta.side);
    (room ?? t).note('user', { kind: b.kind === 'question' ? 'question' : 'idea', text, n: room ? undefined : b.n });
  },
  unpin: ({ t, b }) => void t.unpin(b.id),
  done: ({ t, b }) => {
    if (Array.isArray(b.ids)) t.finish(b.ids.map(String), b.done !== false);
  },

  /* ---------- the folder it works in ---------- */
  ide: async ({ app, t, b, json }) => {
    app.places.mend(t);
    return json((await app.ide.post(t, b)) ?? {});
  },
  code: async ask => {
    const { app, t, b, json, end } = ask;
    app.places.mend(t);
    const dir = app.places.of(t);
    switch (b.do) {
      case 'land':
        return land(ask);
      case 'write':
        return json(await writeByHand(app, t, dir, b));
      case 'commit':
        return json({ hash: await project.commit(dir, b.message, b.files) });
      case 'push':
        return void (await project.push(dir));
      case 'pull':
        return json(await project.request(dir, b));
      case 'branch':
        if (app.work.live(t).some(j => ['doing', 'paused'].includes(j.state) && !j.copy))
          return end(409, 'Someone is building here right now. Switch when they are done.');
        return void (await project.branch(dir, b.name, b.fresh === true));
      default:
        return end(400, BAD);
    }
  },
  shell: async ({ app: { places, rooms, shells }, t, b, json, end }) => {
    const top = rooms.top(t);
    if (b.do === 'open') return json(await shells.open(top.id, top.meta.folder ? places.of(t) : HOME, b));
    if (b.do === 'type') shells.type(top.id, b.id, b.data);
    else if (b.do === 'size') shells.size(top.id, b.id, b);
    else if (b.do === 'end') shells.end(top.id, b.id);
    else return end(400, BAD);
  },
};

// The branch of its own that a thread worked on goes into the one it came from.
async function land({ app: { copies, rooms, work }, t, json, end }) {
  const top = rooms.top(t),
    { own } = top.meta;
  if (!own) return end(400, 'This thread has no branch of its own.');
  if (work.live(t).some(j => ['doing', 'check', 'paused'].includes(j.state)))
    return end(409, 'They are still building. Wait until it is done, or press Stop first.');
  const hash = await copies.land(own);
  rooms.log(top, top.meta.seats[0].id, `brought ${own.branch} into ${own.from}`, { was: 'You' });
  return json({ hash, into: own.from });
}
async function writeByHand({ live, rooms }, t, dir, b) {
  if (typeof b.text === 'string') live.hands(String(b.path), b.crlf ? b.text.replace(/\r?\n/g, '\r\n') : b.text);
  const done = await opened.write(dir, b),
    top = rooms.top(t),
    text = `The user changed ${String(b.path).slice(0, 300)} themselves, in the project folder. Read it again before you change it.`;
  for (const s of top.meta.seats) top.jot(s.id, text);
  return done;
}

// While a guest is in a thread nobody in it reads files or does anything on this computer. What was allowed comes back after.
async function letIn({ guests, rooms }, t, b) {
  const guest = await guests.invite(t.id, b),
    was = r => r.meta.was ?? { files: !!r.meta.files, hands: !!r.meta.hands },
    first = !t.meta.guest;
  // The thread first: its rooms go by it.
  t.edit({
    guest: { name: guest.name, me: guest.me },
    shared: true,
    was: was(t),
    ...(first ? { files: false, hands: false } : {}),
  });
  for (const r of rooms.family(t)) {
    if (first) r.forget();
    if (r === t || r.meta.side) continue;
    r.edit({ was: was(r), files: false, hands: false });
    r.syncSeats();
  }
}
async function letOut({ guests, rooms }, t) {
  await guests.end(t.id);
  for (const r of talkOf({ rooms }, t))
    r.edit({ ...(r.meta.was ?? {}), was: null, ...(r === t ? { guest: null } : {}) });
}
