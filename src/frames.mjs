// What fills the canvas by itself: pages of the project, pictures and drawings, taken from what the models do anyway. Nobody is asked to put anything up.
// Never a picture out of the user's own browser or of another app: what a model looked at there only says which page of the project it was, and Huddl looks at that page itself, signed in nowhere.
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { HOME, swap } from './platform.mjs';
import { soul } from './rooms.mjs';
import { kindOf } from './files.mjs';
import { DRAWN, named, nameOf, svgOf } from './made.mjs';
import { Shown, pageOf, surfaceOf, whyNot } from './shown.mjs';
import { SCAN, follow, seek, under } from './marks.mjs';
import { madeOn } from '../public/place.js';
import { neat } from '../public/neat.js';

export const MOST = 60,
  KEEP = 6;
const BUDGET = 80e6,
  STRETCH = 3 * 60_000,
  AGAIN = 10 * 60_000, // how often it looks at how things are before anybody changed them
  HOLD = 2 * 3600_000;
const PICTURE = /\.(png|jpe?g|webp|gif|svg|avif|heic|tiff|bmp)$/i,
  PAGE = /\.html?$/i,
  LOOKS =
    /\.(css|s[ac]ss|less|m?[jt]sx?|vue|svelte|astro|mdx?|json|html?|php|erb|hbs|ejs|njk|liquid|svg|png|jpe?g|webp|gif|avif|woff2?)$/i,
  ASIDE =
    /(^|[\\/])(node_modules|\.[^\\/]+|tests?|__tests__|coverage|package(-lock)?\.json|tsconfig[^\\/]*\.json|README\.md|CHANGELOG\.md)([\\/]|$)|\.(test|spec)\.\w+$/i;
export const sizeOf = w => (w < 600 ? 'phone' : w < 1000 ? 'tablet' : 'desktop'),
  VIEW = { phone: [390, 844], tablet: [834, 1112], desktop: [1280, 800] };
const LOCAL = '(?:localhost|127\\.0\\.0\\.1|0\\.0\\.0\\.0|\\[::1?\\])',
  inside = (dir, p) => p === dir || p.startsWith(dir.endsWith(path.sep) ? dir : dir + path.sep),
  full = p => path.resolve(HOME, String(p ?? '').replace(/^~(?=[\\/]|$)/, HOME)),
  sha = b => createHash('sha256').update(b).digest('hex').slice(0, 24);
const run = (cmd, args) =>
  new Promise((yes, no) =>
    execFile(cmd, args, { timeout: 20_000, windowsHide: true }, (e, out) => (e ? no(e) : yes(String(out)))),
  );

