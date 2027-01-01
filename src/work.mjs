// Who is doing what. One list for a conversation and all its rooms: a job has one owner, two people never change the same file at once, and nobody signs off their own work.
// How several build one thing without waiting for each other:
// - What is finished comes in at once, so whatever needs it starts at once. Nobody stands at a gate.
// - Whoever is free reads what came in while the others still build. What they find is one job of its own, never a way back and forth.
// - When everything is in, two people look at the whole, each from another side, while the lead puts it together. All they find goes to the lead in one go, who knows what was asked and decides. That is the last round.
import { LOOK, designer, leave, together } from './taste.mjs';
import { SIDE_MIN, told } from './score.mjs';
import { because, idea } from './ahead.mjs';
import { news } from './together.mjs';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { alike } from '../public/asks.js';
import { full } from './platform.mjs';
import { soul } from './rooms.mjs';
import { clean } from './text.mjs';
import { ACTIONS } from './work-actions.mjs';
const HOLD_MS = 10 * 60_000,
  LATE_MS = 10 * 60_000,
  NEAR_MS = 2 * 60_000;
const ACTIVE = ['open', 'doing', 'check'];
// A paused job is still unfinished: it blocks what waits for it, and nobody starts the same thing again.
const LEND_MS = 45_000;
export const LIVE = [...ACTIVE, 'paused'];
const TO_LOOK_AT = /\.(?:s?css|less|html?|svg|png|jpe?g|webp|avif|gif|ico|woff2?|ttf|otf|md|txt|rst)$/i;
const ALONE = { claude: 0, codex: 0.25, opencode: 0.5, kimi: 0.6, cursor: 0.6 }; // 0 builds best alone
export class Work {
  /** @param {import('./types.d.ts').WorkParts} parts */
  constructor({
    rooms,
    spare = () => 1,
    holdMs = HOLD_MS,
    lateMs = LATE_MS,
    nearMs = NEAR_MS,
    copies = null,
    settle = null,
    begin = null,
    build = null,
    wisdom = null,
    quickMs = 25_000,
  }) {
    this.rooms = rooms;
    this.spare = spare;
    this.holdMs = holdMs;
    this.lateMs = lateMs;
    this.nearMs = nearMs;
    this.copies = copies;
    this.settle = settle;
    this.begin = begin;
    this.build = build;
    this.wisdom = wisdom;
    this.quickMs = quickMs;
    this.air = null; // set by create.mjs, like `further`: both need the list of jobs themselves
    this.further = null;
    this.ahead = null;
    this.files = new Map();
    this.proving = new Set();
    this.looked = new Map();
    this.closing = new Set();
  }
  jobs(t) {
    return this.rooms.top(t).jobs;
  }
  live(t) {
    return this.jobs(t).filter(j => LIVE.includes(j.state));
  }
  // Paused, or waiting for something that is: nobody can move it now. It stays on the list, and it must never keep a room waiting as if it were being made.
  parked(t, j, seen = new Set()) {
    if (j.state === 'paused' || j.paused) return true;
    if (j.state !== 'open' || seen.has(j.id)) return false;
    seen.add(j.id);
    return [j.after ?? []].flat().some(id => {
      const o = this.jobs(t).find(x => x.id === id);
      return !!o && LIVE.includes(o.state) && this.parked(t, o, seen);
    });
  }
  moving(t) {
    return this.live(t).filter(j => !this.parked(t, j));
  }
  save(t, j) {
    const top = this.rooms.top(t),
      next = { ...j, at: new Date().toISOString() },
      was = top.jobs.find(x => x.id === j.id);
    top.job(next);
    if (top.meta.links?.length) news(this.rooms, top, was, next);
    return next;
  }
  // The id of a job or a sheet means nothing to the user: in a message it is called by its name.
  plain(t, text) {
    const top = this.rooms.top(t),
      all = [
        ...top.jobs.map(j => ['job', j]),
        ...(top.sheets ?? []).map(s => ['canvas|sheet', s]),
        ...[...new Set([...(t.reports ?? []), ...(top.reports ?? [])])].map(r => ['report|document', r]),
      ];
    if (!all.length) return text;
    const name = x => `“${x.title.length > 70 ? `${x.title.slice(0, 70).replace(/\s+\S*$/, '')}…` : x.title}”`;
    return text
      .split(/(```[\s\S]*?```|`[^`\n]*`)/)
      .map((part, i) =>
        i % 2
          ? part
          : all.reduce(
              (s, [kind, x]) =>
                s.replace(
                  new RegExp(
                    `\\s*\\((?:(?:${kind})\\s+#?|#${/[a-f]/.test(x.id) ? '?' : ''})${x.id}\\)|(?:\\b(?:${kind})\\s+)?#${x.id}\\b|\\b(?:${kind})\\s+${x.id}\\b`,
                    'gi',
                  ),
                  m => (m.trim().startsWith('(') ? '' : name(x)),
                ),
              part,
            ),
      )
      .join('');
  }
  // Someone's own job that is being done in another room than this one: here they only talk about it. Otherwise the same person builds the same thing twice at once.
  apart(t, id) {
    if (t.meta.side) return '';
    const j = this.mine(t, id).find(j => j.room && j.room !== t.id),
      room = j && this.rooms.threads.get(j.room);
    return room && !room.meta.archived
      ? `Your job "${j.title}" is being done in the room "${room.meta.title}"${this.working(room, j.by) ? ', where you are at work on it right now' : ''}. Do not do any of it from here: change nothing and run nothing for it. Answer what is asked here from what you know, in a line or two. If something said here changes the job, hand it over with the tool work, action note, id ${j.id}: it reaches you there at your next step.`
      : '';
  }
  working(room, me) {
    const s = room?.meta.seats.find(s => soul(room, s) === me);
    return !!s && !!room.run.get(s.id)?.busy;
  }
  mine(t, id) {
    const me = soul(t, t.seat(id));
    // What only waits for the ground comes last: the first one is always what they are at.
    return this.live(t)
      .filter(j => j.by === me && j.state === 'doing')
      .toSorted((a, b) => Number(!!a.rests) - Number(!!b.rests));
  }
  name(t, id) {
    return this.rooms.people(t).find(p => p.id === id)?.seat.name ?? 'Someone';
  }
  line(t, j, me) {
    const who = j.by === me ? 'you' : this.name(t, j.by),
      at = j.room && j.room !== t.id ? this.rooms.threads.get(j.room)?.meta.title : '';
    return `- ${j.id} "${j.title}": ${
      j.state === 'paused'
        ? `paused${j.by ? `, held by ${who}` : ', and stays so until someone resumes it'}${j.pauseReason ? `: ${j.pauseReason}` : ''}`
        : j.state === 'open'
          ? this.waits(t, j).length
            ? `starts by itself when ${this.waits(t, j)
                .map(x => x.id)
                .join(' and ')} is in place`
            : `${j.paused ? 'paused, and stays so until someone resumes it' : 'nobody is on it'}${j.note ? ` (${j.note})` : ''}`
          : j.state === 'doing'
            ? `${who} ${j.by === me ? 'are' : 'is'} on it${j.note ? `, sent back: ${j.note}` : ''}`
            : j.proving
              ? `finished by ${who}, Huddl is trying it now and brings it in by itself`
              : `finished by ${who}, ${j.checker === me ? 'you are' : `${this.name(t, j.checker)} is`} checking it`
    }${j.copy ? `, in the copy ${j.copy.path}` : ''}${at ? ` (in "${at}")` : ''}`;
  }
  // Said at the next change to a file, once: while it is a few lines, not at the end.
  warned(t, id) {
    const me = soul(t, t.seat(id)),
      j = this.live(t).find(j => j.by === me && j.state === 'doing' && j.warn?.length);
    if (!j) return '';
    this.save(t, { ...j, warn: null });
    return j.warn.join('\n');
  }
  // The state of things in one breath. It comes with every answer of the tool, so whoever is in the middle of a long turn knows it without asking or being interrupted.
  // What someone in the middle of their part has to know at once. It comes with the answer to whatever they do next, once, so nobody builds for ten minutes on what is no longer so.
  word(t, me) {
    const mine = this.live(t).find(j => j.by === me && j.state === 'doing'),
      came = this.jobs(t).filter(
        j =>
          j.state === 'done' &&
          j.landed &&
          j.by !== me &&
          j.landed >= (mine?.began ?? '') &&
          !(mine?.heard ?? []).includes(j.id),
      ),
      last = !!mine?.part && !mine.last && !this.live(t).some(j => j !== mine && !j.look && j.id !== mine.id),
      tips = mine?.tips,
      warn = mine?.warn,
      free = last ? t.meta.seats.filter(s => soul(t, s) !== me && this.idle(t, s)).map(s => s.name) : [];
    if (mine && (came.length || last || tips || warn))
      this.save(t, {
        ...mine,
        tips: null,
        warn: null,
        ...(last ? { last } : {}),
        heard: [...(mine.heard ?? []), ...came.map(j => j.id)],
      });
    return `${warn ? `\n${warn.join('\n')}` : ''}${came.length ? `\nCame in meanwhile: ${came.map(j => `"${j.title}" by ${this.name(t, j.by)}${j.heads ? ` (${j.heads})` : ''}`).join('; ')}.${mine?.copy ? `${mine.home && !mine.part ? ' Go on with yours. You fit it to that once, when yours is ready, and Huddl does the merging and tells you if something does not go together.' : ` Where yours meets it, take it into your copy now (commit, then git merge $(git -C "${mine.copy.root}" rev-parse HEAD)) and try against that, not against a stand-in.`}` : ''}` : ''}${last ? '\nEverything else is in, and everyone is waiting for yours. If it stands, commit it and call it done now, and say what you have not tried: the whole gets tried together, by others too. If it does not stand yet, do only what is missing for that.' : ''}${free.length ? ` ${free.join(' and ')} ${free.length > 1 ? 'have' : 'has'} nothing to do: whatever you have not begun and can stand alone, give away now with add (say in the title which files), and it starts at once. Leave trying it out to them too: start it once, see that it runs, and hand it in.` : ''}${tips ? `\n${tips}\n${mine.home && !mine.part ? 'What the user says counts. From the others, take only what keeps your parts from clashing: whatever goes beyond what the user asked for waits until yours is in.' : 'Fix what is really wrong with it as you go; you know this part best.'}` : ''}`;
  }
  now(t, me) {
    const all = this.live(t).filter(j => j.by !== me),
      mins = j => Math.max(1, Math.round((Date.now() - Date.parse(j.began ?? j.at)) / 60_000)),
      free = t.meta.seats.filter(s => soul(t, s) !== me && this.idle(t, s)).map(s => s.name),
      mine = this.live(t).find(j => j.by === me && j.state === 'doing');
    return `${this.word(t, me)}${all.length ? `\nStill going: ${all.map(j => `"${j.title}" (${j.state === 'open' ? 'not started' : `${this.name(t, j.by)}, ${mins(j)} min`})`).join('; ')}.` : ''}${free.length && mine ? `\nFree right now: ${free.join(', ')}.` : ''}`;
  }
  idle(t, s) {
    const r = t.run.get(s.id);
    return (
      !s.away &&
      !s.muted &&
      !!r &&
      !r.busy &&
      r.state !== 'error' &&
      !(r.wait > Date.now()) &&
      !this.live(t).some(
        j => (j.by === soul(t, s) && j.state === 'doing') || (j.state === 'check' && j.checker === soul(t, s)),
      )
    );
  }
  // What has to be in place first. A job that was dropped holds nobody up.
  waits(t, j) {
    const l = (j.after ?? [])
      .map(id => this.jobs(t).find(x => x.id === id))
      .filter(
        x => x && LIVE.includes(x.state) && !(j.role === 'share' && (x.agreed || (j.early && x.role === 'ground'))),
      );
    return l.length === 1 && this.tried(l[0]) && this.copies && !j.bet ? [] : l;
  }
  // The user wants one person on it, and that one is at something else. It waits for them, and for nobody else.
  kept(t, j) {
    const s = j.named && j.for && this.here(t, j.for) && t.meta.seats.find(s => soul(t, s) === j.for);
    return !!s && !this.idle(t, s);
  }
  // Made, and only being tried by Huddl: the next one starts on top of it instead of waiting for that.
  tried(x) {
    return x.state === 'check' && !!x.proving && !!x.copy && !x.bet;
  }
  /** What stands on something that is not in yet comes in after it. '' when it may, `gone` when that was dropped, `off` when everything was stopped. */
  async under(t, j, most = Infinity) {
    const of = id => this.jobs(t).find(x => x.id === id),
      by = Date.now() + most;
    while (j.over && LIVE.includes(of(j.over)?.state) && of(j.id)?.state === 'check') {
      if (t.stopped()) return 'off';
      if (Date.now() > by) return 'late';
      await new Promise(r => setTimeout(r, 300));
    }
    return j.over && of(j.over)?.state !== 'done' && !LIVE.includes(of(j.over)?.state) ? 'gone' : '';
  }
  // One pair of hands: while somebody builds in one room, they only read and talk in the others.
  elsewhere(t, id) {
    if (t.meta.side) return '';
    const j = this.mine(t, id).find(j => j.room && j.room !== t.id && !j.look),
      room = j && this.rooms.threads.get(j.room);
    return room && !room.meta.archived
      ? `You are doing "${j.title}" in "${room.meta.title}", and that is where your hands are. From here you read and talk, nothing else, or the same work is done twice. Is there something in this for the job? Hand it over with the tool work: action note, id ${j.id}.`
      : '';
  }
  // Something is there that could come in: committed, or files changed. Without that, looking at a page is the job itself, or the way to find out what to do.
  made(t, j) {
    const me = j.by;
    return t.acts.some(
      a =>
        soul(t, t.seat(a.by) ?? {}) === me &&
        a.at >= (j.began ?? '') &&
        a.state === 'done' &&
        !a.undone &&
        (a.kind === 'file' || (a.kind === 'run' && /\bgit\b[^\n]*\bcommit\b/.test(a.detail ?? a.title ?? ''))),
    );
  }
  // Clicking through a private version keeps finished work from the user, and the others build past it meanwhile. Said once for each job: there can be a good reason.
  early_(t, id, what) {
    if (!this.build || !/\b(localhost|127\.0\.0\.1)\b/.test(what)) return '';
    const j = this.mine(t, id).find(j => j.copy && j.home && !j.look && !j.eager && (j.room ?? t.id) === t.id);
    if (!j || !this.made(t, j)) return '';
    this.save(t, { ...j, eager: true });
    return `Not yet: "${j.title}" is only in your copy. If its proof holds, commit and call it done now, and Huddl brings it in within seconds. Then look at it in the version the user opens and put right what is off. If you cannot make it hold without seeing the page, do this again and it goes through.`;
  }
  // Sitting in a loop until somebody else is done: the one thing that turns a team into a queue.
  idles(t, id, command) {
    if (
      !this.build ||
      !/\b(for|while|until)\b[\s\S]*\bsleep\s+[\d.$]/.test(command) ||
      !/\bgit\b[^\n;|]*\b(show|log|rev-parse|rev-list|diff|fetch|merge-base|branch|cat-file|grep)\b/.test(command)
    )
      return '';
    const j = this.mine(t, id).find(j => j.home && !j.look);
    return j
      ? `Nobody waits for somebody else's work here, so this was not run. Finish "${j.title}" against what is there now, prove it, and call it done: whoever comes second fits theirs to yours, not the other way round.`
      : '';
  }
  // What someone needs who carries on with it after a while, or after someone else.
  past(t, id) {
    const j = this.mine(t, id)[0];
    if (!j) return '';
    const had = [...new Set([...(j.not ?? []), ...(j.had ?? [])])].filter(x => x !== j.by).map(x => this.name(t, x));
    return `${had.length ? ` ${had.join(' and ')} worked on it before you: look at what is already there before you make it again.` : ''}${j.log?.length ? `\nSo far:\n${j.log.map(x => `- ${x}`).join('\n')}\n` : ''}`;
  }
  list(t, id) {
    const me = id && soul(t, t.seat(id));
    return this.live(t)
      .map(j => this.line(t, j, me))
      .join('\n');
  }
  find(t, a, ok = ACTIVE) {
    const all = this.live(t),
      j = all.find(j => j.id === clean(a.id, 20)) ?? (a.title && all.find(j => alike(j.title, a.title)));
    if (!j)
      throw new Error(
        `There is no such job. ${all.length ? `Going on now:\n${this.list(t)}` : 'Nothing is on the list.'}`,
      );
    if (j.state === 'paused' && !ok.includes('paused'))
      throw new Error(
        `That job is paused${j.pauseReason ? `: ${j.pauseReason}` : ''}. Resume it first, with action resume, if it may go on.`,
      );
    if (!ok.includes(j.state))
      throw new Error(
        `That job is ${j.state === 'check' ? 'being checked' : j.state === 'open' ? 'not taken by anyone' : 'being done'} right now.`,
      );
    return j;
  }
  // On hold, and still theirs. The user does it from the board; anyone else has to have a say in it.
  setPaused(t, a, by = null) {
    if ((!a.id && !a.title) || !['pause', 'resume'].includes(a.action))
      throw new Error('Choose a job to pause or resume.');
    const j = this.find(t, a, LIVE),
      room = this.rooms.threads.get(j.room) ?? t,
      off = j.state === 'paused' || !!j.paused;
    if (by !== null && ![j.by, j.from, j.checker, j.for].includes(soul(t, t.seat(by))) && t.lead?.id !== by)
      throw new Error('Only its owner, whoever asked for it, its reviewer or the lead can do that. Talk to them.');
    if (a.action === 'pause') {
      if (off) return 'It is paused already.';
      if (j.copy && this.closing.has(j.copy.path)) throw new Error('It is being brought in right now.');
      this.save(t, { ...j, state: 'paused', resumeState: j.state, pauseReason: clean(a.why ?? a.note, 300) });
      for (const r of this.rooms.family(t)) r.pauseJob(j);
      return 'It is paused, and stays with whoever has it until it is resumed.';
    }
    if (!off) throw new Error('That job is not paused.');
    const { resumeState, pauseReason, paused, ...rest } = j,
      state = j.state === 'open' ? 'open' : ACTIVE.includes(resumeState) ? resumeState : 'open';
    // Whoever had it may have left, or be at something else by now. Then it is on the list again: for them while they are here, for anyone when not.
    const here = j.by && this.here(room, j.by),
      other = here && this.live(t).some(x => x.id !== j.id && x.by === j.by && x.state === 'doing' && !x.look);
    this.save(
      t,
      state === 'doing' && (!here || other)
        ? { ...rest, state: 'open', by: null, asked: 0, ...(here ? { for: j.by, named: true } : {}) }
        : { ...rest, state, asked: 0 },
    );
    if (!room.stopped() && !room.meta.archived) {
      this.deal(room);
      room.next();
      if (room !== t) room.carryOn?.();
    }
    return by !== null && room !== t && j.by === soul(t, t.seat(by))
      ? `It goes on in "${room.meta.title}", and that is where your hands are: you are called there now. Do not start on it from here, and do not pause it for that. End your turn here with PASS.`
      : 'It goes on.';
  }
  // While a copy is being brought in or cleared away, its job cannot be paused any more.
  async shut(c, how) {
    this.closing.add(c.path);
    try {
      return await this.copies[how](c);
    } finally {
      this.closing.delete(c.path);
    }
  }
  // A job starts. When others build in the same project at the same time, it gets a copy of its own.
  // The thread knows which project it builds, so the user sees in one line how that stands.
  tie(t, b) {
    const top = this.rooms.top(t);
    if (!top || top.meta.guest || top.meta.build === b.key) return;
    top.commit({ t: 'meta', build: b.key });
    this.build.told?.(b);
  }
  // Somebody's own copy is never where another job belongs: that one starts from the project itself.
  outside(t, dir) {
    const c = dir && this.jobs(t).find(x => x.copy && (dir + path.sep).startsWith(x.copy.path + path.sep))?.copy;
    return c ? c.root : dir;
  }
  // The project a job is in: what the thread was given, or else where its people have been changing files. A thread that never named a folder is still working somewhere.
  async home(t, j) {
    const top = this.rooms.top(t),
      given = this.outside(t, full(j?.folder || top.meta.folder));
    if (given || !this.build || top.meta.guest) return given;
    const n = new Map(),
      acts = [...new Set([...top.acts, ...t.acts])]
        .filter(a => a.kind === 'file' && a.state === 'done' && a.folder)
        .slice(-40);
    for (const a of acts) n.set(a.folder, (n.get(a.folder) ?? 0) + 1);
    const [best] = [...n].sort((a, b) => b[1] - a[1]);
    if (!best || best[1] < 2) return '';
    const dir = full(best[0]),
      b = await this.build.of(dir).catch(() => null);
    return b ? b.root || (await this.build.top(dir).catch(() => '')) : '';
  }
  async start(t, j, me) {
    j = this.save(t, {
      ...j,
      state: 'doing',
      by: me,
      room: t.id,
      paused: null,
      began: new Date().toISOString(),
      ...(j.shared ? { told: j.shared } : {}),
    });
    if (j.look) return j; // taken at once, before anything is looked up, or two would get it
    let folder = full(this.rooms.top(t).meta.folder),
      b = null;
    if (this.build) {
      folder = await this.home(t, j);
      b = folder ? await this.build.of(folder).catch(() => null) : null;
      if (b) {
        const before = j.brief ? '' : await this.build.sense.before(folder, j.title).catch(() => ''),
          knows = await this.wisdom?.before(t, j, folder, before).catch(() => null);
        j = this.save(t, {
          ...(this.jobs(t).find(x => x.id === j.id) ?? j),
          home: folder,
          before: before + (knows ?? ''),
          unknown: !b.root,
          ...(typeof knows === 'string' && !j.fix ? { guess: true } : {}),
        });
      }
    }
    if (
      this.copies &&
      folder &&
      !j.copy &&
      (j.bet ||
        this.live(t).length > 1 ||
        b?.root ||
        (!this.rooms.top(t).meta.own && (await this.copies.whole(folder))))
    ) {
      const on = (j.after ?? []).map(id => this.jobs(t).find(x => x.id === id)).find(x => x && this.tried(x)),
        from = on ? await this.copies.head(on.copy.path).catch(() => '') : '';
      const copy = await this.copies.make(folder, j.title, j.id, from).catch(e => {
        console.error('No private copy:', e.message);
      });
      if (copy !== undefined)
        j = this.save(t, {
          ...(this.jobs(t).find(x => x.id === j.id) ?? j),
          ...(copy ? { copy } : { crowd: true }),
          ...(copy && from ? { over: on.id } : {}),
        });
    }
    if (j.bet && !j.copy)
      return this.save(t, {
        ...(this.jobs(t).find(x => x.id === j.id) ?? j),
        state: 'dropped',
        by: null,
        note: 'There is no place to try it without touching the project',
      });
    return j;
  }
  helpers(j) {
    const t = this.rooms.threads?.get(j.room),
      l = t ? this.jobs(t).filter(x => x.beside === j.id && x.state !== 'dropped') : [];
    return l.length
      ? ` Others make these for you at this moment: ${l.map(x => `${x.title}${x.by ? ` (${this.name(t, x.by)})` : ''}`).join('; ')}. Begin with yours, leave their places open, never make them yourself and never wait: you are told the moment each is in, and take it over then.`
      : '';
  }
  // Something made for somebody is in: they hear it where they are, in the middle of their work.
  brought(t, j) {
    if (j.role === 'ground' && j.agreed) this.meet(t, j);
    if (j.role === 'share') this.rooms.top(t).crews?.landed(j);
    const on = j.beside && this.jobs(t).find(x => x.id === j.beside),
      r = on?.by && on.state === 'doing' ? this.rooms.threads.get(on.room) : null,
      s = r?.meta.seats.find(s => soul(r, s) === on.by);
    if (s)
      r.whisper(
        s.id,
        `"${j.title}" by ${this.name(t, j.by)} is in${j.commit ? `, commit ${j.commit}` : ''}${j.result ? `: ${clean(j.result, 300)}` : ''}.${on.copy && j.commit ? ` It is in ${on.copy.root}: merge it into your copy when it suits you.` : ''}`,
      );
    else if (on?.role === 'ground') this.connect(t, j, on);
  }
  // Made for all of it, and whoever laid the ground is through: without a word it would lie there and nobody would use it. Who makes the first screen connects it, or else somebody who is still making one.
  connect(t, j, ground) {
    const shares = this.live(t).filter(
        x => x.role === 'share' && x.state === 'doing' && x.by && x.by !== j.by && x.after?.includes(ground.id),
      ),
      x = shares.find(x => x.front) ?? shares[0],
      r = x && this.rooms.threads.get(x.room),
      s = r?.meta.seats.find(s => soul(r, s) === x.by);
    if (s)
      r.whisper(
        s.id,
        `"${j.title}" by ${this.name(t, j.by)} is in${j.commit ? `, commit ${j.commit}` : ''}${j.result ? `: ${clean(j.result, 300)}` : ''}. Whoever laid the ground is through with it, so connecting it is yours: take it into your copy, let the product really use it instead of what stood there until now, and see it on your screen.`,
      );
  }
  // What was made on the side for all of it, for the first who goes through it like a user.
  sides(t, j) {
    const all = this.jobs(t).filter(x => x.n === j.n),
      ground = all.find(x => x.role === 'ground' && x.all === j.all),
      l = ground ? all.filter(x => x.beside === ground.id && x.state === 'done' && !x.look) : [];
    return l.length && all.find(x => x.role === 'walk' && x.all === j.all)?.id === j.id
      ? ` Made on the side for all of it: ${l.map(x => `"${x.title}" by ${this.name(t, x.by)}${x.result ? ` (${clean(x.result, 200)})` : ''}`).join('; ')}. See first that the product really uses each of them. One that nobody connected you connect now.`
      : '';
  }
  // Finished as far as it goes, and only waiting to be tried on the ground: that is nobody being stuck.
  rests(t, j) {
    return !!j.rests && this.live(t).some(x => x.id === j.rests);
  }
  // The ground a part has to be tried on, while it is still being laid.
  unlaid(t, j) {
    const g = j.role === 'share' && this.live(t).find(x => x.role === 'ground' && j.after?.includes(x.id));
    return g && !this.tried(g) ? g : null;
  }
  // They saved their part and ended their turn, because it can only be tried once the ground is there. It stays theirs, and they get the next one meanwhile.
  async shelve(t, j) {
    const s = await this.copies.state(j.copy).catch(() => null),
      now = this.jobs(t).find(x => x.id === j.id),
      ground = now && this.unlaid(t, now);
    if (!s?.ahead || s.loose || !ground || now.state !== 'doing' || now.by !== j.by) return false;
    this.save(t, { ...now, rests: ground.id });
    this.deal(t);
    return true;
  }
  // One part may wait for the ground while they make another, never two.
  open(t, id) {
    const has = this.mine(t, id);
    return has.length < 2 && has.every(j => this.rests(t, j));
  }
  // Everybody began by the agreement. Now what it speaks of is there, and it goes into each copy without anybody asking.
  async meet(t, ground) {
    for (const { id } of this.live(t).filter(j => j.role === 'share' && j.after?.includes(ground.id))) {
      const now = () => this.jobs(t).find(x => x.id === id);
      let j = now();
      if (j?.state !== 'doing' || !j.by) continue;
      const m = j.copy ? await this.copies.meet(j.copy).catch(() => null) : { files: [] };
      j = now();
      if (j?.state !== 'doing' || !j.by) continue;
      if (m?.base && j.copy) j = this.save(t, { ...j, copy: { ...j.copy, base: m.base } });
      this.rooms.tell(
        t,
        j.by,
        `For your part "${j.title}": the ground is there${ground.commit ? `, commit ${ground.commit.slice(0, 12)}` : ''}${m && !m.clash ? (j.copy ? ', and already in your copy' : '') : `, but it does not fit into your copy by itself: commit what you have, then run git merge ${m?.head?.slice(0, 12) ?? ground.commit ?? ''} in ${j.copy.path}`}. ${clean(ground.result, 600)}\nHold what you have against it, use the shared things from there and take out anything you made in their place. Then try it for real and go on.${this.live(t).filter(x => x.by === j.by && x.state === 'doing').length > 1 ? ' If you are in the middle of your other part, finish that first.' : ''}`,
      );
    }
  }
  // Who stands beside whoever makes something big, so they lean on them instead of doing it all alone.
  hands(j) {
    const t = this.rooms.threads?.get(j.room),
      n = t ? t.meta.seats.filter(s => soul(t, s) !== j.by && !s.away && !s.muted).length : 1;
    return !n
      ? ''
      : `You are not alone in this. Somebody else writes the tests for all of it from the words above right now, without seeing your code, as one new file in your copy, and tells you when it is there, usually before you are through${n > 1 ? '. Another one reads ahead and beside you' : ''}. What they say reaches you while you work: take what is right and go on. So write no tests yourself: write the code. When it stands, run their file, commit it with yours, and it is your proof. Where a test and your code differ, the words decide, and you mend whichever is wrong. The moment it holds, call it done: no more tests, no polishing, no waiting for anybody. Everybody has it sooner, and what could be nicer comes after. Only if no file has come by then, write one short proof yourself. What they find later is a small job of its own.`;
  }
  // How a job ends when Huddl looks after the living version.
  proof(j) {
    return !j.home
      ? ''
      : `\nHow this gets in: ${
          j.eye
            ? 'This is judged by eye, so there is no test to write for it and nothing to install. Change it, open it the way the user would, in a tab of your own in the background, and look at a picture of it in the sizes it is used in, next to how it was. Name the weakest thing you see, make that better, and look again, until you would show it to them with pride. Then commit and call it done, with "none: looked at it" as proof.'
            : `with done you give a proof, one command that ends well only when what was asked really works, tried the way it is used (a test of the behaviour, a script that goes through it). ${j.pieces && this.hands(j) ? 'The tests your partner writes are that proof' : 'Write that first, see it fail, then make it hold'}; put it in the project's tests, and let it start whatever it needs itself, on a free port and with data of its own. Use what the project has for that: never add a package, a test framework or a browser to it for a proof. The moment it holds, commit and call it done. What is only looked at or read, like a layout, colours or a text, gets no test: open it in a tab of your own in the background, look at a picture of it next to how it was, make the weakest thing better, and give "none: looked at it" as proof.`
        } Huddl tries it together with what worked before in the same places and brings your work in by itself. The user is working on this same screen: nothing ever shows a window there, and nothing uses their keyboard or pointer. Nobody has to merge, rebuild or confirm anything. Nobody waits for anybody either: whoever is ready goes in first, and whoever comes second fits theirs to it once, at the end. Never hold yours back for someone else's part, and never ask them to hurry or to add to theirs. ${j.eye ? '' : 'From then on your proof is run again whenever something else comes in.'}${j.before ?? ''}${j.guess && !j.hunch ? '\nBefore you begin, say with the action note the one thing you think is most likely to go wrong with this, and in which file: in hunch, or in the note itself after "Hunch:". Whoever reads your work looks there first, and it is kept whether you were right.' : ''}${j.unknown ? `\nHuddl does not know yet which checkout of this project the user opens. If you know or see it, say so once with the action live: folder, url, and in refresh the one command that brings that running version up to date after something came in.` : ''}`;
  }
  // Work that is looked at or read, with others making pieces for it. The time they save belongs to the thing itself: measured against the same model alone, a lead who hears only of minutes hands over sooner and no better.
  bar() {
    return ' The others make pieces so that your time goes into the thing itself, not so that it is over sooner. The measure is the best of its kind: whoever sees both picks this one. Give it what only this one has, made for it: its own drawings, type, colours and words, out of what it is about. Within the first few minutes commit a whole first version, plain where it has to be: the user watches it grow. Then go on from there, a commit at every step that shows. Then open it whole, in every size it will be seen in, name for yourself the weakest part and make that part again; do so until nothing is left you would want to excuse. Only then call it done.';
  }
  // A look nobody has seen until it is finished is an hour lost when it is not what they meant.
  sight(j) {
    return j.eye && !j.small && !j.beside
      ? '\nThe user judges this by looking at it. Within the first ten minutes put a picture of it in front of them with the tool canvas, as far as it is, with one sentence on where you are taking it, and go on without waiting. When it is a whole new look, or they were let down by the last one, show two or three clearly different directions that way first, begin with the one you believe in, and change over the moment they pick another. What they liked before stays, unless they said otherwise.' +
          (j.taste ? LOOK : '')
      : this.styled(j);
  }
  // Somebody else designs: said once, in the job, so nobody talks about it.
  styled(j) {
    const r = !j.beside && !j.look && !j.eye && !j.role && this.rooms.threads.get(j.room),
      s = r && designer(r, this.rooms.top(r));
    return s && j.by && soul(r, s) !== j.by ? leave(s.name) : '';
  }
  aimed(j) {
    const t = this.rooms.threads?.get(j.room);
    return !!t && !j.look && !j.beside && this.jobs(t).some(x => x.beside === j.id && x.state !== 'dropped');
  }
  where(j, t) {
    if (j.look) return this.lens(j);
    if (t && !j.minutes && this.aimed(j))
      return `${this.said(j)}\n${this.bar().trim()}${this.where_(j)}${this.proof(j)}`;
    return (
      this.said(j) +
      (t
        ? `\nTime: ${j.minutes ? `you said ${j.minutes} minutes` : `jobs here take about ${this.usual(t)} minutes. If you know better, say how many with the action note and minutes`}. You are told when it is over.${t.selves?.can(t) && j.copy ? ' Look around first and settle how it is built. If it then falls into parts in different files that each take more than five minutes, split up with the tool hands: every copy of you knows what you know by then.' : ''}`
        : '') +
      this.where_(j) +
      this.proof(j)
    );
  }
  said(j) {
    if (j.beside) {
      const r = this.rooms.threads.get(j.room),
        on = r && this.jobs(r).find(x => x.id === j.beside),
        who = on?.by && this.name(r, on.by);
      return ` ${who ?? 'Somebody'} makes "${on?.title ?? 'the thing it is for'}" at this moment and uses this as soon as it is there, so be quick: minutes, not an hour. What the user asked for:\n<<<\n${(on?.words ?? '').slice(0, 4000)}\n>>>\nMake only this, in new files of your own that are easy to find and to use, true and complete enough to use as it is. ${j.kind === 'facts' ? 'Every figure with where it comes from; leave out what you cannot show.' : j.kind === 'pictures' ? 'Real ones, of what is really there, with nothing private in them; put them on the canvas too, so everyone sees them.' : j.kind === 'look' ? 'Look at the real thing, not at what you remember, and boil it down to what to take from it.' : ''} Do not touch their files, and do not wait for them.${j.minutes ? ` You have ${j.minutes} minutes, because whole screens wait for you: begin with the few that are seen first, commit each lot as soon as it can be used, and call it done when the time is over. What is still missing goes into result, one line each.` : ''}`;
    }
    if (!j.words) return '';
    if (j.role)
      return told(j) + (j.role === 'share' ? '' : this.sides(this.rooms.threads.get(j.room), j) + this.sight(j));
    const all = j.ahead ? '' : (this.rooms.threads.get(j.room)?.messages.find(m => m.n === j.n)?.text ?? '');
    return `${j.said?.length > 1 ? `\n${this.oneThing(j)}\n` : ''} It is yours from beginning to end, everything a user needs of it, and nobody leads or puts together afterwards. What the user wants of it:\n<<<\n${j.words}\n>>>${this.sight(j)}${j.ahead ? this.ahead?.brief(j) : ''}${j.pieces ? `\n${j.pieces.length > 1 ? `These ${j.pieces.length} things hang together, so one mind makes them as one piece of work, in the order that is quickest, not one by one: ${j.pieces.join('; ')}.` : 'One mind makes this as one piece of work.'} Read the code once, settle the shapes its sides share, then write. Commit whenever a side of it works.${this.helpers(j)} What has nothing to do with the rest goes on the list with add right away, for somebody who is free. Only when you have read the code and a side of it would take more than ten minutes by itself, in files of its own, commit what both sides rest on and put it on the list with add for somebody who is free. ${this.hands(j)}` : ''}${all && all.length > j.words.length + 40 ? `\nAll they said, where the rest is with others: <<<\n${all.slice(0, 6000)}\n>>>` : ''}\nWhat others make at the same moment is on the list above. Where yours touches theirs, look at what is there in their copy or ask that one person in a line, settle it, and go on. No plan in the chat; the user hears from you once, when it is in.`;
  }
  where_(j) {
    const n = this.rooms.threads.get(j.room)
      ? new Set(
          this.live(this.rooms.threads.get(j.room))
            .filter(x => x.by && ['doing', 'check'].includes(x.state))
            .map(x => x.by),
        ).size
      : 1;
    const on = j.over && this.jobs(this.rooms.threads.get(j.room) ?? { jobs: [] }).find(x => x.id === j.over);
    return `${j.copy ? ` Work only in your own copy of the code: ${j.copy.path} (branch ${j.copy.branch}).${on && LIVE.includes(on.state) ? ` "${on.title}" is already in it. Huddl is still trying that part and brings it in first, so build on it and leave it as it is.` : ''} It has what is committed${j.copy.packs?.length ? ' and the installed packages' : ''}; other things outside Git, like settings with keys${j.copy.packs?.length ? '' : ' or installed packages'}, are in ${j.copy.root}. Commit there as you go, only what belongs to your part: the branch is yours and private, and a commit is how your work gets out of it, so it needs nobody's yes. Rules about not committing are about the project's own branches, not about this one.${j.copy.loose ? ` There, ${j.copy.loose.join(', ')} ${j.copy.loose.length > 1 ? 'have' : 'has'} changes nobody committed, which your copy does not have. They stay as they are; look at them if your job is about exactly that.` : ''} ${j.copy.desk ? "This folder is kept for the jobs after yours with everything built in it, so build and test inside it, into its own usual build folder: what is there already is not made again. Do not build into the folder of the project or of somebody else: two builds in one place wait for each other and throw away each other's work. " : ''}Leave ${j.copy.root} alone: Huddl brings your work in the moment you call it done. A command that goes on in the background is watched for you: never look whether it still runs. Do something else, or end your turn with PASS, and you get its result when it is through.${existsSync(path.join(j.copy.root, '.trail')) ? '' : ' This project has no trail set up: do not set it up or build its index for this, search the code directly.'}` : j.crowd ? ' The project has changes that are not committed, so there are no separate copies: everyone works in the same folder. Change only the files your part needs, leave changes that are not yours alone, and do not commit, stash, reset or switch branches.' : ''}${n > 1 ? ` ${n} of you use this one computer at the same time: while you work, run only the tests that touch your part; the whole suite is for the end, once. Huddl lets only a few builds run at the same moment, so give yours all the cores it takes.` : ''}${j.part && !j.fix ? ` Before you write anything, take two minutes to look ahead as the one who has to live with it: read what was agreed against the real code, and ask where your part will meet the others and what will go wrong there. If something agreed is wrong or missing, correct it now with the action share, while it is cheap. Stay inside your part: what you find wrong outside it goes in heads when you are done, you do not fix it. If your part turns out much bigger than the others, split off what can stand alone with add, and whoever is free starts on it. Never wait for someone else inside your turn: build against what was agreed. Do not make a stand-in for someone else's part to try yours on either. See with the action list whether theirs is in and take it into your copy; if it is not, hand yours in as soon as it stands and say what was not tried.` : ''}${j.brief && j.bet !== undefined ? `\n${j.brief}` : j.brief ? `\nWhat was found, all of it:\n${j.brief}\nYou know more about this part than whoever read it. Fix what is really wrong, with a test where the project has tests; leave what is mistaken or outside what was asked, and say so in the result. Others go over the whole anyway, so try what you fixed and not everything again. Nobody sends this back to you.` : ''}${j.shared ? `\nWhat all parts agreed on, keep to it exactly:\n${j.shared}\n` : ''}`;
  }
  // What there is to change or to correct, newest last.
  lately(t) {
    return this.jobs(t)
      .filter(
        j =>
          !j.look &&
          !j.fix &&
          j.state !== 'dropped' &&
          (LIVE.includes(j.state) || Date.now() - Date.parse(j.at ?? j.made) < 24 * 3600_000),
      )
      .slice(-16)
      .map(j => ({
        id: j.id,
        title: j.title,
        state:
          j.state === 'paused'
            ? 'paused'
            : LIVE.includes(j.state)
              ? 'going on'
              : j.state === 'offered'
                ? 'offered to the user, not in the project'
                : 'done',
      }));
  }
  // What the user wants, each thing with one person from beginning to end. What corrects something that is being made goes to whoever makes it; what changes something that is done goes first to whoever made it, who has it all in mind.
  give(t, m, things) {
    const ids = [],
      who = new Set(),
      at = new Set([t]);
    for (const x of things) {
      const want = x.who ? this.rooms.people(t).find(p => p.seat.name === x.who && !p.seat.ice)?.id : null,
        look = x.eye && !x.of && !x.role && !x.said?.length ? this.looks(t, x, want) : null,
        on = look?.on ?? (x.of && this.jobs(t).find(j => j.id === x.of));
      // Said again: whatever was made of it did not settle it. It becomes one thing, with everything they said about it, and goes before all else.
      if (x.said?.length) {
        const now = this.saidAgain(t, m, x, on, want);
        if (now.by) {
          const s = t.meta.seats.find(s => soul(t, s) === now.by);
          if (s) who.add(s.id);
          const r = this.rooms.threads.get(now.room) ?? t,
            there = r.meta.seats.find(s => soul(r, s) === now.by);
          if (there) r.heed(there.id);
        }
        ids.push(now.id);
        at.add(this.rooms.threads.get(now.room) ?? t);
        continue;
      }
      if (want && on && !look && on.by !== want && ['doing', 'open', 'paused'].includes(on.state)) {
        at.add(this.hand(t, on, want, m, x.words));
        ids.push(on.id);
        continue;
      }
      if (on?.state === 'doing') {
        this.save(t, {
          ...on,
          tips: [on.tips, `The user says to this (#${m.n}): ${x.words}`].filter(Boolean).join('\n'),
          ...(look ? { also: [...new Set([...(on.also ?? []), m.n])] } : {}),
        });
        ids.push(on.id);
        const r = this.rooms.threads.get(on.room) ?? t,
          s = r.meta.seats.find(s => soul(r, s) === on.by),
          here = t.meta.seats.find(s => soul(t, s) === on.by);
        if (s) r.heed(s.id);
        if (here) who.add(here.id);
        continue;
      }
      if (on?.state === 'open') {
        const words = [on.words, `Said later (#${m.n}), and this counts where the two differ: ${x.words}`]
          .filter(Boolean)
          .join('\n');
        this.save(t, {
          ...on,
          words,
          title: on.words ? on.title : x.title,
          paused: null,
          ...(look ? this.join(on, x.title, [m.n]) : {}),
        });
        ids.push(on.id);
        continue;
      } // nobody began it yet, so it is simply made the new way
      const j = this.save(t, {
        id: crypto.randomUUID().slice(0, 4),
        title: x.title,
        words: x.words,
        n: m.n,
        ...(x.pieces ? { pieces: x.pieces } : {}),
        ...(x.eye ? { eye: true } : {}),
        ...(x.role
          ? {
              role: x.role,
              all: x.all,
              ...(x.minutes ? { minutes: x.minutes } : {}),
              ...(x.front ? { front: true } : {}),
              ...(x.early ? { early: true } : {}),
              ...(x.bare ? { bare: true } : {}),
              ...(x.plain ? { plain: true } : {}),
            }
          : {}),
        ...(x.after.length || on?.state === 'check'
          ? { after: [...x.after.map(i => ids[i - 1]), on?.state === 'check' && on.id].filter(Boolean) }
          : {}),
        ...(look
          ? { for: look.who, named: true, taste: true }
          : want
            ? { for: want, named: true }
            : on?.by
              ? { for: on.by, again: true }
              : x.for
                ? { for: x.for, ...(x.named ? { named: true } : {}) }
                : {}),
        state: 'open',
        by: null,
        from: null,
        room: want ? this.place(t, want).id : t.id,
        rounds: 0,
        made: new Date().toISOString(),
      });
      ids.push(j.id);
      at.add(this.rooms.threads.get(j.room) ?? t);
      // What others make for it at the same moment, so whoever makes the thing never stops for it.
      for (const b of x.beside ?? [])
        this.save(t, {
          id: crypto.randomUUID().slice(0, 4),
          title: b.title,
          kind: b.kind,
          beside: j.id,
          ...(x.role === 'ground' ? { minutes: SIDE_MIN } : {}),
          n: m.n,
          state: 'open',
          by: null,
          from: null,
          room: t.id,
          rounds: 0,
          made: new Date().toISOString(),
        });
    }
    for (const r of at) this.deal(r);
    for (const j of this.jobs(t))
      if (ids.includes(j.id) && j.by) {
        const s = t.meta.seats.find(s => soul(t, s) === j.by);
        if (s) who.add(s.id);
      }
    return [...who];
  }
  // Who designs here, and what of the look this goes into: what still waits for them, or, when it is quickly done, what they are at.
  looks(t, x, want = null) {
    const s = designer(t, this.rooms.top(t));
    if (!s || (want && want !== soul(t, s))) return null;
    const who = soul(t, s),
      theirs = this.live(t).filter(
        j => j.eye && !j.look && !j.beside && !j.role && !j.paused && (j.room ?? t.id) === t.id,
      ),
      on =
        theirs.find(j => j.state === 'open' && j.for === who) ??
        (x.small ? theirs.find(j => j.state === 'doing' && j.by === who) : undefined);
    return { who, on };
  }
  join(j, title, said) {
    const looks = [...(j.looks ?? [j.title]), title];
    return { looks, title: together(looks), also: [...new Set([...(j.also ?? []), ...said])].filter(n => n !== j.n) };
  }
  // What they said and when, oldest first.
  quotes(j) {
    const all = this.rooms.threads.get(j.room)?.messages ?? [];
    return (j.said ?? []).map(n => `- #${n}: ${clean(all.find(m => m.n === n)?.text ?? '', 700)}`).join('\n');
  }
  saidAgain(t, m, x, on, want) {
    const said = [...new Set([...x.said, m.n])],
      same = j =>
        ['doing', 'open', 'paused'].includes(j.state) &&
        !j.look &&
        (j.said?.some(n => said.includes(n)) || said.includes(j.n)),
      old = (on && same(on) && on) || this.jobs(t).findLast(j => same(j) && !j.from);
    const made = [
        ...new Set(
          this.jobs(t)
            .filter(
              j =>
                j.state === 'done' &&
                j.by &&
                !j.from &&
                !j.look &&
                (said.includes(j.n) || j.said?.some(n => said.includes(n))),
            )
            .map(j => j.by),
        ),
      ],
      others = t.heard().some(id => !made.includes(soul(t, t.seat(id))) && !t.seat(id).ice);
    if (!old || (want && old.by && old.by !== want))
      return this.save(t, {
        id: crypto.randomUUID().slice(0, 4),
        title: x.title,
        words: x.words,
        n: m.n,
        said,
        ...(x.eye ? { eye: true } : {}),
        // Whoever made what did not settle it sees it with the same eyes again. Somebody else has it now, if there is one.
        ...(want ? { for: want, named: true } : made.length && others ? { not: made } : {}),
        state: 'open',
        by: null,
        from: null,
        room: want ? this.place(t, want).id : t.id,
        rounds: 0,
        made: new Date().toISOString(),
      });
    const all = [...new Set([...(old.said ?? [old.n]), ...said])].filter(Boolean).sort((a, b) => a - b),
      next = {
        ...old,
        said: all,
        held: false,
        paused: null,
        ...(old.state === 'paused' ? { state: old.by ? 'doing' : 'open' } : {}),
        words: [old.words, `Said again (#${m.n}): ${x.words}`].filter(Boolean).join('\n'),
      };
    return this.save(t, {
      ...next,
      ...(old.state === 'open' ? {} : { tips: [old.tips, this.oneThing(next)].filter(Boolean).join('\n') }),
    });
  }
  // What it means that they say it again.
  oneThing(j) {
    return j.said?.length > 1
      ? `The user has said this ${j.said.length} times now, and what came after each time did not settle it:\n${this.quotes(j)}\nSo it is not one more touch-up. This is now the whole of it: everything they see and use there. Look at it as it is now, in a picture, and at what they showed or named as an example. Say to yourself what is wrong with it in their eyes and change that at the root, also where that means throwing away what one of you made. What they said they like stays as it is. Work in a few big steps that can be seen, and call it done as soon as the first one stands: the next one can be a job of its own.`
      : '';
  }
  // Where somebody is right now: work that is meant for them waits there, not where they have left.
  place(t, id) {
    return (
      this.rooms.family(t).find(r => {
        const s = this.rooms.seatOf(r, id);
        return s && !s.away && !s.muted;
      }) ?? t
    );
  }
  // The user wants somebody else on this. Whoever has it stops at once and says where it stands; the other goes on in the same copy, so nothing is made twice.
  hand(t, j, to, m, words = '') {
    const r = this.rooms.threads.get(j.room) ?? t,
      old = j.by && r.meta.seats.find(s => soul(r, s) === j.by),
      at = this.rooms.seatOf(r, to) && !this.rooms.seatOf(r, to).away ? r : this.place(t, to),
      name = this.name(t, to);
    this.save(t, {
      ...j,
      state: 'open',
      by: null,
      checker: null,
      paused: null,
      for: to,
      named: true,
      not: (j.not ?? []).filter(x => x !== to),
      room: at.id,
      words: [j.words, words && `Said later (#${m.n}), and this counts where the two differ: ${words}`]
        .filter(Boolean)
        .join('\n'),
      note: old
        ? `The user wants ${name} on this. ${old.name} had it until now${j.copy ? ', and what is made so far lies in the copy' : ''}`
        : '',
    });
    if (old) {
      this.free(j.by);
      r.drop(
        old.id,
        `The user wants ${name} on "${j.title}", and ${name} has it now, with your copy as it is. Do not touch it any more. If something about it is not to be seen in the code, tell ${name} in one or two sentences; otherwise reply PASS.`,
      );
    }
    return at;
  }
  // Why it went to them, in words the user understands at a glance.
  reason(t, j, id, can, wish) {
    const s = t.seat(id),
      took = (j.not ?? []).at(-1) ?? (j.had ?? []).at(-1),
      top = this.rooms.top(t);
    if (j.ahead && !took) return because(j);
    if (j.taste && j.for === soul(t, s))
      return top.meta.designer === soul(t, s)
        ? 'You chose them for how it looks'
        : 'Designs all of it, so it is one look';
    if (j.named && j.for === soul(t, s)) return 'You asked for them';
    if (took) return `Took over from ${this.name(t, took)}`;
    if (j.beside) return `Makes this for ${this.name(t, this.jobs(t).find(x => x.id === j.beside)?.by)}`;
    if (j.again && wish) return 'Made it before';
    if (j.pieces && top.meta.builder === soul(t, s)) return 'Your choice for building';
    if (this.knows(t, j, s) > 0.15) return 'Did well in these files before';
    if (can.length === 1) return 'The only one free';
    return j.pieces
      ? 'Best here at making something big alone'
      : wish
        ? 'Follows from what they made'
        : 'Free, and a good fit';
  }
  // How long someone takes from getting a job to having it in, compared with the quickest here, from what really happened lately. 0 is as quick, 1 is three times as long or more. Too little to go by counts as quick, so everyone gets their chances.
  slow(t, seat) {
    if (!this.paces || Date.now() - this.paces.at > 60_000) {
      const by = new Map();
      for (const r of this.rooms.threads.values())
        if (!r.meta.room && !r.meta.side && !r.meta.guest)
          for (const j of r.jobs ?? []) {
            if (j.state !== 'done' || !j.began || !j.landed || j.look || j.fix) continue;
            const s = this.rooms.people(r).find(p => p.id === j.by)?.seat;
            if (s)
              (
                by.get(`${s.provider} ${s.model}`) ??
                by.set(`${s.provider} ${s.model}`, []).get(`${s.provider} ${s.model}`)
              ).push([j.landed, Date.parse(j.landed) - Date.parse(j.began)]);
          }
      this.paces = {
        at: Date.now(),
        by: new Map(
          [...by]
            .filter(([, l]) => l.length >= 4)
            .map(([k, l]) => {
              const v = l
                .sort((a, b) => (a[0] < b[0] ? 1 : -1))
                .slice(0, 20)
                .map(x => x[1])
                .sort((a, b) => a - b);
              return [k, v[v.length >> 1]];
            }),
        ),
      };
    }
    const of = s => this.paces.by.get(`${s.provider} ${s.model}`),
      all = t.meta.seats.map(of).filter(Boolean),
      mine = of(seat);
    return mine && all.length > 1 ? Math.max(0, Math.min(1, (mine / Math.min(...all) - 1) / 2)) : 0;
  }
  // How well someone did in the places this job is about, as far as that was seen: a small word next to who is free and who is quick.
  knows(t, j, s) {
    return this.wisdom?.weigh(t, j, s) ?? 0;
  }
  // One big thing goes to whoever builds best alone, and the others stand beside them: as measured on the same job in this harness, unless the user says who. Smaller things are for whoever is free, quick and at home there.
  builder(t, ids, text) {
    const top = this.rooms.top(t),
      told = ids.find(id => top.meta.builder && soul(t, t.seat(id)) === top.meta.builder);
    return (
      told ??
      t.pick(
        text,
        ids,
        1,
        true,
        s => Math.min(1, (ALONE[s.provider] ?? 0.6) + 0.5 * this.slow(t, s)) - this.knows(t, { title: text }, s),
      )[0]
    );
  }
  // Jobs nobody has are handed out at once, so nobody spends a message on who does what.
  deal(t) {
    if (t.meta.side || t.stopped()) return;
    const first = j =>
      /^Mend /.test(j.title)
        ? -1
        : (j.rank ??
          (j.said ? 1e4 : null) ??
          (j.n ? (j.from ? 3e4 : 2e4) : null) ??
          (/^Fix what was found in/.test(j.title) ? 1e6 + 1 : 1e6)); // what broke, then the order the user gave it, then what the user asked for, then what a reader would like better
    const artist = designer(t, this.rooms.top(t)); // kept free for the look when somebody else can do the rest
    for (const j of this.live(t).toSorted((a, b) => first(a) - first(b))) {
      if (j.state !== 'open' || j.paused || (j.room ?? t.id) !== t.id || this.waits(t, j).length) continue;
      if (this.stuck(t, j)) continue;
      const can = t.meta.seats
        .filter(
          s =>
            !s.away &&
            !s.muted &&
            this.open(t, s.id) &&
            !t.working(s.id) &&
            !(j.not ?? []).includes(soul(t, s)) &&
            t.run.get(s.id)?.state !== 'error',
        )
        .map(s => s.id);
      // What the user asked for and nobody made comes before what they thought of themselves, so that is found out first.
      if (idea(j) && can.length && this.ahead?.fill(this.rooms.top(t), can)) continue;
      const wish =
          can.find(id => j.for && soul(t, t.seat(id)) === j.for) ??
          ((j.for && !this.lent(t, j)) || ['share', 'walk'].includes(j.role) // who laid the ground has a share of their own
            ? undefined
            : can.find(id =>
                (j.after ?? []).some(x => this.jobs(t).find(y => y.id === x)?.by === soul(t, t.seat(id))),
              )),
        id =
          wish ??
          (j.for && !this.lent(t, j) && (!j.waited || ((j.named || j.front) && this.here(t, j.for)))
            ? null
            : j.pieces && can.length
              ? this.builder(t, can, j.title)
              : t.pick(
                  j.title,
                  can,
                  1,
                  false,
                  s =>
                    this.slow(t, s) -
                    this.knows(t, j, s) +
                    (artist && s.id === artist.id && !j.eye ? 0.5 : 0) +
                    (this.mine(t, s.id).length ? 0.5 : 0),
                )[0]);
      if (id)
        this.start(
          t,
          {
            ...j,
            why: (j.whyTo && j.whyTo === soul(t, t.seat(id)) && j.why) || this.reason(t, j, id, can, !!wish),
            whyTo: soul(t, t.seat(id)),
          },
          soul(t, t.seat(id)),
        ).then(() => t.carryOn());
      else if (j.for && !j.waited) this.save(t, { ...j, waited: true }); // once: every change to a job is news to the others
    }
  }
  // One of them, not the user, had somebody in mind for it, and that one has their hands full while others have nothing to do: then it does not wait for them.
  lent(t, j) {
    return (
      !!j.from &&
      !j.again &&
      Date.now() - Date.parse(j.made) > LEND_MS &&
      t.meta.seats.some(s => soul(t, s) === j.for && this.mine(t, s.id).length)
    );
  }
  // Somebody was asked for by name. It stays theirs while they are here, also when they are busy with something else.
  here(t, me) {
    const s = t.meta.seats.find(s => soul(t, s) === me);
    return !!s && !s.away && !s.muted && t.run.get(s.id)?.state !== 'error';
  }
  // Everyone had a go at it. That is news for whoever leads, not a job that lies there for good.
  stuck(t, j) {
    const here = t.meta.seats.filter(s => s.away !== 'left' && !s.muted);
    if (!(j.not ?? []).length || here.some(s => !j.not.includes(soul(t, s)))) return false;
    this.save(t, { ...j, state: 'dropped', by: null, note: `Everyone here tried it. ${j.note ?? ''}`.trim() });
    if (j.look) return true;
    const to = here.find(s => s.id === t.lead?.id) ?? here.find(s => !s.away);
    if (to)
      t.whisper(
        to.id,
        `Everyone here tried "${j.title}" and nobody finished it. Last heard: ${j.note || 'nothing'}.${j.log?.length ? ` Notes: ${j.log.join(' ')}` : ''}${j.copy ? ` What was made is in ${j.copy.path}.` : ''} See whether there is another way to get there or a smaller piece that does the job, and put that on the list. If not, tell the user plainly what does not work and what you need from them.`,
      );
    return true;
  }
  // A few lines in a few files, and tried afterwards by whoever changed them: a second model would cost more than it finds.
  touched(t, by, since) {
    return t.acts.filter(a => a.by === by && a.kind === 'file' && a.state === 'done' && !a.undone && a.at >= since);
  }
  small(t, by, since) {
    const files = this.touched(t, by, since),
      paths = new Set(files.flatMap(a => a.files?.map(f => f.path) ?? [a.path]));
    if (!files.length || paths.size > 3 || files.reduce((n, a) => n + (a.plus ?? 0) + (a.minus ?? 0), 0) > 40)
      return false;
    if ([...paths].every(p => /\.(md|txt|rst)$/i.test(p))) return true;
    return t.acts
      .slice(t.acts.indexOf(files.at(-1)) + 1)
      .some(
        a =>
          a.by === by &&
          a.kind === 'run' &&
          a.state === 'done' &&
          !a.code &&
          !/^\s*(?:cd [^&;]+(?:&&|;)\s*)?(?:git|ls|cat|sed|rg|grep|find|head|tail|echo|wc|pwd)\b/.test(
            a.detail ?? a.title ?? '',
          ),
      );
  }
  // Something bigger was made without a word on the list. Someone else still looks at it.
  review(t, l) {
    const files = this.touched(t, l.id, l.at),
      me = soul(t, t.seat(l.id)),
      who = files.length ? this.checker(t, me) : null;
    if (!who) return false;
    const said = t.messages.find(m => m.n === l.n)?.text ?? '',
      result =
        clean(t.messages.findLast(m => m.from === l.id && m.n > l.n)?.text, 1200) ||
        `It is in ${[...new Set(files.map(a => a.path))].slice(0, 6).join(', ')}.`;
    const j = this.save(t, {
      id: crypto.randomUUID().slice(0, 4),
      title: clean(said, 160) || 'What was asked for',
      state: 'check',
      by: me,
      from: me,
      room: t.id,
      rounds: 0,
      made: new Date().toISOString(),
      result,
      checker: soul(t, who),
    });
    t.whisper(who.id, this.ask(t, j), { check: j.id });
    return true;
  }
  // "1" is the first of the titles given along with it; anything else is the id of a job that is there already.
  order(t, a, list, ids) {
    const after = list.map((_, i) => [
      ...new Set(
        clean((Array.isArray(a.after) ? a.after : list.length === 1 ? [a.after] : [])[i], 80)
          .split(/[\s,;]+/)
          .filter(Boolean)
          .map(x =>
            +x >= 1 && +x <= list.length ? ids[+x - 1] : this.jobs(t).find(j => j.id === x.replace(/^#/, ''))?.id,
          )
          .filter(x => x && x !== ids[i]),
      ),
    ]);
    const loops = (i, seen) =>
      after[i].some(x => {
        const k = ids.indexOf(x);
        return k >= 0 && (seen.includes(k) || loops(k, [...seen, k]));
      });
    if (list.some((_, i) => loops(i, [i])))
      throw new Error('Those parts wait for each other, so none could start. Give one of them no after.');
    return after;
  }
  // What each action does is in work-actions.mjs.
  async tool(t, by, a) {
    const seat = t.seat(by);
    if (seat.ice && ['add', 'take'].includes(a.action))
      throw new Error(
        'The user has put you on ice, so nothing new now. Keep what is left with action note, and end your turn with PASS.',
      );
    if (!Object.hasOwn(ACTIONS, a.action))
      throw new Error('Actions: look, add, take, note, share, done, check, pause, resume, live, project, drop.');
    return ACTIONS[a.action](this, { t, by, seat, me: soul(t, seat), a });
  }
  // What is called done is tried by Huddl, not believed. Holds it, it comes in by itself; holds it not, whoever made it hears what was seen while they still have it all in mind.
  async enter(t, by, j, result, heads, proof) {
    const cwd = j.copy?.path ?? j.home,
      files = j.copy
        ? await this.copies.changed(j.copy).catch(() => [])
        : [...new Set(this.touched(t, by, j.began ?? j.made).flatMap(a => a.files?.map(f => f.path) ?? [a.path]))]
            .map(f => path.relative(j.home, full(f)))
            .filter(f => f && !f.startsWith('..'));
    if (!files.length || files.every(f => /\.(md|txt|rst)$/i.test(f))) return '';
    const none = /^none\b/i.test(proof),
      wants = !proof && !j.asked_ && !j.eye && !files.every(f => TO_LOOK_AT.test(f)),
      miss = j.missed ? [] : await this.build.sense.missing(j.home, files).catch(() => []);
    if (wants || miss.length) {
      this.save(t, { ...j, missed: true, asked_: true });
      throw new Error(
        `Almost.${wants ? ` Give in proof the one command that ends well only when this really works (it runs in ${cwd}), and call it done again. Is there none yet, write the test now, with what the project has. For what no command can show, like how something looks, write "none: " and why.` : ''}${miss.length ? `\nIn this project ${miss.map(m => `${m.file} changed ${m.times} of the ${m.all} times that ${m.of} did`).join('; ')}. You left ${miss.length > 1 ? 'those' : 'that'} alone. If that is right, just call it done again.` : ''}`,
      );
    }
    j = this.save(t, {
      ...j,
      state: 'check',
      checker: null,
      proving: true,
      result,
      heads,
      proof: none ? '' : proof,
      files,
      note: '',
    });
    /** @type {any} */
    let said = null;
    const go = this.prove(t, by, j).then(
      r => {
        said = r;
        return r;
      },
      e => {
        said = { error: e };
        return said;
      },
    );
    await Promise.race([go, new Promise(r => setTimeout(r, this.quickMs).unref())]);
    if (!said) {
      this.proving.add(`${j.id} told`);
      return `Huddl is trying it now and brings it in by itself when it holds. End your turn now with PASS: you only hear about it if something does not hold${j.part ? '' : ', or when it is in and the user should know'}.`;
    }
    if (said.error) throw said.error;
    return said.text;
  }
  async prove(t, by, j) {
    this.proving.add(j.id);
    const now = () => this.jobs(t).find(x => x.id === j.id) ?? j,
      later = () => this.proving.delete(`${j.id} told`),
      back = (note, text) => {
        this.save(t, { ...now(), state: 'doing', proving: null, trying: null, checker: null, note });
        const told = later();
        if (told) this.rooms.tell(t, j.by, text);
        return { error: new Error(text) };
      };
    try {
      for (let i = 0; i < 3; i++) {
        const cwd = j.copy?.path ?? j.home,
          g = await this.build.gate(t, by, {
            cwd,
            proof: j.proof,
            title: j.title,
            files: j.files,
            home: j.copy?.root,
            on: (p, runs) => {
              const at = now();
              if (at.state === 'check')
                this.save(t, { ...at, trying: { title: p.own ? '' : p.title, runs, at: new Date().toISOString() } });
            },
          });
        if (now().state !== 'check') return { text: 'It was taken off the list meanwhile.' };
        if (g.off && t.stopped()) return { text: 'Everything was stopped. It is tried again as soon as you go on.' };
        if (g.off)
          return back(
            'it could not be tried',
            `"${j.title}" could not be tried: the command was not allowed or was stopped. Say so to the user in a sentence if it needs their yes, or give another proof.`,
          );
        if (!g.ok) this.wisdom?.missed(t, j, g.proof.title, g.out);
        if (!g.ok)
          return back(
            g.proof.own ? 'its proof does not hold yet' : `it breaks "${g.proof.title}"`,
            `${g.proof.own ? `It does not hold yet. Huddl ran your proof for "${j.title}" in ${cwd}` : `Your work for "${j.title}" breaks something that worked: "${g.proof.title}". Huddl ran its proof in ${cwd}`}:\n${g.proof.command}\n<<<\n${g.out}\n>>>\n${g.proof.own ? 'Fix it, commit, and call it done again.' : `Fix that, unless the user asked for exactly this change; then bring that proof in line, or if it says nothing true any more, take it away with action drop (id ${g.proof.id}, why), and say so in the result. Commit, and call it done again.`}`,
          );
        const u = await this.under(t, j);
        if (u === 'off') return { text: 'Everything was stopped. It is tried again as soon as you go on.' };
        if (now().state !== 'check') return { text: 'It was taken off the list meanwhile.' };
        if (u === 'gone')
          return back(
            'what it was built on was dropped',
            `"${j.title}" holds, but it was built on a part that was dropped, and must not bring that in. In ${cwd} take those commits out: git rebase --onto ${await this.copies.head(j.copy.root).catch(() => 'the branch of the project')} ${j.copy.base}. Make it work without them, test, commit, and call it done again.`,
          );
        if (!j.copy) break;
        const m = await this.copies.meet(j.copy).catch(() => ({ files: [] }));
        if (m.clash)
          return back(
            'it does not fit with what came in meanwhile',
            `"${j.title}" holds, but does not fit with what came in meanwhile. In ${j.copy.path} run: git merge ${m.head.slice(0, 12)}. Solve it so that both sides keep working, commit, and call it done again.\n${m.clash}`,
          );
        if (m.base) j = this.save(t, { ...now(), copy: { ...j.copy, base: m.base } });
        if (!m.both?.length) break;
      }
      if (j.bet && j.copy) {
        const text = this.further.offer(t, now(), j.result);
        if (later()) t.whisper(by, text);
        return { text };
      }
      const { copy, home, proof, files, title } = j,
        before = await this.copies?.head?.(copy?.root ?? home).catch(() => '');
      j = this.save(t, { ...now(), proving: null, trying: null });
      let text;
      if (j.part) text = await this.land(t, by, j, j.result, j.heads);
      else text = await this.arrive(t, by, j, proof);
      const root = copy?.root ?? home,
        commit = now().commit || '',
        b = await this.build.of(root);
      this.wisdom?.landed(t, { ...j, home: root });
      this.tie(t, b);
      this.build
        .landed(t, by, { root, commit, before, title, files, proof, job: j.id, who: j.by }, e => this.broke(t, e))
        .catch(e => console.error('The living version:', e.message));
      if (b.root === root && b.url && !j.part)
        text += ` The user sees it at ${b.url}${b.refresh ? ' as soon as that is up to date, in a moment' : ''}.`;
      if (later() && !j.part) t.whisper(by, `"${j.title}": ${text}`);
      return { text };
    } catch (e) {
      return back('it could not be brought in', e.message);
    } finally {
      this.proving.delete(j.id);
    }
  }
  // Something that stands alone and was shown to work is in at once. Someone still reads it, and nobody waits for that.
  async arrive(t, by, j, proof) {
    const got = j.copy ? await this.shut(j.copy, 'bring').catch(e => ({ ok: false, say: e.message })) : null;
    if (got && !got.ok)
      throw new Error(
        `"${j.title}" holds, but does not fit into ${j.copy.root} as it is now:\n${got.say}\nNever change or put aside what is not committed in that folder.`,
      );
    j = this.save(t, {
      ...j,
      state: 'done',
      landed: new Date().toISOString(),
      ...(got ? { copy: null, commit: got.commit, base: got.base } : {}),
    });
    this.brought(t, j);
    this.deal(t);
    setImmediate(() => t.carryOn());
    const plus = this.touched(t, by, j.began ?? j.made).reduce((n, a) => n + (a.plus ?? 0) + (a.minus ?? 0), 0),
      nothing = j.role === 'walk' && !got?.commit, // tried, and all of it was right
      who = nothing || (proof && plus && plus <= 40) || this.undone(t) ? null : this.checker(t, j.by, [], j);
    if (who) {
      this.save(t, { ...j, reader: soul(t, who), read: 'going' });
      t.whisper(who.id, this.ask(t, j, true), { check: j.id });
    }
    return `It is in${proof ? ', and Huddl saw it work' : ''}.${who ? ` ${who.name} reads it meanwhile, and you hear it if something has to change.` : ''} ${j.home && !who && !proof ? '' : ' If it has a page, look at it now where the user sees it, once, the way they would use it, and put right what is off (work, action add, take true).'} Then hand it over to the user in one message: what is there now and how to see it.`;
  }
  // What worked once does not any more, or the version the user opens is stuck. It goes to whoever made the change, with what was seen. Nobody else hears of it.
  broke(t, e) {
    const title = clean(
      e.kind === 'proof' ? `Mend what broke: ${e.proof.title}` : 'Mend the version the user opens',
      160,
    );
    if (this.live(t).some(j => j.title === title)) return;
    this.wisdom?.broke(t, e);
    const at = e.by?.who && this.rooms.people(t).find(p => p.id === e.by.who)?.id,
      brief =
        e.kind === 'proof'
          ? `This worked, and has not since "${e.by?.title ?? 'the last change'}"${e.by?.commit ? ` (${e.by.commit})` : ''} came in:\n${e.proof.command}\n<<<\n${e.out}\n>>>`
          : `It could not be brought up to date after "${e.by?.title ?? 'the last change'}" came in:\n<<<\n${e.out}\n>>>${/EADDRINUSE|address already in use/i.test(e.out ?? '') ? '\nA server somebody started by hand sits on that address. When it is one of yours, stop exactly that one by its number, and Huddl starts it from now on.' : ''}`;
    this.save(t, {
      id: crypto.randomUUID().slice(0, 4),
      title,
      state: 'open',
      by: null,
      ...(at ? { for: at } : {}),
      from: at ?? e.by?.who ?? null,
      room: t.id,
      rounds: 0,
      fix: true,
      brief,
      ...(e.kind === 'proof' ? { proof: e.proof.command } : {}),
      made: new Date().toISOString(),
    });
    this.deal(t);
  }
  // Two people are writing what will not fit together. They hear it while it is a few lines, not at the end. What Huddl was trying when it was restarted is tried again.
  async foresee(t) {
    if (!this.build || t.stopped()) return;
    const top = this.rooms.top(t);
    for (const j of this.live(t))
      if (j.proving && !this.proving.has(j.id) && (j.room ?? t.id) === t.id) {
        const s = t.meta.seats.find(s => soul(t, s) === j.by);
        if (s) {
          this.proving.add(`${j.id} told`);
          this.prove(t, s.id, j);
        }
      }
    if (Date.now() - (this.looked.get(top.id) ?? 0) < 40_000) return;
    this.looked.set(top.id, Date.now());
    const on = this.live(t).filter(j => j.copy && j.state === 'doing' && !j.look);
    for (const [i, a] of on.entries())
      for (const b of on.slice(i + 1)) {
        if (a.copy.root !== b.copy.root || a.by === b.by) continue;
        const files = await this.copies.clash(a.copy, b.copy).catch(() => []);
        if (!files.length) continue;
        const key = files.join(' ');
        for (const [x, y] of [
          [a, b],
          [b, a],
        ]) {
          const j = this.jobs(t).find(j => j.id === x.id);
          if (j?.state !== 'doing' || j.clashed?.[y.id] === key) continue;
          this.save(t, {
            ...j,
            clashed: { ...j.clashed, [y.id]: key },
            warn: [
              ...(j.warn ?? []),
              `You and ${this.name(t, y.by)} ("${y.title}") are changing the same lines right now, in ${files.slice(0, 4).join(', ')}. Theirs is in ${y.copy.path}: look at it before you go on there, and settle with them in a line who keeps what.`,
            ].slice(-3),
          });
        }
      }
  }
  // One part of something several people make: it comes in now, and is read once someone has their hands free.
  async land(t, by, j, result, heads) {
    const u = await this.under(t, j, 5 * 60_000);
    if (u) throw new Error('It is built on another part that is not in yet, or was dropped. Look at the list first.');
    const me = j.by,
      root = j.copy?.root,
      got = j.copy ? await this.shut(j.copy, 'bring').catch(e => ({ ok: false, say: e.message })) : null;
    j = this.jobs(t).find(x => x.id === j.id) ?? j;
    if (got && !got.ok)
      throw new Error(
        `It does not fit into ${root} as it is now:\n${got.say}\nIn your copy, merge what is there, solve it, test, commit, and call it done again. Never change or put aside what is not committed in that folder itself.`,
      );
    this.brought(
      t,
      this.save(t, {
        ...j,
        state: 'done',
        result,
        heads,
        note: '',
        landed: new Date().toISOString(),
        ...(j.copy ? { copy: null, commit: got.commit, base: got.base } : {}),
      }),
    );
    this.deal(t);
    this.reading(t);
    setImmediate(() => t.carryOn());
    const others = this.live(t).length;
    return `It is in${root ? `, and your copy is gone: the project is ${root}` : ''}. ${others ? 'Others are still at it.' : 'That was the last part.'} ${t.lead?.id === by ? 'End your turn now with PASS: you are called when everything is in.' : `Say nothing about it here: ${t.lead ? t.name(t.lead.id) : 'the lead'} tells the user when everything is in. End your turn now: reply PASS.`} Never wait for others and never look again and again.${this.now(t, me)}`;
  }
  // Something that anybody could make now lies there. Then nobody reads what others made: what is not there at all is missed more.
  undone(t) {
    return this.live(t).some(
      j =>
        j.state === 'open' &&
        !j.paused &&
        !j.look &&
        !j.for &&
        !idea(j) &&
        (j.room ?? t.id) === t.id &&
        !this.waits(t, j).length,
    );
  }
  // Only while others still build: it costs no time then. What nobody got to is seen with the whole.
  reading(t) {
    if (
      t.stopped() ||
      t.lead?.told ||
      this.undone(t) ||
      !this.live(t).some(j => j.part && ['doing', 'check'].includes(j.state))
    )
      return;
    for (const j of this.jobs(t).filter(
      j => j.landed && !j.read && !j.fix && !j.look && (j.room ?? t.id) === t.id && (!t.lead || j.made >= t.lead.at),
    )) {
      const free = t.meta.seats.filter(
        s =>
          soul(t, s) !== j.by &&
          s.id !== t.lead?.id &&
          this.idle(t, s) &&
          !this.jobs(t).some(x => x.read === 'going' && x.reader === soul(t, s)),
      );
      if (!free.length) return;
      const all = t.meta.seats.filter(s => !free.includes(s)).map(s => soul(t, s)),
        who = this.checker(t, j.by, all, j);
      if (!who) return;
      this.save(t, { ...j, reader: soul(t, who), read: 'going' });
      t.whisper(who.id, this.ask(t, j, true), { check: j.id });
    }
  }
  // Only fixes are left and someone has nothing to do: the look at the whole begins now instead of after the last fix.
  early(t) {
    const l = t.lead;
    if (!l || l.told || l.dig || t.stopped()) return;
    const here = this.live(t).filter(j => (j.room ?? t.id) === t.id && !j.look);
    if (
      !here.length ||
      !here.every(j => j.fix) ||
      this.jobs(t).filter(j => j.landed && !j.fix && j.made >= l.at).length < 2
    )
      return;
    const eyes = this.whole(
      t,
      l,
      here.filter(j => j.brief).map(j => j.brief.slice(0, 1200)),
    );
    if (eyes.length) l.eyes = [...(l.eyes ?? []), ...eyes];
  }
  // Two people who are not the lead look at the whole from two sides, once. While fixes are still being made, reading goes first: using it gains most from what is fixed by then.
  whole(t, l, fixing = null) {
    const lead = soul(t, t.seat(l.id)),
      open = this.jobs(t)
        .filter(j => j.landed && j.made >= l.at && !j.fix && j.read !== 'fine' && j.read !== 'found')
        .map(j => `"${j.title}"`),
      out = [],
      skip = [lead];
    const looks = [
        ['ask', 'Try all of it against what was asked for'],
        ['seams', 'Read the whole change for what will break'],
      ],
      had = this.jobs(t).filter(j => ['ask', 'seams'].includes(j.look) && j.made >= l.at && (j.room ?? t.id) === t.id);
    skip.push(...had.map(j => j.by ?? j.for));
    if (fixing) {
      looks.reverse();
      skip.push(...t.meta.seats.filter(s => !this.idle(t, s)).map(s => soul(t, s)));
    }
    for (const [look, title] of looks) {
      if (had.some(j => j.look === look)) continue;
      const who = this.checker(t, lead, skip);
      if (!who || this.live(t).some(j => j.by === soul(t, who) && j.state !== 'paused')) break;
      skip.push(soul(t, who));
      for (const j of this.jobs(t))
        if (j.read === 'going' && j.reader === soul(t, who)) this.save(t, { ...j, read: 'left' });
      this.save(t, {
        id: crypto.randomUUID().slice(0, 4),
        title,
        look,
        state: 'open',
        by: null,
        for: soul(t, who),
        not: [lead],
        from: lead,
        room: t.id,
        rounds: 0,
        asked: l.n,
        unread: open,
        ...(fixing?.length ? { fixing } : {}),
        base: l.base,
        made: new Date().toISOString(),
      });
      out.push(who.name);
    }
    this.deal(t);
    return out;
  }
  lens(j) {
    if (j.pair)
      return ` ${j.whose} is making this right now in ${j.where}:\n<<<\n${j.asks}\n>>>\nYou are their pair: they type, you think ahead. First, and within about a minute, read the places in the project this touches and tell them what saves them time or a mistake: what is there already to use, what else breaks when they change it, what in the words is easy to miss or goes against how the code works now. Use the tool work, action "tell", id "${j.id}", say: a few short lines with file and line. They hear it while they work. Then follow what they write (git status and git diff in ${j.where}) about once a minute, and tell them when something in it is wrong, with where and why. What is not made yet is no finding, taste is none, and nothing is said twice. Change nothing in there and run no whole test suite: somebody else does that. When they are through, or after ten minutes, the tool work, action "done", id "${j.id}", ok true, or ok false and in result only what is still wrong.`;
    if (j.tests)
      return ` ${j.whose} is making this right now in ${j.where}:\n<<<\n${j.asks}\n>>>\nYou write the tests for it, from those words alone and before you look at what ${j.whose} makes: every sentence of it, every number, name and error in it, the edges (nothing, one, too many, wrong, twice, in another order) and how the things in it work together. Look only at how the project is built and tested. Write them fast, in one go, as one new file in ${j.where}, where this project keeps its tests and in the way it tests, named after what was asked. Write that one file there and nothing else, and nothing at all in the user's own checkout. ${j.whose} writes no tests and counts on yours: the moment the file stands, the tool work, action "tell", id "${j.id}", say: the name of the file, the command that runs it, and in a line or two where you had to choose between two readings. Do not wait until the code is there. From then on the file is theirs and you do not touch it again: look at it once more against the words, and what you would put right in it you say with one more "tell". What is not made yet is no finding, and never sit and wait for it. Then the tool work, action "done", id "${j.id}", ok true, or ok false and in result only what really goes against the words, the worst first: what you did, what came, what the words say.`;
    if (j.look === 'near')
      return ` ${j.whose} is making "${j.about}" in ${j.where}, and it is the last thing everyone waits for. Be their second pair of eyes while they build, so they do not have to try everything out themselves. What was asked for:\n<<<\n${this.rooms.threads.get(j.room)?.messages.find(m => m.n === j.asked)?.text ?? ''}\n>>>\nUse what is there right now the way the user will: start it from that folder on a port of your own with data of your own, click through it, also on a small screen and with wrong input. Change nothing there. What is not made yet is not a finding. Five minutes at most, then the tool work, action "done", id "${j.id}", ok true if nothing is wrong, or ok false and in result what is broken, the worst first: what you did, what happened, where it is.`;
    const t = this.rooms.threads.get(j.room),
      ask = t?.messages.find(m => m.n === j.asked)?.text ?? '',
      shared = this.jobs(t).findLast(x => x.shared)?.shared,
      does = this.jobs(t)
        .filter(x => x.landed && x.made >= (t.lead?.at ?? ''))
        .map(x => `- ${x.title}: ${x.result.slice(0, 500)}${x.heads ? ` Heads-up: ${x.heads}` : ''}`)
        .join('\n');
    return ` Everything is in the project folder now${j.fixing ? ', but for the last fixes' : ''}. You look at the whole, once, with fresh eyes. Change nothing there.${j.look === 'ask' ? `\nWhat the user asked for:\n<<<\n${ask}\n>>>\nGo through it sentence by sentence against what is really there. Start it and use it the way they would, also where parts meet and where someone does it wrong. Do not read the code first: what it does counts.` : `\nRead everything that changed as one diff, not part by part${j.base ? ` (git diff ${j.base.slice(0, 12)} there; the lead may still be putting it together)` : ''}.${shared ? ` What the parts agreed on:\n${shared}\n` : ''} The people who made the parts each saw only their own, so look at what no single one of them could see: two sides of one thing that do not match, a rule one part keeps and another forgets, the same state changed in two places, what happens at the same moment, when something fails halfway, or with input that means harm. Try what you suspect before you claim it.`}${j.unread?.length ? ` Nobody has read these yet: ${j.unread.join(', ')}.` : ''}${j.fixing ? `\nThis was found already and is being fixed right now, so leave it out:\n${j.fixing.join('\n')}` : ''}\nWhat the makers said:\n${does}\nYou have about five minutes, so go where it hurts most first. Then the tool work, action "done", id "${j.id}", ok true if nothing has to change, or ok false, and in result everything you found in one list, the worst first: what happens, how to see it, where it is. Only what is wrong, missing against what was asked, or unsafe. No taste, no praise. The lead decides about each. There is no second look, so leave nothing for later.`;
  }
  // All that was found, for the lead.
  found(t, l) {
    return [
      ...this.jobs(t)
        .filter(j => j.look && j.found && j.made >= l.at)
        .map(j => `${this.name(t, j.by)}, ${j.look === 'ask' ? 'who used it' : 'who read it all'}: ${j.found}`),
      ...(l.late ?? []),
    ].join('\n\n');
  }
  // The last part is still being made while others have nothing to do: one of them already tries what is there. The maker hears it with whatever they do next, and need not test it all alone.
  near(t) {
    for (const j of this.live(t))
      if (j.pieces && j.state === 'doing' && j.copy && !j.near && (j.room ?? t.id) === t.id && !t.stopped())
        this.asked(t, j);
    const l = t.lead;
    if (!l || l.told || l.dig || t.stopped()) return;
    const here = this.live(t).filter(j => (j.room ?? t.id) === t.id && !j.look),
      j = here[0];
    if (
      here.length !== 1 ||
      j.state !== 'doing' ||
      !j.part ||
      j.fix ||
      !j.copy ||
      j.near ||
      Date.now() - Date.parse(j.began ?? j.made) < this.nearMs
    )
      return;
    const who = this.checker(
      t,
      j.by,
      t.meta.seats.filter(s => !this.idle(t, s) || (s.id === l.id && t.meta.seats.length > 2)).map(s => soul(t, s)),
    );
    if (!who) return;
    this.save(t, { ...j, near: true });
    this.save(t, {
      id: crypto.randomUUID().slice(0, 4),
      title: clean(`Try it while it is made: ${j.title}`, 160),
      look: 'near',
      of: j.id,
      about: j.title,
      whose: this.name(t, j.by),
      where: j.copy.path,
      asked: l.n,
      state: 'open',
      by: null,
      for: soul(t, who),
      not: [j.by],
      from: j.by,
      room: t.id,
      rounds: 0,
      made: new Date().toISOString(),
    });
    this.deal(t);
  }
  // One person makes something with many sides. Another one writes down as tests what was asked, from the words alone, so what the maker misread or forgot shows while they are still at it.
  asked(t, j) {
    const who = this.checker(
      t,
      j.by,
      t.meta.seats.filter(s => !this.idle(t, s)).map(s => soul(t, s)),
      j,
    );
    if (!who) return;
    this.save(t, { ...j, near: true });
    this.save(t, {
      id: crypto.randomUUID().slice(0, 4),
      title: clean(`Tests from what was asked: ${j.title}`, 160),
      look: 'near',
      tests: true,
      of: j.id,
      about: j.title,
      whose: this.name(t, j.by),
      where: j.copy.path,
      asked: j.n,
      asks: j.words,
      state: 'open',
      by: null,
      for: soul(t, who),
      not: [j.by],
      from: j.by,
      room: t.id,
      rounds: 0,
      made: new Date().toISOString(),
    });
    // And a pair: reads ahead while the maker types, and says what would cost them time or a mistake, while it still helps.
    const pair = this.checker(
      t,
      j.by,
      t.meta.seats.filter(s => s.id === who.id || !this.idle(t, s)).map(s => soul(t, s)),
      j,
    );
    if (pair)
      this.save(t, {
        id: crypto.randomUUID().slice(0, 4),
        title: clean(`Beside ${this.name(t, j.by)}: ${j.title}`, 160),
        look: 'near',
        pair: true,
        of: j.id,
        about: j.title,
        whose: this.name(t, j.by),
        where: j.copy.path,
        asked: j.n,
        asks: j.words,
        state: 'open',
        by: null,
        for: soul(t, pair),
        not: [j.by],
        from: j.by,
        room: t.id,
        rounds: 0,
        made: new Date().toISOString(),
      });
    this.deal(t);
  }
  // Said to whoever makes it, where everyone in the room can read it. They hear it after the step they are at and go on.
  async beside(t, seat, on, text) {
    const r = this.rooms.threads.get(on.room) ?? t,
      s = r.meta.seats.find(x => soul(r, x) === on.by),
      me = r.meta.seats.find(x => soul(r, x) === soul(t, seat));
    if (!s || !me) return false;
    r.add(me.id, text, { to: [s.id], round: 'chat' });
    r.changed();
    if (await r.slip(s.id)) return true;
    const now = this.jobs(t).find(x => x.id === on.id);
    if (now?.state === 'doing')
      this.save(t, { ...now, tips: [now.tips, `${seat.name}: ${text}`].filter(Boolean).join('\n') });
    return false;
  }
  // One part holds up everything else for long while others have nothing to do. The lead hears it, once per part.
  // How long a job like this takes here: what its owner said, or else what the last ones took.
  usual(t) {
    const l = this.jobs(t)
      .filter(j => !j.look && j.landed && j.began && j.state === 'done')
      .slice(-12)
      .map(j => (Date.parse(j.landed) - Date.parse(j.began)) / 60_000)
      .filter(m => m > 0)
      .sort((a, b) => a - b);
    return Math.min(30, Math.max(6, Math.round(l[l.length >> 1] ?? 12)));
  }
  // Time is felt while the work goes on. Past what was expected its owner hears it, without being stopped; at twice that somebody who is free looks over their shoulder and helps.
  pace(t) {
    if (t.stopped()) return;
    for (const j of this.live(t)) {
      if (j.look || j.state !== 'doing' || !j.began || (j.room ?? t.id) !== t.id) continue;
      const s = t.meta.seats.find(x => soul(t, x) === j.by),
        want = j.minutes ?? this.usual(t) * (this.aimed(j) ? 2 : 1),
        min = (Date.now() - Date.parse(j.began)) / 60_000,
        due = min >= want * 2 ? 2 : min >= want ? 1 : 0;
      if (!s || due <= (j.pressed ?? 0)) continue;
      this.save(t, { ...j, pressed: due });
      // The last pass has no end of its own: there is always something that could be nicer, and everything works already.
      if (j.role === 'whole') {
        t.whisper(
          s.id,
          due === 1
            ? `The ${want} minutes for "${j.title}" are over. Finish the one thing you are at, commit, and call it done. What could still be nicer goes into result, one line each: it comes after, as a job of its own.`
            : `"${j.title}" has taken twice its time, and all of it works. Begin nothing more: commit what is better now, leave out what is half done, and call it done with your next step.`,
        );
        continue;
      }
      // The same for what is made on the side: it could always be one picture more, and meanwhile nobody makes the screens.
      if (j.beside && j.minutes) {
        t.whisper(
          s.id,
          due === 1
            ? `The ${want} minutes for "${j.title}" are over, and whole screens wait for you. Finish the one you are at, commit what can be used, and call it done. What is still missing goes into result, one line each.`
            : `"${j.title}" has taken twice its time. Commit what is there, leave out what is half done, and call it done with your next step: the screens come first now.`,
        );
        continue;
      }
      const waits = this.live(t)
          .filter(x => [x.after ?? []].flat().includes(j.id))
          .map(x => `"${x.title}"`),
        free = t.meta.seats.filter(x => x.id !== s.id && this.idle(t, x)),
        helper = due === 2 ? free.sort((a, b) => this.spare(b.provider) - this.spare(a.provider))[0] : null;
      t.whisper(
        s.id,
        `"${j.title}" has taken ${Math.round(min)} minutes, and ${j.minutes ? `you said ${want}` : `jobs here take about ${want}`}.${waits.length ? ` ${waits.join(', ')} ${waits.length > 1 ? 'wait' : 'waits'} for it.` : ''} What is the shortest way from here to something that really works? Land that first and make the rest a job of its own.${helper ? ` ${helper.name} is looking at it with you now.` : free.length ? ` ${free.map(x => x.name).join(' and ')} ${free.length > 1 ? 'are' : 'is'} free: a piece that stands alone can go to them with add.` : ''}`,
      );
      if (helper)
        t.whisper(
          helper.id,
          `${s.name} has been on "${j.title}" for ${Math.round(min)} minutes, about twice as long as it should take. Look over their shoulder for a few minutes: ${j.copy ? `their work is in ${j.copy.path} (git diff ${j.copy.base.slice(0, 9)} there shows it; change nothing in it)` : 'see what they changed and ran'}.${j.log?.length ? ` Their notes: ${j.log.slice(-3).join(' ')}` : ''} Find what is really holding it up, try your idea somewhere else, and tell them the one thing that gets them further, with @${s.name} and the line or the command. They hear it while they work. If a piece stands alone, take it as a job. If they are nearly there, PASS.`,
        );
    }
  }
  late(t) {
    const l = t.lead;
    if (!l || l.told || t.stopped()) return;
    const here = this.live(t).filter(j => (j.room ?? t.id) === t.id),
      on = here.filter(j => j.state === 'doing'),
      s = t.seat(l.id);
    if (on.length !== 1 || !s || !this.idle(t, s)) return;
    const j = on[0],
      ms = Date.now() - Date.parse(j.began ?? j.made);
    if (ms < this.lateMs || j.late || j.by === soul(t, s)) return;
    const free = t.meta.seats.filter(x => x.id !== l.id && this.idle(t, x)).map(x => x.name);
    if (!free.length) return;
    this.save(t, { ...j, late: true });
    t.whisper(
      l.id,
      `${this.name(t, j.by)} has been on "${j.title}" for ${Math.round(ms / 60_000)} minutes, and everything else ${here.length > 1 ? 'waits for it' : 'is in'}. ${free.join(' and ')} ${free.length > 1 ? 'have' : 'has'} nothing to do.${j.log?.length ? ` Their notes: ${j.log.slice(-3).join(' ')}` : ' They left no notes.'}${j.copy ? ` What is there so far: ${j.copy.path}.` : ''}\nLook for a minute. If they are nearly there, leave them be. If a piece of it is clearly not begun and stands alone, add it as a job and tell them so with the action share. If something waiting does not really need theirs, say so by dropping it and adding it again without after. Then PASS.`,
    );
  }
  // Someone else who is listening here, best with another maker's model and room on their plan, and not busy with a job.
  checker(t, me, skip = [], job = null) {
    const all = t.meta.seats.filter(
        s =>
          !s.away && !s.muted && soul(t, s) !== me && !skip.includes(soul(t, s)) && t.run.get(s.id)?.state !== 'error',
      ),
      mine = t.meta.seats.find(s => soul(t, s) === me),
      busy = s => this.live(t).some(j => j.by === soul(t, s) && j.state === 'doing'),
      n = s =>
        (s.provider !== mine?.provider ? 1 : 0) -
        (busy(s) ? 3 : 0) +
        this.spare(s.provider) +
        (job ? this.knows(t, job, s) : 0) -
        0.4 *
          this.jobs(t)
            .slice(-12)
            .filter(j => j.checker === soul(t, s)).length;
    return all.sort((a, b) => n(b) - n(a))[0] ?? null;
  }
  ask(t, j, read = false) {
    const again = j.rounds
      ? `${j.eye && j.eye === j.checker ? 'You sent this back once.' : 'It was sent back once.'} What was wrong: ${j.was || j.note || 'see the list'}\nLook only at whether that is dealt with and nothing broke by it. Nothing new, unless it would lose data, let someone in, or break what was asked for. `
      : '';
    return `${this.name(t, j.by)} ${read ? 'finished' : 'says the job'} "${j.title}" (${j.id})${read ? '' : ' is finished'}: ${j.result}${j.copy ? `\nIt is in ${j.copy.path}, on the branch ${j.copy.branch}: git diff ${j.copy.base.slice(0, 9)} there shows all of it.` : j.commit ? `\nIt is in the project folder already: git show ${j.commit} or git log there shows it.` : ''}\n${j.shared ? `What all parts agreed on:\n${j.shared}\n` : ''}${again || `${read ? 'The others are still building, so you have time to read it now, with fresh eyes. Change nothing. ' : ''}Check it yourself against what was asked (others are using this computer too, so only the tests that matter, in few processes): open the files, run it, look at the source, and at what else uses what was changed. Judge the work, not the person, and do not take their word for it. ${j.hunch ? `Before they began they said what was most likely to go wrong: "${j.hunch}". Look there first, then at the rest. ` : ''}`}Then use the tool work: action "check", id "${j.id}", ok true or false, and note with what you looked at and what is wrong. ok false is for what is wrong, missing against what was asked, or would break for someone who uses it, everything at once and never one thing at a time; what would only be nicer goes in the note of an ok.${read && j.commit ? ` If you found more than three things and they fall into two halves that live in different files, share the fixing: ${this.name(t, j.by)}'s half in note, the half you can fix straight away yourself in yours, no file in both.` : ''} When it is fine, that is all: write no message, reply PASS.`;
  }
  // Someone left or gave up: the job goes back on the list instead of dying with them.
  // ice: they are only gone for a while, so it is not something they gave up on.
  release(t, id, note, room, ice = false, keep = false) {
    for (const j of this.live(t)) {
      if (room && j.room !== room) continue;
      if (keep && this.rests(t, j)) continue; // that one is finished as far as it goes
      if (j.by === id && j.state === 'doing')
        this.save(t, {
          ...j,
          state: 'open',
          by: null,
          checker: null,
          note,
          ...(ice
            ? {
                had: [...(j.had ?? []).filter(x => x !== id), id],
                ...(j.for === id ? { for: null, named: false } : {}),
                ...(j.note ? { log: [...(j.log ?? []), `Sent back before: ${j.note}`].slice(-10) } : {}),
              }
            : { not: [...(j.not ?? []), id] }),
        });
      else if (j.checker === id && j.state === 'check') this.recheck(t, j, note);
    }
    this.free(id);
  }
  // Whoever was to check it cannot: someone else does, and when there is nobody left it counts as done, unchecked.
  recheck(t, j, note) {
    const skip = [...(j.skip ?? []), j.checker],
      who = this.checker(t, j.by, skip, j);
    if (who) {
      this.save(t, { ...j, checker: soul(t, who), skip });
      t.whisper(who.id, this.ask(t, j), { check: j.id });
      return;
    }
    this.save(t, { ...j, state: 'done', checker: null, note });
    if (j.copy)
      this.shut(j.copy, 'bring')
        .then(got =>
          this.save(t, {
            ...(this.jobs(t).find(x => x.id === j.id) ?? j),
            ...(got.ok
              ? { copy: null, commit: got.commit, base: got.base }
              : { note: `${note}. It is still in its own copy: ${j.copy.path}` }),
          }),
        )
        .catch(() => {});
  }

  /* ---------- files: whoever is changing one keeps it until their job is done or ten minutes pass ---------- */
  free(id) {
    for (const [f, h] of this.files) if (h.by === id) this.files.delete(f);
  }
  hold(t, id, file) {
    const me = soul(t, t.seat(id)),
      copy = this.live(t).find(j => j.by === me && j.state === 'doing' && j.copy)?.copy;
    if (copy && file.startsWith(copy.root + path.sep) && !file.startsWith(copy.path + path.sep))
      throw new Error(
        `That is the shared folder, so nothing was written. Your own copy is ${copy.path}: change ${file.slice(copy.root.length + 1)} there.`,
      );
    if (!copy && !this.mine(t, id).length) {
      const others = this.live(t).find(j => j.by && j.by !== me && j.copy && file.startsWith(j.copy.root + path.sep));
      if (others)
        throw new Error(
          `${this.name(t, others.by)} and others build in this project, each in a copy of their own, and what is loose in ${others.copy.root} is in everyone's way. Nothing was written. Take it as a job first (the tool work: action add, title, take true), then you get a copy too.`,
        );
    }
    const h = this.files.get(file);
    if (
      h &&
      h.by !== me &&
      Date.now() - h.at < this.holdMs &&
      this.live(t).some(j => j.by === h.by && j.state === 'doing')
    )
      throw new Error(
        `${h.name} is changing that file right now, so nothing was written. Tell them what you need in it, or work on something else until their job is done.`,
      );
    if (
      h &&
      h.by === me &&
      h.room !== t.id &&
      Date.now() - h.at < this.holdMs &&
      this.live(t).some(j => j.by === me && j.state === 'doing' && j.room === h.room) &&
      this.working(this.rooms.threads.get(h.room), me)
    )
      throw new Error(
        `You are changing that file yourself in ${this.rooms.threads.get(h.room)?.meta.title ?? 'another room'} right now, so nothing was written here. You are not blocked: the job goes on there. Leave it to that, and hand over what came up here with the tool work, action note.`,
      );
    this.files.set(file, { by: me, name: t.seat(id).name, room: t.id, at: Date.now() });
  }
}
