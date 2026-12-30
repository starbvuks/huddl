// How someone looks: a colour, and a small mark they drew or a picture they chose. Anything they send is rebuilt from a short list of shapes, so a mark can never carry a script, a link or a font.
import { execFile } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { NAMES, tone } from '../public/tones.js';
import { ID, kindOf } from './files.mjs';
import { WIN } from './platform.mjs';
const OWN = {
    path: ['d'],
    circle: ['cx', 'cy', 'r'],
    ellipse: ['cx', 'cy', 'rx', 'ry'],
    rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
    line: ['x1', 'y1', 'x2', 'y2'],
    polyline: ['points'],
    polygon: ['points'],
    g: [],
  },
  SHARED = [
    'stroke-width',
    'stroke-linecap',
    'stroke-linejoin',
    'opacity',
    'fill-rule',
    'fill-opacity',
    'stroke-opacity',
    'transform',
  ];
export function markOf(src) {
  const text = String(src).slice(0, 6000),
    out = [],
    open = [];
  let shapes = 0;
  for (const m of text.matchAll(/<(\/?)([a-z]+)\b([^>]*?)(\/?)>/gi)) {
    const tag = m[2].toLowerCase();
    if (!OWN[tag]) {
      if (tag === 'svg' || tag === 'title') continue;
      throw new Error(`A mark is only simple shapes, without ${tag}.`);
    }
    if (m[1]) {
      if (open.at(-1) === tag) {
        open.pop();
        out.push(`</${tag}>`);
      }
      continue;
    }
    const at = Object.fromEntries(
        [...m[3].matchAll(/([a-z][a-z0-9-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].map(a => [
          a[1].toLowerCase(),
          a[2] ?? a[3],
        ]),
      ),
      keep = [];
    for (const k of [...OWN[tag], ...SHARED])
      if (at[k] !== undefined && /^[\w\s.,()+-]{1,3000}$/.test(at[k]) && !/url|script/i.test(at[k]))
        keep.push(`${k}="${at[k].trim()}"`);
    for (const k of ['fill', 'stroke'])
      if (at[k] !== undefined) keep.push(`${k}="${/^none$/i.test(at[k].trim()) ? 'none' : 'currentColor'}"`);
    if (tag === 'g') {
      out.push(`<g ${keep.join(' ')}>`);
      open.push('g');
    } else {
      shapes++;
      out.push(`<${tag} ${keep.join(' ')}/>`);
    }
  }
  while (open.length) out.push(`</${open.pop()}>`);
  if (!shapes) throw new Error('Draw the mark with at least one shape.');
  if (shapes > 12) throw new Error('Keep it to a few shapes: it has to read at 18 pixels.');
  return out.join('');
}
const small = (from, to) =>
  new Promise((ok, no) =>
    execFile('sips', ['-Z', '320', '-s', 'format', 'jpeg', '-s', 'formatOptions', '88', from, '--out', to], e =>
      e ? no(e) : ok(),
    ),
  );
export const faces =
  ({ files, shelf, rooms, secret }) =>
  async (t, a) => {
    const p = {},
      top = rooms.top(t);
    if (a.color) {
      const word = String(a.color).trim().toLowerCase(),
        k = NAMES.findIndex(n => n.toLowerCase() === word);
      p.color = k < 0 ? tone(word) : k;
      if (p.color === undefined)
        throw new Error(`Pick one of these colours: ${NAMES.join(', ').toLowerCase()}. Or write one as "#rrggbb".`);
    }
    if (a.mark) {
      if (/^none$/i.test(a.mark)) p.mark = undefined;
      else Object.assign(p, { mark: markOf(a.mark), image: undefined });
    }
    if (a.image) {
      if (/^none$/i.test(a.image)) p.image = undefined;
      else {
        const id = String(a.image).split(/[\\/]/).pop();
        let from = ID.test(id) ? [t, top, ...rooms.family(t)].map(r => files.at(r.id, id)) : null,
          bytes = null;
        if (from) for (const f of from) if ((bytes ??= await readFile(f).catch(() => null))) break;
        if (!bytes) {
          if (!t.meta.files) throw new Error('Files on this Mac are turned off in this thread.');
          const f = await shelf.file(top.id, a.image, secret);
          bytes = await readFile(files.at(top.id, f.id));
        }
        if (!/^image\/(png|jpeg|webp|gif)$/.test(kindOf(bytes)[0])) throw new Error('That is not a picture.');
        let f = await files.add(top.id, 'face', bytes);
        if (!WIN)
          try {
            const to = `${files.at(top.id, f.id)}.s.jpg`;
            await small(files.at(top.id, f.id), to);
            const b = await readFile(to);
            await rm(to);
            f = await files.add(top.id, 'face', b);
          } catch {}
        Object.assign(p, { image: { id: f.id, at: top.id }, mark: undefined });
      }
    }
    return Object.keys(p).length ? p : null;
  };
