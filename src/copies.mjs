// When two people build in the same project at once, each gets their own copy of the code (a Git worktree on its own branch). Once checked, it is brought into the thread's folder. Nothing is ever pushed.
import { execFile, spawn } from 'node:child_process';
import { constants, existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, realpath, rm, stat, statfs, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { leftIn } from './listening.mjs';
import { HOME, WIN, run as go, swap, tasks } from './platform.mjs';
const git = (dir, ...args) => gitIn({}, dir, ...args),
  gitIn = (env, dir, ...args) =>
    new Promise((ok, no) =>
      execFile(
        'git',
        ['-C', dir, ...args],
        {
          timeout: 60_000,
          maxBuffer: 4e6,
          windowsHide: true,
          env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_EDITOR: 'true', ...env },
        },
        (e, out, err) => (e ? no(new Error((err || out || e.message).trim().slice(0, 600))) : ok(out.trim())),
      ),
    );
// Somebody else looking at the same folder holds it for a moment. That passes.
const patient = async (what, tries = 8) => {
  for (let i = 1; ; i++)
    try {
      return await what();
    } catch (e) {
      if (i >= tries || !/index\.lock|could not (?:write|reset|lock)|unable to (?:write|lock)/i.test(e.message))
        throw e;
      await new Promise(ok => setTimeout(ok, 250 * i));
    }
};
// Notes that several people add to at the end: both keep what they wrote. What the project itself says about a file goes first.
const notes = async () => {
  const f = path.join(tmpdir(), 'huddl-notes.attributes');
  await writeFile(f, '*.md merge=union\n*.rst merge=union\n');
  return `core.attributesFile=${f}`;
};
const FILLER =
  /^(a|an|the|to|of|on|in|for|and|or|so|that|this|it|its|i|we|you|us|me|my|our|your|can|could|would|should|please|hey|ok|okay|need|needs|want|wants|let|lets|just|is|are|be|with|from|there|here|like|get|leave|have|has)$/;
const slug = s => {
  const w = s
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .split('-')
      .filter(Boolean),
    k = w.filter(x => !FILLER.test(x));
  return (k.length ? k : w).slice(0, 5).join('-').slice(0, 40).replace(/-+$/, '') || 'job';
};
const kind = t => {
  const s = t.split(/[.!?\n]/)[0];
  return /\b(fix|bug|repair|broken|crash)/i.test(s)
    ? 'fix'
    : /\b(add|build|make|create|new|needs?|lets?|show|support)\b/i.test(s)
      ? 'feat'
      : /\b(tests?|docs?|readme|clean|rename|bump|config)\b/i.test(s)
        ? 'chore'
        : 'feat';
};
// What Git leaves out but a copy needs before anything runs in it: installed packages, the code index, and small files the project makes or keeps for itself. Never passwords, keys, logs or databases.
const PACKS = /(?:^|\/)(?:node_modules|Pods|\.trail\/cache)\/$/,
  KEEP_OUT =
    /(?:^|\/)(?:\.env[^/]*|[^/]*(?:secret|credential|password|private|token(?!s\.))[^/]*|[^/]+\.(?:pem|key|p8|p12|pfx|jks|keystore|mobileprovision|log|sqlite3?|db|db-wal|db-shm|tsbuildinfo)|\.npmrc|\.netrc|\.DS_Store|settings\.local\.json|mcp\.json)$/i,
  SMALL = 2e6,
  ROOM_FOR_COPIES = 5e9;
export const needs = list => ({
  dirs: list.filter(p => PACKS.test(p)),
  files: list.filter(p => p && !p.endsWith('/') && !KEEP_OUT.test(p)).slice(0, 300),
});
// A Mac can copy a whole folder in one go without using room for it. Installed packages take a second that way instead of twenty.
const clone = (from, to) =>
  new Promise(ok =>
    process.platform === 'darwin'
      ? execFile(
          '/usr/bin/perl',
          ['-e', 'exit(syscall(462, -2, $ARGV[0], -2, $ARGV[1], 1) == 0 ? 0 : 1)', from, to],
          { timeout: 60_000 },
          e => ok(!e),
        )
      : WIN
        ? ok(haul(from, to))
        : ok(copyTree(from, to)),
  );
