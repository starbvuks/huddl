// The written part of the recap, in the shape the page lays out: one sentence, what came of it, where they differ, what could come next. Used by the server and the page.
const clip = (v, n) => {
    const s = String(v ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    return s.length > n ? `${s.slice(0, n).replace(/\s\S*$/, '')} …` : s;
  },
  list = v => (Array.isArray(v) ? v : []),
  bare = s => clip(s, 400).replace(/\*\*|^[-•*]\s+/g, '');
// A number that points at a message stands beside the line, not in it. One in the middle of a sentence stays where it is.
const line = (text, n, last) => {
  const s = bare(text),
    at = +(Number.isInteger(n) ? n : (s.match(/#(\d+)\b/)?.[1] ?? 0)),
    t = s
      .replace(/\s*[([](?:see )?#\d+(?:(?:,| and|, and)? #\d+)*[)\]]/gi, '')
      .replace(/,? see #\d+(?=[.!?]?$)/i, '')
      .trim();
  return t ? { text: clip(t, 260), ...(at > 0 && at <= last ? { n: at } : {}) } : null;
};
export function cleanGist(p, last = Infinity) {
  const lead = clip(bare(p?.lead), 220);
  if (!lead) return null;
  const some = (v, n) =>
    list(v)
      .map(x => (typeof x === 'string' ? line(x, null, last) : line(x?.text, x?.n, last)))
      .filter(Boolean)
      .slice(0, n);
  const split = list(p.split)
    .map(x => {
      const l = line(x?.about, x?.n, last),
        sides = list(x?.sides)
          .map(s => ({ name: clip(s?.name, 40).replace(/^@/, ''), says: clip(bare(s?.says), 180) }))
          .filter(s => s.name && s.says)
          .slice(0, 3);
      return (
        l && {
          about: l.text,
          sides,
          ...(x?.settle ? { settle: clip(bare(x.settle), 180) } : {}),
          ...(l.n ? { n: l.n } : {}),
        }
      );
    })
    .filter(Boolean)
    .slice(0, 2);
  return { lead, points: some(p.points, 5), split, next: some(p.next, 3) };
}
// What a model sent back. Some put a fence or a word around what they were asked for.
export function readGist(raw, last) {
  const s = String(raw ?? ''),
    a = s.indexOf('{'),
    b = s.lastIndexOf('}');
  if (a < 0 || b < a) return null;
  try {
    return cleanGist(JSON.parse(s.slice(a, b + 1)), last);
  } catch {
    return null;
  }
}
// Recaps from before there were parts: a first line, then headings with short lines under them.
export function oldGist(text, last) {
  const out = { lead: '', points: [], split: [], next: [] };
  let into = 'points';
  for (const raw of String(text ?? '').split('\n')) {
    const l = raw.trim();
    if (!l) continue;
    if (!/^[-•*]\s/.test(l)) {
      const t = l.replace(/^#+\s*|\*\*|:\s*$/g, '');
      if (!out.lead) {
        out.lead = t;
        continue;
      }
      if (t.length > 60) {
        out.points.push(t);
        continue;
      }
      into = /disagree|differ/i.test(t) ? 'split' : /next|could do/i.test(t) ? 'next' : 'points';
    } else if (!out.lead) out.lead = l.replace(/^[-•*]\s*/, '');
    else out[into].push(into === 'split' ? { about: l } : l);
  }
  return cleanGist(out, last);
}
export const gistOf = (d, last) => (d ? (d.parts ? cleanGist(d.parts, last) : oldGist(d.text, last)) : null);
// The same as plain text: what an older Huddl shows, and what the next recap starts from.
export function gistText(g) {
  const at = x => (x.n ? ` (#${x.n})` : ''),
    part = (t, l) => (l.length ? `\n\n${t}\n${l.map(x => `- ${x}`).join('\n')}` : '');
  return (
    g.lead +
    part(
      'What came out of it',
      g.points.map(x => x.text + at(x)),
    ) +
    part(
      'Where they disagree',
      g.split.map(
        x =>
          `${x.about}${x.sides.length ? `: ${x.sides.map(s => `${s.name}: ${s.says}`).join(' ')}` : ''}${x.settle ? ` What would settle it: ${x.settle}` : ''}${at(x)}`,
      ),
    ) +
    part(
      'What you could do next',
      g.next.map(x => x.text + at(x)),
    )
  );
}
