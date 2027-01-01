// The `rooms` tool: what a model can do with rooms. One function for each action; each gives back what the model reads,
// and an error is read by it too, so both say what to do next. The rooms themselves are in rooms.mjs.
import { spoke } from './brought.mjs';
import { soul } from './soul.mjs';
import { clean, whole } from './text.mjs';
import { untilSays } from '../public/until.js';

const MOST_ROOMS = 6,
  LONGEST_SAID = 6000,
  USER_IS_TALKING_MS = 10 * 60_000,
  USER_ASKED_MS = 30 * 60_000;

/**
 * Who asks, and for what.
 * @typedef {object} Asked
 * @property {any} t the room they ask from
 * @property {string} by their seat there
 * @property {any} seat
 * @property {string} me who they are in every room (see `soul`)
 * @property {string} name
 * @property {string} why
 * @property {string[]} people whom they named
 * @property {any} a what they passed to the tool
 */

const same = (a, b) => a.toLowerCase() === b.toLowerCase(),
  yes = v => v === true || v === 'true',
  because = why => (why ? ` They say: ${why}` : ''),
  isIn = (rooms, t, id, r) =>
    rooms
      .people(t)
      .find(p => p.id === id)
      .in.includes(r);
/** What every room takes over from the one it was opened in. */
const like = (rooms, t) => ({
  mode: 'open',
  depth: 0,
  files: t.meta.files,
  web: !!t.meta.web,
  hands: t.meta.hands,
  access: t.meta.access,
  trust: {},
  folder: rooms.top(t).meta.folder ?? '',
  own: rooms.top(t).meta.own ?? null,
});
/** A room this one may change: it is not the main one, and they run it. */
function theirs(rooms, r, me) {
  if (!r.meta.room) throw new Error('The main room belongs to the user.');
  if (!rooms.runs(r, me)) throw new Error(`Only ${rooms.owner(r)?.name ?? 'whoever opened it'} can do that there.`);
  return r;
}

const look = (rooms, { t, me }) => rooms.look(t, me);

/* ---------- a room opens ---------- */
function create(rooms, asked) {
  const { t, by, me, seat, people, a } = asked,
    title = clean(a.room, 40),
    purpose = clean(a.purpose, 300),
    family = rooms.family(t);
  if (!title || !purpose) throw new Error('Give it a name (room) and say what it is for (purpose).');
  if (family.some(r => same(r.meta.title, title))) throw new Error('There is already a room with that name.');
  if (family.filter(r => !r.meta.room?.pair).length > MOST_ROOMS)
    throw new Error('There are already six rooms open. Close or join one instead.');
  sameThought(rooms, t, me, people);
  const { away, muted, ice, ...core } = seat,
    r = rooms.create({
      ...like(rooms, t),
      title,
      named: true,
      seats: [{ ...core, soul: me, color: core.color ?? t.meta.seats.indexOf(seat) }],
      room: { from: rooms.top(t).id, by: me, purpose, door: a.door === 'open' ? 'open' : 'ask' },
    });
  rooms.log(t, by, `opened a room: ${title}`, { why: purpose, room: r.id, went: [by] });
  const invited = askIn(rooms, asked, r, people),
    first = clean(a.say, 4000);
  rooms.goes(t, me, r, a.stay);
  if (first) r.add(r.meta.seats[0].id, first);
  return `"${title}" is open and you run it. ${invited}${first ? '' : ' Nothing is said there yet: whoever comes in hears what it is for.'} What is said there stays there unless someone sends it out. The user can always read along.${rooms.rest(t, me, r)}`;
}
// Two people with the same thought at the same moment would each open a room for it.
function sameThought(rooms, t, me, people) {
  const open = q => {
    const room = rooms.threads.get(q.room);
    return room?.meta.room && !room.meta.archived;
  };
  const both = [...rooms.asks].find(
    ([, q]) =>
      q.kind === 'invite' && q.to.includes(me) && open(q) && people.some(n => rooms.person(t, n).id === q.from),
  );
  if (!both) return;
  const [id, q] = both,
    r = rooms.threads.get(q.room),
    who = rooms.people(t).find(p => p.id === q.from)?.seat.name ?? 'They';
  throw new Error(
    `${who} just opened "${r.meta.title}" and invited you: ${r.meta.room.purpose} Go there if it is the same thing (action "answer", id "${id}", yes true). If yours is for something else, answer that one first, then open it.`,
  );
}
function reopen(rooms, { t, me, name, why, a }) {
  const top = rooms.top(t),
    title = clean(a.room, 60),
    r = [...rooms.threads.values()].findLast(
      x => x.meta.room?.from === top.id && x.meta.archived && same(x.meta.title, title),
    );
  if (!r) throw new Error('There is no closed room with that name.');
  if (r.meta.room.by !== me)
    throw new Error(`Only ${rooms.owner(r)?.name ?? 'whoever ran it'} can open it again. Ask them.`);
  if (rooms.family(t).length > MOST_ROOMS) throw new Error('There are enough rooms for now. Close one first.');
  if (rooms.family(t).some(x => same(x.meta.title, title)))
    throw new Error('There is already an open room with that name.');
  r.warned = false;
  r.soft({ archived: false });
  rooms.log(top, rooms.seatOf(top, me)?.id ?? me, `opened ${r.meta.title} again`, { room: r.id, why });
  for (const s of r.meta.seats) {
    const id = soul(r, s),
      at = rooms.seatOf(top, id);
    if (at && id !== me)
      top.quiet(at.id, `${name} opened the room "${r.meta.title}" again. You still have a place there.`);
  }
  return `"${r.meta.title}" is open again, with everything that was said. The others were told.`;
}

