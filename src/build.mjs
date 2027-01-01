// The one living version of a project. Nobody merges for the others and nobody reports that something works: what is finished is tried by Huddl itself, comes in by itself, and what was shown to work once is tried again whenever something else comes in.
// - A proof is a command that ends well only when something the user asked for really works. It belongs to the project from then on.
// - What does not hold goes straight back to whoever made the change that broke it, with what was seen.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { realpath } from 'node:fs/promises';
import path from 'node:path';
import { Sense } from './sense.mjs';
import { down } from './stays.mjs';
import { clean } from './text.mjs';
const git = (dir, ...args) =>
  new Promise((ok, no) =>
    execFile(
      'git',
      ['-C', dir, ...args],
      {
        timeout: 60_000,
        maxBuffer: 8e6,
        windowsHide: true,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_EDITOR: 'true' },
      },
      (e, out, err) =>
        e
          ? no(Object.assign(new Error((err || out || e.message).trim().slice(0, 600)), { code: e.code, out }))
          : ok(out.trim()),
    ),
  );
const tail = (s, n = 1800) => {
  s = String(s ?? '').trim();
  return s.length > n ? `…${s.slice(-n)}` : s;
};
const KEPT = 80,
  LANDED = 200,
  FILES = 60,
  BUILDS = 3,
  TAKEN = /EADDRINUSE|address already in use|port \d+ is (?:already )?in use/i,
  TOGETHER = 24, // test files in one run
  HEAVY = /\b(swift (test|build)|xcodebuild|cargo|gradlew?|bazel|cmake|ninja|make)\b/;
