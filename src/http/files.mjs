// What was made or shared in a thread and can be opened from it: canvases, reports, attached files, and files of the project.
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { SEALED } from '../canvas.mjs';
import { docx } from '../docx.mjs';
import { ID, kindOf } from '../files.mjs';
import { gist } from '../gist.mjs';
import { FOREVER, replyTo, readBytes } from './reply.mjs';

const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
// What can be shown inside the page. Everything else opens in its own app.
const TEXT = 'text/plain; charset=utf-8',
  SHOWN = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    avif: 'image/avif',
    heic: 'image/heic',
    svg: 'image/svg+xml',
    bmp: 'image/bmp',
    mp4: 'video/mp4',
    m4v: 'video/mp4',
    mov: 'video/quicktime',
    webm: 'video/webm',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
    flac: 'audio/flac',
    ogg: 'audio/ogg',
    md: TEXT,
    txt: TEXT,
    csv: TEXT,
  };
const LONGEST_TEXT = 2e6;

/** `/api/threads/ID/canvas/SHEET[/REVISION[/s]]`: a page or a picture from the canvas. */
export async function canvasFile({ canvas, rooms }, t, [sheetId, rev, size], res, guest = false) {
  const { end, bytes } = replyTo(res),
    sheet = rooms.top(t).sheets.find(s => s.id === sheetId);
  if (!sheet || (guest && sheet.auto)) return end(404, 'Not found');
  if (rev) {
    const picture = await canvas.pic(t, sheet.id, +rev, size === 's').catch(() => null);
    return picture ? bytes(kindOf(picture)[0], picture) : end(404, 'Not found');
  }
  return end(200, await canvas.whole(t, sheet), 'text/html', {
    'content-security-policy': `sandbox allow-scripts; ${SEALED}; frame-ancestors 'self'`,
  });
}

/** `/api/threads/ID/reports/REPORT[.md|.docx|.pdf]`: a document as data for the page, or as a file to keep. */
export async function reportFile({ pdf }, t, [name], res) {
  const { end, json } = replyTo(res),
    [, id, kind] = (name ?? '').match(/^([a-f0-9]{8})(?:\.(md|docx|pdf))?$/) ?? [],
    report = t.reports.find(x => x.id === id);
  if (!report) return end(404, 'Not found');
  if (!kind) return json(report);
  const saved = { 'content-disposition': attachment(`${fileName(report.title)}.${kind}`) };
  if (kind === 'pdf') {
    let made;
    try {
      made = await pdf.of(report);
    } catch (e) {
      return end(409, e.message);
    }
    return res
      .writeHead(200, { 'content-type': 'application/pdf', 'cache-control': 'no-store', ...saved })
      .end(made.bytes);
  }
  if (kind === 'docx') {
    const about = t.meta.dm ? '' : t.meta.title;
    return end(200, docx({ ...report, by: report.name, about }), WORD, saved);
  }
  const laidOut = report.look?.layout && report.look.layout !== 'report'; // those carry their title in the text
  return end(200, laidOut ? `${report.text}\n` : `# ${report.title}\n\n${report.text}\n`, 'text/markdown', saved);
}
const fileName = title =>
  title
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/, '')
    .trim()
    .slice(0, 100) || 'Report';
const attachment = name =>
  `attachment; filename="${name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`;

/** `/api/threads/ID/files/FILE[/about]`: something that was attached, or in short what is in it. */
export async function attachedFile({ files }, t, [id, part], res) {
  const { end, bytes } = replyTo(res);
  if (!ID.test(id ?? '')) return end(404, 'Not found');
  const file = await readFile(files.at(t.id, id)).catch(() => null);
  if (!file) return end(404, 'Not found');
  if (part === 'about')
    return end(200, JSON.stringify(gist(id, file)), 'application/json', { 'cache-control': FOREVER });
  const [type] = kindOf(file);
  // Only plain pictures are ever shown inside the page.
  return /^image\/(png|jpeg|gif|webp)$/.test(type)
    ? bytes(type, file)
    : bytes('application/octet-stream', file, { 'content-disposition': 'attachment' });
}

/** `/api/threads/ID/made/FILE`: a file of the project itself, whole or the piece a player asks for. */
export async function madeFile({ made }, t, id, req, res) {
  const { end } = replyTo(res);
  if (/^\d+-\d+$/.test(id)) {
    const source = made.sourceOf(t, id);
    return source ? end(200, source, 'text/plain') : end(404, 'Not found');
  }
  const file = await made.file(t, id).catch(() => null);
  if (!file) return end(404, 'Not found');
  const type = SHOWN[path.extname(file).slice(1).toLowerCase()];
  if (!type) return end(415, 'Open it in its own app.');
  const { size, mtimeMs } = await stat(file),
    etag = `"${size.toString(36)}-${Math.round(mtimeMs).toString(36)}"`;
  // Shown before and still the same: it does not have to come again.
  if (!req.headers.range && req.headers['if-none-match'] === etag) return res.writeHead(304, { etag }).end();
  if (type.startsWith('text/') && size > LONGEST_TEXT) return end(413, 'Too long to show here.');
  const piece = pieceOf(req.headers.range, size);
  res.writeHead(piece ? 206 : 200, {
    'content-type': type,
    'content-length': piece ? piece.end - piece.start + 1 : size,
    'accept-ranges': 'bytes',
    ...(piece ? { 'content-range': `bytes ${piece.start}-${piece.end}/${size}` } : {}),
    etag,
    'cache-control': 'no-cache',
    'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  });
  return createReadStream(file, piece ?? {})
    .on('error', () => res.destroy())
    .pipe(res);
}
function pieceOf(range, size) {
  const [, from, to] = (range ?? '').match(/^bytes=(\d*)-(\d*)$/) ?? [];
  if (!from && !to) return null;
  const start = from ? +from : Math.max(0, size - to),
    end = from && to ? Math.min(+to, size - 1) : size - 1;
  return start <= end ? { start, end } : null;
}

/** A file somebody adds to what they write. It comes as it is, with its name in a header. */
export async function addFile({ files }, t, req) {
  const bytes = await readBytes(req, 26e6);
  if (!bytes) throw Object.assign(new Error('Files can be up to 25 MB.'), { code: 409 });
  return files.add(t.id, decodeURIComponent(String(req.headers['x-name'] ?? 'file')), bytes);
}