/* ---------- who comes in ---------- */
function askIn(rooms, { t, me, name, why }, r, people) {
  const ask = n => {
    const p = rooms.person(t, n);
    if (p.id === me) return '';
    if (p.seat.ice) return `${p.seat.name} was not asked. ${rooms.still(p.seat)}`;
    if (p.in.includes(r)) return `${p.seat.name} is already there.`;
    const id = rooms.request(t, 'invite', me, [p.id], r, why);
    rooms.tell(
      t,
      p.id,
      `${name} invites you to the room "${r.meta.title}". What it is for: ${r.meta.room?.purpose ?? 'the main conversation'}.${because(why)} It is your call. Answer with the rooms tool: action "answer", id "${id}", yes true or false. Say yes only if you are needed there or want to be. If you go, you stop listening here until you come back.`,
    );
    return `${p.seat.name} was asked.`;
  };
  return people.map(ask).filter(Boolean).join(' ');
}
function invite(rooms, asked) {
  const { t, me, people, a } = asked,
    r = rooms.room(t, a.room, me);
  if (r.meta.room?.pair) throw new Error('That chat is between the two of you. Open a room instead.');
  if (!rooms.seatOf(r, me)) throw new Error('You are not in that room yourself.');
  if (r.meta.room && !rooms.runs(r, me) && r.meta.room.door !== 'open') {
    const who = rooms.running(r).map(id => rooms.seatOf(r, id).name);
    throw new Error(`Only ${who.join(' or ')} lets people in there. Say in the room who should come and why.`);
  }
  if (!people.length) throw new Error('Say who, in people.');
  return askIn(rooms, asked, r, people);
}
function askToJoin(rooms, { t, me, seat, name, why, a }) {
  const r = rooms.room(t, a.room, me);
  if (isIn(rooms, t, me, r)) return 'You are already there.';
  if (!r.meta.room || r.meta.room.door === 'open' || rooms.runs(r, me)) {
    rooms.enter(r, { id: me, seat }, t);
    rooms.goes(t, me, r, a.stay);
    return `You are in "${r.meta.title}" now.${rooms.rest(t, me, r)}`;
  }
  if (!why) throw new Error('Say why you should be there, in why. The people in it read it.');
  const deciding = rooms.running(r).filter(id => !rooms.seatOf(r, id).ice);
  if (!deciding.length) throw new Error('Nobody who runs it is there right now.');
  if ([...rooms.asks.values()].some(q => q.kind === 'join' && q.from === me && q.room === r.id))
    return 'You already asked. You will be told.';
  const id = rooms.request(t, 'join', me, deciding, r, why),
    wants = `${name} asks to join "${r.meta.title}". They say: ${why}`;
  rooms.log(r, me, 'asks to come in', { why, was: name });
  for (const s of r.meta.seats) {
    const who = soul(r, s);
    if (who === me) continue;
    if (!deciding.includes(who))
      r.quiet(
        s.id,
        `${wants} Whoever runs the room decides. If you think they should or should not be here, say so and why.`,
      );
    else if (who === deciding[0])
      r.whisper(
        s.id,
        `${wants} You decide: does the room need them for what it is for? Ask the others here first if you are not sure. Answer with the rooms tool: action "answer", id "${id}", yes true or false, and why.`,
      );
    else r.quiet(s.id, `${wants} You can decide too: action "answer", id "${id}".`);
  }
  return `${deciding.map(x => rooms.seatOf(r, x).name).join(' and ')} ${deciding.length > 1 ? 'were' : 'was'} asked. You will be told. Carry on here meanwhile.`;
}
// Somebody was invited, or somebody wants to come in.
function answer(rooms, { t, me, seat, name, why, a }) {
  const q = rooms.asks.get(a.id),
    r = q && rooms.threads.get(q.room);
  if (!q?.to.includes(me) || !r || r.meta.archived) throw new Error('That is not waiting for you any more.');
  rooms.asks.delete(a.id);
  const ok = yes(a.yes),
    invited = q.kind === 'invite',
    comer = invited ? { id: me, seat } : rooms.people(t).find(p => p.id === q.from),
    from = rooms.threads.get(q.at) ?? t;
  if (ok) {
    if (!comer) throw new Error('They are not here any more.');
    rooms.enter(r, comer, from);
    rooms.goes(invited ? t : from, comer.id, r, invited ? a.stay : false);
  }
  const did = invited ? (ok ? 'came to' : 'said no to') : ok ? 'let you into' : 'did not let you into';
  rooms.tell(t, q.from, `${name} ${did} "${r.meta.title}".${because(why)}`);
  if (!ok) return 'They were told no.';
  return `Done.${invited ? rooms.rest(t, me, r) : ''}`;
}

