// Things to do at a time or over and over: the user plans a message for later, or someone here plans to come back to something themselves.
// They are kept with the thread, so they survive a restart. What came due while Huddl was off or the thread was stopped happens once, late, and never several times in a row; what is more than half a day late waits on the board for the user.
import { randomUUID } from 'node:crypto';
import { soul } from './rooms.mjs';
const MIN = 60_000,
  HOUR = 60 * MIN,
  DAY = 24 * HOUR,
  LATE_MS = 12 * HOUR,
  TICK_MS = 5000,
  MOST = 30,
  ALONE_MS = 15 * MIN;
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
  NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const two = n => String(n).padStart(2, '0'),
  HOW =
    'Say when: in "20m", "3h" or "2d", at "2027-01-31 09:00", or every "30m", "2h", "day 09:00", "weekdays 09:00" or "mon,thu 09:00". Times are the user\'s own.';
const span = s => {
  const m = /^(\d{1,5})\s*(m|min|minutes?|h|hours?|d|days?)$/i.exec(String(s ?? '').trim()),
    ms = m ? m[1] * { m: MIN, h: HOUR, d: DAY }[m[2][0].toLowerCase()] : 0;
  return ms >= MIN && ms <= 366 * DAY ? ms : 0;
};
const daily = s => {
  const m = /^(?:every\s+)?([a-z, ]+?)\s+(?:at\s+)?(\d{1,2}):(\d{2})$/i.exec(String(s ?? '').trim());
  if (!m || m[2] > 23 || m[3] > 59) return null;
  const w = m[1].toLowerCase();
  const days = /^(day|daily)$/.test(w)
    ? [0, 1, 2, 3, 4, 5, 6]
    : /^weekdays?$/.test(w)
      ? [1, 2, 3, 4, 5]
      : /^weekends?$/.test(w)
        ? [0, 6]
        : w
            .split(/[\s,]+/)
            .filter(x => x && x !== 'and')
            .map(x => DAYS.indexOf(x.slice(0, 3)));
  return days.length && !days.includes(-1) ? { days: [...new Set(days)].sort(), h: +m[2], m: +m[3] } : null;
};
// Counted by the calendar, so nine o'clock stays nine o'clock when the clocks change.
export function nextOf(every, from) {
  const ms = span(every);
  if (ms) return from + ms;
  const d = daily(every);
  if (!d) return 0;
  const a = new Date(from);
  for (let i = 0; i < 9; i++) {
    const x = new Date(a.getFullYear(), a.getMonth(), a.getDate() + i, d.h, d.m);
    if (x.getTime() > from && d.days.includes(x.getDay())) return x.getTime();
  }
  return 0;
}
export function says(every) {
  const ms = span(every);
  if (ms) {
    const [n, w] = ms % DAY === 0 ? [ms / DAY, 'day'] : ms % HOUR === 0 ? [ms / HOUR, 'hour'] : [ms / MIN, 'minute'];
    return n === 1 ? `Every ${w}` : `Every ${n} ${w}s`;
  }
  const d = daily(every);
  if (!d) return '';
  const at = `${two(d.h)}:${two(d.m)}`,
    l = d.days.join();
  return `${
    l === '0,1,2,3,4,5,6'
      ? 'Every day'
      : l === '1,2,3,4,5'
        ? 'Weekdays'
        : l === '0,6'
          ? 'Weekends'
          : `Every ${d.days
              .map(x => NAMES[x])
              .join(', ')
              .replace(/, ([^,]*)$/, ' and $1')}`
  } at ${at}`;
}
const when = ms =>
  new Date(ms).toLocaleString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

