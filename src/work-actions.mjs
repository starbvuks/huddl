// The `work` tool: what a model can do with the list of jobs. One function for each action; each gives back what the
// model reads, and an error is read by it too, so both say what to do next. The list itself is in work.mjs.
import { spoke } from './brought.mjs';
import { alike } from '../public/asks.js';
import { full } from './platform.mjs';
import { soul } from './soul.mjs';
import { clean, whole } from './text.mjs';

const MOST_OPEN = 20,
  MORE_MS = 4 * 60_000,
  MOST_AT_ONCE = 8,
  ROUNDS = 2; // a job goes back once; what is still wrong after the second look is told to the user

/**
 * Who asks, and for what.
 * @typedef {object} Asked
 * @property {any} t the room they ask from
 * @property {string} by their seat there
 * @property {any} seat
 * @property {string} me who they are in every room (see `soul`)
 * @property {any} a what they passed to the tool
 */

const newId = () => crypto.randomUUID().slice(0, 4),
  now = () => new Date().toISOString(),
  yes = v => v === true || v === 'true',
  first = v => (Array.isArray(v) ? v[0] : v);
/** Somebody by the name a model wrote, with or without an at sign. */
function person(work, t, name) {
  const wanted = clean(name, 40).replace(/^@/, '').toLowerCase();
  return work.rooms.people(t).find(p => p.seat.name.toLowerCase() === wanted);
}
/** What was found in a finished job is a job of its own. */
const fixFor = (j, { who, from, room, brief, extra = {}, half = '' }) => ({
  id: newId(),
  title: clean(`Fix what was found in: ${j.title}${half}`, 160),
  state: 'open',
  by: null,
  for: who,
  from,
  room,
  rounds: 0,
  part: true,
  fix: true,
  ...extra,
  brief,
  made: now(),
});

const look = (work, { t, by }) => work.list(t, by) || 'Nothing is on the list.';

// Somebody who works beside another says what they noticed.
async function tell(work, { t, me, seat, a }) {
  const j = work.jobs(t).find(x => x.id === clean(a.id, 20) && x.by === me && x.look === 'near'),
    on = j && work.jobs(t).find(x => x.id === j.of),
    say = whole(a.say, 2000);
  if (!on) throw new Error('That is for whoever works beside somebody: give the id of your own job.');
  if (say.length < 12) throw new Error('Say it, in say.');
  if (on.state !== 'doing')
    return `${j.whose} is through with it. End yours with done, and put what is still wrong in result.`;
  return (await work.beside(t, seat, on, say)) ? `${j.whose} heard it.` : `${j.whose} reads it with the next step.`;
}

// The thread gets a project before the first file of it is written.
async function project(work, { t, by, a }) {
  const name = clean(a.title, 80),
    folder = clean(a.folder, 400);
  if (!work.begin) throw new Error('That cannot be done here.');
  if (!name && !folder)
    throw new Error('Say what the project is called in title, or in folder where it is when it is there already.');
  return work.begin(t, { by, name, folder });
}