/* ---------- who goes where ---------- */
function move(rooms, { t, me, seat, name, a }) {
  const to = rooms.room(t, a.room, me);
  if (to === t) {
    if (!seat.away) return 'You are here.';
    t.back([seat.id]);
    return 'You are listening here again.';
  }
  if (!isIn(rooms, t, me, to)) {
    if (!rooms.seatOf(to, me) && to.meta.room && to.meta.room.door !== 'open')
      throw new Error('You need to be let in first: ask_to_join.');
    rooms.enter(to, { id: me, seat }, t);
  }
  rooms.work()?.release(t, me, `${name} left`, t.id);
  rooms.away(t, me, to.id);
  return `You are listening in "${to.meta.title}" now, not here. You still hear the user here when they speak.`;
}
function leave(rooms, { t, by, me, name }) {
  rooms.work()?.release(t, me, `${name} left`, t.id);
  rooms.log(t, by, 'left the room', {});
  rooms.away(t, me, 'left');
  return 'You left. Finish your sentence if you like; after that you hear nothing from here.';
}

/* ---------- what is said elsewhere ---------- */
function send(rooms, { t, by, me, seat, name, people, a }) {
  const text = whole(a.say, LONGEST_SAID);
  if (!text) throw new Error('Write what to send, in say.');
  if (people.length) {
    for (const n of people) {
      const p = rooms.person(t, n);
      if (p.id !== me)
        rooms.tell(t, p.id, `${name} sends you this from "${t.meta.title}", only to you:\n<<<\n${text}\n>>>`);
    }
    rooms.log(t, by, `sent something to ${people.join(', ')}`, { detail: text });
    return 'Sent.';
  }
  const r = rooms.room(t, a.room, me);
  if (r === t) throw new Error('That is this room. Just say it.');
  if (t.meta.room?.pair)
    throw new Error('What is said here stays between the two of you. Say it there yourself, in your own words.');
  const s = rooms.seatOf(r, me);
  if (s?.muted) throw new Error('The user has muted you there.');
  r.receive({ id: s?.id ?? me, name, model: seat.model, provider: seat.provider }, text, t.meta.title);
  rooms.log(t, by, `sent something to ${r.meta.title}`, { detail: text, room: r.id });
  return 'Sent. They see who it is from and which room.';
}
// A private word: a room for exactly two, opened the first time they need it.
function talk(rooms, { t, me, seat, name, people, a }) {
  const say = whole(a.say, LONGEST_SAID),
    p = rooms.person(t, people[0] ?? '');
  if (p.id === me) throw new Error('That is you.');
  if (!say) throw new Error('Write what you want to say to them, in say.');
  if (p.seat.muted) throw new Error(rooms.still(p.seat));
  const pair = [me, p.id].sort(),
    old = rooms.family(t).find(r => r.meta.room?.pair?.join() === pair.join());
  if (old === t) throw new Error('You are in that chat. Just say it.');
  const r = old ?? openPair(rooms, t, { me, seat, name }, p, pair);
  r.start(rooms.seatOf(r, me).id, say);
  return `Said to ${p.seat.name}, and to nobody else. They answer you there, and you carry on there too. Finish what you were writing here, or PASS.`;
}
function openPair(rooms, t, { me, seat, name }, p, pair) {
  const top = rooms.top(t),
    seatFor = (s, id) => {
      const { away, muted, ice, ...core } = s,
        place = top.meta.seats.findIndex(x => soul(top, x) === id);
      return { ...core, soul: id, color: core.color ?? Math.max(0, place) };
    },
    mine = seatFor(seat, me),
    other = seatFor(p.seat, p.id);
  if (other.id === mine.id) other.id = p.id;
  return rooms.create({
    ...like(rooms, t),
    title: `${name} and ${p.seat.name}`,
    named: true,
    seats: [mine, other],
    room: { from: top.id, by: me, pair, purpose: 'a private word', door: 'ask' },
  });
}

