// Everything a thread and its rooms made, in one list: documents, drawings, and files on disk, also the ones a command left behind. Nothing is recorded for it; it is read from what already happened, and a file that is gone is left out.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { HOME, LINUX, WIN } from './platform.mjs';

const EXT = {
  doc: 'pdf docx doc rtf odt pages md txt tex epub xlsx xls csv numbers ods pptx ppt key odp',
  media: 'png jpg jpeg gif webp svg heic avif tiff bmp mp4 mov webm m4v mp3 wav m4a aac flac ogg',
  other: 'html zip ics vcf fig sketch psd ai stl obj glb step',
};
const SORT = new Map(Object.entries(EXT).flatMap(([k, l]) => l.split(' ').map(e => [e, k])));
export const kindOf = file => SORT.get(path.extname(file).slice(1).toLowerCase());
const END = `\\.(?:${[...SORT.keys()].join('|')})`,
  NAMED = new RegExp(
    `"([^"\\n]{1,400}?${END})"|'([^'\\n]{1,400}?${END})'|\`([^\`\\n]{1,400}?${END})\`|((?:\\\\ |[^\\s"'\`<>|;&()=,:]|(?<=\\b[A-Za-z]):(?=\\\\)){1,400}?${END})(?![\\w.])`,
    'gi',
  );
