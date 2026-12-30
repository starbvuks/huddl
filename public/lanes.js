// The columns of the board: worked out from the state each job has anyway, so there is nothing to keep up to date.
import { asksOf, first, requestOf, title } from './parts.js';
export const LANES = [
  ['next', 'Next', 'Nothing is waiting'],
  ['doing', 'Doing', 'Nobody is on anything'],
  ['check', 'Checking', 'Nothing to check'],
  ['done', 'Done', 'Nothing finished yet'],
];
const at = v => (v ? +new Date(v) || 0 : 0),
  began = (a, b) => at(a.began) - at(b.began);
// What the user stopped half way stays with what is being made: it is not new work. A look at the whole is checking, whoever does it; once it is over, what it found is with the parts.
export function laneOf(j) {
  if (['dropped', 'offered'].includes(j.state) || (j.look && j.state === 'done')) return null;
  if (j.state === 'done') return 'done';
  if (j.state === 'open' || (j.state === 'paused' && j.resumeState === 'open')) return 'next';
  return j.look || j.state === 'check' || j.resumeState === 'check' ? 'check' : 'doing';
}
const SORT = {
  next: (a, b) => (a.rank ?? 1e6) - (b.rank ?? 1e6) || at(a.made) - at(b.made),
  doing: began,
  check: began,
  done: (a, b) => at(b.landed ?? b.at) - at(a.landed ?? a.at),
};
// What the user asked for, short enough for a heading. "@Claude you take the lead." is said to somebody, what it is about comes after it.
export function asked(text) {
  const t = String(text ?? '')
      .replace(/(^|\s)@[\p{L}\d_-]+[,:]?/gu, ' ')
      .trim(),
    s = first(t, 90),
    rest = t.replace(/\s+/g, ' ').slice(s.length).trim();
  return /@/.test(text) && rest && !s.endsWith('…') && s.split(' ').length < 10 ? first(rest, 90) : s;
}
// { key, n, groups: [{ key, n, title, jobs }] } for each column. The parts of one request stand together, and get a heading where a column holds more than one request, or another one than the newest that is still being worked on.
export function lanes({ messages, jobs, here }) {
  messages = asksOf(messages);
  const of = new Map(jobs.map(j => [j.id, j.added ? 'added' : (requestOf(j, { messages, jobs, here }) ?? 'other')])),
    on = jobs.filter(laneOf),
    many = new Set(on.map(j => of.get(j.id))).size > 1,
    main = on
      .filter(j => j.state !== 'done')
      .map(j => of.get(j.id))
      .filter(k => typeof k === 'number')
      .sort((a, b) => b - a)[0],
    name = k =>
      k === 'added' ? 'Added by you' : k === 'other' ? 'Other work' : asked(messages.find(m => m.n === k)?.text);
  return LANES.map(([key]) => {
    const l = on.filter(j => laneOf(j) === key).sort(SORT[key]),
      groups = new Map();
    for (const j of l) {
      const k = of.get(j.id);
      if (!groups.has(k))
        groups.set(k, { key: String(k), n: typeof k === 'number' ? k : null, k, title: '', jobs: [] });
      groups.get(k).jobs.push(j);
    }
    if (many) for (const g of groups.values()) if (groups.size > 1 || g.k !== main) g.title = name(g.k);
    return { key, n: l.length, groups: [...groups.values()] };
  });
}
// The first of a column, however its parts are grouped.
export function few(groups, most) {
  let left = most;
  return groups
    .map(g => {
      const jobs = g.jobs.slice(0, Math.max(0, left));
      left -= jobs.length;
      return { ...g, jobs };
    })
    .filter(g => g.jobs.length);
}
// The order after one card was put before another, or behind all of them.
export function placed(ids, id, before) {
  const l = ids.filter(x => x !== id),
    i = before ? l.indexOf(before) : -1;
  l.splice(i < 0 ? l.length : i, 0, id);
  return l;
}
export const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
// What a card can be asked for right now. While it is being checked nobody else can have it, and what is through stays as it is.
export const can = j => ({
  give: ['open', 'doing', 'paused'].includes(j.state) && !j.look,
  words: ['open', 'doing', 'paused'].includes(j.state) && !j.look,
  hold: ['open', 'doing', 'check', 'paused'].includes(j.state),
  move: laneOf(j) === 'next',
});
export { title };
