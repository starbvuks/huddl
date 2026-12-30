// On ice: somebody keeps their place in the thread and gets nothing to do, for a while or until the user wants them back.
// It is the user's mute with an end to it, so everything that leaves out whoever is muted leaves them out too. What is added here: they finish the step they are at, their job goes back on the list, nobody waits for them, and they come back by themselves.
import { soul } from './rooms.mjs';
import { untilSays } from '../public/until.js';
const TICK_MS = 5000,
  END_MS = 180_000,
  MOST_MS = 366 * 24 * 3600_000;
const no = text => Object.assign(new Error(text), { code: 409 }),
  names = l => l.join(', ').replace(/, ([^,]*)$/, ' and $1');
// The same words for the user and the models, only who brings them back is put differently.
export const cold = (ice, now) =>
  ice?.budget
    ? `on ice: ${ice.out ? `out of ${ice.budget} usage${ice.until ? ` until ${untilSays(ice.until, now)}` : ''}` : ice.blind ? `the meter of ${ice.budget} cannot be read` : `the budget for ${ice.budget} is used up${ice.until ? ` until ${untilSays(ice.until, now)}` : ''}`}`
    : ice?.until
      ? `on ice until ${untilSays(ice.until, now)}`
      : 'on ice until the user brings them back';
export class Ice {
  /**
   * @param {object} parts
   * @param {import('./rooms.mjs').Rooms} parts.rooms
   * @param {import('./work.mjs').Work} parts.work
   * @param {any} [parts.hands]
   * @param {(room: any, act: string) => void} [parts.quit] ends what somebody still has running
   * @param {(room: any, act: string) => void} [parts.refuse] takes back what they were asking the user
   * @param {() => number} [parts.now]
   * @param {number} [parts.endMs]
   */
  constructor({ rooms, work, hands = null, quit = () => {}, refuse = () => {}, now = Date.now, endMs = END_MS }) {
    this.rooms = rooms;
    this.work = work;
    this.hands = hands;
    this.quit = quit;
    this.refuse = refuse;
    this.now = now;
    this.endMs = endMs;
    this.ends = new Map();
    /** @type {any} */
    this.budgets = null;
  }
  start() {
    this.tick();
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.timer.unref();
  }
  tick() {
    try {
      this.look();
    } catch (e) {
      console.error('Could not look after who is on ice:', e.message);
    }
  }
  top(t) {
    const main = this.rooms.threads.get(t.meta.side) ?? t;
    return this.rooms.top(main);
  }
  // Everywhere they have a place: the thread, its rooms, also closed ones, and the private chats next to it.
  places(t) {
    const all = this.rooms.ever(this.top(t)),
      ids = new Set(all.map(r => r.id));
    return [...all, ...[...this.rooms.threads.values()].filter(x => ids.has(x.meta.side))];
  }
  // A side chat has the same people under the same ids.
  of(r, s) {
    const main = s.soul ? null : this.rooms.threads.get(r.meta.side),
      at = main?.seat(s.id);
    return at ? soul(main, at) : soul(r, s);
  }
  seats(t, me) {
    return this.places(t).flatMap(r => {
      const s = r.meta.seats.find(s => this.of(r, s) === me);
      return s ? [{ r, s }] : [];
    });
  }
  save(r, s, next) {
    r.soft({ seats: r.meta.seats.map(x => (x.id === s.id ? next : x)) });
  }

