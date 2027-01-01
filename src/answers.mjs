// What an app answers, made fit for a model: pictures as pictures it can see, long texts in parts it can ask for one by one,
// and what is only pointed at with the way to open it.
import { readFile } from 'node:fs/promises';
import { kindOf } from './files.mjs';
import { redact } from './redact.mjs';

const TEXT = 20_000, // one part, about 5,000 tokens
  PICTURES = 8,
  HEAVY = 3.5e6, // bigger ones, and wider or higher ones, are refused by some models
  EDGE = 6000,
  FETCH = 4, // pictures an answer only points at, got at once
  KEEP = 24,
  KEEP_BYTES = 80e6,
  KEEP_MS = 2 * 60 * 60_000,
  EYES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
  INLINE = /data:image\/[\w.+-]+;base64,([A-Za-z0-9+/=]{200,})/g;
const text = s => ({ type: 'text', text: s }),
  size = n => (n > 999_999 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`),
  web = u => /^https?:/i.test(u);

/** Width and height from the first bytes, for the kinds every model takes. null: not to be seen there. */
export function edges(b) {
  try {
    const [type] = kindOf(b);
    if (type === 'image/png') return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    if (type === 'image/gif') return { w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
    if (type === 'image/webp') {
      const how = b.toString('latin1', 12, 16);
      if (how === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
      if (how === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
      const n = b.readUInt32LE(21);
      return { w: 1 + (n & 0x3fff), h: 1 + ((n >> 14) & 0x3fff) };
    }
    if (type === 'image/jpeg')
      for (let i = 2; i < b.length - 9; i += 2 + b.readUInt16BE(i + 2)) {
        while (b[i + 1] === 0xff) i++;
        const m = b[i + 1];
        if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m))
          return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
      }
  } catch {}
  return null;
}
/** The text in parts, each ending at the end of a line where there is one. */
export function parts(s, most = TEXT) {
  const out = [];
  while (s.length > most) {
    const line = s.lastIndexOf('\n', most),
      word = s.lastIndexOf(' ', most);
    let at = line > most / 2 ? line + 1 : word > most / 2 ? word + 1 : most;
    if (/[\uD800-\uDBFF]/.test(s[at - 1])) at--; // never through the middle of a letter
    out.push(s.slice(0, at));
    s = s.slice(at);
  }
  return [...out, s];
}

export class Answers {
  /** @param {{ files?: import('./files.mjs').Files | null }} [parts] */
  constructor({ files = null } = {}) {
    this.files = files;
    this.kept = new Map();
    this.count = 0;
  }
  /**
   * @param {string} thread where the answer goes. Its rest can be read only there.
   * @param {any} r what the app said
   * @param {{ app: string, read?: (uri: string) => Promise<any[]> }} from
   */
  async shape(thread, r, { app, read = async () => [] }) {
    const texts = [],
      pictures = [],
      order = []; // 't' and 'p', as they came
    let fetched = 0;
    const say = s => {
        if (!s) return;
        texts.push(s);
        order.push('t');
      },
      show = async (bytes, name, type) => {
        const got = await this.look(thread, bytes, name, type);
        if (got.type === 'text') return say(got.text);
        pictures.push(got);
        order.push('p');
      },
      take = async c => {
        if (c?.type === 'text') {
          let last = 0;
          const s = String(c.text ?? '');
          // Some put the picture into the text. As text it is thousands of tokens nobody can see.
          for (const m of s.matchAll(INLINE)) {
            say(s.slice(last, m.index));
            await show(Buffer.from(m[1], 'base64'), 'picture');
            last = m.index + m[0].length;
          }
          say(s.slice(last));
        } else if (c?.type === 'image' || c?.type === 'audio')
          await show(Buffer.from(String(c.data ?? ''), 'base64'), c.type === 'image' ? 'picture' : 'sound', c.mimeType);
        else if (c?.type === 'resource') {
          const x = c.resource ?? {};
          if (typeof x.text === 'string') say(`${x.uri ? `${x.uri}:\n` : ''}${x.text}`);
          else if (x.blob) await show(Buffer.from(String(x.blob), 'base64'), nameOf(x.uri), x.mimeType);
        } else if (c?.type === 'resource_link' && c.uri) {
          const about = [c.title || c.name, c.mimeType, c.size && size(c.size), c.description]
            .filter(Boolean)
            .join(', ');
          if (/^image\//.test(c.mimeType ?? '') && !web(c.uri) && fetched < FETCH) {
            fetched++;
            const l = await read(c.uri).catch(() => []);
            if (l.some(x => x.blob)) {
              say(`${about}:`);
              for (const x of l) await take({ type: 'resource', resource: x });
              return;
            }
          }
          say(`${about}: ${c.uri}${web(c.uri) ? '' : ` (open it with apps: app "${app}", read "${c.uri}")`}`);
        }
      };
    for (const c of r?.content ?? []) await take(c);
    if (!order.length && r?.structuredContent) say(JSON.stringify(r.structuredContent, null, 1));
    return { ...(r?.isError ? { isError: true } : {}), content: this.lay(thread, texts, pictures, order) };
  }
  /** What was behind an address. */
  opened(thread, contents, app) {
    return this.shape(thread, { content: (contents ?? []).map(resource => ({ type: 'resource', resource })) }, { app });
  }
  /** The first part, in the order it came. What is too much waits under a name. */
  lay(thread, texts, pictures, order) {
    const out = [],
      left = [];
    let room = TEXT,
      p = 0;
    for (const [i, o] of order.entries())
      if (o === 'p') {
        if (p < PICTURES) out.push(pictures[p]);
        p++;
      } else {
        const s = texts[order.slice(0, i).filter(x => x === 't').length];
        if (left.length) left.push(s);
        else if (s.length <= room) {
          out.push(text(s));
          room -= s.length;
        } else {
          const [first, ...rest] = room > TEXT / 4 ? parts(s, room) : ['', s];
          if (first) out.push(text(first));
          left.push(rest.join(''));
        }
      }
    const more = left.length ? parts(left.join('\n')) : [],
      seen = Math.ceil(Math.max(0, pictures.length - PICTURES) / PICTURES),
      all = Array.from({ length: Math.max(more.length, seen) }, (_, i) => [
        ...(more[i] ? [text(more[i])] : []),
        ...pictures.slice(PICTURES * (i + 1), PICTURES * (i + 2)),
      ]);
    if (!all.length) return out.length ? out : [text('(it answered with nothing)')];
    const id = (++this.count).toString(36) + Math.random().toString(36).slice(2, 5);
    this.kept.set(id, {
      thread,
      all,
      at: Date.now(),
      bytes: all.flat().reduce((n, c) => n + (c.data ?? c.text).length, 0),
    });
    this.tidy();
    const chars = more.reduce((n, s) => n + s.length, 0),
      pics = Math.max(0, pictures.length - PICTURES),
      what = [chars && `${chars.toLocaleString('en')} characters`, pics && `${pics} pictures`]
        .filter(Boolean)
        .join(' and ');
    return [
      ...out,
      text(
        `[There is more: ${what}, in ${all.length} part${all.length > 1 ? 's' : ''}. If you need it, call apps with more "${id}-1"${all.length > 1 ? `, then "${id}-2" and so on` : ''}. A narrower question to the app is often better.]`,
      ),
    ];
  }
  /** One more part of something long. */
  more(thread, which) {
    const [, id, n] = String(which).match(/^\W*([a-z0-9]+)-(\d+)\W*$/) ?? [],
      x = this.kept.get(id);
    this.tidy();
    if (!x || x.thread !== thread) throw new Error('That is not kept any more. Ask the app again.');
    const part = x.all[n - 1];
    if (!part) throw new Error(`It has ${x.all.length} parts: "${id}-1" to "${id}-${x.all.length}".`);
    x.at = Date.now();
    return {
      content: [
        ...part.map(c => (c.type === 'text' ? text(redact(c.text)) : c)),
        text(
          n < x.all.length
            ? `[Part ${n} of ${x.all.length}. The next is "${id}-${+n + 1}".]`
            : '[That was the last part.]',
        ),
      ],
    };
  }
  tidy() {
    const old = [...this.kept].sort((a, b) => a[1].at - b[1].at);
    let bytes = old.reduce((n, [, x]) => n + x.bytes, 0);
    for (const [i, [id, x]] of old.entries())
      if (Date.now() - x.at > KEEP_MS || old.length - i > KEEP || (bytes > KEEP_BYTES && i < old.length - 1)) {
        this.kept.delete(id);
        bytes -= x.bytes;
      }
  }
  /** A picture any model can see, or a line that says where the thing lies. */
  async look(thread, bytes, name, said = '') {
    if (!bytes.length) return text(`(an empty ${/^image/.test(said) ? 'picture' : 'file'})`);
    const [type] = kindOf(bytes);
    const at = edges(bytes);
    if (EYES.has(type) && bytes.length <= HEAVY && Math.max(at?.w ?? 0, at?.h ?? 0) <= EDGE)
      return { type: 'image', data: bytes.toString('base64'), mimeType: type };
    if (type === 'text/plain') return text(bytes.toString('utf8')); // SVG, and what was sent as bytes without need
    const f = await this.files?.add(thread, name, bytes).catch(() => null);
    if (!f)
      return text(`(a ${/^image/.test(type) ? 'picture' : 'file'} of ${size(bytes.length)} that cannot be shown)`);
    const { path } = this.files.load(thread, f);
    if (EYES.has(f.type) && f.size <= HEAVY && Math.max(f.w ?? 0, f.h ?? 0) <= EDGE)
      return { type: 'image', data: (await readFile(path)).toString('base64'), mimeType: f.type };
    return text(`(${said || f.type}, ${size(f.size)}, saved as ${path})`);
  }
}
const nameOf = uri => {
  try {
    return (
      decodeURIComponent(
        String(uri ?? '')
          .split(/[?#]/)[0]
          .split('/')
          .at(-1),
      ) || 'file'
    );
  } catch {
    return 'file';
  }
};
