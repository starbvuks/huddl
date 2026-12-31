// The code a thread works on: its files, what changed, its branches and commits, and what of it is running right now. Reads with Git, and changes something only when the user presses a button.
import { execFile } from 'node:child_process';
import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { randomBytes } from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { homesOf, portsIn } from './listening.mjs';
import { giveHelper, isHelper, withHelper } from './mirror.mjs';
import { LINUX, WIN } from './platform.mjs';
const run = (cmd, args, { ok = [0], cwd, env = {} } = {}) =>
  new Promise((yes, no) =>
    execFile(
      cmd,
      args,
      {
        cwd,
        timeout: 60_000,
        maxBuffer: 32e6,
        windowsHide: true,
        env: {
          ...process.env,
          GIT_TERMINAL_PROMPT: '0',
          GIT_EDITOR: 'true',
          GIT_OPTIONAL_LOCKS: '0',
          LC_ALL: 'C',
          ...env,
        },
      },
      (e, out, err) =>
        e && !ok.includes(e.code)
          ? no(
              Object.assign(
                new Error(
                  (String(err).trim() || String(out).trim() || e.message)
                    .split('\n')
                    .filter(l => !/^hint:/.test(l))
                    .slice(0, 6)
                    .join('\n')
                    .slice(0, 600),
                ),
                { code: 409 },
              ),
            )
          : yes(String(out)),
    ),
  );
const git = (dir, args, o) => run('git', ['-C', dir, '-c', 'core.quotepath=off', ...args], o),
  EMPTY = '4b825dc642cb6eb9a060e54bf8d69288fbee4904',
  MOST = 300,
  LONG = 400_000;
const inside = (dir, p) => p === dir || p.startsWith(dir + path.sep),
  bad = m => Object.assign(new Error(m), { code: 409 });
const NOT = /^(node_modules|\.git|\.next|\.venv|__pycache__|DerivedData|Pods)$/;

