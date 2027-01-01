// Nobody stops while something the user asked for is not in their hands yet.
// A team goes quiet for the wrong reasons: one question to the user, a change that is merged and that nobody installed, a next step everybody saw and nobody took. So before a thread rests, one of them is asked, with the facts, to take what is left. Two of them have to say that nothing is, one after the other.
import { spoke } from './brought.mjs';
import { goesOn, nods, status } from './floor.mjs';
import { openAsks } from '../public/asks.js';
import { soul } from './rooms.mjs';
import { clean } from './text.mjs';
const ANSWER_MS = 120_000,
  SURE = 2,
  CIRCLES = 6,
  RECENT_MS = 12 * 3600_000,
  STAND_MS = 25_000,
  AGAIN_MS = 3 * 60_000,
  SELDOM_MS = 15 * 60_000,
  FLOW_MS = 10 * 60_000;
const here = (t, j) => !t.meta.room || j.room === t.id;
const ROOM_MS = 30_000,
  ASKING_MS = 3000;
export class Drive {
  constructor({ work, answerMs = ANSWER_MS, further = null, ahead = null, standMs = STAND_MS, againMs = AGAIN_MS }) {
    this.work = work;
    this.ahead = ahead; // finds what is missing for everybody who is free at once (ahead.mjs)
    this.answerMs = answerMs;
    this.further = further;
    this.standMs = standMs;
    this.againMs = againMs;
  }
  // Only where things are made, only when the user set no number of replies, and only while it is about today.
  can(t) {
    const m = t.meta;
    return (
      !!(m.hands && m.files) &&
      !m.side &&
      !m.dm &&
      !m.archived &&
      m.mode !== 'round' && // one at a time is what they chose there; everywhere else, 'Get it done' above all, nobody waits
      !(m.depth > 0) &&
      !t.stopped() &&
      !t.guest() &&
      Date.now() - Date.parse(t.messages.findLast(m => m.from === 'user')?.at ?? 0) < RECENT_MS &&
      this.work
        .jobs(t)
        .some(j => !j.look && here(t, j) && Date.now() - Date.parse(j.landed ?? j.began ?? j.made) < RECENT_MS)
    );
  }
  asks(t) {
    return t.messages
      .filter(
        m =>
          spoke(m) && !m.reply && m.text && !nods(m.text) && !goesOn(m.text) && !(status(m.text) && m.text.length < 60),
      )
      .slice(-3);
  }
  // Something came of it: a job moved, a file changed, or somebody did something and told about it.
  moved(t, d) {
    const since = x => x && Date.parse(x) >= d.at,
      jobs = this.work.jobs(t).some(j => !j.look && (since(j.made) || since(j.began) || since(j.landed))),
      acts = t.acts.filter(a => a.by === d.by && since(a.at));
    return jobs
      ? 2
      : acts.some(a => a.kind === 'file' && a.state === 'done') ||
          (acts.length && t.messages.some(m => m.from === d.by && since(m.at)))
        ? 1
        : 0;
  }
  who(t, not) {
    const last = id =>
      Math.max(
        t.lead?.id === id ? Infinity : 0,
        ...this.work
          .jobs(t)
          .filter(j => j.by === soul(t, t.seat(id)) && !j.look)
          .map(j => Date.parse(j.landed ?? j.began ?? 0) || 0),
        0,
      );
    return (
      t
        .heard()
        .filter(id => !not.includes(id) && this.work.idle(t, t.seat(id)))
        .sort((a, b) => last(b) - last(a))[0] ?? null
    );
  }
  // Called when a thread would rest. true: somebody is at it again. A number: look again after so many milliseconds. false: it may rest.
  look(t) {
    if (!this.can(t)) return false;
    if (!t.meta.room && this.work.live(t).some(j => !j.look && j.state === 'doing' && j.room && j.room !== t.id))
      return ROOM_MS; // it is being made in a room, and the main chat hears from there
    if ([...t.run.values()].some(r => r.leftOn?.size)) return ROOM_MS; // a build is running, and whoever started it hears when it is through
    const said = t.messages.findLast(spoke)?.n ?? 0;
    let d = t.drive;
    if (!d || d.n !== said) d = t.drive = { n: said, empty: 0, round: 0, asked: [], at: 0 };
    if (d.by) {
      const m = this.moved(t, d);
      d.by = null;
      d.round = m === 1 ? d.round + 1 : 0;
      if (m && d.round < CIRCLES) Object.assign(d, { empty: 0, asked: [] });
      else d.empty++;
    }
    const cards = openAsks(t.messages, t.skipped).filter(m => !this.further?.theirs(t, m)),
      age = m => Date.now() - Date.parse(m.at),
      young = cards.filter(m => age(m) < this.answerMs);
    if (cards.length !== d.cards) {
      if (d.cards !== undefined && cards.length > d.cards) Object.assign(d, { empty: 0, asked: [] });
      d.cards = cards.length;
    }
    // Before two of them agree that nothing is left: everything the user ever said, against everything that is there. Also in a thread that rests already, like after an update.
    if (
      this.ahead?.fill(
        t,
        t.heard().filter(id => this.work.idle(t, t.seat(id))),
      )
    )
      return ASKING_MS;
    if (d.empty >= SURE && !cards.length && !d.further) {
      d.further = true;
      if (this.further?.go(t, this.asks(t))) return true;
    }
    if (d.empty >= SURE || (t.meta.room && !cards.length && !this.work.live(t).some(j => here(t, j)))) return false; // a room that is done tells the main chat, and that looks further
    if (young.length) return Math.max(50, this.answerMs - Math.max(...young.map(age)) + 50);
    const id = this.who(t, d.asked) ?? (d.asked.length ? null : this.who(t, []));
    if (!id) return false;
    d.asked.push(id);
    d.by = id;
    d.at = Date.now();
    t.whisper(id, this.say(t, id, d, cards));
    return true;
  }
  say(t, id, d, cards) {
    const w = this.work,
      jobs = w.jobs(t).filter(j => !j.look),
      asks = this.asks(t),
      from = Date.parse(asks[0]?.at ?? 0),
      open = w.live(t).filter(j => !j.look),
      landed = jobs.filter(j => j.landed && Date.parse(j.landed) >= from).slice(-8),
      others = t
        .heard()
        .filter(x => x !== id && w.idle(t, t.seat(x)))
        .map(x => t.name(x));
    return [
      `${d.empty ? `${t.name(d.asked[0])} sees nothing left to do. Look for yourself, with fresh eyes.` : 'Everybody has stopped.'} The user is not watching. They expect this to go on by itself until what they asked for is finished and in their hands.`,
      asks.length && `What they asked for:\n${asks.map(m => `- #${m.n}: ${clean(m.text, 500)}`).join('\n')}`,
      open.length &&
        `On the list, and nobody is at it:\n${open.map(j => `- ${j.id} "${clean(j.title, 160)}"${j.state === 'paused' ? `, paused${j.pauseReason ? `: ${clean(j.pauseReason, 160)}` : ''}` : ''}`).join('\n')}`,
      landed.length &&
        `Finished since then:\n${landed.map(j => `- ${clean(j.title, 160)}`).join('\n')}\nMerged is not finished. Is it in what they really open: installed, running, on the screen they look at?`,
      ...cards.map(
        m =>
          `${t.name(m.from)} asked them something ${Math.round((Date.now() - Date.parse(m.at)) / 60_000)} minutes ago and there is no answer: ${clean(m.text.match(/```ask[^\n]*\n([\s\S]*?)(?:```|$)/)?.[1], 400)}\nIf it can be undone and their own rules do not ask for their yes, do what you would recommend and say so in one line. If not, leave only that one thing, and get as far as possible without it: another way, a separate copy, every part that does not depend on it.`,
      ),
      `Now take the step that brings it closest to them, as a job of yours, and do it.${others.length ? ` ${others.join(', ')} ${others.length > 1 ? 'have' : 'has'} nothing to do: if there are parts that do not wait for each other, put them on the list with a name.` : ''} Nothing they did not ask for, no second check of what has been checked, and no message about what is left. Reply with exactly PASS only if all of it is in their hands, or if every single thing left truly needs them.`,
    ]
      .filter(Boolean)
      .join('\n\n');
  }
  // One is at it and the others stand around until it is done. Whoever knows most about it is asked, once in a while, what they can do meanwhile. When nothing comes of that it is asked less and less.
  spare(t) {
    if (t.meta.room || t.pausing || !this.can(t)) return false;
    const w = this.work,
      now = Date.now(),
      live = w.live(t).filter(j => !j.look),
      at = live.filter(j => j.by && ['doing', 'check'].includes(j.state)),
      free = t.heard().filter(id => w.idle(t, t.seat(id))),
      s = (t.idling ??= { since: 0, at: 0, gap: this.againMs, by: null });
    if (s.by && !t.run.get(s.by)?.busy) {
      s.gap = w.jobs(t).some(j => !j.look && Date.parse(j.made) > s.at) ? this.againMs : Math.min(s.gap * 2, SELDOM_MS);
      s.by = null;
    }
    // Something came in, or the user said something: what can be done now is not what it was, so it is not too early to ask.
    if (
      s.gap > this.againMs &&
      (w.jobs(t).some(j => !j.look && Date.parse(j.landed ?? 0) > s.at) ||
        Date.parse(t.messages.findLast(m => m.from === 'user')?.at ?? 0) > s.at)
    )
      s.gap = this.againMs;
    if (at.length && free.length && this.ahead?.fill(t, free)) {
      s.since = 0;
      return false;
    }
    // Somebody who has many things in mind as one is quickest when nobody takes any of it away.
    if (
      s.by ||
      !at.length ||
      free.length < 2 ||
      at.some(j => j.pieces && now - Date.parse(j.began ?? j.made) < FLOW_MS) ||
      live.some(j => j.state === 'open' && !j.paused && !w.waits(t, j).length && !w.kept(t, j))
    ) {
      s.since = 0;
      return false;
    }
    s.since ||= now;
    if (now - s.since < this.standMs || now - s.at < s.gap) return false;
    const id = this.who(t, []);
    if (!id) return false;
    Object.assign(s, { by: id, at: now, since: 0 });
    t.whisper(
      id,
      this.meanwhile(
        t,
        id,
        at,
        live.filter(j => !at.includes(j)),
        free,
      ),
    );
    return true;
  }
  meanwhile(t, id, at, rest, free) {
    const w = this.work,
      me = soul(t, t.seat(id)),
      asks = this.asks(t),
      mins = j => Math.max(1, Math.round((Date.now() - Date.parse(j.began ?? j.made)) / 60_000));
    return [
      `${free
        .map(x => (x === id ? 'You' : t.name(x)))
        .sort((a, b) => (b === 'You') - (a === 'You'))
        .join(
          ', ',
        )} have nothing to do while the work goes on:\n${at.map(j => `${w.line(t, j, me)} (${mins(j)} min so far)`).join('\n')}`,
      rest.length && `What waits or is held up:\n${rest.map(j => w.line(t, j, me)).join('\n')}`,
      asks.length && `What the user asked for:\n${asks.map(m => `- #${m.n}: ${clean(m.text, 500)}`).join('\n')}`,
      'Find what can be done right now, next to that, so that it is all finished sooner. In this order: something else the user asked for that is not on the list yet; everything the next step needs, ready before it is needed; whatever keeps failing or slows the running work down; last, a part of the running work, and only one its owner says they have not begun and want to give away: ask them in one line first. What somebody has begun stays theirs: taking it away costs more than it saves.',
      `There ${free.length === 2 ? 'are two' : `are ${free.length}`} of you with nothing to do, so look for enough for all of you, and for what comes after that: as many parts as what the user asked for really holds, up to ${Math.min(8, free.length + 2)}, all in one call with titles. Look further than the next step. If it holds only one more thing, that is one part.`,
      'Put each on the list with the name of whoever has nothing to do and suits it best, and what done means. Each has to stand on its own and stay out of the files of whoever is at work. Then take yours.',
      'Nothing the user did not ask for, no second look at what is checked already, no job that only watches or waits, and no message about it. If the user wanted one of you alone at it, or nothing would make it finish sooner, reply with exactly PASS.',
    ]
      .filter(Boolean)
      .join('\n\n');
  }
}