// A check belongs to the code it checks. Written down in one copy with the full path to another, it would try that other one, and everybody's checks would stand in line for the same build folder. How many cores a build may use is not for one of them to say either.
export function homed(command, own, others) {
  const keep = `\u0000`;
  let c = command.split(own).join(keep);
  for (const o of [...others].filter(o => o && o !== own).sort((a, b) => b.length - a.length))
    c = c.replace(new RegExp(`${o.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[/\\s"';:&|)])`, 'g'), () => keep);
  return c
    .split(keep)
    .join(own)
    .replace(/(\bswift (?:test|build)\b[^|;&\n]*?) (?:-j|--jobs)[ =]?\d+\b/g, '$1');
}
// Several test runs of the same Swift package are one run: it is built once, and what two of them ask for is tried once. Only plain runs are put together; anything with a second command in it stays as it is.
export function bunched(commands) {
  const groups = new Map(),
    alone = [];
  for (const c of commands) {
    const parts = c.match(/'[^']*'|"[^"$`\\]*"|[^\s'"|&;<>()$`\\*?]+/g) ?? [],
      at = parts.indexOf('swift'),
      bare = s => s.replace(/^(['"])(.*)\1$/, '$2');
    if (
      parts.join(' ') !== c.trim().replace(/\s+/g, ' ') ||
      at < 0 ||
      parts[at + 1] !== 'test' ||
      !parts.slice(0, at).every(p => /^\w+=/.test(p))
    ) {
      alone.push([c]);
      continue;
    }
    let pack = '',
      scratch = '',
      one = false,
      ok = true;
    const rest = [],
      filters = [];
    for (let i = at + 2; i < parts.length; i++) {
      const [k, v] = parts[i].startsWith('--') && parts[i].includes('=') ? parts[i].split(/=(.*)/s) : [parts[i], null],
        val = () => v ?? parts[++i] ?? '';
      if (k === '--filter') filters.push(val());
      else if (k === '--package-path') pack = bare(val());
      else if (k === '--scratch-path') scratch = bare(val());
      else if (k === '-j' || k === '--jobs') val();
      else if (k === '--no-parallel') one = true;
      else if (k === '--disable-sandbox') rest.push(k);
      else ok = false;
    }
    if (!ok || !filters.length || /['"\s]/.test(pack)) {
      alone.push([c]);
      continue;
    }
    if (
      scratch &&
      ((scratch === '.build' && !pack) || (pack && scratch.endsWith(`/${pack.replace(/^\.\//, '')}/.build`)))
    )
      scratch = '';
    const key = JSON.stringify([parts.slice(0, at), pack, scratch, rest]),
      g = groups.get(key) ?? { env: parts.slice(0, at), pack, scratch, rest, one: false, filters: new Set(), from: [] };
    g.one ||= one;
    for (const f of filters) g.filters.add(f);
    g.from.push(c);
    groups.set(key, g);
  }
  return [
    ...[...groups.values()].map(g => ({
      command:
        g.from.length === 1
          ? g.from[0]
          : [
              ...g.env,
              'swift test',
              ...(g.pack ? ['--package-path', g.pack] : []),
              ...(g.scratch ? ['--scratch-path', `'${g.scratch}'`] : []),
              ...g.rest,
              ...(g.one ? ['--no-parallel'] : []),
              ...[...g.filters].map(f => `--filter ${f}`),
            ].join(' '),
      from: g.from,
    })),
    ...gathered(alone.map(([c]) => c)),
  ];
}
// The same for test files: a file that five checks name is run once, with the others from its folder. What is read into it is only what is plain to see, a folder, a look at the types or the style, and one runner with its files.
const EASY =
    /^(?:(?:npx|pnpm|yarn)(?: --no-install)? |npm run (?:-s |--silent )?)?(?:tsc|typecheck|types?|lint|biome|eslint)(?: [\w@.:/=-]+)*$/,
  RUNNERS = [
    /^(?<env>(?:\w+=[\w./:-]* )*)(?<run>node) (?<rest>.*--test\b.*)$/,
    /^(?<env>(?:\w+=[\w./:-]* )*)(?<run>(?:npx |pnpm (?:exec )?|yarn )?vitest run) (?<rest>.+)$/,
    /^(?<env>(?:\w+=[\w./:-]* )*)(?<run>(?:python3? -m )?pytest) (?<rest>.+)$/,
  ];
export function files(command) {
  const steps = command
    .trim()
    .replace(/[ \t]+/g, ' ')
    .split(' && ');
  const at = /^cd ([\w@.+/-]+|'[^']+'|"[^"$`\\]+")$/.test(steps[0]) ? steps.shift() : '',
    last = steps.pop() ?? '',
    m = RUNNERS.map(r => last.match(r)).find(Boolean)?.groups;
  if (!m || !steps.every(s => EASY.test(s))) return null;
  const words = m.rest.match(/(?:[^\s'"]|'[^']*'|"[^"$`\\]*")+/g) ?? [],
    its = [],
    flags = [];
  let part = false,
    slow = false;
  if (words.join(' ') !== m.rest || /[|;&<>()$`*?\n]/.test(m.rest.replace(/'[^']*'|"[^"]*"/g, ''))) return null;
  for (const w of words) {
    if (/^--test-name-pattern=|^--testNamePattern=/.test(w)) part = true;
    else if (/^--test-concurrency=1$/.test(w)) slow = true;
    else if (/^--test-concurrency=/.test(w)) continue;
    else if (/^--[\w-]+(=.+)?$/.test(w)) flags.push(w);
    else if (/^-/.test(w) || !/\.\w+['"]?$/.test(w)) return null;
    else its.push(w.replace(/^\.\//, ''));
  }
  // A flag that takes the next word would make a file of it.
  if (!its.length || flags.some(f => /^--(import|require|loader|config|test-reporter|project|env-file)$/.test(f)))
    return null;
  const quiet = flags.filter(f => /^--(disable-warning=|no-warnings$)/.test(f));
  return {
    key: JSON.stringify([at, m.env, m.run, flags.filter(f => !quiet.includes(f)).sort()]),
    at,
    first: steps,
    run: `${m.env}${m.run}`,
    flags,
    files: its,
    part,
    slow,
  };
}
function gathered(commands) {
  const groups = new Map(),
    out = [];
  for (const c of commands) {
    const x = files(c);
    if (!x) out.push({ command: c, from: [c] });
    else groups.set(x.key, [...(groups.get(x.key) ?? []), { ...x, c }]);
  }
  for (const all of groups.values()) {
    // One test of a file has held when the whole file has. When nobody runs the whole file, it is run as it was written.
    let own = all.filter(x => !x.part);
    const parts = all.filter(x => x.part);
    while (own.length) {
      const its = new Set(),
        these = [];
      for (const x of own)
        if (!these.length || new Set([...its, ...x.files]).size <= TOGETHER) {
          these.push(x);
          for (const f of x.files) its.add(f);
        }
      own = own.filter(x => !these.includes(x));
      for (const x of [...parts])
        if (x.files.every(f => its.has(f))) {
          these.push(x);
          parts.splice(parts.indexOf(x), 1);
        }
      const some = pick => [...new Set(these.flatMap(pick))],
        [{ at, run, c }] = these;
      out.push({
        command:
          these.length === 1
            ? c
            : [
                ...(at ? [at] : []),
                ...some(x => x.first),
                [run, ...some(x => x.flags), ...(these.some(x => x.slow) ? ['--test-concurrency=1'] : []), ...its].join(
                  ' ',
                ),
              ].join(' && '),
        from: these.map(x => x.c),
      });
    }
    for (const x of parts) out.push({ command: x.c, from: [x.c] });
  }
  return out;
}
/** Whether a check that held says the same of another one: it ran all of its files. */
export function covers(one, other) {
  const [a, b] = [files(one), files(other)];
  return (
    !!a &&
    !!b &&
    !a.part &&
    a.key === b.key &&
    b.files.every(f => a.files.includes(f)) &&
    b.first.every(s => a.first.includes(s))
  );
}
/** That nothing was changed holds for the change it was written for. Kept for the ones after it, it would forbid them all. */
export const ofTheMoment = command =>
  /\bgit\b[^&|;]*\bdiff\b/.test(command) && /--(?:exit-code|quiet|name-only|check|stat)\b/.test(command);
export class Build {
  // run(t, by, { command, cwd, why }) shows the command in the thread like any other and resolves with { ok, out }. Without the user's yes, where one is needed, nothing runs.
  constructor({ dir, run, peek = null, sense = new Sense(), told = null, calm = 0, most = 45 * 60_000 }) {
    // calm: how long nothing new came in before all of it is tried again, most: how long that can wait at the longest. Without it, all is tried each time.
    this.calm = calm;
    this.most = most;
    this.takenMs = 10_000;
    this.resting = new Map();
    this.dir = dir;
    this.run = run;
    this.peek = peek;
    this.sense = sense;
    this.told = told;
    this.all = new Map();
    this.tried = new Map();
    this.going = new Map();
    this.building = 0;
    this.active = 0;
    this.queued = [];
    this.busy = new Set();
    try {
      for (const k of JSON.parse(readFileSync(path.join(dir, 'tried.list'), 'utf8')))
        this.tried.set(k, { ok: true, out: '' });
    } catch {}
  }
  async top(folder) {
    return realpath(await git(folder, 'rev-parse', '--show-toplevel'));
  }
  // Every checkout of a project has the same key.
  async key(folder) {
    const common = path.resolve(folder, await git(folder, 'rev-parse', '--git-common-dir'));
    return createHash('sha256')
      .update(await realpath(common))
      .digest('hex')
      .slice(0, 16);
  }
  async of(folder) {
    return this.get(await this.key(folder));
  }
  get(key) {
    let b = this.all.get(key);
    if (b) return b;
    b = { key, root: '', url: '', refresh: '', proofs: [], landed: [] };
    try {
      b = { ...b, ...JSON.parse(readFileSync(path.join(this.dir, `${key}.json`), 'utf8')) };
    } catch {}
    if (b.root && !existsSync(b.root)) b.root = '';
    if (!this.all.has(key)) this.all.set(key, b);
    return this.all.get(key);
  }
  save(b) {
    mkdirSync(this.dir, { recursive: true });
    const f = path.join(this.dir, `${b.key}.json`);
    writeFileSync(`${f}.new`, JSON.stringify(b, null, 1));
    renameSync(`${f}.new`, f);
    this.told?.(b);
    return b;
  }
  // Which checkout is the one the user opens, where they see it, and what brings it up to date.
  async live(folder, { url, refresh } = {}) {
    const b = await this.of(folder);
    b.root = await this.top(folder);
    if (url !== undefined) b.url = clean(url, 200);
    if (refresh !== undefined) b.refresh = String(refresh).trim().slice(0, 2000);
    return this.save(b);
  }
  // The same command on the same code gives the same answer, so it is not run twice, also not after a restart. What is not committed counts as other code. A build does not care about what is only written for people to read.
  async code(dir, command = '') {
    if (await git(dir, 'status', '--porcelain', '--untracked-files=no')) return '';
    const tree = await git(dir, 'rev-parse', 'HEAD^{tree}');
    if (!/^(?:\w+=\S+ )*swift test\b/.test(command) || /[|&;<>]/.test(command.replace(/'[^']*'|"[^"]*"/g, '')))
      return tree;
    return createHash('sha256')
      .update(
        (await git(dir, 'ls-tree', '-r', '--full-tree', tree))
          .split('\n')
          .filter(l => !/\.(md|rst)$/i.test(l) || /[\t/](Sources|Tests|Resources)\//.test(l))
          .join('\n'),
      )
      .digest('hex')
      .slice(0, 40);
  }
  held(k, r) {
    this.tried.set(k, r);
    while (this.tried.size > 400) this.tried.delete(this.tried.keys().next().value);
    try {
      mkdirSync(this.dir, { recursive: true });
      const f = path.join(this.dir, 'tried.list');
      writeFileSync(`${f}.new`, JSON.stringify([...this.tried.keys()]));
      renameSync(`${f}.new`, f);
    } catch {}
  }
  async home(command, cwd) {
    if (!command.includes(path.sep)) return command;
    const own = await this.top(cwd),
      all = (await git(cwd, 'worktree', 'list', '--porcelain'))
        .split('\n')
        .filter(l => l.startsWith('worktree '))
        .map(l => l.slice(9));
    return homed(command, own, all);
  }
  // Builds take the whole Mac. A few at a time are through sooner than all of them at once. Two in the same folder would only wait for each other there. What somebody waits for goes before what is tried once more.
  next() {
    while (this.building < BUILDS) {
      const free = x => !x.at || !this.busy.has(x.at);
      let i = this.queued.findIndex(x => !x.later && free(x));
      if (i < 0) i = this.queued.findIndex(free);
      if (i < 0) return;
      const [x] = this.queued.splice(i, 1);
      this.building++;
      if (x.at) this.busy.add(x.at);
      x.go();
    }
  }
  async turn(fn, { at = '', later = false } = {}) {
    await new Promise(go => {
      this.queued.push({ at, later, go });
      this.next();
    });
    try {
      return await fn();
    } finally {
      this.building--;
      this.busy.delete(at);
      this.next();
    }
  }
  async mark(cwd, command) {
    const tree = await this.code(cwd, command).catch(() => '');
    return tree && `${tree} ${command}`;
  }
  // fresh: a quick one is really tried, whatever was seen before, because it may look at more than the code.
  async try(t, by, command, cwd, why, quiet = false, fresh = false, starts = () => {}) {
    const k = await this.mark(cwd, command),
      had = k && this.tried.get(k);
    if (had && (!fresh || HEAVY.test(command))) return had;
    const here = await this.home(command, cwd).catch(() => command);
    this.active++;
    const go = async () => {
        starts();
        return this.run(t, by, { command: here, cwd, why, quiet });
      },
      r = await (HEAVY.test(here) ? this.turn(go, { at: cwd, later: quiet }) : go()).finally(() => this.active--);
    if (k && r.ok) this.held(k, r);
    else if (had) this.tried.delete(k);
    return r;
  }
  /** What held as part of a bigger run on the same code. */
  within(k, command) {
    const tree = k.slice(0, k.indexOf(' ') + 1);
    if (!files(command)) return null;
    for (const [other, r] of this.tried)
      if (r.ok && other.startsWith(tree) && covers(other.slice(tree.length), command)) return r;
    return null;
  }
  // Tries a list, together where that goes, and says of each how it went. Only when several together do not hold is each tried alone, to see which.
  async *each(t, by, list, cwd, why, quiet = false, on = (_p, _runs) => {}) {
    const left = [],
      marks = new Map();
    for (const p of list) {
      const k = await this.mark(cwd, p.command);
      const had = k && (this.tried.get(k) ?? this.within(k, p.command));
      if (had) yield [p, had];
      else {
        left.push(p);
        marks.set(p, k);
      }
    }
    const todo = bunched([...new Set(left.map(p => p.command))]);
    while (todo.length) {
      const b = todo.shift(),
        these = left.filter(p => b.from.includes(p.command));
      if (b.from.length > 1) {
        on(these[0], false);
        const r = await this.try(
          t,
          by,
          b.command,
          cwd,
          `${why(these[0])}, and ${these.length - 1} more`,
          quiet,
          false,
          () => on(these[0], true),
        );
        if (r.off) {
          yield [these[0], r];
          continue;
        }
        if (r.ok) {
          for (const p of these) {
            if (marks.get(p)) this.held(marks.get(p), r);
            yield [p, r];
          }
          continue;
        }
        // One of them does not hold: which half it is in is found sooner than by going through all of them.
        if (b.from.length > 3) {
          const half = b.from.length >> 1;
          todo.unshift(...bunched(b.from.slice(0, half)), ...bunched(b.from.slice(half)));
          continue;
        }
      }
      for (const p of these) {
        on(p, false);
        yield [p, await this.try(t, by, p.command, cwd, why(p), quiet, false, () => on(p, true))];
      }
    }
  }
  // Which of the proofs this change could break: those whose own work touched the same files.
  near(b, files) {
    const mine = new Set(files);
    return b.proofs.filter(p => p.state !== 'gone' && !ofTheMoment(p.command) && p.files.some(f => mine.has(f)));
  }
  /** A check that no longer says what the user wants is taken away, by whoever says why. Null when there is none like it. */
  async retire(cwd, { id, title }, who, why) {
    const b = await this.of(cwd),
      p = b.proofs.find(x => x.state !== 'gone' && (x.id === id || (title && x.title === title)));
    if (!p) return null;
    Object.assign(p, { state: 'gone', gone: { who, why, at: new Date().toISOString() } });
    this.save(b);
    return p;
  }
  // Before it comes in: the new proof, and what worked before in the same files. Tried where the change was made, together with everything that is in already, so the living version never breaks for it.
  // What does not hold without this change either, like a check of what is installed on this Mac, is not this change's doing. Neither is what holds the second time.
  // A full build of something older takes minutes, and nobody should wait for it: that is tried right after, when it is in. on: what is being tried now, and whether it runs or still waits for its turn.
  async gate(t, by, { cwd, proof, title, files, home = '', on = (_p, _runs) => {} }) {
    const b = await this.of(cwd),
      own = proof ? [{ title, command: proof, own: true }] : [],
      rest = this.near(b, files).filter(p => p.command !== proof && !HEAVY.test(p.command)),
      list = [...own, ...rest],
      say = p => (p.own ? `Does it work: ${title}` : `Does it still work: ${p.title}`),
      // Its own first: when that does not hold, the others need not be tried.
      both = async function* (x) {
        yield* x.each(t, by, own, cwd, say, false, on);
        yield* x.each(t, by, rest, cwd, say, false, on);
      };
    for await (const [p, r] of both(this)) {
      if (!r.ok && !r.off && !p.own && home && home !== cwd) {
        const was = await this.try(t, by, p.command, home, `Did it work before: ${p.title}`, false, true);
        if (!was.ok && !was.off) continue;
        if ((await this.try(t, by, p.command, cwd, `Once more: ${p.title}`)).ok) continue;
      }
      if (!r.ok) return { ok: false, off: !!r.off, proof: p, out: tail(r.out) };
    }
    return { ok: true, n: list.length };
  }
  // It is in. It is remembered with its proof, the living version is brought up to date, and everything else that ever worked is tried once more, after whoever made it has moved on.
  async landed(t, by, { root, commit, before, title, files, proof, job, who }, back = () => {}) {
    const b = await this.of(root);
    b.landed.push({
      commit,
      before,
      title: clean(title, 160),
      files: files.slice(0, FILES),
      who,
      at: new Date().toISOString(),
    });
    b.landed = b.landed.slice(-LANDED);
    if (proof && !ofTheMoment(proof)) {
      const old = b.proofs.find(p => p.command === proof),
        p = old ?? { id: job, command: proof, files: [] };
      Object.assign(p, {
        title: clean(title, 160),
        who,
        state: 'works',
        at: new Date().toISOString(),
        files: [...new Set([...p.files, ...files])].slice(0, 80),
      });
      if (!old) b.proofs.push(p);
      if (b.proofs.length > KEPT) b.proofs.splice(0, b.proofs.length - KEPT);
    }
    this.save(b);
    return this.settle(t, by, b, root, back);
  }
  /** Whether something came in since it last held that could have to do with it: the same files, or one it names. */
  touched(b, p) {
    const since = [p.held ?? '', p.at ?? ''].sort().at(-1),
      mine = new Set(p.files);
    return b.landed.some(
      l =>
        l.at >= since &&
        (l.files.length >= FILES || l.files.some(f => mine.has(f) || p.command.includes(path.basename(f)))),
    );
  }
  // All of it, once nothing new has come in for a while. Several changes in a row are then tried together, and nobody's work waits next to it.
  rest(t, by, b, root, back) {
    clearTimeout(this.resting.get(b.key));
    const left = Date.parse(b.owed) + this.most - Date.now();
    this.resting.set(
      b.key,
      setTimeout(
        () => {
          this.resting.delete(b.key);
          if (!b.owed || t.stopped?.()) return; // stopped by the user: the next thing that comes in asks for it again
          if (this.active && Date.parse(b.owed) + 2 * this.most > Date.now()) return this.rest(t, by, b, root, back);
          this.settle(t, by, b, root, back, true);
        },
        Math.max(this.calm / 8, Math.min(this.calm, left)),
      ).unref(),
    );
  }
  // One at a time for each project. What comes in while this runs is covered by one more round after it.
  settle(t, by, b, root, back, all = !this.calm) {
    const g = this.going.get(b.key);
    if (g) {
      Object.assign(g, { again: true, t, by, all: g.all || all });
      return g.done;
    }
    const me = { again: false, t, by, all };
    me.done = (async () => {
      do {
        const whole = me.all;
        Object.assign(me, { again: false, all: !this.calm });
        await this.round(me.t, me.by, b, root, back, whole).catch(e => console.error('The living version:', e.message));
      } while (me.again);
    })().finally(() => {
      this.going.delete(b.key);
      this.told?.(b);
    });
    this.going.set(b.key, me);
    this.told?.(b);
    return me.done;
  }
  async round(t, by, b, root, back, all = true) {
    if (b.refresh && b.root === root && (!all || !this.calm)) {
      // The server Huddl started last time shows the old version and sits on the address. One that somebody else started is left alone.
      if (b.up) await down(b.up);
      b.up = null;
      const at = await git(root, 'rev-parse', '--short', 'HEAD'),
        begin = () =>
          this.run(t, by, {
            command: b.refresh,
            cwd: root,
            why: 'Bringing the version you open up to date',
            quiet: true,
            ...(b.url ? { stays: b.url } : {}),
          });
      let r = await begin();
      // Somebody tries their own part on that address for a moment. That passes, and nobody has to be called for it.
      for (let i = 0; i < 3 && !r.ok && !r.off && TAKEN.test(r.out); i++) {
        await new Promise(go => setTimeout(go, this.takenMs));
        r = await begin();
      }
      if (r.stays) b.up = { pid: r.stays, command: b.refresh };
      if (r.off) return;
      b.shown = r.ok ? { commit: at, at: new Date().toISOString() } : b.shown;
      b.stuck = r.ok ? '' : tail(r.out, 600);
      this.save(b);
      if (!r.ok) {
        back({ kind: 'refresh', by: b.landed.at(-1), out: tail(r.out) });
        return;
      }
    }
    const say = p => `Does it still work: ${p.title}`,
      kept = b.proofs.filter(p => !['broken', 'gone'].includes(p.state) && !ofTheMoment(p.command)),
      last = b.landed.at(-1)?.at ?? '',
      fine = all ? kept : kept.filter(p => p.at >= last || this.touched(b, p)),
      off = b.proofs.filter(p => p.state === 'broken'),
      both = async function* (x) {
        yield* x.each(t, by, fine, root, say, true);
        for (const p of off) yield* x.each(t, by, [p], root, say, true);
      };
    if (this.calm) {
      if (all) b.owed = '';
      else if (fine.length < kept.length) {
        b.owed ||= new Date().toISOString();
        this.rest(t, by, b, root, back);
      }
      this.save(b);
    }
    const owed = () => {
      if (!all || !this.calm) return;
      b.owed ||= new Date().toISOString();
      this.save(b);
    };
    for await (const [p, r] of both(this)) {
      const again = () => this.going.get(b.key)?.again;
      if (r.off) return owed();
      if (r.ok) {
        p.held = new Date().toISOString();
        p.state = 'works';
        this.save(b);
        if (again()) return owed();
        continue;
      }
      if (again()) return owed();
      if (p.state === 'broken') continue;
      if ((await this.try(t, by, p.command, root, `Once more: ${p.title}`, true)).ok) continue;
      if (await this.nobody(t, by, b, root, p)) {
        p.state = 'broken';
        this.save(b);
        continue;
      }
      const by_ = await this.blame(t, by, b, root, p);
      p.state = 'broken';
      p.breaks = [...(p.breaks ?? []), { at: new Date().toISOString(), commit: by_?.commit, title: by_?.title }].slice(
        -6,
      );
      this.save(b);
      back({ kind: 'proof', proof: p, by: by_, out: tail(r.out) });
    }
  }
  // A quick check that does not hold on the code from before either looks at something outside of it, like what is installed. No change did that.
  async nobody(t, by, b, root, p) {
    const first = b.landed.find(l => l.at >= (p.held ?? p.at) && l.commit) ?? b.landed.at(-1);
    if (HEAVY.test(p.command) || !this.peek || !first?.before) return false;
    try {
      const c = await this.peek(root, first.before);
      try {
        const r = await this.try(t, by, p.command, c.path, `Did it work before: ${p.title}`, true, true);
        return !r.ok && !r.off;
      } finally {
        await c.drop();
      }
    } catch {
      return false;
    }
  }
  // Which change did it. With one candidate that is plain; with more, the middle one is tried in a copy that is thrown away, until one is left.
  async blame(t, by, b, root, p) {
    const since = b.landed.filter(l => l.at >= (p.held ?? p.at) && l.commit);
    if (since.length < 2) return since[0] ?? b.landed.at(-1);
    if (this.peek)
      try {
        let lo = 0,
          hi = since.length - 1;
        while (lo < hi) {
          const mid = (lo + hi) >> 1,
            c = await this.peek(root, since[mid].commit);
          try {
            const r = await this.try(t, by, p.command, c.path, `Which change broke it: ${p.title}`, true);
            if (r.off) throw new Error('not allowed');
            if (r.ok) lo = mid + 1;
            else hi = mid;
          } finally {
            await c.drop();
          }
        }
        return since[lo];
      } catch {}
    const mine = new Set(p.files),
      near = since.filter(l => l.files.some(f => mine.has(f)));
    return (near.length ? near : since).at(-1);
  }
  // What the user sees of it: where it is, what was shown to work and still does, what does not.
  view(b) {
    const on = b.proofs.filter(
        p => p.state === 'broken' || (p.state !== 'gone' && !/^(Fix what was found in|Mend )/.test(p.title)),
      ),
      slim = p => ({ id: p.id, title: p.title, who: p.who, at: p.held ?? p.at });
    return !b.root && !on.length
      ? null
      : {
          url: b.url,
          folder: b.root,
          works: on.filter(p => p.state === 'works').map(slim),
          broken: on.filter(p => p.state === 'broken').map(p => ({ ...slim(p), since: p.breaks?.at(-1)?.title ?? '' })),
          stuck: b.stuck ?? '',
          shown: b.shown ?? null,
          trying: this.going.has(b.key),
        };
  }
  // In a line, for the models and for the user.
  async line(folder) {
    const b = await this.of(folder).catch(() => null);
    if (!b) return '';
    const all = b.proofs.filter(p => p.state !== 'gone');
    if (!b.root && !all.length) return '';
    const off = all.filter(p => p.state === 'broken');
    return `${b.root ? `The living version is ${b.root}${b.url ? `, seen at ${b.url}` : ''}.` : ''}${all.length ? ` ${all.length - off.length} of ${all.length} things shown to work still do.` : ''}${off.length ? ` Broken now: ${off.map(p => `"${p.title}"`).join(', ')}.` : ''}${b.stuck ? ' It could not be brought up to date the last time.' : ''}`.trim();
  }
}
