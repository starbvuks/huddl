// What a command proved, read from what it printed: how many checks passed, and what was committed. Nothing is guessed: no numbers printed, no check claimed.
const RUNS =
  /(?:^|&&|\|\||;|\n|-l?c\s+['"])\s*(?:cd\s+\S+\s*&&\s*)?(?:[A-Za-z_]\w*=\S*\s+)*(?:(?:time|sudo|nice|exec|env|&)\s+|timeout\s+\S+\s+)*((?:npm|pnpm|yarn|bun)(?:\.cmd|\.exe)?\s+(?:run\s+)?(?:t|test\S*|check\S*|e2e\S*|unit\S*)\b|(?:npx(?:\.cmd)?|bunx|pnpm exec|yarn)\s+(?:vitest|jest|mocha|playwright|ava|tap)\b|(?:\S*[\\/])?(?:vitest|jest|mocha|playwright|pytest|rspec|phpunit|tox)\b|node(?:\.exe)?\s+(?:--\S+\s+)*--test\b|(?:python3?|py)(?:\.exe)?\s+-m\s+(?:pytest|unittest)\b|(?:cargo|swift|dotnet|deno|mix)\s+test\b|xcodebuild\b[^\n]*\btest\b|make\s+\S*(?:test|check)\S*)/;
const COLOR = /\x1b\[[\d;]*m/g,
  num = (s, re) => {
    let n = null;
    for (const m of s.matchAll(re)) n = (n ?? 0) + +m[1];
    return n;
  },
  last = (s, re) => [...s.matchAll(re)].at(-1);
// Each runner says it its own way. The first that fits is the one that ran.
function counts(out) {
  let m;
  const s = out.replace(COLOR, '');
  if ((m = last(s, /^(?:#|ℹ) pass (\d+)/gm)))
    return { pass: +m[1], fail: +(last(s, /^(?:#|ℹ) fail (\d+)/gm)?.[1] ?? 0) };
  if (/^test result: /m.test(s))
    return {
      pass: num(s, /^test result: .*?(\d+) passed/gm) ?? 0,
      fail: num(s, /^test result: .*?(\d+) failed/gm) ?? 0,
    };
  if ((m = last(s, /Executed (\d+) tests?, with (?:\d+ tests? skipped and )?(\d+) failures?/g)))
    return { pass: m[1] - m[2], fail: +m[2] };
  if (
    (m =
      last(s, /^\s*Tests:?\s+(?=.*\d+ (?:passed|failed))(.+)$/gm) ??
      last(s, /^=+ (.*\b\d+ (?:passed|failed)\b.*?) =+$/gm) ??
      last(s, /^(\d+ (?:passed|failed)\b.* in [\d.]+.*)$/gm))
  )
    return { pass: +(m[1].match(/(\d+) passed/)?.[1] ?? 0), fail: +(m[1].match(/(\d+) failed/)?.[1] ?? 0) };
  if ((m = last(s, /^\s*(\d+) passing\b/gm)))
    return { pass: +m[1], fail: +(last(s, /^\s*(\d+) failing\b/gm)?.[1] ?? 0) };
  if ((m = last(s, /^\s*(\d+) passed \([\d.]+m?s?.*\)/gm)))
    return { pass: +m[1], fail: +(last(s, /^\s*(\d+) failed$/gm)?.[1] ?? 0) };
  return null;
}
const kept = new WeakMap(),
  once = (a, k, make) => {
    let c = kept.get(a);
    if (!c || c.state !== a.state || c.out !== a.out) {
      c = { state: a.state, out: a.out };
      kept.set(a, c);
    }
    return k in c ? c[k] : (c[k] = make());
  };
const over = a => a.kind === 'run' && (a.state === 'done' || a.state === 'failed') && !!a.out;
export const checkOf = a =>
  !over(a)
    ? null
    : once(a, 'check', () => {
        const m = String(a.title).match(RUNS),
          n = m && counts(String(a.out));
        if (!n || !(n.pass + n.fail)) return null;
        const by = m[1].replace(/\s+/g, ' ').trim();
        return { key: by, by: by.length > 60 ? `${by.slice(0, 60)}…` : by, ...n };
      });
export const commitOf = a =>
  !over(a)
    ? null
    : once(a, 'commit', () => {
        if (!/\bgit\b[^\n|;]*\bcommit\b/.test(a.title)) return null;
        const m = [
          ...String(a.out).matchAll(/^\[([^\]\s]+|detached HEAD)(?: \(root-commit\))? ([0-9a-f]{7,40})\] (.+)$/gm),
        ].at(-1);
        return m ? { on: m[1], at: m[2].slice(0, 9), t: m[3].slice(0, 120) } : null;
      });