export class Later {
  constructor({ threads, now = Date.now }) {
    this.threads = threads;
    this.now = now;
  }
  start() {
    this.timer = setInterval(() => this.look(), TICK_MS);
    this.timer.unref();
  }
  of(t) {
    return t.meta.later ?? [];
  }
  save(t, later) {
    t.commit({ t: 'meta', later });
    t.send('later', { later: this.shown(t) });
  }
  shown(t) {
    return this.of(t).map(p => ({ ...p, says: p.every ? says(p.every) : '' }));
  }
  // `by` is 'user', or the seat of whoever plans something for themselves.
  add(t, by, a) {
    const text = String(a.text ?? '').trim(),
      now = this.now();
    if (!text) throw new Error('Say what is to be done then, so that it makes sense on its own.');
    if (text.length > 4000) throw new Error('Keep it under 4,000 characters.');
    if (this.of(t).length >= MOST)
      throw new Error(`There are already ${MOST} things planned in this thread. Take one off first.`);
    if ([a.in, a.at, a.every].filter(Boolean).length !== 1) throw new Error(`Give one of in, at or every. ${HOW}`);
    const at = a.at
        ? Date.parse(
            /^\d{4}-\d\d-\d\d[ T]\d{1,2}:\d\d$/.test(a.at) ? a.at.replace(' ', 'T').replace(/T(\d):/, 'T0$1:') : 'no',
          )
        : 0,
      next = a.in ? span(a.in) && now + span(a.in) : a.at ? at : nextOf(a.every, now);
    if (!next) throw new Error(HOW);
    if (next <= now) throw new Error(`That time has passed. It is ${when(now)} now.`);
    const who = by === 'user' ? t.seat(a.who)?.id : by,
      p = {
        id: randomUUID().slice(0, 4),
        by: by === 'user' ? 'user' : soul(t, t.seat(by)),
        ...(who ? { who } : {}),
        text,
        next,
        ...(a.every ? { every: String(a.every).trim() } : {}),
        made: new Date(now).toISOString(),
      };
    this.save(t, [...this.of(t), p]);
    return p;
  }
  drop(t, id) {
    if (!this.of(t).some(p => p.id === id)) throw new Error('That is not planned any more.');
    this.save(
      t,
      this.of(t).filter(p => p.id !== id),
    );
  }
  list(t) {
    const l = this.of(t);
    return l.length
      ? l
          .map(
            p =>
              `${p.id} · ${p.missed ? 'missed, ' : ''}${p.every ? `${says(p.every)}, next ` : ''}${when(p.next)} · ${p.by === 'user' ? 'planned by the user' : (t.seat(p.who)?.name ?? 'someone who left')}: ${p.text.slice(0, 200)}`,
          )
          .join('\n')
      : 'Nothing is planned.';
  }
  tool(t, seat, a) {
    if (a.action === 'add') {
      const p = this.add(t, seat, a);
      return `Planned as ${p.id}: ${p.every ? `${says(p.every)}, first on ` : ''}${when(p.next)}. You will be woken then, here, with your own words. The user sees it on the board and can take it off. Do not wait for it: end your turn when you have nothing else.`;
    }
    if (a.action === 'drop') {
      const p = this.of(t).find(p => p.id === a.id);
      if (p?.by === 'user') throw new Error('The user planned that. Only they take it off.');
      this.drop(t, a.id);
      return 'It is off.';
    }
    return `It is ${when(this.now())}.\n${this.list(t)}`;
  }
  look() {
    for (const t of this.threads.values())
      if (t.meta.later?.length && !t.meta.archived)
        try {
          this.due(t);
        } catch (e) {
          console.error('Something planned could not start:', e.message);
        }
  }
  due(t) {
    const now = this.now(),
      due = this.of(t).filter(p => !p.missed && p.next <= now);
    if (!due.length || t.stopped()) return;
    // Someone in the middle of a turn is not cut off for it. A wait of a few seconds more changes nothing.
    const cold = p => t.meta.seats.some(s => s.ice && (p.by === 'user' ? s.id === p.who : soul(t, s) === p.by)); // what is for somebody on ice waits until they are back
    const ready = due.filter(p => (p.by !== 'user' || !t.talking()) && !cold(p));
    if (!ready.length) return;
    this.save(
      t,
      this.of(t).flatMap(p =>
        !ready.includes(p)
          ? [p]
          : p.every
            ? [{ ...p, next: nextOf(p.every, now) }]
            : now - p.next > LATE_MS
              ? [{ ...p, missed: true }]
              : [],
      ),
    );
    for (const p of ready) if (now - p.next <= LATE_MS) this.run(t, p, now);
  }
  // The user does not want to wait for it. One that repeats keeps its own time.
  now_(t, id) {
    const p = this.of(t).find(p => p.id === id);
    if (!p) throw new Error('That is not planned any more.');
    if (!p.every) this.drop(t, id);
    this.run(t, p, this.now());
  }
  run(t, p, now) {
    if (p.by === 'user') {
      const s = t.seat(p.who);
      t.say(s ? `@${s.name} ${p.text}` : p.text, [], [], undefined, { planned: true });
      t.touched = Math.min(t.touched, now - t.awayMs + ALONE_MS);
      return;
    } // nobody is there to stop them, so they get a quarter of an hour, not a whole one
    const s = t.meta.seats.find(s => soul(t, s) === p.by);
    if (!s || s.away) {
      if (p.every) this.drop(t, p.id);
      return;
    }
    t.whisper(
      s.id,
      `You planned this for now${p.every ? ` (${says(p.every).toLowerCase()}, id ${p.id}; take it off with the tool later once it has served its purpose)` : ''}: ${p.text}\nDo it, then say what came out. If there is nothing worth telling, answer PASS.`,
    );
  }
}
