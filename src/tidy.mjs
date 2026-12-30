// What puts itself away: threads nobody used for as long as the user said. Archived, never deleted, and only where nothing is going on.
import { clean, DEFAULTS, OPTIONS } from '../public/options.js';

// The settings marked plain in options.js: checked by that list and kept as they are.
const EXTRA = OPTIONS.filter(o => o.plain).map(o => o.k);
export const extra = b => Object.fromEntries(EXTRA.map(k => [k, clean(k, b?.[k])]).filter(([, v]) => v !== undefined));
export const set = (settings, k) => settings[k] ?? DEFAULTS[k];

const DAY = 864e5,
  NAMES = { 1: 'a day', 2: 'two days', 7: 'a week' };
export const spell = n => NAMES[n] ?? `${n} days`;
// list: threads as { meta, summary }. A thread that was brought back counts as used at that moment.
export function unused(list, days, now = Date.now()) {
  if (!days) return [];
  const since = now - days * DAY;
  return list.filter(t => {
    const m = t.meta,
      s = t.summary;
    return (
      !m.archived &&
      !m.pinned &&
      !m.room &&
      !m.side &&
      !m.dm &&
      !m.guest &&
      !m.own &&
      !s.busy &&
      !s.asks &&
      !s.cards &&
      !t.planned &&
      !t.working &&
      Math.max(+new Date(s.at), +new Date(m.created ?? 0), +new Date(m.back ?? 0)) < since
    );
  });
}
