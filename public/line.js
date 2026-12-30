// The window's one line to the server. It reads every event once for everybody, puts together the text that comes in parts, and says when nobody looks, so nothing is sent for nothing. What it needs is in src/lines.mjs.
export class Line extends EventTarget {
  constructor() {
    super();
    this.onerror = null;
    this.types = new Set();
    this.said = new Map();
    this.hear = e => this.heard(e.type, JSON.parse(e.data));
    this.open();
    document.addEventListener('visibilitychange', () => this.seen());
  }
  get readyState() {
    return this.source.readyState;
  }
  open() {
    this.source = new EventSource('/events?parts');
    this.source.onerror = () => {
      this.onerror?.();
      this.dispatchEvent(new Event('error'));
    };
    for (const t of new Set(['hello', ...this.types])) this.source.addEventListener(t, this.hear);
  }
  addEventListener(type, f, o) {
    if (type !== 'error' && type !== 'hello' && !this.types.has(type)) {
      this.types.add(type);
      this.source.addEventListener(type, this.hear);
    }
    super.addEventListener(type, f, o);
  }
  heard(type, data) {
    if (type === 'hello') {
      this.id = data.line;
      this.said.clear();
      if (document.hidden) this.seen();
    }
    if (type === 'seat' && !this.whole(data)) {
      // A part is missing. A new line begins with everything.
      this.source.close();
      return this.open();
    }
    this.dispatchEvent(new MessageEvent(type, { data }));
  }
  whole(d) {
    const key = `${d.thread} ${d.id}`;
    if (d.more !== undefined) {
      const was = this.said.get(key) ?? '';
      if (was.length !== d.from) return false;
      d.live = was + d.more;
      delete d.more;
      delete d.from;
    }
    if (d.live) this.said.set(key, d.live);
    else this.said.delete(key);
    return true;
  }
  seen() {
    if (this.id)
      fetch('/api/line', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: this.id, seen: !document.hidden }),
      }).catch(() => {});
  }
}
