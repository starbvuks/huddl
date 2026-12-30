// Pictures and files the user adds. Each is copied once into the room's own folder; the original is never touched.
import { mkdir, readFile, writeFile, stat, rm } from 'node:fs/promises';
import { readFileSync, existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
const run = promisify(execFile),
  LIMIT = 25e6,
  BIG = 3.5e6,
  EDGE = 2000,
  TEXT = 40_000;
export const ID = /^[a-f0-9]{12}\.[a-z0-9]{1,8}$/;
export function kindOf(b) {
  const a = b.subarray(0, 12).toString('latin1');
  if (a.startsWith('\x89PNG')) return ['image/png', 'png'];
  if (a.startsWith('\xff\xd8\xff')) return ['image/jpeg', 'jpg'];
  if (a.startsWith('GIF8')) return ['image/gif', 'gif'];
  if (a.startsWith('RIFF') && a.endsWith('WEBP')) return ['image/webp', 'webp'];
  if (
    /^ftyp(heic|heix|mif1|msf1|avif)/.test(a.slice(4)) ||
    a.startsWith('II*\0') ||
    a.startsWith('MM\0*') ||
    a.startsWith('BM')
  )
    return ['image/convert', 'img'];
  if (a.startsWith('%PDF')) return ['application/pdf', 'pdf'];
  if (!b.subarray(0, 8000).includes(0))
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(b);
      return ['text/plain', 'txt'];
    } catch {}
  return ['application/octet-stream', 'bin'];
}
export class Files {
  constructor(root) {
    this.root = path.join(root, 'attachments');
  }
  at(thread, id) {
    return path.join(this.root, thread, id);
  }
  async add(thread, name, bytes) {
    if (!bytes.length) throw new Error('That file is empty.');
    if (bytes.length > LIMIT) throw new Error('Files can be up to 25 MB.');
    let [type, ext] = kindOf(bytes);
    const key = crypto.randomUUID().replaceAll('-', '').slice(0, 12),
      own = path.extname(name).slice(1).toLowerCase();
    let id = `${key}.${type.startsWith('image') ? ext : /^[a-z0-9]{1,8}$/.test(own) ? own : ext}`,
      size = {};
    await mkdir(path.join(this.root, thread), { recursive: true });
    await writeFile(this.at(thread, id), bytes, { flush: true });
    if (type.startsWith('image')) {
      const measure = async f => {
        const [, w, h] =
          (await run('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', f])).stdout.match(
            /pixelWidth: (\d+)[\s\S]*pixelHeight: (\d+)/,
          ) ?? [];
        return w ? { w: +w, h: +h } : {};
      };
      try {
        size = await measure(this.at(thread, id)); // models refuse huge pictures, so those are made smaller; HEIC and the like become JPEG
        if (type === 'image/convert' || bytes.length > BIG || Math.max(size.w ?? 0, size.h ?? 0) > 6000) {
          const to = `${key}.jpg`,
            tmp = this.at(thread, `${key}-new.jpg`);
          await run('sips', [
            ...(Math.max(size.w, size.h) > EDGE ? ['-Z', String(EDGE)] : []),
            '-s',
            'format',
            'jpeg',
            '-s',
            'formatOptions',
            '85',
            this.at(thread, id),
            '--out',
            tmp,
          ]);
          await rm(this.at(thread, id));
          await writeFile(this.at(thread, to), await readFile(tmp), { flush: true });
          await rm(tmp);
          id = to;
          type = 'image/jpeg';
          size = await measure(this.at(thread, id));
        }
      } catch {
        if (type === 'image/convert') {
          await rm(this.at(thread, id), { force: true });
          throw new Error('That picture could not be opened.');
        }
      }
    }
    return {
      id,
      name:
        path
          .basename(name)
          .replace(/[\r\n"]/g, ' ')
          .slice(0, 120) || id,
      type,
      size: (await stat(this.at(thread, id))).size,
      ...size,
    };
  }
  async addPath(thread, p) {
    const s = await stat(p);
    if (!s.isFile()) throw new Error('That is a folder.');
    if (s.size > LIMIT) throw new Error('Files can be up to 25 MB.');
    return this.add(thread, path.basename(p), await readFile(p));
  }
  clean(thread, list) {
    return (Array.isArray(list) ? list : [])
      .slice(0, 10)
      .filter(f => ID.test(f?.id) && existsSync(this.at(thread, f.id)))
      .map(f => ({
        id: f.id,
        name: String(f.name ?? f.id)
          .replace(/[\r\n"]/g, ' ')
          .slice(0, 120),
        type: kindOf(readFileSync(this.at(thread, f.id)))[0],
        size: +f.size || 0,
        ...(Number.isInteger(f.w) && Number.isInteger(f.h) ? { w: f.w, h: f.h } : {}),
      }));
  }
  // What a model is given: a picture as a picture, text as text, anything else as a place to look.
  load(thread, f) {
    const p = this.at(thread, f.id);
    try {
      return { path: p, ...(f.type === 'text/plain' ? { text: readFileSync(p, 'utf8').slice(0, TEXT) } : {}) };
    } catch {
      return { path: p, gone: true };
    }
  }
}
