// Where a thread works: its folder, the branch and copies made of it, and what of it can be seen in a browser.
import { existsSync } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { HOME, WIN, full, shortPath as short } from '../platform.mjs';
import * as project from '../project.mjs';

const KNOWN_FOR = 5 * 60_000;
const NOT_CODE = /^(\.|node_modules$|Library$|Applications$|Movies$|Music$|Pictures$|Public$)/;
const LOOK_IN = ['Documents', 'Developer', 'Projects', 'Code', 'code', 'dev', 'src'];

const refuse = text => {
  throw Object.assign(new Error(text), { code: 409 });
};
const urlOf = p => p.split('/').map(encodeURIComponent).join('/');

export class Places {
  #known = null;
  /** @param {{ threads: Map<string, any>, rooms: any, copies: any, settings: any, showing: any, ports: number[] }} parts */
  constructor(parts) {
    Object.assign(this, parts);
  }

  /** The folder the user named, as it is kept: `~/code/shop`. Throws when a thread cannot work there. */
  async folder(raw) {
    const p = full(raw) || HOME;
    if (!(await stat(p).catch(() => null))?.isDirectory()) refuse(`There is no folder ${short(p)}.`);
    if (p === HOME || p === path.parse(p).root) refuse('Pick a folder inside your home folder.');
    return short(p);
  }
  /** The folder a thread works in, as a full path. */
  of(t) {
    const f = this.rooms.top(t).meta.folder;
    if (!f) refuse('Pick a folder for this thread first.');
    return path.resolve(HOME, f.replace(/^~(?=[\\/]|$)/, HOME));
  }
  /** The jobs that are being built, or looked at, in a copy of their own. */
  copiesOf(t) {
    return this.rooms.top(t).jobs.filter(j => j.copy && ['doing', 'check'].includes(j.state));
  }
  everyRoom(t) {
    return [...new Set([t, ...this.rooms.family(t), ...this.rooms.dms(t)])];
  }

