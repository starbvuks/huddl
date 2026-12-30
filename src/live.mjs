// What everyone is writing, while they write it. Works only while somebody is looking.
// Two sources, so it does not matter which model it is or how it writes:
// - The words of a file as the model types them, from the models that send them (Claude, Kimi).
// - The files themselves: the thread's folder and every working copy are watched, so a change by a tool, a script or a command shows as well.
import { execFile, spawn } from 'node:child_process';
import { watch } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { HOME } from './platform.mjs';
import { soul } from './rooms.mjs';
import { diffOf } from './diff.mjs';

const BIG = 400_000,
  MOST = 120,
  SETTLE_MS = 90,
  TYPE_MS = 80,
  IDLE_MS = 4000,
  TICK_MS = 600,
  NEAR_MS = 15_000;
const SKIP =
  /(^|[\\/])(\.git|node_modules|\.trail|\.next|\.nuxt|\.svelte-kit|dist|build|out|coverage|DerivedData|Pods|__pycache__|\.venv|venv|target|\.turbo|\.cache|\.build|\.DS_Store)([\\/]|$)|(^|[\\/])\.env[^\\/]*$|\.(pem|key|p8|p12|pfx|jks|keystore|log|sqlite3?|db|db-wal|db-shm|png|jpe?g|gif|webp|heic|ico|icns|pdf|zip|gz|mp[34]|mov|wav|woff2?|ttf|otf|wasm|tsbuildinfo)$|~$|\.sw[pox]$|\.tmp[^\\/]*$/i;
// What a commit or another branch leaves behind, and folders where so much goes on that nobody wants to hear of it.
const GIT = /^\.git[\\/](HEAD|index|logs[\\/]HEAD|refs[\\/]heads[\\/].+)$/,
  NOISE =
    /(^|[\\/])(\.git|node_modules|\.next|\.nuxt|\.svelte-kit|DerivedData|Pods|__pycache__|\.venv|venv|\.turbo|\.cache|\.build|\.trail)([\\/]|$)|\.DS_Store$|\.lock$/;
const git = (dir, args) =>
  new Promise(ok =>
    execFile(
      'git',
      ['-C', dir, '-c', 'core.quotepath=off', ...args],
      { timeout: 15_000, maxBuffer: 4e6, windowsHide: true },
      (e, out) => ok(e ? null : out),
    ),
  );
const ignored = (dir, rel) =>
  new Promise(ok => {
    const c = spawn('git', ['-C', dir, 'check-ignore', '-q', '--', rel], { stdio: 'ignore', windowsHide: true });
    c.on('error', () => ok(false));
    c.on('close', code => ok(code === 0));
  });

