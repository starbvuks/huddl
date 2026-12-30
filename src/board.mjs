// What the user does to a job on the board: put it with somebody else, put it before another, say it differently, add one. The people hear of it the way they hear of everything else about their work; nobody has to keep the board.
import { soul } from './rooms.mjs';
const words = (v, n) =>
    String(v ?? '')
      .replace(/[^\S\n]+/g, ' ')
      .trim()
      .slice(0, n),
  flat = (v, n) => words(v, n).replace(/\s+/g, ' '),
  plain = v =>
    String(v ?? '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
const find = (work, t, id) => {
  const j = work.live(t).find(j => j.id === String(id ?? ''));
  if (!j) throw new Error('That one is not on the list any more.');
  return j;
};
// Where a job is made may be another room than the one the user looks at.
const at = (work, t, j) => work.rooms.threads.get(j.room) ?? t,
  whoIs = (work, t, id) => work.rooms.people(t).find(p => p.id === id)?.seat ?? null;

function give(work, t, b) {
  const j = find(work, t, b.id),
    room = at(work, t, j),
    to = String(b.to ?? ''),
    s = whoIs(work, room, to);
  if (!s) throw new Error('They are not in this thread.');
  if (j.by === to && j.state !== 'open') return;
  if (s.ice || s.muted || s.away === 'left')
    throw new Error(`${s.name} is not listening right now. Bring them back first.`);
  if (j.look) throw new Error('That look only makes sense with whoever has it.');
  if (j.state === 'check' || (j.copy && work.closing.has(j.copy.path)))
    throw new Error('It is being checked right now. Wait a moment, or add a card for what is still missing.');
  const was = j.by,
    { resumeState, pauseReason, ...rest } = j;
  if (was && j.state === 'doing') {
    work.save(t, { ...j, state: 'paused', resumeState: 'doing' });
    for (const r of work.rooms.family(t)) r.pauseJob(j);
    work.free(was);
  } // their hands come off it before anybody else's go on
  work.save(t, {
    ...rest,
    state: 'open',
    by: null,
    checker: null,
    paused: null,
    waited: false,
    asked: j.look ? j.asked : 0,
    for: to,
    named: true,
    why: `You chose ${s.name} for it`,
    whyTo: to,
    not: (j.not ?? []).filter(x => x !== to),
    ...(was && was !== to
      ? { had: [...(j.had ?? []).filter(x => x !== was), was], note: 'You gave it to somebody else' }
      : {}),
  });
  on(work, room, t);
}
// The order of what nobody has begun. Those that are not named keep their place behind the others.
function order(work, t, b) {
  const open = work.live(t).filter(j => j.state === 'open'),
    ids = (Array.isArray(b.ids) ? b.ids : [])
      .map(String)
      .filter((x, i, l) => l.indexOf(x) === i && open.some(j => j.id === x));
  if (!ids.length) throw new Error('Nothing there to put in order.');
  ids.forEach((id, i) => {
    const j = open.find(j => j.id === id);
    if (j.rank !== i + 1) work.save(t, { ...j, rank: i + 1 });
  });
}
function say(work, t, b) {
  const j = find(work, t, b.id),
    title = flat(b.title, 160),
    text = b.words === undefined ? undefined : words(b.words, 6000);
  if (!title) throw new Error('A card needs a few words.');
  if (j.state === 'check') throw new Error('It is being checked right now. Add a card for what is still missing.');
  if (title === j.title && (text === undefined || text === (j.words ?? ''))) return;
  const next = { ...j, title, ...(text === undefined ? {} : { words: text }) };
  if (j.state === 'open' || !j.by) {
    work.save(t, next);
    return;
  }
  work.save(t, {
    ...next,
    tips: [
      j.tips,
      `The user changed what this job is, and that counts now: ${title}${text && text !== j.words ? `\n${text}` : ''}`,
    ]
      .filter(Boolean)
      .join('\n'),
  });
  const r = at(work, t, j),
    s = r.meta.seats.find(s => soul(r, s) === j.by);
  if (s && j.state === 'doing') r.heed?.(s.id);
}
function add(work, t, b) {
  const title = flat(b.title, 160),
    text = words(b.words, 6000),
    top = work.rooms.top(t);
  if (!title) throw new Error('A card needs a few words.');
  if (work.live(t).some(j => plain(j.title) === plain(title))) throw new Error('That is on the board already.');
  const s = b.to ? whoIs(work, top, String(b.to)) : null;
  if (b.to && !s) throw new Error('They are not in this thread.');
  const j = work.save(t, {
    id: crypto.randomUUID().slice(0, 4),
    title,
    words: text || title,
    added: true,
    state: 'open',
    by: null,
    from: null,
    ...(s ? { for: String(b.to), named: true, why: `You chose ${s.name} for it`, whyTo: String(b.to) } : {}),
    room: top.id,
    rounds: 0,
    made: new Date().toISOString(),
  });
  on(work, top, t);
  return j;
}
// It goes on by itself, unless the user stopped everything: then it waits with the rest.
function on(work, room, t) {
  if (room.stopped() || room.meta.archived) return;
  work.deal(room);
  room.next();
  if (room !== t) room.carryOn?.();
}
export const DOES = { give, order, words: say, add };
export function board(work, t, b) {
  return DOES[b.action] ? DOES[b.action](work, t, b) : work.setPaused(t, { id: b.id, action: b.action });
}
