// The user says something: who takes it? Whoever is spoken to; whoever is building, when it changes what they build; one,
// when one answer or something to make was asked for; otherwise everybody at once. Thread.say does what is decided here.
import { spoke } from './brought.mjs';
import {
  apart,
  asking,
  digs,
  everyone,
  nods,
  pointing,
  relates,
  shareOut,
  spokenTo,
  steers,
  task,
  wanted,
} from './floor.mjs';
import { mentions } from './post.mjs';

/**
 * What came with the message. `main`, `lead` and `only` come from a room of work: the message in the main chat this is
 * about, who owns it, and who alone answers. `m` is a message that is there already, `kind` what it was understood to be.
 * @typedef {{ m?: any, who?: any, main?: any, lead?: string, only?: string, kind?: 'work' | 'look' | 'talk', dig?: boolean }} How
 */

const namesOf = s => [s.name, ...(s.known ?? [])];

/** Whom the words speak to: `to` with an at sign, `by` by name alone. Whoever is on ice hears nothing. */
export function spoken(t, text) {
  const iced = id => !!t.seat(id)?.ice,
    all = mentions(text, t.meta.seats),
    to = all.filter(id => !iced(id)),
    names = spokenTo(text, t.meta.seats.flatMap(namesOf)),
    by = t.meta.seats
      .filter(s => namesOf(s).some(n => names.includes(n?.toLowerCase())))
      .map(s => s.id)
      .filter(id => !iced(id)),
    aloneOnIce = t.meta.side && !t.heard().length && t.meta.seats.some(s => s.ice);
  return { to, by, told: [...to, ...by], onlyIced: (!!all.length && !to.length) || !!aloneOnIce };
}

/** "Yes, do that" to what somebody just proposed: then it is theirs. */
export function saysYes(t, text, { m, main, who }, told) {
  const past = m ? t.messages.slice(0, t.messages.indexOf(m)) : t.messages,
    from = past.at(-1)?.from,
    ask = past.findLast(spoke);
  const could = !main && !who && !told.length && !t.lead && !t.meta.side && t.work && t.meta.folder && t.seat(from);
  return could && t.heard().includes(from) && ask?.lead && ask.takes?.includes(from) && nods(text) ? from : null;
}

/**
 * Who is in the middle of something, and whether this reaches them there.
 * @param {any} t
 * @param {string} text
 * @param {How} how
 * @param {{ to: string[], told: string[] }} spoken
 */
export function atWork(t, text, { main, who, kind }, { to, told }) {
  const { folder, side, mode } = t.meta,
    makes = id => t.lead?.id === id || !!t.work?.mine(t, id).length,
    // Whoever is in the middle of something finishes it, and hears this right after.
    busy = mode === 'round' ? [] : t.heard().filter(id => t.working(id) && (!to.includes(id) || makes(id))),
    makers = side ? [] : busy.filter(makes),
    mine = makers.filter(id => told.includes(id));
  // Something else to do while someone here is still making the last thing: that is not a change of course, it goes to others.
  const fits = () => relates(text, t.messages.find(m => m.n === t.lead.n)?.text ?? '') >= 0.3,
    other =
      kind !== 'talk' &&
      !main &&
      !who &&
      !!t.lead &&
      !told.length &&
      !!t.crews?.can(t) &&
      (task(text, folder) || digs(text, folder)) &&
      (apart(text) || (!pointing(text) && !fits()));
  // What changes the work reaches whoever is making it at once, however it is put and whoever it is said to. Said to one
  // of them, it is theirs alone.
  const steering = steers(text, told.length > 0);
  let turns = other || kind ? [] : mine.length ? mine : steering ? makers : [];
  // Everyone is making something: one of them answers in between, so a question never waits for the whole build.
  if (!turns.length && makers.length && !other && t.heard().every(id => busy.includes(id)))
    turns = [told.find(id => busy.includes(id)) ?? (makers.includes(t.lead?.id) ? t.lead.id : makers[0])];
  return { busy, makers, other, turns, patient: !steers(text) };
}

/**
 * Who answers, once those who only talked have stopped.
 * `picks`: it was settled who, and nobody else does. `build`: they make or find out (`dig`) something, and lead it.
 * `first`: who starts right away. `ids`: who may say something about it at all.
 */
export function whoAnswers(t, text, how, { to, by, told }, { makers, other, turns }) {
  const { folder, mode, side, seats, voices } = t.meta,
    heard = seats.filter(s => !s.muted && s.away !== 'left').map(s => s.id),
    free = heard.filter(id => !t.run.get(id).busy),
    all = everyone(text),
    shared = shareOut(text) && task(text, folder),
    many = shared ? 1 : wanted(text), // how many answers they asked for
    going = t.building(),
    named = by.length > 0,
    plain = !told.length && !side && !!t.work && mode !== 'round' && (!all || shared) && (many ?? 1) === 1,
    open = plain && !turns.length && free.length > 1 && !how.only;
  let make = task(text, folder);
  if (how.kind) make = how.kind === 'work';
  else if (mode === 'work') make = !asking(text);
  const looks = how.kind ? how.kind === 'look' : digs(text, folder),
    dig = how.lead ? !!how.dig : open && !make && !all && looks,
    build = !!how.lead || (open && (make || dig)),
    // Null when nothing in it says how many.
    asked = told.length ? null : build ? 1 : (many ?? (going && !all ? 1 : null));

  const settled = () => {
    if (how.lead) return [how.lead];
    if (how.only) return [how.only];
    if (named && !to.length && makers.length) return [...new Set([...turns, ...by])];
    if (turns.length && !told.length && !all) {
      const leads = t.lead && free.includes(t.lead.id) ? [t.lead.id] : [];
      return [...turns, ...(many > 1 ? t.pick(text, free, Math.min(many, free.length)) : leads)];
    }
    const n = told.length || side ? 0 : (asked ?? voices ?? 0);
    if (!n || n >= free.length) return null;
    return n === 1 && going && !other && free.includes(t.lead?.id) ? [t.lead.id] : t.pick(text, free, n, build);
  };
  const picks = settled(),
    first = (to.length ? to : named && makers.length ? by : (picks ?? free)).filter(id => !turns.includes(id)),
    ids = seats.map(s => s.id).filter(id => heard.includes(id) || first.includes(id));
  return { picks, first, ids, build, dig, going, asked, named: to.length > 0 && !all };
}
