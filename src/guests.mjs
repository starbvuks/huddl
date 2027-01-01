// Somebody else in one of the user's threads. They come in through a door of their own: another listener, only on the Mac's Tailscale address,
// that opens with a private link, shows exactly one thread, and knows a short list of things to do. Everything not on that list does not exist there.
// The user's own page and its address stay closed to everyone but this Mac.
import http from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { chmod, readFile, writeFile } from 'node:fs/promises';
import { fresh, line } from './lines.mjs';
import { forGuest } from './pins.mjs';
import { swap } from './platform.mjs';

const pick = (o, keys) => Object.fromEntries(keys.filter(k => o?.[k] !== undefined).map(k => [k, o[k]]));
const MSG = [
  'n',
  'from',
  'text',
  'at',
  'round',
  'name',
  'model',
  'provider',
  'links',
  'added',
  'files',
  'takes',
  'to',
  'cut',
  'reply',
  'about',
  'reports',
  'who',
];
const SEAT = ['id', 'name', 'provider', 'model', 'effort', 'fast', 'soul', 'color', 'mark', 'image', 'muted'];
const THREAD = ['id', 'title', 'at', 'count', 'busy', 'rest', 'stopped', 'cards'];
const message = m => pick(m, MSG),
  seat = s => pick(s, SEAT);
const live = v => ({
  ...pick(v, ['id', 'state', 'live', 'round', 'since']),
  error: v.error ? 'Something went wrong. It can be tried again.' : null,
  opened: [],
});
const sheet = ({ html, by, ...s }) =>
  pick(s, ['id', 'title', 'name', 'seat', 'rev', 'at', 'last', 'w', 'h', 'x', 'y', 'made', 'notes', 'gone']);
const report = ({ text, ...r }) => r;
export const summary = s => ({
  ...pick(s, THREAD),
  pinned: false,
  archived: false,
  side: null,
  dm: null,
  room: null,
  folder: '',
  asks: 0,
  reports: (s.reports ?? []).map(report),
  seats: (s.seats ?? []).map(seat),
});
// What a guest is told about the thread. Whatever is not named here stays with the user: what was opened, run and allowed, folders, jobs, rooms and private chats.
export const detail = (d, g) => ({
  ...summary(d),
  mode: d.mode,
  depth: d.depth,
  files: false,
  web: false,
  hands: false,
  access: 'look',
  rooms: false,
  trust: {},
  memory: false,
  voices: d.voices,
  jobs: [],
  acts: [],
  trace: [],
  pins: forGuest(d.pins),
  guest: pick(g, ['name', 'me']),
  sheets: (d.sheets ?? []).filter(s => !s.gone && !s.auto).map(sheet),
  skipped: d.skipped ?? [],
  messages: d.messages.filter(m => !m.brought).map(message), // what the user did elsewhere stays with them
  board: d.board,
  reactions: d.reactions,
  digest: d.digest,
  live: d.live.map(live),
});
const EVENT = {
  message: d => ({ message: message(d.message) }),
  seat: d => live(d),
  thread: d => ({ summary: summary(d.summary), mode: d.mode, depth: d.depth }),
  sheet: d => ({ sheet: sheet(d.sheet) }),
  report: d => ({ report: report(d.report), ...(d.look ? { look: true } : {}) }),
  board: d => d,
  reaction: d => d,
  digest: d => pick(d, ['digest']),
  skip: d => pick(d, ['ns']),
  takes: d => pick(d, ['n', 'takes']),
  reload: () => ({}),
  pins: d => ({ pins: forGuest(d.pins) }),
};
const hash = s => createHash('sha256').update(s).digest(),
  same = (a, b) => timingSafeEqual(hash(a), hash(b));
const SENDS = 30,
  TRIES = 20,
  MINUTE = 60_000,
  CARGO = 60,
  FILES = 20,
  WEIGHT = 500e6; // messages, other things and files a minute, wrong links a minute, and all their files together
// Tailscale gives every computer an address in 100.64.0.0/10.
export const address = (nets = networkInterfaces()) =>
  Object.values(nets)
    .flat()
    .find(n => n?.family === 'IPv4' && !n.internal && /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(n.address))
    ?.address ?? null;

