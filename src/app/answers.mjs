// How many answers each provider gave here in the last day and week, for the meters. Counted at most once a minute.
const DAY = 864e5,
  FRESH_FOR = 60_000;

export class Answers {
  #last = null;
  /** @param {Map<string, any>} threads */
  constructor(threads) {
    this.threads = threads;
  }
  forget() {
    this.#last = null;
  }
  /** @returns {Record<string, { day: number, week: number }>} */
  count() {
    const now = Date.now();
    if (this.#last && now - this.#last.at < FRESH_FOR) return this.#last.counts;
    const counts = {};
    for (const t of this.threads.values()) {
      const providerOf = new Map(t.meta.seats.map(s => [s.id, s.provider]));
      for (const m of t.messages.toReversed()) {
        const at = +new Date(m.at);
        if (at < now - 7 * DAY) break;
        const p = m.from !== 'user' && providerOf.get(m.from);
        if (!p) continue;
        counts[p] ??= { day: 0, week: 0 };
        counts[p].week++;
        if (at > now - DAY) counts[p].day++;
      }
    }
    this.#last = { at: now, counts };
    return counts;
  }
}
