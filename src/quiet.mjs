// The user is at this Mac while the models work on it. What their commands open (a test with a window of its own, a browser that
// takes pictures) stays off the screen: a small helper (mac/quiet.swift) hides it the moment it shows up. Without the helper
// everything still works, only the windows show.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const HELPER = process.env.HUDDL_QUIET || fileURLToPath(new URL('../bin/huddl-quiet', import.meta.url)),
  AWAY = 120, // seconds without a key or the mouse, and nobody is looking
  TRIES = 3;
export const NOTE =
  'Huddl kept a window this opened off the screen, because the user is working on this Mac. For a picture of a page use the tool canvas with shot. For work that needs a real window, run it with screen.';

export class Quiet {
  /** @param {{ on: () => boolean, helper?: string, start?: typeof spawn }} o */
  constructor({ on, helper = HELPER, start = spawn }) {
    this.wanted = on;
    this.helper = helper;
    this.start = start;
    this.child = null;
    this.tries = 0;
    this.shown = new Set();
    this.watched = new Map(); // the first process of a command, and what was hidden below it
    this.asked = [];
    this.trusted = null;
  }
  // Starts or stops it, as the setting says.
  look() {
    if (!this.wanted()) return this.stop();
    if (this.child || this.tries >= TRIES || !existsSync(this.helper)) return;
    const c = this.start(this.helper, [String(process.pid)], { stdio: ['pipe', 'pipe', 'ignore'] });
    this.child = c;
    c.stdin.on('error', () => {});
    createInterface({ input: c.stdout }).on('line', l => this.hear(l));
    const gone = () => {
      if (this.child !== c) return;
      this.child = null;
      for (const ok of this.asked.splice(0)) ok(0);
      this.tries++;
      setTimeout(() => this.look(), 2000).unref();
    };
    c.on('error', gone);
    c.on('exit', gone);
    for (const p of this.shown) this.say('show', p);
  }
  stop() {
    const c = this.child;
    this.child = null;
    c?.kill();
  }
  say(what, pid = 0) {
    this.child?.stdin.write(`${what} ${pid}\n`);
  }
  hear(line) {
    const [what, ...rest] = line.split(' ');
    if (what === 'hidden') for (const p of rest[0].split('<')) this.watched.get(+p)?.add(rest.slice(1).join(' '));
    if (what === 'idle') this.asked.shift()?.(+rest[0]);
    if (what === 'trusted') this.trusted = rest[0] === 'true';
  }
  // What this process and everything below it opens may be seen: the user's own terminal, for one.
  show(pid) {
    if (!pid) return () => {};
    this.shown.add(pid);
    this.say('show', pid);
    return () => {
      this.shown.delete(pid);
      this.say('hide', pid);
    };
  }
  // Follows one command. What it gives back ends that, and says whether something was hidden.
  watch(pid) {
    const names = new Set();
    this.watched.set(pid, names);
    return () => {
      this.watched.delete(pid);
      return names.size > 0;
    };
  }
  // Nobody has touched this Mac for a while.
  async away() {
    if (!this.child) return false;
    const idle = await new Promise(ok => {
      this.asked.push(ok);
      this.say('idle');
    });
    return idle >= AWAY;
  }
}
