// How a change looks, said with the message that reports it. Whoever changes something visible gets a record: which files, and which pictures of it were taken, before and after. The pictures themselves are on the canvas (src/frames.mjs); a record only points at their versions.
// Nobody is asked for a picture and no model reads one. Where none can be had, the record says why in a few words.
import { soul } from './rooms.mjs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const MOST = 200, // records a thread keeps
  PICS = 6, // pictures on one message
  HELD = 60; // records whose pictures are kept on the disk
const PAGE = /\.(css|s[ac]ss|less|html?|vue|svelte|astro|[jt]sx|hbs|ejs|njk|erb|liquid|php)$/i,
  APP = /\.(swift|xib|storyboard|kt|java|dart|xml)$/i;

/** Whether what is in a file can be seen: on a page, in an app, or not at all. `hot` marks an app that shows a change without being built again. */
export async function surfaceOf(file, root, read = f => readFile(f, 'utf8')) {
  const text = async f => (await read(f).catch(() => '')).slice(0, 200_000);
  if (APP.test(file)) {
    const s = await text(file);
    if (/\.swift$/i.test(file))
      return /\bimport\s+(SwiftUI|UIKit|AppKit)\b/.test(s) &&
        /\bsome\s+View\b|:\s*(View|ViewModifier|ButtonStyle|Shape)\b|\b(UI|NS)(View|ViewController|Color|Font)\b|\bColor\b/.test(
          s,
        )
        ? { on: 'app' }
        : null;
    if (/\.(kt|java)$/i.test(file)) return /@Composable\b|\bsetContentView\b/.test(s) ? { on: 'app' } : null;
    if (/\.xml$/i.test(file))
      return /[\\/]res[\\/](layout|drawable|values)[^\\/]*[\\/]/.test(file) ? { on: 'app' } : null;
    if (/\.dart$/i.test(file)) return /\bWidget\b/.test(s) ? { on: 'app', hot: true } : null;
    return { on: 'app' };
  }
  if (!PAGE.test(file)) return null;
  if (
    /\.[jt]sx$/i.test(file) &&
    /"(react-native|expo)"\s*:/.test(await text(await near(file, root, 'package.json', read)))
  )
    return { on: 'app', hot: true };
  return { on: 'page' };
}
// The closest file of that name, going up from this one to the folder of the project.
async function near(file, root, name, read) {
  for (let d = path.dirname(file); d.startsWith(root); d = path.dirname(d)) {
    const f = path.join(d, name);
    if (await read(f).catch(() => '')) return f;
    if (d === root) break;
  }
  return '';
}

/** The page a file is, where a framework goes by the place of its files. Anything else is seen on the first page. */
export function pageOf(file) {
  const p = file.split(path.sep).join('/'),
    [, app] = p.match(/(?:^|\/)app\/(.*?)\/?page\.[jt]sx?$/) ?? [],
    [, kit] = p.match(/(?:^|\/)routes\/(.*?)\/?\+(?:page|layout)\.svelte$/) ?? [],
    [, old] = p.match(/(?:^|\/)pages\/(.+)\.(?:[jt]sx|astro|vue)$/) ?? [],
    at = (app ?? kit ?? old?.replace(/(^|\/)index$/, '') ?? '')
      .split('/')
      .filter(s => s && !/^\(.*\)$/.test(s))
      .join('/');
  return /[[\]$:]|^_|^api\//.test(at) ? '/' : `/${at}`; // one that needs an id cannot be guessed
}
// HomeFeedView.swift is the screen "Home feed".
export const screenOf = file => {
  const n = path
    .basename(file, path.extname(file))
    .replace(/(ViewController|Controller|Screen|View|Page|Activity|Fragment)$/, '')
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/[-_.+]+/g, ' ')
    .trim()
    .toLowerCase();
  return n && n[0].toUpperCase() + n.slice(1);
};

const NONE = {
  off: 'The page is not running, so there is no picture of it.',
  build: 'Not run since the change, so there is no picture yet.',
  tool: 'This computer takes no pictures of pages.',
  in: 'The page asks for a sign-in, so there is no picture of it.',
  gone: 'You took it off the canvas, so no picture is taken.',
  bad: 'The page did not open, so there is no picture of it.',
};
export const whyNot = message =>
  /left the project|40[13]\b/.test(message) ? 'in' : /older one|No pictures/.test(message) ? 'tool' : 'bad';

