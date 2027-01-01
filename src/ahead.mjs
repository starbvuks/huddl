// Nobody in the room stands around while something the user said is not there yet.
// A team is slow for one reason above all: the work it could do at the same moment was never written down, so one builds and seven watch. So as soon as people are free, everything the user ever said here is read again next to what was made of it, and each of them gets a piece of what is missing, all at once, before the list runs empty.
// Every piece rests on words of the user. What they did not say is not made up, and when nothing is missing, nothing is handed out.
import { shownAt, withOld } from './brought.mjs';
import { goesOn, nods } from './floor.mjs';
import { clean } from './text.mjs';

const GAP_MS = 60_000, // between two looks, so a list that is just being worked off is not read again and again
  ANSWER_MS = 120_000,
  RECENT = 30, // messages told at length; what is older is told shorter
  MESSAGES = 120,
  JOBS = 160,
  MORE = 2; // pieces beyond the people who are free, for whoever is through first

const HOW = `You keep a team of software builders busy with the right things. They are fast and strong, each works alone in a copy of the project, and several of them have nothing to do at this moment. You are given everything the user said, numbered, and the list of work with what became of it. Find what the user said that is not there yet, and cut it into pieces that can all be made at the same time. Reply with JSON only:
{"pieces":[{"title":"...","said":[numbers],"missing":"...","where":"...","who":"name or empty","small":true|false,"eye":true|false}],"left":"..."}
How to find them:
- Go through what the user said from the newest to the oldest. What did they want, how was it to be, what did they complain about? Is there work on the list that is done and answers all of it? Half answered counts as missing: name the half.
- What they said later counts where it goes against something earlier. What they took back, or what was only talk, a question that was answered, or a remark about how the team works, is no piece.
- [said earlier]: that was said to one agent in another program, before this room, so no work on the list belongs to it. What came of it stands next to it. Only what plainly did not get done there, and what they have not taken back since, can be missing. In doubt it is done.
- Nothing they did not say. No checks of what was checked, no clean-ups, no documents about the work, no research for its own sake. When little is missing give few pieces, and when nothing is, give none: {"pieces":[],"left":""}. That is a good answer.
- Which of the things they asked for comes first is yours to decide, never a question to them.
- Not what somebody has at this moment, also not under another name, and nothing that has to wait for it.
How to cut:
- One piece is one thing somebody can use or see when it is there, with all it needs, ten to thirty minutes for one builder.
- No two pieces, and no piece and something that is going on, may change the same screen, the same part of the server or the same files. If two would, make them one piece or leave the less important one out.
- How things look is one person's work, so it is one piece with everything about it that is missing, never one for each screen. What has to do something is its own piece, also when it has a screen.
- As many pieces as were asked for if that much is really missing, the ones the user waits for most first. Never cut one thing into slices to reach the number.
title: what is there when it is done, in at most 12 words the user would use themselves. No paths, no code names.
said: the numbers of all messages it rests on. Never empty.
missing: one or two sentences: what they wanted, and what of it is not there, as far as the list shows.
where: the screens or parts it changes, in a few words.
who: when the user said who does this kind of work, their name; otherwise "". One person has one piece at a time, so when that kind is all for one of them, find other kinds for the others.
small: true when it is a few minutes. eye: true when the user judges it by looking at it.
left: what is missing and cannot even be begun without something only the user has, like a password, a file or a yes to spending money, in one short sentence; otherwise "".`;

/** What came back, without what cannot be used: a piece without words of the user, one that is on the list already, two in the same place. */
export function pieces(out, { numbers, people = [], titles = [], most = 8 }) {
  let j;
  try {
    j = JSON.parse(/\{[\s\S]*\}/.exec(out)?.[0] ?? '');
  } catch {
    return null;
  }
  if (!Array.isArray(j?.pieces)) return null;
  const plain = s =>
      clean(s, 200)
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim(),
    known = new Set(titles.map(plain)),
    places = new Set(),
    list = [];
  for (const x of j.pieces) {
    const title = clean(x?.title, 160),
      said = [...new Set((Array.isArray(x?.said) ? x.said : [x?.said]).map(Number))].filter(n => numbers.includes(n)),
      where = plain(x?.where);
    if (!title || !said.length || known.has(plain(title)) || (where && places.has(where))) continue;
    known.add(plain(title));
    places.add(where);
    list.push({
      title,
      said: said.sort((a, b) => a - b),
      missing: clean(x.missing, 600),
      where: clean(x.where, 160),
      who: people.find(p => p.toLowerCase() === clean(x.who, 60).replace(/^@/, '').toLowerCase()) ?? '',
      small: x.small === true,
      eye: x.eye === true,
    });
    if (list.length >= most) break;
  }
  return { list, left: clean(j.left, 300) };
}

