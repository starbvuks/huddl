// Budgets: how much of each AI the user wants used. Past that line everybody who runs on it is on ice in every thread, until its meter starts over or the user moves the line.
// A plan is counted by its own meter, in percent. A provider with the user's own key has no meter: what it costs is added up here, in dollars.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { meterOf, ranOut, saidBack, sharedBy, shares } from './dry.mjs';
const MIN = 60_000,
  BLIND_MS = 45 * MIN,
  KEEP_MS = 40 * 864e5,
  GUESS_MS = 60 * MIN, // nobody says when it is over: it is tried again after that
  EMPTY = 95,
  round = n => Math.round(n * 1e6) / 1e6,
  day = ms => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
const LONG = ['This month', 'This week', '5-hour limit'],
  plain = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
// "This week, Fable" counts one family of models only.
const about = (label, model) => {
  const only = label.split(', ')[1];
  return !only || plain(model ?? '').includes(plain(only));
};
export class Budgets {
  // meters: what every plan says now. keyed: does it run on the user's own key. again: ask one meter again if that is longer ago than so many ms.
  constructor({
    file = '',
    meters,
    blind = () => 0,
    keyed = () => false,
    again = async () => {},
    rooms,
    ice,
    name = p => p,
    tell = () => {},
    now = Date.now,
  }) {
    this.file = file;
    this.meters = meters;
    this.blind = blind;
    this.keyed = keyed;
    this.again = again;
    this.rooms = rooms;
    this.ice = ice;
    this.name = name;
    this.tell = tell;
    this.now = now;
    this.caps = {};
    this.days = {};
    this.sessions = {};
    this.dry = [];
    this.was = '';
    if (file)
      try {
        const { caps = {}, days = {}, sessions = {}, dry = [] } = JSON.parse(readFileSync(file, 'utf8'));
        this.caps = caps;
        this.days = days;
        this.sessions = sessions;
        this.dry = dry;
      } catch {}
  }
  keep() {
    if (!this.file) return;
    try {
      writeFileSync(
        `${this.file}.new`,
        JSON.stringify({ caps: this.caps, days: this.days, sessions: this.sessions, dry: this.dry }),
      );
      renameSync(`${this.file}.new`, this.file);
    } catch (e) {
      console.error('Budgets were not saved:', e.message);
    }
  }
  start() {
    this.look();
    this.timer = setInterval(() => {
      try {
        this.look();
      } catch (e) {
        console.error('Could not look after the budgets:', e.message);
      }
    }, 5000);
    this.timer.unref();
    this.eye = setInterval(() => this.watch(), 30_000);
    this.eye.unref();
  }

  // The engine says what a session has cost so far, over and over: only what is new counts.
  paid(p, session, amount) {
    if (!(amount >= 0) || !session) return;
    const now = this.now(),
      [had = 0] = this.sessions[session] ?? [],
      more = amount - had;
    if (more <= 0) return;
    for (const k in this.sessions) if (now - this.sessions[k][1] > KEEP_MS) delete this.sessions[k];
    this.sessions[session] = [amount, now];
    const d = (this.days[p] ??= {}),
      k = day(now);
    d[k] = round((d[k] ?? 0) + more);
    for (const x in d) if (now - new Date(x) > KEEP_MS) delete d[x];
    this.keep();
    this.look();
  }
  spent(p) {
    const now = new Date(this.now()),
      d = this.days[p] ?? {},
      k = day(now),
      y = now.getFullYear(),
      m = now.getMonth();
    return [
      { label: 'Today', spent: d[k] ?? 0, resets: new Date(y, m, now.getDate() + 1).toISOString() },
      {
        label: 'This month',
        spent: round(Object.entries(d).reduce((n, [x, v]) => n + (x.slice(0, 7) === k.slice(0, 7) ? v : 0), 0)),
        resets: new Date(y, m + 1, 1).toISOString(),
      },
    ];
  }
  limits(p) {
    return this.keyed(p) ? this.spent(p) : (this.meters()[p]?.limits ?? []);
  }

