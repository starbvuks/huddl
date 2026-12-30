// The way into an app that runs on this Mac, for the preview: it is shown through a port of its own, which hands everything on and puts a small helper (public/preview-inside.js) into its pages. The helper tells the preview about errors, requests and elements.
// Only the servers of the thread's own project are shown like this, never Huddl. The page stays on another origin than Huddl, so it cannot reach Huddl's API, and no other site may use the way in.
import http from 'node:http';
import net from 'node:net';
import { readFileSync } from 'node:fs';
import { brotliDecompressSync, gunzipSync, inflateSync } from 'node:zlib';

const HOME = '127.0.0.1',
  OWN = '/.huddl/',
  IDLE = 10 * 60_000,
  HEAD = 64_000;
const helper = () => readFileSync(new URL('../public/preview-inside.js', import.meta.url), 'utf8');
/** The answer to a request for the helper itself, wherever a page is shown. */
export const isHelper = url => url === `${OWN}inside.js`;
export const giveHelper = res =>
  res
    .writeHead(200, {
      'content-type': 'text/javascript; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    })
    .end(helper());
/** A page with the helper as the first thing that runs in it. */
export const withHelper = (html, nonce = '') => {
  const tag = `<script src="${OWN}inside.js"${nonce ? ` nonce="${nonce}"` : ''}></script>`,
    at = html.match(/<head(\s[^>]*)?>/i) ?? html.match(/<html(\s[^>]*)?>/i) ?? html.match(/<!doctype[^>]*>/i);
  return at ? html.slice(0, at.index + at[0].length) + tag + html.slice(at.index + at[0].length) : tag + html;
};
/** What a page allows itself, with room for the helper and for being shown in a frame. Everything else in it stays. */
export function roomFor(policy, origin) {
  const nonce = policy.match(/'nonce-([\w+/=-]+)'/)?.[1] ?? '',
    parts = policy
      .split(';')
      .map(p => p.trim())
      .filter(p => p && !/^(frame-ancestors|upgrade-insecure-requests|report-uri|report-to)\b/i.test(p)),
    base = parts.find(p => /^default-src\b/i.test(p)),
    own = `${origin}${OWN}`;
  let i = parts.findIndex(p => /^script-src(-elem)?\b/i.test(p));
  if (i < 0 && base) i = parts.push(base.replace(/^default-src/i, 'script-src')) - 1;
  if (i >= 0 && !nonce) parts[i] = `${parts[i].replace(/\s'none'/i, '')} ${own}`;
  return { policy: parts.join('; '), nonce };
}
const unpack = (b, how) =>
  how === 'gzip' ? gunzipSync(b) : how === 'br' ? brotliDecompressSync(b) : how === 'deflate' ? inflateSync(b) : b;
// Hop by hop: these are between two neighbours and are never handed on.
const HOP = /^(connection|keep-alive|proxy-.*|te|trailer|transfer-encoding|upgrade)$/i;

export class Mirrors {
  /** `ports`: the ones Huddl answers on, to which its own are added. `may(port, dirs)`: whether a page may talk to another server on this Mac. */
  constructor({ ports = [], may = () => false, idle = IDLE } = {}) {
    Object.assign(this, { ports, may, idle });
    this.on = new Map(); // port of the app: how it is shown
  }
  /** The address an app is shown under. `host` is where it answers: 127.0.0.1, or localhost for one that only listens on ::1. `dirs`: the folders of its project. */
  async to(port, host = HOME, dirs = []) {
    if (this.ports.includes(port)) return '';
    const had = this.on.get(port);
    if (had) {
      had.seen = Date.now();
      had.host = host;
      had.dirs = dirs;
      return had.ready;
    }
    const m = { port, host, dirs, seen: Date.now(), live: new Set() };
    this.on.set(port, m);
    m.server = http.createServer((q, r) => this.pass(m, q, r));
    m.server.on('upgrade', (q, s, head) => this.join(m, q, s, head));
    m.server.on('connection', s => {
      m.live.add(s);
      s.on('close', () => m.live.delete(s));
    });
    m.server.unref();
    m.ready = this.open(m).catch(() => {
      this.on.delete(port);
      return '';
    });
    this.watch();
    return m.ready;
  }
  // The same port every time, so what the app remembers in the browser is still there tomorrow.
  async open(m) {
    const first = m.port + 10_000 <= 65_000 ? m.port + 10_000 : m.port - 10_000;
    for (let i = 0; i < 20; i++) {
      const p = first + i;
      if (this.ports.includes(p)) continue;
      const ok = await new Promise((yes, no) => {
        m.server.once('error', e => (e.code === 'EADDRINUSE' ? yes(false) : no(e)));
        m.server.listen(p, HOME, () => yes(true));
      });
      if (!ok) continue;
      m.at = p;
      m.origin = `http://${HOME}:${p}`;
      this.ports.push(p);
      return m.origin;
    }
    throw new Error('No free port');
  }
  // Nobody looks at it any more: the port is given back.
  watch() {
    this.timer ??= setInterval(() => {
      for (const m of this.on.values()) if (!m.live.size && Date.now() - m.seen > this.idle) this.close(m);
      if (!this.on.size) {
        clearInterval(this.timer);
        this.timer = null;
      }
    }, 60_000).unref();
  }
  /** The app behind an address that is shown here. */
  behind(url) {
    const u = new URL(url),
      m = [...this.on.values()].find(m => m.origin === u.origin);
    return m ? `http://${m.host}:${m.port}${u.pathname}${u.search}${u.hash}` : url;
  }
  close(m) {
    this.on.delete(m.port);
    m.server.close();
    for (const s of m.live) s.destroy();
  }
  stop() {
    for (const m of [...this.on.values()]) this.close(m);
    clearInterval(this.timer);
    this.timer = null;
  }
  // Only the page itself and the preview that frames it. A site in the user's browser gets nothing here, as it would get nothing from the app.
  mine(m, q) {
    const { host, origin } = q.headers,
      site = q.headers['sec-fetch-site'];
    return host === `${HOME}:${m.at}` && (!origin || origin === m.origin) && site !== 'cross-site';
  }
  // Where a request goes. A page may also talk to the other servers of the project, under an address of its own here, so that they see it as the app they know.
  async goal(m, q) {
    const [, port, rest] = q.url.match(/^\/\.huddl\/to\/(\d{2,5})(\/.*)?$/) ?? [];
    if (!port) return q.url.startsWith(OWN) ? null : { port: m.port, host: m.host, path: q.url };
    if (this.ports.includes(+port) || !(await this.may(+port, m.dirs))) return null;
    return { port: +port, host: HOME, path: rest || '/', other: true };
  }
  headers(m, q, to) {
    const out = {},
      app = `http://${m.host}:${m.port}`;
    for (const [k, v] of Object.entries(q.headers)) if (!HOP.test(k)) out[k] = v;
    out.host = `${to.host}:${to.port}`;
    if (out.origin) out.origin = app;
    if (out.referer) out.referer = String(out.referer).replace(m.origin, app);
    if (to.other && out['sec-fetch-site']) out['sec-fetch-site'] = 'same-site';
    if (/document|iframe/.test(q.headers['sec-fetch-dest'] ?? '')) out['accept-encoding'] = 'identity';
    return out;
  }
  async pass(m, q, r) {
    m.seen = Date.now();
    const no = (code, text) => {
      if (!r.headersSent) r.writeHead(code, { 'content-type': 'text/plain; charset=utf-8' });
      r.end(text);
    };
    if (!this.mine(m, q)) return no(403, 'Forbidden');
    if (isHelper(q.url)) return giveHelper(r);
    const to = await this.goal(m, q);
    if (!to) return no(404, 'Not found');
    const up = http.request(
      { host: to.host, port: to.port, path: to.path, method: q.method, headers: this.headers(m, q, to) },
      a => this.answer(m, q, r, a, to),
    );
    up.on('error', () => no(502, 'The app does not answer.'));
    r.on('close', () => up.destroy());
    q.pipe(up);
  }
  answer(m, q, r, a, to) {
    const out = {},
      app = new RegExp(`^http://(localhost|127\\.0\\.0\\.1|\\[::1\\]):${m.port}(?=/|$)`, 'i');
    for (const [k, v] of Object.entries(a.headers)) if (!HOP.test(k)) out[k] = v;
    delete out['x-frame-options'];
    delete out['strict-transport-security'];
    delete out['cross-origin-opener-policy'];
    if (out.location) out.location = String(out.location).replace(app, m.origin);
    if (out['access-control-allow-origin'] && out['access-control-allow-origin'] !== '*')
      out['access-control-allow-origin'] = m.origin;
    if (out['set-cookie'])
      out['set-cookie'] = out['set-cookie'].map(c =>
        c
          .replace(/;\s*domain=[^;]*/i, '')
          .replace(/;\s*secure\b/i, '')
          .replace(/;\s*samesite=none/i, ''),
      );
    let nonce = '';
    const policy = out['content-security-policy'];
    if (policy) {
      const all = [policy].flat().map(p => roomFor(String(p), m.origin));
      nonce = all.find(p => p.nonce)?.nonce ?? '';
      out['content-security-policy'] = all.map(p => p.policy);
    }
    const page =
      !to.other &&
      /text\/html/i.test(String(a.headers['content-type'] ?? '')) &&
      q.method === 'GET' &&
      !/^(empty|image|script|style)$/.test(q.headers['sec-fetch-dest'] ?? '') &&
      ![204, 304].includes(a.statusCode);
    a.on('error', () => r.destroy());
    if (!page) {
      r.writeHead(a.statusCode, out);
      return a.pipe(r);
    }
    delete out['content-length'];
    delete out['content-encoding'];
    const how = a.headers['content-encoding'];
    r.writeHead(a.statusCode, out);
    // A page that comes in pieces goes on in pieces, once its head is there.
    let head = Buffer.alloc(0),
      done = false;
    const put = b => {
      done = true;
      r.write(Buffer.from(withHelper(b.toString('latin1'), nonce), 'latin1'));
      head = null;
    };
    a.on('data', b => {
      if (done) {
        if (!r.write(b)) {
          a.pause();
          r.once('drain', () => a.resume());
        }
        return;
      }
      head = Buffer.concat([head, b]);
      if (!how && (/<head(\s[^>]*)?>/i.test(head.toString('latin1')) || head.length > HEAD)) put(head);
    });
    a.on('end', () => {
      if (!done)
        try {
          put(unpack(head, how));
        } catch {
          r.write('This page could not be read.');
        }
      r.end();
    });
  }
  // What stays open, for reloading while the app is being changed, is one tube from end to end.
  async join(m, q, s, head) {
    s.on('error', () => s.destroy());
    const to = this.mine(m, q) && q.headers.origin === m.origin ? await this.goal(m, q) : null;
    if (!to) return s.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    const up = net.connect(to.port, to.host === 'localhost' ? '::1' : to.host, () => {
      const h = { ...this.headers(m, q, to), connection: 'Upgrade', upgrade: q.headers.upgrade };
      up.write(
        `GET ${to.path} HTTP/1.1\r\n${Object.entries(h)
          .map(([k, v]) => `${k}: ${v}`)
          .join('\r\n')}\r\n\r\n`,
      );
      if (head.length) up.write(head);
      up.pipe(s).pipe(up);
    });
    up.on('error', () => s.destroy());
    s.on('close', () => up.destroy());
    up.on('close', () => s.destroy());
  }
}
