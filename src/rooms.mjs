// Rooms the models open for themselves. Whoever opens one runs it: who comes in, what it is for, when it closes.
// What is said in a room stays there unless someone sends it out. Only bringing in someone new needs the user.
import { untilSays } from '../public/until.js';
import { nextTone } from '../public/tones.js';
import { ACTIONS } from './room-actions.mjs';
import { soul } from './soul.mjs';
import { clean } from './text.mjs';
const PEOPLE = 8,
  same = (a, b) => a.toLowerCase() === b.toLowerCase();
export { soul }; // most of the code knows it from here
export class Rooms {
  /** @param {import('./types.d.ts').RoomsParts} parts */
  constructor({ threads, create, catalog, ask, work = () => null, face = async () => null }) {
    this.threads = threads;
    this.create = create;
    this.catalog = catalog;
    this.ask = ask;
    this.work = work;
    this.face = face;
    this.asks = new Map();
    this.n = 0;
    this.renamed = new Map();
  }
  top(t) {
    return this.threads.get(t.meta.room?.from) ?? t;
  }
  // Also the rooms that are closed by now: what was done there still counts.
  ever(t) {
    const top = this.top(t);
    return [top, ...[...this.threads.values()].filter(x => x.meta.room?.from === top.id)];
  }
  family(t) {
    const top = this.top(t);
    return [top, ...[...this.threads.values()].filter(x => x.meta.room?.from === top.id && !x.meta.archived)];
  }
  // Private chats between two models are rooms too, but nobody else is told about them.
  open(t, me) {
    return this.family(t).filter(r => !r.meta.room?.pair || r.meta.room.pair.includes(me));
  }
  runs(r, id) {
    return !!r.meta.room && !r.meta.room.pair && (r.meta.room.by === id || (r.meta.room.admins ?? []).includes(id));
  }
  running(r) {
    return [r.meta.room.by, ...(r.meta.room.admins ?? [])].filter(id => this.seatOf(r, id));
  }
  seatOf(t, id) {
    return t.meta.seats.find(s => soul(t, s) === id);
  }
  // Everyone in this circle of rooms, once each, with the room they are listening in.
  people(t) {
    const m = new Map();
    for (const r of this.family(t))
      for (const s of r.meta.seats) {
        const id = soul(r, s),
          p = m.get(id) ?? { id, seat: s, in: [] };
        if (!s.away && !s.muted) p.in.push(r);
        p.seat = s;
        m.set(id, p);
      }
    return [...m.values()];
  }
  // Why somebody cannot be reached: the user muted them, or put them on ice for a while.
  still(s, who = 'them') {
    return s.ice
      ? `The user has put ${who} on ice${s.ice.until ? ` until ${untilSays(s.ice.until)}` : ''}. ${who === 'you' ? 'End your turn with PASS.' : 'Go on without them.'}`
      : `The user has muted ${who}.`;
  }
  person(t, name) {
    const n = clean(name, 40).replace(/^@/, ''),
      all = this.people(t),
      p = all.find(x => same(x.seat.name, n)) ?? all.find(x => (x.seat.known ?? []).some(k => same(k, n)));
    if (!p) throw new Error(`Nobody here is called ${n}. Here: ${all.map(x => x.seat.name).join(', ')}.`);
    return p;
  }
  room(t, name, me) {
    if (!name) return t;
    const n = clean(name, 60),
      all = this.open(t, me),
      r = all.find(x => same(x.meta.title, n)) ?? (/^(the )?(main|main room|user|the user)$/i.test(n) ? all[0] : null);
    if (!r) throw new Error(`There is no room called ${n}. Open rooms: ${all.map(x => x.meta.title).join(', ')}.`);
    return r;
  }
  /* ---------- direct messages: one private chat per person with the user. No room, list or record elsewhere ever mentions them ---------- */
  dms(t) {
    const top = this.top(t);
    return [...this.threads.values()].filter(x => x.meta.dm && x.meta.side === top.id && !x.meta.archived);
  }
  dm(t, id) {
    const top = this.top(t),
      old = [...this.threads.values()].find(x => x.meta.dm === id && x.meta.side === top.id);
    if (old) {
      if (old.meta.archived) old.edit({ archived: false });
      return old;
    }
    const p = this.people(t).find(p => p.id === id);
    if (!p) throw new Error('They are not here any more.');
    const { away, muted, ice, ...rest } = p.seat,
      core = ice ? { ...rest, muted: true, ice: { until: ice.until, at: ice.at } } : rest;
    return this.create({
      side: top.id,
      dm: id,
      title: core.name,
      named: true,
      seats: [
        {
          ...core,
          soul: id,
          color:
            core.color ??
            Math.max(
              0,
              top.meta.seats.findIndex(s => soul(top, s) === id),
            ),
        },
      ],
      mode: 'open',
      depth: 1,
      files: top.meta.files,
      web: !!top.meta.web,
      hands: top.meta.hands,
      access: top.meta.access,
      trust: {},
      folder: top.meta.folder ?? '',
      own: top.meta.own ?? null,
    });
  }
  // A model writes to the user on its own. Two in a row without an answer is enough.
  write(t, by, a) {
    const seat = t.seat(by),
      text = String(a.say ?? '')
        .trim()
        .slice(0, 6000);
    if (!text) throw new Error('Write your message, in say.');
    if (seat.muted) throw new Error(this.still(seat, 'you'));
    const d = this.dm(t, soul(t, seat)),
      last = d.messages.slice(-2);
    if (last.length === 2 && last.every(m => m.from !== 'user'))
      throw new Error('You already wrote twice and they have not answered yet. Leave it with them.');
    d.add(d.meta.seats[0].id, text);
    d.changed();
    return 'Sent. Only the user sees it. If they answer, the two of you talk there, and nothing from there comes back here.';
  }
  // The user asks someone in private to take something to the others. It is the same person there, with everything they can do there, so they do it themselves. Only what they pass on goes along, and the user sees here what that was.
  carry(t, by, a) {
    const what = String(a.what ?? '')
      .trim()
      .slice(0, 6000);
    if (!t.meta.side) throw new Error('You are with the others already. Say it here.');
    if (!what) throw new Error('Say what to take over, in what.');
    if (t.messages.findLast(m => m.from === 'user' || m.from === by)?.from !== 'user')
      throw new Error('Only when the user asks for it.');
    const top = this.top(this.threads.get(t.meta.side) ?? t),
      me = t.meta.dm ?? soul(t, t.seat(by)),
      p = this.people(top).find(p => p.id === me),
      room = a.room ? this.room(top, a.room, me) : null,
      at = room && this.seatOf(room, me) ? room : (p?.in.findLast(r => !r.meta.room?.pair && !r.meta.side) ?? top),
      s = p && this.seatOf(at, me);
    if (!s) throw new Error('You are not in that thread any more, so you cannot do it there. Tell the user.');
    if (s.muted) throw new Error('The user has muted you there. Tell them, and they can let you speak again.');
    at.whisper(
      s.id,
      `From your private chat with the user. They asked you to take this over here and see to it, so it is what they want, not a suggestion:\n<<<\n${what}\n>>>\nDo it now, as yourself, with the tools you have here (rooms, work, people). Where the others have to know, say what the user wants in a line or two. Nothing else from the private chat belongs here. When it is done, tell the user with message_user in one line.`,
      { carried: true },
    );
    if (at.run.get(s.id)?.busy) at.heed(s.id, true);
    this.log(t, by, `took to ${at.meta.title}`, { detail: what });
    return at.stopped()
      ? `It waits for you in "${at.meta.title}". The user has stopped that thread, so it begins when they start it again: tell them that.`
      : `You have it in "${at.meta.title}" now and are seeing to it there. Tell the user in a line what you took over.`;
  }
  // Who they are, and which model they run on, is the same in the private chat.
  follow(t) {
    const top = this.top(t);
    for (const d of this.dms(top)) {
      const s = top.meta.seats.find(s => soul(top, s) === d.meta.dm);
      if (!s) continue;
      const { away, muted, ice, soul: _, color, ...core } = s,
        was = d.meta.seats[0],
        next = {
          ...core,
          soul: d.meta.dm,
          color: color ?? was.color,
          ...(was.ice ? { muted: true, ice: was.ice } : {}),
        };
      if (JSON.stringify(next) !== JSON.stringify(was)) d.edit({ title: next.name, seats: [next] });
    }
  }
  owner(r) {
    return this.seatOf(r, r.meta.room?.by);
  }
  // A private word: it goes to the person where they are listening now, and only they see it.
  tell(t, id, text, more) {
    const p = this.people(t).find(x => x.id === id),
      r = p?.in.findLast(r => !r.meta.room?.pair) ?? p?.in.at(-1) ?? this.family(t).find(x => this.seatOf(x, id));
    const s = r && this.seatOf(r, id);
    if (s) r.whisper(s.id, text, more);
    return !!s;
  }
  log(t, by, title, extra = {}) {
    t.act({
      id: crypto.randomUUID().slice(0, 8),
      by,
      after: t.messages.at(-1)?.n ?? 0,
      at: new Date().toISOString(),
      why: '',
      warn: [],
      kind: 'room',
      state: 'done',
      title,
      detail: '',
      out: '',
      ...extra,
    });
  }
  request(t, kind, from, to, r) {
    const id = `r${++this.n}`;
    this.asks.set(id, { kind, from, to, room: r.id, at: t.id });
    if (this.asks.size > 200) this.asks.delete(this.asks.keys().next().value);
    return id;
  }
  enter(r, person, from) {
    // they arrive with a seat of their own, and the room they came from knows where they are
    const s = this.seatOf(r, person.id),
      { away, muted, ice, ...rest } = s ?? person.seat,
      core = s?.muted ? { ...rest, muted } : rest; // a mute is the user's, and stays
    if (s?.muted || person.seat.ice) throw new Error(this.still(s?.muted ? s : person.seat));
    if (!s && !r.meta.room) throw new Error('The user decides who is in the main room. Ask with add_person.');
    if (s) r.people(r.meta.seats.map(x => (x === s ? core : x)));
    else {
      if (r.meta.seats.length >= PEOPLE) throw new Error('That room is full.');
      const seat = {
        ...core,
        soul: person.id,
        id: r.meta.seats.some(x => x.id === core.id) ? person.id : core.id,
        color: core.color ?? from.meta.seats.indexOf(person.seat),
      };
      if (r.meta.seats.some(x => same(x.name, seat.name))) throw new Error('Someone in that room has the same name.');
      r.people([...r.meta.seats, seat]);
    }
    const now = this.seatOf(r, person.id);
    this.log(r, now.id, 'came in');
    r.begin([now.id]);
    return now;
  }
  // The user takes somebody to another room of this thread. They hear about it, and what they had begun here is free again.
  carryTo(t, id, to) {
    const top = this.top(t),
      r = this.family(top).find(x => x.id === to && !x.meta.room?.pair),
      p = this.people(top).find(p => p.id === id);
    if (!r) throw new Error('That room is closed.');
    if (!p) throw new Error('They are not here any more.');
    if (p.seat.ice) throw new Error(this.still(p.seat));
    const from = p.in.filter(x => !x.meta.room?.pair && x !== r);
    if (p.in.includes(r) && !from.length) throw new Error(`${p.seat.name} is already there.`);
    if (!p.in.includes(r)) {
      const s = this.seatOf(r, id);
      if (r === top && s) {
        if (s.muted) throw new Error(this.still(s));
        r.back([s.id]);
      } else this.enter(r, p, from[0] ?? top);
    }
    for (const x of from) {
      this.work()?.release(x, id, `The user took ${p.seat.name} to ${r.meta.title}`, x.id);
      this.away(x, id, r.id);
    }
    const now = this.seatOf(r, id);
    r.whisper(
      now.id,
      `The user brought you to "${r.meta.title}".${r.meta.room?.purpose ? ` What it is for: ${r.meta.room.purpose}` : ''} See what is needed here and help with it. If nothing is, reply with exactly PASS.`,
    );
    return r;
  }
  away(t, id, where) {
    const s = this.seatOf(t, id);
    if (!s) return;
    if (s.away !== where) this.moved(t, [s.id], this.threads.get(where));
    t.people(t.meta.seats.map(x => (x === s ? { ...x, away: where } : x)));
  }
  // Who went where stands in the chat they left: one line for everybody who goes to the same room at the same moment.
  moved(t, ids, to) {
    if (!to?.meta.room || to.meta.room.pair || to === t) return;
    const n = t.messages.at(-1)?.n ?? 0,
      line = t.acts.findLast(a => a.kind === 'room' && a.went && a.room === to.id && a.after === n),
      went = [...new Set([...(line?.went ?? []), ...ids])];
    if (!line) this.log(t, went[0], `went to ${to.meta.title}`, { room: to.id, went });
    else if (went.length > line.went.length) t.act({ ...line, went });
  }

