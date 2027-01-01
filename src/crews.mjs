// Work gets a room of its own, with one owner and the people it needs. The main chat stays free: the user can ask for something else or just talk, and what they hear there is what came out, a decision, or a problem.
// The user never has to say which room they mean. What is about something that is being made, or was just made, goes to the people who make it.
import { spoke } from './brought.mjs';
import { PEOPLE, score, splits } from './score.mjs';
import {
  apart,
  big,
  taste,
  telling,
  goesOn,
  pointing,
  relates,
  shareOut,
  status,
  steers,
  asking,
  task,
  digs,
  nods,
} from './floor.mjs';
import { soul } from './rooms.mjs';
import { designer } from './taste.mjs';
import { clean } from './text.mjs';
const CREW = 4,
  NEAR = 0.3,
  TASTE = 0.6,
  FRESH_MS = 12 * 3600_000,
  OLD = 4;
// A name until a better one is there: the first telling words of what was asked.
export const nameOf = text => {
  const t = clean(text.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/https?:\/\/\S+/g, ''), 400)
    .replace(
      /^(?:(?:hey|ok|okay|so|and|please|pls|guys|can|could|you|yall|i|we|want|need|to|lets|let's|now|just)\b[\s,]*)+/i,
      '',
    )
    .split(/[.!?\n]/)[0]
    .split(' ')
    .slice(0, 6)
    .join(' ')
    .replace(/[\s,;:]+$/, '');
  return (t ? t[0].toUpperCase() + t.slice(1) : 'Work').slice(0, 40);
};
export class Crews {
  constructor({ rooms, work, place = async () => {}, name = () => {} }) {
    this.rooms = rooms;
    this.work = work;
    this.place = place;
    this.name = name;
  }
  of(t) {
    return [...this.rooms.threads.values()].filter(r => r.meta.room?.work && r.meta.room.from === t.id);
  }
  live(t) {
    return this.of(t).filter(r => !r.meta.archived && !r.meta.room.work.done);
  }
  waiting(t) {
    return t.meta.queue ?? [];
  }
  about(r) {
    return [
      r.meta.title,
      r.meta.room.purpose,
      ...r.messages
        .filter(m => m.from === 'user')
        .slice(-6)
        .map(m => m.text),
      ...this.work
        .jobs(r)
        .filter(j => j.room === r.id)
        .map(j => j.title),
    ].join('\n');
  }
  can(t) {
    return (
      !t.meta.side &&
      !t.meta.dm &&
      !t.meta.room &&
      !t.guest() &&
      t.meta.rooms &&
      t.meta.hands &&
      t.meta.mode !== 'round' &&
      t.meta.seats.filter(s => !s.muted).length > 2
    );
  }
  // Who has their hands free: not in the middle of another piece of work. Whoever only waits in a room can be called out of it.
  free(t) {
    const live = this.live(t);
    return t.meta.seats
      .filter(
        s =>
          s.away !== 'left' &&
          !s.muted &&
          t.run.get(s.id)?.state !== 'error' &&
          t.lead?.id !== s.id &&
          !live.some(r => {
            const x = this.rooms.seatOf(r, soul(t, s));
            return x && !x.away && (r.lead?.id === x.id || !this.work.idle(r, x));
          }),
      )
      .map(s => s.id);
  }
  // Does this belong to something that is being made here, or was made a moment ago? Null when it stands on its own.
  belongs(t, text, told = []) {
    if (!this.can(t)) return null;
    const here = r => r.meta.seats.some(s => !s.ice),
      live = this.live(t).filter(here),
      done = this.of(t)
        .filter(r => here(r) && r.meta.room.work.done && Date.now() - Date.parse(r.meta.room.work.done) < FRESH_MS)
        .sort((a, b) => b.meta.room.work.done.localeCompare(a.meta.room.work.done))
        .slice(0, OLD),
      all = [...live, ...done];
    if (!all.length) return null;
    if (told.length) {
      const r = live.find(r =>
        told.every(id => {
          const s = this.rooms.seatOf(r, soul(t, t.seat(id)));
          return s && !s.away && (r.lead?.id === s.id || this.work.mine(r, s.id).length);
        }),
      );
      return r ?? null;
    }
    const prev = t.messages.at(-1),
      its = prev?.was && all.find(r => r.id === prev.room);
    if (its && nods(text)) return its;
    if (apart(text)) return null;
    const [best, score] = all
        .map(r => [r, relates(text, this.about(r)) + (live.includes(r) ? 0.05 : 0)])
        .sort((a, b) => b[1] - a[1])[0],
      acts = steers(text) || asking(text),
      hits = [...telling(text)].filter(w => telling(this.about(best)).has(w)).length;
    // A question of taste is for everyone, unless it is plainly about this very thing.
    if (acts && score >= (taste(text) ? TASTE : NEAR) && (hits > 1 || score > 0.5)) return best;
    const last = live.at(-1) ?? done[0];
    if (goesOn(text) || (live.length && status(text))) return last;
    if (!pointing(text)) return null;
    // "It" and "that" mean the work only when they ask for something. What people say about it among friends stays in the main chat.
    return task(text, t.meta.folder) ||
      (live.length && steers(text) && !asking(text) && text.trim().split(/\s+/).length < 25)
      ? last
      : null;
  }
  // Big work, or anything while something else is going on. A small fix is quicker where it was asked.
  wants(t, text) {
    return this.can(t) && !!t.meta.folder && (big(text) || shareOut(text) || this.live(t).length > 0 || !!t.lead);
  }
  crew(t, lead, text, least = 0, free = this.free(t)) {
    const rest = free.filter(id => id !== lead),
      n = t.meta.seats.filter(s => !s.muted).length > 4 ? Math.max(CREW, least) : rest.length + 1;
    const from = [t.seat(lead).provider],
      order = t.pick(text, rest, rest.length),
      other = order.filter(id => !from.includes(t.seat(id).provider) && from.push(t.seat(id).provider)); // models made by different people see different things
    return [lead, ...[...other, ...order.filter(id => !other.includes(id))].slice(0, n - 1)].map(id => t.seat(id));
  }
  async start(t, m, lead, dig = false) {
    if (!this.free(t).includes(lead)) lead = t.pick(m.text, this.free(t), 1, true)[0];
    if (!lead) {
      t.commit({ t: 'meta', queue: [...this.waiting(t), { n: m.n, dig }] });
      t.changed();
      return null;
    }
    const crowded = this.live(t).length > 0;
    await this.place(t, m.text).catch?.(() => {});
    if (t.stopped()) return null;
    const family = this.rooms.family(t).map(r => r.meta.title.toLowerCase()),
      base = nameOf(m.text);
    let title = base;
    for (let i = 2; family.includes(title.toLowerCase()); i++) title = `${base} ${i}`;
    const crew = this.crew(t, lead, m.text),
      was = t.seat(lead),
      seats = crew.map(s => {
        const { away, muted, ice, ...core } = s;
        return { ...core, soul: soul(t, s), color: core.color ?? t.meta.seats.indexOf(s) };
      });
    const r = this.rooms.create({
      title,
      named: true,
      seats,
      mode: 'open',
      depth: 0,
      files: t.meta.files,
      web: !!t.meta.web,
      hands: t.meta.hands,
      access: t.meta.access,
      trust: structuredClone(t.meta.trust ?? {}),
      folder: t.meta.folder ?? '',
      own: t.meta.own ?? null,
      room: {
        from: t.id,
        by: soul(t, was),
        purpose: clean(m.text, 300),
        door: 'open',
        work: { n: m.n, at: new Date().toISOString(), ...(dig ? { dig } : {}) },
      },
    });
    // Whoever was still waiting in another room comes over from there.
    for (const s of crew) {
      for (const x of this.live(t))
        if (x !== r) {
          const o = this.rooms.seatOf(x, soul(t, s));
          if (o && !o.away) this.rooms.away(x, soul(t, s), r.id);
        }
      this.rooms.away(t, soul(t, s), r.id);
    }
    t.sent(m.n, r.id, lead);
    r.say(m.text, m.about ?? [], this.files(t, m), undefined, { main: m.n, lead, dig, apart: crowded });
    t.changed();
    Promise.resolve(this.name(r, m.text)).catch(() => {});
    return r;
  }
  // One big thing gets a room at once: whoever builds best makes it there, and the others in it stand beside them. Nobody plans first. What they say to each other is there to read, and the main chat hears what came of it.
  // `rest`: this is one of several things, these are kept for the others, and the room hears only what belongs to this one.
  pair(t, m, x, rest = null) {
    if (!this.can(t)) return null;
    const idle = this.free(t).filter(id => !this.work.mine(t, id).length && !rest?.named.includes(id)),
      free = rest ? idle.slice(0, Math.max(0, idle.length - rest.spare)) : idle, // only how many: who comes along is chosen below
      text = rest ? x.words : m.text;
    if (free.length < 2 || (rest && !splits(x, free.length))) return null;
    const want = x.who && t.meta.seats.find(s => s.name === x.who)?.id;
    if (want && !idle.includes(want)) return null;
    const artist = x.eye ? designer(t)?.id : null,
      lead = want || (artist && idle.includes(artist) ? artist : this.work.builder(t, idle, x.title)),
      many = splits(x, free.length), // enough screens for everybody
      most = many ? Math.min(free.length, x.pieces.length) : Math.max(3, 2 + (x.beside?.length ?? 0)),
      crew = this.crew(t, lead, text, many ? most : 2 + (x.beside?.length ?? 0), rest ? idle : undefined).slice(
        0,
        most,
      ),
      family = this.rooms.family(t).map(r => r.meta.title.toLowerCase()),
      base = nameOf(x.title || m.text);
    let title = base;
    for (let i = 2; family.includes(title.toLowerCase()); i++) title = `${base} ${i}`;
    const seats = crew.map(s => {
        const { away, muted, ...core } = s;
        return { ...core, soul: soul(t, s), color: core.color ?? t.meta.seats.indexOf(s) };
      }),
      by = soul(t, t.seat(lead));
    const r = this.rooms.create({
      title,
      named: true,
      seats,
      mode: 'open',
      depth: 0,
      files: t.meta.files,
      web: !!t.meta.web,
      hands: t.meta.hands,
      access: t.meta.access,
      trust: structuredClone(t.meta.trust ?? {}),
      folder: t.meta.folder ?? '',
      own: t.meta.own ?? null,
      room: {
        from: t.id,
        by,
        purpose: clean(x.words || m.text, 300),
        door: 'open',
        work: { n: m.n, at: new Date().toISOString() },
      },
    });
    t.sent(m.n, r.id, lead);
    this.rooms.moved(
      t,
      crew.map(s => s.id),
      r,
    );
    const files = this.files(t, m),
      said = r.add('user', text, {
        main: m.n,
        ...(files.length ? { files } : {}),
        ...(m.about?.length ? { about: m.about } : {}),
      });
    r.go();
    const takes = this.work.give(
      r,
      said,
      many
        ? score(
            rest ? { ...x, words: `${x.words}\n\n(Not yours, others have it already: ${rest.titles}.)` } : x,
            crew.length,
            by,
            // Whoever designs does not lay pipes first: they begin with what people see, and the best of the others lays the ground.
            x.eye && lead === artist
              ? soul(
                  t,
                  t.seat(
                    this.work.builder(
                      t,
                      crew.map(s => s.id).filter(id => id !== lead),
                      x.title,
                    ),
                  ),
                )
              : by,
          )
        : [{ ...x, for: by, ...(want ? { named: true } : {}), who: '' }],
    );
    r.commit({ t: 'takes', n: said.n, takes });
    r.send('takes', { n: said.n, takes });
    r.changed();
    t.changed();
    Promise.resolve(this.name(r, text)).catch(() => {});
    return r;
  }
  // Several things at once, and one of them is many screens: that one gets a room with most of the people, and for each of the others somebody stays. Gives back what is left to hand out, or null when nothing is worth sharing out.
  split(t, m, things) {
    const i = things.findIndex(x => splits(x, PEOPLE)),
      x = things[i];
    if (things.length < 2 || !x || x.after.length || things.some(y => y.after.includes(i + 1))) return null;
    const rest = things.filter(y => y !== x),
      named = rest.map(y => y.who && t.meta.seats.find(s => s.name === y.who)?.id).filter(Boolean),
      room = this.pair(t, m, x, {
        named,
        titles: rest.map(y => y.title).join('; '),
        // Somebody for every other thing, as long as enough are left for the big one. The rest of them wait for whoever is through first.
        spare: Math.max(
          named.length ? 0 : 1,
          Math.min(
            rest.filter(y => !y.who).length,
            t.meta.seats.filter(s => !s.muted && !s.ice).length - named.length - PEOPLE,
          ),
        ),
      });
    if (!room) return null;
    const inside = new Set(room.meta.seats.map(s => soul(room, s))),
      stayed = this.free(t)
        .filter(id => !named.includes(id))
        .map(id => soul(t, t.seat(id)))
        .filter(who => !inside.has(who));
    return {
      room,
      lead: t.meta.seats.find(s => soul(t, s) === room.meta.room.by).id,
      rest: rest.map(y => ({
        ...y,
        after: y.after.map(n => (n > i + 1 ? n - 1 : n)),
        // Otherwise somebody who only waits for the ground in there would take it, and be missing a minute later.
        ...(y.who || y.of || y.said || !stayed.length ? {} : { for: stayed.shift() }),
      })),
    };
  }
  files(t, m) {
    return (m.files ?? []).map(f => ({ ...f, at: f.at ?? t.id }));
  }
  // Said in the main chat, meant for a room.
  pass(t, r, text, { about = [], files = [], skills = [] } = {}) {
    const w = r.meta.room.work,
      over = !!w.done || !!r.meta.archived,
      lead = [this.rooms.seatOf(r, r.meta.room.by), ...r.meta.seats].find(s => s && !s.ice) ?? r.meta.seats[0],
      at = t.meta.seats.find(s => soul(t, s) === soul(r, lead));
    t.go();
    r.go();
    const m = t.add('user', text, {
      ...(about.length ? { about } : {}),
      ...(files.length ? { files } : {}),
      ...(skills.length ? { skills } : {}),
      ...(at ? { takes: [at.id] } : {}),
      room: r.id,
    });
    if (over) {
      this.reopen(t, r);
    }
    const works =
      nods(text) ||
      task(text, t.meta.folder) ||
      goesOn(text) ||
      digs(text, t.meta.folder) ||
      (steers(text) && !asking(text));
    r.say(text, about, this.files(t, m), undefined, {
      main: m.n,
      ...(r.building()
        ? {}
        : works
          ? { lead: lead.id, dig: digs(text, t.meta.folder) && !task(text, t.meta.folder) }
          : { only: lead.id }),
    });
    t.changed();
    return m;
  }
  reopen(t, r) {
    const { done, ...work } = r.meta.room.work;
    r.soft({ archived: false, room: { ...r.meta.room, work } });
    const free = this.free(t);
    for (const s of r.meta.seats) {
      const at = t.meta.seats.find(x => soul(t, x) === soul(r, s));
      if (at && (free.includes(at.id) || soul(r, s) === r.meta.room.by)) this.rooms.away(t, soul(r, s), r.id);
      else if (!s.away) this.rooms.away(r, soul(r, s), t.id);
    }
  }
  // What the owner says to the user, and whoever they asked something. What the crew says to each other stays with them, in sight for anyone who looks in.
  relay(r, id, m, kind) {
    const t = this.rooms.top(r);
    if (t === r || m.cut || (kind !== 'first' && (m.to ?? []).some(x => x !== id))) return;
    const asked = r.messages.findLast(x => spoke(x) && x.n < m.n),
      lead = r.lead?.id ?? this.rooms.seatOf(r, r.meta.room.by)?.id;
    if (
      !(id === lead && ['finish', 'mend', 'last', 'more'].includes(kind)) &&
      !(asked?.main && (id === lead || asked.takes?.includes(id)))
    )
      return;
    // Until it is one thing, the user hears of each part as it comes in. What the lead says in between is for the others.
    const parts =
      asked && kind !== 'first' && !m.reports?.length
        ? this.work.jobs(r).filter(j => j.role && j.n === asked.n && j.room === r.id)
        : [];
    if (parts.some(j => ['whole', 'walk'].includes(j.role) && ['open', 'doing'].includes(j.state))) return;
    this.bring(r, id, m);
  }
  // A part of it is in: the user reads so at that moment, from whoever made it.
  landed(j) {
    const r = this.rooms.threads.get(j.room),
      s = r?.meta.room?.work && j.role === 'share' && j.result && r.meta.seats.find(s => soul(r, s) === j.by);
    if (s) this.bring(r, s.id, { n: j.n, text: j.result });
  }
  bring(r, id, m) {
    const t = this.rooms.top(r),
      s = r.seat(id),
      at = t.meta.seats.find(x => soul(t, x) === soul(r, s)),
      copy = t.add(at?.id ?? soul(r, s), m.text, {
        ...(at ? {} : { name: s.name, model: s.model, provider: s.provider }),
        via: r.meta.title,
        room: r.id,
        was: m.n,
        round: 'chat',
        ...(m.files ? { files: m.files.map(f => ({ ...f, at: f.at ?? r.id })) } : {}),
        ...(m.links ? { links: m.links } : {}),
        ...(m.reports ? { reports: m.reports } : {}),
      });
    t.pinner?.passed(r, m, t, copy);
    t.changed();
  }
  // The user answers in the main chat what someone in a room asked.
  answer(t, src, text, reply, who) {
    const r = this.rooms.threads.get(src.room);
    if (!r) return null;
    const m = t.add('user', text, { reply, room: r.id, ...(who ? { who } : {}) });
    t.go();
    r.go();
    if (r.meta.room.work.done) this.reopen(t, r);
    r.reply(text, { ...reply, n: src.was }, who, m.n);
    t.changed();
    return m;
  }
  skip(t, ns) {
    for (const n of ns) {
      const m = t.messages.find(m => m.n === n);
      if (m?.room && m.was) this.rooms.threads.get(m.room)?.skip([m.was]);
    }
  }
  // The work is there. Its room closes, everyone is back, and whatever waited for them starts.
  rested(r) {
    const w = r.meta.room.work,
      t = this.rooms.top(r);
    if (
      w.done ||
      r.building() ||
      r.stopped() ||
      r.cards().length ||
      !['built', 'wrap', 'quiet'].includes(r.rest) ||
      !r.messages.some(m => m.from !== 'user')
    )
      return;
    if (r.rest !== 'built' && [...r.run.values()].some(x => x.state === 'error')) return;
    // Whatever happened in between: the user hears how it ended, in the chat where they asked.
    const asked = r.messages.findLast(spoke)?.n ?? 0;
    if (!t.messages.some(m => m.room === r.id && m.was > asked)) {
      const said = r.messages.filter(m => m.from !== 'user' && !m.cut && m.n > asked && r.seat(m.from)),
        lead = this.rooms.seatOf(r, r.meta.room.by)?.id,
        m =
          said.findLast(m => m.from === lead && m.round === 'finish') ??
          said.findLast(m => !(m.to ?? []).length) ??
          said.at(-1);
      if (m) this.bring(r, m.from, m);
    }
    r.soft({ archived: true, room: { ...r.meta.room, work: { ...w, done: new Date().toISOString() } } });
    t.people(t.meta.seats.map(({ away, ...s }) => (away && away !== r.id ? { ...s, away } : s)));
    t.changed();
    this.mind(t);
  }
  mind(t) {
    const [next, ...queue] = this.waiting(t);
    if (!next || t.stopped() || t.starting || !this.free(t).length) return;
    const m = t.messages.find(m => m.n === next.n);
    t.commit({ t: 'meta', queue });
    if (!m) return;
    t.starting = true;
    Promise.resolve(this.start(t, m, t.pick(m.text, this.free(t), 1, true)[0], next.dig))
      .catch(e => console.error('Could not start waiting work:', e.message))
      .finally(() => {
        t.starting = false;
      });
  }
  // For whoever is in the main chat: where the work stands, so they can say so without asking.
  state(r) {
    const jobs = this.work.jobs(r).filter(j => j.room === r.id && !j.look),
      last = r.messages.findLast(m => m.from !== 'user' && !m.cut);
    return `${
      jobs.length
        ? ` Parts: ${jobs
            .slice(-8)
            .map(
              j =>
                `"${j.title.slice(0, 80)}" (${j.state === 'done' ? 'in' : j.state === 'open' ? 'not started' : j.state === 'dropped' ? 'dropped' : `${this.work.name(r, j.by)} is on it`})`,
            )
            .join(', ')}.`
        : ''
    }${last ? ` Last said there, by ${r.name(last.from)}: "${last.text.slice(0, 240)}"` : ''}`;
  }
}
