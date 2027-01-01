// One computer, many hands. Whole builds and test runs take turns: three at once finish sooner than nine at once, and nothing else on the computer suffers.
// Many of them use one core each, though. So while somebody waits and the processor has room, one more begins every two seconds, up to `top`.
import { readFileSync, statSync } from 'node:fs';
import { availableParallelism, homedir } from 'node:os';
import path from 'node:path';
import { pulse } from './pulse.mjs';
const HEAVY =
  /\b(?:vitest|jest|pytest|playwright|cypress|xcodebuild|tsc|webpack|gradlew?|mvn)\b|\bnode\s+(?:--?\S+\s+)*--test\b|\bswift\s+(?:build|test)\b|\bcargo\s+(?:build|test|check|clippy)\b|\bgo\s+(?:build|test|vet)\b|\b(?:next|vite|turbo|electron-builder)\s+build\b|\b(?:npm|pnpm|yarn|bun)(?:\.cmd|\.exe)?\s+(?:run\s+)?(?:-\S+\s+)*(?:test|build|typecheck|lint|check|e2e)\b|\bdocker\s+(?:compose\s+)?build\b|\bdotnet\s+(?:build|test|publish)\b|\bmsbuild\b/;
const STAYS =
  /&\s*(?:$|\n|disown|echo)|\bnohup\b|--watch\b|\b(?:next|vite|astro)\s+(?:dev|start|preview)\b|\b(?:npm|pnpm|yarn|bun)(?:\.cmd|\.exe)?\s+(?:run\s+)?(?:dev|start|serve|preview)\b|\bStart-(?:Job|Process)\b(?![^;|\n]*-Wait\b)/i;
// What compiles for minutes stands in a line of its own, so a check of two seconds never waits for it.
const LONG =
  /\b(?:xcodebuild|gradlew?|mvn)\b|\bswift\s+(?:build|test)\b|\bcargo\s+(?:build|test|check|clippy)\b|\bdocker\s+(?:compose\s+)?build\b/;
// What drives a phone in a simulator. One of those takes a quarter of the memory, so they go one after another.
const PHONE =
  /\bxcodebuild\b(?:[^;&|\n]|\\\n)*\stest(?:-without-building)?\b|\bmaestro\s+(?:[^;&|\n]*\s)?test\b|\bsimctl\s+boot\s|\bconnected\w*AndroidTest\b/;
// Something that is only being looked for or written down is not being run.
const bare = c =>
  String(c)
    .replace(/<<-?\s*(['"]?)(\w+)\1[\s\S]*?\n\s*\2\b/g, ' ')
    .replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, ' ');
export const heavy = command => {
  const c = bare(command);
  return (
    HEAVY.test(c) &&
    !STAYS.test(c) &&
    !/^\s*(?:(?:cd|Set-Location)\s+\S+\s*(?:&&|;)\s*)?(?:rg|grep|cat|sed|ls|find|git|which|echo|man|findstr|dir|type|where|gci|gc|sls|Select-String|Get-\w+)\b[^&;|]*$/i.test(
      c,
    )
  );
};
export const long = command => LONG.test(bare(command));
export const phone = command => PHONE.test(bare(command)) && !/platform=macOS\b/.test(command);
/** A command with what the project's own scripts in it do, so a test run behind a name of its own is seen as one. */
export function spelt(command, cwd) {
  const own = [
    ...bare(command).matchAll(
      /(?:^|[;&|(]|\b(?:sh|bash|zsh|env|time|exec|then|do|call)\s|\s-File\s)\s*((?:~?\.{0,2}[\\/])?[\w.@+\\/-]+\.(?:sh|bash|zsh|command|ps1|cmd|bat))\b/gi,
    ),
  ].map(m => m[1]);
  const text = [...new Set(own)].slice(0, 4).map(f => {
    try {
      const at = path.resolve(cwd || '/', f.replace(/^~(?=[\\/])/, homedir()));
      return statSync(at).size < 200_000 ? readFileSync(at, 'utf8').replace(/^\s*(?:#|::|@?rem\b).*$/gim, '') : '';
    } catch {
      return '';
    }
  });
  return [command, ...text].join('\n');
}
const ROOM = 0.75,
  FULL = 0.95;
export class Turns {
  constructor({
    most = Math.max(2, Math.round(availableParallelism() / 6)),
    top = most,
    now = pulse,
    everyMs = 2000,
    longMs = 15 * 60_000,
    both = { has: new Map(), lines: [] },
  } = {}) {
    this.most = most;
    this.top = top;
    this.now = now;
    this.everyMs = everyMs;
    this.longMs = longMs;
    this.both = both;
    this.has = both.has;
    this.on = new Set();
    this.line = [];
    both.lines.push(this);
  }
  // When the computer has nothing left, one less at once. Never fewer than one.
  room() {
    return Math.max(1, this.most - (this.now.busy() > FULL || this.now.tight() > 1 ? 1 : 0));
  }
  // Whoever still waits gets in one by one as long as there is room, so that what each of them takes is seen before the next begins.
  more() {
    if (this.clock || !this.line.length || this.on.size >= this.top) return;
    this.clock = setTimeout(() => {
      this.clock = null;
      const tight = this.now.tight(),
        top = tight > 1 ? 0 : tight ? Math.min(this.top, this.most + 2) : this.top;
      this.next(this.on.size < top && this.now.busy() < ROOM);
    }, this.everyMs);
    this.clock.unref?.();
  }
  // Resolves with a function that gives the turn back. Nobody keeps one for good. Whoever has a turn, here or in the other line, gets in with everything else they start: some begin none of several commands before all of them may go, and would wait for themselves.
  take(gone = () => false, who = null) {
    return new Promise(ok => {
      this.line.push({ ok, gone, who });
      this.next();
    });
  }
  let(x, counts) {
    const key = {};
    let clock,
      on = true;
    const back = () => {
      clearTimeout(clock);
      if (!on) return;
      on = false;
      this.on.delete(key);
      if (x.who) {
        const n = this.has.get(x.who) - 1;
        n > 0 ? this.has.set(x.who, n) : this.has.delete(x.who);
      }
      this.next();
    };
    clock = setTimeout(back, this.longMs);
    clock.unref?.();
    if (counts) this.on.add(key);
    if (x.who) this.has.set(x.who, (this.has.get(x.who) ?? 0) + 1);
    x.ok(back);
    if (x.who) for (const l of this.both.lines) if (l !== this && l.line.some(y => y.who === x.who)) l.next();
  }
  next(extra = false) {
    this.line = this.line.filter(x => {
      if (!x.gone()) return true;
      x.ok(() => {});
      return false;
    });
    for (;;) {
      const own = this.line.findIndex(x => x.who && this.has.has(x.who));
      if (own >= 0) {
        this.let(this.line.splice(own, 1)[0], false);
        continue;
      }
      if (!this.line.length) return;
      if (this.on.size >= this.room()) {
        if (!extra) return this.more();
        extra = false;
      }
      this.let(this.line.shift(), true);
    }
  }
}
