// Where something that pops up goes: at what was pressed, and whole on the screen.
/**
 * `a` is the box of what was pressed. A right-click marks a point, which has no size and is a place all the same: only
 * `gone` says that there is nothing to hang on. Then, and for a window of its own (`mid`), it is the middle of `feed`.
 * @param {{ a: { left: number, top: number, right: number, bottom: number, width: number }, gone?: boolean, mid?: boolean,
 *   up?: boolean, end?: boolean, w: number, h: number, W: number, H: number, feed?: { left: number, width: number } | null }} o
 */
export function spot({ a, gone = false, mid = false, up = false, end = false, w, h, W, H, feed = null }) {
  if (mid || gone) {
    const [left, width] = feed?.width ? [feed.left, feed.width] : [0, W];
    return {
      left: Math.max(8, Math.min(left + (width - w) / 2, W - w - 8)),
      // Never in the corner, where the buttons of the window are.
      top: Math.max(48, Math.min(H * 0.13, H - h - 8)),
      from: '50% 0',
    };
  }
  const left = Math.min(Math.max(8, end || a.left + w > W - 8 ? a.right - w : a.left), W - w - 8),
    above = up || a.bottom + h + 12 > H;
  return {
    left,
    top: Math.min(Math.max(8, above ? a.top - h - 6 : a.bottom + 6), Math.max(8, H - h - 8)),
    from: `${a.left - left + a.width / 2}px ${above ? '100%' : '0'}`,
  };
}
