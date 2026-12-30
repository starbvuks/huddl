// What a model wrote, taken apart: its words, the lines with + that are for the room (+agree #12, +wrap), and whom it names.
const NOTE = /^\s*\+(idea|question|decided|spark|agree|doubt|wrap|find|give|mine|react)\b:?\s*(.*)$/i;
export const emoji = s =>
  [...new Intl.Segmenter().segment(String(s ?? '').trim())]
    .map(x => x.segment)
    .find(x => /\p{Extended_Pictographic}/u.test(x) && x.length < 16) ?? '';
export const PASSED = /^PASS[.!]?(?:$|\s*\n)/; // a pass with a remark under it is still a pass
// Some models hand in the same answer twice, one under the other, after a step in between. It is said once.
const once = text => {
  const l = text.split(/\n{2,}/),
    half = l.length / 2;
  return l.length % 2 || text.length < 80 || l.slice(0, half).join('\n\n') !== l.slice(half).join('\n\n')
    ? text
    : l.slice(0, half).join('\n\n');
};
export function parsePost(raw) {
  const body = [],
    notes = [];
  for (const line of raw.split('\n')) {
    const m = line.match(NOTE);
    if (!m) {
      body.push(line);
      continue;
    }
    const kind = m[1].toLowerCase(),
      rest = m[2].trim();
    if (kind === 'wrap') notes.push({ kind });
    else if (kind === 'mine') notes.push({ kind, text: rest || 'it' });
    else if (['idea', 'question', 'decided', 'find', 'give'].includes(kind)) {
      if (rest) notes.push({ kind, text: rest });
    } else {
      const as = kind === 'react' ? emoji(rest) : kind;
      if (as) for (const n of rest.matchAll(/#(\d+)/g)) notes.push({ kind: as, n: +n[1] });
    }
  }
  return {
    text: once(
      body
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
        .replace(/(?:(\S)\s*\n|([.!?…)*`])[ \t]+)\s*PASS[.!]?$/, '$1$2'),
    ),
    notes,
  }; // a pass under a real message is only a leftover
}
export const visible = raw => parsePost(raw.replace(/\n\s*\+[^\n]*$/, '').replace(/^\s*\+[^\n]*$/, '')).text;
export function mentions(text, seats) {
  const byLength = seats
      .flatMap(s => [s.name, ...(s.known ?? [])].map(name => ({ id: s.id, name })))
      .sort((a, b) => b.name.length - a.name.length),
    hit = new Set();
  let t = text.toLowerCase();
  if (/@(all|everyone)\b/.test(t)) return seats.map(s => s.id);
  for (const s of byLength) {
    const k = `@${s.name.toLowerCase()}`;
    if (t.includes(k)) {
      hit.add(s.id);
      t = t.replaceAll(k, ' ');
    }
  }
  return seats.filter(s => hit.has(s.id)).map(s => s.id);
}