// A half-written answer in JSON, read as far as it goes: {"path":"a.js","content":"let x
export function loose(s) {
  const open = [];
  let text = false,
    whole = s;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (!text) {
      if (c === '"') text = true;
      else if (c === '{') open.push('}');
      else if (c === '[') open.push(']');
      else if (c === '}' || c === ']') open.pop();
      continue;
    }
    if (c === '"') text = false;
    else if (c === '\\') {
      const more = s[i + 1] === 'u' ? 6 : 2;
      if (i + more > s.length) {
        whole = s.slice(0, i);
        break;
      }
      i += more - 1;
    }
  }
  const end = open.reverse().join('');
  whole = text ? `${whole}"` : whole.replace(/[,\s]+$/, '');
  for (const t of [whole + end, `${whole}:null${end}`, `${whole}null${end}`])
    try {
      return JSON.parse(t);
    } catch {
      /* not that */
    }
  return null;
}
// What a tool that writes files was told, whatever its words for it are. null: not a file, or too early to tell.
export function drafted(name, input) {
  if (!input || !/write|edit|replace|create|patch/i.test(name)) return null;
  const p = input.file_path ?? input.path ?? input.filePath ?? input.notebook_path;
  if (typeof p !== 'string' || !p) return null;
  const one = e => {
    const old = e?.old_string ?? e?.oldString ?? e?.old,
      now = e?.new_string ?? e?.newString ?? e?.new;
    return typeof old === 'string' && typeof now === 'string'
      ? { old, now, all: !!(e.replace_all ?? e.replaceAll) }
      : null;
  };
  const next = input.content ?? input.new_source;
  if (typeof next === 'string') return { path: p, next, add: input.mode === 'append' };
  const edits = (
    Array.isArray(input.edits) ? input.edits : Array.isArray(input.edit) ? input.edit : [input.edit ?? input]
  )
    .map(one)
    .filter(Boolean);
  return edits.length ? { path: p, edits } : null;
}
// The smallest single piece that turns one text into the other.
export function splice(a, b) {
  const most = Math.min(a.length, b.length);
  let at = 0,
    end = 0;
  while (at < most && a.charCodeAt(at) === b.charCodeAt(at)) at++;
  while (end < most - at && a.charCodeAt(a.length - 1 - end) === b.charCodeAt(b.length - 1 - end)) end++;
  return { from: at, cut: a.length - at - end, put: b.slice(at, b.length - end) };
}
export function counted(a, b) {
  if (a === b) return [0, 0];
  const size = t => (t ? t.split('\n').length - +t.endsWith('\n') : 0),
    n = size(a),
    m = size(b);
  if (!n || !m || n * m > 4e6) return [!n ? m : Math.max(0, m - n), !m ? n : Math.max(0, n - m)];
  let add = 0,
    del = 0;
  for (const l of diffOf(a, b, 0).split('\n'))
    if (l[0] === '+') add++;
    else if (l[0] === '-') del++;
  return [add, del];
}
const text = async file => {
  const s = await stat(file).catch(() => null);
  if (!s) return null;
  if (!s.isFile() || s.size > BIG) return undefined;
  const b = await readFile(file).catch(() => null);
  return b === null ? null : b.includes(0) ? undefined : b.toString('utf8');
};
const line = (type, data) => `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;

// When the present stretch of work began: back from the newest piece of work, as long as they follow each other closely.
export function stretch(jobs, now = Date.now(), gap = 45 * 60_000, most = 12 * 3600_000) {
  let from = null;
  for (const at of jobs
    .map(j => Date.parse(j.made))
    .filter(Boolean)
    .sort((a, b) => b - a)) {
    if ((from ?? now) - at > (from ? gap : most)) break;
    from = at;
  }
  return from && new Date(from).toISOString();
}

export class Live {
  // places(t): where they work, [{ dir, base, by, job, title }]. The thread's own folder has no by.
  constructor({ rooms, places, changes }) {
    this.rooms = rooms;
    this.places = places;
    this.changes = changes;
    this.on = new Map();
    this.drafts = new Map();
  }
  seen(t) {
    return this.on.get(this.rooms.top(t).id);
  }
  async open(t, res) {
    const top = this.rooms.top(t);
    let v = this.on.get(top.id);
    if (!v) {
      v = { top, clients: new Set(), files: new Map(), dirs: new Map(), known: new Map(), people: '' };
      this.on.set(top.id, v);
      v.ready = this.places_(v).catch(() => {});
      v.tick = setInterval(() => this.beat(v), TICK_MS);
      v.tick.unref();
    }
    res.on('close', () => {
      v.clients.delete(res);
      if (!v.clients.size) this.shut(v);
    });
    await v.ready;
    if (res.destroyed || res.closed) return;
    res.write(line('all', { people: this.people(v), files: [...v.files.values()].map(f => this.view(f)) }));
    v.clients.add(res);
  }
  shut(v) {
    clearInterval(v.tick);
    for (const d of v.dirs.values()) d.eye?.close();
    if (this.on.get(v.top.id) === v) this.on.delete(v.top.id);
  }
  ping() {
    for (const v of this.on.values()) for (const c of v.clients) c.write(': ping\n\n');
  }
  close() {
    for (const v of [...this.on.values()]) this.shut(v);
  }
  tell(v, type, data) {
    const l = line(type, data);
    for (const c of v.clients) c.write(l);
  }
  view(f) {
    return {
      k: f.k,
      path: f.path,
      title: f.title,
      own: f.own,
      by: f.by,
      at: f.at,
      add: f.add,
      del: f.del,
      gone: f.text === null,
      base: f.base,
      text: f.sent,
    };
  }

  /* ---------- where they work ---------- */
  async places_(v) {
    const now = this.places(v.top).filter(p => p.dir && path.resolve(p.dir) !== HOME);
    for (const [dir, d] of v.dirs)
      if (!now.some(p => p.dir === dir)) {
        d.eye?.close();
        v.dirs.delete(dir);
        this.left(v, d);
      }
    await Promise.all(
      now
        .filter(p => !v.dirs.has(p.dir))
        .map(async p => {
          const d = { ...p, due: new Set(), out: new Map() };
          v.dirs.set(p.dir, d);
          d.git = (await git(p.dir, ['rev-parse', '--show-prefix'])) !== null; // The thread's own folder is compared with how it was when this stretch of work began, so what was committed since still counts as new.
          d.base ??= d.git
            ? (p.since &&
                (await git(p.dir, ['rev-list', '-1', '--first-parent', `--before=${p.since}`, 'HEAD']))?.trim()) ||
              (await git(p.dir, ['rev-parse', 'HEAD']))?.trim()
            : null;
          try {
            d.eye = watch(p.dir, { recursive: true }, (_, name) => {
              if (!name) return;
              this.stir(v, d, String(name));
              if (SKIP.test(name)) return;
              d.due.add(String(name));
              clearTimeout(d.timer);
              d.timer = setTimeout(() => {
                const l = [...d.due];
                d.due.clear();
                if (l.length > 400) return;
                for (const rel of l) this.touch(v, d, rel);
              }, SETTLE_MS);
            });
            d.eye.on('error', () => {});
          } catch {
            /* it cannot be watched: what they say they changed still shows */
          }
          if (d.git) {
            const c = await this.changes(p.dir, d.base ?? undefined).catch(() => null);
            await Promise.all(
              (c?.files ?? [])
                .filter(f => !SKIP.test(f.path))
                .slice(0, 60)
                .map(f => this.touch(v, d, f.path, null, true)),
            );
          }
        }),
    );
  }
  // Something on the disk moved: only where, for the code view to look again. Nothing moves, nothing is sent.
  stir(v, d, name) {
    const git = GIT.test(name);
    if (!git && NOISE.test(name)) return;
    d.moved ??= { paths: new Set(), git: false };
    if (git) d.moved.git = true;
    else if (d.moved.paths.size <= 200) d.moved.paths.add(name.split(path.sep).join('/'));
    d.stirred ??= setTimeout(() => {
      const { paths, git } = d.moved;
      d.moved = d.stirred = null;
      this.tell(v, 'disk', {
        dir: d.dir.split(path.sep).join('/'),
        paths: [...paths].slice(0, 200),
        many: paths.size > 200,
        git,
      });
    }, 120);
  }
  // A copy is gone once its work was brought in. What was in it lives on in the thread's folder.
  left(v, d) {
    for (const f of [...v.files.values()])
      if (f.dir === d.dir) {
        v.known.set(f.path, { by: f.by[0], text: f.text });
        v.files.delete(f.k);
        this.tell(v, 'drop', { k: f.k });
      }
  }
  /* ---------- who did it ---------- */
  // The user saved this themselves: nobody else is credited for it.
  hands(rel, text) {
    (this.saved ??= new Map()).set(rel, text);
    if (this.saved.size > 40) this.saved.delete(this.saved.keys().next().value);
  }
  who(v, d, file, first) {
    if (d.by) return d.by;
    const now = Date.now();
    let best = null;
    if (
      this.saved?.get(path.relative(d.dir, file).split(path.sep).join('/')) === v.files.get(file)?.next &&
      v.files.get(file)?.next
    )
      return 'user';
    // Brought in from someone's copy: it is theirs, whoever else is busy here.
    const rel = path.relative(d.dir, file),
      here = v.files.get(file)?.next,
      from =
        here === undefined
          ? null
          : ([...v.files.values()].find(f => f.dir !== d.dir && f.path === rel && f.text === here) ??
            (v.known.get(rel)?.text === here ? { by: [v.known.get(rel).by] } : null));
    if (from?.by[0]) return from.by[0];
    for (const r of first ? this.rooms.ever(v.top) : this.rooms.family(v.top))
      for (let i = r.acts.length - 1, n = 0; i >= 0 && n < (first ? 600 : 60); i--, n++) {
        const a = r.acts[i],
          at = Date.parse(a.began ?? a.at) + (a.ms ?? 0),
          mine = f => {
            if (!f) return false;
            f = path.normalize(f);
            return f === file || (first && f.endsWith(path.sep + rel));
          },
          named = mine(a.path) || a.files?.some(f => mine(f.path)),
          going = a.state === 'running';
        if (first && !named) continue; /* found on opening: only who is known to have changed it */
        if (!named && !(going && a.kind === 'run') && !(a.kind === 'run' && now - at < 1500)) continue;
        if (named && !going && now - at > NEAR_MS && best) continue;
        const score = (named ? 2 : 0) + (going ? 1 : 0);
        if (!best || score > best.score || (score === best.score && at > best.at))
          best = { score, at, by: soul(r, r.seat(a.by) ?? { id: a.by }) };
      }
    return best?.by ?? null;
  }
  /* ---------- a file changed ---------- */
  async touch(v, d, rel, by, first) {
    const file = path.join(d.dir, rel),
      k = file;
    if (d.out.get(rel) === true) return;
    if (d.git && !d.out.has(rel)) {
      d.out.set(rel, await ignored(d.dir, rel));
      if (d.out.get(rel)) return;
    }
    const now = await text(file);
    if (now === undefined) return;
    let f = v.files.get(k);
    if (!f && now === null) return;
    if (!f) {
      const base = d.git
        ? ((await git(d.dir, ['show', `${d.base ?? 'HEAD'}:./${rel.split(path.sep).join('/')}`])) ?? '')
        : first
          ? now
          : '';
      f = v.files.get(k);
      if (!f) {
        if (now === base) return;
        f = {
          k,
          dir: d.dir,
          path: rel,
          title: d.title ?? '',
          own: !d.by,
          base,
          text: '',
          sent: '',
          by: [],
          at: 0,
          fresh: true,
        };
        v.files.set(k, f);
        this.trim(v);
      }
    }
    if (f.draft && by === undefined && Date.now() - f.draft < 1000) return;
    f.draft = 0;
    f.next = now;
    this.set(v, f, now, by ?? this.who(v, d, file, first), first);
  }
  set(v, f, now, by, quiet = false, typing = false) {
    const next = now ?? '';
    if (!f.fresh && f.text === now && f.sent === next) return;
    const s = splice(f.sent, next),
      fresh = f.fresh;
    f.text = now;
    f.sent = next;
    f.fresh = false;
    if (by && f.by[0] !== by) f.by = [by, ...f.by.filter(x => x !== by)].slice(0, 4);
    f.at = quiet ? f.at || 1 : Date.now();
    if (!typing || Date.now() - (f.sum ?? 0) > 700) {
      f.sum = Date.now();
      [f.add, f.del] = counted(f.base, next);
    }
    this.tell(
      v,
      'file',
      fresh
        ? { ...this.view(f), text: undefined, fresh, ...s, quiet, typing }
        : { k: f.k, by: f.by, at: f.at, add: f.add, del: f.del, gone: now === null, ...s, typing },
    );
  }
  trim(v) {
    if (v.files.size <= MOST) return;
    const old = [...v.files.values()].sort((a, b) => a.at - b.at)[0];
    v.files.delete(old.k);
    this.tell(v, 'drop', { k: old.k });
  }
  /* ---------- while it is being typed ---------- */
  // key is the model's own name for this step. Words come much faster than anyone reads, so they go out a few times a second.
  typing(t, id, key, name, json) {
    const v = this.seen(t);
    if (!v) return;
    const at = `${t.id} ${id} ${key}`;
    let d = this.drafts.get(at);
    if (!d) {
      d = {};
      this.drafts.set(at, d);
    }
    Object.assign(d, { v, t, id, name, json });
    clearTimeout(d.end);
    d.end = this.rest(t, id, key);
    d.timer ??= setTimeout(() => {
      d.timer = null;
      this.draft(d).catch(() => {});
    }, TYPE_MS);
  }
  // Nothing more came: it is done, unless the user is still being asked about it.
  rest(t, id, key) {
    const at = `${t.id} ${id} ${key}`,
      w = setTimeout(() => {
        const d = this.drafts.get(at);
        if (!d) return;
        if (this.seen(t) && t.acts.some(a => a.by === id && a.state === 'waiting')) d.end = this.rest(t, id, key);
        else this.typed(t, id, key);
      }, IDLE_MS);
    w.unref?.();
    return w;
  }
  async draft(d) {
    const q = drafted(d.name, loose(d.json));
    if (!q) return;
    const { v, t } = d,
      place = [...v.dirs.values()]
        .filter(x => path.resolve(x.dir, q.path).startsWith(x.dir + path.sep))
        .sort((a, b) => b.dir.length - a.dir.length),
      by = soul(t, t.seat(d.id)),
      p = path.isAbsolute(q.path) ? place[0] : (place.find(x => x.by === by) ?? place.at(-1));
    if (!p) return;
    const file = path.resolve(p.dir, q.path),
      rel = path.relative(p.dir, file);
    if (SKIP.test(rel)) return;
    d.was ??= (await text(file)) ?? '';
    if (d.over) return;
    let now = d.was;
    if (q.next !== undefined) now = q.add ? d.was + q.next : q.next;
    else
      for (const e of q.edits) {
        const i = e.old ? now.indexOf(e.old) : -1;
        if (i < 0) continue;
        now = e.all ? now.split(e.old).join(e.now) : now.slice(0, i) + e.now + now.slice(i + e.old.length);
      }
    if (now === d.was) return;
    let f = v.files.get(file);
    if (!f) {
      const base = p.git
        ? ((await git(p.dir, ['show', `${p.base ?? 'HEAD'}:./${rel.split(path.sep).join('/')}`])) ?? '')
        : d.was;
      if (d.over) return;
      f = v.files.get(file) ?? {
        k: file,
        dir: p.dir,
        path: rel,
        title: p.title ?? '',
        own: !p.by,
        base,
        text: '',
        sent: d.was,
        by: [],
        at: 0,
        fresh: true,
      };
      if (f.fresh) {
        f.sent = '';
        v.files.set(file, f);
        this.trim(v);
      }
    }
    d.file = file;
    d.place = p;
    d.rel = rel;
    f.draft = Date.now();
    this.set(v, f, now, by, false, true);
  }
  // It was written, or it was not: from here on the file itself has the last word.
  typed(t, id, key) {
    const at = `${t.id} ${id} ${key}`,
      d = this.drafts.get(at);
    if (!d) return;
    clearTimeout(d.end);
    clearTimeout(d.timer);
    d.over = true;
    this.drafts.delete(at);
    if (d.file)
      setTimeout(() => {
        if (this.on.get(d.v.top.id) === d.v) this.touch(d.v, d.place, d.rel, soul(t, t.seat(id))).catch(() => {});
      }, 250).unref?.();
  }
  // A change they told Huddl about. It may lie outside every folder that is watched.
  acted(t, a) {
    const v = this.seen(t);
    if (!v || a.kind !== 'file' || a.state !== 'done') return;
    const by = soul(t, t.seat(a.by) ?? { id: a.by });
    for (const file of new Set([a.path, ...(a.files ?? []).map(f => f.path)].filter(Boolean))) {
      const d = [...v.dirs.values()]
        .filter(x => file.startsWith(x.dir + path.sep))
        .sort((x, y) => y.dir.length - x.dir.length)[0] ?? {
        dir: path.dirname(file),
        title: path.dirname(file).replace(HOME, '~'),
        out: new Map(),
        git: false,
      };
      const rel = path.relative(d.dir, file);
      if (!SKIP.test(rel)) this.touch(v, d, rel, by).catch(() => {});
    }
  }

  /* ---------- what each of them is at ---------- */
  people(v) {
    const jobs = this.rooms.top(v.top).jobs ?? [],
      drafts = [...this.drafts.values()],
      all = new Map();
    for (const r of this.rooms.family(v.top))
      for (const s of r.meta.seats) {
        const id = soul(r, s);
        if (s.away || s.muted) {
          if (!all.has(id)) all.set(id, null);
          continue;
        }
        const busy = !!r.run.get(s.id)?.busy,
          mine = r.acts.filter(a => a.by === s.id && (a.kind === 'run' || a.kind === 'file' || a.kind === 'browser')),
          a = mine.findLast(x => x.state === 'running' || x.state === 'waiting') ?? mine.at(-1),
          going = a && (a.state === 'running' || a.state === 'waiting'),
          draft = drafts.find(d => d.file && d.t === r && d.id === s.id);
        const doing = draft ? 'write' : going ? (a.state === 'waiting' ? 'ask' : a.kind) : busy ? 'think' : '',
          job = jobs.find(j => j.by === id && j.state === 'doing')?.title ?? '',
          run = mine.findLast(x => x.kind === 'run');
        const p = {
            id,
            doing,
            job,
            room: r === v.top ? '' : r.meta.title,
            what: draft ? path.basename(draft.file) : going ? String(a.title ?? '').slice(0, 160) : '',
            run: run
              ? {
                  title: String(run.title ?? '').slice(0, 200),
                  state: run.state,
                  code: run.code ?? null,
                  out: String(run.out ?? '').slice(-1600),
                  at: run.began ?? run.at,
                }
              : null,
          },
          had = all.get(id);
        if (!had || (!had.doing && (p.doing || p.job || !had.job))) all.set(id, p);
      }
    return [...all.values()].filter(Boolean);
  }
  async beat(v) {
    if (v.beating) return;
    v.beating = true;
    try {
      await this.places_(v);
      const p = this.people(v),
        s = JSON.stringify(p);
      if (s !== v.people) {
        v.people = s;
        this.tell(v, 'people', { people: p });
      }
    } catch {
      /* next time */
    } finally {
      v.beating = false;
    }
  }
}
