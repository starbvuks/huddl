// What a turn used, taken from what each provider's own tool reports, put into the same words:
// `in` read for the first time, `hit` read from the cache, `make` saved to the cache, `out` written, `think` the part of
// what was written that was thinking, `cost` in dollars. What a tool does not say is left out, never 0 and never worked out.
//
//   Claude     the end of a turn has the tokens of that turn, without its helpers. Its cost and the tokens by model run on
//              for the whole conversation, and a conversation taken up again or copied starts with what it had.
//   Codex      a total for each of its threads that runs on; its helpers have threads of their own. No cost.
//   OpenCode   and what runs on a key of the user: the tokens of the turn, without its helpers. The cost runs on for the
//              whole conversation, helpers included.
//   Cursor     the tokens of the turn where it may only look. Nothing where it has all its tools.
//   Kimi       nothing: only how full its memory is.
export const PARTS = ['in', 'hit', 'make', 'out', 'think'];
const ALL = ['in', 'hit', 'make', 'out'];

const number = v => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined);
/** Only what is a number. Null when nothing is, or when all of it is 0: no turn uses nothing, so that is no report. */
const known = o => {
  const l = Object.entries(o).filter(([, v]) => number(v) !== undefined);
  return l.some(([k, v]) => k !== 'cost' && v > 0) ? Object.fromEntries(l) : null;
};

export function add(a, b) {
  if (!a || !b) return a ?? b ?? null;
  const sum = { ...a };
  for (const k in b) sum[k] = (sum[k] ?? 0) + b[k];
  return sum;
}
/** How much was added between two totals, or null when they do not follow each other. */
export function grown(now, was) {
  const more = {};
  for (const k in now) {
    more[k] = now[k] - (was[k] ?? 0);
    if (more[k] < 0) return null;
  }
  return more;
}

/* ---------- Claude ---------- */
export const ofClaude = u =>
  known({
    in: u?.input_tokens,
    hit: u?.cache_read_input_tokens,
    make: u?.cache_creation_input_tokens,
    out: u?.output_tokens,
    think: u?.output_tokens_details?.thinking_tokens,
  });
/** What a conversation has used so far, by model. Null when the tool does not say, or lost it in a crash. */
export function totalsOfClaude(m) {
  const by = {};
  for (const [model, u] of Object.entries(m?.modelUsage ?? {})) {
    const x = known({
      in: u?.inputTokens,
      hit: u?.cacheReadInputTokens,
      make: u?.cacheCreationInputTokens,
      out: u?.outputTokens,
    });
    if (x) by[model] = { ...x, ...(number(u.costUSD) === undefined ? {} : { cost: u.costUSD }) };
  }
  return Object.keys(by).length ? { ...(number(m.total_cost_usd) ? { cost: m.total_cost_usd } : {}), by } : null;
}
const whole = by => Object.values(by).reduce((a, { cost: _, ...b }) => add(a, b), null);
const more = (now, was) => {
  if (Object.keys(was.by).some(m => !now.by[m])) return null;
  const by = {};
  for (const m in now.by) {
    const g = grown(now.by[m], was.by[m] ?? {});
    if (!g) return null;
    if (ALL.some(k => g[k])) by[m] = g;
  }
  const cost = now.cost === undefined ? undefined : now.cost - (was.cost ?? 0);
  return cost < 0 ? null : { by, ...(cost === undefined ? {} : { cost }) };
};
const covers = (big, small) => ALL.every(k => (big?.[k] ?? 0) >= (small[k] ?? 0));
/**
 * One turn of Claude. `used` is what it said about the turn itself, `now` the totals at its end, `was` the totals before
 * it: null for a conversation that began with this turn, undefined when nobody knows.
 * Whatever is in the totals and not in the turn was used by helpers, by another model on the way, or to sum up.
 */
// Counting runs inside a turn, so whatever a tool reports, it never ends one: numbers that make no sense count as not reported.
export function turnOfClaude(x) {
  try {
    return splitOfClaude(x);
  } catch (e) {
    console.error('Could not count a turn:', e.message);
    return { used: null, helpers: [] };
  }
}
function splitOfClaude({ used, now, was, model }) {
  if (!used) return { used: null, helpers: [] };
  let part = null;
  if (now) {
    const fresh = more(now, { by: {} });
    // It went on from its totals, or it began at 0 again. The second is only certain when nothing is left over.
    part = was === null ? fresh : was ? more(now, was) : null;
    if (part && !covers(whole(part.by), used)) part = null;
    if (!part && was !== null && ALL.every(k => (whole(fresh.by)[k] ?? 0) === (used[k] ?? 0))) part = fresh;
  }
  if (!part) return { used, helpers: [] };
  let left = used;
  const helpers = [],
    names = Object.keys(part.by).sort((a, b) => same(b, model) - same(a, model));
  for (const m of names) {
    const rest = {};
    for (const k of ALL) {
      const mine = Math.min(left[k] ?? 0, part.by[m][k] ?? 0);
      left = { ...left, [k]: (left[k] ?? 0) - mine };
      if (part.by[m][k] !== undefined) rest[k] = part.by[m][k] - mine;
    }
    if (known(rest)) helpers.push({ model: m, used: rest });
  }
  // The cost is one number for all of it, so it stays with the turn.
  return { used: { ...used, ...(part.cost === undefined ? {} : { cost: part.cost }) }, helpers };
}
const same = (a, b) => (a === b || a.startsWith(`${b}-`) ? 1 : 0);

/* ---------- Codex ---------- */
// What it calls input has the cached part in it, and output the thinking.
export const ofCodex = u =>
  known({
    in:
      number(u?.inputTokens) === undefined
        ? undefined
        : Math.max(0, u.inputTokens - (u.cachedInputTokens ?? 0) - (u.cacheWriteInputTokens ?? 0)),
    hit: u?.cachedInputTokens,
    make: u?.cacheWriteInputTokens || undefined,
    out: u?.outputTokens,
    think: u?.reasoningOutputTokens,
  });
/** Follows the total of each Codex thread, so that what is said twice, or was there before, counts once. */
export class Totals {
  constructor() {
    this.seen = new Map();
  }
  /** What is new since the last time. */
  take(id, { total, last } = {}) {
    const now = ofCodex(total),
      had = this.seen.get(id);
    if (!now) return null;
    this.seen.set(id, now);
    return known((had && grown(now, had)) ?? ofCodex(last) ?? {});
  }
}

/* ---------- Cursor, OpenCode and keys ---------- */
export const ofCursor = u =>
  known({
    in: u?.inputTokens,
    hit: u?.cacheReadTokens,
    make: u?.cacheWriteTokens,
    out: u?.outputTokens,
    think: u?.reasoningTokens,
  });
// The thinking is beside the output when the total says so, and in it otherwise.
export function ofAcp(u) {
  const {
      inputTokens: i,
      outputTokens: o,
      thoughtTokens: think,
      cachedReadTokens: hit,
      cachedWriteTokens: make,
    } = u ?? {},
    beside = think && u.totalTokens === i + o + think + (hit ?? 0) + (make ?? 0);
  return known({ in: i, hit, make, out: beside ? o + think : o, think });
}