/* ---------- jobs come onto the list ---------- */
// A job that is nothing but trying out what is another job: that belongs to it, and Huddl tries it as well.
const ONLY_TRIES =
    /^(?:#\S+\s+)?(?:re-?)?(?:test|check|verify|prove|review|audit|rehearse|validate|double.?check|confirm|inspect)\b/i,
  LONG = 8, // jobs, from which on it is a project where such things pile up
  WANTS_TRYING = /\b(?:test|check|verif|prove|proof|review|audit|rehears|validat|qa)\w*/i;
async function add(work, { t, by, me, a }) {
  const titles = (Array.isArray(a.titles) && a.titles.length ? a.titles : [a.title])
      .map(x => clean(x, 160))
      .filter(Boolean)
      .slice(0, MOST_AT_ONCE),
    out = [];
  if (!titles.length) throw new Error('Say what has to be done, in title.');
  const lately = t.messages.filter(m => m.from === 'user').slice(-6);
  if (
    work.jobs(t).length >= LONG &&
    titles.every(x => ONLY_TRIES.test(x)) &&
    !lately.some(m => WANTS_TRYING.test(m.text ?? ''))
  )
    throw new Error(
      'This only tries what is part of another job. Whoever makes something tries it before it is done, and Huddl tries it once more when it comes in, so it needs no job of its own. If you saw something that does not work, put that on the list: what the user can not do now, and where. Otherwise take what the user asked for and nobody has made yet.',
    );
  const top = work.rooms.top(t);
  if (a.folder && !top.meta.folder && work.settle && !top.meta.guest)
    out.push(await work.settle(top, String(a.folder), titles[0]));
  if (titles.length > 1) await splitUp(work, t, by, top);

  const there = work.live(t),
    has = work.mine(t, by).filter(j => !j.look),
    busy = !!has.length && !titles.some(x => alike(x, has[0].title)),
    wants = a.take === true, // the first one for themselves
    ids = titles.map(title => there.find(j => alike(j.title, title))?.id ?? newId()),
    after = work.order(t, a, titles, ids),
    forUser = has[0]?.n ?? (t.lead?.id === by ? t.lead.n : 0), // what a part of theirs is for goes before what they came up with
    shared = whole(a.shared, 6000) || there.findLast(j => j.from === me && j.shared)?.shared;
  for (const [i, title] of titles.entries()) {
    const old = there.find(j => alike(j.title, title));
    if (old) {
      out.push(`"${title}" is already there: ${work.line(t, old, me).slice(2)}`);
      continue;
    }
    if (work.live(t).length >= MOST_OPEN) {
      out.push('Twenty jobs are open. Finish or drop some before adding more.');
      break;
    }
    const take = wants && !i && !after[i].length && !busy,
      name = !take && (Array.isArray(a.for) ? a.for : [a.for])[titles.indexOf(title) - (wants ? 1 : 0)],
      who = name && person(work, t, name),
      part =
        titles.length > 1 ||
        work.live(t).some(x => x.part && (x.room ?? t.id) === t.id) ||
        work.jobs(t).some(x => x.part && t.lead && x.made >= t.lead.at);
    work.save(t, {
      id: ids[i],
      title,
      ...(after[i].length ? { after: after[i] } : {}),
      ...(shared ? { shared, ...(take ? { told: shared } : {}) } : {}),
      state: take ? 'doing' : 'open',
      by: take ? me : null,
      ...(who ? { for: who.id, named: true } : {}),
      ...(a.folder ? { folder: String(a.folder).trim().slice(0, 400) } : {}),
      from: me,
      room: t.id,
      rounds: 0,
      ...(forUser ? { n: forUser } : {}),
      ...(part ? { part } : {}),
      made: now(),
    });
    const whose = take
      ? 'is yours. Do it now, in this turn if you can'
      : busy && wants && !i
        ? `is on the list, not with you: you are on "${has[0].title}". Whoever is free gets it, or you when you are done. Go on with yours`
        : 'is on the list';
    out.push(`${ids[i]} "${title}" ${whose}.`);
  }

  const own = wants && work.mine(t, by).find(j => alike(j.title, titles[0])),
    mine = own && !own.copy ? await work.start(t, own, me) : own;
  work.deal(t);
  if (work.begin && !top.meta.folder && !top.meta.guest && !a.folder)
    out.push(
      'This thread has no project. If any of this is made of files, give it one before the first is written, with action project, so that everybody writes in the same place.',
    );
  const lines = jobs => jobs.map(j => work.line(t, j, me)).join('\n'),
    given = work.live(t).filter(j => titles.includes(j.title) && j.by && j.by !== me),
    others = there.filter(j => j.from !== me && !titles.some(x => alike(j.title, x)));
  const idle = nothingToDo(work, t, by, titles);
  if (idle.length)
    out.push(
      `${idle.join(', ')} ${idle.length === 1 ? 'has' : 'have'} nothing to do. You have the whole of it in mind right now: whatever else of what the user asked for can be made at the same time, put that on the list too, now, all in one call with titles. Only what was asked for, each on its own files. If there is nothing more, go on.`,
    );
  if (others.length)
    out.push(`Already going on, so if one of yours is the same thing, drop yours now:\n${lines(others)}`);
  return `${out.join('\n')}${mine ? work.where(mine) : ''}${given.length ? `\nHanded out:\n${lines(given)}` : ''}`;
}
// One part goes up while others stand around: whoever planned it knows best what else there is. It is said once in a while, not at every part.
function nothingToDo(work, t, by, titles) {
  if (titles.length > 2 || !t.meta.hands || Date.now() - (t.moreAt ?? 0) < MORE_MS) return [];
  const free = t
    .heard()
    .filter(id => id !== by && work.idle(t, t.seat(id)))
    .map(id => t.name(id));
  if (free.length) t.moreAt = Date.now();
  return free;
}
// Whoever splits something up answers for the whole, and the others start from what is committed.
async function splitUp(work, t, by, top) {
  const folder = full(top.meta.folder);
  if (top.meta.own && work.copies) {
    const loose = await work.copies.loose(folder).catch(() => '');
    if (loose)
      throw new Error(
        `Commit first: the others start from what is committed, and this is not yet:\n${loose.slice(0, 600)}`,
      );
  }
  if (!t.lead && !t.meta.side)
    t.lead = {
      id: by,
      n: t.messages.findLast(spoke)?.n ?? 0,
      at: new Date(Date.now() - 1000).toISOString(),
    };
  if (t.lead && !t.lead.base && work.copies?.head && top.meta.folder)
    t.lead.base = await work.copies.head(folder).catch(() => '');
}

async function take(work, { t, by, me, a }) {
  const bet = work.jobs(t).find(x => x.id === clean(a.id, 20) && x.state === 'offered');
  if (bet) {
    if (bet.by !== me) throw new Error(`${work.name(t, bet.by)} made that and brings it in.`);
    work.save(t, { ...bet, state: 'doing', bet: false });
    return work.tool(t, by, {
      action: 'done',
      id: bet.id,
      result: bet.result,
      proof: bet.proof || 'none: tried when it was made',
    });
  }
  const j = work.find(t, a);
  if (j.by === me && j.state === 'doing') return 'It is already yours.';
  if (j.state !== 'open')
    throw new Error(`${work.name(t, j.by)} has that one. Pick another, or offer them something useful for it.`);
  const needs = work.waits(t, j).map(x => `"${x.title}"`);
  if (needs.length) throw new Error(`It needs ${needs.join(' and ')} first, and starts by itself after that.`);
  const has = work.mine(t, by).find(x => !x.look);
  if (has)
    throw new Error(
      `You are on "${has.title}". Finish that first, or put it on pause if this one really has to come before it.`,
    );
  const mine = await work.start(t, j, me);
  return `"${j.title}" is yours and the others know. Do it now, in this turn if you can.${work.where(mine)}`;
}

/* ---------- while they are at it ---------- */
function note(work, { t, by, me, a }) {
  const j = a.id ? work.find(t, a, ['doing']) : work.mine(t, by)[0],
    hunch = clean(a.hunch, 300) || clean(String(a.note ?? '').match(/\bhunch\s*:\s*([\s\S]+)/i)?.[1], 300),
    text =
      clean(a.note ?? a.result, 500) ||
      (hunch && `Hunch: ${hunch}`) ||
      (a.minutes > 0 && `About ${Math.round(a.minutes)} minutes`);
  if (!j || j.by !== me) throw new Error('You have no job to note that on.');
  if (!text) throw new Error('Say in note what works, what is left, or what you learned.');
  const elsewhere = !t.meta.side && j.room && j.room !== t.id,
    tips = [j.tips, `From you, in the room "${t.meta.title}": ${text}`].filter(Boolean).join('\n');
  work.save(t, {
    ...j,
    ...(a.minutes > 0 ? { minutes: Math.min(600, Math.round(a.minutes)), pressed: 0 } : {}),
    ...(hunch && !j.hunch && !j.asked_ ? { hunch } : {}),
    log: [...(j.log ?? []), text].slice(-10),
    ...(elsewhere ? { tips } : {}),
  });
  if (elsewhere) return 'Noted. You hear it where you are doing the job. Do not start on it here.';
  const left = work.jobs(t).find(x => x.id === j.id);
  let news = '';
  if (left.shared && left.told !== left.shared) {
    news = `\nWhat all parts agree on has changed. It is now:\n${left.shared}`;
    work.save(t, { ...left, told: left.shared });
  }
  return `Noted. Go on.${news}${work.now(t, me)}`;
}

// What the parts of one thing agree on: names, formats, who offers what. Never cut: what is missing at the end is guessed by everybody.
const AGREED = 16_000;
function share(work, { t, me, seat, a }) {
  const text = whole(a.shared, 40_000),
    laid = work.live(t).find(j => j.role === 'ground' && j.by === me && j.state === 'doing'),
    all = work
      .live(t)
      .filter(j => j.from === me || j.by === me || (laid && j.role && j.n === laid.n && j.room === laid.room));
  if (!text) throw new Error('Write the whole agreement as it is now, in shared.');
  if (text.length > AGREED)
    throw new Error(
      `Nobody has it yet: it is ${text.length} characters long and everybody reads all of it. Say the same in at most ${AGREED}.`,
    );
  if (!all.length) throw new Error('There are no parts to share it with.');
  const before = all[0].shared,
    parts = work.live(t).filter(j => all.includes(j) || (before && j.shared === before));
  for (const j of parts) {
    const theirs = j.by && j.by !== me;
    work.save(t, { ...j, shared: text, ...(theirs ? {} : { told: text }) });
    if (theirs && j.state === 'doing' && before !== text)
      work.rooms.tell(
        t,
        j.by,
        `${seat.name} changed what all parts agree on. It is now:\n${text}\nHold your part "${j.title}" against it.`,
      );
  }
  // With names and shapes on paper nobody has to stand and wait for the code of it.
  if (laid && !laid.agreed) {
    work.save(t, { ...work.jobs(t).find(x => x.id === laid.id), agreed: true });
    work.deal(t);
    return 'Everyone has it, and begins with their part at this moment. Now lay it in code, exactly as you wrote it: the look and what they share first. Huddl puts it into their copies the moment you call it done.';
  }
  return `Everyone on these parts has it now: ${parts.map(j => `"${j.title}"`).join(', ')}.`;
}

/* ---------- a job is called done ---------- */
async function done(work, asked) {
  const { t, by, me, a } = asked;
  let j = work.find(t, a, ['doing']);
  const result = clean(a.result, j.look ? 6000 : 3000),
    heads = clean(a.heads, 800);
  if (j.by !== me) throw new Error(`${work.name(t, j.by)} has that one.`);
  if (result.length < 12) throw new Error('Say what came of it and where to see it, in result.');
  if (j.look === 'near') return triedBeside(work, asked, j, result);
  // Everybody stands on the ground, so nothing holds it up: what is still to be thought of comes with what the same person makes next.
  const next = j.tips && j.role === 'ground' && work.live(t).find(x => x.role && x.for === me && x.after?.length);
  if (next) {
    work.save(t, { ...next, tips: [next.tips, j.tips].filter(Boolean).join('\n') });
    j = work.save(t, { ...j, tips: null });
  }
  if (j.tips) {
    work.save(t, { ...j, tips: null });
    throw new Error(
      `Almost. ${j.tips}\nFix what is really wrong with it, leave the rest, commit, and call it done again.`,
    );
  }
  if (j.look) {
    work.save(t, { ...j, state: 'done', result, ...(yes(a.ok) ? {} : { found: result }) });
    return 'Thank you. The lead has it. End your turn now: reply PASS.';
  }
  // They said it more than once, so it is held against their words before anybody calls it done.
  if (j.said?.length > 1 && !j.held) {
    work.save(t, { ...j, held: true });
    throw new Error(
      `Almost. The user said this ${j.said.length} times:\n${work.quotes(j)}\nOpen it now the way they would, look at it in a picture next to how it was, and go through what they said sentence by sentence: would they say it again? If so, it is not done, go on with exactly that. If not, call it done again, say in result what is different now for each of them, and show it: a picture of before and after in your message.`,
    );
  }
  const under = work.unlaid(t, j);
  if (under) {
    work.save(t, { ...j, rests: under.id });
    work.deal(t);
    throw new Error(
      'Almost: the ground everybody builds on is still being laid, and your part has to be tried on it. Commit what you have in your copy and end your turn with PASS. You hear it the moment it is there.',
    );
  }
  if (j.copy) j = await fitsWithTheRest(work, t, j);
  if (j.shared && j.told !== j.shared) {
    work.save(t, { ...j, told: j.shared });
    throw new Error(
      `Not yet: what all parts agree on has changed since you began. It is now:\n${j.shared}\nHold your work against it, then call it done again.`,
    );
  }
  work.free(me);
  const digging = t.lead?.dig && t.lead.id === by; // nothing is built, something is found out
  if (work.build && j.home && !digging) {
    const said = await work.enter(t, by, j, result, heads, whole(a.proof, 2000));
    if (said) return said;
    j = work.jobs(t).find(x => x.id === j.id) ?? j;
    // Nothing in their copy that is not in the project yet: it was committed there directly, or trying it found nothing to change. Everybody else builds on it, so it never waits for somebody free to sign it off.
    if (j.role) return work.arrive(t, by, { ...j, result, heads }, '');
  }
  if (j.bet && j.copy) return work.further.offer(t, j, result);
  if (j.part) return work.land(t, by, j, result, heads);
  if (digging) {
    work.save(t, { ...j, state: 'done', result });
    return 'Done. Now tell the user: the answer first, what it rests on, and what you recommend.';
  }
  return askForCheck(work, asked, j, result);
}
// Somebody tried what another is still building.
async function triedBeside(work, { t, me, seat, a }, j, result) {
  const on = work.jobs(t).find(x => x.id === j.of);
  work.save(t, { ...j, state: 'done', result });
  if (!yes(a.ok)) {
    if (on?.state === 'doing') await work.beside(t, seat, on, `What you have so far, tried: ${result}`);
    else if (t.lead) t.lead.late = [...(t.lead.late ?? []), `${seat.name}, who tried "${on?.title}": ${result}`];
    else if (on?.by && !work.live(t).some(x => x.fix && x.late === on.id)) {
      const brief = `${seat.name} tried what you have so far: ${result}`;
      work.save(t, fixFor(on, { who: on.by, from: me, room: on.room ?? t.id, extra: { late: on.id }, brief }));
      work.deal(work.rooms.threads.get(on.room) ?? t);
    }
  }
  return 'They have it. Reply PASS.';
}
// What others finished meanwhile comes into the copy before anything in it counts as done.
async function fitsWithTheRest(work, t, j) {
  const { copy } = j,
    state = await work.copies.state(copy).catch(() => null);
  if (state?.loose)
    throw new Error(
      `Commit your work in ${copy.path} first (that private branch only: it is how your work gets into the project, and no rule against commits means this one). Leave out or remove what is not part of it. Not committed yet:\n${state.loose.slice(0, 600)}`,
    );
  const met = await work.copies.meet(copy).catch(() => ({ files: [] }));
  let now = work.jobs(t).find(x => x.id === j.id) ?? j;
  if (now.state === 'paused') throw new Error('It was paused meanwhile. Your work stays in your copy.');
  if (met.clash)
    throw new Error(
      `What others finished meanwhile does not fit with yours yet. In ${now.copy.path} run: git merge ${met.head.slice(0, 12)}. Solve it so that both sides keep working, run the tests that touch it, commit, and call it done again.\n${met.clash}`,
    );
  if (met.base) now = work.save(t, { ...now, copy: { ...now.copy, base: met.base } });
  if (met.both?.length && !now.met) {
    work.save(t, { ...now, met: true });
    throw new Error(
      `Almost: others changed some of the same files, and both are in your copy now (${met.both.slice(0, 12).join(', ')}). Run the tests that touch those once, fix what no longer fits, commit, and call it done again.`,
    );
  }
  return now;
}
// Nobody signs off their own work, except what is small and was tried.
function askForCheck(work, { t, by, me }, j, result) {
  const finish = note => work.save(t, { ...j, state: 'done', result, note });
  if (
    !j.copy &&
    !j.rounds &&
    t.lead?.id === by &&
    !work.jobs(t).some(x => x.id !== j.id && x.made >= t.lead.at) &&
    work.small(t, by, t.lead.at)
  ) {
    finish('Small, and tried by whoever made it');
    return 'Done. It is small and you tried it, so nobody else needs to look. Tell the user in a sentence or two what was wrong and what you ran.';
  }
  const still = s => !s.away && !s.muted && t.run.get(s.id)?.state !== 'error',
    same = j.rounds && t.meta.seats.find(s => soul(t, s) === j.eye && still(s)),
    who = same || work.checker(t, me, [], j);
  if (!who) {
    finish('');
    return 'Done. Nobody else is here to check it, so say honestly what you did not check.';
  }
  const sent = work.save(t, {
    ...j,
    state: 'check',
    result,
    note: '',
    checker: soul(t, who),
    ...(j.note ? { was: j.note } : {}),
  });
  t.whisper(who.id, work.ask(t, sent), { check: j.id });
  const lead = t.lead?.id;
  let next =
    'Hand it over to the user in one message: what is there now and how to see it. If something comes back from the check, you are told.';
  if (lead && lead !== by)
    next = `Say nothing about it here: ${t.name(lead)} tells the user when everything is in. End your turn now: reply PASS.`;
  else if (work.live(t).some(x => x.id !== j.id))
    next =
      'The other parts are not in yet. End your turn now with PASS: you are called when they are, or when someone needs you. Never wait for others with sleep and never look again and again.';
  return `${who.name} is checking it now. ${next}`;
}

/* ---------- somebody else looked at it ---------- */
async function check(work, asked) {
  const { t, me, a } = asked,
    read = work
      .jobs(t)
      .find(x => x.id === clean(a.id, 20) && x.state === 'done' && x.reader === me && x.read === 'going'),
    j = read ?? work.find(t, a, ['check']);
  if (j.by === me) throw new Error('Nobody checks their own work.');
  const said = clean(a.note, 4000);
  if (!said) throw new Error('Say what you looked at, in note.');
  if (read) return readAfterwards(work, asked, j, said);
  return yes(a.ok) ? isFine(work, asked, j, said) : sendBack(work, asked, j, said);
}
// It is in already, and was read while the others still build. What is wrong with it is a job of its own.
function readAfterwards(work, { t, me, seat, a }, j, said) {
  const ok = yes(a.ok);
  work.save(t, { ...j, read: ok ? 'fine' : 'found', checker: me, note: said });
  if (ok) return 'Thank you. Reply PASS.';
  const yours = clean(a.yours, 4000);
  work.wisdom?.found(t, j, [said, yours].filter(Boolean).join('\n'));
  if (t.lead?.told) {
    const all = [said, yours].filter(Boolean).join(' ');
    t.lead.late = [...(t.lead.late ?? []), `${seat.name} on "${j.title}": ${all}`];
    return 'The lead gets it with everything else. Reply PASS.';
  }
  // A long list that falls into two halves is fixed by two: whoever found it has it all in mind already.
  const maker = work.name(t, j.by),
    halves = yours && j.commit,
    extra = j.shared ? { shared: j.shared } : {},
    fix = more => work.save(t, fixFor(j, { from: me, room: t.id, extra, ...more }));
  let brief = `${seat.name}: ${said}`;
  if (halves) brief += `\n${seat.name} fixes this meanwhile, so leave it alone: ${yours.slice(0, 1200)}`;
  else if (yours) brief += ` ${yours}`;
  fix({ who: j.by, brief });
  if (halves)
    fix({
      who: me,
      half: ', the other half',
      brief: `You found this yourself: ${yours}\n${maker} fixes the rest at the same time, so stay out of what is not on your list: ${said.slice(0, 1200)}`,
    });
  work.deal(t);
  return halves
    ? `${maker} gets the rest. Your half is a job of yours now: end this turn with PASS and you are called for it, in a copy of your own.`
    : `${maker} gets it as one job. Reply PASS.`;
}
async function isFine(work, { t, me, seat }, j, said) {
  const got = j.copy ? await work.shut(j.copy, 'bring').catch(e => ({ ok: false, say: e.message })) : null;
  if (got && !got.ok) {
    work.save(t, {
      ...j,
      state: 'doing',
      checker: null,
      note: 'fine, but it does not fit with what came in meanwhile',
    });
    work.rooms.tell(
      t,
      j.by,
      `${seat.name} checked "${j.title}" (${j.id}) and it is fine, but it does not fit into ${j.copy.root} as it is now:\n${got.say}\nIn your copy, merge what is there now, solve it, test again, commit, and call it done again. Never change or put aside what is not committed in the folder itself.`,
    );
    return 'It is fine, but it does not fit with what came in meanwhile. They were told.';
  }
  work.save(t, {
    ...j,
    state: 'done',
    checker: me,
    note: said,
    ...(got ? { copy: null, commit: got.commit } : {}),
  });
  return `It is done, and the list says you checked it.${got ? ' Their work is in the folder now.' : ''} No message needed: reply PASS.`;
}
// Once back, with everything at once. What is still open after that goes in front of the user instead of round again.
async function sendBack(work, { t, me, seat }, j, said) {
  if (!j.rounds) work.wisdom?.found(t, j, said);
  const rounds = (j.rounds ?? 0) + 1,
    last = rounds >= ROUNDS,
    got = last && j.copy ? await work.shut(j.copy, 'bring').catch(() => null) : null;
  work.save(t, {
    ...j,
    state: last ? 'done' : 'doing',
    checker: last ? me : null,
    eye: me,
    rounds,
    note: last ? `Still open: ${said}` : said,
    ...(got?.ok ? { copy: null, commit: got.commit } : {}),
  });
  work.rooms.tell(
    t,
    j.by,
    last
      ? `${seat.name} looked at "${j.title}" again and still says: ${said}\nThat was the last look. Fix now what is right about it and try it yourself, then tell the user in a sentence what is still open, or what the two of you see differently.`
      : `${seat.name} checked "${j.title}" (${j.id}) and sent it back: ${said}\nYou know more of what was asked than they do: fix what is really wrong, all of it at once, and say in the result what you left and why. Then call it done again. ${seat.name} looks at those points once more, and that is it.`,
  );
  return last
    ? 'That was the last look. They were told, and the user hears what is still open.'
    : 'They were told what is wrong. You look at those points once more when they are done.';
}

/* ---------- the rest ---------- */
// The user runs the project from this folder: what is finished comes in there by itself.
async function live(work, { t, a }) {
  if (!work.build) throw new Error('There is no project here.');
  const dir = full(String(a.folder ?? '').trim()) || (await work.home(t));
  if (!dir) throw new Error('Say which folder, in folder.');
  const b = await work.build.live(dir, { url: a.url, refresh: a.refresh }).catch(() => {
    throw new Error('That folder is not in a Git project.');
  });
  work.tie(t, b);
  for (const j of work.live(t)) if (j.unknown) work.save(t, { ...j, unknown: false });
  const after = b.refresh
    ? ', and Huddl brings it up to date after that'
    : '. Say in refresh how it is brought up to date, if it does not do that itself';
  return `${await work.build.line(b.root)} What is finished comes in there by itself${after}. Nobody has to merge, rebuild or restart it any more.`;
}

async function drop(work, { t, me, a }) {
  const id = clean(a.id, 20),
    offered = work.jobs(t).find(x => x.id === id && x.state === 'offered' && x.by === me),
    why = clean(a.why ?? a.note, 300);
  // What is long done left its proof behind, and that can stand in the way of what the user wants now.
  if (!offered && work.build && !work.live(t).some(x => x.id === id)) {
    const home = await work.home(t),
      old = home && why && (await work.build.retire(home, { id, title: clean(a.title, 160) }, work.name(t, me), why));
    if (old) return `"${old.title}" is not checked any more. Nothing it was made for was undone.`;
  }
  const j = offered ?? work.find(t, a);
  if (j.by && j.by !== me && j.from !== me) throw new Error(`${work.name(t, j.by)} has that one. Talk to them.`);
  if (!why) throw new Error('Say why, in why.');
  const back = j.by === me && a.open === true, // others can have it
    next = a.open === true && a.for && person(work, t, first(a.for)),
    has = back && j.copy && !j.kept ? await work.copies.state(j.copy).catch(() => null) : null;
  if (has && (has.ahead || has.loose)) {
    work.save(t, { ...j, kept: true });
    const what = has.ahead ? `${has.ahead} commit${has.ahead > 1 ? 's' : ''}` : 'changes that are not committed';
    throw new Error(
      `Not given back yet: your copy ${j.copy.path} already holds ${what}. Look at it first (git log, git status). If it does what was asked, commit and call it done. If only a step was refused, the reason came with it, and the job is still yours. If you really cannot go on, drop it again and say in why what is there and what is missing.`,
    );
  }
  work.free(me);
  if (j.copy && !back) await work.shut(j.copy, 'drop');
  work.save(t, {
    ...j,
    state: back ? 'open' : 'dropped',
    by: null,
    note: why,
    ...(back ? { kept: null, ...(next ? { for: next.id, named: true } : {}), not: [...(j.not ?? []), me] } : {}),
  });
  if (back) work.deal(t);
  return `Done.${j.copy && !back ? ` What was made is still in ${j.copy.path} if it held anything.` : ''}`;
}

const pause = (work, { t, by, a }) => work.setPaused(t, a, by);

/** @type {Record<string, (work: any, asked: Asked) => any>} */
export const ACTIONS = { look, tell, add, take, note, share, done, check, pause, resume: pause, live, project, drop };
