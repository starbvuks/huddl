// What the others did while somebody had their head down. All of it once filled their whole mind: 827 steps of eight people are 700,000 characters.
// So what touches their own files or jobs is told, and the rest only counted. Who wants more looks it up.
const FEW = 8,
  NEAR = 10,
  ROOM = 6000,
  NAMES = 5,
  MINE = 300;
const paths = a => a.files?.map(f => f.path) ?? (a.path ? [a.path] : []),
  // The same file in two copies of one project differs in front only.
  bare = (a, p) => (a.folder && p.startsWith(`${a.folder}/`) ? p.slice(a.folder.length + 1) : p),
  of = a => paths(a).map(p => bare(a, p)),
  times = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The steps that touch somebody, newest last, and no file twice from the same hands. */
export function touching(t, id, acts) {
  const mine = t.work?.mine?.(t, id) ?? [],
    jobs = new Map((t.work?.jobs?.(t) ?? []).map(j => [j.id, j])),
    kin = j => !!j && mine.some(m => m.id === j.id || t.work.air?.kin(m, j)),
    own = new Set([
      ...t.acts
        .filter(a => a.by === id && a.kind === 'file')
        .slice(-MINE)
        .flatMap(of),
      ...mine.flatMap(m => m.files ?? []),
    ]),
    told = new Set(),
    out = [];
  for (const a of acts.toReversed()) {
    const near =
      a.undone ||
      (a.state === 'denied' && a.note) ||
      (a.kind === 'file' && (of(a).some(f => own.has(f)) || kin(jobs.get(a.job)))) ||
      ['room', 'self', 'taught'].includes(a.kind);
    const key = `${a.by} ${a.kind} ${of(a).join() || a.id}`;
    if (!near || told.has(key)) continue;
    told.add(key);
    out.unshift(a);
    if (out.length === NEAR) break;
  }
  return out;
}
/** Everything else, one line for each of them. */
export function counted(t, acts) {
  const who = new Map();
  for (const a of acts) who.set(a.by, [...(who.get(a.by) ?? []), a]);
  return [...who]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([by, l]) => {
      const is = k => l.filter(a => a.kind === k),
        runs = is('run'),
        bad = runs.filter(a => a.state === 'failed').length,
        changed = [...new Set(is('file').flatMap(of))],
        used = l.length - runs.length - is('file').length;
      const did = [
        runs.length && `ran ${times(runs.length, 'command')}${bad ? ` (${bad} failed)` : ''}`,
        changed.length &&
          `changed ${times(changed.length, 'file')} (${changed.slice(-NAMES).join(', ')}${changed.length > NAMES ? ' and others' : ''})`,
        used && `looked at or used other things ${times(used, 'time')}`,
      ].filter(Boolean);
      return `- ${t.name(by)} ${did.join(', ')}`;
    })
    .join('\n');
}
export function meanwhile(t, id, ids) {
  const acts = ids.map(x => t.acts.find(a => a.id === x)).filter(Boolean);
  if (acts.length <= FEW) return t.report(ids, id, 700);
  const say = a =>
      a.kind === 'file' && a.state === 'done' && !a.undone
        ? `- ${t.name(a.by)} changed ${of(a).join(', ')}`
        : t.report([a.id], id, 400),
    near = touching(t, id, acts);
  while (near.length && near.map(say).join('\n').length > ROOM) near.shift();
  const text = near.map(say).join('\n');
  const rest = counted(
    t,
    acts.filter(a => !near.includes(a)),
  );
  return [text, rest && `${text ? 'Besides' : 'All of it'}, in short, as none of it touches your files:\n${rest}`]
    .filter(Boolean)
    .join('\n');
}
/** Results of their own that came late: the newest whole, the ones before in short, and the oldest not at all. What was said to them always stays. */
export function late(t, id, news, whole = 6000) {
  const steps = news.filter(x => !x.text),
    full = new Set(steps.slice(-4)),
    short = new Set(steps.slice(-14, -4));
  return news
    .filter(x => x.text || full.has(x) || short.has(x))
    .map(x => t.report([x], id, full.has(x) ? whole : 600))
    .join('\n');
}
