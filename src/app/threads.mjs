// The life of a thread: opened from its file, made new, named, carried on somewhere else, and written out.
import { constants } from 'node:fs';
import { cp } from 'node:fs/promises';
import path from 'node:path';
import { askedFor } from '../recall.mjs';
import { digest as recapped } from '../recap.mjs';
import { readFirstRoom } from '../store.mjs';
import { Thread } from '../thread.mjs';
import { set } from '../tidy.mjs';
import { LINEUP } from './settings.mjs';

const QUICK = 'claude-haiku-5-5',
  GOOD = 'claude-sonnet-5-6';

/**
 * Brings a thread to life from its events. An empty list makes a new one, which starts with `defaults`.
 * @param {import('./create.mjs').App} app
 */
export function openThread(app, id, events, defaults) {
  const { canvas, crews, files, notes, rooms, threads } = app;
  const [first] = events;
  // Threads from before the web could be turned off per thread said "no" without anybody having chosen it.
  if (
    first?.t === 'meta' &&
    first.web === false &&
    !first.v &&
    !events.slice(1).some(e => e.t === 'meta' && 'web' in e)
  )
    first.web = true;
  const t = new Thread({
    id,
    events,
    defaults,
    agentFor: app.agentFor,
    later: app.later,
    pins: app.pins,
    ice: app.ice,
    top: () => rooms.top(t),
    kin: () => rooms.family(t),
    work: app.work,
    driver: app.driver,
    selves: app.hands,
    crews,
    memory: () => app.memory.text(),
    spare: app.spare,
    spent: (p, seat) => app.providers.spent(p, seat),
    elsewhere: r => elsewhere(app, r),
    rested: r => (r.meta.room?.work ? crews.rested(r) : rooms.rested(r)),
    skills: text => app.skills.called(text),
    tools: { apps: who => app.links.says(who), skills: (who, full) => app.skills.brief(who, full) },
    canvas: x => canvas.brief(x),
    place: (r, text) => app.places.branchFor(r, text),
    intake: app.intake,
    emit: app.emit,
    save: (of, e) => save(app, of, e),
    oops: (s, e, n) => {
      const why = String(e.message).split('\n')[0].slice(0, 200);
      console.error(`${new Date().toISOString()} ${s?.provider} ${s?.model} try ${n}: ${why}`);
    },
    main: () => threads.get(t.meta.side),
    bring: (r, about, o) => (notes.open(r) ? notes.text(r, notes.recall(r, about, o)) : ''),
    present: () => Math.max(...rooms.family(t).map(r => r.touched)),
    held: () => !!t.meta.room && !!rooms.top(t).meta.stopped,
    bringin: app.bringin,
    find: (text, r) => find(app, text, r),
    load: f => files.load(f.at ?? id, f),
    prefs: () => ({
      ...app.settings.now,
      ...(app.settings.now.visuals ? { visual: app.visualGuide, blind: app.visualWhole } : {}),
    }),
  });
  threads.set(id, t);
  return t;
}
function save(app, id, event) {
  if (event.t === 'msg')
    setImmediate(() => {
      const t = app.threads.get(id);
      if (!t) return;
      app.story.heard(t);
      app.notes.heard(t);
    });
  return app.store.append(id, event);
}
// What is going on in the other rooms, so that nobody does it twice. Private chats are not mentioned.
function elsewhere({ rooms, crews }, t) {
  if (rooms.top(t).meta.guest || t.meta.side || t.meta.room?.pair) return '';
  return rooms
    .family(t)
    .filter(r => r !== t && r.meta.room && !r.meta.room.pair && !r.meta.archived && r.heard().length)
    .map(r => {
      const who = r.heard().map(id => r.name(id));
      return `- "${r.meta.title}" (${who.join(', ')}): ${r.meta.room.purpose}${r.meta.room.work ? crews.state(r) : ''}`;
    })
    .join('\n');
}
// A side chat can search the room too. The room never searches side chats: those are private.
async function find({ threads, notes, recall }, text, t) {
  const { dir, query } = askedFor(text);
  if (dir) {
    if (!t.meta.files) return 'Reading files is turned off in this room.';
    return recall.project(dir, query);
  }
  const main = threads.get(t.meta.side);
  const known = notes.open(t)
    ? notes.lines(
        t,
        notes.recall(t, query ?? text, { room: 5000, most: 14 }).filter(n => !n.said),
      )
    : '';
  return [
    known && `Noted earlier, the newest counts:\n${known}`,
    await recall.room(main ? 'In this side chat' : 'In this room', t, query),
    main && (await recall.room('In the main room', main, query)),
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Of those who usually start, who can answer here. When none of them can, whoever else is connected; when nobody is, all as before. */
export function atHand({ setup, catalog, keys, settings }) {
  const usual = settings.now.lineup,
    // A colour goes by the place in the line, so whoever is left keeps theirs.
    here = usual.map((s, i) => ({ ...s, color: s.color ?? i })).filter(s => !setup.out[s.provider]);
  if (here.length === usual.length || !(here.length || catalog?.length)) return usual;
  if (here.length) return here;
  const all = catalog.map(p => ({ id: p.id, ready: true })),
    others = setup.lineup(catalog, [], all, keys.list);
  return others.length ? others : usual;
}
/** Somebody signed in or out: a thread nobody has written in yet, with the people it was opened with, gets those who can answer now. */
export function reseat(app) {
  const ids = l => l.map(s => s.id).join(),
    now = atHand(app),
    before = [ids(app.settings.now.lineup), app.hand];
  app.hand = ids(now);
  for (const t of app.threads.values()) {
    const { side, dm, room, archived, seats } = t.meta;
    if (t.messages.length || side || dm || room || archived) continue;
    if (before.includes(ids(seats)) && ids(seats) !== app.hand) t.people(structuredClone(now));
  }
}
/** A new thread with what the user wants new ones to start with. `extra` is what this one has of its own. */
export function createThread(app, extra = {}) {
  const now = app.settings.now,
    id = crypto.randomUUID(),
    seats = extra.seats ?? atHand(app),
    seat = k => !extra.seats && seats.find(s => s.id === set(now, k)),
    lead = seat('builder'),
    artist = seat('designer');
  const t = openThread(app, id, [], {
    seats: structuredClone(seats),
    mode: now.mode,
    depth: now.depth,
    files: now.files,
    hands: now.hands,
    access: now.access,
    rooms: now.rooms,
    web: !!now.web,
    memory: now.memory !== false,
    voices: now.voices ?? 0,
    ...Object.fromEntries(['split', 'pair', 'further', 'full'].filter(k => !set(now, k)).map(k => [k, false])),
    ...(lead ? { builder: `${id.slice(0, 8)}-${lead.id}` } : {}),
    ...(artist ? { designer: `${id.slice(0, 8)}-${artist.id}` } : {}),
    v: 2,
    ...extra,
  });
  t.changed();
  return t;
}
/** The private chat with one of the room. One that was opened before and never used is taken again. */
export function sideChat(app, t, seat) {
  const old = [...app.threads.values()].find(
    x => x.meta.side === t.id && !x.meta.dm && !x.meta.archived && !x.messages.length && x.heard().join() === seat.id,
  );
  if (old) return old;
  const { files, hands, access, web } = t.meta;
  return createThread(app, {
    side: t.id,
    title: `Side chat with ${seat.name}`,
    seats: structuredClone(t.meta.seats).map(x => ({
      ...x,
      muted: x.id !== seat.id || !!x.ice,
      ...(x.ice ? { ice: { until: x.ice.until, at: x.ice.at, ...(x.id !== seat.id ? { was: true } : {}) } } : {}),
    })),
    mode: 'open',
    depth: 0,
    files,
    hands,
    access,
    web: !!web,
  });
}
/** A new thread that knows everything up to message `at` and goes its own way from there. */
export async function branchOff(app, t, at) {
  const { files, rooms } = app,
    till = n => (n ?? 0) <= at.n,
    kept = ['mode', 'depth', 'files', 'hands', 'access', 'rooms', 'web', 'memory', 'voices'];
  const n = createThread(app, {
    ...Object.fromEntries(kept.filter(k => t.meta[k] !== undefined).map(k => [k, t.meta[k]])),
    ...(t.meta.was ?? {}),
    folder: rooms.top(t).meta.folder ?? '',
    title: t.meta.title,
    named: true,
    branch: { from: t.id, n: at.n, title: t.meta.title },
    seats: t.meta.seats
      .filter(s => s.away !== 'left')
      .map(({ soul, away, known, ice, muted, ...s }) =>
        structuredClone({ ...s, ...(muted && (!ice || ice.was) ? { muted } : {}) }),
      ),
  });
  await cp(path.join(files.root, t.id), path.join(files.root, n.id), {
    recursive: true,
    mode: constants.COPYFILE_FICLONE,
  }).catch(e => {
    if (e.code !== 'ENOENT') throw e;
  });
  const used = new Set();
  for (const m of t.messages)
    if (till(m.n)) {
      n.commit({ t: 'msg', ...m });
      for (const r of m.reports ?? []) used.add(r);
    }
  for (const r of t.reactions) if (till(r.n)) n.commit({ t: 'react', ...r });
  for (const item of t.board) if (till(item.n)) n.commit({ t: 'board', op: 'add', item });
  for (const r of t.reports) if (used.has(r.id)) n.commit({ t: 'report', ...r });
  if (t.story && till(t.story.upto)) n.commit({ t: 'story', ...t.story });
  const items = t.mem.items.filter(x => till(Math.max(0, ...(x.from ?? []))));
  if (items.length) n.commit({ t: 'mem', add: items, upto: Math.min(t.mem.upto, at.n) });
  n.changed();
  return n;
}

const firstLine = (said, most) =>
  said
    .split('\n')[0]
    .replace(/^["'“]|["'”.]+$/g, '')
    .trim()
    .slice(0, most);
/** Names a thread after what the user opened it with, unless they named it themselves. */
export async function nameThread({ providers, settings }, t) {
  if (t.meta.named || !set(settings.now, 'naming')) return;
  const said = t.messages
    .filter(m => m.from === 'user')
    .slice(0, 4)
    .map(m => m.text || (m.files ?? []).map(f => `(shared ${f.name})`).join(' '))
    .join('\n')
    .slice(0, 1500);
  const how =
    'You name chat threads. Reply with only a title of 2 to 5 words in sentence case. No quotes, no full stop.';
  try {
    const answer = await providers.ask(QUICK, how, `Name the thread that opens like this:\n\n${said}`, t.any()),
      name = firstLine(answer, 60);
    if (name && !t.meta.named) t.edit({ title: name, named: true });
  } catch (e) {
    console.error('Could not name a thread:', e.message);
  }
}
/** A room of work gets a name too, once it is under way. */
export async function nameRoom({ providers, rooms }, r, text) {
  const was = r.meta.title,
    how =
      'You name rooms in a work chat. Reply with only the thing being worked on, in 1 to 4 words in sentence case. No quotes, no full stop, no verb.',
    answer = await providers.ask(QUICK, how, `What the room is for:\n\n${text.slice(0, 1500)}`, r.any()),
    name = firstLine(answer, 40),
    taken = rooms.family(r).some(x => x !== r && x.meta.title.toLowerCase() === name.toLowerCase());
  if (!name || r.meta.title !== was || taken) return;
  r.soft({ title: name });
  rooms.top(r).changed();
}
/** What someone needs who was away (src/recap.mjs). */
export async function catchUp({ providers, emit }, t) {
  t.commit(await recapped(t, (how, text) => providers.ask(GOOD, how, text, t.any())));
  emit('digest', { thread: t.id, digest: t.digest });
}
/** The whole talk as one Markdown document. */
export function asMarkdown(t) {
  const said = t.messages.map(m => {
    const who = m.from === 'user' ? (m.who ?? 'You') : t.name(m.from),
      attached = m.files?.length ? `(attached: ${m.files.map(f => f.name).join(', ')})\n\n` : '';
    const old = m.brought?.asks.map(a => `> ${a.text.replaceAll('\n', '\n> ')}`).join('\n\n');
    return `**${who}** #${m.n}\n\n${attached}${m.text}${old ? `\n\n${old}` : ''}`;
  });
  const board = t.board.map(i => `- ${i.kind === 'idea' ? 'Idea' : 'Question'}: ${i.text}`);
  return `# ${t.meta.title}\n\n${said.join('\n\n')}\n${board.length ? `\n## Board\n\n${board.join('\n')}\n` : ''}`;
}

/**
 * The first room keeps running until the owner stops it, so its new messages keep arriving here until they answer from
 * here. Answers with how many threads got something new.
 */
export async function importFirstRoom(app, from) {
  if (app.importing) return 0;
  app.importing = true;
  let count = 0;
  try {
    for (const c of await readFirstRoom(from)) {
      const seats = structuredClone(LINEUP),
        who = Object.fromEntries(seats.map(s => [s.id, { name: s.name, model: s.model, provider: s.provider }])),
        old = [...app.threads.values()].find(t => t.meta.imported === c.key),
        have = old ? old.messages.length : 0;
      if (old && (old.meta.continued || have >= c.messages.length)) continue;
      const t =
        old ??
        createThread(app, {
          seats,
          title: c.messages.find(m => m.from === 'user')?.text.slice(0, 48) || 'First room',
          imported: c.key,
          created: c.messages[0].at,
        });
      for (const m of c.messages.slice(have))
        t.commit({
          t: 'msg',
          n: t.messages.length + 1,
          from: m.from,
          text: m.text,
          at: m.at,
          round: m.round ?? 'chat',
          ...(m.cut ? { cut: true } : {}),
          ...who[m.from],
        });
      t.changed();
      if (old) app.emit('reload', { thread: t.id });
      else nameThread(app, t);
      count++;
    }
  } finally {
    app.importing = false;
  }
  return count;
}
