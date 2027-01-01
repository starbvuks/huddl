// The user puts one of them onto another on the map. That is a gesture, not an order: what it is for depends on who the two are, what each is doing and what is going on. Whoever was moved gets exactly that and works it out, as a colleague would who is walked over to somebody's desk.
// - Several in a row are heard as one: somebody put onto five people opens five times in one go, not in five turns.
// - Nobody is interrupted. Whoever is at work hears it while they go on, or right after what they are saying.
// - It lasts. Whoever was moved hears from then on, without being woken and without asking, when the other one finishes something or gets stuck.
import { spoke } from './brought.mjs';
export const GATHER_MS = 2500,
  MOST = 24;
const short = (s, n) => {
  const x = String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return x.length > n ? `${x.slice(0, n - 1)}…` : x;
};
const at = (rooms, top, id) => {
  const p = rooms.people(top).find(p => p.id === id),
    r = p?.in.findLast(r => !r.meta.room?.pair && !r.meta.side);
  return p && { ...p, r, s: r && rooms.seatOf(r, id) };
};
export const links = top => top.meta.links ?? [];
const keep = (top, l) => top.commit({ t: 'meta', links: l.slice(-MOST) });

export function connect(rooms, t, a, b, { ms = rooms.gatherMs ?? GATHER_MS } = {}) {
  const top = rooms.top(t),
    me = at(rooms, top, a),
    to = b === 'user' ? null : at(rooms, top, b);
  if (!me || (b !== 'user' && !to) || a === b) throw new Error('They are not here any more.');
  for (const p of [me, to]) if (p?.seat.ice) throw new Error(`${p.seat.name} is on ice.`);
  if (!me.r) throw new Error(`${me.seat.name} is muted.`);
  const all = (rooms.joining ??= new Map()),
    key = `${top.id} ${a}`,
    q = all.get(key) ?? { list: [], had: links(top) };
  clearTimeout(q.timer);
  if (!q.list.includes(b)) q.list.push(b);
  all.set(key, q);
  q.timer = setTimeout(() => {
    all.delete(key);
    try {
      go(rooms, top, a, q.list);
    } catch (e) {
      console.error('Together:', e.message);
    }
  }, ms);
  q.timer.unref?.();
  if (b !== 'user') {
    keep(top, [...links(top).filter(l => l.a !== a || l.b !== b), { a, b, at: new Date().toISOString() }]);
    top.changed();
  }
  return { busy: !!me.r.run.get(me.s.id)?.busy };
}
// Taken back: within the moment nobody has heard of it, later the two simply stop hearing of each other.
export function part(rooms, t, a, b) {
  const top = rooms.top(t),
    key = `${top.id} ${a}`,
    q = rooms.joining?.get(key);
  if (q) {
    q.list = q.list.filter(x => x !== b);
    if (!q.list.length) {
      clearTimeout(q.timer);
      rooms.joining.delete(key);
    }
  }
  keep(
    top,
    links(top).filter(l => l.a !== a || l.b !== b),
  );
  top.changed();
}

