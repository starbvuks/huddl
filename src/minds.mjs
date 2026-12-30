// Everyone's conversation is on the disk of their provider. Which one belongs to whom is kept here, so that after a restart
// each of them goes on in their own instead of starting empty and reading the whole chat again. Only ids and counts, no text.
import { createHash } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
const SAVE_MS = 10_000,
  OLD_MS = 14 * 86_400_000; // the providers clear out old conversations themselves
export const print = text => createHash('sha256').update(String(text)).digest('hex').slice(0, 16);
export class Minds {
  constructor({ file, threads, now = Date.now }) {
    this.file = file;
    this.threads = threads;
    this.now = now;
    this.last = '';
    this.timer = undefined;
  }
  start() {
    this.timer = setInterval(() => this.save(), SAVE_MS);
    this.timer.unref();
  }
  save() {
    const all = {};
    for (const t of this.threads.values()) {
      if (t.meta.archived) continue;
      const m = t.minds();
      if (Object.keys(m).length) all[t.id] = m;
    }
    const s = JSON.stringify(all);
    if (s === this.last) return;
    try {
      writeFileSync(`${this.file}.new`, `{"at":${this.now()},"all":${s}}`, { mode: 0o600 });
      renameSync(`${this.file}.new`, this.file);
      this.last = s;
    } catch (e) {
      console.error('Could not keep who is in which conversation:', e.message);
    }
  }
  // How many go on where they were.
  restore() {
    try {
      const { at, all } = JSON.parse(readFileSync(this.file, 'utf8'));
      if (this.now() - at > OLD_MS) return 0;
      return Object.entries(all).reduce((n, [id, m]) => n + (this.threads.get(id)?.remind(m) ?? 0), 0);
    } catch {
      return 0;
    }
  }
  close() {
    clearInterval(this.timer);
    this.save();
  }
}
