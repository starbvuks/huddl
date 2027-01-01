// A conversation from outside Huddl that the user brought into a thread, as the room sees it: one message, with everything they had said there inside.
// Each of those old messages has a number of its own (they lie just before the number of the entry), so a wish from there is asked for, planned and proven like any other.
import { clean, whole } from './text.mjs';

export const WORDS = 60_000, // letters of theirs that go along, about what a fresh model gets of their words anyway
  ONE = 12_000;
/** What the user said here themselves. A conversation they brought in is not a request. */
export const spoke = m => m.from === 'user' && !m.brought;
/** All messages, with what was said in a conversation brought in as messages of their own. */
export const withOld = messages =>
  messages.flatMap(m =>
    m.brought ? m.brought.asks.map(a => ({ ...a, from: 'user', old: { n: m.n, app: m.brought.app } })) : [m],
  );
/** The message on the page that a number belongs to: an old one is inside its entry. */
export const shownAt = (messages, n) =>
  messages.find(m => m.n === n)?.n ?? messages.find(m => m.brought?.asks.some(a => a.n === n))?.n ?? n;
/** What became of it, for the line under its title. */
export function saysOf(b, name) {
  const files = b.files.length;
  return [
    b.why?.replace(/\.$/, '') ??
      (b.more
        ? 'What was said there since it came in'
        : name
          ? `${name} remembers all of it and goes on here`
          : 'Everybody here knows what you said there'),
    b.busy && 'It was still working when it came in',
    files && `${files} ${files > 1 ? 'files' : 'file'} changed`,
  ]
    .filter(Boolean)
    .join('. ');
}
/** How much a model reads of a message. */
export const sizeOf = m =>
  m.brought
    ? m.text.length +
      m.brought.last.length +
      m.brought.asks.reduce((n, a) => n + a.text.length + a.came.length + 60, 900)
    : m.text.length;

/** Their words, all of them. When that is too much, the longest are cut short, never one left out for another. */
export function fitting(texts, most = WORDS, one = ONE) {
  let cap = one;
  const total = c => texts.reduce((n, s) => n + Math.min(s.length, c), 0);
  while (cap > 80 && total(cap) > most) cap = Math.floor(cap * 0.8);
  return texts.map(s => (s.length > cap ? `${s.slice(0, cap).trimEnd()} … (cut short)` : s));
}

const day = s =>
    String(s ?? '')
      .slice(0, 16)
      .replace('T', ' '),
  some = (l, n) => `${l.slice(0, n).join(', ')}${l.length > n ? ` and ${l.length - n} more` : ''}`;
/**
 * What somebody reads about it.
 * @param {any} m the entry
 * @param {{ who: string, by?: string, mine?: boolean, brief?: boolean, file?: string, folder?: string }} o
 * by: the name of whoever had that conversation and is here; mine: the reader is that one; brief: only the gist, it was read before
 */
export function retold(m, { who, by = '', mine = false, brief = false, file = '', folder = '' }) {
  const b = m.brought,
    head = `(${who} brought in an earlier conversation from ${b.app}: "${b.title}", ${day(b.from)} to ${day(b.to)}, in the folder ${b.cwd}.`;
  if (mine)
    return [
      `${head} It was yours: everything up to here is your own memory of it. You go on in Huddl now, in this room, with the people in it. The original stays where it is and may go on without you.${folder && folder !== b.cwd ? ` This thread works in ${folder}, so look there and not in the old folder.` : ''}${b.busy ? ' It was in the middle of something when it was brought in, so that last step may not have happened: look before you rely on it.' : ''}`,
      b.asks.length
        ? `What they asked for there has numbers here, for the list of work:\n${b.asks.map(a => `#${a.n} ${clean(a.text, 90)}`).join('\n')}`
        : '',
      'Nothing of it is a new request. Go by what they say here.)',
    ]
      .filter(Boolean)
      .join('\n');
  const all = brief
    ? fitting(
        b.asks.map(a => clean(a.text, 400)),
        14_000,
        400,
      )
    : b.asks.map(a => a.text);
  return [
    `${head} ${by ? `${by} had that conversation and remembers all of it, so ask ${by} about what is not below.` : 'Nobody here remembers more of it than what is below.'}${file ? ` All of it can be read in ${file}.` : ''} It is what was said before, not a new request.)`,
    b.asks.length
      ? `${b.more ? 'What they said there since it was brought in before' : 'What they said there, in their own words'}, oldest first:\n${b.asks
          .map(
            (a, i) =>
              `#${a.n} (${day(a.at)}) ${all[i]}${a.came && !brief ? `\n   What came of it: ${a.came}${a.files?.length ? ` (changed ${some(a.files, 6)})` : ''}` : ''}`,
          )
          .join('\n')}`
      : '',
    b.files.length ? `Files it changed: ${some(b.files, brief ? 15 : 60)}` : '',
    b.last
      ? `How it stood at the end${b.busy ? ' (it was still working)' : ''}:\n<<<\n${whole(b.last, brief ? 1200 : 6000)}\n>>>`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}
