// Where a thread works: its folder, the branch and copies made of it, and what of it can be seen in a browser.
import { existsSync } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { HOME, WIN, full, shortPath as short } from '../platform.mjs';
import * as project from '../project.mjs';
import { pasted } from './finder.mjs';

const refuse = text => {
  throw Object.assign(new Error(text), { code: 409 });
};
const urlOf = p => p.split('/').map(encodeURIComponent).join('/');

export class Places {
  /** @param {{ scratch: string, threads: Map<string, any>, rooms: any, copies: any, settings: any, showing: any, finder: any, ports: number[] }} parts */
  constructor(parts) {
    Object.assign(this, parts);
  }

  /** The folder the user named, as it is kept: `~/code/shop`. Throws when a thread cannot work there. */
  async folder(raw) {
    let p = full(pasted(raw)) || HOME;
    const there = await stat(p).catch(() => null);
    if (there?.isFile()) p = path.dirname(p);
    else if (!there?.isDirectory()) {
      const near = (await this.finder?.instead(raw).catch(() => [])) ?? [];
      refuse(`There is no folder ${short(p)}.${near.length ? ` Did you mean ${near.join(' or ')}?` : ''}`);
    }
    if (p === HOME || p === path.parse(p).root)
      refuse(
        p === HOME
          ? 'That is your whole home folder. Pick one folder in it.'
          : 'That is a whole drive. Pick one folder on it.',
      );
    if (WIN) {
      // c:\code and C:\Code are one folder there. It is kept the way Windows writes it, unless it is a link to somewhere else.
      const as = await realpath(p).catch(() => p);
      if (as.toLowerCase() === p.toLowerCase()) p = as;
    }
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
    if (m.began === m.folder) return; // begun here: there is no main one yet that has to stay as it is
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
  /**
   * Something is to be made in a thread that has no project: it gets one, before the first file is written. A new folder by
   * `name`, or the `folder` of one that is there. In a room and in the thread it belongs to it is the same one; what is made
   * in a DM stays between those two. Answers with what whoever asked is told.
   */
  async begin(t, { by, name = '', folder = '' }) {
    const own = !!t.meta.dm,
      top = own ? t : this.rooms.top(t);
    if (top.meta.guest || top.meta.shared) refuse('This thread is shared, so it works without a folder.');
    if (!top.meta.hands) refuse('The user lets nobody here write files.');
    // Two of them may think of it in the same moment. The second one gets what the first one made.
    top.beginning = (top.beginning ?? Promise.resolve())
      .catch(() => {})
      .then(async () => {
        if (top.meta.folder) return false;
        const fresh = !folder,
          at = fresh ? (await this.finder.project({ as: name })).path : await this.folder(folder);
        for (const r of own ? [t] : this.everyRoom(top))
          r.edit({ folder: at, own: null, ...(fresh ? { began: at } : {}) });
        this.rooms.log(t, by, `${fresh ? 'Started a new project' : 'Work goes'} in ${at}`, {
          was: 'Huddl',
          detail: fresh
            ? 'This thread had no project, and something is being made now. To have it elsewhere, pick another folder at the top of the thread.'
            : '',
        });
        return fresh;
      });
    const fresh = await top.beginning,
      at = top.meta.folder;
    return `${fresh ? `This thread has its own new project now: ${at}` : `This thread works in ${at}`}. Everything you make goes there, with its full path: a command you run now may still start somewhere else.${fresh && existsSync(path.join(full(at), '.git')) ? ' It has Git with an empty first commit. Commit what works.' : ''}`;
  }
  /** A file was written where nobody finds it again, because the thread has no project. Whoever wrote it hears it, once. */
  stray(t, act) {
    if (t.meta.folder || t.meta.side || t.meta.guest || t.toldStray || act.state !== 'done' || !act.folder) return;
    const at = path.resolve(full(act.folder));
    if (at !== this.scratch && !at.startsWith(this.scratch + path.sep)) return;
    t.toldStray = true;
    t.whisper(
      act.by,
      `What you just wrote lies in ${short(at)}, a folder of Huddl's own that the user never sees. When it is something to keep, give this thread a project now: the room's tool work with action project and a short name. Then move your files there and go on there. When it was only to try something, leave it.`,
    );
  }
  /** Goes back to the project itself when the copy a thread worked in was cleared away. */
  mend(t) {
    const top = this.rooms.top(t),
      { own } = top.meta;
    if (own && !existsSync(own.path)) this.#move(top, own.was, null);
    // Renamed, moved, deleted, or on a drive that is not there. Nobody can start in it, and what they say then sounds like something else.
    const { folder } = t.meta.dm ? t.meta : top.meta;
    if (folder && !top.meta.guest && !existsSync(full(folder)))
      refuse(`${folder} is not there any more. If you moved or renamed it, pick it again at the top of the thread.`);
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
    if (!WIN) return project.serving();
    const { folder } = this.rooms.top(t).meta,
      dirs = folder ? [this.of(t), ...this.copiesOf(t).map(j => j.copy.path)] : [],
      known = [...(await project.serving(dirs))].filter(x => x[1]);
    return new Map([...this.heard(t), ...known]);
  }
  /** On Windows as well: port to folder, by what the commands said that were run there. */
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
// Elsewhere the system tells which folder a server was started in. On Windows not always, so what the commands said counts too.
function portsSaid(t) {
  return [...new Set(t.acts.slice(-80).flatMap(portsOf))].slice(-8);
}
const portsOf = a =>
  [
    ...`${a.title ?? ''} ${a.detail ?? ''} ${a.out ?? ''}`.matchAll(
      /\b(?:localhost|127\.0\.0\.1|0\.0\.0\.0):(\d{2,5})\b/g,
    ),
  ].map(m => +m[1]);
