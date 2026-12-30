// What the user, or a guest they let in, does to the talk itself: says something, stops everyone, takes something back.
import { plainAnswer } from '../../public/asks.js';
import { nameThread } from './threads.mjs';

const MOST = 8000;

/**
 * Something is said in a thread. Answers with what is wrong with it, if anything is.
 * @param {import('./create.mjs').App} app
 * @param {any} t
 * @param {{ text?: string, files?: any[], about?: any[], reply?: any, soft?: boolean }} b what the page sent
 * @param {string} [guest] the name of the guest who says it
 * @returns {string | undefined}
 */
export function say(app, t, b, guest) {
  const text = String(b.text ?? '').trim(),
    files = app.files.clean(t.id, b.files);
  if (!text && !files.length) return 'Say something first.';
  if (b.reply) return answerCard(app, t, b.reply, text.slice(0, MOST), guest);
  if (t.meta.imported && !t.meta.continued) t.commit({ t: 'meta', continued: true });
  const about = pointedAt(b.about);
  if (b.soft === true && t.active())
    t.join(text, {
      ...(guest ? { who: guest } : {}),
      ...(about.length ? { about } : {}),
      ...(files.length ? { files } : {}),
    });
  else t.say(text, about, files, guest);
  nameThread(app, t);
}
function answerCard({ work }, t, r, text, guest) {
  const onCard = t.messages.some(m => m.n === r.n && m.from !== 'user'),
    wrong = r.values !== undefined && (!Array.isArray(r.values) || JSON.stringify(r.values).length > MOST);
  if (!onCard || wrong) return 'That card is not here any more.';
  const reply = {
    n: r.n,
    ...(r.values ? { k: Number.isInteger(r.k) ? r.k : 0, values: r.values.slice(0, 10).map(plainAnswer) } : {}),
  };
  if (!guest && r.values && work.further.answer(t, r.n, reply.values)) t.add('user', text, { reply });
  else t.reply(text, reply, guest);
}
// What of the talk or the board the words are about.
const pointedAt = about =>
  (Array.isArray(about) ? about : [])
    .slice(0, 12)
    .filter(a => ['idea', 'question', 'quote'].includes(a?.kind) && typeof a.text === 'string')
    .map(a => ({
      kind: a.kind,
      text: a.text.slice(0, 1200),
      by: String(a.by ?? 'user'),
      ...(Number.isInteger(a.n) ? { n: a.n } : {}),
      ...(a.id ? { id: String(a.id) } : {}),
    }));

/** Stops everyone in a thread. From the thread itself its rooms stop too, from a room only that room. */
export function stopAll({ desk, hands, rooms }, t) {
  t.stop();
  for (const r of rooms.family(t)) if (r === t || !t.meta.room) hands.stop(r);
  desk.quell(t);
  if (t.meta.room) return;
  for (const r of rooms.family(t))
    if (r !== t) {
      r.halt();
      desk.quell(r);
    }
}
/** Takes message `m` and everything after it back and says it again as `text`. `undo` also puts the files back. */
export async function sayAgain(app, t, m, { text, undo }) {
  const { desk } = app,
    all = talkOf(app, t);
  stopAll(app, t);
  for (const r of all) if (r !== t && r.meta.created >= m.at && !r.meta.archived) r.edit({ archived: true });
  for (const j of t.jobs)
    if (['open', 'doing', 'check', 'paused'].includes(j.state) && j.at >= m.at)
      t.job({ ...j, state: 'dropped', note: 'The user took back what asked for it.' });
  const undone = undo ? await desk.undoSince(all, m.at) : { done: 0, left: [] };
  t.rewind(m.n);
  say(app, t, { text, about: m.about, files: m.files, ...(m.reply ? { reply: m.reply } : {}) });
  return undone;
}
/** A thread and its rooms, without the private chats. */
export const talkOf = ({ rooms }, t) => rooms.family(t).filter(r => r === t || !r.meta.side);
