// Until when somebody is on ice, in words. The page and the server say it the same way.
const HOUR = 3600_000,
  two = n => String(n).padStart(2, '0'),
  day = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
export const MORNING = 9;
// The next nine o'clock that comes after a night: at two in the morning that is today's.
export const morning = (now = Date.now()) => {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + (d.getHours() < 5 ? 0 : 1), MORNING).getTime();
};
export function untilSays(until, now = Date.now()) {
  if (!until) return '';
  const d = new Date(until),
    days = Math.round((day(d) - day(new Date(now))) / (24 * HOUR)),
    at = `${two(d.getHours())}:${two(d.getMinutes())}`;
  return days === 0
    ? at
    : days === 1
      ? `tomorrow at ${at}`
      : days > 1 && days < 7
        ? `${d.toLocaleDateString('en-GB', { weekday: 'long' })} at ${at}`
        : `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' }) })} at ${at}`;
}
// "on ice until 14:30", or without an end when the user brings them back.
export const iceSays = (ice, now) =>
  ice?.budget
    ? ice.out
      ? `out of ${ice.budget} usage${ice.until ? `, back ${untilSays(ice.until, now)}` : ''}`
      : ice.blind
        ? `on ice: the ${ice.budget} meter cannot be read`
        : `at your ${ice.budget} budget${ice.until ? ` until ${untilSays(ice.until, now)}` : ''}`
    : ice?.until
      ? `on ice until ${untilSays(ice.until, now)}`
      : 'on ice until you bring them back';
// How much is left, short enough for a corner of a face.
export function left(until, now = Date.now()) {
  if (!until) return '';
  const min = Math.max(1, Math.ceil((Date.parse(until) - now) / 60_000));
  return min < 60
    ? `${min} min`
    : min < 24 * 60
      ? (h => `${h} h${min % 60 && min < 600 ? ` ${min % 60} min` : ''}`)(Math.floor(min / 60))
      : (d => `${d} ${d === 1 ? 'day' : 'days'}`)(Math.round(min / 1440));
}
// Who on ice a message speaks to: by @name, or by opening a sentence with their name. Everyone at once is not them in particular.
export function calledOnIce(text, seats) {
  const cold = seats
      .filter(s => s.ice)
      .flatMap(s => [s.name, ...(s.known ?? [])].filter(Boolean).map(name => [s.id, name.toLowerCase()]))
      .sort((a, b) => b[1].length - a[1].length),
    warm = seats.filter(s => !s.ice).map(s => s.name.toLowerCase()),
    hit = new Set();
  let t = String(text).toLowerCase();
  for (const n of warm.sort((a, b) => b.length - a.length))
    if (cold.some(([, c]) => n.startsWith(c))) t = t.replaceAll(`@${n}`, ' '); // "@Fern 2" is not Fern
  for (const [id, n] of cold) {
    const at = `@${n}`,
      says = new RegExp(
        `(?:^|[.!?;\\n]\\s*|\\b(?:hey|ok|okay)[,:]?\\s+)${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[,:]`,
      );
    if (t.includes(at)) {
      hit.add(id);
      t = t.replaceAll(at, ' ');
    } else if (says.test(t)) hit.add(id);
  }
  return seats.filter(s => hit.has(s.id)).map(s => s.id);
}
