// Work that takes hours: the computer stays awake while they are at it, and a build that was under way when Huddl went down is picked up again when it comes back.
import { spawn } from 'node:child_process';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
const LOOK_MS = 15_000,
  OLD_MS = 12 * 3600_000,
  TRIES = 3,
  STEADY_MS = 10 * 60_000,
  LINGER_MS = 60_000;
export class Going {
  constructor({ file, threads, tell = null, mac = process.platform === 'darwin', now = Date.now }) {
    this.file = file;
    this.threads = threads;
    this.tell = tell;
    this.mac = mac;
    this.now = now;
    this.born = now();
    this.tries = 0;
    this.last = '';
    this.child = null;
    this.on = false;
    this.seen = 0;
  }
  start() {
    this.timer = setInterval(() => {
      this.look();
      for (const t of this.threads.values())
        try {
          t.mind?.();
        } catch (e) {
          console.error('Could not look after a build:', e.message);
        }
    }, LOOK_MS);
    this.timer.unref();
  }
  under() {
    return [...this.threads.values()]
      .filter(t => !t.meta.archived && !t.stopped() && (t.active() || t.pausing) && (t.building() || t.midway().length))
      .map(t => ({ id: t.id, lead: t.lead, busy: t.midway() }));
  }
  look() {
    if (this.now() - this.born > STEADY_MS) this.tries = 0;
    this.write(this.under());
    if ([...this.threads.values()].some(t => t.talking())) this.seen = this.now();
    this.awake(this.now() - this.seen < LINGER_MS);
    this.busy();
  }
  // How many threads somebody works in, for the Windows app: an update can wait until it is none.
  busy() {
    const n = [...this.threads.values()].filter(t => t.active()).length;
    if (n === this.count) return;
    this.count = n;
    this.tell?.({ busy: n });
  }
  write(list) {
    const s = list.length ? JSON.stringify({ at: this.now(), tries: this.tries, list }) : '{}';
    if (s === this.last) return;
    this.last = s;
    try {
      writeFileSync(`${this.file}.new`, s);
      renameSync(`${this.file}.new`, this.file);
    } catch {}
  }
  // Only the computer dozing off by itself is held back. The screen may go dark, and closing the lid still puts it to sleep.
  awake(on) {
    if (on === this.on) return;
    this.on = on;
    if (!this.mac) return void this.tell?.({ awake: on });
    if (!on) {
      this.child?.kill();
      this.child = null;
      return;
    }
    const c = spawn('/usr/bin/caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore' });
    this.child = c;
    c.on('error', () => {});
    c.on('exit', () => {
      if (this.child === c) {
        this.child = null;
        this.on = false;
      }
    });
    c.unref();
  }
  // Taken down on purpose or not, what was being built goes on. Never what the user stopped, never something old, and not over and over when it is what brings Huddl down.
  back() {
    let was;
    try {
      was = JSON.parse(readFileSync(this.file, 'utf8'));
    } catch {
      return [];
    }
    if (!was.list?.length || this.now() - was.at > OLD_MS || (was.tries ?? 0) >= TRIES) return [];
    this.tries = (was.tries ?? 0) + 1;
    return was.list.filter(x => this.threads.get(x.id)?.resume(x)).map(x => x.id);
  }
  close() {
    clearInterval(this.timer);
    this.write(this.under());
    this.awake(false);
  }
}
