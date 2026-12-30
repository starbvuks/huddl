// How the work is going, counted from what really happened: every finished step, every job, and who does nothing. No drawing here, so a test can check the numbers.
export const SPAN = 10 * 60_000,
  SLOW = 3 * 60_000,
  LANDED = 10;
const WORK = new Set(['run', 'file', 'browser', 'mac', 'device', 'tool', 'picture', 'past']),
  OVER = new Set(['done', 'failed', 'stopped']),
  BUSY = new Set(['thinking', 'reading', 'writing']);
const ends = new WeakMap(),
  num = x => (typeof x === 'number' ? x : Date.parse(x) || 0);
export const isStep = a => WORK.has(a.kind) && a.by !== 'user' && a.was !== 'You' && a.was !== 'Huddl';
export const startOf = a => num(a.began ?? a.at),
  endOf = a => {
    let t = ends.get(a);
    if (t === undefined) {
      t = startOf(a) + (a.ms || 0);
      ends.set(a, t);
    }
    return t;
  };
export const landedAt = j => num(j.landed ?? j.at);

// c is the open thread. Someone's own row: what they do now, since when, and their finished steps in the last ten minutes. While nobody works the ten minutes end at the last thing that happened, so the numbers stay true without a clock.
export function beat(c, now = Date.now()) {
  const people = new Map(c.seats.map(s => [s.id, { id: s.id, seat: s, now: null, more: 0, steps: [], last: 0 }])),
    over = [],
    jobs = c.jobs ?? [];
  let last = 0,
    stepped = 0,
    held = 0;
  for (const a of c.acts ?? []) {
    if (!isStep(a) && a.state !== 'waiting') continue;
    const p = people.get(a.by);
    if (OVER.has(a.state)) {
      const t = endOf(a);
      over.push(a);
      if (t > stepped) stepped = t;
      if (p && t > p.last) p.last = t;
    } else if (p && a.state === 'waiting') {
      p.now = { kind: 'ask', act: a, from: num(a.at) };
      held++;
    } else if (p && a.state === 'running' && p.now?.kind !== 'ask') {
      if (p.now) p.more++;
      p.now = { kind: a.queued ? 'queue' : 'act', act: a, from: startOf(a) };
    }
  }
  const spoke = new Set(),
    ms = c.messages ?? [];
  for (let i = ms.length; i-- && spoke.size < people.size; ) {
    const p = people.get(ms[i].from);
    if (!p || spoke.has(p.id)) continue;
    spoke.add(p.id);
    p.last = Math.max(p.last, num(ms[i].at));
  }
  for (const v of c.live ?? []) {
    const p = people.get(v.id);
    if (p && !p.now && BUSY.has(v.state))
      p.now = {
        kind: v.state,
        open: v.state === 'reading' ? v.opened?.at(-1) : null,
        from: Math.max(num(v.since ?? 0), p.last) || now,
      };
  }
  for (const p of people.values()) last = Math.max(last, p.last);
  const flow = { wait: [], doing: [], check: [], in: [] };
  for (const j of jobs) {
    const k = { open: 'wait', paused: 'wait', doing: 'doing', check: 'check', done: 'in' }[j.state];
    if (!k) continue;
    flow[k].push(j);
    if (k === 'in') last = Math.max(last, landedAt(j));
  }
  last = Math.max(last, stepped);
  flow.in.sort((a, b) => landedAt(a) - landedAt(b));
  const working = [...people.values()].filter(p => p.now && p.now.kind !== 'ask').length,
    to = working ? now : last,
    from = to - SPAN,
    files = new Set(),
    fresh = over.filter(a => endOf(a) > from).sort((a, b) => endOf(a) - endOf(b));
  for (const a of fresh) {
    people.get(a.by)?.steps.push(a);
    if (a.kind === 'file' && a.state === 'done' && !a.undone) files.add(a.path ?? a.title);
  }
  return {
    people: [...people.values()],
    working,
    held,
    last,
    stepped,
    steps: fresh.length,
    files: files.size,
    landed: flow.in.filter(j => landedAt(j) > from).length,
    flow,
    jobs: Object.values(flow).some(l => l.length),
    open: flow.wait.length + flow.doing.length + flow.check.length,
  };
}
// How long a step took, as a height: a second is a stub, a minute stands tall, anything over five minutes fills it.
export const tall = (ms, max = 14) =>
  Math.round(3 + (max - 3) * Math.min(1, Math.log10(1 + Math.max(0, ms) / 1000) / Math.log10(301)));
export const lasted = ms => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60
    ? `${s}s`
    : s < 3600
      ? `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`
      : `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`;
};
// The newest steps that fit. After a pause of more than a minute there is a gap, so a burst reads as a burst.
export function fit(steps, room, step = 5, gap = 4) {
  const out = [];
  let left = room;
  for (let i = steps.length; i--; ) {
    const apart = i > 0 && startOf(steps[i]) - endOf(steps[i - 1]) > 60_000,
      w = step + (apart ? gap : 0);
    if (left < w) break;
    left -= w;
    out.push({ act: steps[i], apart });
  }
  out.reverse();
  if (out[0]) out[0].apart = false;
  return out;
}