/** Something one of them thought of by themselves, and not part of anything the user asked for. It is welcome, after that. */
export const idea = j =>
  !!j.from &&
  !['n', 'ahead', 'said', 'words', 'part', 'role', 'beside', 'look', 'fix', 'copy', 'had'].some(
    k => j[k] && String(j[k]) !== '',
  ) &&
  !/^(Mend |Fix what was found in|Read the whole)/.test(j.title);

export class Ahead {
  /** @param {{ work: any, ask: (how: string, text: string, seat: any) => Promise<string>, gapMs?: number, ms?: number }} o */
  constructor({ work, ask, gapMs = GAP_MS, ms = ANSWER_MS }) {
    this.work = work;
    this.ask = ask;
    this.gapMs = gapMs;
    this.ms = ms;
  }
  said(t) {
    return withOld(t.messages)
      .filter(m => m.from === 'user' && m.text && !nods(m.text) && !goesOn(m.text))
      .slice(-MESSAGES);
  }
  jobs(t) {
    return this.work.jobs(t).filter(j => !j.look && !j.beside && !j.bet);
  }
  // Ideas of their own do not count: with those on the list nobody ever looked for what the user still misses.
  open(t) {
    return this.work
      .live(t)
      .filter(
        j => j.state === 'open' && !idea(j) && !j.paused && !this.work.waits(t, j).length && !this.work.kept(t, j),
      );
  }
  /**
   * Looks whether those who are free can be given something. true: that is being found out right now. false: there is nothing to find out.
   * @param {any} t
   * @param {string[]} free ids of the seats that have nothing to do
   */
  fill(t, free) {
    const s = (t.ahead ??= { at: 0, seen: '', asking: false });
    if (s.asking) return true;
    if (t.meta.full === false || t.meta.room || t.guest?.() || !free.length || this.open(t).length) return false;
    const said = this.said(t),
      now = this.jobs(t).filter(j => !['open', 'doing', 'check'].includes(j.state)).length,
      sign = `${said.at(-1)?.n} ${now}`;
    // It said that nothing is missing, and nothing has changed since.
    if (!said.length || s.seen === sign || Date.now() - s.at < this.gapMs) return false;
    Object.assign(s, { asking: true, at: Date.now() });
    this.find(t, free, said)
      .then(n => {
        s.seen = n ? '' : sign;
      })
      .catch(e => console.error(`${new Date().toISOString()} What is still missing was not found out:`, e?.message))
      .finally(() => {
        s.asking = false;
        s.at = Date.now();
        if (!t.stopped()) t.carryOn();
      });
    return true;
  }
  async find(t, free, said) {
    const names = this.work.rooms.people(t).map(p => p.seat.name);
    let clock;
    const out = await Promise.race([
      this.ask(HOW, this.tell(t, free, said, names), t.any()),
      new Promise((_, no) => {
        clock = setTimeout(no, this.ms, new Error('it took too long'));
      }),
    ]).finally(() => clearTimeout(clock));
    const got = pieces(out, {
      numbers: said.map(m => m.n),
      people: names,
      titles: this.jobs(t)
        .filter(j => j.state !== 'dropped')
        .map(j => j.title),
      most: free.length + MORE,
    });
    if (!got) throw new Error('the answer could not be read');
    // Meanwhile the user said something, stopped it all, or somebody put work on the list: then that goes first.
    if (t.stopped() || this.open(t).length || this.said(t).at(-1)?.n !== said.at(-1).n) return 0;
    const full = this.full(t),
      list = got.list.filter(x => x.eye || !full.includes(x.who)); // what is about the look joins what waits there
    for (const x of list) this.put(t, x);
    if (list.length) this.work.deal(t);
    return list.length;
  }
  // Who has something waiting for them alone. More of it would only wait longer.
  full(t) {
    return this.work.rooms
      .people(t)
      .filter(p => this.work.live(t).some(j => j.state === 'open' && j.for === p.id && this.work.kept(t, j)))
      .map(p => p.seat.name);
  }
  put(t, x) {
    const named = x.who ? this.work.rooms.people(t).find(p => p.seat.name === x.who && !p.seat.ice)?.id : null,
      look = x.eye ? this.work.looks(t, {}, named) : null,
      want = look?.who ?? named;
    // It joins what of the look is waiting already, so it is made in one go.
    if (look?.on)
      return this.work.save(t, {
        ...look.on,
        ...this.work.join(look.on, x.title, x.said),
        words: `${look.on.words ?? ''}\n${x.title}. ${x.missing}`.trim(),
      });
    return this.work.save(t, {
      id: crypto.randomUUID().slice(0, 4),
      title: x.title,
      words: x.said
        .map(
          n => `#${n}: ${clean(withOld(t.messages).find(m => m.n === n)?.text ?? '', x.said.length > 3 ? 900 : 2500)}`,
        )
        .join('\n'),
      n: shownAt(t.messages, x.said.at(-1)),
      ahead: { said: x.said, missing: x.missing, where: x.where },
      ...(x.eye ? { eye: true } : {}),
      ...(want ? { for: want, named: true, ...(look ? { taste: true } : {}) } : {}),
      state: 'open',
      by: null,
      from: null,
      room: want ? this.work.place(t, want).id : t.id,
      rounds: 0,
      rank: 5e4, // after what they just asked for, before what a reader would like better
      made: new Date().toISOString(),
    });
  }
  tell(t, free, said, names) {
    const jobs = this.jobs(t),
      line = j =>
        `- ${clean(j.title, 150)}${j.n ? ` (#${j.n})` : ''}${j.state === 'done' && j.result ? `: ${clean(j.result, 130)}` : ''}`,
      of = (l, what) => (l.length ? `${what}:\n${l.map(line).join('\n')}` : ''),
      at = said.length - RECENT;
    return [
      `People: ${names.join(', ')}. Free now: ${free.map(id => t.name(id)).join(', ')}. Give up to ${free.length + MORE} pieces.${this.full(t).length ? ` ${this.full(t).join(' and ')} already ${this.full(t).length > 1 ? 'have' : 'has'} something waiting, so nothing that only they may make: find what the others can do.` : ''}`,
      `What the user said, oldest first:\n${said.map((m, i) => `#${m.n} ${m.old ? `[said earlier, in ${m.old.app}; what came of it there: ${m.came ? clean(m.came, 200) : 'nothing'}${m.files?.length ? `, changed ${m.files.slice(0, 4).join(', ')}` : ''}] ` : ''}${clean(m.text, i < at ? 260 : 900)}`).join('\n')}`,
      of(
        jobs.filter(j => ['doing', 'check', 'open'].includes(j.state)),
        'Going on now',
      ),
      of(
        jobs.filter(j => j.state === 'paused' || j.paused),
        'Paused by the user, leave it',
      ),
      of(jobs.filter(j => ['done', 'offered'].includes(j.state)).slice(-JOBS), 'Done'),
      of(jobs.filter(j => j.state === 'dropped').slice(-20), 'Dropped'),
    ]
      .filter(Boolean)
      .join('\n\n');
  }
  /** What whoever gets such a piece is told about it. */
  brief(j) {
    return `\nHuddl found this by reading all they said next to what is done; the numbers are their messages. What seems to be missing: ${j.ahead.missing || 'all of it'}${j.ahead.where ? ` It changes: ${j.ahead.where}. Stay there, the others are at other places right now.` : ''}\nLook at the real thing first. If it is there already, do not make it again: call it done with the proof that shows it, in two minutes. If only a part is missing, make only that.`;
  }
}
/** Who has it, for a line under the job. */
export const because = j => (j.ahead ? `You asked for it in #${j.ahead.said.join(', #')}` : '');
