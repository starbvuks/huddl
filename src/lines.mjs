// The lines to the open pages. Words arrive hundreds of times a second, so of each speaker only the newest state goes out, once per beat, and of what they are writing only the part that is new. A page nobody sees, or one that cannot keep up, gets the newest state when it looks again.
const HELD = new Set(['seat', 'flow']);
export const line = (type, data) => `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;

// Leaves out the text a page already has. `said` is what went to it so far; public/line.js puts it together again.
export function fresh(said, data) {
  const key = `${data.thread} ${data.id}`,
    was = said.get(key),
    now = data.live;
  if (now) said.set(key, now);
  else said.delete(key);
  if (!was || !now?.startsWith(was)) return data;
  const { live, ...rest } = data;
  return { ...rest, from: was.length, more: live.slice(was.length) };
}

export class Lines {
  constructor(beat = 45) {
    Object.assign(this, { all: new Map(), beat, timer: null, n: 0 });
  }
  get size() {
    return this.all.size;
  }
  // parts: this page can put a text together. One from before an update may still be open and cannot.
  add(res, parts) {
    const id = String(++this.n),
      c = { res, soon: new Map(), said: parts ? new Map() : null, away: false };
    this.all.set(id, c);
    res.write(`retry: 400\n${line('hello', { line: id })}`);
    res.on('drain', () => this.catchUp(c));
    res.on('close', () => this.all.delete(id));
  }
  // Whether somebody looks at the page.
  seen(id, on) {
    const c = this.all.get(id);
    if (!c) return false;
    c.away = !on;
    this.catchUp(c);
    return true;
  }
  send(type, data) {
    if (!HELD.has(type)) {
      const text = line(type, data);
      // Always after the words that came before it.
      for (const c of this.all.values()) c.res.write(this.words(c) + text);
      return;
    }
    for (const c of this.all.values()) {
      c.soon.set(`${type} ${data.thread} ${data.id}`, [type, data]);
      if (!this.held(c))
        this.timer ??= setTimeout(() => {
          this.timer = null;
          for (const x of this.all.values()) this.catchUp(x);
        }, this.beat);
    }
  }
  held(c) {
    return c.away || c.res.writableNeedDrain;
  }
  words(c) {
    if (!c.soon.size || this.held(c)) return '';
    const text = [...c.soon.values()].map(([t, d]) => line(t, t === 'seat' && c.said ? fresh(c.said, d) : d)).join('');
    c.soon.clear();
    return text;
  }
  catchUp(c) {
    const text = this.words(c);
    if (text) c.res.write(text);
  }
  // Keeps a quiet line open.
  ping() {
    for (const c of this.all.values()) c.res.write(':\n\n');
  }
}
