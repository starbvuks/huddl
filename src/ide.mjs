// The code view's side of the server: the folders a thread works in, their files, searching in them, what changed since you looked, and what the checks said.
// Everything stays inside those folders. Links are followed before looking (src/open.mjs), so one that points out of the project does not lead there.
import { createHash } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { copyFile, cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import * as opened from './open.mjs';
import * as project from './project.mjs';
import { checkOf } from './proof.mjs';
import { HOME, swap } from './platform.mjs';
import { problemsIn } from './problems.mjs';
import { asked, filesOf, takeBack } from './asked.mjs';
import { why } from './why.mjs';
import { cleanName, secretish } from '../public/ide-core.js';

const err = (m, code = 409) => Object.assign(new Error(m), { code }),
  sha = s => createHash('sha256').update(s).digest('hex').slice(0, 24),
  BIG = 2e6,
  HITS = 2000,
  KEPT = 7 * 864e5;
const git = (dir, args, { env = {}, input } = {}) =>
  new Promise((yes, no) => {
    const c = execFile(
      'git',
      ['-C', dir, '-c', 'core.quotepath=off', ...args],
      {
        timeout: 30_000,
        maxBuffer: 64e6,
        windowsHide: true,
        env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', LC_ALL: 'C', ...env },
      },
      (e, out, said) =>
        e
          ? no(
              err(
                String(said || e.message)
                  .trim()
                  .slice(0, 300),
              ),
            )
          : yes(String(out)),
    );
    if (input !== undefined) c.stdin.on('error', () => {}).end(input);
  });
const PICTURE = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  bmp: 'image/bmp',
};
const NEVER = [
    '.env',
    '.env.*',
    '*.pem',
    '*.key',
    '*.p8',
    '*.p12',
    '*.pfx',
    '*.jks',
    '*.keystore',
    '.netrc',
    '.npmrc',
    'id_rsa',
    'id_ed25519',
  ].map(g => `:(exclude,glob)**/${g}`),
  HEAVY = ['node_modules', '.git', 'DerivedData', 'Pods', '.venv', '__pycache__'].map(g => `:(exclude,glob)**/${g}/**`);

