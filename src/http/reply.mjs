// How everything Huddl serves is answered, and what the browser is told each kind of it may do.
import { words } from '../platform.mjs';

/** The page itself. Nothing a model draws in it can reach the internet: no remote images, scripts, requests or navigation. */
export const PAGE_POLICY = [
  "default-src 'none'",
  "media-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-src 'self' http://127.0.0.1:* http://localhost:*",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'", // the side chat is this same page in the panel
].join('; ');
/** One page a model made, shown inside the chat (public/frame.html). */
export const FRAME_POLICY = [
  'sandbox allow-scripts',
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  'img-src data: blob:',
  'font-src data:',
  'media-src data: blob:',
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');
/** Files somebody shared: they are shown or saved, and can do nothing. */
export const FILE_POLICY = "default-src 'none'; sandbox";

export const FOREVER = 'private, max-age=31536000, immutable';

/**
 * @typedef {object} Reply
 * @property {(code: number, body?: string | Buffer, type?: string, headers?: Record<string, string>) => any} end
 * @property {(value: any, code?: number) => any} json
 * @property {(type: string, bytes: Buffer, headers?: Record<string, string>) => any} bytes
 */

/**
 * @param {import('node:http').ServerResponse} res
 * @returns {Reply}
 */
export function replyTo(res) {
  const end = (code, body = '', type = 'text/plain', headers = {}) =>
    res
      .writeHead(code, {
        'content-type': `${type}; charset=utf-8`,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'content-security-policy': PAGE_POLICY,
        'referrer-policy': 'no-referrer',
        ...headers,
      })
      .end(code >= 400 && type === 'text/plain' ? words(String(body)) : body);
  return {
    end,
    json: (value, code = 200) => end(code, JSON.stringify(value), 'application/json'),
    bytes: (type, bytes, headers = {}) =>
      res
        .writeHead(200, {
          'content-type': type,
          'cache-control': FOREVER,
          'x-content-type-options': 'nosniff',
          'content-security-policy': FILE_POLICY,
          ...headers,
        })
        .end(bytes),
  };
}

/** What came with a request, as text. `null` when it is longer than `most` letters. */
export async function readText(req, most) {
  req.setEncoding('utf8'); // a letter can arrive in two pieces
  let text = '';
  for await (const piece of req) {
    text += piece;
    if (text.length > most) return null;
  }
  return text;
}
/** What came with a request, as bytes. `null` when there are more than `most`. */
export async function readBytes(req, most) {
  const pieces = [];
  let size = 0;
  for await (const piece of req) {
    size += piece.length;
    if (size > most) return null;
    pieces.push(piece);
  }
  return Buffer.concat(pieces);
}
