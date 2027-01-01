// Finds the projects of this computer, and shows its folders: what the user picks a thread's folder from.
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { asClaude, clouds, drives } from '../find/walk.mjs';
import { bring, folderName, freeName, onTheWeb, usualPlace, withHistory } from '../find/begin.mjs';
import { rank, spoken, twins } from '../find/rank.mjs';
import { HOME, WIN, end, full, placeOf, shortPath as short, startOwn, swap, yields } from '../platform.mjs';

const FRESH = 3 * 60_000,
  RECENT = 10_000,
  LONGEST = 60_000,
  SHOWN = 400;
const WALK = fileURLToPath(new URL('../find/walk.mjs', import.meta.url));
const refuse = text => {
  throw Object.assign(new Error(text), { code: 409 });
};
const within = (ms, what, p) =>
  Promise.race([p, new Promise((_, no) => setTimeout(no, ms, Object.assign(new Error(what), { code: 409 })).unref())]);
const key = p => (WIN || process.platform === 'darwin' ? p.toLowerCase() : p);
/** A path as people paste it: in quotes, as an address, with a file at the end. */
export function pasted(raw) {
  const s = String(raw ?? '')
    .trim()
    .replace(/^(["'])(.*)\1$/, '$2');
  if (!/^file:\/\//i.test(s)) return s;
  try {
    return fileURLToPath(s);
  } catch {
    return s;
  }
}
const isPath = s => /^(~([\\/]|$)|[\\/]|[a-z]:([\\/]|$)|\\\\)/i.test(s);

export class Finder {
  #file;
  #threads;
  #walk = null; // the search that is going on
  #found = { at: 0, projects: [], folders: [], opened: { used: {}, claude: {} }, drives: [], net: [] };
  #places = null; // all of it as one list, put together again when something changed
  #made = 0;
  #asked = { q: '', at: 0 }; // what was typed last, and since when
  /** @param {{ data: string, threads: Map<string, any>, settings?: any, begin?: typeof startOwn }} o */
  constructor({ data, threads, settings = null, begin = startOwn }) {
    this.settings = settings;
    this.#file = path.join(data, 'places.json');
    this.#threads = threads;
    this.begin = begin;
    this.ready = readFile(this.#file, 'utf8')
      .then(t => {
        const got = JSON.parse(t);
        if (Array.isArray(got.projects) && !this.#found.at) this.#found = { ...this.#found, ...got };
      })
      .catch(() => {});
  }

  /** Looks through the computer again when what is known is old. What was known stays until then. */
  look(old = FRESH) {
    if (this.#walk || Date.now() - this.#found.at < old) return this.#walk;
    const got = {
        at: 0,
        began: Date.now(),
        projects: [],
        folders: [],
        opened: { used: {}, claude: {} },
        drives: [],
        net: [],
      },
      first = !this.#found.at,
      known = [...this.#worked().keys()].map(placeOf);
    if (first) this.#found = got;
    this.#walk = new Promise(done => {
      const c = yields(this.begin(WALK, [JSON.stringify({ known: known.slice(0, 300), ms: LONGEST - 15_000 })]), 5),
        late = setTimeout(end, LONGEST, c);
      createInterface({ input: c.stdout }).on('line', l => {
        let x;
        try {
          x = JSON.parse(l);
        } catch {
          return;
        }
        if (x.projects) got.projects.push(...x.projects);
        if (x.folders) got.folders.push(...x.folders);
        // What is new is there at once, not only when all drives are through.
        if (!first)
          for (const p of x.projects ?? []) {
            const was = this.#found.projects.findIndex(y => y.path === p.path);
            if (was < 0) this.#found.projects.push(p);
            else this.#found.projects[was] = p;
          }
        if (x.opened) got.opened = x.opened;
        if (x.drives) Object.assign(got, { drives: x.drives, net: x.net });
        this.#places = null;
      });
      const over = () => {
        clearTimeout(late);
        done(undefined);
      };
      c.once('error', over);
      c.once('close', over);
    }).then(async () => {
      this.#walk = null;
      if (!got.projects.length && !got.folders.length && !first) return; // it could not start: what was known is better
      got.at = Date.now();
      this.#found = got;
      this.#places = null;
      const draft = `${this.#file}.new`;
      await writeFile(draft, JSON.stringify(got), { mode: 0o600 })
        .then(() => swap(draft, this.#file))
        .catch(() => {});
    });
    return this.#walk;
  }
  // The folders threads work in: how often, when last, and what those threads are called.
  #worked() {
    const by = new Map();
    for (const t of this.#threads.values()) {
      if (t.meta.dm || t.meta.side || t.guest?.()) continue;
      const f = t.meta.own?.was || t.meta.folder;
      if (!f) continue;
      const w = by.get(f) ?? { times: 0, used: 0, called: [] };
      w.times++;
      w.used = Math.max(w.used, Date.parse(t.messages?.at(-1)?.at ?? t.meta.created ?? '') || 0);
      if (t.meta.title && !t.meta.room) w.called.push(t.meta.title);
      by.set(f, w);
    }
    return by;
  }
  #list() {
    if (this.#places && Date.now() - this.#made < 5000) return this.#places;
    const all = new Map(),
      { projects, folders, opened } = this.#found,
      add = (p, x) => {
        const k = key(p),
          was = all.get(k);
        if (was) for (const [n, v] of Object.entries(x)) if (v !== undefined && v !== '') was[n] = v;
        if (!was) all.set(k, { path: p, name: path.basename(p) || p, project: false, ...x });
      };
    for (const { path: p, ...x } of projects) add(p, { ...x, project: true });
    for (const p of folders) if (!all.has(key(p))) add(p, {});
    for (const [f, w] of this.#worked()) add(placeOf(f), { ...w, project: true });
    for (const [p, used] of Object.entries(opened.used)) {
      const it = all.get(key(p));
      if (it) it.used = Math.max(it.used ?? 0, used);
    }
    if (Object.keys(opened.claude).length)
      for (const it of all.values()) {
        const used = opened.claude[asClaude(it.path)];
        if (used) it.used = Math.max(it.used ?? 0, used);
      }
    this.#places = twins([...all.values()].filter(p => p.path !== HOME));
    this.#made = Date.now();
    return this.#places;
  }
  #row(p) {
    const { name, kind = '', about = '', project, of, in: part } = p,
      when = Math.max(p.used ?? 0, p.when ?? 0);
    return {
      path: short(p.path),
      name,
      kind,
      about,
      project,
      when,
      ...(of ? { of: path.basename(of) } : {}),
      ...(part ? { in: path.basename(part) } : {}),
    };
  }

  /** What fits what was typed, the likeliest first. Without a word: what the user works on. */
  async search(typed = '', most = 40) {
    await this.ready;
    const web = onTheWeb(typed);
    if (web) {
      const here = this.#list().filter(p => p.project && p.name.toLowerCase() === web.name.toLowerCase());
      return {
        rows: here.slice(0, 5).map(p => this.#row(p)),
        looking: false,
        web: web.name,
        into: short(await this.usual()),
      };
    }
    const q = pasted(typed);
    if (q !== this.#asked.q) this.#asked = { q, at: Date.now() };
    const along = isPath(q) ? await this.#along(q) : null,
      rows = along ?? rank(this.#list(), q, { most, home: HOME }).map(p => this.#row(p));
    // Somebody who types looks for a certain one, and it may be from a minute ago. When there is nothing like it, only a search
    // that began after they typed can say so: one that was going on already may have been past its folder.
    if (!q) this.look();
    else if ((this.#found.began ?? 0) < this.#asked.at - (rows.length ? RECENT : 0)) this.look(0);
    return { rows, looking: !!this.#walk };
  }
  /** Folders whose path begins like this, as somebody types it. */
  async #along(q) {
    const at = full(q),
      ends = /[\\/]$/.test(q),
      here = await within(6000, 'That drive does not answer.', stat(at)).catch(() => null),
      rows = [];
    if (here?.isDirectory()) rows.push(this.#known(at));
    else if (here?.isFile()) return [this.#known(path.dirname(at))];
    const dir = here?.isDirectory() && ends ? at : path.dirname(at),
      start = dir === at ? '' : path.basename(at).toLowerCase(),
      names = await within(6000, '', subfolders(dir)).catch(() => []);
    for (const n of names)
      if (n.toLowerCase().startsWith(start) && path.join(dir, n) !== at) rows.push(this.#known(path.join(dir, n)));
    return rows.slice(0, 40);
  }
  #known(p) {
    const k = key(p);
    return this.#row(
      this.#list().find(x => key(x.path) === k) ?? { path: p, name: path.basename(p) || p, project: false },
    );
  }
  /** The projects a message names. */
  async meant(text) {
    await this.ready;
    this.look();
    return spoken(this.#list(), String(text ?? ''))
      .slice(0, 3)
      .map(p => this.#row(p));
  }
  /** For a folder that is not there: the ones somebody may have meant. */
  async instead(raw) {
    await this.ready;
    return rank(this.#list(), path.basename(pasted(raw)), { most: 3, home: HOME }).map(p => short(p.path));
  }

  /** The folders in a folder, to look around: where it is, what is in it, and the places to start from. */
  async browse(raw = '') {
    await this.ready;
    this.look();
    const at = raw ? full(pasted(raw)) : HOME,
      names = await within(8000, 'That drive does not answer.', subfolders(at)).catch(e => {
        if (e.code === 'ENOENT' || e.code === 'ENOTDIR') refuse(`There is no folder ${short(at)}.`);
        if (e.code === 'EACCES' || e.code === 'EPERM')
          refuse(
            process.platform === 'darwin'
              ? `macOS keeps ${short(at)} closed to Huddl. Allow it in System Settings, Privacy & Security, Files and Folders.`
              : `Huddl may not look into ${short(at)}.`,
          );
        throw e;
      }),
      by = new Map(this.#list().map(p => [key(p.path), p])),
      root = path.parse(at).root,
      crumbs = [];
    for (let p = at; ; p = path.dirname(p)) {
      crumbs.unshift({ path: short(p), name: p === HOME ? 'Home' : path.basename(p) || p });
      if (p === HOME || p === root || p === path.dirname(p)) break;
    }
    return {
      path: short(at),
      name: path.basename(at) || at,
      up: crumbs.at(-2)?.path ?? '',
      crumbs,
      can: at !== HOME && at !== root,
      it: this.#row(by.get(key(at)) ?? { path: at, name: path.basename(at) || at, project: false }),
      rows: names
        .slice(0, SHOWN)
        .map(n => this.#row(by.get(key(path.join(at, n))) ?? { path: path.join(at, n), name: n, project: false })),
      more: Math.max(0, names.length - SHOWN),
      places: await this.#starts(),
    };
  }
  /** Where looking around starts: the usual folders, those in the cloud, and the drives. */
  async #starts() {
    const usual = ['Desktop', 'Documents', 'Downloads'].map(n => ({
        name: n,
        path: path.join(HOME, n),
        icon: n.toLowerCase(),
      })),
      cloud = clouds().flatMap(p => [
        { name: path.basename(p), path: p, icon: 'cloud' },
        // With OneDrive a PC keeps the desktop and the documents there.
        ...['Desktop', 'Documents'].map(n => ({
          name: n,
          path: path.join(p, n),
          icon: n.toLowerCase(),
          instead: true,
        })),
      ]);
    let disks = [];
    if (WIN) {
      const d = this.#found.drives.length ? this.#found : await drives().then(x => ({ drives: x.own, net: x.net }));
      disks = [...d.drives, ...d.net].map(p => ({ name: `${p[0]}: drive`, path: p, icon: 'drive', sure: true }));
    } else if (process.platform === 'darwin') {
      const names = await within(1500, '', readdir('/Volumes', { withFileTypes: true })).catch(() => []);
      disks = names
        .filter(e => e.isDirectory() && !/^[.]|TimeMachine|Recovery/.test(e.name))
        .map(e => ({ name: e.name, path: `/Volumes/${e.name}`, icon: 'drive', sure: true }));
    }
    const all = [{ name: 'Home', path: HOME, icon: 'home', sure: true }, ...usual, ...cloud, ...disks],
      there = await Promise.all(
        all.map(
          x =>
            x.sure ||
            within(1500, '', stat(x.path)).then(
              s => s.isDirectory(),
              () => false,
            ),
        ),
      ),
      l = all.filter((_, i) => there[i]);
    // The one in the cloud takes the place of the one at home that is left empty behind it.
    return l
      .filter(x => x.instead || !l.some(y => y !== x && y.instead && y.name === x.name))
      .map(({ name, path: p, icon }) => ({ name, path: short(p), icon }));
  }
  /** Makes a new folder, and answers with where it is. */
  async make(raw, name) {
    const n = String(name ?? '').trim(),
      at = path.join(full(pasted(raw)) || HOME, n);
    if (!n || n.length > 120 || /[\\/:*?"<>|]|^\.+$|[. ]$/.test(n) || [...n].some(c => c < ' '))
      refuse('A folder cannot be called that.');
    await mkdir(at).catch(e =>
      refuse(e.code === 'EEXIST' ? `${n} is there already.` : `Huddl may not make a folder there.`),
    );
    this.#places = null;
    return { path: short(at) };
  }
  /** Where a new project goes, unless the user says so. */
  async usual() {
    await this.ready;
    const said = this.settings?.now.newIn;
    return said && existsSync(full(said)) ? full(said) : usualPlace(this.#list());
  }
  /** The same, to look at before something is made there. It may not be there yet: then from home. */
  async toBegin() {
    const dir = await this.usual();
    return { ...(await this.browse(existsSync(dir) ? dir : HOME)), into: short(dir) };
  }
  /**
   * Makes the folder of a new project, with its history. `as` is a name from somebody who cannot be asked again: it is made
   * to fit, without spaces, and a number goes behind it when there is one like it.
   */
  async project({ name = '', at = '', as = '' }) {
    const dir = at ? full(pasted(at)) : await this.usual();
    if (!at) await mkdir(dir, { recursive: true }).catch(() => refuse(`Huddl may not make a folder in ${short(dir)}.`));
    const made = await this.make(
      dir,
      as
        ? freeName(
            dir,
            folderName(as)
              .toLowerCase()
              .replace(/[\s_]+/g, '-') || 'new-project',
          )
        : name,
    );
    await withHistory(full(made.path));
    return made;
  }
  /** A project from GitHub or another place like it, next to the others. */
  async bring(raw, at = '') {
    const it = onTheWeb(raw);
    if (!it) refuse('That is not the address of a project.');
    const dir = at ? full(pasted(at)) : await this.usual();
    await mkdir(dir, { recursive: true }).catch(() => refuse(`Huddl may not make a folder in ${short(dir)}.`));
    const to = path.join(dir, freeName(dir, it.name));
    await bring(it.url, to).catch(e => refuse(e.message));
    this.#places = null;
    return { path: short(to) };
  }
}
/** The folders in a folder by name, without the hidden ones. A link counts when it leads to a folder. */
async function subfolders(dir) {
  const all = await readdir(dir, { withFileTypes: true }),
    kept = await Promise.all(
      all.map(async e => {
        if (/^[.$~]/.test(e.name) || /^System Volume Information$/i.test(e.name)) return '';
        if (e.isDirectory()) return e.name;
        if (!e.isSymbolicLink()) return '';
        return (await stat(path.join(dir, e.name)).catch(() => null))?.isDirectory() ? e.name : '';
      }),
    );
  return kept.filter(Boolean).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
}