/* ---------- pointing at a file ---------- */
const lists = new Map();
async function all(dir) {
  const old = lists.get(dir);
  if (old && Date.now() - old.at < 8000) return old.l;
  let l;
  try {
    l = (await git(dir, ['ls-files', '-co', '--exclude-standard', '-z', '--', '.'])).split('\0').filter(Boolean);
  } catch {
    l = [];
    const walk = async (d, deep) => {
      for (const e of await readdir(path.join(dir, d), { withFileTypes: true }).catch(() => [])) {
        if (l.length > 8000 || NOT.test(e.name) || e.name.startsWith('.')) continue;
        const p = d ? `${d}/${e.name}` : e.name;
        if (e.isFile()) l.push(p);
        else if (e.isDirectory() && deep) await walk(p, deep - 1);
      }
    };
    await walk('', 6);
  }
  l = [...new Set(l)].slice(0, 60_000);
  lists.set(dir, { at: Date.now(), l });
  if (lists.size > 20) lists.delete(lists.keys().next().value);
  return l;
}
// The name counts most, then the path, then the letters in order: "acjs" finds "app/core.js".
export function rank(list, q) {
  q = q.toLowerCase().replace(/^\.?\//, '');
  const score = p => {
    const s = p.toLowerCase(),
      n = s.slice(s.lastIndexOf('/') + 1);
    if (n === q) return 0;
    if (n.startsWith(q)) return 1;
    if (n.includes(q)) return 2;
    if (s.includes(q)) return 3;
    let i = 0;
    for (const c of s) if (c === q[i]) i++;
    return i === q.length && q.length > 2 ? 5 : 9;
  };
  return list
    .map(p => [score(p), p])
    .filter(([s]) => s < 9)
    .sort((a, b) => a[0] - b[0] || a[1].length - b[1].length || a[1].localeCompare(b[1]))
    .map(([, p]) => p);
}
export const tree = async dir => (await all(dir)).slice(0, 20_000),
  every = all,
  forget = dir => lists.delete(dir);
export const paths = async (dir, q) => rank(await all(dir), q).slice(0, 12);

/* ---------- what changed ---------- */
const head = async dir => (await git(dir, ['rev-parse', '-q', '--verify', 'HEAD'], { ok: [0, 1] })).trim() || EMPTY;
const lines = async f => {
  const s = await stat(f).catch(() => null);
  if (!s?.isFile() || s.size > 2e6) return null;
  const b = await readFile(f).catch(() => null);
  if (!b || b.subarray(0, 8000).includes(0)) return null;
  let n = 0;
  for (const c of b) if (c === 10) n++;
  return n + (b.length && b.at(-1) !== 10 ? 1 : 0);
};
async function counted(dir, base, o) {
  // path: [added, removed], empty for anything that is not text
  const out = new Map(),
    p = (await git(dir, ['diff', '--no-ext-diff', '-M', '--relative', '--numstat', '-z', base, '--', '.'], o)).split(
      '\0',
    );
  for (let i = 0; i < p.length; i++) {
    const m = p[i].match(/^(\d+|-)\t(\d+|-)\t(.*)$/s);
    if (!m) continue;
    let name = m[3];
    if (!name) {
      i += 2;
      name = p[i];
    }
    out.set(name, m[1] === '-' ? [] : [+m[1], +m[2]]);
  }
  return out;
}
// env: another index and store to compare with (src/ide.mjs).
export async function changes(dir, base, env) {
  const from = base ?? (await head(dir)),
    [names, nums, fresh] = await Promise.all([
      git(dir, ['diff', '--no-ext-diff', '-M', '--relative', '--name-status', '-z', from, '--', '.'], { env }),
      counted(dir, from, { env }),
      git(dir, ['ls-files', '-o', '--exclude-standard', '-z', '--', '.'], { env }),
    ]),
    files = [],
    p = names.split('\0');
  for (let i = 0; i < p.length - 1; i++) {
    const k = p[i][0],
      from = 'RC'.includes(k) ? p[++i] : '',
      name = p[++i],
      n = nums.get(name) ?? [];
    files.push({
      path: name,
      ...(from ? { from } : {}),
      kind: k === 'C' ? 'A' : k,
      add: n[0] ?? null,
      del: n[1] ?? null,
    });
  }
  const extra = fresh.split('\0').filter(Boolean);
  for (const f of extra.slice(0, MOST))
    files.push({ path: f, kind: 'A', loose: true, add: await lines(path.join(dir, f)), del: 0 });
  files.sort((a, b) => a.path.localeCompare(b.path));
  return { files: files.slice(0, MOST), more: Math.max(0, files.length - MOST) + Math.max(0, extra.length - MOST) };
}
const FORM = '%h%x1f%an%x1f%aI%x1f%D%x1f%s%x1e';
export async function state(dir) {
  try {
    await git(dir, ['rev-parse', '--show-toplevel']);
  } catch {
    return { repo: false };
  }
  const [now, branch, log, refs, up] = await Promise.all([
      changes(dir),
      git(dir, ['branch', '--show-current']),
      git(dir, ['log', '-40', '--no-merges', `--format=${FORM}`, '--', '.']).catch(() => ''),
      git(dir, [
        'for-each-ref',
        'refs/heads',
        '--sort=-committerdate',
        '--count=60',
        '--format=%(refname:short)%1f%(committerdate:iso-strict)%1f%(worktreepath)',
      ]).catch(() => ''),
      git(dir, ['rev-list', '--left-right', '--count', '@{u}...HEAD'])
        .catch(async () =>
          (await git(dir, ['remote'])).split('\n').includes('origin')
            ? `0 ${await git(dir, ['rev-list', '--count', 'HEAD', '--not', '--remotes=origin'])}`
            : '',
        )
        .catch(() => ''),
    ]),
    [behind, ahead] = up.trim().split(/\s+/).map(Number);
  return {
    repo: true,
    branch: branch.trim(),
    ...now,
    ...(up ? { ahead, behind } : {}),
    commits: log
      .split('\x1e')
      .map(s => s.trim().split('\x1f'))
      .filter(c => c.length === 5)
      .map(([hash, by, at, on, subject]) => ({
        hash,
        by,
        at,
        subject,
        ...(on.includes('origin/') ? { sent: true } : {}),
      })),
    branches: refs
      .split('\n')
      .filter(Boolean)
      .map(l => l.split('\x1f'))
      .map(([name, at, where]) => ({ name, at, ...(where && name !== branch.trim() ? { away: true } : {}) })),
  };
}
const short = s => (s.length > LONG ? `${s.slice(0, LONG)}\n` : s);
export async function patch(dir, { file, hash, base } = {}) {
  if (hash) {
    if (!/^[0-9a-f]{4,40}$/.test(hash)) throw bad('There is no such commit.');
    return short(
      await git(dir, ['show', '--no-ext-diff', '--no-color', '-M', '--format=', '--first-parent', hash, '--', '.']),
    );
  }
  const from = base ?? (await head(dir)),
    now = await changes(dir, from),
    want = file ? now.files.filter(f => f.path === file) : now.files;
  if (!want.length) return '';
  const old = want.filter(f => !f.loose),
    out = old.length
      ? await git(dir, [
          'diff',
          '--no-ext-diff',
          '--no-color',
          '-M',
          '--relative',
          from,
          '--',
          ...(file ? old.flatMap(f => (f.from ? [f.from, f.path] : [f.path])) : ['.']),
        ])
      : '';
  let more = '';
  for (const f of want.filter(f => f.loose)) {
    if (out.length + more.length > LONG) break;
    more += await git(
      dir,
      ['diff', '--no-ext-diff', '--no-color', '--no-index', '--', WIN ? 'NUL' : '/dev/null', f.path],
      { ok: [0, 1] },
    ).catch(() => '');
  }
  return short(out + more);
}
export async function commit(dir, message, files) {
  message = String(message ?? '').trim();
  if (!message) throw bad('Say in a few words what changed.');
  const now = await changes(dir),
    pick = Array.isArray(files) ? now.files.filter(f => files.includes(f.path)) : now.files;
  if (!pick.length) throw bad('There is nothing to commit.');
  const names = pick.flatMap(f => (f.from ? [f.from, f.path] : [f.path]));
  await git(dir, ['add', '-A', '--', ...names]);
  await git(dir, ['commit', '-q', '-m', message.slice(0, 5000), '--only', '--', ...names]);
  return (await git(dir, ['rev-parse', '--short', 'HEAD'])).trim();
}
export async function branch(dir, name, fresh) {
  name = String(name ?? '').trim();
  if (name.startsWith('-')) throw bad('That name does not work for a branch.');
  await git(dir, ['check-ref-format', '--branch', name]).catch(() => {
    throw bad('That name does not work for a branch.');
  });
  await git(dir, fresh ? ['switch', '-q', '-c', name] : ['switch', '-q', '--no-guess', name]);
}
// A branch that was never sent goes to where the project is shared, under the same name.
export const push = async dir =>
  git(
    dir,
    (await git(dir, ['rev-parse', '--abbrev-ref', '@{u}']).catch(() => ''))
      ? ['push', '-q']
      : ['push', '-q', '-u', 'origin', 'HEAD'],
  );

/* ---------- asking to bring a branch in ---------- */
const REPO =
  /^(?:https?:\/\/(?:[^@/]+@)?github\.com\/|(?:ssh:\/\/)?git@github\.com[:/])([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/;
export const github = url =>
  String(url ?? '')
    .trim()
    .match(REPO)?.[1] ?? null;
const trunk = async dir =>
  (await git(dir, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']).catch(() => ''))
    .trim()
    .replace(/^origin\//, '') ||
  (
    await git(dir, [
      'for-each-ref',
      '--format=%(refname:short)',
      'refs/remotes/origin/main',
      'refs/remotes/origin/master',
    ])
  )
    .split('\n')[0]
    .replace(/^origin\//, '') ||
  null;
// Through the GitHub command line, signed in as the user. Its own words are kept when it refuses, without the noise.
const gh = (dir, args) =>
  run('gh', args, { cwd: dir }).catch(e => {
    if (/ENOENT/.test(e.message))
      throw bad(
        'GitHub\'s command line (gh) is not on this computer. Install it, run "gh auth login" once, and try again.',
      );
    if (/auth login|not logged/i.test(e.message))
      throw bad('GitHub is not signed in on this computer. Run "gh auth login" in the terminal, then try again.');
    throw e;
  });
// What the branch would bring in, and the request that is already open for it.
export async function pull(dir) {
  const [remote, name, base] = await Promise.all([
      git(dir, ['remote', 'get-url', 'origin']).catch(() => ''),
      git(dir, ['branch', '--show-current']),
      trunk(dir).catch(() => null),
    ]),
    repo = github(remote),
    branch = name.trim();
  if (!repo || !branch || !base || branch === base) return null;
  const subjects = (
      await git(dir, ['log', '-40', '--no-merges', '--format=%s', `origin/${base}..HEAD`]).catch(() => '')
    )
      .split('\n')
      .filter(Boolean),
    open = subjects.length
      ? JSON.parse(
          await gh(dir, [
            'pr',
            'list',
            '-R',
            repo,
            '--head',
            branch,
            '--state',
            'open',
            '--json',
            'number,url,title,isDraft,mergeable,reviewDecision,statusCheckRollup',
            '--limit',
            '1',
          ]).catch(() => '[]'),
        )[0]
      : null;
  return { repo, branch, base, subjects, ...(open ? { open: stand(open) } : {}) };
}
// How a request stands: what GitHub tried on it, whether it still fits, and what the people reading it said. The same check run twice counts once, the last time.
export function stand({ statusCheckRollup: all = [], mergeable, reviewDecision, isDraft, ...pr }) {
  const last = new Map();
  for (const c of all ?? []) {
    const name = c.name ?? c.context ?? 'Check',
      at = c.startedAt ?? '',
      key = `${c.workflowName ?? ''} ${name}`,
      was = last.get(key);
    if (!was || at >= was.at)
      last.set(key, {
        name,
        at,
        url: c.detailsUrl ?? c.targetUrl ?? '',
        is: c.state
          ? ({ SUCCESS: 'ok', PENDING: 'going', EXPECTED: 'going' }[c.state] ?? 'bad')
          : c.status !== 'COMPLETED'
            ? 'going'
            : ['SUCCESS', 'NEUTRAL', 'SKIPPED'].includes(c.conclusion)
              ? 'ok'
              : 'bad',
      });
  }
  const l = [...last.values()];
  return {
    ...pr,
    ...(isDraft ? { draft: true } : {}),
    ...(mergeable === 'CONFLICTING' ? { clash: true } : {}),
    ...(reviewDecision === 'APPROVED'
      ? { review: 'ok' }
      : reviewDecision === 'CHANGES_REQUESTED'
        ? { review: 'changes' }
        : {}),
    checks: {
      all: l.length,
      going: l.filter(c => c.is === 'going').length,
      bad: l.filter(c => c.is === 'bad').map(({ name, url }) => ({ name, url: /^https:\/\//.test(url) ? url : '' })),
    },
  };
}
export async function request(dir, { title, text = '', draft = false }) {
  title = String(title ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
  if (!title) throw bad('Give it a title.');
  const p = await pull(dir);
  if (!p) throw bad('There is nothing here to ask for. It takes a branch of its own, in a project on GitHub.');
  if (p.open) return p.open;
  if (!p.subjects.length) throw bad('Nothing is committed on this branch yet.');
  await push(dir);
  const url = (
    await gh(dir, [
      'pr',
      'create',
      '-R',
      p.repo,
      '--head',
      p.branch,
      '--base',
      p.base,
      '--title',
      title,
      '--body',
      String(text).slice(0, 60_000),
      ...(draft ? ['--draft'] : []),
    ])
  )
    .trim()
    .split('\n')
    .at(-1);
  return { url, number: +url.split('/').pop() || null, title };
}

/* ---------- what is running ---------- */
const LSOF = LINUX ? 'lsof' : '/usr/sbin/lsof';
const listening = async () => {
  // port: process
  if (WIN) return portsIn(await run('netstat.exe', ['-ano']).catch(() => ''));
  const by = new Map();
  let pid;
  for (const l of (await run(LSOF, ['-nP', '-iTCP', '-sTCP:LISTEN', '-Fpn'], { ok: [0, 1] }).catch(() => '')).split(
    '\n',
  ))
    if (l[0] === 'p') pid = l.slice(1);
    else if (l[0] === 'n') {
      const port = +l.match(/:(\d+)$/)?.[1];
      if (port && /^n(\*|127\.|\[::1?\]|localhost)/.test(l)) by.set(port, pid);
    }
  return by;
};
const homes = async (pids, dirs) => {
  if (WIN) return homesOf(pids, dirs);
  const at = new Map();
  let pid;
  if (pids.length)
    for (const l of (
      await run(LSOF, ['-a', '-d', 'cwd', '-p', pids.join(','), '-Fpn'], { ok: [0, 1] }).catch(() => '')
    ).split('\n'))
      if (l[0] === 'p') pid = l.slice(1);
      else if (l[0] === 'n') at.set(pid, l.slice(1));
  return at;
};
const placed = async dirs => {
  const ports = await listening(),
    at = await homes([...new Set(ports.values())], dirs);
  return new Map([...ports].map(([port, pid]) => [port, at.get(pid) ?? '']));
};
// Which folder each program that answers on this Mac was started in: port: folder. Asked again at most every two seconds.
// On a PC it has to be known which folders are meant.
let served = null;
export const serving = (dirs = []) =>
  WIN
    ? placed(dirs)
    : served && Date.now() - served.at < 2000
      ? served.map
      : (served = {
          at: Date.now(),
          map: placed(),
        }).map;
const MARKS = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
// A title as it is read, not as it is written in the page.
const worded = s =>
  s
    .replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex, n, name) => {
      const c = hex ? Number.parseInt(hex, 16) : +n;
      return name ? (MARKS[name] ?? all) : c > 31 && c < 0x110000 ? String.fromCodePoint(c) : ' ';
    })
    .trim();
// Is it a web page? Asked over the loopback only.
const look = (port, host) =>
  new Promise(r => {
    const q = http.get({ host, port, path: '/', timeout: 900, headers: { accept: 'text/html' } }, res => {
      let s = '';
      const end = () =>
        r({
          port,
          host: host === '::1' ? 'localhost' : host,
          title: worded(s.match(/<title[^>]*>([^<]{1,80})/i)?.[1] ?? ''),
        });
      if (!/html/.test(res.headers['content-type'] ?? '') && !(res.statusCode >= 300 && res.statusCode < 400)) {
        res.destroy();
        return r(null);
      }
      res.on('data', c => {
        s += c;
        if (s.length > 20_000) res.destroy();
      });
      res.on('close', end);
      res.on('error', () => {});
    });
    q.on('error', () => r(null));
    q.on('timeout', () => {
      q.destroy();
      r(null);
    });
  });
// The host a web page answers on at that port, if one does. A list of files is not a page.
export const webAt = async port => {
  const g = (await look(port, '127.0.0.1')) ?? (await look(port, '::1'));
  return g && !LISTING.test(g.title) ? g.host : '';
};
const LISTING = /^(Directory listing for|Index of) /;
export async function running(dirs, said = [], mine = []) {
  const ports = await listening(),
    at = await homes([...new Set(ports.values())], dirs),
    want = new Set(said);
  for (const [port, pid] of ports) if (dirs.some(d => inside(d, at.get(pid) ?? ''))) want.add(port);
  const got = await Promise.all(
    [...want]
      .filter(p => !mine.includes(p))
      .slice(0, 12)
      .map(async p => (await look(p, '127.0.0.1')) ?? (await look(p, '::1'))),
  );
  return got
    .filter(g => g && !LISTING.test(g.title))
    .map(g => ({ url: `http://${g.host}:${g.port}/`, title: g.title, port: g.port }));
}
/** Everything that answers from one of these folders: `{ url, port, title, dir }`. A server that is no web page has no title. */
export async function servers(dirs, said = [], mine = []) {
  const ports = await listening(),
    at = await homes([...new Set(ports.values())], dirs),
    near = [...dirs].sort((a, b) => b.length - a.length),
    here = new Map(said.map(p => [p, dirs[0]]));
  for (const [port, pid] of ports) {
    const dir = near.find(d => inside(d, at.get(pid) ?? ''));
    if (dir) here.set(port, dir);
  }
  const got = await Promise.all(
    [...here]
      .filter(([p]) => !mine.includes(p))
      .slice(0, 16)
      .map(async ([port, dir]) => {
        const page = (await look(port, '127.0.0.1')) ?? (await look(port, '::1'));
        // What a command said about a port says nothing about whether anybody still answers there.
        if (!page && !ports.has(port)) return null;
        return { port, dir, url: `http://${page?.host ?? '127.0.0.1'}:${port}/`, title: page?.title ?? null };
      }),
  );
  return got.filter(Boolean).sort((a, b) => (a.title === null) - (b.title === null) || a.port - b.port);
}
/** Where the code is and where it comes from, with every working copy of it. */
export async function whereabouts(dir) {
  const [remote, name, list] = await Promise.all([
      git(dir, ['remote', 'get-url', 'origin']).catch(() => ''),
      git(dir, ['branch', '--show-current']).catch(() => ''),
      git(dir, ['worktree', 'list', '--porcelain']).catch(() => ''),
    ]),
    trees = list
      .split('\n\n')
      .map(x => ({ path: x.match(/^worktree (.+)$/m)?.[1], branch: x.match(/^branch refs\/heads\/(.+)$/m)?.[1] ?? '' }))
      .filter(x => x.path);
  return { branch: name.trim(), repo: github(remote) || null, trees };
}
export const pages = async dir =>
  (await all(dir))
    .filter(p => /\.html?$/i.test(p) && !/(^|\/)(node_modules|dist|build|coverage|vendor|test|tests)\//.test(p))
    .sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b))
    .slice(0, 12);

// Which of these files are in the last commit.
export const committed = async (dir, files) => {
  const out = files.length
    ? await git(dir, ['ls-tree', '--name-only', '-z', 'HEAD', '--', ...files]).catch(() => '')
    : '';
  return new Set(out.split('\0').filter(Boolean));
};

// Plain pages from the folder, on an address of their own, so a page being built can never reach Huddl itself. Each folder has a secret in its address.
const TYPES = {
  html: 'text/html',
  htm: 'text/html',
  js: 'text/javascript',
  mjs: 'text/javascript',
  css: 'text/css',
  json: 'application/json',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  wasm: 'application/wasm',
  txt: 'text/plain',
  md: 'text/plain',
  csv: 'text/csv',
  xml: 'text/xml',
  map: 'application/json',
};
const blob = (dir, rev, f) =>
  new Promise(ok =>
    execFile(
      'git',
      ['-C', dir, 'show', `${rev}:./${f}`],
      { maxBuffer: 30e6, timeout: 10_000, encoding: 'buffer', windowsHide: true },
      (e, out) => ok(e ? null : out),
    ),
  );
const helped = b => Buffer.from(withHelper(b.toString('latin1')), 'latin1');
const plain = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};
export class Showing {
  constructor(port, host = '127.0.0.1') {
    this.keys = new Map();
    this.port = port;
    this.host = host;
    this.server = http.createServer((q, r) =>
      this.serve(q, r).catch(() => {
        if (!r.headersSent) r.writeHead(404);
        r.end();
      }),
    );
    this.server.on('error', e => {
      this.port = 0;
      console.error('Page previews are off:', e.message);
    });
    this.server.listen(port, host);
    this.server.unref();
  }
  // With a commit: the folder as it was then.
  at(dir, rev = '') {
    if (!this.port) return '';
    let k = [...this.keys].find(([, d]) => d.dir === dir && d.rev === rev)?.[0];
    if (!k) {
      k = randomBytes(12).toString('hex');
      this.keys.set(k, { dir, rev });
      const old = [...this.keys].filter(([, d]) => d.rev);
      if (old.length > 40) this.keys.delete(old[0][0]);
    }
    return `http://${this.host}:${this.port}/${k}/`;
  }
  // The folder a page is shown from.
  folder(url) {
    return this.keys.get(new URL(url).pathname.split('/')[1])?.dir ?? '';
  }
  async serve(q, r) {
    const no = () => r.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
    if (q.method !== 'GET' || q.headers.host !== `${this.host}:${this.port}`) return no();
    if (isHelper(q.url)) return giveHelper(r);
    const [, key, ...rest] = decodeURIComponent(new URL(q.url, 'http://x').pathname).split('/'),
      { dir, rev } = this.keys.get(key) ?? {};
    if (!dir || rest.some(p => p.startsWith('.') || p.includes('\\'))) return no();
    if (rev) return this.past(dir, rev, rest, q, r);
    let f = path.join(dir, ...rest);
    if ((await stat(f)).isDirectory()) f = path.join(f, 'index.html');
    f = await realpath(f);
    if (!inside(await realpath(dir), f) || path.basename(f).startsWith('.')) return no();
    const type = TYPES[path.extname(f).slice(1).toLowerCase()];
    if (!type) return no();
    if (type === 'text/html' && q.headers['sec-fetch-dest'] === 'iframe') {
      const b = helped(await readFile(f));
      return r
        .writeHead(200, { ...plain, 'content-type': 'text/html; charset=utf-8', 'content-length': b.length })
        .end(b);
    }
    r.writeHead(200, {
      'content-type': /^text|json|javascript/.test(type) ? `${type}; charset=utf-8` : type,
      'content-length': (await stat(f)).size,
      ...plain,
    });
    createReadStream(f)
      .on('error', () => r.destroy())
      .pipe(r);
  }
  // Out of Git, without touching what lies in the folder. A link is not followed: it could point out of the project.
  async past(dir, rev, rest, q, r) {
    let f = rest.join('/');
    if (!f || f.endsWith('/')) f += 'index.html';
    const type = TYPES[path.extname(f).slice(1).toLowerCase()],
      b = type && (await blob(dir, rev, f));
    if (!b) return r.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
    const all = type === 'text/html' && q.headers['sec-fetch-dest'] === 'iframe' ? helped(b) : b;
    r.writeHead(200, {
      ...plain,
      'content-type': /^text|json|javascript/.test(type) ? `${type}; charset=utf-8` : type,
      'content-length': all.length,
    }).end(all);
  }
}
