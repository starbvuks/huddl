// What an attached file is and how it begins, so its card says more than a name. Read from the file itself, never made up, and only its first part.
import path from 'node:path';
import { kindOf } from './files.mjs';
const KIND = {
  html: 'Web page',
  htm: 'Web page',
  md: 'Notes',
  markdown: 'Notes',
  txt: 'Text',
  csv: 'Table',
  tsv: 'Table',
  json: 'JSON',
  pdf: 'PDF',
  js: 'JavaScript',
  mjs: 'JavaScript',
  jsx: 'JavaScript',
  ts: 'TypeScript',
  tsx: 'TypeScript',
  css: 'Styles',
  py: 'Python',
  swift: 'Swift',
  rs: 'Rust',
  go: 'Go',
  sh: 'Shell script',
  sql: 'SQL',
  yml: 'YAML',
  yaml: 'YAML',
  toml: 'TOML',
  xml: 'XML',
  svg: 'Drawing',
  diff: 'Changes',
  patch: 'Changes',
  log: 'Log',
  docx: 'Word document',
  xlsx: 'Spreadsheet',
  pptx: 'Slides',
  zip: 'Archive',
  mp4: 'Video',
  mov: 'Video',
  mp3: 'Audio',
  wav: 'Audio',
};
const flat = s => s.replace(/\s+/g, ' ').trim(),
  cut = (s, n) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s),
  SIGNS = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'" };
const words = h =>
  flat(
    h
      .replace(/<(script|style|svg|template|head|noscript)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]*>?/g, ' ')
      .replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (_, k) => SIGNS[k]),
  );
const plain = s =>
  flat(
    s
      .replace(/^\s*(?:#{1,6}|>|[-*+]|\d+[.)])\s+/, '')
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/[*`]|__/g, '')
      .replace(/\|/g, ' '),
  );
export function gist(id, bytes) {
  const ext = path.extname(id).slice(1).toLowerCase(),
    out = { kind: KIND[ext] ?? (ext ? ext.toUpperCase() : 'File') };
  if (kindOf(bytes)[0] !== 'text/plain') return out;
  const text = bytes.toString('utf8', 0, 200_000),
    rows = text.split(/\r?\n/),
    full = rows.filter(l => l.trim());
  if (/^html?$/.test(ext)) {
    const title =
        words(text.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '') ||
        words(text.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? ''),
      say = flat(text.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)/i)?.[1] ?? '') || words(text);
    return {
      ...out,
      ...(title ? { title: cut(title, 120) } : {}),
      ...(say && say !== title ? { say: cut(say, 220) } : {}),
    };
  }
  if (/^(md|markdown)$/.test(ext)) {
    const h = full[0]?.match(/^#{1,3}\s+(.+)$/),
      say = full
        .slice(h ? 1 : 0)
        .filter(l => !/^\s*(```|---+|\|?[\s:|-]+\|?)\s*$/.test(l))
        .slice(0, 6)
        .map(plain)
        .join(' ');
    return { ...out, ...(h ? { title: cut(plain(h[1]), 120) } : {}), ...(say ? { say: cut(say, 220) } : {}) };
  }
  const all = bytes.length > 200_000 ? 0 : full.length;
  if (/^[ct]sv$/.test(ext))
    return {
      ...out,
      ...(all > 1 ? { count: `${all - 1} ${all === 2 ? 'row' : 'rows'}` } : {}),
      ...(full[0]
        ? {
            say: cut(
              full[0]
                .split(ext === 'tsv' ? '\t' : /[,;](?=(?:[^"]*"[^"]*")*[^"]*$)/)
                .map(c => c.trim().replace(/^"|"$/g, ''))
                .filter(Boolean)
                .join(', '),
              220,
            ),
          }
        : {}),
    };
  if (/^(txt|log)$/.test(ext) || !ext)
    return { ...out, ...(full.length ? { say: cut(flat(full.slice(0, 5).join(' ')), 220) } : {}) };
  return {
    ...out,
    ...(all ? { count: `${rows.at(-1) === '' ? rows.length - 1 : rows.length} lines` } : {}),
    ...(full.length
      ? {
          code: full
            .slice(0, 3)
            .map(l => cut(l, 120))
            .join('\n'),
        }
      : {}),
  };
}
