// What the models bring into the conversation: links with a proper card, pictures, files, things the user saved in Karakeep, and pictures made to order.
import { execFile } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { readdir, realpath, stat } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { HOME, WIN } from './platform.mjs';
import { kindOf } from './files.mjs';
const KEEP = process.env.HUDDL_KARAKEEP || 'http://127.0.0.1:7470',
  KEY = 'api/karakeep/local',
  PAGE = 600_000,
  PICTURE = 8e6,
  SLOW = 8000;
const sh = (cmd, args, o = {}) =>
  new Promise(r => {
    const c = execFile(cmd, args, { maxBuffer: 16e6, timeout: 20_000, windowsHide: true, ...o }, (e, out, err) =>
      r({ ok: !e, out: String(out ?? ''), err: String(err ?? '') }),
    );
    c.stdin?.end();
    if (o.job) o.job.stop = () => c.kill();
  });
const flat = (s, n) =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);

/* ---------- the open web, read as a stranger: no sign-ins, no cookies, and never an address inside this home ---------- */
const NEAR = new net.BlockList();
for (const [a, n] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
])
  NEAR.addSubnet(a, n, 'ipv4');
for (const [a, n] of [
  ['::', 127],
  ['64:ff9b::', 96],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
])
  NEAR.addSubnet(a, n, 'ipv6');
