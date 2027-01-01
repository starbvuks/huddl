// What the user lined up: it waits until the thread is through with the last thing they asked, then goes out by itself, one at a time and in order. Kept with the thread, so it also goes out with the window closed.
import { spoke } from './brought.mjs';
import { randomUUID } from 'node:crypto';
const MOST = 20;
export class Queue {
  constructor({ rooms, say, every = 1200 }) {
    this.rooms = rooms;
    this.say = say;
    if (every) {
      this.clock = setInterval(() => this.beat(), every);
      this.clock.unref?.();
    }
  }
  list(t) {
    return t.meta.queue ?? [];
  }
  set(t, queue) {
    t.commit({ t: 'meta', queue });
    t.send('queue', { queue });
  }
  find(t, id) {
    const q = this.list(t).find(q => q.id === id);
    if (!q) throw new Error('That one already went out.');
    return q;
  }
  // Through with it: nobody is making or sorting anything, and it is quiet. Where they never stop talking, everybody there has had their say on it.
  free(t) {
    if (t.moving || t.lead || t.work?.moving(t).length) return false;
    if (!t.active()) return true;
    const at = t.messages.findLastIndex(spoke),
      said = new Set(t.messages.slice(at + 1).map(m => m.from));
    return at >= 0 && t.heard().every(id => said.has(id));
  }
  // Nothing to wait for: it is an ordinary message. True when it went out at once.
  put(t, b) {
    const text = String(b.text ?? '')
        .trim()
        .slice(0, 40_000),
      files = Array.isArray(b.files) ? b.files.slice(0, 20) : [],
      about = Array.isArray(b.about) ? b.about.slice(0, 12) : [];
    if (!text && !files.length) throw new Error('Say something first.');
    const l = this.list(t);
    if (!l.length && this.free(t)) {
      this.out(t, { text, files, about });
      return true;
    }
    if (l.length >= MOST) throw new Error(`${MOST} messages are waiting already.`);
    this.set(t, [
      ...l,
      {
        id: randomUUID().slice(0, 8),
        text,
        at: new Date().toISOString(),
        ...(files.length ? { files } : {}),
        ...(about.length ? { about } : {}),
      },
    ]);
    return false;
  }
  out(t, q) {
    const wrong = this.say(t, { text: q.text, files: q.files ?? [], about: q.about ?? [] });
    if (wrong) throw new Error(wrong);
  }
  drop(t, id) {
    this.find(t, id);
    this.set(
      t,
      this.list(t).filter(q => q.id !== id),
    );
  }
  now(t, id) {
    const q = this.find(t, id);
    this.drop(t, id);
    this.out(t, q);
  }
  edit(t, id, text) {
    const q = this.find(t, id),
      s = String(text ?? '')
        .trim()
        .slice(0, 40_000);
    if (!s && !q.files?.length) return this.drop(t, id);
    this.set(
      t,
      this.list(t).map(x => (x === q ? { ...q, text: s } : x)),
    );
  }
  move(t, id, to) {
    const q = this.find(t, id),
      l = this.list(t).filter(x => x !== q);
    l.splice(Math.max(0, Math.min(l.length, Math.trunc(+to) || 0)), 0, q);
    this.set(t, l);
  }
  beat() {
    for (const t of this.rooms.threads.values()) {
      const [q] = t.meta.queue ?? [];
      if (!q || t.meta.archived || t.stopped() || !this.free(t)) continue;
      try {
        this.now(t, q.id);
      } catch (e) {
        console.error('A message that was waiting could not go out:', e.message);
      }
    }
  }
}