  // budget: the name of the AI whose budget is used up. Then everybody may be on ice, and it is not said to be the user's own doing.
  put(t, ids, until = null, { budget = '', blind = false, out = false, by = '', why = '' } = {}) {
    const now = this.now(),
      end = until === null ? null : Date.parse(until),
      top = this.top(t);
    if (end !== null && !(end > now)) throw no('That time has passed.');
    if (end !== null && end - now > MOST_MS) throw no('That is more than a year away. Leave the end open instead.');
    const who = [
      ...new Set(
        ids
          .map(id => t.seat(id))
          .filter(Boolean)
          .map(s => this.of(t, s)),
      ),
    ];
    if (!who.length) throw no('They are not in this room.');
    if (!budget && !top.meta.seats.some(s => !s.muted && s.away !== 'left' && !who.includes(soul(top, s))))
      throw no('Somebody has to stay awake. Leave one out, or bring one back first.');
    const ice = {
        until: end === null ? null : new Date(end).toISOString(),
        at: new Date(now).toISOString(),
        ...(budget ? { budget } : {}),
        ...(blind ? { blind } : {}),
        ...(out ? { out } : {}),
      },
      on = [];
    for (const me of who)
      for (const { r, s } of this.seats(t, me)) {
        const again = s.ice,
          was = again ? again.was : s.muted,
          owes = again ? again.owes : budget && r.messages.slice(r.run.get(s.id).seen).some(m => m.from !== s.id); // what was said right before is what put them here, and nobody has answered it
        this.save(r, s, {
          ...s,
          muted: true,
          ice: {
            ...ice,
            at: again?.at ?? ice.at,
            ...(owes ? { owes: true } : {}),
            ...(was ? { was: true } : {}),
            ...(again?.lead ? { lead: again.lead } : {}),
          },
        });
        const x = r.run.get(s.id);
        x.left = 0;
        x.news = x.news.filter(n => !n.check && !n.job);
        if (r === top)
          this.rooms.log(
            r,
            s.id,
            `${again ? 'stays' : 'is'} ${cold(ice, now)}${by ? `, ${by} saw to it for you` : ''}`,
            why ? { why } : {},
          );
        if (again) continue;
        for (const a of r.acts) if (a.by === s.id && a.state === 'waiting') this.refuse(r, a.id);
        if (x.busy) on.push(this.finish(r, s, ice));
      }
    this.unask(who);
    for (const me of who) this.over(top, me);
    return Promise.all(on);
  }
  // They end the step they are at. Whoever cannot be spoken to in the middle of it is let go as soon as what they are running is through.
  async finish(r, s, ice) {
    const key = `${r.id} ${s.id}`,
      me = this.of(r, s),
      x = r.run.get(s.id),
      turn = x.turn,
      job = this.work.live(r).some(j => j.by === me && j.state === 'doing'),
      more = this.hands?.of(r, s.id).length,
      makes = r.working(s.id);
    this.ends.set(key, { turn, at: this.now() + this.endMs, last: this.now() + this.endMs });
    if (!makes) return; // a sentence somebody is in the middle of is simply finished
    const ok = await r
      .slip(s.id, {
        text: `${ice.budget ? `${ice.out ? `The user's ${ice.budget} plan has nothing left` : `The user's budget for ${ice.budget} is used up`}, so you are on ice${ice.until ? ` until ${untilSays(ice.until, this.now())}` : ' until there is room again'}` : `The user puts you ${ice.until ? `on ice until ${untilSays(ice.until, this.now())}` : 'on ice until they bring you back'}`}. It is no fault of your work, and you keep your place here. End the step you are at and start no new one.${more ? ' Bring the others of you together first.' : ''}${job ? ' Commit what holds in your copy, and keep with the tool work, action note, what works, what is left and what you learned: somebody else carries on from exactly there.' : ''} Then end your turn with exactly PASS.`,
      })
      .catch(() => false);
    const e = this.ends.get(key);
    if (!ok && e?.turn === turn) e.at = this.now();
  }
  // Nobody waits for an answer from them: whoever asked them into a room, or asked to come into theirs, hears it now.
  unask(who) {
    for (const [id, q] of this.rooms.asks) {
      const to = q.to.filter(x => !who.includes(x));
      if (to.length === q.to.length) continue;
      if (to.length) {
        q.to = to;
        continue;
      }
      this.rooms.asks.delete(id);
      const t = this.rooms.threads.get(q.at),
        r = this.rooms.threads.get(q.room);
      if (t && !who.includes(q.from))
        this.rooms.tell(
          t,
          q.from,
          `${names(q.to.map(x => this.rooms.people(t).find(p => p.id === x)?.seat.name ?? 'They'))} cannot answer about "${r?.meta.title ?? 'the room'}": the user put them on ice. Go on without them.`,
        );
    }
  }
  // Their last step is done. What they had goes back on the list as it is, with their notes and their copy, and what they led goes to somebody else.
  over(t, me) {
    const at = this.seats(t, me),
      s = at.find(x => x.s.ice)?.s;
    if (!s || at.some(({ r, s }) => r.run.get(s.id)?.busy)) return;
    const top = this.top(t),
      why = `${s.name} is ${cold(s.ice, this.now())}`;
    for (const { r, s } of at) {
      this.ends.delete(`${r.id} ${s.id}`);
      if (this.hands?.of(r, s.id).length) this.hands.stop(r, s.id);
    }
    if (
      this.work.live(top).some(j => (j.by === me && j.state === 'doing') || (j.checker === me && j.state === 'check'))
    ) {
      this.work.release(top, me, why, null, true);
      const open = this.rooms.family(top).filter(r => !r.meta.room?.pair && r.heard().length),
        moved = new Set();
      for (const j of this.work.live(top))
        if (j.state === 'open' && j.had?.at(-1) === me) {
          const r = this.rooms.threads.get(j.room) ?? top;
          if (r.heard().length || !open.length) moved.add(r);
          else {
            this.work.save(top, { ...j, room: open[0].id });
            moved.add(open[0]);
          }
        } // everybody in that room is on ice: it goes where somebody is
      for (const r of moved)
        if (!r.stopped()) {
          r.rest = null;
          r.next();
        }
    }
    for (const { r, s } of at) if (r.lead?.id === s.id && !r.meta.side) this.hand(r, s, why);
  }
  hand(r, s, why) {
    const l = r.lead,
      to = r.pick(
        r.messages.find(m => m.n === l.n)?.text ?? '',
        r.heard().filter(id => r.run.get(id).state !== 'error'),
        1,
      )[0];
    if (!to) {
      this.save(r, s, { ...s, ice: { ...s.ice, lead: { n: l.n, at: l.at, ...(l.dig ? { dig: l.dig } : {}) } } });
      r.lead = null;
      return;
    } // nobody else is there: it waits for them
    const text = `${why} and was leading this. It is yours now. Look at what is there and at the list before you make anything, and carry on from that: nothing starts over.`;
    r.quiet(to, text);
    if (r.give(s.id, r.name(to), l.n)) return;
    r.lead = { ...l, id: to };
    r.whisper(to, 'Go on with it now.');
  }