const inside = ip => {
  const v4 = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)?.[1];
  return v4 ? NEAR.check(v4, 'ipv4') : NEAR.check(ip, net.isIPv6(ip) ? 'ipv6' : 'ipv4');
};
export async function outside(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || (u.port && !['80', '443'].includes(u.port)))
    return null;
  const h = u.hostname.replace(/^\[|\]$/g, ''),
    all = net.isIP(h) ? [{ address: h }] : await lookup(h, { all: true }).catch(() => []);
  return all.length && !all.some(a => inside(a.address)) ? u : null;
}
async function get(url, max, accept) {
  const signal = AbortSignal.timeout(SLOW);
  let at = url;
  for (let hop = 0; hop < 5; hop++) {
    const u = await outside(at);
    if (!u) throw new Error('That address is not on the open web.');
    const res = await fetch(u, {
      redirect: 'manual',
      signal,
      headers: { accept, 'user-agent': 'Mozilla/5.0 (compatible; link preview)' },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      at = new URL(res.headers.get('location'), u).href;
      await res.body?.cancel();
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error(`It answered ${res.status}.`);
    }
    const parts = [];
    let n = 0;
    for await (const c of res.body) {
      parts.push(c);
      if ((n += c.length) > max) {
        if (max === PICTURE) throw new Error('That picture is too big.');
        break;
      }
    }
    return { url: u.href, type: res.headers.get('content-type') ?? '', body: Buffer.concat(parts) };
  }
  throw new Error('It kept sending me somewhere else.');
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" },
  un = s =>
    s.replace(
      /&(#x?[\da-f]+|\w+);/gi,
      (m, k) =>
        ENT[k.toLowerCase()] ??
        (/^#x/i.test(k)
          ? String.fromCodePoint(Math.min(parseInt(k.slice(2), 16) || 32, 0x10ffff))
          : /^#\d/.test(k)
            ? String.fromCodePoint(Math.min(+k.slice(1), 0x10ffff))
            : m),
    );
export function headOf(html, url) {
  const meta = {};
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const at = Object.fromEntries(
        [...m[0].matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)].map(x => [x[1].toLowerCase(), x[3] ?? x[4] ?? '']),
      ),
      k = (at.property ?? at.name ?? '').toLowerCase();
    if (k && at.content) meta[k] ??= un(at.content);
  }
  let image = meta['og:image'] ?? meta['twitter:image'] ?? '';
  try {
    image = image && new URL(image, url).href;
  } catch {
    image = '';
  }
  return {
    title: flat(
      meta['og:title'] ?? meta['twitter:title'] ?? un(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? ''),
      160,
    ),
    about: flat(meta['og:description'] ?? meta.description ?? meta['twitter:description'], 260),
    site: flat(meta['og:site_name'], 60),
    image,
  };
}

export class Shelf {
  constructor({ files, data, key }) {
    this.files = files;
    this.data = data;
    this.seen = new Map();
    this.secret = key;
  }
  // A card for a link. When the page cannot be read, the bare address still works.
  async link(thread, raw, web = true) {
    let u;
    try {
      u = new URL(/^https?:/i.test(raw) ? raw : `https://${raw}`);
    } catch {
      throw new Error(`"${flat(raw, 80)}" is not a web address.`);
    }
    if (!/^https?:$/.test(u.protocol)) throw new Error('Only web addresses can be shared as a link.');
    const card = { url: u.href.slice(0, 2000), site: u.hostname.replace(/^www\./, '') },
      old = this.seen.get(`${thread} ${card.url}`);
    if (old) return old;
    if (!web) return card;
    try {
      const p = await get(u.href, PAGE, 'text/html,application/xhtml+xml,image/*;q=0.8');
      if (/^image\//.test(p.type)) {
        card.picture = (await this.picture(thread, card.url, p.body)).id;
      } else if (/html/.test(p.type)) {
        const h = headOf(p.body.toString(), p.url);
        Object.assign(
          card,
          h.title ? { title: h.title } : {},
          h.about ? { about: h.about } : {},
          h.site ? { site: h.site } : {},
        );
        if (h.image) card.picture = (await this.picture(thread, h.image).catch(() => null))?.id;
        if (!card.picture) delete card.picture;
      }
    } catch (e) {
      card.quiet = flat(e.message, 80);
    }
    this.seen.set(`${thread} ${card.url}`, card);
    if (this.seen.size > 500) this.seen.delete(this.seen.keys().next().value);
    return card;
  }
  // A page as plain text, for models without a reader of their own.
  async page(raw) {
    const p = await get(
        /^https?:/i.test(raw) ? raw : `https://${raw}`,
        3e6,
        'text/html,text/plain,application/json;q=0.9,*/*;q=0.5',
      ),
      s = p.body.toString();
    if (/^(image|video|audio)\/|pdf|octet-stream/.test(p.type)) throw new Error('That is not a page of text.');
    if (!/html/.test(p.type)) return `${p.url}\n\n${s.slice(0, 40_000)}`;
    const h = headOf(s, p.url),
      body = s
        .replace(/<(script|style|noscript|svg|nav|footer|template)\b[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<a\b[^>]*href="(https?:[^"]{4,300})"[^>]*>([\s\S]*?)<\/a>/gi, (_m, u, t) => `${t} (${u}) `)
        .replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr|\/section)[^>]*>/gi, '\n')
        .replace(/<[^>]+>/g, ' ');
    return `${h.title}\n${p.url}\n${h.about}\n\n${un(body)
      .replace(/[ \t]+/g, ' ')
      .replace(/\s*\n\s*/g, '\n')
      .trim()
      .slice(0, 30_000)}`;
  }
  async picture(thread, url, bytes) {
    const b = bytes ?? (await get(url, PICTURE, 'image/*')).body;
    if (!/^image\/(png|jpeg|gif|webp|convert)$/.test(kindOf(b)[0])) throw new Error('That is not a picture.');
    return this.files.add(
      thread,
      decodeURIComponent(path.basename(new URL(url).pathname)).slice(0, 80) || 'picture',
      b,
    );
  }
  // A file from the user's disk, copied into this thread so everyone sees the same thing.
  async file(thread, raw, secret) {
    const p = path.resolve(HOME, String(raw).replace(/^~(?=[\\/]|$)/, HOME)),
      real = await realpath(p).catch(() => {
        throw new Error(`There is no file ${raw}.`);
      });
    if (secret.test(real)) throw new Error('That can hold passwords or keys, so it is not shared.');
    if (real.startsWith((await realpath(this.data).catch(() => this.data)) + path.sep))
      throw new Error("The room's own records are not shared from here.");
    return this.files.addPath(thread, real);
  }

  /* ---------- Karakeep: what the user saved for later ---------- */
  async auth() {
    if (this.secret) return this.secret;
    if (WIN) return null;
    const r = await sh('/usr/bin/security', ['find-generic-password', '-s', KEY, '-w']);
    return (this.secret = (r.ok && r.out.trim()) || null);
  }
  async keep(where) {
    const key = await this.auth();
    if (!key) throw new Error('Karakeep is not set up on this computer.');
    const res = await fetch(`${KEEP}/api/v1/${where}`, {
      headers: { authorization: `Bearer ${key}`, accept: 'application/json' },
      signal: AbortSignal.timeout(15_000),
    }).catch(() => {
      throw new Error('Karakeep is not running.');
    });
    if (!res.ok)
      throw new Error(res.status === 404 ? 'There is no bookmark with that id.' : `Karakeep answered ${res.status}.`);
    return res.json();
  }
  has() {
    return (this.there ??= this.auth()
      .then(k =>
        k
          ? this.keep('users/me/stats').then(
              s => s.numBookmarks ?? 1,
              () => 0,
            )
          : 0,
      )
      .then(n => {
        if (!n)
          setTimeout(() => {
            this.there = null;
          }, 60_000).unref();
        return n;
      }));
  }
  static one(b) {
    const c = b.content ?? {};
    return {
      id: b.id,
      title: flat(b.title || c.title || c.url, 140),
      url: c.url ?? '',
      about: flat(b.summary || c.description || b.note || c.text, 220),
      tags: (b.tags ?? []).map(t => t.name).slice(0, 8),
      saved: b.createdAt?.slice(0, 10),
    };
  }
  async saved(a) {
    if (a.read) {
      const b = await this.keep(`bookmarks/${encodeURIComponent(String(a.read).slice(0, 60))}?includeContent=true`),
        o = Shelf.one(b),
        text = un(
          String(b.content?.htmlContent ?? b.content?.text ?? '')
            .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
            .replace(/<[^>]+>/g, ' '),
        )
          .replace(/[ \t]+/g, ' ')
          .replace(/\s*\n\s*/g, '\n')
          .trim();
      return `${o.title}\n${o.url}\n${o.about}${b.note ? `\nTheir note: ${flat(b.note, 600)}` : ''}\nTags: ${o.tags.join(', ')}\n\n${text.slice(0, 14_000) || '(only the link was saved; open the page itself to read it)'}`;
    }
    const q = flat(a.search, 200),
      list = (
        await this.keep(q ? `bookmarks/search?q=${encodeURIComponent(q)}&limit=12` : 'bookmarks?limit=12')
      ).bookmarks.map(Shelf.one);
    if (!list.length) return 'Nothing saved fits that. Try other words, or a tag.';
    return list
      .map(
        o =>
          `- ${o.title} (${o.id}, saved ${o.saved})\n  ${o.url}${o.about ? `\n  ${o.about}` : ''}${o.tags.length ? `\n  ${o.tags.join(', ')}` : ''}`,
      )
      .join('\n');
  }

  /* ---------- pictures made to order, by the Codex the user is signed in to ---------- */
  async make(cwd, prompt, job = {}) {
    const from = Date.now(),
      { ok, out, err } = await sh(
        'codex',
        [
          'exec',
          '--skip-git-repo-check',
          '--ephemeral',
          '--ignore-user-config',
          '-s',
          'read-only',
          '-c',
          'model_reasoning_effort=low',
          '--json',
          `Make exactly one image with your image generation tool, then reply with only the path where it was saved. Do nothing else and open no files. What it should show:\n\n${prompt}`,
        ],
        { cwd, timeout: 180_000, job, shell: false },
      );
    const last =
        out
          .split('\n')
          .flatMap(l => {
            try {
              const m = JSON.parse(l);
              return m.item?.type === 'agent_message' ? [m.item.text] : [];
            } catch {
              return [];
            }
          })
          .at(-1) ?? '',
      root = path.join(process.env.CODEX_HOME || path.join(HOME, '.codex'), 'generated_images');
    let file = last.match(/(\/|[A-Z]:\\)[^\n"'`]*\.(png|jpe?g|webp)/i)?.[0];
    file = file && (await realpath(file).catch(() => null));
    if (file?.startsWith((await realpath(root).catch(() => root)) + path.sep)) return file;
    for (const d of await readdir(root).catch(() => [])) {
      const s = await stat(path.join(root, d)).catch(() => null);
      if (s?.isDirectory() && s.mtimeMs > from)
        for (const f of await readdir(path.join(root, d)))
          if (/\.(png|jpe?g|webp)$/i.test(f) && last.includes(f)) return path.join(root, d, f);
    }
    throw new Error(
      ok
        ? `No picture came back. ${flat(last, 200)}`
        : `The picture could not be made. ${flat(
            err
              .split('\n')
              .filter(l => !/WARN|Reading additional/.test(l))
              .pop(),
            200,
          )}`,
    );
  }
}