/* ---------- whoever opened a room runs it ---------- */
function run(rooms, asked) {
  const { t, me, people, a } = asked,
    r = theirs(rooms, rooms.room(t, a.room, me), me),
    did = change(rooms, asked, r);
  for (const n of people) {
    const p = rooms.person(t, n);
    if (p.id === me) continue;
    if (p.id === r.meta.room.by) throw new Error('They opened the room.');
    if (askOut(rooms, asked, r, p)) did.push(`${p.seat.name} is out`);
  }
  if (a.close === true) {
    const wait = shut(rooms, asked, r);
    if (wait) return wait;
    did.push('closed it');
  } else if (did.length) rooms.log(r, rooms.seatOf(r, me)?.id ?? me, did.join(', '));
  return did.length
    ? `Done: ${did.join(', ')}.`
    : 'Say what to change: name, purpose, door, mode, admins, give, people to ask out, or close.';
}
/** Its name, purpose, door and who runs it. Gives back what was changed, in words. */
function change(rooms, { t, me, a }, r) {
  const did = [],
    meta = {},
    room = { ...r.meta.room };
  if (a.name) {
    const title = clean(a.name, 40);
    if (rooms.family(t).some(x => x !== r && same(x.meta.title, title)))
      throw new Error('There is already a room with that name.');
    meta.title = title;
    did.push(`renamed it to ${title}`);
  }
  if (a.purpose) {
    room.purpose = clean(a.purpose, 300);
    did.push(`it is now for: ${room.purpose}`);
  }
  if (['open', 'ask'].includes(a.door)) {
    room.door = a.door;
    did.push(a.door === 'open' ? 'anyone can walk in' : 'people have to be let in');
  }
  if (a.give) {
    const p = rooms.person(t, a.give);
    if (!rooms.seatOf(r, p.id)) throw new Error('They are not in that room.');
    if (room.by !== me) throw new Error('Only the one who opened it can give it away.');
    room.by = p.id;
    did.push(`${p.seat.name} runs it now`);
  }
  if (Array.isArray(a.admins)) {
    room.admins = a.admins.map(n => rooms.person(t, n).id).filter(id => rooms.seatOf(r, id) && id !== room.by);
    did.push(
      room.admins.length
        ? `${room.admins.map(id => rooms.seatOf(r, id).name).join(' and ')} can run it too`
        : 'nobody else runs it with them',
    );
  }
  if (['open', 'round', 'build', 'challenge'].includes(a.mode)) {
    meta.mode = a.mode;
    did.push(`they talk in ${a.mode} mode`);
  }
  r.soft({ ...meta, room });
  return did;
}
/** Whoever is asked out listens again where they were before. */
function askOut(rooms, { t, name, why }, r, p) {
  const s = rooms.seatOf(r, p.id);
  if (!s) return false;
  r.people(r.meta.seats.filter(x => x !== s));
  for (const x of rooms.family(t)) {
    const there = rooms.seatOf(x, p.id);
    if (there?.away === r.id) x.back([there.id]);
  }
  rooms.tell(t, p.id, `${name} asked you to leave "${r.meta.title}".${because(why)}`);
  return true;
}
/** Closes a room; what came out of it goes to the main one. Gives back why not yet, when somebody is still writing. */
function shut(rooms, { t, me, seat, name, why, a }, r) {
  const outcome = whole(a.outcome, 4000) || why;
  if (outcome.length < 8)
    throw new Error(
      'Say what came out of the room, in outcome. It is posted in the main room, so nothing is lost and nobody does it again.',
    );
  const jobs = (rooms.work()?.live(t) ?? []).filter(j => j.room === r.id && j.state !== 'open');
  if (jobs.length)
    throw new Error(
      `Work is still going on there: ${jobs.map(j => `"${j.title}"`).join(', ')}. Finish it, or drop it, first.`,
    );
  const user = r.messages.findLast(m => m.from === 'user');
  if (user && Date.now() - +new Date(user.at) < USER_IS_TALKING_MS)
    throw new Error('The user is talking there. Leave it open.');
  const writing = [...r.run].filter(([id, x]) => x.busy && soul(r, r.seat(id)) !== me).map(([id]) => r.seat(id).name);
  if (writing.length && !r.warned) {
    r.warned = true;
    return `${writing.join(' and ')} ${writing.length > 1 ? 'are' : 'is'} writing there right now, so it is still open. Hear them out, then close it if you still want to. It can also just go quiet and stay.`;
  }
  const top = rooms.top(t),
    id = rooms.seatOf(top, me)?.id ?? me,
    short = outcome.slice(0, 240);
  rooms.log(top, id, `closed the room ${r.meta.title}`, { room: r.id, why: short });
  rooms.close(r, { by: me, name, why: short });
  if (top.stopped()) top.add(id, outcome, { via: r.meta.title });
  else top.receive({ id, name, model: seat.model, provider: seat.provider }, outcome, r.meta.title);
  return '';
}

