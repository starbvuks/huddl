// How much of the computer is really in use. The load average counts everything that wants a moment, also hundreds of tiny programs, and is always 0
// on Windows: on a Mac with many agents it says "six times too much" while half of the processor has nothing to do.
import { execFile } from 'node:child_process';
import { cpus, freemem, totalmem } from 'node:os';
const EVERY_MS = 2000;
const sum = list =>
  list.reduce((n, { times: t }) => ({ idle: n.idle + t.idle, all: n.all + t.idle + t.user + t.nice + t.sys + t.irq }), {
    idle: 0,
    all: 0,
  });
/** From two looks at the processor: the share of it that was in use between them, 0 to 1. */
export const used = (a, b) => (b.all > a.all ? 1 - (b.idle - a.idle) / (b.all - a.all) : 0);
export class Pulse {
  constructor({ look = () => sum(cpus()), everyMs = EVERY_MS, memory = null } = {}) {
    this.look = look;
    this.everyMs = everyMs;
    this.memory = memory;
    this.was = { idle: 0, all: 0 };
    this.part = 0;
    this.level = 0;
    this.asked = 0;
    this.timer = undefined;
  }
  start() {
    if (this.timer) return;
    this.was = this.look();
    this.timer = setInterval(() => this.beat(), this.everyMs);
    this.timer.unref?.();
  }
  beat() {
    const now = this.look();
    this.part = used(this.was, now);
    this.was = now;
  }
  /** 0 to 1. */
  busy() {
    this.start();
    return this.part;
  }
  /** What the system itself says about memory: 0 is fine, 1 is getting tight, 2 is nearly none left. */
  tight() {
    if (this.memory) return this.memory();
    if (process.platform !== 'darwin') {
      const free = freemem() / totalmem();
      return free < 0.07 ? 2 : free < 0.15 ? 1 : 0;
    }
    if (Date.now() - this.asked > 5000) {
      this.asked = Date.now();
      execFile('/usr/sbin/sysctl', ['-n', 'kern.memorystatus_vm_pressure_level'], { timeout: 3000 }, (e, out) => {
        const n = Number(out);
        if (!e && n) this.level = n >= 4 ? 2 : n >= 2 ? 1 : 0;
      });
    }
    return this.level;
  }
}
export const pulse = new Pulse();
