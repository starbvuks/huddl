// Which folder somebody means by what they typed: forgiving about spaces, dashes, order and typing mistakes.

const DAY = 864e5;
/** Words of a name: `blue-Moonstone_app` is blue, moonstone, app. */
export const words = s =>
  String(s ?? '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, '$1 $2')
    .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
/** How many slips lie between two words, two letters the wrong way round being one. Stops counting above `most`. */
export function slips(a, b, most = 2) {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let two = [],
    one = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      row[j] = Math.min(one[j] + 1, row[j - 1] + 1, one[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], two[j - 2] + 1);
      least = Math.min(least, row[j]);
    }
    if (least > most) return most + 1;
    two = one;
    one = row;
  }
  return one[b.length];
}
const allowed = w => (w.length < 4 ? 0 : w.length < 8 ? 1 : 2);
// How well one typed word fits one word of a name: whole, its beginning, somewhere in it, or with a slip.
const fit = (q, w) => {
  if (q === w) return 1;
  if (w.startsWith(q)) return 0.86 + 0.1 * (q.length / w.length);
  if (q.length > 2 && w.includes(q)) return 0.6;
  const n = allowed(q);
  if (!n || w.length < 4) return 0;
  const d = Math.min(slips(q, w, n), slips(q, w.slice(0, q.length), n));
  return d <= n ? 0.62 - 0.12 * d : 0;
};
const every = (q, l) => {
  let sum = 0;
  for (const a of q) {
    let best = 0;
    for (const w of l) if ((best = Math.max(best, fit(a, w))) === 1) break;
    if (!best) return 0;
    sum += best;
  }
  return sum / q.length;
};
/** 0 to 100: how well a name fits what was typed. */
export function likeness(q, name) {
  if (!q.length) return 0;
  const l = words(name),
    a = q.join(''),
    b = l.join('');
  if (!b) return 0;
  if (a === b) return 100;
  if (b.startsWith(a)) return 84 + 10 * (a.length / b.length);
  const all = every(q, l);
  let most = all ? 40 + 40 * all + 8 * Math.min(1, q.length / l.length) : 0;
  if (a.length > 2 && b.includes(a)) most = Math.max(most, 62);
  if (
    a.length > 1 &&
    l.length >= a.length &&
    l
      .map(w => w[0])
      .join('')
      .startsWith(a)
  )
    most = Math.max(most, 58);
  const n = allowed(a);
  if (n && !most) {
    const d = slips(a, b, n);
    if (d <= n) most = 66 - 8 * d;
  }
  return most;
}
/**
 * A folder as the finder keeps it.
 * @typedef {{ path: string, name: string, kind?: string, about?: string, repo?: string, origin?: string, titled?: string, of?: string, in?: string,
 *   when?: number, used?: number, times?: number, called?: string[], project: boolean, sure?: boolean }} Place
 */
/** How much the user has to do with a folder, whatever they typed: 0 to about 40. */
export function near(p, now = Date.now()) {
  const fresh = t => (t ? 1 / (1 + Math.max(0, now - t) / DAY / 7) : 0);
  return (
    (p.times ? 12 + Math.min(8, p.times) : 0) +
    12 * fresh(p.used) +
    8 * fresh(p.when) +
    (p.sure ? 4 : 0) -
    (p.of ? 14 : 0) -
    (p.in ? 6 : 0)
  );
}
/** @param {Place[]} list @param {string} typed @param {{ most?: number, home?: string, now?: number }} [o] */
export function rank(list, typed, { most = 40, home = '', now = Date.now() } = {}) {
  const q = words(typed);
  if (!q.length)
    return list
      .filter(p => p.project && !p.of && !p.in)
      .map(p => ({ p, n: near(p, now) }))
      .sort((a, b) => b.n - a.n)
      .slice(0, most)
      .map(x => x.p);
  const out = [];
  for (const p of list) {
    let n = likeness(q, p.name);
    if (p.project) {
      if (p.repo) n = Math.max(n, likeness(q, p.repo) - 3);
      if (p.titled) n = Math.max(n, likeness(q, p.titled) - 6);
      for (const c of p.called ?? []) n = Math.max(n, likeness(q, c) - 10);
      if (n < 50 && p.about) n = Math.max(n, 42 * strict(q, words(p.about)));
      if (n < 64 && p.kind) n = Math.max(n, 64 * strict(q, words(p.kind)));
    }
    // "tiat idea" is the folder idea-room in tiat: the last part has to fit, the rest is where it lies.
    if (n < 60 && q.length > 1) {
      const own = words(p.name),
        above = words(p.path.slice(home && p.path.startsWith(home) ? home.length : 0, -p.name.length || undefined));
      if (q.some(w => every([w], own) > 0.6)) n = Math.max(n, 56 * every(q, [...own, ...above]));
    }
    if (n >= 30) out.push({ p, n: n + near(p, now) * 0.8 + (p.project ? 10 : 0) - p.path.length / 60 });
  }
  return out
    .sort((a, b) => b.n - a.n)
    .slice(0, most)
    .map(x => x.p);
}
// In what a project says about itself only whole words and beginnings count: there are so many of them.
const strict = (q, l) =>
  q.every(a => a.length > 2 && l.some(w => w === a || (a.length > 3 && w.startsWith(a)))) ? 1 : 0;
/** The projects a message speaks of by name: "fix the login in weather bot". Only names that are not everyday words. */
export function spoken(list, text, now = Date.now()) {
  const said = ` ${words(text.slice(0, 2000)).join(' ')} `,
    hits = new Map();
  for (const p of list) {
    if (!p.project || p.of || p.in) continue;
    for (const name of [p.name, ...(p.times || p.used ? [p.repo, ...(p.called ?? [])] : [])]) {
      const w = words(name).filter(x => !/^\d+$/.test(x));
      if (!w.length || (w.length === 1 && (w[0].length < 4 || PLAIN.has(w[0]) || !(p.times || p.used)))) continue;
      const whole = said.includes(` ${w.join(' ')} `) || said.includes(` ${w.join('')} `);
      if (whole) hits.set(p, Math.max(hits.get(p) ?? 0, w.join('').length + near(p, now) / 10));
    }
  }
  return [...hits].sort((a, b) => b[1] - a[1]).map(([p]) => p);
}
const PLAIN = new Set(
  `about app apps api back backend base blog board bot browser build cards chat client code console core data demo design docs
   example examples files folder frontend game games home image images infra landing library main mobile model models music notes
   page pages photo photos plan play project projects research room script scripts server shop site source space stack store
   studio style team template test tests text theme tool tools video videos voice watch web website work world`.split(
    /\s+/,
  ),
);

/**
 * Several folders with the same repository: the one worked in is the project, the others are copies of it.
 * @param {Place[]} list
 */
export function twins(list, now = Date.now()) {
  const by = new Map();
  for (const p of list)
    if (p.project && !p.of && !p.in && p.origin) (by.get(p.origin) ?? by.set(p.origin, []).get(p.origin)).push(p);
  for (const l of by.values()) {
    if (l.length < 2) continue;
    const main = l.reduce((a, b) => {
      const d = near(b, now) - near(a, now);
      return d > 3 || (d > -3 && b.path.length < a.path.length) ? b : a;
    });
    for (const p of l) if (p !== main && !p.times) p.of = main.path;
  }
  return list;
}
