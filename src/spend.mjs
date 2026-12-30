// What everybody used. Every finished turn leaves one line of numbers in spend/<month>.jsonl, and the Usage page adds them up.
// A line says when, where, who, which model, what for, how long, and what the provider reported (counts.mjs). Never a word of
// what was said, and never an account. What a provider does not report is not in the line.
//
// Lines of one turn: the first is the turn. `go: 1` is more of the same turn (it was asked again, or looked something up),
// `go: 2` what helpers inside the model's own tool used. They add tokens to the turn and are no turns themselves.
import {
  appendFileSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readSync,
  readFileSync,
  renameSync,
} from 'node:fs';
import { statSync, writeFileSync } from 'node:fs';
import { open, readdir } from 'node:fs/promises';
import path from 'node:path';
import { setImmediate as breathe } from 'node:timers/promises';
import { PARTS } from './counts.mjs';
import { soul } from './soul.mjs';

const HOUR = 3600_000,
  DAY = 24 * HOUR,
  RUNS_MS = 30 * DAY, // how long the running total of a conversation is kept
  IDLE_MS = 5 * 60_000, // the lines leave memory when nobody looked for this long
  BITE = 4000, // lines read in one go before everything else gets its turn
  KEYS = 8, // as many colours as one can tell apart
  ROWS = 60,
  TOP = 8;
