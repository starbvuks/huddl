// What happened between two messages, told the way a person would: one line for each person, with what is different now, the pictures and the pages. The steps themselves stay behind it.
import { story } from './steps.js';
import { HOME, command, first } from './parts.js';
const and = l => (l.length < 3 ? l.join(' and ') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`),
  name = p => String(p).split(/[\\/]/).pop(),
  many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

// Everything one person did for one job between two messages that are meant for the user is one line. What they say to each other does not cut it, a change of hands does.
// real(n): the message is one that stands in full. A group that led to such a message is told there.
export function stretches(groups, { ns, real, passes = [] }) {
  const marks = ns.filter(real),
    before = n => {
      let lo = 0,
        hi = marks.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (marks[mid] <= n) lo = mid + 1;
        else hi = mid;
      }
      return lo ? marks[lo - 1] : 0;
    },
    out = new Map();
  for (const g of groups) {
    if (g.m && real(g.m)) continue;
    const start = g.start ?? g.after,
      again = g.job ? passes.filter(p => p.id === g.job && p.to === g.by && +new Date(p.at) <= g.from).length : 0,
      key = [before(start), g.by, g.job ?? '', again].join('|');
    const s = out.get(key);
    if (s) {
      s.groups.push(g);
      s.to = Math.max(s.to, g.to);
      s.open ||= g.open;
    } else out.set(key, { key, by: g.by, job: g.job, at: start, from: g.from, to: g.to, open: g.open, groups: [g] });
  }
  return [...out.values()];
}
// One stretch in words, without the name in front. Only what says most: what changed, whether it was tried and held, or else what they were looking for.
export function told(s) {
  const files = new Map(),
    pics = new Map(),
    pages = new Set(),
    sum = {};
  let plus = 0,
    minus = 0,
    hidden = 0,
    check = null,
    why = '';
  for (const g of s.groups) {
    for (const f of g.files ?? []) files.set(f.t, { fresh: files.get(f.t)?.fresh ?? f.fresh });
    hidden += Math.max(0, (g.sum.file ?? 0) - (g.files?.length ?? 0));
    plus += g.plus;
    minus += g.minus;
    for (const p of g.pics ?? []) {
      const k = p.f ?? p.p;
      pics.delete(k);
      pics.set(k, p);
    }
    for (const p of g.pages ?? []) {
      pages.delete(p);
      pages.add(p);
    }
    check = g.checks?.at(-1) ?? check;
    why = g.why || why;
    for (const [k, n] of Object.entries(g.sum)) sum[k] = (sum[k] ?? 0) + n;
  }
  const names = [...files.keys()].map(name),
    n = names.length + hidden,
    out = [];
  if (n)
    out.push(
      `${[...files.values()].every(f => f.fresh) && !hidden ? 'wrote' : 'changed'} ${n > 3 ? `${and(names.slice(0, 2)).replace(' and ', ', ')} and ${many(n - 2, 'more file')}` : and(names)}`,
    );
  if (check)
    out.push(
      check.fail
        ? `${check.fail} of ${check.pass + check.fail} checks fail`
        : check.pass > 1
          ? `${check.pass} checks pass`
          : 'the check passes',
    );
  if (sum.picture) out.push(`made ${many(sum.picture, 'picture')}`);
  const sites = [
    ...new Set([...pages].map(p => p.replace(/^https?:\/\/(www\.)?/, '').split(/[/?#]/)[0]).filter(p => !HOME.test(p))),
  ];
  let aim = false;
  if (!out.length) {
    if (why) {
      out.push(command('', why));
      aim = true;
    } else if (sites.length) out.push(sites.length > 3 ? `read ${sites.length} pages` : 'read');
    else if (sum.read) out.push(`looked through ${many(sum.read, 'file')}`);
    else {
      const t = story(sum, 0, 2);
      out.push(t[0].toLowerCase() + t.slice(1));
    }
  }
  return {
    text: out.join(', '),
    aim,
    plus,
    minus,
    bad: !!check?.fail,
    pics: [...pics.values()].slice(-4),
    pages: [...pages].slice(-3),
  };
}

/* ---------- what they say to each other ---------- */
// The names a message opens with are in front of the line already. What is left begins like a sentence.
export function talk(text, names = []) {
  let t = String(text ?? '').trim();
  for (let was = ''; was !== t; ) {
    was = t;
    for (const n of ['everyone', 'all', ...names].sort((a, b) => b.length - a.length))
      if (t.toLowerCase().startsWith(`@${n.toLowerCase()}`) && !/^[\w-]/.test(t.slice(n.length + 1)))
        t = t.slice(n.length + 1).replace(/^\s*(?:[,:;–—-]+|and\b|&)?\s*/, '');
  }
  const line = first(t),
    more =
      t
        .replace(/\s+/g, ' ')
        .replace(/\*\*|`/g, '')
        .trim().length >
      line.length + 2;
  return { line: line && line[0].toUpperCase() + line.slice(1), more };
}
