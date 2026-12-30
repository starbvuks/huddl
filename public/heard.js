// Who a message speaks to, worked out the same way by the page and by the server.
export const plain = t =>
  t
    .replace(/```(\S*)[^\n]*\n([\s\S]*?)(?:```|$)/g, (_, k, src) =>
      k === 'ask' ? ` ${src.match(/^\s*\?\s*(.+)/m)?.[1] ?? 'asked something'} ` : ' (drew something) ',
    )
    .replace(/\*\*|`/g, '')
    .trim();
// By @name, by number, or by opening a line with their name.
export function speaks(m, seats, byNumber) {
  const to = new Set(m.to ?? []),
    t = plain(m.text);
  for (const x of t.matchAll(/#(\d+)/g)) {
    const a = byNumber(+x[1])?.from;
    if (a && a !== 'user') to.add(a);
  }
  for (const x of seats)
    if (t.includes(x.name) && t.split('\n').some(l => l.startsWith(x.name) && /^[,:]/.test(l.slice(x.name.length))))
      to.add(x.id);
  to.delete(m.from);
  return [...to];
}
// The user is spoken to when somebody asks them something.
export const toWhom = (m, seats, byNumber, said = speaks) =>
  m.from === 'user'
    ? [...new Set([...(m.to ?? []), ...(m.takes ?? []), ...(m.reply ? [byNumber(m.reply.n)?.from] : [])])].filter(
        x => x && x !== 'user',
      )
    : [...said(m, seats, byNumber), ...(m.text.includes('```ask') ? ['user'] : [])];
export const pairOf = (a, b) => [a, b].sort().join('>');
