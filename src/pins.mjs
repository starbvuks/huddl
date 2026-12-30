// What stands at the top of a thread, so the user does not have to look for it: put there by the user or by somebody here, for a while or for good.
// Everyone decides for themselves what is worth it, within a small number. A pin belongs to one thread and never leaves it; what is said in a side chat or a private chat stays there.
import { randomUUID } from 'node:crypto';
import { realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { SECRET } from './redact.mjs';
import { soul } from './rooms.mjs';
export const EACH = 3; // how many somebody may have up at once
const ALL = 40,
  TICK_MS = 10_000,
  MIN = 60_000,
  HOUR = 60 * MIN,
  DAY = 24 * HOUR,
  FAR = 90 * DAY,
  HOME = homedir();
const HOW =
  'Say until when: "2h", "tonight", "tomorrow", "2027-01-31 18:00", "job" (until your job is in), "job ID", or "good" for always.';
const clean = (v, max) =>
  String(v ?? '')
    .replace(/[\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
const words = (s, max = 90) => {
  const t = clean(
    String(s)
      .split('```')[0]
      .split('\n')
      .map(l =>
        l
          .replace(/^\s*(?:#{1,6}|[-*•>]|\d+[.)])\s+/, '')
          .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
          .replace(/[*_`]/g, '')
          .trim(),
      )
      .find(Boolean) ?? '',
    400,
  );
  return t.length > max ? `${t.slice(0, max).replace(/\s+\S*$/, '')}…` : t;
};
const endOf = (now, days) => {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, 23, 59, 59).getTime();
};
/**
 * Until when, in their words. For good is null. What cannot be read is refused, never guessed.
 * @param {string} said
 * @param {number} now
 * @param {(id: string) => any} job finds a job on the list
 */
export function untilOf(said, now = Date.now(), job = () => null) {
  const s = clean(said, 60)
    .toLowerCase()
    .replace(/^(?:until|for|in)\s+/, '')
    .replace(/^(?:the|this|my)\s+(?=job)/, '');
  let at = 0;
  if (/^(good|ever|always|permanent(?:ly)?|forever)$/.test(s)) return null;
  if (!s) throw new Error(HOW);
  const j = /^job(?:\s+(?:is\s+(?:in|done)|#?([\w-]{2,20})))?$/.exec(s);
  if (j) {
    const x = job(j[1] ?? '');
    if (!x) throw new Error(`There is no such job on the list any more. ${HOW}`);
    return { job: x.id, title: x.title.slice(0, 120) };
  }
  const span = /^(\d{1,4})\s*(m|min|minutes?|h|hours?|d|days?|w|weeks?)$/.exec(s),
    day = /^(\d{4})-(\d\d)-(\d\d)(?:[ t](\d{1,2}):(\d\d))?$/.exec(s),
    clock = /^(\d{1,2}):(\d\d)$/.exec(s);
  if (span) at = now + +span[1] * { m: MIN, h: HOUR, d: DAY, w: 7 * DAY }[span[2][0]];
  else if (/^(tonight|today|(the )?end of (the )?day)$/.test(s)) at = endOf(now, 0);
  else if (s === 'tomorrow') at = endOf(now, 1);
  else if (day) at = new Date(+day[1], +day[2] - 1, +day[3], +(day[4] ?? 23), +(day[5] ?? 59)).getTime();
  else if (clock && +clock[1] < 24 && +clock[2] < 60) {
    const d = new Date(now);
    d.setHours(+clock[1], +clock[2], 0, 0);
    at = d.getTime();
    if (at <= now) at = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, +clock[1], +clock[2]).getTime();
  }
  if (!at) throw new Error(HOW);
  if (at <= now) throw new Error('That time has passed.');
  if (at - now > FAR) throw new Error('That is more than three months away. Say "good" to keep it always.');
  return { at: new Date(at).toISOString() };
}
const when = iso =>
  new Date(iso).toLocaleString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
export const untilSaid = u => (!u ? 'for good' : u.at ? `until ${when(u.at)}` : `until the job "${u.title}" is in`);
const KIND = {
  message: 'message',
  file: 'file',
  path: 'file',
  report: 'report',
  job: 'job',
  sheet: 'on the canvas',
  idea: 'on the board',
  link: 'link',
};
export const keyOf = p =>
  `${p.kind} ${p.in ?? ''} ${p.kind === 'message' ? p.n : p.kind === 'file' ? `${p.n} ${p.ref}` : p.ref}`;
// A guest sees what is pinned, as far as they can see the thing itself: no jobs, no paths, no addresses, nothing from a room.
export const forGuest = l =>
  (l ?? [])
    .filter(p => ['message', 'file', 'report', 'sheet', 'idea'].includes(p.kind) && !p.in)
    .map(({ id, kind, ref, n, type, title, why, by, name, at, until }) => ({
      id,
      kind,
      ref,
      n,
      type,
      title,
      why,
      by,
      name,
      at,
      until: until?.at ? { at: until.at } : until ? { job: '', title: '' } : null,
    }));

// How a thread keeps them.
export function applyPin(t, d) {
  if (d.op === 'add') {
    t.pins = [...t.pins.filter(p => p.id !== d.pin.id), d.pin];
    return;
  }
  const p = t.pins.find(p => p.id === d.id);
  if (!p) return;
  if (d.by === 'user' && p.by !== 'user') t.unpinned.add(keyOf(p));
  t.pins = t.pins.filter(x => x !== p);
}
export class Pins {
  constructor({ threads, work = null, made = null, now = Date.now }) {
    this.threads = threads;
    this.work = work;
    this.made = made;
    this.now = now;
  }
  start() {
    for (const t of this.threads.values()) this.tidy(t);
    this.timer = setInterval(() => {
      for (const t of this.threads.values()) if (t.pins.length) this.tidy(t);
    }, TICK_MS);
    this.timer.unref();
  }
  put(t, pin) {
    t.commit({ t: 'pin', op: 'add', pin });
    this.tell(t);
    return pin;
  }
  off(t, p, by) {
    t.commit({ t: 'pin', op: 'drop', id: p.id, ...(by ? { by } : {}) });
    this.tell(t);
  }
  tell(t) {
    t.send('pins', { pins: t.pins });
  }
  // Those whose time is over, and those whose thing is gone, leave without a word.
  over(t, p) {
    if (p.until?.at) return +new Date(p.until.at) <= this.now();
    if (p.until?.job) {
      const j = t.top().jobs.find(j => j.id === p.until.job);
      if (!j || ['done', 'dropped'].includes(j.state)) return true;
    }
    return p.kind === 'message' || p.kind === 'file'
      ? !t.messages.some(m => m.n === p.n)
      : p.kind === 'sheet'
        ? !t.top().sheets.some(s => s.id === p.ref && !s.gone)
        : p.kind === 'job'
          ? !t.top().jobs.some(j => j.id === p.ref && j.state !== 'dropped')
          : p.kind === 'idea'
            ? !t.board.some(i => i.id === p.ref)
            : false;
  }
  tidy(t) {
    const old = t.pins.filter(p => this.over(t, p));
    for (const p of old) t.commit({ t: 'pin', op: 'drop', id: p.id });
    if (old.length) this.tell(t);
  }
  // Something on the list of jobs or on the canvas changed: the rooms and side chats of that thread may have pins that hang on it.
  look(top) {
    for (const t of this.threads.values())
      if (t.pins.length && (t === top || t.meta.room?.from === top.id || t.meta.side === top.id)) this.tidy(t);
  }
  // What exactly is meant. Everything is looked up here, so nothing can be pinned that is not in this thread.
  async find(t, a) {
    const gone = what => {
        throw new Error(`${what} is not here any more.`);
      },
      top = t.top();
    switch (a.kind) {
      case 'message': {
        const m = t.messages.find(m => m.n === +a.n) ?? gone('That message');
        const r = !m.text.trim() && t.reports.find(r => m.reports?.includes(r.id));
        return {
          kind: 'message',
          n: m.n,
          from: m.from,
          title: words(m.text) || r?.title || m.files?.[0]?.name || m.links?.[0]?.title || `Message #${m.n}`,
        };
      }
      case 'file': {
        const m = t.messages.find(m => m.n === +a.n) ?? gone('That message'),
          f = m.files?.find(f => f.id === a.ref) ?? gone('That file');
        return {
          kind: 'file',
          n: m.n,
          ref: f.id,
          type: f.type,
          title: clean(f.name, 120),
          ...(f.at && f.at !== t.id ? { from: f.at } : {}),
        };
      }
      case 'report': {
        const of = a.in && a.in !== t.id ? this.threads.get(a.in) : t,
          r = of?.reports.find(r => r.id === a.ref) ?? gone('That document');
        if (of !== t && (of.meta.side || of.meta.dm || of.top() !== top))
          throw new Error('What is in a private chat stays there.');
        return { kind: 'report', ref: r.id, title: r.title, ...(of !== t ? { in: of.id } : {}) };
      }
      case 'job': {
        const j = top.jobs.find(j => j.id === a.ref && j.state !== 'dropped') ?? gone('That job');
        return { kind: 'job', ref: j.id, title: clean(j.title, 120) };
      }
      case 'sheet': {
        const s = top.sheets.find(s => s.id === a.ref && !s.gone) ?? gone('That');
        return { kind: 'sheet', ref: s.id, title: s.title };
      }
      case 'idea': {
        const i = t.board.find(i => i.id === a.ref) ?? gone('That note');
        return { kind: 'idea', ref: i.id, ...(i.n ? { n: i.n } : {}), title: words(i.text) };
      }
      case 'link': {
        let u;
        try {
          u = new URL(String(a.ref));
        } catch {
          throw new Error('That is not an address.');
        }
        if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw new Error('That is not an address.');
        return {
          kind: 'link',
          ref: u.href.slice(0, 1000),
          title: clean(a.title, 90) || `${u.host}${u.pathname}`.replace(/\/$/, '').slice(0, 90),
        };
      }
      // One from the list of what they made, or one in the folder of the thread.
      case 'made': {
        const l = await this.made.list(t),
          f = l.find(f => f.type === 'file' && f.id === a.ref) ?? gone('That file');
        if (f.private && f.thread !== t.id) throw new Error('What is in a private chat stays there.');
        return this.path(await this.made.file(t, f.id));
      }
      case 'path': {
        if (!t.meta.files || t.guest()) throw new Error('Files on this Mac are turned off in this thread.');
        const said = path.resolve(String(a.ref).replace(/^~(?=[\\/]|$)/, HOME)),
          real = await realpath(said).catch(() => gone('That file')),
          home =
            t.meta.folder &&
            (await realpath(path.resolve(t.meta.folder.replace(/^~(?=[\\/]|$)/, HOME))).catch(() => null));
        if (SECRET.test(real)) throw new Error('That looks like a file with keys or passwords.');
        if (!(await stat(real)).isFile()) throw new Error('That is a folder.');
        if (!home || !real.startsWith(home + path.sep)) {
          const l = this.made ? await this.made.list(t) : [],
            f = l.find(f => f.type === 'file' && path.join(f.folder.replace(/^~/, HOME), f.title) === said);
          if (!f || (f.private && f.thread !== t.id))
            throw new Error(
              'That file is outside the folder of this thread. Share it with a message and pin the message.',
            );
        }
        return this.path(real);
      }
      default:
        throw new Error('Say what to pin.');
    }
  }
  path(f) {
    return { kind: 'path', ref: f, title: path.basename(f) };
  }
  // `by` is 'user' or a seat. What is up already gets the new reason and time instead of standing there twice.
  async add(t, by, a) {
    const until = a.until === undefined && by === 'user' ? null : this.until(t, by, a.until);
    return this.set(t, by, await this.find(t, a), a.why, until);
  }
  set(t, by, thing, reason, until) {
    const user = by === 'user',
      me = user ? null : soul(t, t.seat(by)),
      why = clean(reason, 140),
      old = t.pins.find(p => keyOf(p) === keyOf(thing));
    if (!user && !why) throw new Error('Say why in a few words. The user reads it.');
    if (old && !user && old.soul !== me)
      throw new Error(`That is pinned already, by ${old.by === 'user' ? 'the user' : old.name}.`);
    if (!user && t.unpinned.has(keyOf(thing))) throw new Error('The user took that down. Leave it.');
    if (!old && !user && t.pins.filter(p => p.soul === me).length >= EACH)
      throw new Error(
        `You have ${EACH} up already, and that is the most. Take the one down that matters least now: ${t.pins
          .filter(p => p.soul === me)
          .map(p => `${p.id} "${p.title}"`)
          .join(', ')}.`,
      );
    if (!old && t.pins.length >= ALL) throw new Error('There is no room for more pins. Take one down first.');
    const s = user ? null : t.seat(by);
    return this.put(t, {
      id: old?.id ?? randomUUID().slice(0, 6),
      ...thing,
      why,
      by: user ? 'user' : by,
      name: user ? 'You' : s.name,
      ...(user ? {} : { soul: me }),
      at: new Date(this.now()).toISOString(),
      until,
    });
  }
  until(t, by, said) {
    return untilOf(said, this.now(), id => {
      const live = this.work?.live(t) ?? t.top().jobs.filter(j => !['done', 'dropped'].includes(j.state));
      return id ? live.find(j => j.id === id) : by === 'user' ? null : this.work?.mine(t, by)[0];
    });
  }
  // The user may change any of them.
  change(t, id, { do: what, until }) {
    const p = t.pins.find(p => p.id === id);
    if (!p) throw new Error('That is not pinned any more.');
    if (what === 'drop') return this.off(t, p, 'user');
    if (what === 'keep') return this.put(t, { ...p, until: null, held: true });
    if (what === 'until') return this.put(t, { ...p, until: this.until(t, 'user', until), held: true });
    throw new Error('Nothing to do.');
  }

  /* ---------- what somebody here can do ---------- */
  // In a room of work the user is in the main chat, so what is for them goes up there. Everywhere else a pin stays where it was made.
  home(t) {
    return t.meta.room?.work ? t.top() : t;
  }
  seatIn(t, me) {
    return t.meta.seats.find(s => soul(t, s) === me)?.id;
  }
  what(_t, said) {
    const s = clean(said, 1000),
      m = /^#?(\d+)$/.exec(s) ?? /^message\s+#?(\d+)$/i.exec(s),
      x = /^(report|document|job|canvas|sheet)\s+#?([\w-]+)$/i.exec(s);
    return m
      ? { kind: 'message', n: +m[1] }
      : x
        ? {
            kind: { report: 'report', document: 'report', job: 'job', canvas: 'sheet', sheet: 'sheet' }[
              x[1].toLowerCase()
            ],
            ref: x[2],
          }
        : /^https?:\/\//i.test(s)
          ? { kind: 'link', ref: s }
          : /^(?:file\s+)?(~?[\\/]|[a-z]:[\\/])/i.test(s)
            ? { kind: 'path', ref: s.replace(/^file\s+/i, '') }
            : null;
  }
  async tool(t, by, a) {
    const me = soul(t, t.seat(by)),
      home = this.home(t),
      at = this.seatIn(home, me),
      all = home === t ? [t] : [t, home],
      find = id => {
        for (const x of all) {
          const p = x.pins.find(p => p.id === clean(id, 20));
          if (p) return [x, p];
        }
        throw new Error('There is no pin with that id.');
      };
    if (a.action === 'drop' || a.action === 'change') {
      const [x, p] = find(a.id);
      if (p.soul !== me)
        throw new Error(`That one is ${p.by === 'user' ? "the user's" : `${p.name}'s`}. Leave it to them.`);
      if (a.action === 'drop') {
        if (p.held) throw new Error('The user chose to keep it. Leave it up.');
        this.off(x, p);
        return 'Taken down.';
      }
      if (p.held && a.until !== undefined) throw new Error('The user set how long it stays. Leave that as it is.');
      const next = this.put(x, {
        ...p,
        ...(a.why ? { why: clean(a.why, 140) } : {}),
        ...(a.until !== undefined ? { until: this.until(t, by, a.until) } : {}),
      });
      return `Changed. It stays ${untilSaid(next.until)}.`;
    }
    if (a.action !== 'add') throw new Error('Use add, change or drop.');
    const until = this.until(t, by, a.until);
    if (!clean(a.why, 140)) throw new Error('Say why in a few words. The user reads it.');
    if (/^(this|my|this message|my message|this answer|my answer)$/i.test(clean(a.what, 40) || 'this')) {
      const r = t.run.get(by);
      if (!r?.busy) throw new Error('Pin your own message while it is your turn.');
      if (home.pins.filter(p => p.soul === me).length >= EACH)
        throw new Error(`You have ${EACH} up already, and that is the most. Take one of yours down first.`);
      r.pin = { why: a.why, until };
      return `The message you are writing now goes up with it, ${untilSaid(until)}.`;
    }
    const thing = this.what(t, a.what);
    if (!thing)
      throw new Error(
        'Say what: "this" (the message you are writing), "#12", "report ID", "job ID", "canvas ID", the path of a file, or an address.',
      );
    const to = at && thing.kind !== 'message' ? home : t,
      found = await this.find(
        thing.kind === 'path' ? t : to,
        thing.kind === 'report' && to !== t
          ? { ...thing, in: t.reports.some(r => r.id === thing.ref) ? t.id : undefined }
          : thing,
      );
    const p = this.set(to, to === t ? by : at, found, a.why, until);
    return `Pinned "${p.title}" at the top for the user, ${untilSaid(p.until)}. Its id is ${p.id}.`;
  }
  // Their message is there now, and so is its pin. Said in a room of work and passed on to the main chat, it is pinned there.
  async posted(t, by, m) {
    const r = t.run.get(by),
      p = r?.pin;
    if (!p) return;
    r.pin = null;
    if (!m) return;
    try {
      this.set(t, by, await this.find(t, { kind: 'message', n: m.n }), p.why, p.until);
    } catch (e) {
      t.jot(by, `Your message was not pinned: ${e.message}`);
    }
  }
  async passed(r, m, t, copy) {
    const p = r.pins.find(p => p.kind === 'message' && p.n === m.n && p.by !== 'user');
    if (!p) return;
    const at = this.seatIn(t, p.soul);
    if (!at) return;
    try {
      this.set(t, at, await this.find(t, { kind: 'message', n: copy.n }), p.why, p.until);
      this.off(r, p);
    } catch {
      /* it stays in the room */
    }
  }
  // For everyone here: what the user has in front of them.
  list(t, id) {
    const me = soul(t, t.seat(id));
    return t.pins
      .map(
        p =>
          `- ${p.id}: "${p.title}" (${p.kind === 'message' ? `#${p.n}` : KIND[p.kind]}), by ${p.by === 'user' ? 'the user' : p.soul === me ? 'you' : p.name}, ${untilSaid(p.until)}${p.why ? `: ${p.why}` : ''}`,
      )
      .join('\n');
  }
}