/* ---------- on ice, because the user asked for it ---------- */
/** Only the user's own words count, and only fresh ones: nobody benches a colleague on a whim, and nobody is woken behind the user's back. */
function askedFor(rooms, t) {
  const near = [t, ...rooms.family(mainOf(rooms, t))],
    m = near.flatMap(r => r.messages.filter(m => spoke(m) && !m.who)).sort((a, b) => a.at.localeCompare(b.at));
  if (!m.length || Date.now() - +new Date(m.at(-1).at) > USER_ASKED_MS)
    throw new Error('Only when the user asks for it, and they have not written for a while. Put it to them instead.');
}
/** The same people as the main thread knows them, where being on ice is kept for all rooms at once. */
const mainOf = (rooms, t) => rooms.top(rooms.threads.get(t.meta.side) ?? t);
function seatsOf(rooms, t, names) {
  if (!names.length) throw new Error('Say who, in people.');
  const top = mainOf(rooms, t);
  return [...new Set(names.map(n => rooms.seatOf(top, rooms.person(top, n).id)?.id).filter(Boolean))];
}
async function onIce(rooms, { t, name, people, why, a }) {
  askedFor(rooms, t);
  const top = mainOf(rooms, t),
    ids = seatsOf(rooms, t, people),
    minutes = Number(a.minutes) || 0;
  if (minutes < 0) throw new Error('minutes is how long from now. Leave it out for until they are wanted back.');
  const end = minutes ? new Date(Date.now() + minutes * 60_000).toISOString() : null,
    who = names(top, ids);
  // They finish the step they are at first, and nobody waits for that.
  const going = rooms.ice.put(top, ids, end, { by: name, why });
  await Promise.race([going, new Promise(r => setTimeout(r, 50))]);
  Promise.resolve(going).catch(() => {});
  return `${who} ${ids.length === 1 ? 'is' : 'are'} on ice${end ? ` until ${untilSays(end)}` : ' until the user or one of you brings them back'}. Their open work is free again: see that nothing of it is left lying.`;
}
function wake(rooms, { t, people }) {
  askedFor(rooms, t);
  const top = mainOf(rooms, t),
    ids = seatsOf(rooms, t, people);
  return rooms.ice.back(top, ids)
    ? `${names(top, ids)} ${ids.length === 1 ? 'is' : 'are'} back.`
    : 'Nobody of them is on ice.';
}
const names = (t, ids) =>
  ids
    .map(id => t.seat(id).name)
    .join(', ')
    .replace(/, ([^,]*)$/, ' and $1');

/** @type {Record<string, (rooms: any, asked: Asked) => any>} */
export const ACTIONS = {
  look,
  create,
  invite,
  ask_to_join: askToJoin,
  answer,
  move,
  leave,
  send,
  talk,
  run,
  reopen,
  ice: onIce,
  wake,
};