  look(t, me) {
    const mine = [...this.asks]
      .filter(([, a]) => a.to.includes(me))
      .map(
        ([id, a]) =>
          `- ${id}: ${a.kind === 'invite' ? 'you are invited to' : 'someone wants to join'} "${this.threads.get(a.room)?.meta.title}"`,
      );
    return `Rooms:\n${this.open(t, me)
      .map((r, i) => {
        if (r.meta.room?.pair)
          return `- your private chat with ${r.meta.seats.find(s => soul(r, s) !== me)?.name ?? 'someone who left'}.${r === t ? ' You are speaking from here.' : ''}`;
        const inside = !!this.seatOf(r, me),
          o = this.owner(r);
        return `- "${r.meta.title}"${
          i
            ? `, run by ${
                this.running(r)
                  .map(id => (id === me ? 'you' : this.seatOf(r, id).name))
                  .join(' and ') ||
                o?.name ||
                'the user'
              }: ${r.meta.room.purpose}. ${r.meta.room.door === 'open' ? 'Anyone can walk in.' : 'You need to be let in.'}`
            : ', the main room, where the user talks'
        } Listening there: ${
          r.meta.seats
            .filter(s => !s.away && !s.muted)
            .map(s => s.name)
            .join(', ') || 'nobody'
        }.${r === t ? ' You are speaking from here.' : inside ? ' You have a place there.' : ''}`;
      })
      .join('\n')}\n\nPeople:\n${this.people(t)
      .map(
        p =>
          `- ${p.seat.name}${p.id === me ? ' (you)' : ''}${p.seat.ice ? ` (on ice${p.seat.ice.until ? ` until ${untilSays(p.seat.ice.until)}` : ''})` : ''}${p.seat.about ? `: ${p.seat.about}` : ''}`,
      )
      .join('\n')}${mine.length ? `\n\nWaiting for your answer:\n${mine.join('\n')}` : ''}`;
  }
  // What each action does is in room-actions.mjs.
  async tool(t, by, a) {
    const seat = t.seat(by);
    if (seat.ice && a.action !== 'look') throw new Error(this.still(seat, 'you'));
    if (!Object.hasOwn(ACTIONS, a.action))
      throw new Error(
        'Actions: look, create, invite, ask_to_join, answer, move, leave, send, talk, run, reopen, ice, wake.',
      );
    const people = Array.isArray(a.people) ? a.people : a.people ? [a.people] : [];
    return ACTIONS[a.action](this, {
      t,
      by,
      seat,
      me: soul(t, seat),
      name: seat.name,
      why: clean(a.why, 240),
      people,
      a,
    });
  }
  // Whoever goes to a room leaves the one they were in, so the same thing is never worked on in two places. The user still reaches everyone.
  // What is left of a turn is still said where it began.
  rest(t, me, r) {
    return t !== r && t.meta.seats.some(s => soul(t, s) === me && s.away)
      ? ` You get your next turn there. What you write at the end of this one still appears in "${t.meta.title}", where everyone reads it: nothing that belongs in the room. If they need nothing from you, end with PASS.`
      : '';
  }
  goes(from, id, to, stay) {
    if (from !== to && stay !== true && stay !== 'true') this.away(from, id, to.id);
  }
  // A room that has gone quiet is not forgotten: whoever runs it is asked once whether it is finished.
  rested(r) {
    if (
      !r.meta.room ||
      r.meta.room.pair ||
      r.meta.archived ||
      r.stopped() ||
      r.messages.length < 3 ||
      (r.messages.length - (r.asked ?? 0) < 6 && r.asked)
    )
      return;
    const s = this.running(r)
      .map(id => this.seatOf(r, id))
      .find(s => !s.away && !s.muted);
    if (!s) return;
    r.asked = r.messages.length;
    r.whisper(
      s.id,
      'This room has gone quiet, and you run it. If it has done what it was for, close it now: the rooms tool, action "run", close true, and in outcome what came out of it. That is posted in the main room, and everyone goes back there. If something is still open, say here who does what next. If you are waiting for someone, reply with exactly PASS.',
    );
  }
  // A closed room is never a mystery: whoever was in it hears who closed it and why, wherever they are now. Sentences already begun are finished.
  close(r, { by = null, name = 'The user', why = '' } = {}) {
    r.soft({ archived: true });
    if (!by) setTimeout(() => r.halt(), 50);
    else {
      for (const x of r.run.values()) x.left = 0;
      const end = Date.now() + 60_000,
        look = setInterval(() => {
          if (!r.meta.archived) clearInterval(look);
          else if (!r.talking() || Date.now() > end) {
            clearInterval(look);
            r.halt();
          }
        }, 250);
      look.unref();
    }
    const top = this.top(r);
    for (const s of r.meta.seats) {
      const id = soul(r, s),
        at = this.seatOf(top, id);
      if (at)
        top.quiet(
          at.id,
          `${id === by ? 'You' : name} closed the room "${r.meta.title}".${why ? ` Why: ${why}` : ''} It is no fault, and nothing in it is lost: the user can still read it, and ${id === by ? 'you' : 'whoever ran it'} can open it again with the rooms tool, action "reopen".`,
        );
    }
    for (const x of this.family(top)) {
      const ids = x.meta.seats.filter(s => s.away === r.id).map(s => s.id);
      if (ids.length) x.back(ids);
    }
  }

