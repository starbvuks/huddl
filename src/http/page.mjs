// The app's own files: the same for the user and for a guest.
import { readFile } from 'node:fs/promises';
import { picture } from '../art.mjs';
import { words } from '../platform.mjs';
import { FRAME_POLICY, replyTo } from './reply.mjs';

const PUBLIC = new URL('../../public/', import.meta.url),
  TYPES = { js: 'text/javascript', css: 'text/css', woff2: 'font/woff2' };
const ALWAYS_THE_SAME = 'max-age=31536000, immutable';
// Every script and style that lies in public/ is served. What `npm run build` puts in public/vendor/ is named one by one:
// some of it is for the server only.
const OWN = /^[\w-]+\.(js|css)$/,
  VENDOR = ['editor.js', 'visual.js', 'visual.css', 'term.js', 'term.css', 'inter.woff2'].map(f => `vendor/${f}`);

async function find(name) {
  const read = f => readFile(new URL(f, PUBLIC));
  if (!name) return { type: 'text/html', body: words((await read('index.html')).toString()) };
  if (VENDOR.includes(name)) return { type: typeOf(name), body: await read(name) };
  if (OWN.test(name)) return { type: typeOf(name), body: words((await read(name)).toString()) };
  if (name === 'frame')
    return { type: 'text/html', body: await read('frame.html'), headers: { 'content-security-policy': FRAME_POLICY } };
  if (name.startsWith('art/')) {
    const body = await picture(name.slice('art/'.length, -'.png'.length));
    return body && { type: '', body, headers: { 'content-type': 'image/png', 'cache-control': ALWAYS_THE_SAME } };
  }
  return null;
}
const typeOf = name => TYPES[name.split('.').at(-1)];

/** Serves the page, its scripts, styles and pictures. Answers false when the address is none of those. */
export async function page(_req, res, url) {
  const file = await find(url.pathname.slice(1)).catch(e => {
    if (e.code !== 'ENOENT') throw e;
  });
  if (!file) return false;
  replyTo(res).end(200, file.body, file.type, file.headers);
  return true;
}