  // Awake again, everywhere at once. calm: the user is about to say something to them, so that is what wakes them.
  back(t, ids, { calm = false } = {}) {
    for (const id of ids) if (t.seat(id)?.ice?.out) this.budgets?.retry(t.seat(id));
    const spent = ids.map(id => t.seat(id)).find(s => s?.ice?.budget && !s.ice.out);
    if (spent)
      throw no(
        `Your budget for ${spent.ice.budget} is used up. Raise it under Settings, AI accounts, and ${spent.name} is back at once.`,
      );
    const who = new Set(
      ids
        .map(id => t.seat(id))
        .filter(s => s?.ice)
        .map(s => this.of(t, s)),
    );
    for (const me of who) this.wake(this.top(t), me, calm);
    return who.size;
  }
  wake(top, me, calm = false) {
    const at = this.seats(top, me).filter(x => x.s.ice);
    if (!at.length) return;
    const since = at[0].s.ice.at,
      led = new Set();
    for (const { r, s } of at) {
      const { ice, muted, ...rest } = s;
      this.ends.delete(`${r.id} ${s.id}`);
      this.save(r, s, ice.was ? { ...rest, muted: true } : rest);
      if (ice.lead && !ice.was && !r.lead && !r.meta.archived && !r.stopped()) {
        r.lead = { ...ice.lead, id: s.id };
        led.add(r);
      }
    }
    const main = at.find(x => x.r === top) ?? at[0];
    this.rooms.log(main.r, main.s.id, 'is back');
    if (main.s.ice.was || top.meta.archived) return;
    // What nobody took up meanwhile is theirs again.
    const had = this.work.jobs(top).filter(j => j.had?.at(-1) === me && j.at >= since),
      mine = had.filter(j => j.state === 'open' && !j.for),
      gone = had.filter(j => j.by && j.by !== me);
    for (const j of mine) this.work.save(top, { ...j, for: me, note: '' });
    const p = this.rooms.people(top).find(p => p.id === me),
      r = p?.in.findLast(r => !r.meta.room?.pair) ?? p?.in.at(-1),
      s = r && this.rooms.seatOf(r, me);
    if (s) {
      const news = at.find(x => x.r === r)?.s.ice.owes || r.messages.some(m => m.at >= since && m.from !== s.id),
        text = `You were on ice for a while, ${main.s.ice.budget ? `because ${main.s.ice.out ? `there was no ${main.s.ice.budget} usage left` : `the budget for ${main.s.ice.budget} was used up`}` : 'because the user wanted it so'}, and you are back now. What was said meanwhile is in front of you.${mine.length ? ` Nobody took up what you were doing, so it is yours again: ${mine.map(j => `"${j.title}"`).join(', ')}.` : ''}${gone.length ? ` ${gone.map(j => `"${j.title}" is with ${this.work.name(top, j.by)} now`).join(', ')}: leave it there.` : ''} See what has changed, answer what was meant for you if it still matters, and carry on. Say nothing about having been away. If there is nothing for you to do, reply with exactly PASS.`;
      if (!calm && (news || mine.length) && !led.has(r)) r.whisper(s.id, text);
      else r.quiet(s.id, text);
    }
    const speak = (r, s, kind) => {
      const x = r.run.get(s.id);
      x.left = Math.max(1, x.left);
      r.rest = null;
      if (!x.busy) r.speak(s.id, kind);
      r.changed();
    };
    if (calm) return;
    for (const { r, s } of at) if (led.has(r)) speak(r, s, 'back');
    for (const { r, s } of at)
      if (
        r.meta.side &&
        !r.meta.archived &&
        !r.stopped() &&
        r.heard().includes(s.id) &&
        r.messages.at(-1)?.from === 'user' &&
        (s.ice.owes || r.messages.at(-1).at >= since)
      )
        speak(r, s, 'chat');
  }
  // Every few seconds, and right after a restart: whose time is over comes back, and whoever should have stopped by now stops.
  look() {
    const now = this.now(),
      tops = new Set();
    for (const t of this.rooms.threads.values()) if (t.meta.seats.some(s => s.ice)) tops.add(this.top(t));
    for (const top of tops) {
      if (top.meta.archived) continue;
      const who = new Map();
      for (const r of this.places(top)) for (const s of r.meta.seats) if (s.ice) who.set(this.of(r, s), s.ice);
      for (const [me, ice] of who) {
        if (ice.until && Date.parse(ice.until) <= now) {
          this.wake(top, me);
          continue;
        }
        for (const { r, s } of this.seats(top, me)) {
          const e = this.ends.get(`${r.id} ${s.id}`),
            x = r.run.get(s.id);
          if (!x?.busy) continue;
          if (!e) {
            this.ends.set(`${r.id} ${s.id}`, { turn: x.turn, at: now + this.endMs, last: now + this.endMs });
            continue;
          }
          if (now < e.at || (now < e.last && r.acts.some(a => a.by === s.id && a.state === 'running'))) continue;
          r.cease(s.id);
          for (const a of r.acts) if (a.by === s.id && a.state === 'running') this.quit(r, a.id);
        }
        this.over(top, me);
      }
    }
  }
}