// On Linux it depends on the disk: some share the room between both, the others really copy, and then there has to be room.
async function copyTree(from, to) {
  const disk = await statfs(path.dirname(to));
  if (disk.bavail * disk.bsize < ROOM_FOR_COPIES) return false;
  return new Promise(ok => execFile('/bin/cp', ['-a', '--reflink=auto', from, to], { timeout: 180_000 }, e => ok(!e)));
}
// Windows has no such way, so there they are really copied, by its own tool that does many files at once. Packages that point to other folders are left to be installed: a copy would still point into the project itself.
async function haul(from, to) {
  const at = `${to}.coming`,
    linked = async (d, deep) => {
      for (const e of await readdir(d, { withFileTypes: true }))
        if (
          e.isSymbolicLink() ||
          (deep && e.isDirectory() && e.name[0] === '@' && (await linked(path.join(d, e.name), false)))
        )
          return true;
      return false;
    };
  try {
    const disk = await statfs(path.dirname(to));
    if (disk.bavail * disk.bsize < ROOM_FOR_COPIES || (await linked(from, true))) return false;
    await new Promise((yes, no) =>
      execFile(
        'robocopy.exe',
        [from, at, '/E', '/XJ', '/MT:16', '/R:0', '/W:0', '/NFL', '/NDL', '/NJH', '/NJS', '/NP'],
        { timeout: 180_000, windowsHide: true, maxBuffer: 8e6 },
        e => (e && !(e.code > 0 && e.code < 8) ? no(e) : yes()),
      ),
    );
    await swap(at, to);
    return true;
  } catch {
    // under 8 is robocopy's way of saying it went well
    await rm(at, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
    return false;
  }
}
export class Copies {
  constructor({
    home = existsSync(path.join(HOME, 'Documents/code/worktrees'))
      ? path.join(HOME, 'Documents/code/worktrees')
      : path.join(HOME, '.huddl/copies'),
    room = 25e9,
  } = {}) {
    this.room = room;
    this.home = home;
    this.line = Promise.resolve();
  }
  // Only from a clean project: a copy has what is committed, and would silently miss the rest.
  // One at a time: Git locks the project while it adds or merges.
  queue(f) {
    const p = this.line.then(f);
    this.line = p.catch(() => {});
    return p;
  }
  make(folder, title, id, from = '') {
    return this.queue(() => this.add(folder, title, id, false, true, from));
  }
  // Everything in a copy as a commit on its own branch, so others can start from it. Gives back where it is now.
  async settle(c, title) {
    if (await git(c.path, 'status', '--porcelain')) {
      await git(c.path, 'add', '-A');
      await git(c.path, 'commit', '-q', '--no-verify', '-m', title.slice(0, 72));
    }
    return git(c.path, 'rev-parse', 'HEAD');
  }
  // Puts one part into the copy of the whole job. What does not fit stays marked there, and comes back by name.
  async blend(c, part, title) {
    await this.settle(part, title);
    try {
      await git(c.path, 'merge', '-q', '--no-edit', '--no-verify', part.branch);
    } catch (e) {
      const l = (await git(c.path, 'diff', '--name-only', '--diff-filter=U')).split('\n').filter(Boolean);
      if (!l.length) throw e;
      return l;
    }
    await this.hush(part.path);
    if (!(await this.park(part).catch(() => false))) {
      for (const p of part.packs ?? []) await this.clear(path.join(part.path, p));
      await git(part.root, 'worktree', 'remove', part.path).catch(() => {});
    }
    await git(part.root, 'branch', '-D', part.branch).catch(() => {});
    return [];
  }
  bring(c) {
    return this.queue(() => this.merge(c));
  }
  // What nobody committed stays where it is and is named, so it neither gets lost nor keeps anyone from having a copy.
  async add(folder, title, id, clean = false, desk = false, from = '') {
    const root = await realpath(await git(folder, 'rev-parse', '--show-toplevel')),
      loose = await this.dirt(root);
    if (clean && loose.length) return null;
    const base = from || (await git(root, 'rev-parse', 'HEAD')),
      name = `${slug(title)}-${id}`,
      branch = `${kind(title)}/${name}`;
    await mkdir(this.home, { recursive: true });
    const at_ = desk
        ? await this.desk(root)
        : { dir: path.join(this.home, `${path.basename(root).split('--')[0]}--${name}`) },
      dir = at_.dir;
    if (at_.free && (await this.sit(root, dir, branch, base).catch(() => false))) {
      const at = await realpath(dir),
        packs = await this.pack(root, at, true).catch(() => []);
      return {
        path: at,
        branch,
        root,
        base,
        desk: true,
        ...(packs.length ? { packs } : {}),
        ...(loose.length ? { loose: loose.slice(0, 20) } : {}),
      };
    }
    if (at_.free) await this.away(root, dir);
    await git(root, 'worktree', 'add', '-q', '-b', branch, dir, base);
    const at = await realpath(dir),
      packs = await this.pack(root, at).catch(() => []);
    return {
      path: at,
      branch,
      root,
      base,
      ...(desk ? { desk: true } : {}),
      ...(packs.length ? { packs } : {}),
      ...(loose.length ? { loose: loose.slice(0, 20) } : {}),
    };
  }
  // Desks. A copy that is done with is kept for the next job, in the same place and with everything it has built: a compiler that finds its own work again needs seconds instead of minutes. At most three wait per project, and none when the disk is short of room.
  async desk(root) {
    const stem = `${path.basename(root).split('--')[0]}--desk-`,
      names = new Set(await readdir(this.home).catch(() => [])),
      real = await realpath(this.home);
    let free = 0,
      open = 0;
    for (let n = 1; n < 100; n++) {
      const dir = path.join(real, stem + n);
      if (!names.has(stem + n)) {
        open ||= n;
        if (n > names.size + 1) break;
        continue;
      }
      if (await this.waits(root, dir)) {
        free = n;
        break;
      }
    }
    return { dir: path.join(real, stem + (free || open)), free: !!free };
  }
  async mark(dir) {
    return path.join(await git(dir, 'rev-parse', '--absolute-git-dir'), 'huddl-desk');
  }
  async waits(root, dir) {
    try {
      return (
        existsSync(await this.mark(dir)) &&
        (await realpath(await git(dir, 'rev-parse', '--path-format=absolute', '--git-common-dir'))) ===
          (await realpath(await git(root, 'rev-parse', '--path-format=absolute', '--git-common-dir')))
      );
    } catch {
      return false;
    }
  }
  // Sits down at a desk that waits: on a new branch from where the project is now. Installed packages go when what they are made from changed since.
  async sit(_root, dir, branch, base) {
    if (await git(dir, 'status', '--porcelain')) return false;
    const was = await git(dir, 'rev-parse', 'HEAD');
    await git(dir, 'switch', '-q', '-c', branch, base);
    await rm(await this.mark(dir), { force: true });
    const moved = (await git(dir, 'diff', '--name-only', was, base))
      .split('\n')
      .filter(f =>
        /(?:^|\/)(?:package(?:-lock)?\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Podfile\.lock)$/.test(
          f,
        ),
      )
      .map(f => path.dirname(f));
    for (const d of new Set(moved))
      for (const p of ['node_modules', 'Pods'])
        if (existsSync(path.join(dir, d, p))) await this.clear(path.join(dir, d, p));
    return true;
  }
  // Gets up from it. False when there are enough already, or no room.
  async park(c) {
    const stem = path.basename(c.path).replace(/\d+$/, ''),
      others = (await readdir(this.home)).filter(n => n.startsWith(stem) && n !== path.basename(c.path));
    let n = 0;
    for (const o of others) if (await this.waits(c.root, path.join(this.home, o))) n++;
    const disk = await statfs(this.home).catch(() => null);
    if (n >= 3 || (disk && disk.bavail * disk.bsize < this.room)) return false;
    await git(c.path, 'switch', '-q', '--detach');
    await writeFile(await this.mark(c.path), c.branch);
    return true;
  }
  async away(root, dir) {
    await git(root, 'worktree', 'remove', '--force', dir).catch(() => this.clear(dir));
    await git(root, 'worktree', 'prune').catch(() => {});
  }
  async pack(root, dir, again = false) {
    const { dirs, files } = needs(
        (await git(root, 'ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--directory')).split('\0'),
      ),
      done = [];
    for (const p of files) {
      const from = path.join(root, p),
        to = path.join(dir, p),
        s = await stat(from).catch(() => null);
      if (s?.isFile() && s.size <= SMALL && (again || !existsSync(to)) && existsSync(path.dirname(to)))
        await copyFile(from, to, constants.COPYFILE_FICLONE).catch(() => {});
    }
    for (const p of dirs) {
      if (again && existsSync(path.join(dir, p))) {
        done.push(p);
        continue;
      }
      const to = path.join(dir, p);
      if (p.endsWith('.trail/cache/')) await mkdir(path.dirname(to), { recursive: true });
      if (
        !existsSync(to) &&
        existsSync(path.dirname(to)) &&
        (await clone(path.join(root, p.slice(0, -1)), to.replace(/[\\/]$/, '')))
      )
        done.push(p);
    }
    return done;
  }
  // A whole build on a branch of its own, so the main one stays as it is until the user brings it in. Only for a project that is shared or has a history, and only from a clean main branch: elsewhere they chose where they are.
  own(folder, title, id) {
    return this.queue(async () => {
      const root = await realpath(await git(folder, 'rev-parse', '--show-toplevel')),
        from = await git(root, 'branch', '--show-current'),
        main = (await git(root, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD').catch(() => '')).replace(
          /^origin\//,
          '',
        );
      if (!from || (main ? from !== main : !/^(main|master|trunk|develop)$/.test(from))) return null;
      if (
        !(await git(root, 'remote')) &&
        (await git(root, 'worktree', 'list')).split('\n').length < 2 &&
        +(await git(root, 'rev-list', '--count', 'HEAD')) < 30
      )
        return null;
      const c = await this.add(root, title, id, true);
      return c && { ...c, from, sub: path.relative(root, await realpath(folder)) };
    });
  }
  async waiting(c) {
    return +(await git(c.root, 'rev-list', '--count', `${c.from}..${c.branch}`).catch(() => 0));
  }
  // The user brings it in. Nothing changes when it does not fit.
  land(c) {
    return this.queue(async () => {
      const no = s => {
        throw Object.assign(new Error(s), { code: 409 });
      };
      if (await git(c.path, 'status', '--porcelain')) no('Some changes are not committed yet. Commit them first.');
      const on = await git(c.root, 'branch', '--show-current');
      if (on !== c.from)
        no(`Your project is on ${on || 'no branch'} right now, not on ${c.from}. Switch it back first.`);
      if (await git(c.root, 'status', '--porcelain', '--untracked-files=no'))
        no(`${c.from} has changes of its own that are not committed. Commit or put those aside first.`);
      if (!+(await git(c.root, 'rev-list', '--count', `HEAD..${c.branch}`))) no(`Everything is in ${c.from} already.`);
      try {
        await git(c.root, 'merge', '--no-edit', c.branch);
      } catch {
        await git(c.root, 'merge', '--abort').catch(() => {});
        no(
          `${c.from} changed in the same places meanwhile, so nothing was brought in. Ask them to bring ${c.from} into this branch and sort it out, then try again.`,
        );
      }
      return git(c.root, 'rev-parse', '--short', 'HEAD');
    });
  }
  // Something new starts on a branch that was brought in already: it goes on from what the main branch is now.
  fresh(c) {
    return this.queue(async () => {
      if (!existsSync(c.path) || (await git(c.path, 'status', '--porcelain', '--untracked-files=no'))) return;
      await git(c.path, 'merge', '-q', '--ff-only', c.from).catch(() => {});
    });
  }
  // A thread was put away: its folder goes when everything in it is in the main branch.
  async tidy(c) {
    return this.queue(async () => {
      if (
        await git(c.root, 'merge-base', '--is-ancestor', c.branch, c.from).then(
          () => true,
          () => false,
        )
      )
        return this.drop(c);
      return false;
    });
  }
  // The project as it was after one change, to try something on. Thrown away afterwards.
  peek(root, commit) {
    return this.queue(async () => {
      await mkdir(this.home, { recursive: true });
      const dir = path.join(
        this.home,
        `${path.basename(root).split('--')[0]}--look-${crypto.randomUUID().slice(0, 6)}`,
      );
      await git(root, 'worktree', 'add', '-q', '--detach', dir, commit);
      const packs = await this.pack(root, dir).catch(() => []);
      return {
        path: dir,
        drop: () =>
          this.queue(async () => {
            await this.hush(dir);
            for (const p of packs) await this.clear(path.join(dir, p));
            await git(root, 'worktree', 'remove', '--force', dir).catch(() => {});
          }),
      };
    });
  }
  async changed(c) {
    return (await git(c.path, 'diff', '--name-only', `${await git(c.path, 'merge-base', c.base, 'HEAD')}..HEAD`))
      .split('\n')
      .filter(Boolean);
  }
  // Would two copies fit together as they are this minute, with what is not committed yet? Tried without touching either.
  async clash(a, b) {
    const now = async c => (await git(c.path, 'stash', 'create').catch(() => '')) || git(c.path, 'rev-parse', 'HEAD'),
      [x, y] = await Promise.all([now(a), now(b)]);
    if (
      !(await git(a.path, 'diff', '--name-only', a.base, x)) ||
      !(await git(b.path, 'diff', '--name-only', b.base, y))
    )
      return [];
    return this.fits(a.root, x, y);
  }
  // The files where two states of the code do not go together. Nothing is written.
  async fits(root, x, y) {
    const how = await notes();
    return new Promise(ok =>
      execFile(
        'git',
        ['-C', root, '-c', how, 'merge-tree', '--write-tree', '--name-only', '--no-messages', x, y],
        { timeout: 30_000, windowsHide: true },
        (e, out) => ok(e?.code === 1 ? out.trim().split('\n').slice(1).filter(Boolean) : []),
      ),
    );
  }
  async dirt(root) {
    return (await git(root, 'diff', '--name-only', 'HEAD')).split('\n').filter(Boolean);
  }
  head(dir) {
    return git(dir, 'rev-parse', 'HEAD');
  }
  loose(dir) {
    return git(dir, 'status', '--porcelain');
  }
  async state(c) {
    return {
      loose: await git(c.path, 'status', '--porcelain'),
      ahead: +(await git(c.path, 'rev-list', '--count', `${c.base}..HEAD`)),
    };
  }
  // What others finished meanwhile goes into the copy first, so that what is called done was tried together with it.
  meet(c) {
    return this.queue(() => this.join(c));
  }
  async join(c) {
    const head = await git(c.root, 'rev-parse', 'HEAD');
    if (head === c.base) return { files: [] };
    if (
      await git(c.path, 'merge-base', '--is-ancestor', head, 'HEAD').then(
        () => true,
        () => false,
      )
    )
      return { files: [], base: head };
    const files = (await git(c.root, 'diff', '--name-only', c.base, head)).split('\n').filter(Boolean),
      mine = new Set((await git(c.path, 'diff', '--name-only', c.base, 'HEAD')).split('\n')),
      both = files.filter(f => mine.has(f));
    const go = (...how) =>
      git(c.path, ...how, 'merge', '-m', 'Bring in what others finished', head).then(
        () => '',
        async e => {
          await git(c.path, 'merge', '--abort').catch(() => {});
          return e.message;
        },
      );
    let clash = await go();
    if (clash && /\.(md|rst)\b/i.test(clash)) clash = await go('-c', await notes());
    if (clash) return { clash, head, files };
    return { files, both, base: head };
  }
  // Nothing a copy would miss: what Git follows is all committed. Then even somebody alone gets a copy, so what they finish is always saved, and whoever starts next has it.
  async whole(folder) {
    try {
      return !(await this.dirt(folder)).length;
    } catch {
      return false;
    }
  }
  // What nobody committed in these files, as a commit beside the branch. The folder, its index and its branch stay as they are.
  async aside(root, files) {
    const env = { GIT_INDEX_FILE: path.join(tmpdir(), `huddl-${crypto.randomUUID()}`) };
    try {
      await gitIn(env, root, 'read-tree', 'HEAD');
      await gitIn(env, root, 'add', '-A', '--', ...files);
      return await git(
        root,
        'commit-tree',
        await gitIn(env, root, 'write-tree'),
        '-p',
        'HEAD',
        '-m',
        `Keep what was not committed yet in ${files.join(', ').slice(0, 120)}`,
      );
    } finally {
      await rm(env.GIT_INDEX_FILE, { force: true });
    }
  }
  // Whether a branch has these files, exactly as they are in the folder now, somewhere in its history: then its last word on them was said knowing them.
  async knows(c, files) {
    for (const f of files) {
      const at = path.join(c.root, f);
      if (!existsSync(at)) return false;
      const id = await git(c.root, 'hash-object', '--', f);
      if (
        !(await git(c.root, 'rev-list', '--objects', `HEAD..${c.branch}`, '--', f))
          .split('\n')
          .some(l => l.startsWith(id))
      )
        return false;
    }
    return true;
  }
  // Changes nobody committed stay where they are while the work comes in. Only when both touch the same file does Git have to put them aside for a moment.
  async admit(root, branch) {
    const how = await notes(),
      go = (...more) =>
        patient(async () => {
          await this.mend(root);
          const before = await this.shelf(root);
          try {
            await git(root, '-c', how, 'merge', '--no-edit', ...more, branch);
          } catch (e) {
            await git(root, 'merge', '--abort').catch(() => {});
            throw e;
          } finally {
            await this.mend(root, 0).catch(() => {});
            const now = await this.shelf(root);
            if (now && now !== before && (await this.back(root, now).catch(() => false)))
              await git(root, 'stash', 'drop', '-q').catch(() => {});
          }
        });
    try {
      await go();
    } catch (e) {
      if (!(await this.dirt(root)).length) throw e;
      await go('--autostash');
    }
  }
  shelf(root) {
    return git(root, 'rev-parse', '-q', '--verify', 'refs/stash').catch(() => '');
  }
  // Puts changes back that Git had put aside. True when they are in the folder, exactly so.
  async back(root, id) {
    const files = (await git(root, 'diff', '--name-only', '-z', `${id}^1`, id)).split('\0').filter(Boolean),
      as = at =>
        git(root, 'diff', '--quiet', at, '--', ...files).then(
          () => true,
          () => false,
        );
    if (!files.length || (await as(id))) return true;
    if (!(await as('HEAD')) || (await this.fits(root, id, 'HEAD')).length) return false;
    await git(root, 'stash', 'apply', '-q', id);
    return true;
  }
  // A merge that was cut off leaves a note behind, and Git refuses every merge after it for as long as the note is there. What it points to is put back, or kept in the stash, before the note goes.
  async mend(root, age = 5000) {
    const at = f => git(root, 'rev-parse', '--path-format=absolute', '--git-path', f),
      note = await at('MERGE_AUTOSTASH'),
      s = await stat(note).catch(() => null);
    if (!s || existsSync(await at('MERGE_HEAD')) || Date.now() - s.mtimeMs < age) return false;
    const id = (await readFile(note, 'utf8')).trim();
    if (id && !(await this.back(root, id).catch(() => false)))
      await git(root, 'stash', 'store', '-m', 'Kept by Huddl from a merge that was cut off', id);
    await rm(note, { force: true });
    return true;
  }
  // Brings the work in. If it does not fit, nothing changes and the reason comes back.
  async merge(c) {
    const { ahead } = await this.state(c),
      loose = ahead ? await this.dirt(c.root) : [],
      kept = [],
      names = s => s.split('\0').filter(Boolean);
    // New files somebody left lying there, which this work brings along under the same name: git would refuse all of it because of them.
    const left = ahead
        ? new Set(names(await git(c.root, 'ls-files', '-z', '--others', '--exclude-standard')))
        : new Set(),
      stray = left.size
        ? names(await git(c.root, 'diff', '--name-only', '-z', '--diff-filter=A', `HEAD...${c.branch}`)).filter(f =>
            left.has(f),
          )
        : [];
    if (loose.length || stray.length) {
      const off = [
        ...stray,
        ...(loose.length ? await this.fits(c.root, await patient(() => git(c.root, 'stash', 'create')), c.branch) : []),
      ];
      if (off.length) {
        if (!(await this.knows(c, off)))
          return {
            ok: false,
            say: `In ${c.root} there are changes nobody committed, at the same places as yours: ${off.join(', ')}. They were left alone. The way in, without asking anybody: in your copy run git merge ${(await this.aside(c.root, off)).slice(0, 12)} (that is exactly those changes), make both work together, commit, and call it done again.`,
          };
        for (const f of off) kept.push([f, await readFile(path.join(c.root, f))]);
      }
    }
    const base = ahead ? await git(c.root, 'rev-parse', '--short', 'HEAD') : ''; // what the project was until then
    if (ahead)
      try {
        for (const f of stray) await rm(path.join(c.root, f), { force: true });
        const held = kept.map(([f]) => f).filter(f => !stray.includes(f));
        if (held.length) await patient(() => git(c.root, 'checkout', 'HEAD', '--', ...held));
        await this.admit(c.root, c.branch);
      } catch (e) {
        for (const [f, was] of kept) await writeFile(path.join(c.root, f), was);
        return { ok: false, say: e.message };
      }
    await this.drop(c);
    return { ok: true, commit: ahead ? await git(c.root, 'rev-parse', '--short', 'HEAD') : '', base };
  }
  // A hundred thousand small files take a while to go, and nobody waits for that.
  async clear(dir) {
    const gone = path.join(this.home, `.gone-${crypto.randomUUID().slice(0, 8)}`);
    if (
      !(await swap(dir, gone).then(
        () => true,
        () => false,
      ))
    )
      return;
    if (WIN) rm(gone, { recursive: true, force: true }).catch(() => {});
    else spawn('/bin/rm', ['-rf', gone], { detached: true, stdio: 'ignore' }).unref();
  }
  // A server somebody started in a copy and left behind goes with the copy. Only what has no parent any more, and only in there.
  async hush(dir) {
    if (WIN) {
      const left = leftIn(dir, await tasks().catch(() => []));
      for (const pid of left)
        await go('taskkill.exe', ['/pid', String(pid), '/T', '/F'], { timeout: 5000 }).catch(() => {});
      return left.length;
    }
    const real = await realpath(dir).catch(() => dir),
      run = (c, a) =>
        new Promise(ok => execFile(c, a, { maxBuffer: 1 << 24, timeout: 5000 }, (_e, out) => ok(out ?? '')));
    let pid = 0,
      n = 0;
    const inside = [];
    for (const l of (await run('lsof', ['-a', '-u', String(process.getuid()), '-d', 'cwd', '-Fpn'])).split('\n')) {
      if (l[0] === 'p') pid = +l.slice(1);
      else if (l[0] === 'n' && `${l.slice(1)}/`.startsWith(`${real}/`)) inside.push(pid);
    }
    if (!inside.length) return 0;
    for (const l of (await run('ps', ['-o', 'pid=,ppid=', '-p', inside.join(',')])).split('\n')) {
      const [p, up] = l.trim().split(/\s+/).map(Number);
      if (p && p !== process.pid && up === 1)
        try {
          process.kill(p, 'SIGTERM');
          n++;
        } catch {}
    }
    return n;
  }
  // Goes away only when nothing in it would be lost: Git itself refuses otherwise.
  async drop(c) {
    try {
      if (await git(c.path, 'status', '--porcelain')) return false;
      await this.hush(c.path);
      if (c.desk && (await this.park(c))) {
        await git(c.root, 'branch', '-d', c.branch).catch(() => {});
        return true;
      }
      for (const p of c.packs ?? []) await this.clear(path.join(c.path, p));
      await git(c.root, 'worktree', 'remove', c.path).catch(async e => {
        if (
          (await git(c.root, 'worktree', 'list', '--porcelain'))
            .split('\n')
            .some(l => l.startsWith('worktree ') && path.resolve(l.slice(9)) === path.resolve(c.path))
        )
          throw e;
        await this.clear(c.path);
      });
      await git(c.root, 'branch', '-d', c.branch);
      return true;
    } catch {
      return false;
    }
  }
}
