// Question cards: a small plain-text format the models write and the page turns into controls. Used by the room and the page.
export function parseAsk(src) {
  const out = [];
  /** @type {any} */
  let q = null;
  const add = (type, option) => {
    q.type = type;
    q.options.push(option.slice(0, 160));
  };
  for (const raw of src.split('\n')) {
    const l = raw.trim();
    let m;
    if (!l) continue;
    if ((m = l.match(/^\?\s*(.+)/)) || !q) {
      q = { q: (m ? m[1] : l).slice(0, 400), type: 'text', options: [] };
      out.push(q);
      continue;
    }
    if ((m = l.match(/^(?:[-*•]\s*)?\[\s?\]\s*(.+)/))) add('many', m[1]);
    else if ((m = l.match(/^\d+[.)]\s+(.+)/))) add('rank', m[1]);
    else if ((m = l.match(/^[-*•]\s+(?:\(\s?\)\s*)?(.+)/))) add('one', m[1]);
    else if ((m = l.match(/^(-?\d+)\s*(?:\.\.+|…|to|–)\s*(-?\d+)\b:?\s*(.*)$/)) && +m[2] > +m[1]) {
      const [low, high] = m[3].split('|').map(s => s.trim());
      Object.assign(q, { type: 'scale', min: +m[1], max: +m[2], low: low ?? '', high: high ?? '' });
    } else if ((m = l.match(/^text\b:?\s*(.*)$/i))) q.hint = m[1];
    else if (!q.options.length && q.type === 'text') q.q += ` ${l}`;
  }
  return out.slice(0, 5).map(x => ({ ...x, options: x.options.slice(0, 10) }));
}
export const askBlocks = text =>
  [...text.matchAll(/```ask[^\n]*\n([\s\S]*?)(?:```|$)/g)].map(m => parseAsk(m[1])).filter(b => b.length);
const words = s => new Set(s.toLowerCase().match(/[a-z0-9']{4,}/g) ?? []);
export const alike = (a, b) => {
  const x = words(a),
    y = words(b),
    both = [...x].filter(w => y.has(w)).length;
  return both / Math.max(1, Math.min(x.size, y.size)) > 0.7;
};
// An answer is a word, a number, or a short list of them. Whatever else arrives counts as no answer.
const atom = v => ['string', 'number', 'boolean'].includes(typeof v);
export const plainAnswer = v => (Array.isArray(v) ? v.filter(atom).slice(0, 20) : atom(v) ? v : null);
export const told = (q, raw, v = plainAnswer(raw)) =>
  v === null || v === '' || (Array.isArray(v) && !v.length)
    ? ''
    : q.type === 'rank'
      ? [v]
          .flat()
          .map((x, i) => `${i + 1}. ${x}`)
          .join('  ')
      : q.type === 'scale'
        ? `${v} on a scale of ${q.min} to ${q.max}${q.low && q.high ? ` (${q.low} to ${q.high})` : ''}`
        : Array.isArray(v)
          ? v.join(', ')
          : String(v);
// Several models often ask the same thing at once. Answering it in one card answers it in all of them.
export function already(messages, q, n) {
  const since = n - 300;
  for (const m of messages.toReversed()) {
    if (m.n <= since) break;
    if (!m.reply?.values || m.reply.n === n) continue;
    const src = messages.find(x => x.n === m.reply.n),
      qs = src && askBlocks(src.text)[m.reply.k ?? 0];
    for (const [i, other] of (qs ?? []).entries()) {
      const v = told(other, m.reply.values[i]);
      if (v && alike(q.q, other.q)) return v;
    }
  }
  return '';
}
// Cards still waiting: nobody has answered or skipped them. Writing about something else does not make them go away. Much older ones have been overtaken, and of two that ask the same the newer one counts.
const REACH = 400;
const open = new WeakMap(); // a thread only ever grows, so its length says whether anything changed
export function openAsks(messages, skipped = []) {
  const k = open.get(messages);
  if (k?.n === messages.length && k.s === skipped.length) return k.l;
  const l = findOpen(messages.slice(-REACH), skipped);
  open.set(messages, { n: messages.length, s: skipped.length, l });
  return l;
}
function findOpen(messages, skipped) {
  const answered = new Set(messages.filter(m => m.reply).map(m => m.reply.n));
  const l = messages.filter(
    m =>
      m.from !== 'user' &&
      !m.cut &&
      !answered.has(m.n) &&
      !skipped.includes(m.n) &&
      m.text.includes('```ask') &&
      askBlocks(m.text).some(b => b.some(q => !already(messages, q, m.n))),
  );
  const first = m => askBlocks(m.text)[0]?.[0]?.q ?? '';
  return l.filter((m, i) => !l.slice(i + 1).some(x => alike(first(m), first(x))));
}