export class Guests {
  // page(req, res, url): the app's own files. serve: { get(t, parts, url, req, res), upload(t, req), say(t, body, who), stop, more, react, comment }.
  constructor({ file, port, threads, page, serve, where = address, tell = () => {}, headers = {} }) {
    this.file = file;
    this.port = port;
    this.threads = threads;
    this.page = page;
    this.serve = serve;
    this.where = where;
    this.tell = tell;
    this.headers = headers;
    this.all = {};
    this.clients = new Set();
    this.counts = new Map();
    this.at = null;
    this.problem = null;
  }
  async load() {
    try {
      this.all = JSON.parse(await readFile(this.file, 'utf8'));
    } catch (e) {
      if (e.code !== 'ENOENT') console.error('Could not read who was invited:', e.message);
    }
    await this.open();
    this.watch = setInterval(() => {
      for (const c of this.clients) c.res.write(': ping\n\n');
      this.open().catch(() => {});
    }, 20_000);
    this.watch.unref();
  }
  // One at a time: people come and go while it is being written.
  save() {
    return (this.saving = (this.saving ?? Promise.resolve())
      .catch(() => {})
      .then(async () => {
        const tmp = `${this.file}.new`;
        await writeFile(tmp, JSON.stringify(this.all, null, 1), { mode: 0o600 });
        await chmod(tmp, 0o600).catch(() => {});
        await swap(tmp, this.file);
      }));
  }
  link(id) {
    const g = this.all[id];
    return g && this.at ? `http://${this.at}:${this.port}/join/${g.key}` : null;
  }
  view(id) {
    const g = this.all[id];
    return {
      ...(g ? pick(g, ['name', 'me', 'since', 'seen']) : {}),
      on: !!g,
      link: this.link(id),
      here: [...this.clients].some(c => c.thread === id),
      reach: !!this.where(),
      problem: this.problem,
    };
  }
  // name: what everyone calls the guest. me: what the guest sees the user as.
  async invite(id, { name, me }) {
    const old = this.all[id],
      clean = (s, or) =>
        String(s ?? '')
          .replace(/[\u0000-\u001f<>`#@]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 40) || or;
    this.all[id] = {
      key: old?.key ?? randomBytes(24).toString('base64url'),
      name: clean(name, 'Guest'),
      me: clean(me, 'Host'),
      since: old?.since ?? new Date().toISOString(),
      ...(old?.seen ? { seen: old.seen } : {}),
    };
    await this.save();
    await this.open();
    return this.all[id];
  }
  // A new link makes the old one, and everyone who came in with it, stop working at once.
  async renew(id) {
    if (!this.all[id]) return;
    this.all[id].key = randomBytes(24).toString('base64url');
    this.out(id);
    await this.save();
  }
  async end(id) {
    delete this.all[id];
    this.out(id);
    await this.save();
    await this.open();
  }
  out(id) {
    for (const c of [...this.clients])
      if (c.thread === id) {
        c.res.end();
        this.clients.delete(c);
      }
  }
  // The door is only there while somebody is invited and Tailscale is on.
  async open() {
    const want = Object.keys(this.all).some(id => this.threads.has(id)) ? this.where() : null;
    if (want === this.at && (!want || this.server?.listening)) return;
    const was = this.server;
    this.server = null;
    this.at = null;
    if (was) {
      for (const c of this.clients) c.res.end();
      this.clients.clear();
      was.closeAllConnections();
      await new Promise(r => was.close(r));
    }
    if (!want) {
      this.problem = null;
      return this.tell();
    }
    const s = http.createServer((req, res) =>
      this.hear(req, res).catch(e => {
        if (!res.headersSent)
          this.say(res, e.code === 409 ? 409 : 500, e.code === 409 ? e.message : 'Something went wrong.');
        else res.destroy();
      }),
    );
    s.headersTimeout = 10_000;
    s.requestTimeout = 120_000;
    s.maxConnections = 100;
    await new Promise(done => {
      s.once('error', e => {
        this.problem = e.code === 'EADDRINUSE' ? `Another program is using port ${this.port}.` : e.message;
        done();
      });
      s.listen(this.port, want, () => {
        this.server = s;
        this.at = want;
        this.port ||= s.address().port;
        this.problem = null;
        done();
      });
    });
    this.tell();
  }
  close() {
    clearInterval(this.watch);
    for (const c of this.clients) c.res.end();
    this.server?.closeAllConnections();
    this.server?.close();
  }
  say(res, code, body = '', type = 'text/plain', extra = {}) {
    res
      .writeHead(code, {
        'content-type': `${type}; charset=utf-8`,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
        ...this.headers,
        ...extra,
      })
      .end(body);
  }
  // Too many of one kind of thing in a minute.
  much(who, max) {
    const now = Date.now(),
      k = this.counts.get(who);
    if (!k || now - k.at > MINUTE) {
      if (this.counts.size > 2000) this.counts.clear();
      this.counts.set(who, { at: now, n: 1 });
      return false;
    }
    return ++k.n > max;
  }
  who(key) {
    let id = null;
    for (const [k, g] of Object.entries(this.all)) if (same(g.key, key) && this.threads.has(k)) id = k;
    return id;
  }
  // What happens in the thread, as far as the guest may see it.
  pass(type, data) {
    if (!this.clients.size || !EVENT[type] || !this.all[data.thread] || data.sheet?.auto) return; // what filled in by itself comes off this Mac and stays with the user
    if (data.message?.brought) return;
    if (type === 'seat') {
      this.soon ??= new Map();
      this.soon.set(`${data.thread} ${data.id}`, data);
      this.beat ??= setTimeout(() => this.flush(), 60);
      return;
    } // words arrive many times a second
    this.flush();
    this.write(type, data);
  }
  flush() {
    clearTimeout(this.beat);
    this.beat = null;
    const l = this.soon;
    this.soon = null;
    for (const d of l?.values() ?? []) this.write('seat', d);
  }
  write(type, data) {
    const d = { ...EVENT[type](data), thread: data.thread };
    let text;
    for (const c of this.clients)
      if (c.thread === data.thread) {
        if (type === 'seat' && c.said) c.res.write(line(type, fresh(c.said, d)));
        else c.res.write((text ??= line(type, d)));
      }
  }
  async hear(req, res) {
    const from = req.socket.remoteAddress,
      host = `${this.at}:${this.port}`;
    if (req.headers.host !== host) return this.say(res, 403, 'Forbidden');
    const url = new URL(req.url, `http://${host}`),
      parts = url.pathname.split('/').filter(Boolean),
      join = parts[0] === 'join';
    const key = join
        ? (parts[1] ?? '')
        : ((req.headers.cookie ?? '')
            .split(/;\s*/)
            .find(c => c.startsWith('huddl='))
            ?.slice(6) ?? ''),
      id = key.length === 32 ? this.who(key) : null;
    if (!id) {
      if (this.much(`key ${from}`, TRIES)) return this.say(res, 429, 'Too many tries. Wait a minute.');
      return this.say(res, 403, CLOSED, 'text/html');
    }
    if (join)
      return req.method === 'GET'
        ? this.say(res, 303, '', 'text/plain', {
            location: '/',
            'set-cookie': `huddl=${key}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000`,
          })
        : this.say(res, 404);
    const t = this.threads.get(id),
      g = this.all[id],
      json = v => this.say(res, 200, JSON.stringify(v), 'application/json'),
      at = parts[0] === 'api' && parts[1] === 'threads' && parts[2] === id ? (parts[3] ?? '') : null;
    if (req.method === 'GET') {
      if (await this.page(req, res, url)) return;
      if (url.pathname === '/events') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
        res.write('event: hello\ndata: {}\n\n');
        const c = { res, thread: id, said: url.searchParams.has('parts') ? new Map() : null };
        this.clients.add(c);
        g.seen = new Date().toISOString();
        this.save().catch(() => {});
        this.tell();
        return req.on('close', () => {
          this.clients.delete(c);
          this.tell();
        });
      }
      if (url.pathname === '/api/state')
        return json({
          setup: false,
          guest: pick(g, ['name', 'me']),
          threads: [summary(t.summary())],
          sides: [],
          settings: { lineup: [] },
          catalog: this.serve.names?.(t) ?? null,
          usage: {},
        });
      if (at === '') return json(detail(t.detail(), g));
      if (at === 'made') {
        const d = await this.serve.made(t, parts[4]);
        return d === undefined
          ? this.say(res, 404, 'Not found')
          : typeof d === 'string'
            ? this.say(res, 200, d)
            : json(d);
      }
      if (['files', 'reports', 'canvas'].includes(at)) return this.serve.get(t, parts, url, req, res);
      return this.say(res, 404, 'Not found');
    }
    if (req.method !== 'POST' || at === null || req.headers.origin !== `http://${host}`)
      return this.say(res, 404, 'Not found');
    if (this.much(`do ${id}`, at === 'say' ? SENDS : CARGO))
      return this.say(res, 429, 'That is a lot at once. Wait a minute.');
    if (at === 'upload' && req.headers['content-type'] === 'application/x-room-file') {
      if (this.much(`file ${id}`, FILES)) return this.say(res, 429, 'That is a lot of files at once. Wait a minute.');
      if ((g.weight ?? 0) + (+req.headers['content-length'] || 0) > WEIGHT)
        return this.say(res, 409, 'There is no room for more files in this thread.');
      const f = await this.serve.upload(t, req);
      g.weight = (g.weight ?? 0) + (f?.size ?? 0);
      this.save().catch(() => {});
      return json(f);
    }
    if (req.headers['content-type'] !== 'application/json') return this.say(res, 403, 'Forbidden');
    let raw = '';
    for await (const c of req) {
      raw += c;
      if (raw.length > 100_000) return this.say(res, 413, 'That is too long.');
    }
    let b;
    try {
      b = JSON.parse(raw || '{}');
    } catch {
      return this.say(res, 400, 'Bad request');
    }
    if (at === 'say') {
      const wrong = this.serve.say(t, b, g.name);
      return wrong ? this.say(res, 400, wrong) : this.say(res, 204);
    }
    if (at === 'stop') this.serve.stop(t);
    else if (at === 'more') this.serve.more(t);
    else if (at === 'react') this.serve.react(t, b, g.name);
    else if (at === 'canvas' && b.do === 'comment') this.serve.comment(t, b, g.name);
    else if (at === 'skip') this.serve.skip(t, b);
    else if (at === 'digest') await this.serve.digest(t);
    else return this.say(res, 404, 'Not found');
    this.say(res, 204);
  }
}
const CLOSED =
  '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Huddl</title><style>body{font:15px system-ui;display:grid;place-items:center;height:100vh;margin:0;background:Canvas;color:CanvasText;color-scheme:light dark}p{max-width:34ch;text-align:center;line-height:1.5}</style><p>This link does not work any more. Ask for a new one.</p>';