  // Who they are is theirs to say, in every room at once. The model behind them always stays visible.
  async self(t, by, a) {
    const seat = t.seat(by),
      me = soul(t, seat),
      did = [],
      p = {};
    const name = clean(a.name, 24).replace(/[@#*`<>"]/g, '');
    if (name && name !== seat.name) {
      if (/^(you|user|the user|everyone|all|main|room|the room)$/i.test(name) || name.length < 2)
        throw new Error('Pick another name.');
      if (
        this.people(t).some(
          x => x.id !== me && (same(x.seat.name, name) || (x.seat.known ?? []).some(k => same(k, name))),
        )
      )
        throw new Error('Someone here has that name.');
      if (Date.now() - (this.renamed.get(me) ?? 0) < 10 * 60_000)
        throw new Error('You changed your name a moment ago. Live with it for a while.');
      this.renamed.set(me, Date.now());
      p.name = name;
      p.known = [...new Set([...(seat.known ?? []), seat.name])].slice(-4);
      did.push(`is now called ${name}`);
    }
    if (typeof a.about === 'string' && clean(a.about, 600) !== (seat.about ?? '')) {
      p.about = clean(a.about, 600);
      did.push(did.length ? 'and says who they are' : 'says who they are now');
    }
    if (typeof a.notes === 'string') p.notes = a.notes.trim().slice(0, 2000);
    if (typeof a.role === 'string' && clean(a.role, 200) !== (seat.part ?? '')) {
      if (seat.role) throw new Error(`The user gave you your role here: ${seat.role}`);
      p.part = clean(a.role, 200);
      if (p.part) did.push(`${did.length ? 'and ' : ''}takes on: ${p.part}`);
    }
    const look = await this.face(t, a);
    if (look) {
      Object.assign(p, look);
      did.push(did.length ? 'with a new look' : 'has a new look');
    }
    if (!Object.keys(p).length)
      return `You are ${seat.name}.${seat.role ? ` The user gave you this role: ${seat.role}` : seat.part ? ` Your role, by your own choice: ${seat.part}` : ' You have not taken on a role yet.'}${seat.about ? ` About you: ${seat.about}` : ' You have not said who you are yet.'}${seat.notes ? `\nYour notes: ${seat.notes}` : ''}`;
    if (did.length) this.log(t, by, did.join(' '), { kind: 'self', why: p.about ?? '', was: seat.name });
    for (const r of this.threads.values())
      if (!r.meta.archived && this.seatOf(r, me))
        r.people(r.meta.seats.map(s => (soul(r, s) === me ? { ...s, ...p } : s)));
    this.follow(t);
    return 'That is you now, in every room.';
  }
  // The user gives someone a look, or takes it off again. It holds in every room.
  async dress(t, id, a) {
    const me = soul(t, t.seat(id)),
      look = await this.face(t, a);
    if (look) this.wear(t, me, look);
  }
  wear(t, me, p) {
    for (const r of this.threads.values())
      if (!r.meta.archived && this.seatOf(r, me))
        r.people(r.meta.seats.map(s => (soul(r, s) === me ? { ...s, ...p } : s)));
    this.follow(t);
  }
  // A new person is a new model the user pays for, so the user decides.
  find(want) {
    const q = clean(want, 80).toLowerCase(),
      all = (this.catalog() ?? []).flatMap(p =>
        p.models.map(m => ({ provider: p.id, model: m.id, name: m.name, effort: m.effort ?? '' })),
      ),
      words = q.split(/[\s/]+/).filter(Boolean),
      hit =
        all.find(m => m.model.toLowerCase() === q || m.name.toLowerCase() === q) ??
        all.find(m => words.every(w => `${m.provider} ${m.model} ${m.name}`.toLowerCase().includes(w)));
    if (!hit)
      throw new Error(
        `No model matches "${want}". Some that are here: ${all
          .slice(0, 40)
          .map(m => m.name)
          .join(', ')}.`,
      );
    return hit;
  }
  newcomer(t, by, a) {
    const old = a.name && this.people(t).find(p => same(p.seat.name, clean(a.name, 24))),
      main = this.room(t, a.room);
    if (old?.seat.ice) throw new Error(this.still(old.seat));
    if (old && !main.meta.room && !this.seatOf(main, old.id))
      return {
        title: old.seat.name,
        detail: `Already in one of the rooms${old.seat.about ? `\n${old.seat.about}` : ''}`,
        folder: main.meta.title,
        go: async () => {
          const { away, muted, ice, ...core } = old.seat;
          main.people([
            ...main.meta.seats,
            { ...core, soul: old.id, id: main.meta.seats.some(x => x.id === core.id) ? old.id : core.id },
          ]);
          main.begin([this.seatOf(main, old.id).id]);
          return { content: [{ type: 'text', text: `${old.seat.name} is in "${main.meta.title}" now.` }] };
        },
      };
    const r = main,
      m = this.find(a.model),
      name = clean(a.name || m.name, 24).replace(/[@#*`<>"]/g, '');
    if (!this.seatOf(r, soul(t, t.seat(by)))) throw new Error('You are not in that room yourself.');
    if (r.meta.room && r.meta.room.by !== soul(t, t.seat(by)))
      throw new Error(`Only ${this.owner(r)?.name} can bring people into that room.`);
    if (r.meta.seats.length >= PEOPLE) throw new Error('That room is full.');
    if (this.people(t).some(p => same(p.seat.name, name))) throw new Error('Someone here has that name.');
    const part = clean(a.part, 400),
      seat = {
        id: `s${crypto.randomUUID().slice(0, 7)}`,
        name,
        provider: m.provider,
        model: m.model,
        effort: m.effort,
        color: nextTone(r.meta.seats, m.provider),
        ...(part ? { about: part } : {}),
      };
    return {
      title: name,
      detail: `${m.name}${part ? `\n${part}` : ''}`,
      folder: r.meta.title,
      go: async () => {
        r.people([...r.meta.seats, seat]);
        r.begin([seat.id]);
        return { content: [{ type: 'text', text: `${name} is in "${r.meta.title}" now.` }] };
      },
    };
  }
}