const two = n => String(n).padStart(2, '0'),
  month = ms => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}`;
  },
  bare = o =>
    Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false));

/**
 * Where a turn belongs: thread, room, person, and what it is for. A private chat gives away the person and nothing else.
 * Asked as it begins, answered when it is over: by then it is known which job it was for.
 * @param {any} seat
 * @param {{ threads: Map<string, any>, rooms: any, work: any }} app
 * @param {WeakMap<object, number>} heard the turn of each person that has a line already
 */
export function placeOf(seat, { threads, rooms, work }, heard = new WeakMap()) {
  const t = threads.get(seat.thread),
    { dm, side, room } = t?.meta ?? {},
    top = t && !dm ? rooms.top(threads.get(side) ?? t) : null,
    where = { thread: top?.id, room: top && !side && t !== top ? t.id : undefined };
  if (seat.own) return () => ({ ...where, why: 'own' });
  const helper = !!(seat.scout || seat.hand),
    r = t?.run?.get(seat.id),
    { turn } = r ?? {},
    began = Date.now(),
    who = seat.name,
    n = top && !side ? t.messages.at(-1)?.n : undefined,
    mine = () => (work?.mine(t, seat.id) ?? []).map(j => j.id),
    jobs = new Set(top && !side ? [...(r?.jobTurn?.jobs ?? []), ...mine()] : []);
  return () => {
    if (top && !side) {
      for (const id of mine()) jobs.add(id);
      // One that was begun and finished within the turn.
      for (const j of top.jobs ?? [])
        if (j.by === soul(t, t.seat(seat.id)) && +new Date(j.began ?? 0) >= began) jobs.add(j.id);
    }
    const go = !helper && r && heard.get(r) === turn ? 1 : undefined;
    if (r && !helper) heard.set(r, turn);
    return {
      ...where,
      who,
      seat: dm ? undefined : seat.id,
      why: helper ? 'helper' : dm || side ? 'chat' : jobs.size || room?.work ? 'job' : 'answer',
      // Tokens cannot be split between two jobs of one turn.
      job: jobs.size === 1 ? [...jobs][0] : undefined,
      n,
      go,
    };
  };
}

export class Spend {
  /**
   * @param {{
   *   dir: string,
   *   place?: (seat: any) => () => any,
   *   thread?: (id: string) => any,
   *   now?: () => number,
   * }} parts `place` says where a turn belongs, asked as it begins, `thread` finds a thread by its name.
   */
  constructor({ dir, place = () => () => ({}), thread = () => null, now = Date.now }) {
    this.dir = dir;
    this.place = place;
    this.thread = thread;
    this.now = now;
    /** @type {Map<string, any>} */
    this.runs = new Map();
    this.months = new Map();
    this.whole = new Set();
    this.reading = Promise.resolve();
    this.open();
  }

  /* ---------- Writing ---------- */
  // The running totals of the conversations, one line for each change. Put in order when Huddl starts.
  open() {
    const file = path.join(this.dir, 'runs.jsonl'),
      now = this.now();
    this.since = now;
    try {
      mkdirSync(this.dir, { recursive: true, mode: 0o700 });
      if (existsSync(file))
        for (const l of lines(readFileSync(file, 'utf8'))) {
          if (l.since) this.since = l.since;
          else if (l.id && l.at > now - RUNS_MS) l.has ? this.runs.set(l.id, l) : this.runs.delete(l.id);
        }
      const all = [{ since: this.since }, ...this.runs.values()].map(l => `${JSON.stringify(l)}\n`).join('');
      writeFileSync(`${file}.new`, all, { mode: 0o600 });
      renameSync(`${file}.new`, file);
    } catch (e) {
      this.failed(e);
    }
  }
  failed(e) {
    if (!this.told) console.error('Usage is not saved:', e.message);
    this.told = true;
  }
  append(name, text) {
    const file = path.join(this.dir, name);
    try {
      // Huddl was cut off in the middle of a line: the next one starts on its own.
      const cut = !this.whole.has(name) && torn(file);
      appendFileSync(file, cut ? `\n${text}` : text, { mode: 0o600 });
      this.whole.add(name);
    } catch (e) {
      this.failed(e);
    }
  }
  /** What a conversation had used when it was last heard of. Undefined when nobody knows. */
  was(id) {
    return this.runs.get(id)?.has;
  }
  keep(id, has) {
    if (!has && !this.runs.has(id)) return;
    const l = { id, at: this.now(), has: has ?? null };
    has ? this.runs.set(id, l) : this.runs.delete(id);
    this.append('runs.jsonl', `${JSON.stringify(l)}\n`);
  }
  /** Somebody begins. Gives back what to call, once, with what they used. */
  turn(seat) {
    const began = this.now(),
      { provider, model, effort } = seat,
      where = this.place(seat);
    let over = false;
    return ({ used, helpers = [], cut = false, failed = false, away = 0 } = {}) => {
      if (over) return;
      over = true;
      // Nothing came of it and nothing is known: it never happened.
      if (!used && !helpers.length && (failed || cut)) return;
      try {
        const at = this.now(),
          { n, go, why, ...place } = where(),
          first = {
            at,
            ...place,
            provider,
            model,
            effort,
            why,
            ms: Math.max(0, at - began - away),
            ...flat(used),
            cut: cut ? 1 : 0,
          };
        const all = [
          { ...first, n, go },
          ...helpers.map(h => ({ at, ...place, provider, model: h.model, why, ...flat(h.used), go: 2 })),
        ];
        this.append(
          `${month(at)}.jsonl`,
          all.map(l => `${JSON.stringify(bare({ ...l, cut: l.cut || undefined }))}\n`).join(''),
        );
      } catch (e) {
        this.failed(e);
      }
    };
  }

  /* ---------- Reading ---------- */
  /** All lines of the months between two times, in order. Only what is new is read from the disk. */
  read(from, to) {
    const next = this.reading.then(async () => {
      const names = (await readdir(this.dir).catch(() => []))
          .filter(f => /^\d{4}-\d\d\.jsonl$/.test(f))
          .map(f => f.slice(0, 7))
          .sort(),
        wanted = names.filter(m => m >= month(from) && m <= month(to));
      for (const m of wanted) await this.month(m);
      return { rows: wanted.map(m => this.months.get(m).rows), first: names[0] };
    });
    this.reading = next.catch(() => {});
    clearTimeout(this.idle);
    this.idle = setTimeout(() => this.months.clear(), IDLE_MS);
    this.idle.unref();
    return next;
  }
  async month(name) {
    const m = this.months.get(name) ?? { size: 0, rows: [], last: new Map() },
      f = await open(path.join(this.dir, `${name}.jsonl`));
    this.months.set(name, m);
    try {
      const { size } = await f.stat();
      if (size <= m.size) return;
      const b = Buffer.alloc(size - m.size);
      await f.read(b, 0, b.length, m.size);
      const end = b.lastIndexOf(10) + 1;
      m.size += end;
      const all = b.toString('utf8', 0, end).split('\n');
      for (let i = 0; i < all.length; i += BITE) {
        for (const r of lines(all.slice(i, i + BITE))) this.take(m, r);
        await breathe();
      }
    } finally {
      await f.close();
    }
  }
  take(m, r) {
    if (typeof r.at !== 'number' || !r.provider) return;
    // The same few words stand in every line; in memory each is there once.
    for (const k of ['thread', 'room', 'who', 'seat', 'provider', 'model', 'effort', 'why', 'job'])
      if (r[k]) r[k] = word(r[k]);
    r.tokens = (r.in ?? 0) + (r.hit ?? 0) + (r.make ?? 0) + (r.out ?? 0);
    const key = `${r.thread ?? ''} ${r.room ?? ''} ${r.seat ?? r.who ?? ''}`;
    r.of = r.go === 2 ? m.rows.at(-1)?.of : r.go ? m.last.get(key) : r;
    r.of ??= r;
    if (r.why !== 'helper' && r.of === r) m.last.set(key, r);
    m.rows.push(r);
  }

  /**
   * Everything the Usage page shows. What is chosen narrows all of it, except its own list: there the others stay in sight.
   * @param {Record<string, any>} [asked] from, to (ms), by (provider or model), and what is chosen in each list
   */
  async view(asked = {}) {
    const now = this.now(),
      to = Number(asked.to) || now,
      { rows: months, first } = await this.read(Number(asked.from) || 0, Math.max(to, now)),
      from = Number(asked.from) || Math.min(months[0]?.[0]?.at ?? now, now - 6 * DAY),
      { step, starts } = steps(from, to),
      by = asked.by === 'model' ? 'model' : 'provider',
      chosen = LISTS.filter(k => asked[k] !== undefined && asked[k] !== ''),
      threads = new Map(),
      thread = id => {
        if (!threads.has(id)) threads.set(id, this.thread(id) ?? null);
        return threads.get(id);
      },
      value = (r, k) =>
        k === 'project'
          ? (thread(r.thread)?.home?.() ?? '')
          : k === 'model'
            ? `${r.provider} ${r.model ?? ''}`
            : (r[k] ?? '');
    const total = none(),
      lists = Object.fromEntries(LISTS.map(k => [k, new Map()])),
      hour = new Map(),
      turns = new Map(),
      jobs = new Map(),
      bars = new Map(),
      put = (map, id, r) => {
        let x = map.get(id);
        if (!x) map.set(id, (x = none()));
        sum(x, r);
      };
    for (const rows of months) {
      if (rows.length > BITE) await breathe();
      for (const r of rows) {
        const recent = r.at > now - HOUR && r.at <= now,
          inside = r.at >= from && r.at < to;
        if (!recent && !inside) continue;
        let off = 0,
          only = '';
        for (const k of chosen)
          if (value(r, k) !== asked[k]) {
            off++;
            only = k;
          }
        if (recent && !off && r.why !== 'own') put(hour, r.who ?? '', r);
        if (!inside || off > 1) continue;
        if (off) {
          put(lists[only], value(r, only), r);
          continue;
        }
        sum(total, r);
        for (const k of LISTS) put(lists[k], value(r, k), r);
        put(turns, r.of, r);
        const i = place(starts, r.at),
          key = value(r, by);
        if (!bars.has(key)) bars.set(key, starts.map(none));
        sum(bars.get(key)[i], r);
        if (r.job) put(jobs, `${r.thread} ${r.job}`, r);
      }
    }
    const done = [...jobs].filter(([k]) => {
      const [t, id] = k.split(' ');
      return thread(t)?.jobs?.some(j => j.id === id && j.state === 'done');
    });
    return {
      since: this.since,
      any: !!first, // whether anything was ever counted
      from,
      to,
      step,
      starts,
      total,
      bars: stack(bars),
      lists: Object.fromEntries(LISTS.map(k => [k, this.list(k, lists[k], thread)])),
      jobs: { n: done.length, tokens: done.reduce((n, [, x]) => n + x.tokens, 0) },
      hour: ranked(hour).slice(0, 5),
      top: { tokens: this.biggest(turns, 'tokens', thread), cost: this.biggest(turns, 'cost', thread) },
    };
  }
  list(k, map, thread) {
    const all = ranked(map),
      name = id => (id ? (thread(id)?.meta.title ?? null) : '');
    return {
      more: Math.max(0, all.length - ROWS),
      rows: all.slice(0, ROWS).map(x => (k === 'thread' || k === 'room' ? { ...x, title: name(x.id) } : x)),
    };
  }
  /** The turns that used most, with the message to jump to. */
  biggest(turns, what, thread) {
    const best = [];
    for (const [r, x] of turns) {
      if (!x[what] || r.why === 'own' || (best.length === TOP && x[what] <= best[TOP - 1].x[what])) continue;
      best.push({ r, x });
      best.sort((a, b) => b.x[what] - a.x[what]);
      best.length = Math.min(best.length, TOP);
    }
    return best.map(({ r, x }) => {
      const t = thread(r.room ?? r.thread),
        said = r.n === undefined ? null : t?.messages?.find(m => m.n > r.n && m.from === r.seat);
      return {
        ...x,
        at: r.at,
        who: r.who,
        provider: r.provider,
        model: r.model,
        why: r.why,
        thread: r.thread,
        room: r.room,
        title: t?.meta.title,
        // Their own message, if they wrote one soon after; otherwise the place where it happened.
        n: t ? (said && +new Date(said.at) < r.at + 10 * 60_000 ? said.n : r.n) : undefined,
      };
    });
  }
}

export const LISTS = ['provider', 'model', 'who', 'thread', 'room', 'project', 'why'];
const words = new Map(),
  word = s => words.get(s) ?? words.set(s, s).get(s),
  flat = used => ({
    ...Object.fromEntries(PARTS.map(k => [k, used?.[k]])),
    cost: used?.cost === undefined ? undefined : Math.round(used.cost * 1e6) / 1e6,
  });
function* lines(text) {
  for (const l of typeof text === 'string' ? text.split('\n') : text)
    if (l)
      try {
        yield JSON.parse(l);
      } catch {} // half a line, from a crash
}
function torn(file) {
  if (!existsSync(file)) return false;
  const { size } = statSync(file),
    b = Buffer.alloc(1),
    f = openSync(file, 'r');
  try {
    if (size) readSync(f, b, 0, 1, size - 1);
  } finally {
    closeSync(f);
  }
  return size > 0 && b[0] !== 10;
}
// `told` are the turns whose provider said how much it was, `paid` those with a cost.
const none = () => ({
  tokens: 0,
  in: 0,
  hit: 0,
  make: 0,
  out: 0,
  think: 0,
  cost: 0,
  turns: 0,
  told: 0,
  paid: 0,
  ms: 0,
});
function sum(x, r) {
  x.tokens += r.tokens;
  x.in += r.in ?? 0;
  x.hit += r.hit ?? 0;
  x.make += r.make ?? 0;
  x.out += r.out ?? 0;
  x.think += r.think ?? 0;
  x.cost += r.cost ?? 0;
  if (r.of !== r) return;
  x.turns++;
  x.ms += r.ms ?? 0;
  if (r.tokens) x.told++;
  if (r.cost !== undefined) x.paid++;
}
const ranked = map =>
  [...map]
    .map(([id, x]) => ({ id, ...x }))
    .sort((a, b) => b.tokens - a.tokens || b.turns - a.turns || (a.id < b.id ? -1 : 1));
/** The bars of the chart: a few by name, the others together. */
function stack(bars) {
  const all = [...bars]
    .map(([id, l]) => ({
      id,
      tokens: l.reduce((n, x) => n + x.tokens, 0),
      turns: l.reduce((n, x) => n + x.turns, 0),
      l,
    }))
    .sort((a, b) => b.tokens - a.tokens || b.turns - a.turns);
  const shown = all.slice(0, all.length > KEYS ? KEYS - 1 : KEYS),
    rest = all.slice(shown.length);
  const out = shown.map(({ id, l }) => ({ id, l }));
  if (rest.length)
    out.push({
      id: null,
      l: rest[0].l.map((_, i) => {
        const x = none();
        for (const y of rest) for (const k in x) x[k] += y.l[i][k];
        return x;
      }),
    });
  return out.map(({ id, l }) => ({
    id,
    tokens: l.map(x => x.tokens),
    cost: l.map(x => Math.round(x.cost * 1e4) / 1e4),
    turns: l.map(x => x.turns),
  }));
}
/** Where the bars begin: hours, days, weeks or months, by the clock on the wall. */
export function steps(from, to) {
  const span = to - from,
    step = span <= 36 * HOUR ? 'hour' : span <= 92 * DAY ? 'day' : span <= 730 * DAY ? 'week' : 'month',
    d = new Date(from),
    starts = [];
  d.setMinutes(0, 0, 0);
  if (step !== 'hour') d.setHours(0);
  if (step === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  if (step === 'month') d.setDate(1);
  while (+d < to) {
    starts.push(+d);
    if (step === 'hour') d.setTime(+d + HOUR);
    else if (step === 'day') d.setDate(d.getDate() + 1);
    else if (step === 'week') d.setDate(d.getDate() + 7);
    else d.setMonth(d.getMonth() + 1);
  }
  return { step, starts };
}
function place(starts, at) {
  let a = 0,
    b = starts.length - 1;
  while (a < b) {
    const c = (a + b + 1) >> 1;
    if (starts[c] <= at) a = c;
    else b = c - 1;
  }
  return a;
}