/* ---------- what counts as the same thing ---------- */
const HIDE = /token|secret|passw|session|auth|api_?key|^(key|code|sig|signature|state)$/i;
// An address goes into the record of the thread: nothing in it that opens a door.
const bare = url => {
  const u = new URL(url);
  for (const k of [...u.searchParams.keys()]) if (HIDE.test(k)) u.searchParams.delete(k);
  u.username = u.password = '';
  return u.href;
};
// The place of a page inside its site. /menu, /menu/, /menu.html and /menu/index.html?v=3 are one page.
export function routeOf(address) {
  let u;
  try {
    u = new URL(address, 'http://x');
  } catch {
    return '/';
  }
  let p = u.pathname;
  try {
    p = decodeURIComponent(p);
  } catch {}
  p = p
    .replace(/\/{2,}/g, '/')
    .replace(/(^|\/)index\.html?$/i, '$1')
    .replace(/\.html?$/i, '')
    .replace(/(.)\/$/, '$1');
  const q = [...u.searchParams]
    .filter(([k, v]) => !/^(v|t|ts|_|cb|cache|r|rand|time|now|bust)$/i.test(k) && !HIDE.test(k) && !/^\d{9,}$/.test(v))
    .sort()
    .map(([k, v]) => `${k}=${v}`)
    .join('&');
  return `${p || '/'}${q ? `?${q}` : ''}${/^#!?\//.test(u.hash) ? u.hash : ''}`.slice(0, 200);
}
const last = r =>
  r
    .replace(/[?#].*/, '')
    .split('/')
    .filter(Boolean)
    .at(-1) ?? '';
// One thing on the canvas: the same place and the same size. A page served from a folder of its own and the file of that page are told by their name and what they call themselves.
export const same = (all, want) =>
  all.find(s => s.auto && !s.void && s.key === want.key) ??
  (want.page?.title
    ? all.find(
        s =>
          s.auto &&
          !s.void &&
          s.page &&
          s.page.title === want.page.title &&
          sizeOf(s.w) === sizeOf(want.w) &&
          s.page.route !== want.page.route &&
          last(s.page.route) === last(want.page.route) &&
          !!s.page.file !== !!want.page.file,
      )
    : undefined);
export const keyOf = page => `page ${page.at ?? ''} ${page.route} ${sizeOf(page.w)}`;
// Two pictures that differ by nothing anyone would see. The sign is a tiny copy of the picture; without one only the very same picture counts.
export function alike(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length !== b.length || a.length < 200) return false;
  const x = Buffer.from(a, 'base64'),
    y = Buffer.from(b, 'base64');
  let most = 0,
    sum = 0;
  for (let i = 0; i < x.length; i++) {
    const d = Math.abs(x[i] - y[i]);
    sum += d;
    if (d > most) most = d;
  }
  return most <= 6 && sum / x.length < 0.35;
}
const says = s => {
  const w = String(s)
    .replace(/[-_+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return w && w[0].toUpperCase() + w.slice(1);
};
export const titleOf = route => {
  const [p, q = ''] = route.split(/(?=[?#])/),
    l = p.split('/').filter(Boolean),
    end = l.at(-1) ?? '',
    page =
      says(/^[\d-]+$|^[a-f0-9-]{12,}$/.test(end) && l.length > 1 ? `${l.at(-2)} ${end.slice(0, 8)}` : end) || 'Home';
  return neat(q ? `${page} ${q.replace(/^[?#!/]+/, '')}` : page).slice(0, 80);
};

/* ---------- reading what someone did ---------- */
// The pages on this Mac that a step opened or served, and the widths it looked at them in.
export function pagesIn(text) {
  const s = String(text ?? '')
      .slice(0, 60_000)
      .replace(/\x1b\[[\d;]*m/g, ''),
    urls = [],
    files = [],
    put = (l, x) => {
      if (l.length < 8 && !l.includes(x)) l.push(x);
    };
  for (const m of s.matchAll(new RegExp(`\\bhttp://(${LOCAL}):(\\d{2,5})((?:/[^\\s"'\`<>)\\\\,;]*)?)`, 'gi')))
    try {
      put(
        urls,
        bare(
          `http://${/^local/i.test(m[1]) ? 'localhost' : m[1].startsWith('[') ? '[::1]' : '127.0.0.1'}:${m[2]}${(m[3] ?? '').replace(/\$.*$/, '').replace(/[.:*]+$/, '') || '/'}`,
        ),
      );
    } catch {}
  for (const m of s.matchAll(/\bfile:\/\/(\/[^\s"'`<>)]+\.html?)/gi)) {
    try {
      put(files, decodeURIComponent(m[1]));
    } catch {}
  }
  // const at = 'http://localhost:3000'; for (const p of ['/', '/menu']) goto(at + p)
  if (urls.length && /\bgoto\(|\bnavigate\(/.test(s)) {
    const o = new URL(urls[0]).origin;
    for (const m of s.matchAll(/(["'`])(\/(?!\/)[\w\-./]{0,80})\1/g))
      if (!/\.(?!html?$)\w{1,5}$/i.test(m[2]) && !/^\/(tmp|Users|home|var|private|api|opt|usr)\b/.test(m[2]))
        put(urls, o + m[2]);
  }
  const wide = [
      ...s.matchAll(/\bwidth["']?\s*[:=]\s*(\d{3,4})\b/gi),
      ...s.matchAll(/(?:window|viewport)-size[= ]["']?(\d{3,4})\s*[,x]/gi),
    ]
      .map(m => +m[1])
      .filter(w => w >= 280 && w <= 2600),
    widths = [];
  for (const w of wide) if (!widths.some(x => sizeOf(x) === sizeOf(w))) widths.push(w);
  return { urls, files, widths };
}
// A step whose pictures may show something of the user's: their browser, their screen, another app, or anything that is not on this Mac.
const WEB = new RegExp(`\\b(?:https?|wss?)://(?!${LOCAL}(?:[:/]|$)|(?:www\\.)?w3\\.org/)`, 'i'),
  THEIRS =
    /\bscreencapture\b|\bscreencap\b|\bscrot\b|CGWindowList|ScreenCaptureKit|\bosascript\b|user-data-dir|userDataDir|Application Support|--profile-directory|launchPersistentContext|connectOverCDP|remote-debugging|:9010\b|cua-driver/i;
const private_ = act => ['mac', 'browser', 'tool'].includes(act.kind) || THEIRS.test(act.detail ?? '');
export const theirs = act => private_(act) || WEB.test(act.detail ?? '');
const FETCHED = /\b(curl|wget|fetch|goto|requests|urllib)\b/i;

export class Frames {
  // webAt(port): the host a page answers on there, or nothing. screen(id): a picture of what a phone or simulator shows, where there are any (src/devices.mjs).
  // page({url, w, h}): a picture of a page. shot({html, w, h}): of something drawn. places(t): where they work, [folder, ...]. serving(): port: folder. at(dir): the address the files of a folder are shown under.
  constructor({
    data,
    rooms,
    files,
    page = null,
    shot = null,
    cover = null,
    places = () => [],
    serving = async () => new Map(),
    at = () => '',
    ports = [],
    webAt = async () => '',
    screen = null,
    waitMs = 2500,
  }) {
    this.root = path.join(data, 'canvas');
    this.data = data;
    this.rooms = rooms;
    this.files = files;
    this.page = page;
    this.shot = shot;
    this.cover = cover;
    this.places = places;
    this.serving = serving;
    this.at = at;
    // the list grows while apps are shown
    this.ports = { has: p => ports.includes(p) };
    this.webAt = webAt;
    this.screen = screen;
    this.shown = new Shown({ rooms });
    this.acting = new Map(); // thread: what was done there and is still being looked at
    this.bases = new Map(); // how a page looked before anybody touched it
    this.asked = new Map();
    this.touched = new Map();
    this.apps = new Map(); // thread: the app that was last started for it, and where
    this.waitMs = waitMs;
    this.due = new Map();
    this.banned = new Map();
    this.signs = new Map();
    this.mine = new Set();
    this.going = null;
  }
  // Private chats, side chats and a thread somebody else is in stay out of it.
  counts(t) {
    return !!t && !t.meta.dm && !t.meta.side && !t.meta.room?.pair && !this.rooms.top(t).meta.guest && !t.meta.imported;
  }
  async dirs(t) {
    const out = [];
    for (const d of this.places(this.rooms.top(t))) {
      const r = await realpath(full(d)).catch(() => null);
      if (r && !inside(r, HOME) && r !== path.parse(r).root && !out.includes(r)) out.push(r);
    }
    return out.sort((a, b) => b.length - a.length);
  } // the innermost first: a copy can lie inside another folder
  dir(t) {
    return path.join(this.root, this.rooms.top(t).id);
  }

  /* ---------- listening ---------- */
  // Everything that happens passes by here. Nothing waits for it, and nothing it runs into is anyone's problem.
  saw(type, t, d) {
    if (type === 'thread' && t && d.summary?.archived && !t.meta.room) return void this.tidy(t).catch(() => {});
    if (!this.counts(t)) return;
    let p = null;
    const told = type === 'message' && d.message && !['user', 'guest'].includes(d.message.from);
    if (told) this.look(this.told(t, d.message));
    if (type === 'act' && d.act?.kind === 'file' && d.act.state !== 'waiting')
      this.touched.set(this.rooms.top(t).id, Date.now());
    if (type === 'act' && d.act?.state === 'done') this.doing(t, (p = this.acted(t, d.act)));
    else if (type === 'job' && d.job?.landed) p = this.landed(t, d.job);
    else if (type === 'trace') p = this.before(t);
    else if (told && d.message.text?.includes('```')) p = this.drew(t, d.message).then(() => this.posted(t, d.message));
    else if (told && (d.message.files?.length || d.message.text?.includes(']('))) p = this.posted(t, d.message);
    else if (type === 'report' && d.report && !d.look) p = this.wrote(t, d.report);
    if (p) this.look(p);
  }
  look(p) {
    this.busy = (this.busy ?? 0) + 1;
    p.catch(e => {
      this.trouble = e.message;
    }).finally(() => {
      this.busy--;
    });
  }
  doing(t, p) {
    const l = this.acting.get(t.id) ?? new Set();
    this.acting.set(t.id, l.add(p));
    p.catch(() => {}).finally(() => l.delete(p));
  }
  // A message goes with what its writer changed until then, so that is looked at first.
  async told(t, m) {
    await Promise.allSettled([t.id, m.room].flatMap(id => [...(this.acting.get(id) ?? [])]));
    const look = this.shown.said(t, m);
    if (look) await this.again(t, look);
  }
  who(t, id) {
    const s = t.seat(id);
    return s ? { by: soul(t, s), name: s.name, seat: id } : null;
  }
  // The piece of work it belongs to: the job they are on, or the room they are in.
  of(t, a) {
    const top = this.rooms.top(t),
      id = a.job ?? t.on?.(a.by)?.job,
      j = id && top.jobs.find(j => j.id === id);
    return j
      ? { id: `job ${j.id}`, title: j.title }
      : t.meta.room
        ? { id: `room ${t.id}`, title: t.meta.title }
        : { id: '', title: '' };
  }
  async acted(t, a) {
    const who = this.who(t, a.by);
    if (!who) return;
    const dirs = await this.dirs(t),
      more = { ...who, of: this.of(t, a) };
    if (a.kind === 'picture') {
      if (a.file)
        await this.picture(t, this.files.at(t.id, a.file.id), {
          ...more,
          key: `picture ${who.by} ${String(a.title).toLowerCase().slice(0, 80)}`,
          title: a.title,
        });
      return;
    }
    if (a.kind === 'file')
      return this.changed(
        t,
        dirs,
        (a.files ?? [{ path: a.path }]).map(f => full(f.path)),
        more,
      );
    if (!['run', 'browser'].includes(a.kind)) return void (a.kind === 'mac' && this.ban(t, a));
    // A page they opened or serve.
    const text = `${a.detail ?? ''}\n${a.kind === 'run' ? (a.out ?? '') : ''}`,
      seen = pagesIn(text);
    if (this.page && dirs.length && (seen.urls.length || seen.files.length)) {
      const widths = seen.widths.length ? seen.widths.slice(0, 3) : [1280],
        on = seen.urls.length ? await this.serving(t) : null;
      for (const url of seen.urls) {
        const port = +new URL(url).port,
          cwd = !this.ports.has(port) && on.get(port),
          root = cwd && dirs.find(d => inside(d, cwd));
        if (root)
          for (const w of widths)
            this.want(t, { ...more, w, page: { root, at: path.relative(root, cwd), route: routeOf(url), url } });
      }
      for (const f of seen.files) {
        const real = await realpath(f).catch(() => null),
          root = real && dirs.find(d => inside(d, real));
        if (root) for (const w of widths) this.want(t, this.ofFile(root, real, w, more));
      }
    }
    // What a command left behind: named by it, and written while it ran.
    if (a.kind === 'browser') return void this.ban(t, a);
    if (!a.began) return;
    const from = +new Date(a.began) - 1500,
      to = +new Date(a.began) + (a.ms ?? 0) + 5000,
      fresh = [],
      all = named(text, full(a.folder || HOME), true);
    for (const f of all.concat(
      [...text.matchAll(/[^\s"'`<>|;&()=,]+\.(?:css|m?[jt]sx?|vue|svelte|astro)\b/g)].map(m =>
        path.resolve(full(a.folder || HOME), m[0]),
      ),
    )) {
      const s = await stat(f).catch(() => null);
      if (
        s?.isFile() &&
        s.size &&
        ((s.mtimeMs >= from && s.mtimeMs <= to) || (s.birthtimeMs >= from && s.birthtimeMs <= to))
      )
        fresh.push(f);
    }
    const odd = await this.strange(t, a, all);
    if (odd) await this.ban(t, a, fresh);
    if (odd === 'theirs') return;
    // A page that loads its letters from the web is still a page of the project. Only pictures of unknown origin stay out.
    if (odd) fresh.splice(0, fresh.length, ...fresh.filter(f => !PICTURE.test(f)));
    if (a.kind === 'run') fresh.push(...(await this.wrote_(t, a, dirs, text, from, to)));
    await this.changed(t, dirs, [...new Set(fresh)], more);
  }
  // Most pages are written by a command that never spells out where: after a cd, out of a script, from a variable. So the folder they work in is asked which pages and styles are new since the command began. Pictures are left out: where one of those comes from has to be known.
  async wrote_(t, a, dirs, text, from, to) {
    const own = this.rooms
        .work?.()
        ?.live(t)
        .find(j => j.by === soul(t, t.seat(a.by)) && j.state === 'doing' && j.copy)?.copy.path,
      at = await Promise.all([a.folder, own].filter(Boolean).map(d => realpath(full(d)).catch(() => null))),
      roots = dirs.filter(d => text.includes(d) || at.some(x => x && inside(d, x))).slice(0, 3),
      out = [];
    for (const root of roots) {
      const list = await listed(root, ['*.html', '*.htm', '*.css']);
      const hit = [];
      await Promise.all(
        list.map(async f => {
          const s = await stat(path.join(root, f)).catch(() => null);
          if (s?.isFile() && s.size && s.mtimeMs >= from && s.mtimeMs <= to) hit.push(path.join(root, f));
        }),
      );
      if (hit.length <= 12) out.push(...hit.sort());
    }
    return out; // more than that at once is a checkout, not somebody's hands
  }
  // Also the script that a command runs is read, and what was made out of such a picture is one too.
  async strange(t, a, all) {
    if (private_(a)) return 'theirs';
    const web = WEB.test(a.detail ?? '');
    if (web && FETCHED.test(a.detail)) return 'theirs';
    const no = await this.bans(t);
    if (all.some(f => no.has(f))) return 'theirs';
    for (const m of String(a.detail).matchAll(/[^\s"'`<>|;&()=]+\.(?:m?[jt]s|cjs|py|sh|rb|applescript|scpt)\b/g)) {
      const s = await readFile(path.resolve(full(a.folder || HOME), m[0].replace(/^~(?=\/)/, HOME)), 'utf8').catch(
        () => '',
      );
      if (s && theirs({ kind: 'run', detail: s.slice(0, 200_000) })) return 'theirs';
    }
    return web ? 'web' : '';
  }
  // Kept by name and by what is in them. After a restart it is read again from what was done.
  bans(t) {
    const top = this.rooms.top(t);
    let b = this.banned.get(top.id);
    if (!b) {
      b = Promise.resolve(new Set());
      this.banned.set(top.id, b);
      b = (async () => {
        const set = new Set();
        for (const r of this.rooms.family(top))
          for (const a of r.acts) if (['run', 'browser', 'mac'].includes(a.kind) && theirs(a)) await this.mark(set, a);
        return set;
      })();
      this.banned.set(top.id, b);
    }
    return b;
  }
  async mark(set, a, more = []) {
    for (const f of [...named(`${a.detail ?? ''}\n${a.out ?? ''}`, full(a.folder || HOME), true), ...more])
      if (PICTURE.test(f)) {
        set.add(f);
        const b = await readFile(f).catch(() => null);
        if (b) set.add(sha(b));
      }
  }
  async ban(t, a, more) {
    await this.mark(await this.bans(t), a, more);
  }

  // Files that were written: a picture goes up, a page goes up, and whatever else a page is made of has every page of that folder looked at again.
  async changed(t, dirs, list, more) {
    const top = this.rooms.top(t);
    let n = 0;
    for (const f of list) {
      const real = await realpath(f).catch(() => null),
        root = real && dirs.find(d => inside(d, real));
      if (!real || ASIDE.test(root ? path.relative(root, real) : path.basename(real))) continue;
      if (PICTURE.test(real)) {
        if (!root) this.mine.add(real);
        else if (n++ < 8)
          await this.picture(t, real, {
            ...more,
            key: `file ${path.relative(root, real)}`,
            title: says(path.basename(real, path.extname(real))),
            small: true,
          });
      }
      if (!root) continue;
      const seen = more.seat ? await surfaceOf(real, root) : null,
        look =
          seen &&
          this.shown.changed(t, more.seat, real, {
            ...seen,
            root,
            job: /^job (.+)/.exec(more.of?.id ?? '')?.[1] ?? null,
            landed: more.landed,
          }),
        looks = look && seen.on === 'page' ? [look] : [];
      if (look) this.touched.set(root, Date.now());
      if (looks.length && !this.page) this.shown.ends(look, 'tool');
      if (!LOOKS.test(real)) continue;
      const pages = top.sheets.filter(s => s.auto && !s.gone && s.page),
        own = PAGE.test(real) && routeOf(`/${path.relative(root, real)}`),
        hit = pages.filter(
          s =>
            (s.page.root === root || !dirs.includes(s.page.root)) &&
            (!own || s.page.file === path.relative(root, real) || last(s.page.route) === last(own)),
        );
      for (const s of hit.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12))
        this.want(t, { ...more, looks, w: s.w, page: { ...s.page, root } });
      if (!this.page) continue;
      const html = own ? (await readFile(real, 'utf8').catch(() => '')).slice(0, 4000) : '';
      if (own && !MADE.test(html)) {
        if (!hit.length && /<(!doctype|html|body)\b/i.test(html))
          this.want(t, { ...this.ofFile(root, real, 1280, more), looks, base: await this.commit(root, more) });
      } else if (looks.length) await this.guess(t, root, real, hit, { ...more, looks });
    }
  }
  // Nobody opened a page yet that shows this. A server that runs in the folder does, or a page that lies there and uses the file.
  async guess(t, root, real, hit, more) {
    const on = await this.servers(t, root, real);
    for (const { cwd, origin } of on) {
      const at = path.relative(root, cwd),
        route = pageOf(path.relative(cwd, real));
      if (hit.some(s => !s.page.file && s.page.at === at && (route === '/' || s.page.route === route))) continue;
      this.want(t, { ...more, w: 1280, guess: true, page: { root, at, route, url: `${origin}${route}` } });
    }
    if (on.length || hit.length || !/\.(css|m?js|svg)$/i.test(real)) return;
    const name = path.basename(real),
      base = await this.commit(root, more);
    let n = 0;
    for (const f of await listed(root, ['*.html', '*.htm'])) {
      if (n >= 3 || ASIDE.test(f)) continue;
      if (!(await readFile(path.join(root, f), 'utf8').catch(() => '')).includes(name)) continue;
      n++;
      this.want(t, { ...this.ofFile(root, path.join(root, f), 1280, more), base });
    }
  }
  // The servers of the project that show this file: the closest folder it lies in, or any of them for something they share.
  async servers(t, root, file) {
    const l = [...(await this.serving(t))]
        .filter(([port, cwd]) => !this.ports.has(port) && cwd && inside(root, cwd))
        .sort((a, b) => b[1].length - a[1].length || a[0] - b[0]),
      near = l.filter(([, cwd]) => inside(cwd, file)),
      out = [];
    for (const [port, cwd] of near.length ? near.filter(x => x[1] === near[0][1]) : l) {
      if (out.length > 2 || out.some(x => x.cwd === cwd)) continue;
      const host = await this.webAt(port);
      if (host) out.push({ cwd, origin: `http://${host}:${port}` });
    }
    return out;
  }
  // What a page of the folder is compared with when there is no picture of it yet: how it was in the last commit.
  commit(root, { since } = {}) {
    return (
      since ??
      run('git', ['-C', root, 'rev-parse', '--verify', 'HEAD']).then(
        o => o.trim(),
        () => '',
      )
    );
  }
  // Work that was done in a copy is in the project now, where a server may run that the copy did not have.
  async landed(t, j) {
    if (this.asked.has(`job ${j.id}`) || Date.now() - Date.parse(j.landed) > 60_000) return;
    this.asked.set(`job ${j.id}`, 1);
    const at = this.rooms.threads.get(j.room) ?? t,
      seat = this.rooms.seatOf(at, j.by)?.id,
      who = seat && this.who(at, seat),
      dirs = await this.dirs(t),
      root = dirs.find(d => !this.rooms.top(t).jobs.some(x => x.copy && full(x.copy.path) === d));
    if (!who || !root || !j.files?.length) return;
    await this.changed(
      at,
      [root],
      j.files.slice(0, 40).map(f => path.resolve(root, typeof f === 'string' ? f : f.path)),
      { ...who, of: { id: `job ${j.id}`, title: j.title }, landed: true, since: j.commit ? `${j.commit}^` : undefined },
    );
  }
  // Somebody starts on something. How the page looks now is what a change to it will be compared with.
  async before(t) {
    const top = this.rooms.top(t);
    if (!this.page || Date.now() - (this.asked.get(top.id) ?? 0) < AGAIN) return;
    this.asked.set(top.id, Date.now());
    for (const root of await this.dirs(t))
      for (const { cwd, origin } of await this.servers(t, root, root)) {
        const page = { root, at: path.relative(root, cwd), route: '/', url: `${origin}/` };
        if (!same(top.sheets, { key: keyOf({ ...page, w: 1280 }) })) this.want(t, { hold: true, w: 1280, page });
      }
  }
  ofFile(root, real, w, more) {
    const file = path.relative(root, real);
    return { ...more, w, page: { root, at: '', route: routeOf(`/${file.split(path.sep).join('/')}`), file } };
  }
  // Something from the disk goes to everyone with a message. It goes up as well if it was made here.
  async handed(t, id, real) {
    const who = this.counts(t) && PICTURE.test(real) && this.who(t, id);
    if (!who) return;
    const root = (await this.dirs(t)).find(d => inside(d, real));
    if (root || this.mine.has(real))
      await this.picture(t, real, {
        ...who,
        of: this.of(t, { by: id }),
        key: `file ${root ? path.relative(root, real) : path.basename(real)}`,
        title: says(path.basename(real, path.extname(real))),
      });
  }

  /* ---------- pages ---------- */
  // Several changes in a row are one new picture, a moment after the last of them.
  want(t, item) {
    const top = this.rooms.top(t),
      key = `${top.id} ${item.hold ? 'hold ' : ''}${keyOf({ ...item.page, w: item.w })}`,
      had = this.due.get(key),
      was = had?.item.looks ?? [],
      fresh = (item.looks ?? []).filter(l => !was.some(x => x.id === l.id));
    for (const l of fresh)
      this.shown.begins(l, {
        w: item.w,
        two: !!item.base || !!same(top.sheets, { key: keyOf({ ...item.page, w: item.w }) }) || this.bases.has(key),
      });
    this.due.set(key, {
      t: top,
      item: { ...item, base: item.base || had?.item.base, looks: [...was, ...fresh] },
      at: item.hold ? Date.now() : Math.min(Date.now() + this.waitMs, (had?.first ?? Date.now()) + 12 * this.waitMs),
      first: had?.first ?? Date.now(),
    });
    this.arm();
  }
  arm() {
    if (this.going || !this.due.size) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(
      () => {
        this.going = this.next()
          .catch(() => {})
          .finally(() => {
            this.going = null;
            this.arm();
          });
      },
      Math.max(0, Math.min(...[...this.due.values()].map(d => d.at)) - Date.now()),
    );
    this.timer.unref?.();
  }
  // One at a time: this Mac has other things to do.
  async next() {
    const now = Date.now();
    for (const [key, d] of [...this.due])
      if (d.at <= now) {
        this.due.delete(key);
        const { item } = d;
        let why = '';
        try {
          await this.take(d.t, item);
          why = item.why;
        } catch (e) {
          this.trouble = e.message;
          why = whyNot(e.message);
          if (item.guess && item.page.route !== '/')
            this.want(d.t, { ...item, page: { ...item.page, route: '/', url: new URL('/', item.page.url).href } });
        }
        for (const l of item.looks) this.shown.ends(l, why);
      }
  }
  async where(t, page) {
    // where that page can be seen right now
    const on = await this.serving(t),
      ok = u => {
        const cwd = on.get(+new URL(u).port);
        return cwd && inside(page.root, cwd) && path.relative(page.root, cwd) === (page.at ?? '');
      };
    if (page.url && !this.ports.has(+new URL(page.url).port)) {
      if (ok(page.url)) return page.url;
      const p = [...on].find(([port, cwd]) => !this.ports.has(port) && cwd === path.join(page.root, page.at ?? ''));
      if (p) {
        const u = new URL(page.url);
        u.port = p[0];
        return u.href;
      }
    }
    const base = page.file && this.at(page.root);
    return (
      base &&
      (await stat(path.join(page.root, page.file)).then(
        () => base + page.file.split(path.sep).map(encodeURIComponent).join('/'),
        () => null,
      ))
    );
  }
  async take(t, item) {
    if (!this.page || !this.counts(t) || !(await this.dirs(t)).includes(item.page.root)) return null;
    const url = await this.where(t, item.page);
    if (!url) {
      item.why = 'off';
      return null;
    }
    const began = Date.now(),
      [w, h] = [item.w, VIEW[sizeOf(item.w)][1]],
      got = await this.page({ url, w, h, look: SCAN });
    const page = { ...item.page, title: String(got.title ?? '').slice(0, 120) };
    if (!item.page.file || item.page.url === url) {
      const end = new URL(got.url || url);
      if (end.host !== new URL(url).host) {
        item.why = 'in';
        return null;
      }
      page.url = url;
      page.route = routeOf(end.href);
    } // it sent us on to another page of its own: that is the one in the picture
    const { looks, hold, base, guess, why, ...plain } = item,
      key = keyOf({ ...page, w }),
      put = (x, more) =>
        this.put(t, { ...plain, key, kind: 'page', title: titleOf(page.route), page, w, ...taken(x), ...more });
    if (hold) {
      if (![page.root, t.id].some(k => this.touched.get(k) >= began - 10_000)) this.keep(`${t.id} ${key}`, got);
      return null;
    }
    if (looks.length && !same(t.sheets, { key, w, page })) {
      const was = await this.earlier(t, key, item, w, h);
      if (was && !alike(was.sign, got.sign)) await put(was, { by: '', name: 'Before', seat: '' });
    }
    const s = await put(got, { looks });
    if (!s) item.why = 'gone';
    return s;
  }
  // How it looked before anybody touched it, for the first picture of a page.
  async earlier(t, key, { page, base }, w, h) {
    const had = this.bases.get(`${t.id} ${key}`);
    this.bases.delete(`${t.id} ${key}`);
    if (had && Date.now() - had.at < HOLD) return had.got;
    if (!page.file || !base) return null;
    const file = page.file.split(path.sep).join('/');
    if (
      !(await run('git', ['-C', page.root, 'cat-file', '-e', `${base}:./${file}`]).then(
        () => true,
        () => false,
      ))
    )
      return null;
    const at = this.at(page.root, base);
    return (
      at &&
      this.page({ url: at + file.split('/').map(encodeURIComponent).join('/'), w, h, look: SCAN }).catch(() => null)
    );
  }
  keep(key, got) {
    this.bases.delete(key);
    this.bases.set(key, { at: Date.now(), got });
    if (this.bases.size > 6) this.bases.delete(this.bases.keys().next().value);
  }

  /* ---------- apps on a phone or a simulator ---------- */
  // An app was started again: what it shows now is what everybody who changed it wants to be seen.
  async ran(d) {
    const t = this.rooms.threads.get(d.thread);
    if (!this.screen || !this.counts(t)) return;
    const app = { ...d, at: Date.now() },
      top = this.rooms.top(t);
    this.apps.set(top.id, app);
    const looks = this.shown.apps(top, full(d.folder || HOME));
    for (const l of looks) this.shown.begins(l, { w: 390, two: top.sheets.some(s => s.key === screenKey(d)) });
    let why = 'bad';
    // Once when it is up, and once when what it loads is there.
    for (const ms of [this.waitMs, this.waitMs * 1.5]) {
      await new Promise(r => setTimeout(r, ms));
      if (this.apps.get(top.id) !== app) break;
      if (await this.snap(t, app, looks).catch(() => null)) why = '';
    }
    for (const l of looks) this.shown.ends(l, why);
  }
  // The work is told about: whoever did it may have gone to the screen they changed in the meantime.
  async again(t, look) {
    const app = this.apps.get(this.rooms.top(t).id),
      { r } = this.shown.find(look);
    if (!app || !r?.app || Date.now() - app.at > HOLD || (!r.hot && app.at < Date.parse(r.when))) return;
    this.shown.begins(look);
    const s = await this.snap(t, app, [look]).catch(() => null);
    this.shown.ends(look, s ? '' : 'bad');
  }
  async snap(t, d, looks) {
    const got = await this.screen(d.id);
    if (!got?.bytes || !front(got.app, d.app)) return null;
    const pic = await slim(Buffer.from(got.bytes)),
      { t: at, r } = this.shown.find(looks[0]),
      who = (r && this.who(at, r.by)) ?? this.who(t, d.by);
    if (!pic || !who) return null;
    const title = String(d.app || 'App')
      .split('.')
      .at(-1);
    return this.put(t, {
      ...who,
      of: r ? this.of(at, { by: r.by, job: r.job }) : { id: '', title: '' },
      key: screenKey(d),
      kind: 'picture',
      title,
      on: String(d.name ?? '').slice(0, 40),
      w: got.w || pic.w,
      h: got.h || pic.h,
      pic: { ...pic, sign: (await tiny(Buffer.from(got.bytes))) ?? pic.sign },
      looks,
    });
  }

  /* ---------- pictures and drawings ---------- */
  async picture(t, file, { small: tiny, ...more }) {
    const s = await stat(file).catch(() => null);
    if (!s?.isFile() || !s.size || s.size > 25e6) return null;
    const bytes = await readFile(file),
      no = await this.bans(t);
    if (no.has(file) || no.has(sha(bytes))) return null;
    if (/\.svg$/i.test(file)) {
      const d = svgOf('svg', bytes.toString('utf8').replace(/^[\s\S]*?(?=<svg[\s>])/i, '')).svg;
      return d && !(tiny && Math.max(...box(d)) < 97) ? this.drawing(t, d, { ...more, kind: 'picture' }) : null;
    }
    const pic = await slim(bytes);
    if (!pic || (tiny && pic.w * pic.h < 160 * 160)) return null;
    return this.put(t, { ...more, kind: 'picture', w: pic.w, h: pic.h, pic });
  }
  async drawing(t, src, more) {
    if (!this.shot) return null;
    const svg = /^<svg/i.test(src),
      [a, b] = svg ? box(src) : [960, 640],
      k = svg ? 960 / a : 1,
      w = 960,
      h = Math.round(Math.min(2400, Math.max(120, b * k))),
      html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${NOTHING}"><style>html,body{margin:0;background:#fff}${svg ? 'body>svg{display:block;width:100vw;height:100vh}' : 'body{padding:24px;font:15px system-ui}'}</style>${src}`,
      got = await this.shot({ html, w, h, look: SCAN }),
      pic = got?.png && (await slim(Buffer.from(got.png, 'base64')));
    return pic ? this.put(t, { kind: 'drawing', ...more, w, h, pic, map: got.said }) : null;
  }
  async drew(t, m) {
    const who = this.who(t, m.from);
    if (!who) return;
    let n = 0;
    for (const [, lang, src] of m.text.matchAll(DRAWN)) {
      if (/^openui/i.test(lang) || n++ > 3) continue;
      const title = nameOf(lang.toLowerCase(), src) || 'Drawing';
      await this.drawing(t, lang.toLowerCase() === 'svg' ? (svgOf('svg', src).svg ?? src) : src, {
        ...who,
        of: this.of(t, { by: m.from }),
        key: `drawing ${who.by} ${title.toLowerCase()}`,
        title,
      });
    }
  }
  // A document that is laid out to be looked at. A plain report is for reading.
  async wrote(t, r) {
    const who = this.who(t, r.by),
      d = t.reports.find(x => x.id === r.id);
    if (!who || !d || !this.cover || !this.shot || (d.look?.layout ?? 'report') === 'report') return;
    const c = await this.cover(d),
      got = await this.shot({ ...c, look: SCAN }),
      pic = got?.png && (await slim(Buffer.from(got.png, 'base64')));
    if (pic)
      await this.put(t, {
        ...who,
        of: this.of(t, { by: r.by }),
        key: `doc ${r.id}`,
        kind: 'doc',
        doc: r.id,
        title: r.title,
        w: Math.round(c.w),
        h: Math.round(c.h),
        map: got.said,
        pic,
      });
  }

  /* ---------- putting it up ---------- */
  // One after the other for each thread, so two pictures of one page never make two frames.
  put(t, x) {
    const top = this.rooms.top(t);
    return (top._up = (top._up ?? Promise.resolve()).catch(() => {}).then(() => this.up(top, x)));
  }
  async up(top, { pic, map, by, name, seat, of, key, kind, title, page, doc, on, w, h, looks = [] }) {
    const now = new Date().toISOString(),
      want = { key, w, page },
      old = same(top.sheets, want);
    if (old?.gone) return null; // the user took it down, and there it stays
    const sign = pic.sign ?? sha(pic.full),
      dir = this.dir(top);
    if (!old && !page && (await this.known(top, sign))) return null;
    // Somebody changed how it looks: then even a small difference is worth seeing.
    const little = page && looks.length && old && !(await this.pic(top, old.id, old.rev))?.equals(pic.full);
    if (old && !little && alike(await this.sign(top, old.id), sign)) {
      for (const l of looks) this.shown.took(l, old, { same: true });
      if (page?.url && page.url !== old.page?.url) top.sheet({ ...old, page: { ...old.page, ...page } });
      return old;
    }
    const id = old?.id ?? crypto.randomUUID().slice(0, 4),
      rev = (old?.rev ?? 0) + 1;
    await mkdir(dir, { recursive: true });
    await save(path.join(dir, `${id}-${rev}`), pic.full);
    await save(path.join(dir, `${id}-${rev}-s`), pic.small);
    if (map) await save(path.join(dir, `${id}-${rev}-m`), map);
    await save(path.join(dir, `${id}.sign`), sign);
    this.signs.set(`${top.id} ${id}`, sign);
    const s = top.sheets.find(s => s.id === id) ?? null,
      vers = [...(s?.vers ?? [])],
      prev = vers.at(-1),
      held = this.shown.held(top, id, by),
      going =
        prev &&
        !held.has(prev.rev) &&
        vers.length > 1 &&
        prev.by === by &&
        Date.now() - Date.parse(prev.from) < STRETCH &&
        !(s.notes ?? []).some(n => n.at > prev.at);
    if (going) vers.pop(); // the same hand a minute later: still the same change
    vers.push({
      rev,
      at: now,
      from: going ? prev.from : now,
      by,
      name,
      w,
      h,
      ...(page ? {} : { sign: sign.slice(0, 16) }),
    });
    const out = trim(vers, s, held);
    if (going) out.push(prev);
    // biome-ignore lint/suspicious/noThenProperty: `then` is the revision that answered a note, never a function, and is kept in saved threads
    const notes = (s?.notes ?? []).map(n => (!n.done && !n.then && n.to === by ? { ...n, then: rev } : n)),
      next = {
        ...(s ?? { id, auto: true, made: now, of, open: false }),
        ...(s && of && s.by !== by ? { of } : {}),
        key,
        kind,
        title:
          (s?.auto && page && s.title.includes('=') ? title : s?.title) ??
          String(title || 'A picture')
            .replace(/\s+/g, ' ')
            .slice(0, 80),
        by,
        name,
        seat,
        last: name,
        rev,
        at: now,
        w,
        h,
        vers,
        notes,
        ...(page ? { page } : {}),
        ...(doc ? { doc } : {}),
        ...(on ? { on } : {}),
      };
    top.sheet(next);
    for (const l of looks) this.shown.took(l, next, { was: prev });
    await this.carry(top, id);
    for (const v of out) await (held.has(v.rev) ? this.thin(top, id, v.rev) : this.drop(top, id, v.rev));
    await this.room_(top);
    return next;
  }
  async sign(top, id) {
    const k = `${top.id} ${id}`;
    if (!this.signs.has(k))
      this.signs.set(k, await readFile(path.join(this.dir(top), `${id}.sign`), 'utf8').catch(() => ''));
    return this.signs.get(k);
  }
  async known(top, sign) {
    for (const s of top.sheets)
      if (s.auto && !s.void && s.kind !== 'page' && (await this.sign(top, s.id)) === sign) return true;
    return false;
  } // the same picture handed over under another name
  // A picture of something that was put up by hand is kept as well, so that it has versions too.
  async drawn(t, s, bytes, map) {
    const top = this.rooms.top(t),
      now = top.sheets.find(x => x.id === s.id);
    if (!now || now.auto || now.rev !== s.rev || now.vers?.some(v => v.rev === s.rev)) return;
    const pic = await slim(bytes);
    if (!pic) return;
    const dir = this.dir(top);
    await mkdir(dir, { recursive: true });
    await save(path.join(dir, `${s.id}-${s.rev}`), pic.full);
    await save(path.join(dir, `${s.id}-${s.rev}-s`), pic.small);
    if (map) await save(path.join(dir, `${s.id}-${s.rev}-m`), map);
    const x = top.sheets.find(x => x.id === s.id);
    if (!x || x.vers?.some(v => v.rev === s.rev)) return;
    const vers = [
        ...(x.vers ?? []),
        { rev: s.rev, at: s.at, from: s.at, by: s.by, name: s.last ?? s.name, w: s.w, h: s.h },
      ].sort((a, b) => a.rev - b.rev),
      out = trim(vers, x);
    top.sheet({ ...x, vers });
    await this.carry(top, s.id);
    for (const v of out) await this.drop(top, s.id, v.rev);
  }
  async pic(t, id, rev, small) {
    return /^[\w-]{1,20}$/.test(id) && Number.isInteger(rev)
      ? readFile(path.join(this.dir(t), `${id}-${rev}${small ? '-s' : ''}`)).catch(() =>
          small ? null : this.pic(t, id, rev, true),
        )
      : null;
  }

  /* ---------- comments on a spot ---------- */
  // What is where on one version of a page.
  async map(t, id, rev) {
    return JSON.parse(await readFile(path.join(this.dir(t), `${id}-${rev}-m`), 'utf8').catch(() => 'null'));
  }
  // What a new comment points at, written down with it.
  async anchor(t, id, note) {
    const top = this.rooms.top(t),
      s = top.sheets.find(s => s.id === id),
      n = s?.notes.find(n => n.id === note);
    if (!n || n.x === null) return;
    const on = under(await this.map(top, id, n.rev), n.x, n.y, sizeAt(s, n.rev));
    if (on) this.note(top, id, note, { on });
    if (n.rev !== s.rev) await this.carry(top, id);
  }
  note(top, id, note, more) {
    const s = top.sheets.find(s => s.id === id);
    if (s) top.sheet({ ...s, notes: s.notes.map(n => (n.id === note ? { ...n, ...more } : n)) });
  }
  // There is a newer version: every open comment looks for its spot on it. One that finds nothing says so, and is not drawn anywhere.
  async carry(top, id) {
    const s = top.sheets.find(s => s.id === id),
      open = (s?.notes ?? []).filter(
        n => !n.done && n.x !== null && n.now?.rev !== s.rev && ![null, s.rev].includes(madeOn(n, s)),
      );
    if (!open.length) return;
    const map = await this.map(top, id, s.rev),
      at = new Map(open.map(n => [n.id, n.on && map ? follow(n.on, map, s) : null])),
      left = Map.groupBy(
        open.filter(n => !at.get(n.id)),
        n => madeOn(n, s),
      ),
      now = await this.pic(top, id, s.rev);
    for (const [rev, notes] of left) {
      const spots = await seek(
        this.shot,
        await this.pic(top, id, rev),
        now,
        notes.map(({ x, y }) => ({ x, y })),
      ).catch(() => []);
      for (const [i, n] of notes.entries()) at.set(n.id, spots[i] ?? null);
    }
    const fresh = top.sheets.find(s => s.id === id);
    if (fresh?.rev !== s.rev) return; // yet another version came in the meantime, and looks for itself
    top.sheet({
      ...fresh,
      notes: fresh.notes.map(n =>
        at.has(n.id) ? { ...n, now: { rev: s.rev, ...(at.get(n.id) ?? { lost: true }) } } : n,
      ),
    });
  }

  /* ---------- a picture from the chat ---------- */
  // The thing on the canvas that a picture belongs to, and which version of it: the one that is there already, or one that goes up now.
  async adopt(t, file, more) {
    const top = this.rooms.top(t),
      bytes = await readFile(file),
      sign = sha(bytes),
      find = () => this.holding(top, sign),
      back = s => s.gone && top.sheet({ ...s, gone: false }); // taken down once, and wanted again
    let hit = find();
    if (hit) {
      back(hit.s);
      return { id: hit.s.id, rev: hit.rev };
    }
    const old = same(top.sheets, { key: more.key });
    if (old) back(old);
    const s = /\.svg$/i.test(file)
      ? await this.drawing(t, svgOf('svg', bytes.toString('utf8').replace(/^[\s\S]*?(?=<svg[\s>])/i, '')).svg, {
          ...more,
          kind: 'picture',
        })
      : await slim(bytes).then(pic => pic && this.put(t, { ...more, kind: 'picture', w: pic.w, h: pic.h, pic }));
    hit = find();
    return hit ? { id: hit.s.id, rev: hit.rev } : s ? { id: s.id, rev: s.rev } : null;
  }
  holding(top, sign) {
    for (const s of top.sheets) {
      if (!s.auto || s.void || s.over) continue;
      const v = s.vers?.findLast(v => v.sign === sign.slice(0, 16));
      if (v) return { s, rev: v.rev };
    }
    return null;
  }
  async held(t, file) {
    const hit = this.holding(this.rooms.top(t), sha(await readFile(file)));
    return hit && !hit.s.gone ? { id: hit.s.id, rev: hit.rev } : null;
  }
  // Whatever is shown in the chat is on the canvas too: pictures that came with a message, and those shown in its text.
  async posted(t, m) {
    const who = this.who(t, m.from);
    if (!who) return;
    const no = await this.bans(t),
      more = { ...who, of: this.of(t, { by: m.from }) },
      put = async (file, x) =>
        !no.has(file) && !no.has(sha(await readFile(file))) && this.adopt(t, file, { ...more, ...x }),
      titled = p => says(path.basename(p, path.extname(p)));
    for (const f of m.files ?? [])
      if (f.type?.startsWith('image/'))
        await put(this.files.at(t.id, f.id), { key: `shared ${f.id}`, title: titled(f.name ?? f.id) });
    const dirs = await this.dirs(t);
    for (const [, alt, at] of m.text.matchAll(/!\[([^\]]*)\]\(<?([^)>]+?)>?\)/g)) {
      const real =
          !/^[a-z]+:/i.test(at) &&
          (await realpath(path.resolve(full(t.meta.folder || HOME), full(at))).catch(() => null)),
        root = real && dirs.find(d => inside(d, real));
      if (!real || !PICTURE.test(real) || (!root && !this.mine.has(real))) continue;
      await put(real, {
        key: `file ${root ? path.relative(root, real) : path.basename(real)}`,
        title: alt.trim() || titled(real),
      });
    }
  }

  /* ---------- keeping it small ---------- */
  async drop(t, id, rev) {
    for (const end of ['', '-s', '-m']) await rm(path.join(this.dir(t), `${id}-${rev}${end}`), { force: true });
  }
  async lose(top, s) {
    top.sheet({ ...s, gone: true, void: true, vers: [] });
    for (const v of s.vers ?? []) await this.drop(top, s.id, v.rev);
    await rm(path.join(this.dir(top), `${s.id}.sign`), { force: true });
    this.signs.delete(`${top.id} ${s.id}`);
  }
  async weight(top) {
    let n = 0;
    for (const f of await readdir(this.dir(top)).catch(() => []))
      n += (await stat(path.join(this.dir(top), f)).catch(() => null))?.size ?? 0;
    return n;
  }
  // The oldest one nobody touched makes room, and old versions go before frames do.
  async room_(top) {
    const auto = () => top.sheets.filter(s => s.auto && !s.gone),
      idle = () =>
        auto()
          .filter(s => s.x == null && !s.notes.some(n => !n.done))
          .sort((a, b) => a.at.localeCompare(b.at))[0];
    while (auto().length > MOST) {
      const s = idle() ?? auto().sort((a, b) => a.at.localeCompare(b.at))[0];
      await this.lose(top, s);
    }
    // Versions nobody looks at go first. Of one that a message shows, the small picture always stays.
    if ((await this.weight(top)) <= BUDGET) return;
    const old = top.sheets
        .flatMap(s =>
          (s.vers ?? []).slice(0, -1).map(v => ({ id: s.id, v, held: this.shown.held(top, s.id).has(v.rev) })),
        )
        .sort((a, b) => a.v.at.localeCompare(b.v.at)),
      steps = [
        ...old.filter(x => !x.held).map(x => () => this.lift(top, x)),
        ...old.filter(x => x.held).map(x => () => this.thin(top, x.id, x.v.rev)),
      ];
    for (const step of steps) {
      await step();
      if ((await this.weight(top)) <= BUDGET) return;
    }
  }
  async lift(top, { id, v }) {
    await this.drop(top, id, v.rev);
    const s = top.sheets.find(s => s.id === id);
    top.sheet({ ...s, vers: s.vers.filter(x => x.rev !== v.rev) });
  }
  async thin(top, id, rev) {
    for (const end of ['', '-m']) await rm(path.join(this.dir(top), `${id}-${rev}${end}`), { force: true });
  }
  // A thread that is put away keeps how things looked in the end.
  async tidy(t) {
    const top = this.rooms.top(t);
    for (const [k, d] of this.due) if (d.t === top) this.due.delete(k);
    for (const s of top.sheets.filter(s => (s.vers?.length ?? 0) > 1)) {
      const held = this.shown.held(top, s.id),
        out = s.vers.slice(0, -1).filter(v => !held.has(v.rev));
      if (out.length) top.sheet({ ...s, vers: s.vers.filter(v => !out.includes(v)) });
      for (const v of out) await this.drop(top, s.id, v.rev);
      for (const v of s.vers.slice(0, -1)) if (held.has(v.rev)) await this.thin(top, s.id, v.rev);
    }
  }
  // Pictures of threads that are not there any more.
  async sweep(threads) {
    for (const id of await readdir(this.root).catch(() => []))
      if (!threads.has(id)) await rm(path.join(this.root, id), { recursive: true, force: true });
  }
  async settled() {
    for (let i = 0; i < 600 && (this.busy || this.due.size || this.going); i++)
      await new Promise(r => setTimeout(r, 10));
  }
}
const NOTHING =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:";
const save = async (f, b) => {
  await writeFile(`${f}.new`, b);
  await swap(`${f}.new`, f);
};
const box = svg => {
  const v = svg.match(/viewBox=["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i),
    n = k => +(svg.match(new RegExp(`<svg[^>]*?\\s${k}=["']([\\d.]+)(?:px)?["']`, 'i'))?.[1] ?? 0);
  const w = +(v?.[1] ?? 0) || n('width') || 960,
    h = +(v?.[2] ?? 0) || n('height') || 640;
  return [w, h];
};
// Two sizes of a picture: one to look at, one for the board. Where the Mac's own tool is missing, both are the picture itself.
export async function slim(bytes) {
  const [type] = kindOf(bytes);
  if (!type.startsWith('image/')) return null;
  const dir = await mkdtemp(path.join(os.tmpdir(), 'huddl-pic-'));
  try {
    const from = path.join(dir, 'in');
    await writeFile(from, bytes);
    const [, w, h] =
      (await run('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', from])).match(
        /pixelWidth: (\d+)[\s\S]*pixelHeight: (\d+)/,
      ) ?? [];
    if (!w) return null;
    const see = type === 'image/png' && [4, 6].includes(bytes[25]) && bytes.length < 1.5e6,
      to = async (most, name) => {
        const f = path.join(dir, name);
        await run('sips', [
          ...(+w > most ? ['--resampleWidth', String(most)] : []),
          '-s',
          'format',
          see ? 'png' : 'jpeg',
          ...(see ? [] : ['-s', 'formatOptions', '74']),
          from,
          '--out',
          f,
        ]);
        return readFile(f);
      };
    return { full: await to(1600, 'full'), small: await to(480, 'small'), sign: sha(bytes), w: +w, h: +h };
  } catch {
    const d = plain(bytes);
    return type === 'image/convert' || !d ? null : { full: bytes, small: bytes, sign: sha(bytes), ...d };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
// The oldest versions go, but not one that an open comment was made on, or that a message shows as it was then.
function trim(vers, s, held = new Set()) {
  const noted = (s?.notes ?? []).filter(n => !n.done && n.x !== null).map(n => madeOn(n, s)),
    need = new Set([...noted, ...held]),
    most = held.size ? KEEP * 4 : KEEP * 2,
    out = [];
  for (let i = 0; i < vers.length - 1 && vers.length > KEEP; )
    if (need.has(vers[i].rev) && vers.length <= most) i++;
    else out.push(...vers.splice(i, 1));
  return out;
}
// A page that is nothing without the server that builds it.
const MADE =
  /<script[^>]+type=["']module["'][^>]*src=["']\/?(src|app)\/|<script[^>]+src=["']\/?src\/[^>]+type=["']module["']/i;
const taken = got => ({
  h: Math.round(got.h),
  map: got.said,
  pic: { full: Buffer.from(got.jpg, 'base64'), small: Buffer.from(got.small, 'base64'), sign: got.sign },
});
const listed = (root, which) =>
  new Promise(ok =>
    execFile(
      'git',
      ['-C', root, 'ls-files', '-co', '--exclude-standard', '-z', '--', ...which],
      { windowsHide: true, maxBuffer: 4e6, timeout: 5000 },
      (e, o) => ok(e ? [] : o.split('\0').filter(Boolean).slice(0, 3000)),
    ),
  );
// Whether the app in front is the one that was started: com.bakery.Shop and Shop are the same.
const screenKey = d => `screen ${d.app} ${d.name}`.toLowerCase();
const front = (a, b) => {
  const end = x => String(x).toLowerCase().split('.').at(-1);
  return !a || !b || end(a) === end(b);
};
// A picture of a screen as one that is small enough to compare, without the clock at its top.
export async function tiny(bytes) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'huddl-pic-')),
    [w, h] = [72, 156];
  try {
    await writeFile(path.join(dir, 'in'), bytes);
    await run('sips', [
      '-z',
      `${h}`,
      `${w}`,
      '-s',
      'format',
      'bmp',
      path.join(dir, 'in'),
      '--out',
      path.join(dir, 'b'),
    ]);
    const b = await readFile(path.join(dir, 'b')),
      from = b.readUInt32LE(10),
      deep = b.readUInt16LE(28) / 8,
      down = b.readInt32LE(22) < 0,
      line = Math.ceil((w * deep) / 4) * 4,
      out = Buffer.alloc(w * h * 3);
    for (let y = Math.ceil(h * 0.055); y < h; y++)
      for (let x = 0; x < w; x++)
        b.copy(
          out,
          (y * w + x) * 3,
          from + (down ? y : h - 1 - y) * line + x * deep,
          from + (down ? y : h - 1 - y) * line + x * deep + 3,
        );
    return out.toString('base64');
  } catch {
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
const sizeAt = (s, rev) => s.vers?.find(v => v.rev === rev) ?? s;
const plain = b =>
  b.subarray(1, 4).toString('latin1') === 'PNG' && b.length > 24
    ? { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }
    : null;
