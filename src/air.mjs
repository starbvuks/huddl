// What is in the air of an office: whoever works picks up that a colleague is through, that something was decided or changed hands, without being asked or stopped.
// Made only from what happens anyway. One short line at their next step, once a minute at most, and only what touches what they are making. What is said to them goes another way (Thread.slip).
import { soul } from './rooms.mjs';
import { relates } from './floor.mjs';
import { HOME } from './platform.mjs';

const MOST = 3,
  WORDS = 22;
const clip = (s, n = WORDS) => {
    const w = String(s ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ');
    return w.length > n ? `${w.slice(0, n).join(' ')} …` : w.join(' ');
  },
  first = s =>
    String(s ?? '')
      .trim()
      .split(/(?<=[.!?])\s|\n/)[0]
      .replace(/[.\s]+$/, ''),
  named = (text, name) =>
    new RegExp(`(^|[^\\p{L}\\p{N}])${name.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu').test(text);
const files = a => a.files?.map(f => f.path) ?? (a.path ? [a.path] : []);
export class Air {
  constructor({ rooms, work, everyMs = 60_000, gatherMs = 3000 }) {
    this.rooms = rooms;
    this.work = work;
    this.everyMs = everyMs;
    this.gatherMs = gatherMs;
    this.people = new Map();
    this.count = { lines: 0, words: 0 };
  }
  // A slip in here must never cost the room what it was saving.
  safe(f) {
    try {
      f();
    } catch (e) {
      console.error('Telling those at work:', e.message);
    }
  }
  /* ---------- what happened ---------- */
  job(t, old, j) {
    if (!old || j.look) return;
    this.safe(() => {
      const who = id => this.work.name(t, id),
        by = [old.by, j.by].filter(Boolean),
        done = j.state === 'done' && old.state !== 'done',
        title = `"${clip(j.title, 12)}"`,
        more = s => (s ? `: ${clip(first(s))}` : ''),
        noted = j.log?.length && j.log.at(-1) !== old.log?.at(-1) ? j.log.at(-1) : '';
      const say = done
        ? `${who(j.by)} finished ${title}${more(j.heads || j.result)}`
        : j.state === 'dropped' && old.state !== 'dropped'
          ? `${title} was dropped${more(j.note)}`
          : j.state === 'paused' && old.state !== 'paused'
            ? `${title} is paused${more(j.pauseReason)}`
            : j.by && old.by && j.by !== old.by
              ? `${title} went from ${who(old.by)} to ${who(j.by)}`
              : j.by && !old.by && j.state === 'doing' && j.not?.length
                ? `${who(j.by)} took over ${title} from ${who(j.not.at(-1))}`
                : j.title !== old.title
                  ? `"${clip(old.title, 12)}" is now ${title}`
                  : '';
      if (say)
        this.tell(
          t,
          { key: `job ${j.id}`, say, by, ...(done && j.landed ? { came: j.id } : {}) },
          (r, s, mine) =>
            mine.some(m => this.kin(m, j)) ||
            j.from === soul(r, s) ||
            this.shares(t, old.copy ? { ...j, copy: old.copy } : j, r, s, mine),
        );
      else if (noted)
        this.tell(
          t,
          { key: `note ${j.id}`, say: `${who(j.by)}, on ${title}: ${clip(noted)}`, by },
          (r, s, mine) => named(noted, s.name) || this.theirs(r, s, mine).some(f => named(noted, f.split('/').at(-1))),
        );
    });
  }
  // What the user decides holds for everyone at work. What one of the others writes down as decided is for whoever it is about.
  decided(t, by, text) {
    this.safe(() => {
      const user = by === 'user';
      this.tell(
        t,
        {
          key: `decided ${text}`,
          first: user,
          say: `${user ? 'The user' : t.name(by)} decided: ${clip(text)}`,
          by: user ? [] : [soul(t, t.seat(by) ?? {})],
        },
        (r, s, mine) =>
          user ||
          (r === t &&
            (named(text, s.name) || mine.some(m => relates(text, m.title) >= 0.3 || relates(m.title, text) >= 0.5))),
      );
    });
  }
  // Only the very same file: whoever has a copy of their own hears of a clash from Huddl (Work.foresee).
  file(t, a) {
    if (a.kind !== 'file' || a.state !== 'done' || a.undone) return;
    this.safe(() => {
      const hit = f => files(a).includes(f);
      this.tell(
        t,
        {
          key: `file ${files(a).join()}`,
          say: `${t.name(a.by)} changed ${files(a).slice(0, 3).join(', ')}`,
          by: [soul(t, t.seat(a.by) ?? {})],
        },
        (r, s, mine) => this.theirs(r, s, mine).some(hit) || (r.run.get(s.id).opened ?? []).some(hit),
      );
    });
  }
  /* ---------- whom it touches ---------- */
  kin(a, b) {
    return (
      [a.after, a.of].flat().includes(b.id) ||
      [b.after, b.of].flat().includes(a.id) ||
      (!!a.shared && a.shared === b.shared) ||
      (!!a.part && !!b.part && a.from === b.from)
    );
  }
  theirs(r, s, mine) {
    const since = mine.map(m => m.began ?? m.made).sort()[0];
    return since ? this.work.touched(r, s.id, since).flatMap(files) : [];
  }
  // The same files in two copies of one project: the paths differ in front only.
  shares(t, j, r, s, mine) {
    const room = this.rooms.threads.get(j.room) ?? t,
      who = room.meta.seats.find(x => soul(room, x) === j.by);
    if (!who) return false;
    const bare = (f, at) => at.reduce((x, d) => (d && x.startsWith(`${d}/`) ? x.slice(d.length + 1) : x), f),
      short = d => d && String(d).replace(HOME, '~');
    const at = l =>
        l
          .flatMap(x => [x?.copy?.path, x?.copy?.root])
          .concat(this.rooms.top(t).home?.())
          .flatMap(d => [d, short(d)]),
      a = new Set(
        this.work
          .touched(room, who.id, j.began ?? j.made)
          .flatMap(files)
          .map(f => bare(f, at([j]))),
      );
    return this.theirs(r, s, mine).some(f => a.has(bare(f, at(mine))));
  }
  tell(t, x, touches) {
    if (t.meta.side || t.stopped()) return;
    for (const r of this.rooms.family(t)) {
      if (r.meta.side || r.stopped() || !!r.guest() !== !!t.guest() || r.walled() !== t.walled()) continue;
      for (const s of r.meta.seats) {
        if (x.by.includes(soul(r, s)) || !r.working(s.id) || !r.run.get(s.id)?.agent.tell) continue;
        const mine = this.work.mine(r, s.id).filter(m => (m.room ?? r.id) === r.id);
        if (touches(r, s, mine)) this.put(r, s.id, x);
      }
    }
  }
  /* ---------- the line ---------- */
  put(r, id, x) {
    const k = `${r.id} ${id}`,
      p = this.people.get(k) ?? { r, id, items: new Map(), last: -Infinity };
    this.people.set(k, p);
    p.items.delete(x.key);
    p.items.set(x.key, x);
    this.soon(p);
  }
  soon(p) {
    if (p.timer || p.going || !p.items.size) return;
    p.timer = setTimeout(
      () => {
        p.timer = null;
        this.say(p).catch(e => console.error('Telling those at work:', e.message));
      },
      Math.max(this.gatherMs, p.last + this.everyMs - Date.now()),
    );
    p.timer.unref?.();
  }
  line(items) {
    const l = [...items].sort((a, b) => !!b.first - !!a.first),
      more = l.length - MOST;
    return `Meanwhile, only so you know: ${l
      .slice(0, MOST)
      .map(x => x.say.replace(/[.\s]+$/, ''))
      .join(
        '. ',
      )}.${more > 0 ? ` And ${more} more.` : ''} Do not answer this. Go on as you were unless it changes your part. If your last message was already written, reply PASS.`;
  }
  async say(p) {
    const { r, id } = p,
      all = [...p.items.values()],
      run = r.run.get(id);
    p.items.clear();
    if (r.stopped() || r.pausing || !r.working(id) || !run?.agent.tell) return; // whoever is through reads it with what they hear next
    // The job tool tells what came in as well, so it is noted as heard before it is said.
    const mine = this.work.mine(r, id)[0],
      new_ = all.filter(x => !x.came || !(mine?.heard ?? []).includes(x.came)),
      came = mine ? new_.map(x => x.came).filter(Boolean) : [];
    if (!new_.length) return;
    if (came.length) this.heard(r, mine.id, h => [...h, ...came]);
    const text = this.line(new_);
    p.going = true;
    p.last = Date.now();
    let ok = false;
    try {
      ok = await run.agent.tell(text);
    } catch {
    } finally {
      p.going = false;
    }
    if (ok) {
      const n = text.split(/\s+/).length;
      run.fed += text.length;
      this.count.lines++;
      this.count.words += n;
    } else if (came.length) this.heard(r, mine.id, h => h.filter(x => !came.includes(x)));
    this.soon(p);
  }
  heard(r, id, f) {
    const j = this.work.jobs(r).find(j => j.id === id);
    if (j) this.work.save(r, { ...j, heard: f(j.heard ?? []) });
  }
}