  set(p, label, at) {
    const money = this.keyed(p),
      n = at === null || at === '' ? null : Number(at);
    if (n !== null && !(n > 0 && n <= (money ? 100_000 : 100)))
      throw new Error(money ? 'Write an amount in dollars.' : 'A budget is between 1 and 100 percent.');
    if (!this.limits(p).some(l => l.label === label)) throw new Error('That meter is not there right now.');
    const c = { ...this.caps[p] };
    if (n === null || (!money && n >= 100)) delete c[label];
    else c[label] = money ? Math.round(n * 100) / 100 : Math.round(n);
    if (Object.keys(c).length) this.caps[p] = c;
    else delete this.caps[p];
    this.keep();
    this.look();
  }
  // One agent can have a line of their own, on the longest meter of what they run on.
  main(p) {
    const l = this.limits(p).filter(l => !l.label.includes(', '));
    return this.keyed(p) ? l[1] : (LONG.map(x => l.find(y => y.label === x)).find(Boolean) ?? l[0]);
  }
  // Somebody could not go on because what they run on is used up. True when that is what happened: then they are on ice until it is there again, and so is everybody who shares it with them.
  ranDry(seat, said) {
    if (!ranOut(said)) return false;
    const p = seat.provider,
      model = seat.model ?? '',
      now = this.now(),
      mine = d => d.p === p && shares(d.for, model),
      d = this.dry.find(mine) ?? { p, for: this.keyed(p) ? '' : sharedBy(p, model) };
    Object.assign(d, { at: now, model, said: String(said).slice(0, 300), full: '' });
    this.dry = [...this.dry.filter(x => x !== d && !mine(x)), d];
    this.read(d);
    this.keep();
    // The meter may be from a while ago. It is asked now, and then the time is right.
    Promise.resolve(this.keyed(p) ? null : this.again(p, 0))
      .then(() => {
        if (!this.dry.includes(d)) return;
        this.read(d);
        this.keep();
        this.look();
      })
      .catch(() => {});
    return true;
  }
  // When it is over: by the meter that is full, by what the message said, or by the meter it named. Otherwise it is tried again in a while.
  read(d) {
    const l = this.keyed(d.p) ? [] : this.limits(d.p).filter(l => about(l.label, d.model)),
      ahead = x => (x && Date.parse(x) > d.at ? Date.parse(x) : 0),
      full = l.filter(l => l.used >= EMPTY && ahead(l.resets)).sort((a, b) => ahead(b.resets) - ahead(a.resets))[0],
      named = l.find(l => l.label === meterOf(d.said));
    if (full) d.full = full.label;
    if (full && !full.label.includes(', ') && d.p !== 'opencode') d.for = '';
    d.until = new Date(
      (full && ahead(full.resets)) || saidBack(d.said, d.at) || ahead(named?.resets) || d.at + GUESS_MS,
    ).toISOString();
  }
  // The time is over, or its meter has started over before that.
  wet() {
    const now = this.now(),
      left = this.dry.filter(d => {
        if (!(Date.parse(d.until) > now)) return false;
        const m = d.full && this.limits(d.p).find(l => l.label === d.full);
        return !(m && m.used < EMPTY - 5);
      });
    if (left.length === this.dry.length) return;
    this.dry = left;
    this.keep();
  }
  // The user knows better, because they bought more for example: it is tried again now.
  retry({ provider, model = '' }) {
    this.dry = this.dry.filter(d => !(d.p === provider && shares(d.for, model)));
    this.keep();
  }
  // The line that is passed, if there is one. The one that takes longest to start over decides when they are back.
  full(p, { model = '', cap = 0 } = {}) {
    const caps = this.caps[p],
      dry = this.dry.find(d => d.p === p && shares(d.for, model) && Date.parse(d.until) > this.now());
    if (dry) return { label: 'out', resets: dry.until };
    if (!caps && !cap) return null;
    const over = [],
      n = l => l.spent ?? l.used;
    for (const l of this.limits(p)) if (caps?.[l.label] && about(l.label, model) && n(l) >= caps[l.label]) over.push(l);
    const own = cap && this.main(p);
    if (own && n(own) >= cap) over.push(own);
    if (over.length) return over.reduce((a, b) => ((b.resets ?? '9') > (a.resets ?? '9') ? b : a));
    const since = !this.keyed(p) && this.blind(p);
    return since && this.now() - since > BLIND_MS ? { label: 'blind' } : null; // a meter nobody can read for so long is no reason to go on spending in the dark
  }
  // How much room is left before the line, for whoever hands out work. 1 is all of it.
  room(p) {
    const l = this.limits(p),
      c = this.caps[p] ?? {};
    if (this.keyed(p)) {
      const x = l.filter(l => c[l.label]);
      return x.length ? Math.max(0, 1 - Math.max(...x.map(l => l.spent / c[l.label]))) : 0.7;
    }
    return l.length ? Math.max(0, 1 - Math.max(...l.map(l => l.used / (c[l.label] ?? 100)))) : 0.7;
  }