// Which files a search looks in, as people write it: "src/**, *.ts, !test".
export function globs(s) {
  return String(s ?? '')
    .split(',')
    .map(x => x.trim())
    .filter(x => x && x.length < 200 && !x.includes('\0'))
    .slice(0, 20)
    .flatMap(x => {
      const not = x[0] === '!',
        g = x
          .replace(/^!/, '')
          .replace(/^\.?\//, '')
          .replace(/\/$/, '');
      if (!g || g.includes('..')) return [];
      const at = not ? ':(exclude,glob)' : ':(glob)',
        plain = !/[*?[]/.test(g);
      return plain ? [`${at}**/${g}`, `${at}**/${g}/**`] : [g.includes('/') ? `${at}${g}` : `${at}**/${g}`];
    });
}

export class Ide {
  // places(t): [{ id, dir, base, by, title, branch }], the thread's own folder first, with no id. acts(t): what was run there. told(t, place, text): lets the people concerned know.
  // work(): the work of all threads, for what was asked for and what came of it.
  constructor({ places, acts, told = () => {}, saved = () => {}, data, work = () => null }) {
    this.jobsOf = work;
    this.all = places;
    this.acts = acts;
    this.told = told;
    this.saved = saved;
    this.data = data;
    this.looks = null;
    this.line = Promise.resolve();
  }
  place(t, id = '') {
    const p = this.all(t).find(p => p.id === (id ?? ''));
    if (!p) throw err('That copy has been brought in already.');
    return p;
  }
  places(t) {
    return this.all(t).map(({ id, dir, by, title, branch }) => ({
      id,
      dir: dir.split(path.sep).join('/'),
      by: by ?? null,
      title: title ?? '',
      branch: branch ?? '',
    }));
  }

  /* ---------- files ---------- */
  async tree(t, id, was) {
    const p = this.place(t, id);
    project.forget(p.dir);
    const [l, gone] = await Promise.all([
        project.every(p.dir),
        git(p.dir, ['ls-files', '-d', '-z', '--', '.']).catch(() => ''),
      ]),
      off = new Set(gone.split('\0')),
      files = off.size > 1 ? l.filter(f => !off.has(f)) : l,
      stamp = sha(files.join('\n'));
    return stamp === was ? null : { stamp, files };
  }
  async file(t, id, p, { was = '', sure = false } = {}) {
    const at = this.place(t, id);
    if (!sure && secretish(p)) {
      await opened.at(at.dir, p);
      return { path: p, secret: true };
    }
    return opened.read(at.dir, p, was, at.base);
  }
  async picture(t, id, p, res) {
    const f = await opened.at(this.place(t, id).dir, p),
      type = PICTURE[path.extname(f).slice(1).toLowerCase()],
      s = await stat(f);
    if (!type || !s.isFile() || s.size > 30e6) throw err('This cannot be shown here.');
    res.writeHead(200, {
      'content-type': type,
      'content-length': s.size,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    });
    createReadStream(f)
      .on('error', () => res.destroy())
      .pipe(res);
  }
  async write(t, { place, path: p, text, was, crlf }) {
    const at = this.place(t, place);
    if (typeof text === 'string') this.saved(String(p), crlf ? text.replace(/\r?\n/g, '\r\n') : text);
    const r = await opened.write(at.dir, { path: p, text, was, crlf });
    if (!was) project.forget(at.dir);
    this.told(t, at, `The user changed ${String(p).slice(0, 300)} themselves. Read it again before you change it.`);
    return r;
  }
  async rename(t, { place, path: p, to }) {
    const at = this.place(t, place),
      name = cleanName(to);
    if (!name) throw err('That name does not work.');
    if (name === p) return { path: name };
    const from = await opened.at(at.dir, p),
      goal = await opened.at(at.dir, name, true),
      [a, b] = await Promise.all([stat(from), stat(goal).catch(() => null)]);
    if (b && b.ino !== a.ino) throw err(`There is already something called ${name}.`);
    if ((goal + path.sep).startsWith(from + path.sep) && goal !== from) throw err('A folder cannot go into itself.');
    await mkdir(path.dirname(goal), { recursive: true });
    await swap(from, goal);
    project.forget(at.dir);
    this.told(t, at, `The user renamed ${p} to ${name}.`);
    return { path: name };
  }
  // Nothing is thrown away at once: it is put aside for a week, so taking it back is one click.
  async remove(t, { place, path: p }) {
    const at = this.place(t, place),
      from = await opened.at(at.dir, p),
      id = `${Date.now()}-${sha(from + Math.random()).slice(0, 8)}`,
      bin = path.join(this.data, 'removed'),
      box = path.join(bin, id);
    await mkdir(box, { recursive: true });
    await this.empty(bin);
    const to = path.join(box, 'it');
    try {
      await swap(from, to);
    } catch (e) {
      if (e.code !== 'EXDEV') throw e;
      await cp(from, to, { recursive: true });
      await rm(from, { recursive: true });
    }
    await writeFile(path.join(box, 'was.json'), JSON.stringify({ dir: at.dir, path: p }));
    project.forget(at.dir);
    this.told(t, at, `The user deleted ${p}.`);
    return { id };
  }
  async restore(t, { place, id }) {
    if (!/^\d+-[\da-f]{8}$/.test(id)) throw err('That is not here any more.');
    const at = this.place(t, place),
      box = path.join(this.data, 'removed', id),
      was = JSON.parse(await readFile(path.join(box, 'was.json'), 'utf8').catch(() => 'null'));
    if (!was || was.dir !== at.dir) throw err('That is not here any more.');
    const to = await opened.at(at.dir, was.path, true);
    if (await stat(to).catch(() => null)) throw err('There is a file with that name again.');
    await mkdir(path.dirname(to), { recursive: true });
    await swap(path.join(box, 'it'), to).catch(async e => {
      if (e.code !== 'EXDEV') throw e;
      await cp(path.join(box, 'it'), to, { recursive: true });
    });
    await rm(box, { recursive: true, force: true });
    project.forget(at.dir);
    this.told(t, at, `The user brought ${was.path} back.`);
    return { path: was.path };
  }
  async empty(bin) {
    for (const n of await readdir(bin).catch(() => []))
      if (/^\d+-[\da-f]{8}$/.test(n) && Date.now() - parseInt(n, 10) > KEPT)
        await rm(path.join(bin, n), { recursive: true, force: true }).catch(() => {});
  }

  /* ---------- searching in files ---------- */
  // Git's own search: it is quick, leaves out what the project ignores, and is there wherever Git is.
  async search(t, { place, q, exact, word, re, where }, gone = () => {}) {
    const { dir } = this.place(t, place);
    q = String(q ?? '');
    if (!q.trim() || q.length > 500 || /[\0\n]/.test(q)) return { files: [], n: 0 };
    const repo = await git(dir, ['rev-parse', '--git-dir']).then(
        () => true,
        () => false,
      ),
      some = globs(where),
      yes = some.filter(g => !g.startsWith(':(exclude'));
    const args = [
      '-C',
      dir,
      '-c',
      'core.quotepath=off',
      'grep',
      repo ? '--untracked' : '--no-index',
      '-n',
      '-I',
      '-z',
      '--no-color',
      ...(exact ? [] : ['-i']),
      ...(word ? ['-w'] : []),
      re ? '-E' : '-F',
      '-e',
      q,
      '--',
      ...(yes.length ? yes : ['.']),
      ...some.filter(g => g.startsWith(':(exclude')),
      ...NEVER,
      ...HEAVY,
    ];
    return new Promise((ok, no) => {
      const c = spawn('git', args, {
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
          env: { ...process.env, LC_ALL: 'en_US.UTF-8', GIT_OPTIONAL_LOCKS: '0' },
        }),
        files = new Map();
      let left = '',
        said = '',
        n = 0,
        more = false;
      const stop = () => {
          more = true;
          c.kill();
        },
        slow = setTimeout(stop, 15_000);
      gone(() => c.kill());
      c.stdout.setEncoding('utf8');
      c.stdout.on('data', d => {
        left += d;
        let i;
        while ((i = left.indexOf('\n')) >= 0) {
          const l = left.slice(0, i);
          left = left.slice(i + 1);
          const [p, at, ...rest] = l.split('\0');
          if (!rest.length || secretish(p)) continue;
          if (n >= HITS) return stop();
          const text = rest.join('\0');
          let f = files.get(p);
          if (!f) {
            f = { path: p, lines: [] };
            files.set(p, f);
          }
          n++;
          f.lines.push([+at, text.length > 1200 ? text.slice(0, 1200) : text]);
        }
        if (left.length > 4e6) left = '';
      });
      c.stderr.on('data', d => {
        said += d;
      });
      c.on('error', e => no(err(e.message)));
      c.on('close', code => {
        clearTimeout(slow);
        if (code > 1 && !more && !n)
          return no(err(re ? 'That pattern does not work.' : said.trim().slice(0, 200) || 'The search did not work.'));
        ok({ files: [...files.values()], n, ...(more ? { more } : {}) });
      });
    });
  }

  /* ---------- what changed since you looked ---------- */
  // The state of a folder at one moment, as Git keeps states, but in a store of Huddl's own: nothing is written into the project. Only files that differ from the last commit are copied, and no large ones or secrets.
  one(f) {
    const p = this.line.then(f);
    this.line = p.catch(() => {});
    return p;
  }
  async seen() {
    return (this.looks ??= JSON.parse(
      await readFile(path.join(this.data, 'seen', 'seen.json'), 'utf8').catch(() => '{}'),
    ));
  }
  look(t, id) {
    const { dir } = this.place(t, id);
    return this.one(async () => {
      const all = await this.seen(),
        key = sha(dir),
        n = Date.now().toString(36),
        box = path.join(this.data, 'seen', `${key}-${n}`);
      let real;
      try {
        real = path.resolve(dir, (await git(dir, ['rev-parse', '--git-path', 'index'])).trim());
      } catch {
        return { at: null };
      }
      const store = path.resolve(dir, (await git(dir, ['rev-parse', '--git-path', 'objects'])).trim());
      await mkdir(path.join(box, 'objects'), { recursive: true });
      const index = path.join(box, 'index');
      await copyFile(real, index).catch(() => {});
      const env = {
          GIT_INDEX_FILE: index,
          GIT_OBJECT_DIRECTORY: path.join(box, 'objects'),
          GIT_ALTERNATE_OBJECT_DIRECTORIES: store,
        },
        l = [
          ...new Set(
            (await git(dir, ['ls-files', '-mo', '--exclude-standard', '-z', '--', '.'], { env }))
              .split('\0')
              .filter(Boolean),
          ),
        ].slice(0, 4000),
        good = [];
      for (const f of l) {
        if (secretish(f)) continue;
        const s = await stat(path.join(dir, f)).catch(() => null);
        if (!s || (s.isFile() && s.size <= BIG)) good.push(f);
      }
      if (good.length)
        await git(dir, ['update-index', '--add', '--remove', '-z', '--stdin'], { env, input: `${good.join('\0')}\0` });
      const tree = (await git(dir, ['write-tree'], { env })).trim(),
        old = all[key];
      all[key] = { tree, box: `${key}-${n}`, at: new Date().toISOString() };
      await writeFile(path.join(this.data, 'seen', 'seen.json'), JSON.stringify(all));
      if (old?.box) await rm(path.join(this.data, 'seen', old.box), { recursive: true, force: true });
      return { at: all[key].at };
    });
  }
  async base(t, id) {
    const { dir } = this.place(t, id),
      s = (await this.seen())[sha(dir)];
    if (!s) return null;
    const box = path.join(this.data, 'seen', s.box),
      store = path.resolve(dir, (await git(dir, ['rev-parse', '--git-path', 'objects'])).trim());
    return {
      ...s,
      dir,
      env: {
        GIT_INDEX_FILE: path.join(box, 'index'),
        GIT_ALTERNATE_OBJECT_DIRECTORIES: [path.join(box, 'objects'), store].join(path.delimiter),
      },
    };
  }
  since(t, id) {
    return this.one(async () => {
      const b = await this.base(t, id).catch(() => null);
      if (!b) return { at: null, files: [], more: 0 };
      try {
        const c = await project.changes(b.dir, b.tree, b.env);
        return { at: b.at, files: c.files.filter(f => !secretish(f.path)), more: c.more };
      } catch {
        return { at: null, files: [], more: 0 };
      }
    });
  }
  async was(t, id, p) {
    await opened.at(this.place(t, id).dir, p, true);
    const b = await this.base(t, id).catch(() => null);
    if (!b || secretish(p)) return { text: '' };
    return {
      text: (await git(b.dir, ['show', `${b.tree}:./${p}`], { env: b.env }).catch(() => '')).replaceAll('\r\n', '\n'),
    };
  }

  /* ---------- what was asked for ---------- */
  async asked(t) {
    const top = this.jobsOf().rooms.top(t),
      b = await this.jobsOf()
        .build.of(top.meta.folder || '')
        .catch(() => null);
    return asked({ messages: top.messages, jobs: top.jobs, here: top.id, proofs: b?.proofs ?? [] });
  }
  /** The words of the user a line of code was written for. */
  async why(t, id, p, line) {
    if (!(line > 0) || secretish(p)) return null;
    const at = this.place(t, id);
    await opened.at(at.dir, p, true);
    const jobs = this.jobsOf().jobs(t),
      got = await why(a => git(at.dir, a), p, line, jobs),
      // In a copy of the project, what is new there is the work it was made for.
      j = got && jobs.find(x => x.id === (got.job || (id && got.fresh ? id : '')));
    if (!got) return null;
    const ask = j && (await this.asked(t)).find(a => a.jobs.some(x => x.id === j.id));
    return {
      ...got,
      ...(j ? { made: { title: j.title, by: j.by ?? null, at: j.landed ?? '' } } : {}),
      ...(ask ? { ask: { n: ask.n, text: ask.text, at: ask.at, state: ask.state } } : {}),
    };
  }

  /* ---------- checks ---------- */
  // The newest run of each check anyone ran, with what it said is wrong. later: files changed after it, so it may be out of date.
  async checks(t) {
    const places = this.all(t),
      out = new Map();
    for (const { a, by, name } of this.acts(t)) {
      const c = checkOf(a),
        end = +new Date(a.began ?? a.at) + (a.ms ?? 0);
      if (!c) {
        if (a.kind !== 'run' || a.state !== 'failed' || !a.out) continue;
      }
      const dir = String(a.dir ?? a.folder ?? ''),
        full = dir.replace(/^~(?=[\\/]|$)/, HOME),
        p =
          places
            .filter(p => full === p.dir || full.startsWith(p.dir + path.sep))
            .sort((x, y) => y.dir.length - x.dir.length)[0] ??
          (by && places.find(p => p.by === by)) ??
          places[0],
        problems = problemsIn(a.out, p?.dir ?? '');
      if (!c && !problems.length) continue;
      const title = String(a.title ?? '').replace(/^cd ("[^"]*"|'[^']*'|\S+)\s*(&&|;|\n)\s*/, ''),
        key = `${p?.id ?? ''} ${c?.key ?? title}`,
        was = out.get(key);
      if (was && was.end > end) continue;
      out.set(key, {
        id: a.id,
        key,
        by,
        name,
        title: c?.by ?? title.slice(0, 80),
        at: new Date(end).toISOString(),
        end,
        place: p?.id ?? '',
        ok: c ? !c.fail && a.state === 'done' : false,
        pass: c?.pass ?? null,
        fail: c?.fail ?? null,
        problems,
      });
    }
    return [...out.values()]
      .sort((a, b) => b.end - a.end)
      .slice(0, 12)
      .map(({ end, ...c }) => c);
  }

  /* ---------- the way in ---------- */
  async get(t, what, q, { json, none, res }) {
    const id = q.get('place') ?? '',
      p = q.get('p') ?? '';
    if (what === 'places') return json(this.places(t));
    if (what === 'tree') {
      const got = await this.tree(t, id, q.get('was'));
      return got ? json(got) : none();
    }
    if (what === 'file') {
      const got = await this.file(t, id, p, { was: q.get('was') ?? '', sure: q.has('sure') });
      return got ? json(got) : none();
    }
    if (what === 'picture') return this.picture(t, id, p, res);
    if (what === 'since') return json(await this.since(t, id));
    if (what === 'was') return json(await this.was(t, id, p));
    if (what === 'checks') return json(await this.checks(t));
    if (what === 'why') return json((await this.why(t, id, p, Math.floor(+q.get('line')))) ?? {});
    if (what === 'asked')
      return json(
        q.has('job')
          ? { files: await filesOf(a => git(this.place(t).dir, a), this.jobsOf().jobs(t), q.get('job')) }
          : { asks: await this.asked(t) },
      );
    if (what === 'search')
      return json(
        await this.search(
          t,
          {
            place: id,
            q: q.get('q'),
            exact: q.has('exact'),
            word: q.has('word'),
            re: q.has('re'),
            where: q.get('where'),
          },
          f => res.on('close', f),
        ),
      );
    throw err('Not found', 404);
  }
  async post(t, b) {
    const f = { write: 'write', rename: 'rename', remove: 'remove', restore: 'restore' }[b.do];
    if (f)
      return this[f](t, {
        ...b,
        place: String(b.place ?? ''),
        ...(b.path === undefined ? {} : { path: String(b.path) }),
        ...(b.id === undefined ? {} : { id: String(b.id) }),
      });
    if (b.do === 'look') return this.look(t, String(b.place ?? ''));
    if (b.do === 'takeback') {
      const a = (await this.asked(t)).find(x => x.n === +b.n);
      if (!a) throw err('Nothing came of that yet.');
      return {
        title: `Take back: ${a.jobs.length === 1 ? a.jobs[0].title : `what #${a.n} asked for`}`,
        words: takeBack(a),
      };
    }
    throw err('Bad request');
  }
}
