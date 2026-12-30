// What the board shows. A board that keeps everything is a second chat to dig through, so it keeps the few ideas that did something for someone and sets the rest aside. Used by the room and the page.
export const IDEAS = 6,
  QUESTIONS = 6,
  FRESH = 3; // the newest few get a chance before anyone has reacted
const WORTH = { spark: 3, agree: 1, doubt: -1 };
export function kept(board, reactions = []) {
  const at = new Map();
  for (const r of reactions) {
    const l = at.get(r.n);
    l ? l.push(r) : at.set(r.n, [r]);
  }
  const live = board.filter(i => !i.done),
    W = k => WORTH[k] ?? 1,
    worth = i =>
      (at.get(i.n) ?? []).reduce(
        (s, r) => s + (r.by === i.by ? 0 : r.by === 'user' ? 6 * Math.sign(W(r.kind)) : W(r.kind)),
        0,
      ),
    last = live.length - 1;
  const best = (kind, n) => {
    const own = live.filter(i => i.kind === kind && (i.by === 'user' || i.keep)),
      l = live
        .map((i, k) => [i, worth(i) - Math.min(4, (last - k) / 12)])
        .filter(
          ([i]) =>
            i.kind === kind &&
            i.by !== 'user' &&
            !i.keep &&
            (kind === 'question' || worth(i) > 0 || live.indexOf(i) > last - FRESH),
        )
        .sort((a, b) => b[1] - a[1]);
    return new Set([...own, ...l.slice(0, Math.max(0, n)).map(([i]) => i)]);
  };
  const ideas = best('idea', IDEAS),
    questions = best('question', QUESTIONS),
    open = live.filter(i => (i.kind === 'decided' ? false : ideas.has(i) || questions.has(i)));
  return {
    decided: live.filter(i => i.kind === 'decided'),
    open,
    aside: live.filter(i => i.kind !== 'decided' && !open.includes(i)),
    worth,
  };
}
