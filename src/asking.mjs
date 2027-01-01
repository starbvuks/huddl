// The user gets each question once, from whoever is best placed to ask it.
// Models write at the same time, so none of them can know that another is just asking the same. The room can: before a message with a question goes out, it shows the writer what the user has been asked meanwhile, and the writer decides in one line.
import { spoke } from './brought.mjs';
import { already, askBlocks, openAsks } from '../public/asks.js';
import { soul } from './rooms.mjs';
const TRIES = 2,
  BACK = 80,
  SHOWN = 4,
  CARD = /```ask[^\n]*\n[\s\S]*?(?:```|$)/g;
const AT_USER = /\b(you|your|yours|you're|(?:should|shall) (?:i|we)|do we|want me)\b/i;
// A question in plain words counts when the message ends on it and it is not put to one of the others.
export function plea(text, to = []) {
  if (to.length) return '';
  const end = text
    .replace(/```[\s\S]*?(?:```|$)/g, '\n')
    .trim()
    .split('\n')
    .at(-1)
    .trim();
  if (!/\?["'”’)*_]*$/.test(end)) return '';
  const all = end.match(/[^.!?]+(?:[.!?]+["'”’)*_]*|$)/g) ?? [],
    from = all.findLastIndex(s => !/\?["'”’)*_]*\s*$/.test(s)) + 1,
    q = all.slice(from).join('').trim();
  return AT_USER.test(q) ? q : '';
}
export const question = (text, to) => {
  const cards = askBlocks(text).flat(),
    words = plea(text, to);
  return cards.length || words ? { cards, words } : null;
};
const put = q =>
  q.cards.length
    ? q.cards.map(c => `"${c.q}"${c.options.length ? ` (${c.options.join(' / ')})` : ''}`).join(', ')
    : `"${q.words.slice(0, 400)}"`;
const theirs = m => m.from !== 'user' && m.from !== 'guest' && !m.cut;
// Everywhere this model can see: here, the main thread, and the rooms it is in itself.
const around = (t, id) => {
  const me = soul(t, t.seat(id));
  return [
    t,
    ...(t.kin?.() ?? []).filter(
      x => x !== t && !x.meta.dm && !x.meta.side && x.meta.seats.some(s => soul(x, s) === me),
    ),
  ];
};
export function asked(t, id, began) {
  const me = soul(t, t.seat(id)),
    out = [];
  for (const x of around(t, id)) {
    const said = x.messages.findLast(spoke)?.n ?? 0,
      open = new Set(openAsks(x.messages, x.skipped).map(m => m.n));
    for (const m of x.messages.slice(-BACK)) {
      if (!theirs(m) || m.instead || (x.seat(m.from) ? soul(x, x.seat(m.from)) : m.from) === me) continue;
      const lately = Date.parse(m.at) >= began;
      if (!lately && !open.has(m.n) && m.n < said) continue;
      const q = question(m.text, m.to);
      if (!q || (!lately && q.cards.length && !open.has(m.n))) continue;
      const reply =
        x.messages.find(a => a.reply?.n === m.n) ??
        (q.cards.length ? null : x.messages.find(a => spoke(a) && a.n > m.n));
      out.push({
        x,
        m,
        q,
        open: !reply,
        answer: reply?.text.slice(0, 600) ?? '',
        skipped: !reply && q.cards.length > 0 && !open.has(m.n),
      });
    }
  }
  return out.slice(-SHOWN);
}
// What is left of a message without its question, which does not stay on the board either.
const without = (raw, words) => {
  let s = raw.replace(CARD, '').replace(/^\s*\+question\b.*$/gim, '');
  if (words) s = s.replace(words, '');
  return s
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd()
    .replace(/(?:^|\n)[^\n]*:\s*$/, '')
    .trim();
};
const line = (t, a) =>
  `- ${a.x.name(a.m.from)} in #${a.m.n}${a.x === t ? '' : a.x.meta.room ? ` in the room "${a.x.meta.title}"` : ' in the main thread'}: ${put(a.q)}. ${a.open ? 'The user has not answered yet.' : a.skipped ? 'The user skipped it.' : `The user answered: "${a.answer}"`}`;
// Returns the message as it should go out, and what that means for the questions of others.
export async function oneAsker(t, id, raw, { began, ask, parse, current }) {
  const out = { raw, also: [], instead: null },
    seen = new Set(),
    rid = a => `${a.x.id}#${a.m.n}`;
  if (t.meta.dm || t.meta.side) return out;
  for (let i = 0; i < TRIES; i++) {
    const text = parse(out.raw).text,
      q = question(text, t.aimed(text, id));
    if (!q) return out;
    const lead = t.building() && t.lead && t.lead.id !== id && t.heard().includes(t.lead.id) ? t.lead.id : null,
      l = asked(t, id, began),
      before = q.cards
        .map(card => ({ card, answer: already(t.messages, card, (t.messages.at(-1)?.n ?? 0) + 1) }))
        .filter(x => x.answer);
    if (!l.some(a => !seen.has(rid(a))) && (i || (!lead && !before.length))) return out;
    for (const a of l) seen.add(rid(a));
    const can = l.filter(a => a.x === t && a.open && a.q.cards.length && q.cards.length),
      who = lead && t.name(lead);
    const reply = await ask(
      [
        `Not sent yet, because it asks the user something: ${put(q)}.`,
        l.length ? `The user has already been asked this by others here:\n${l.map(a => line(t, a)).join('\n')}` : '',
        before.length
          ? `The user answered this before: ${before.map(({ card, answer }) => `"${card.q}" ${answer}`).join('; ')}`
          : '',
        lead
          ? `${who} leads this build and is the one who talks to the user while it runs. What you can settle yourself, settle the way that is easiest to change later, and say what you assumed when you call your part done.`
          : '',
        `The user should get each question once, from whoever is best placed to ask it. Reply with one line only:\n+drop: ${l.length || before.length ? 'theirs is about the same thing, once it is answered you can go on, or you can go on without' : 'you can go on without an answer'}. Your question is taken out, the rest of your message goes out as it is, and you hear the answer too.${lead ? `\n+ask: it goes to ${who}, who answers it or asks the user once for everyone.` : ''}\n+keep: ${lead ? 'only the user can know it and your part cannot go on without it' : 'even with their question answered you could not go on, because yours is about something else that only the user knows'}.${can.length ? `\n+instead #${can.at(-1).m.n}: it is the same question, but yours is the better one to answer, because you know more about it or it covers more. Theirs is taken back and yours goes out.` : ''}\nOnly if an answer above changes what you say, write your message anew instead.`,
      ]
        .filter(Boolean)
        .join('\n\n'),
    );
    if (!current()) return out;
    const m = String(reply ?? '')
        .trim()
        .match(/^\+?(drop|keep|instead|ask)\b[^\n#]*(?:#(\d+))?/i),
      how = m?.[1].toLowerCase();
    if (how === 'keep' || (!m && !String(reply ?? '').trim())) continue; // asked meanwhile by yet another? then look once more
    if (how === 'instead') {
      const a = can.find(a => a.m.n === +m[2]) ?? can.at(-1);
      if (a) {
        out.instead = a;
        continue;
      }
    }
    if (!m) {
      out.raw = reply;
      continue;
    }
    const rest = without(out.raw, q.words);
    out.instead = null;
    out.also = l.filter(a => a.open).slice(-1);
    out.raw =
      how === 'ask' && lead
        ? `${rest ? `${rest}\n\n` : ''}@${who}, can you settle this, or ask the user for all of us? ${put(q)}`
        : rest || 'PASS';
    return out;
  }
  return out;
}
// Once the message is out: whoever left their question to another is noted on it, and a question that was taken back says who asks it now.
export function settle(t, id, m, { also, instead }) {
  for (const a of also) {
    const mine = a.x.meta.seats.find(s => soul(a.x, s) === soul(t, t.seat(id)));
    if (mine && a.x.messages.includes(a.m))
      a.x.asks({
        n: a.m.n,
        also: [
          ...(a.m.also ?? []).filter(o => o.id !== mine.id),
          { id: mine.id, ...(a.x === t ? {} : { room: t.id, seat: id }) },
        ],
      });
  }
  if (instead && m && !t.messages.some(x => x.reply?.n === instead.m.n)) {
    t.asks({ n: instead.m.n, instead: m.n });
    t.skip([instead.m.n]);
    t.quiet(
      instead.m.from,
      `${t.name(id)} asks the user what you asked in #${instead.m.n}, in #${m.n}, and yours was taken back. The answer reaches you too.`,
    );
  }
}
// The answer also goes to those in other rooms who left the question to someone here.
export function heardBack(t, m) {
  for (const q of t.messages.slice(-BACK))
    for (const a of q.also ?? []) {
      if (!a.room || a.told) continue;
      const card = askBlocks(q.text).length > 0,
        next = () => !t.messages.some(x => spoke(x) && x.n > q.n && x.n < m.n);
      if (m.reply ? m.reply.n !== q.n : card || !next()) continue;
      a.told = true;
      t.kin?.()
        .find(x => x.id === a.room)
        ?.whisper(
          a.seat,
          `${t.name(q.from)} asked the user ${put(question(q.text) ?? { cards: [], words: 'your question' })}, which you left to them. The user answered: "${m.text.slice(0, 1500)}"`,
        );
    }
}
