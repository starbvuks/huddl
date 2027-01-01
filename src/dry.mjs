// Out of usage: what a provider says when somebody has used up what their plan or their money gives them, and when that is over.
const MIN = 60_000,
  HOUR = 60 * MIN,
  DAY = 24 * HOUR;
const OUT =
    /\b(?:usage|session|daily|weekly|monthly|hours?|opus|sonnet|haiku|fable) limits?\b|hit your (?:[\w-]+ ){0,2}limit|out of (?:usage|credits|extra usage)|insufficient[_ ](?:quota|balance|credits?|funds)|exceeded your (?:[\w-]+ ){0,3}quota|quota (?:is |was |has been )?(?:exceeded|exhausted|used up)|billing cycle|(?:credit )?balance is too low|switch to an? [\w .-]{2,40} model to (?:keep going|continue)/i,
  // Those are over in a moment, or are about something else.
  NOT = /not your usage limit|temporarily limit|context|max(?:imum)? (?:turns|tokens)/i;
export const ranOut = said => OUT.test(said) && !NOT.test(said);

const NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** When it starts over, as far as the message says so, in ms. Null when it does not. */
export function saidBack(said, now) {
  const s = String(said),
    stamp = s.match(/\|\s*(1\d{9})\b/)?.[1];
  if (stamp) return +stamp * 1000;
  const span = s.match(
    /\b(?:in|after)\s+((?:~?\d+\s*(?:d(?:ays?)?|h(?:ours?|rs?)?|m(?:in(?:ute)?s?)?|s(?:ec(?:ond)?s?)?)\b[\s,]*(?:and\s+)?)+)/i,
  )?.[1];
  if (span) {
    let ms = 0;
    for (const [, n, u] of span.matchAll(/(\d+)\s*([dhms])/gi))
      ms += +n * { d: DAY, h: HOUR, m: MIN, s: 1000 }[u.toLowerCase()];
    return ms ? now + ms : null;
  }
  const at = s.match(
    /(?:resets?|again|until)\s+(?:at\s+|on\s+)?(?:([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?(?:,?\s+(?:at\s+)?)?)?(?:(\d{1,2})(?::(\d{2}))?\s*([ap]m)\b|(\d{1,2}):(\d{2}))?/i,
  );
  if (!at) return null;
  const [, mon, date, year, h12, m12, half, h24, m24] = at,
    month = mon ? NAMES.indexOf(mon.toLowerCase()) : -1;
  if (month < 0 && !half && h24 === undefined) return null;
  const d = new Date(now),
    h = half ? (+h12 % 12) + (/p/i.test(half) ? 12 : 0) : +(h24 ?? 0),
    m = +(m12 ?? m24 ?? 0);
  if (month < 0) {
    d.setHours(h, m, 0, 0);
    if (+d <= now) d.setDate(d.getDate() + 1);
    return +d;
  }
  const y = new Date(year ? +year : d.getFullYear(), month, +date, h, m);
  if (!year && +y < now - DAY) y.setFullYear(y.getFullYear() + 1);
  return +y > now ? +y : null;
}
/** Which meter the message is about, by its name here. */
export const meterOf = said =>
  /(?:5|five)[- ]?hour|session limit/i.test(said)
    ? '5-hour limit'
    : /week/i.test(said)
      ? 'This week'
      : /month|billing cycle/i.test(said)
        ? 'This month'
        : '';
/** Who shares what is used up: everybody on that AI, or only those on the same model. */
export const sharedBy = (provider, model = '') =>
  provider === 'opencode' && model.includes('/') ? model.slice(0, model.indexOf('/') + 1) : model;
export const shares = (scope, model = '') =>
  !scope || scope === model || (scope.endsWith('/') && model.startsWith(scope));