export class Shown {
  constructor({ rooms }) {
    this.rooms = rooms;
    this.waits = new Map(); // record: how many pictures are on their way, and how large the place for them has to be
  }
  // Something visible was changed. Gives back what a picture of it carries with it, so that it finds its way here.
  changed(t, seat, file, { on = 'page', hot = false, root = '', job = null, landed = false } = {}) {
    const open = t.shown.findLast(r => r.by === seat && !r.m),
      had = landed ? (t.shown.findLast(r => r.job === job) ?? open) : open,
      r = had ?? { id: crypto.randomUUID().slice(0, 8), by: seat, m: null, files: [], pics: [], why: '' },
      name = screenOf(file),
      app = on === 'app' && (r.app ?? true),
      next = {
        ...r,
        when: new Date().toISOString(),
        app,
        root,
        ...(hot ? { hot } : {}),
        ...(job ? { job } : {}),
        files: [...r.files.filter(f => f !== name), name].slice(-6),
      };
    if (!had || r.app !== app || r.job !== next.job || r.files.join() !== next.files.join()) this.put(t, next);
    return { thread: t.id, id: r.id };
  }
  // Who waits for a picture of the app in that folder.
  apps(top, folder) {
    const under = (a, b) => a === b || a.startsWith(b + path.sep);
    return this.rooms
      .family(top)
      .flatMap(t => t.shown.slice(-HELD).map(r => ({ t, r })))
      .filter(
        ({ r }) =>
          r.app &&
          r.root &&
          (under(folder, r.root) || under(r.root, folder)) &&
          (!r.m || (!r.pics.length && Date.now() - Date.parse(r.when) < 30 * 60_000)),
      )
      .map(({ t, r }) => ({ thread: t.id, id: r.id }));
  }
  find(look) {
    const t = look && this.rooms.threads.get(look.thread);
    return { t, r: t?.shown.find(r => r.id === look.id) };
  }
  // A picture is on its way, and then it is there or is not.
  begins(look, like = {}) {
    const on = this.waits.get(look.id);
    this.waits.set(look.id, { n: (on?.n ?? 0) + 1, like: on?.like ?? like });
    const { t, r } = this.find(look);
    if (r && !r.pics.length) this.tell(t, r);
  }
  ends(look, why = '') {
    const on = this.waits.get(look.id),
      n = (on?.n ?? 1) - 1,
      { t, r } = this.find(look);
    n > 0 ? this.waits.set(look.id, { ...on, n }) : this.waits.delete(look.id);
    if (!r) return;
    if (!r.pics.length && why && NONE[why] !== r.why) this.put(t, { ...r, why: NONE[why] });
    else if (!n) this.tell(t, r);
  }
  // `was` is the version of that thing on the canvas that was there before this picture, `same` when nothing on it is different.
  took(look, s, { was = null, same = false } = {}) {
    const { t, r } = this.find(look);
    if (!r) return;
    const size = v => v && { rev: v.rev, w: v.w, h: v.h },
      old = r.pics.find(p => p.id === s.id);
    if (same && old) return;
    const from = old ? (old.same ? size(old) : old.was) : was,
      pic = {
        id: s.id,
        title: s.title,
        ...(s.on ? { on: s.on } : {}),
        rev: s.rev,
        w: s.w,
        h: s.h,
        was: !same && from && from.rev !== s.rev ? size(from) : null,
        ...(same ? { same } : {}),
      };
    let pics = [...r.pics.filter(p => p !== old), pic];
    if (pics.some(p => !p.same))
      pics = pics.filter(p => !p.same); // what did not change is only shown when nothing did
    else pics = pics.slice(0, 1);
    this.put(t, { ...r, why: '', pics: pics.slice(-PICS) });
  }
  // The message that ends a piece of work carries what was seen of it.
  said(t, m) {
    if (m.room && m.was) return this.along(t, m);
    const r = t.shown.findLast(r => r.by === m.from && !r.m);
    if (!r) return null;
    const why = r.pics.length || this.waits.has(r.id) ? r.why : r.why || NONE[r.app ? 'build' : 'off'];
    this.put(t, { ...r, why, m: m.n });
    return { thread: t.id, id: r.id };
  }
  // What was made in a room is told in the main chat by one message, which carries all of it.
  along(t, m) {
    const from = this.rooms.threads.get(m.room),
      l = from?.shown.filter(r => !r.told && r.m && r.m <= m.was) ?? [];
    if (!l.length) return null;
    const told = { thread: t.id, n: m.n, id: l.at(-1).id, by: m.from };
    for (const r of l) from.show({ ...r, told });
    this.gather(from, told);
    return null;
  }
  // Several records of one room as one: the first "before" and the last "after" of each thing.
  gather(from, to) {
    const t = this.rooms.threads.get(to.thread),
      l = from.shown.filter(r => r.told?.id === to.id && r.told.thread === to.thread),
      pics = new Map();
    if (!t || !l.length) return;
    for (const p of l.flatMap(r => r.pics)) {
      const old = pics.get(p.id);
      pics.delete(p.id);
      pics.set(
        p.id,
        old && !p.same ? { ...p, was: old.same ? { rev: old.rev, w: old.w, h: old.h } : old.was } : (old ?? p),
      );
    }
    const all = [...pics.values()],
      seen = all.some(p => !p.same) ? all.filter(p => !p.same) : all.slice(0, 1);
    const r = {
      id: to.id,
      by: to.by,
      m: to.n,
      when: l.at(-1).when,
      app: l.every(r => r.app),
      files: [...new Set(l.flatMap(r => r.files))].slice(-6),
      pics: seen.slice(-PICS),
      why: seen.length ? '' : (l.findLast(r => r.why)?.why ?? ''),
    };
    t.show(r, l.map(r => this.waits.get(r.id)?.like).find(Boolean));
  }
  put(t, r) {
    t.show(r, this.waits.get(r.id)?.like);
    if (r.told) this.gather(t, r.told);
  }
  tell(t, r) {
    t.show(r, this.waits.get(r.id)?.like, false);
    if (r.told) this.gather(t, r.told);
  }
  // The versions a message shows. They stay when others go.
  // `by`: whoever is about to replace their own last picture, which nobody has been shown yet.
  held(top, id, by = '') {
    const out = new Set();
    for (const t of this.rooms.family(top))
      for (const r of t.shown.slice(-HELD))
        for (const p of r.pics)
          if (p.id === id) {
            if (r.m || !by || soul(t, t.seat(r.by) ?? { id: r.by }) !== by) out.add(p.rev);
            if (p.was) out.add(p.was.rev);
          }
    return out;
  }
}
/** Puts a record in its place in the list of a thread. */
export const applied = (list, { t, ...r }) => {
  const i = list.findIndex(x => x.id === r.id);
  return i < 0 ? [...list.slice(1 - MOST), r] : list.with(i, r);
};