  /** The folders the user works in most: those of the threads first, then the Git projects changed last. */
  async projects() {
    if (this.#known && Date.now() - this.#known.at < KNOWN_FOR) return this.#known.list;
    const weights = new Map(),
      add = (dir, weight) => {
        if (dir) weights.set(dir, (weights.get(dir) ?? 0) + weight);
      };
    for (const t of this.threads.values()) {
      add(t.home(), 50);
      for (const a of t.acts.slice(-200))
        if (a.folder?.startsWith('~') && ['run', 'file'].includes(a.kind)) add(a.folder, 1);
    }
    const look = async (dir, deep) => {
      for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
        if (!e.isDirectory() || NOT_CODE.test(e.name)) continue;
        const p = path.join(dir, e.name),
          git = await stat(path.join(p, '.git')).catch(() => null);
        if (git) {
          const changed = (await stat(path.join(p, '.git', 'index')).catch(() => git)).mtimeMs;
          add(short(p), 30 / (1 + (Date.now() - changed) / 864e5));
        } else if (deep > 0) await look(p, deep - 1);
      }
    };
    await Promise.all(LOOK_IN.map(d => look(path.join(HOME, d), 3)));
    const list = [...weights]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 60)
      .map(([p]) => p);
    this.#known = { at: Date.now(), list };
    return list;
  }

  #move(t, folder, own) {
    const trust = t.meta.trust ?? {},
      trusted = own && (trust.file ?? []).includes(own.was);
    for (const r of this.everyRoom(t))
      r.edit({ folder, own, ...(trusted ? { trust: { ...trust, file: [...trust.file, folder] } } : {}) });
  }
  /**
   * A build in a shared project happens on a branch of its own. The main one stays as it is until the user brings it in.
   * `text` is what the build is about, and names the branch.
   */
  async branchFor(t, text) {
    const m = t.meta,
      isTop = this.rooms.top(t) === t;
    if (m.own && isTop) return this.copies.fresh(m.own);
    if (this.settings.now.own === false || !isTop || !m.folder || m.own || m.guest || m.shared || !m.hands) return;
    const was = m.folder,
      c = await this.copies.own(this.of(t), text, crypto.randomUUID().slice(0, 4));
    if (!c) return;
    this.#move(t, short(path.join(c.path, c.sub)), { ...c, was });
    this.rooms.log(
      t,
      m.seats[0].id,
      `This build has its own branch, ${c.branch}. ${c.from} stays as it is until you bring it in from the Code tab`,
      { was: 'Huddl' },
    );
  }
  /**
   * Several build something in a thread that has no folder yet: whoever splits it up says where the project is, and
   * everyone gets a copy of their own there. Answers with what they are told about it.
   */
  async settleIn(t, folder, text) {
    const f = await this.folder(folder);
    if (path.resolve(full(f)) === HOME || !existsSync(path.join(full(f), '.git'))) return '';
    for (const r of this.everyRoom(t)) r.edit({ folder: f, own: null });
    await this.branchFor(t, text);
    const { own } = t.meta;
    return `This thread works in ${t.meta.folder} from now on${own ? `, a copy of ${own.root} on its own branch ${own.branch}: put everything together there, commit there, and leave ${own.root} alone` : ''}.`;
  }
  /** Goes back to the project itself when the copy a thread worked in was cleared away. */
  mend(t) {
    const top = this.rooms.top(t),
      { own } = top.meta;
    if (own && !existsSync(own.path)) this.#move(top, own.was, null);
  }

  /** The Code tab: the state of the folder, of the thread's own branch, and of each copy a builder works in. */
  async code(t) {
    const top = this.rooms.top(t),
      { own } = top.meta;
    const copies = this.copiesOf(t).map(async j => {
      const changes = await project.changes(j.copy.path, j.copy.base).catch(() => null);
      if (!changes) return null;
      const { id, title, by, state, checker } = j;
      return { id, title, by, state, checker, branch: j.copy.branch, path: short(j.copy.path), ...changes };
    });
    return {
      ...(await project.state(this.of(t))),
      folder: top.home(),
      own: own ? { branch: own.branch, from: own.from, ahead: await this.copies.waiting(own) } : null,
      copies: (await Promise.all(copies)).filter(Boolean),
    };
  }
  /** What belongs to the project of a thread: its folder, where it comes from, who has a copy, and all that runs from any of them. */
  async about(t) {
    if (!this.rooms.top(t).meta.folder) return null;
    const dir = this.of(t),
      { branch, repo, trees } = await project.whereabouts(dir),
      copies = this.copiesOf(t).map(j => ({ by: j.by, title: j.title, branch: j.copy.branch, path: j.copy.path })),
      dirs = [...new Set([dir, ...copies.map(c => c.path), ...trees.map(x => path.normalize(x.path))])],
      running = await project.servers(dirs, WIN ? portsSaid(t) : [], this.ports);
    return {
      name: path.basename(dir),
      path: short(dir),
      branch,
      repo,
      copies: copies.map(c => ({ ...c, path: short(c.path) })),
      running: running.map(({ dir: d, ...r }) => ({
        ...r,
        path: short(d),
        branch: d === dir ? branch : (trees.find(x => path.normalize(x.path) === d)?.branch ?? ''),
      })),
    };
  }
  /** One of those folders, for the file manager of this computer. */
  async folderOf(t, p) {
    const a = await this.about(t);
    if (!a || ![a.path, ...a.copies.map(c => c.path), ...a.running.map(r => r.path)].includes(p))
      refuse('That folder is not part of this project any more.');
    return full(p);
  }
  /** Which folder every server on this computer runs in, as far as that can be known here. */
  async servers(t) {
    return WIN ? this.heard(t) : project.serving();
  }
  /** On Windows: port to folder, by what the commands said that were run there. */
  heard(t) {
    const at = new Map();
    for (const r of this.rooms.family(this.rooms.top(t)))
      for (const a of r.acts.slice(-80))
        if (a.kind === 'run' && a.folder) for (const port of portsOf(a)) at.set(port, full(a.folder));
    return at;
  }
  /** The Preview tab: servers that run in the folder or a copy of it, and the web pages that lie there. */
  async previews(t) {
    const dir = this.of(t),
      copies = this.copiesOf(t).map(j => ({ dir: j.copy.path, id: j.id })),
      { trees } = await project.whereabouts(dir),
      dirs = [...new Set([dir, ...copies.map(c => c.dir), ...trees.map(x => path.normalize(x.path))])],
      pagesIn = async at => {
        const list = await project.pages(at),
          kept = await project.committed(at, list);
        return list.map(p => ({
          path: p,
          url: this.showing.at(at) + urlOf(p),
          ...(kept.has(p) ? { was: this.showing.at(at, 'HEAD') + urlOf(p) } : {}),
        }));
      };
    const running = await project.running(dirs, WIN ? portsSaid(t) : [], this.ports);
    return {
      running: await Promise.all(
        running.map(async r => ({ ...r, in: await this.mirrors.to(r.port, new URL(r.url).hostname, dirs) })),
      ),
      pages: await pagesIn(dir),
      copies: (
        await Promise.all(copies.map(async c => (await pagesIn(c.dir)).slice(0, 4).map(p => ({ ...p, job: c.id }))))
      ).flat(),
    };
  }
}
// Elsewhere the system tells which folder a server was started in. On Windows it is what the commands themselves said.
function portsSaid(t) {
  return [...new Set(t.acts.slice(-80).flatMap(portsOf))].slice(-8);
}
const portsOf = a =>
  [
    ...`${a.title ?? ''} ${a.detail ?? ''} ${a.out ?? ''}`.matchAll(
      /\b(?:localhost|127\.0\.0\.1|0\.0\.0\.0):(\d{2,5})\b/g,
    ),
  ].map(m => +m[1]);
