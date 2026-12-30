// The user's own little profile: a name, and a picture or a mark with a colour. It is kept on this computer and is no account anywhere.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { kindOf } from './files.mjs';
import { TONES, isOwn, tone } from '../public/tones.js';
export const MARKS = ['initials', 'person', 'sun', 'moon', 'star', 'zap', 'globe', 'lightbulb'],
  PICTURE = /^[a-f0-9]{16}\.(png|jpg|webp)$/,
  MOST = 400_000;
const no = text => Object.assign(new Error(text), { code: 409 });
export const nameOf = s =>
  String(s ?? '')
    .replace(/[\u0000-\u001f\u007f<>`#@]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40)
    .trim();
// Only what is known goes in, whatever is sent.
export function clean(b, old = {}) {
  const me = { ...old };
  if ('name' in b) me.name = nameOf(b.name);
  if ('mark' in b) me.mark = MARKS.includes(b.mark) ? b.mark : undefined;
  if ('color' in b) me.color = b.color < TONES.length || isOwn(b.color) ? tone(b.color) : undefined;
  if (b.image === null) me.image = undefined;
  return Object.fromEntries(
    ['name', 'mark', 'color', 'image'].filter(k => me[k] !== undefined && me[k] !== '').map(k => [k, me[k]]),
  );
}
export class Me {
  constructor(data) {
    this.dir = path.join(data, 'me');
  }
  // The page has cut it square and made it small already; here it is only checked. The one before it goes.
  async put(bytes, old) {
    if (bytes.length > MOST) throw no('That picture is too large.');
    const [type, ext] = kindOf(bytes);
    if (!/^image\/(png|jpeg|webp)$/.test(type)) throw no('That is not a picture.');
    const id = `${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}.${ext}`;
    await mkdir(this.dir, { recursive: true });
    await writeFile(path.join(this.dir, id), bytes, { mode: 0o600 });
    if (old && old !== id) await this.drop(old);
    return id;
  }
  async drop(id) {
    if (PICTURE.test(id ?? '')) await rm(path.join(this.dir, id), { force: true });
  }
  async get(id) {
    if (!PICTURE.test(id)) return null;
    const b = await readFile(path.join(this.dir, id)).catch(() => null);
    return b && { b, type: kindOf(b)[0] };
  }
}