const HIDDEN = /(^|[\\/])(\.[^\\/.][^\\/]*|node_modules|site-packages|__pycache__|Caches)([\\/]|$)/;
// Every file an action names, as it would be found from the folder it ran in or from a folder it names.
export function named(text, folder = HOME, hidden = false) {
  const all = [
      ...String(text)
        .slice(0, 60_000)
        .replaceAll('file://', '')
        .replace(/\b(?:https?|ftp|data|blob):[^\s"'`<>]*/gi, ' ')
        .matchAll(NAMED),
    ]
      .slice(0, 80)
      .map(m => (m[1] ?? m[2] ?? m[3] ?? m[4]).replaceAll('\\ ', ' ').trim()),
    real = f => f.replace(/^~(?=[\\/])/, HOME).replace(/^\$\{?HOME\}?(?=[\\/])/, HOME);
  const dirs = new Set([folder]);
  for (const m of String(text)
    .slice(0, 60_000)
    .matchAll(/["'`]?((?:~|\$HOME|(?<![\w./:~])\/(?=\w)|[A-Za-z]:\\)[^\s"'`<>|;&()]*)/g)) {
    const d = real(m[1]).replace(/[\\/]$/, '');
    dirs.add(path.extname(d) ? path.dirname(d) : d);
    if (dirs.size > 8) break;
  }
  const out = new Set();
  for (const f of all.map(real))
    if (/[*?{}$]/.test(f) || /^[a-z]+:\/\//i.test(f)) continue;
    else if (path.isAbsolute(f)) out.add(path.normalize(f));
    else for (const d of dirs) out.add(path.normalize(path.join(d, f)));
  return [...out].filter(f => hidden || !HIDDEN.test(f.slice(HOME.length * f.startsWith(HOME))));
}
const words = s =>
  s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&\w+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
// Something interactive is written as code: its name is the first thing in quotes that reads like words, never a setting such as "number" or what stands between two quotes.
const called = src => {
  const l = [...src.matchAll(/(\w*)\(?\s*"((?:[^"\\\n]|\\.)*)"/g)]
    .map(m => [m[1], m[2].replace(/\\(.)/g, '$1').trim()])
    .filter(
      ([, s]) =>
        s.length > 2 &&
        s.length <= 80 &&
        /\p{L}{2}/u.test(s) &&
        !/^[a-z][\w.-]*$/.test(s) &&
        !/^(https?:|#|\/)/.test(s),
    );
  return (l.find(([f]) => /(?:Title|Heading|Header|Card)$/.test(f)) ?? l[0])?.[1] ?? '';
};
export const nameOf = (lang, src) =>
  words(
    /^openui/.test(lang)
      ? called(src)
      : ((src.match(/<title[^>]*>([\s\S]*?)<\/title>/i) ??
          src.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i) ??
          src.match(/aria-label="([^"]{2,80})"/i) ??
          src.match(/<text[^>]*>([\s\S]*?)<\/text>/i))?.[1] ?? ''),
  );
// A plain drawing is small enough to be its own thumbnail; shown as an image it can run nothing.
export const svgOf = (lang, src) => {
  const all = src.match(/<svg[\s>][\s\S]*?<\/svg>/gi) ?? [],
    s = lang === 'svg' ? src.trim() : all.length === 1 && !/class=|var\(|currentColor/.test(all[0]) ? all[0] : '';
  return s && s.length < 20_000 && /^<svg[\s>]/i.test(s)
    ? { svg: /xmlns=/.test(s) ? s : s.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"') }
    : {};
};
// Something to use, not just look at: everything but a plain picture.
const alive = d =>
  !/^svg$/i.test(d[1]) &&
  (/^openui/i.test(d[1]) ||
    !svgOf('html', d[2]).svg ||
    /<(script|button|input|select|textarea|details)\b|\son\w+=/i.test(d[2]));
export const DRAWN = /```(openui[\w-]*|html|svg)[^\n]*\n([\s\S]*?)(?:```|$)/gi;
export class Made {
  constructor({ threads, rooms, mine }) {
    this.threads = threads;
    this.rooms = rooms;
    this.mine = mine;
    this.acts = new Map();
    this.drawn = new Map();
    this.files = new Map();
    this.taken = () => []; // pictures and films of a device, by thread
  }
  top(t) {
    for (let i = 0; i < 5 && t.meta.side && this.threads.get(t.meta.side); i++) t = this.threads.get(t.meta.side);
    return this.rooms.top(t);
  }
  async list(from) {
    const top = this.top(from),
      all = [...this.threads.values()].filter(t => this.top(t) === top),
      out = [],
      files = new Map(),
      looks = [];
    for (const t of all) {
      const where = {
          thread: t.id,
          place: t === top ? '' : t.meta.title,
          private: !!(t.meta.dm || t.meta.side),
          closed: !!t.meta.archived,
        },
        who = id => {
          const s = t.meta.seats.find(s => s.id === id);
          return s ? { by: id, name: s.name, provider: s.provider, model: s.model } : { by: id, name: id };
        };
      const at = new Map();
      for (const m of t.messages) for (const id of m.reports ?? []) at.set(id, m.n);
      for (const { text, ...r } of t.reports)
        out.push({
          ...where,
          type: 'report',
          cat: 'doc',
          id: r.id,
          title: r.title,
          layout: r.look?.layout ?? 'report',
          by: r.by,
          name: r.name,
          provider: r.provider,
          model: r.model,
          at: r.at,
          n: at.get(r.id) ?? null,
        });
      for (const p of this.taken(t.id)) {
        const f = path.join(this.mine, 'attachments', t.id, p.file),
          s = await stat(f).catch(() => null);
        if (!s) continue;
        const id = createHash('sha256').update(f).digest('hex').slice(0, 16);
        this.files.set(id, f);
        out.push({
          ...where,
          ...who(p.by),
          type: 'file',
          cat: 'media',
          id,
          title: p.title,
          ext: path.extname(f).slice(1).toLowerCase(),
          size: s.size,
          at: p.at,
          n: null,
        });
      }
      let seen = this.drawn.get(t.id);
      if (!seen || seen.upto > t.messages.length) {
        seen = { upto: 0, list: [] };
        this.drawn.set(t.id, seen);
      }
      for (; seen.upto < t.messages.length; seen.upto++) {
        const m = t.messages[seen.upto];
        if (m.from === 'user' || !m.text.includes('```')) continue;
        let i = 0;
        for (const d of m.text.matchAll(DRAWN))
          seen.list.push({
            type: 'drawing',
            cat: 'media',
            id: `${m.n}-${i++}`,
            ...(alive(d) ? { cat: 'live' } : {}),
            title:
              nameOf(d[1].toLowerCase(), d[2]) ||
              words(
                m.text
                  .slice(0, d.index)
                  .split('```')
                  .at(-1)
                  .trim()
                  .split('\n')
                  .at(-1)
                  .replace(/[*_`#]/g, ''),
              ).slice(0, 60) ||
              `${alive(d) ? 'Interactive' : 'Drawing'} by ${m.name ?? 'someone'}`,
            ...svgOf(d[1].toLowerCase(), d[2]),
            by: m.from,
            name: m.name,
            provider: m.provider,
            model: m.model,
            at: m.at,
            n: m.n,
          });
      }
      for (const d of seen.list) out.push({ ...where, ...d });
      for (const a of t.acts) {
        if (
          !['run', 'browser', 'mac', 'file'].includes(a.kind) ||
          !['done', 'failed', 'stopped'].includes(a.state) ||
          !a.began
        )
          continue;
        const key = `${t.id} ${a.id}`;
        if (!this.acts.has(key))
          this.acts.set(
            key,
            a.kind === 'file'
              ? a.path && a.state === 'done'
                ? [path.resolve(a.path.replace(/^~(?=[\\/])/, HOME))]
                : []
              : named(
                  `${a.detail ?? ''}\n${a.out ?? ''}`,
                  a.folder ? path.resolve(a.folder.replace(/^~(?=$|[\\/])/, HOME)) : HOME,
                ),
          );
        for (const f of this.acts.get(key))
          if (!f.startsWith(this.mine))
            looks.push({
              f,
              a,
              from: +new Date(a.began) - 1500,
              to: +new Date(a.began) + (a.ms ?? 0) + 5000,
              where,
              who,
            });
      }
    }
    // A file counts as made by an action when it was created or last written while that action ran. Named is not enough: reading a file names it too.
    const stats = new Map(),
      want = [...new Set(looks.map(l => l.f))];
    for (let i = 0; i < want.length; i += 64)
      await Promise.all(
        want.slice(i, i + 64).map(async f => {
          const s = await stat(f).catch(() => null);
          if (s?.isFile() && s.size) stats.set(f, s);
        }),
      );
    for (const { f, a, from: lo, to, where, who } of looks) {
      const s = stats.get(f),
        during = ms => ms >= lo && ms <= to;
      if (!s || !(a.kind === 'file' || during(s.birthtimeMs) || during(s.mtimeMs))) continue;
      const had = files.get(f);
      if (had && had.began > lo) continue;
      const id = createHash('sha256').update(f).digest('hex').slice(0, 16);
      this.files.set(id, f);
      files.set(f, {
        began: lo,
        item: {
          ...where,
          ...who(a.by),
          type: 'file',
          cat: a.kind === 'run' && /\.txt$/i.test(f) ? 'other' : (kindOf(f) ?? 'other'),
          id,
          title: path.basename(f),
          folder: path.dirname(f).replace(HOME, '~'),
          ext: path.extname(f).slice(1).toLowerCase(),
          size: s.size,
          at: new Date(Math.max(s.mtimeMs, a.kind === 'file' ? 0 : s.birthtimeMs)).toISOString(),
          n: null,
        },
      });
    }
    return [...out, ...[...files.values()].map(x => x.item)].sort((a, b) => (b.at < a.at ? -1 : 1));
  }
  sourceOf(t, id) {
    const [n, i] = id.split('-').map(Number),
      m = t.messages.find(m => m.n === n);
    return m && m.from !== 'user' ? [...m.text.matchAll(DRAWN)][i]?.[0] : undefined;
  }
  // Only a file that is on the list can be looked at or opened.
  linked = new Set();
  async file(t, id) {
    if (this.linked.has(id)) return this.files.get(id);
    const has = async () => (await this.list(t)).some(x => x.type === 'file' && x.id === id);
    if (!(await has())) throw new Error('That file is not here any more.');
    return this.files.get(id);
  }
  // A file someone linked in what they wrote. One from the list opens like there; another one of the thread's folder is only shown where it is, never started.
  async find(t, said, quiet = false) {
    const p = path.resolve(
        (t.meta.folder || '.').replace(/^~(?=[\\/]|$)/, HOME),
        said.replace(/^~(?=[\\/]|$)/, HOME).replace(/(:\d+){1,2}$|#L\d+(-L?\d+)?$/, ''),
      ),
      id = createHash('sha256').update(p).digest('hex').slice(0, 16);
    if ((await this.list(t)).some(x => x.type === 'file' && x.id === id)) return { id };
    const real = await realpath(p).catch(() => null),
      home =
        t.meta.folder && (await realpath(path.resolve(t.meta.folder.replace(/^~(?=[\\/]|$)/, HOME))).catch(() => null));
    if (!real) throw new Error('That file is not there any more.');
    if (!home || (real !== home && !real.startsWith(home + path.sep)))
      throw new Error('That file is outside the folder of this thread.');
    const s = await stat(real),
      cat = kindOf(real);
    if (!s.isFile() || !['doc', 'media'].includes(cat) || HIDDEN.test(real.slice(home.length))) {
      if (quiet) throw new Error('That file is not shown here.');
      await this.show(real, true);
      return { shown: true };
    }
    const at = createHash('sha256').update(real).digest('hex').slice(0, 16);
    this.linked.add(at);
    this.files.set(at, real);
    return {
      id: at,
      item: {
        thread: t.id,
        type: 'file',
        cat,
        id: at,
        title: path.basename(real),
        folder: path.dirname(real).replace(HOME, '~'),
        ext: path.extname(real).slice(1).toLowerCase(),
        size: s.size,
        at: s.mtime.toISOString(),
        n: null,
      },
    };
  }
  async open(t, id, show) {
    return this.show(await this.file(t, id), show);
  }
  async show(f, show) {
    const how = show || !SORT.has(path.extname(f).slice(1).toLowerCase());
    // Explorer reads what comes after /select, in its own way: the quotes go around the path only.
    const [cmd, args] = WIN
      ? ['explorer.exe', [how ? `/select,"${f}"` : `"${f}"`]]
      : LINUX
        ? ['xdg-open', [how ? path.dirname(f) : f]]
        : ['open', how ? ['-R', f] : [f]];
    await new Promise((ok, no) => {
      const c = spawn(cmd, args, { stdio: 'ignore', windowsHide: false, windowsVerbatimArguments: true });
      c.on('error', no);
      c.on('close', code => (code && !WIN ? no(new Error('No app here opens that kind of file.')) : ok()));
    });
  }
}