  hold(t, ids) {
    const by = new Map();
    for (const id of ids) {
      const s = t.seat(id),
        f = s && !s.ice && s.away !== 'left' && this.full(s.provider, s);
      if (f) by.set(id, [s, f]);
    }
    for (const [id, [s, f]] of by)
      if (!t.seat(id)?.ice)
        this.ice
          .put(t, [id], f.resets ?? null, {
            budget: this.name(s.provider),
            ...(f.label === 'blind' ? { blind: true } : {}),
            ...(f.label === 'out' ? { out: true } : {}),
          })
          .catch(e => console.error('Budget:', e.message));
    return by.size;
  }
  // Every few seconds: whoever is at something past the line stops, whoever has room again comes back. A thread where nothing goes on is left alone until something does.
  /** Cursor's seven-day plan was called a month until its meter got the right name: the budget set under the old one goes on. */
  renamed() {
    const { 'This month': old, ...c } = this.caps.cursor ?? {},
      has = label => this.limits('cursor').some(l => l.label === label);
    if (!old || this.keyed('cursor') || has('This month') || !has('This week')) return;
    this.caps.cursor = { 'This week': old, ...c };
    this.keep();
  }
  look() {
    this.wet();
    this.renamed();
    const back = new Map();
    for (const t of this.rooms.threads.values()) {
      if (t.meta.archived) continue;
      for (const s of t.meta.seats) {
        const f = s.ice?.budget && this.full(s.provider, s);
        if (s.ice?.out && f?.label === 'out' && f.resets !== s.ice.until)
          this.ice.save(t, s, { ...s, ice: { ...s.ice, until: f.resets } });
        if (s.ice?.budget && !f) {
          const top = this.ice.top(t),
            me = this.ice.of(t, s);
          back.set(`${top.id} ${me}`, [top, me]);
        }
      }
      if (!t.stopped() && (t.active() || t.driving))
        this.hold(
          t,
          t.meta.seats.map(s => s.id),
        );
    }
    for (const [top, me] of back.values()) this.ice.wake(top, me);
    const now = JSON.stringify(this.view({}));
    if (now !== this.was) {
      this.was = now;
      this.tell();
    }
  }
  // While somebody spends, the meter is asked again: every few minutes, and every minute close to the line.
  watch() {
    const uses = new Map();
    for (const t of this.rooms.threads.values())
      for (const s of t.meta.seats)
        if (this.caps[s.provider] || s.cap || s.ice?.out) {
          const on = t.run.get(s.id)?.busy,
            u = uses.get(s.provider) ?? { on: false, held: false, caps: [] };
          u.on ||= !!on;
          u.held ||= !!s.ice?.budget;
          if (s.cap) u.caps.push(s.cap);
          uses.set(s.provider, u);
        }
    for (const [p, u] of uses) {
      if (this.keyed(p) || (!u.on && !u.held)) continue;
      const c = this.caps[p] ?? {},
        near =
          this.limits(p).some(l => l.used >= (c[l.label] ?? 101) - 10) ||
          u.caps.some(x => (this.main(p)?.used ?? 0) >= x - 10);
      this.again(p, !u.on ? 10 * MIN : (near ? 1 : 3) * MIN * (p === 'cursor' ? 2 : 1)).catch(() => {});
    }
  }
  // What the page shows next to the meters.
  view(all) {
    const out = { ...all },
      add = p => {
        const f = this.full(p),
          l = f && this.limits(p).find(x => x.label === f.label);
        out[p] = {
          ...(out[p] ?? { limits: [] }),
          ...(this.keyed(p) ? { limits: this.spent(p) } : {}),
          ...(this.caps[p] ? { caps: this.caps[p] } : {}),
          ...(f ? { held: { label: f.label, ...((l ?? f).resets ? { resets: (l ?? f).resets } : {}) } } : {}),
        };
      };
    for (const p of new Set([...Object.keys(all), ...Object.keys(this.caps), ...Object.keys(this.days)]))
      if (all[p] || this.keyed(p)) add(p);
    return out;
  }
  // One agent's own line, everywhere they have a place.
  own(t, id, cap) {
    const n = cap === null ? 0 : Number(cap),
      s = t.seat(id);
    if (!s) throw new Error('They are not in this room.');
    if (n && !(n > 0 && n <= (this.keyed(s.provider) ? 100_000 : 100))) throw new Error('That is not a budget.');
    for (const x of this.ice.seats(t, this.ice.of(t, s))) {
      const { cap: _, ...rest } = x.s;
      this.ice.save(x.r, x.s, n ? { ...rest, cap: n } : rest);
    }
    this.look();
  }
}