function doing(rooms, top, p) {
  const work = rooms.work?.(),
    j = work?.live(top).filter(j => !j.look && j.by === p.id && ['doing', 'check', 'paused'].includes(j.state)) ?? [],
    run = p.r?.run.get(p.s?.id);
  return j.length
    ? j
        .map(
          j =>
            `${j.state === 'paused' ? 'stands still with' : 'is at'} "${short(j.title, 120)}"${j.note ? ` (${short(j.note, 160)})` : ''}`,
        )
        .join(', ')
    : run?.state === 'error'
      ? 'does not get through to their model at the moment'
      : run?.busy
        ? 'is saying something right now'
        : 'has nothing in hand';
}
export function word(rooms, top, a, list) {
  const me = at(rooms, top, a),
    others = list
      .filter(b => b !== 'user')
      .map(b => at(rooms, top, b))
      .filter(p => p && !p.seat.ice),
    you = list.includes('user');
  if (!me?.r || (!others.length && !you)) return null;
  const about = p => {
    const m = p.r?.messages.findLast(m => m.from === p.s?.id);
    return `- ${p.seat.name} (${p.seat.model}${p.seat.about ? `; ${short(p.seat.about, 200)}` : ''}) ${doing(rooms, top, p)}.${m ? ` Said last, #${m.n}: "${short(m.text, 220)}"` : ''}${p.r && p.r !== me.r ? ` They are in "${p.r.meta.title}": reach them with the tool rooms, action send with their name, or go there if it takes longer.` : !p.r ? ' The user has muted them, so they hear you but do not answer.' : ''}`;
  };
  const asked = top.messages.findLast(spoke),
    before = links(top)
      .filter(l => l.a === a && !list.includes(l.b))
      .map(l => at(rooms, top, l.b)?.seat.name)
      .filter(Boolean);
  return [
    `On the map, the user just took you and put you ${[...others.map(p => p.seat.name), ...(you ? ['themselves'] : [])].join(', then ').replace(/^/, 'onto ')}. They typed nothing with it, because they trust you to see what it is for.`,
    others.map(about).join('\n'),
    `You ${doing(rooms, top, me)}.${me.seat.about ? ` You are here as: ${short(me.seat.about, 200)}` : ''}${asked ? ` The user's last words: "${short(asked.text, 300)}"` : ''}${before.length ? ` They put you together with ${before.join(', ')} earlier.` : ''}`,
    others.length &&
      `Read it the way a colleague would who is walked over to somebody's desk. It can mean talking something through until it is settled, working on it together, helping, taking a part or all of it over, looking hard at what they have, catching up or bringing them up to speed, or holding the threads together if that is what you are here for. What it is comes out of who you both are, what each of you has in hand and what is stuck, missing or contradictory between you. With several people it can be something else for each.`,
    others.length &&
      `Then do it, without explaining the gesture. Go to them by name (@Name) with the thing itself, so that they can act on it at once, and let your first sentence show the user what you made of it. ${others.length > 1 ? 'Reach all of them in one message, with what is for each, and only where there is something for them. ' : ''}Whoever is at work goes on working while they hear you: bring what helps them, ask only what you need. To take work over or share it, use the tool work, so the list says who has it. What you are in the middle of yourself, bring to a good point first. Ask the user only if the two likeliest meanings would undo each other's work.`,
    you &&
      'Pulled over to the user means they want you for a moment: tell them, in a few lines, what matters most from where you stand now. What came out, what worries you, what you need from them. Only what they do not know yet.',
  ]
    .filter(Boolean)
    .join('\n\n');
}
function go(rooms, top, a, list) {
  const text = word(rooms, top, a, list),
    me = text && at(rooms, top, a);
  if (!me) return;
  me.r.go();
  me.r.rest = null;
  const r = me.r.run.get(me.s.id);
  r.left = Math.max(2, r.left);
  for (const b of list) {
    const p = b !== 'user' && at(rooms, top, b),
      x = p?.r?.run.get(p.s.id);
    if (!x || p.seat.ice) continue;
    p.r.quiet(
      p.s.id,
      `The user put ${me.seat.name} and you together on the map. ${me.seat.name} comes to you with something. Go on with what you are doing, and take them up on it as you would with a colleague at your desk.`,
    );
    if (p.r === me.r) {
      x.left = Math.max(1, x.left);
      x.bonus = 0;
    }
  }
  me.r.whisper(me.s.id, text);
  me.r.changed();
}
// The other one finished something or got stuck: whoever was put with them knows it the next time they say or do anything.
export function news(rooms, t, was, j) {
  if (!was || was.state === j.state || j.look) return;
  const top = rooms.top(t),
    by = was.by ?? j.by,
    to = by ? links(top).filter(l => l.b === by && l.a !== by) : [];
  if (!to.length) return;
  const name = at(rooms, top, by)?.seat.name,
    say =
      j.state === 'done'
        ? `finished "${short(j.title, 120)}"${j.result ? `: ${short(j.result, 240)}` : ''}`
        : j.state === 'paused' || (j.state === 'open' && was.state === 'doing')
          ? `stopped at "${short(j.title, 120)}"${j.note ? `: ${short(j.note, 240)}` : ''}`
          : '';
  if (!name || !say) return;
  for (const l of to) {
    const p = at(rooms, top, l.a);
    if (p?.r) p.r.quiet(p.s.id, `${name} ${say}`);
  }
}
