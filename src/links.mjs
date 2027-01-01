// The apps the user connects: Linear, Notion, their own server, anything that speaks the Model Context Protocol. Connected once,
// every model in the room can use them, whoever made the model. Models see one tool, not a hundred: they ask for the details of what they need.
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { swap } from './platform.mjs';
import { redact } from './redact.mjs';

const FAST = 20_000,
  SLOW = 90_000,
  LONG = 5 * 60_000,
  REST = 10 * 60_000,
  MOST = 60,
  AT_ONCE = 3, // so many start at the same time when several are connected in one go
  AGAIN = [2_000, 30_000, 5 * 60_000]; // one that worked and stopped answering is tried again after these
// The ones people use most, all checked to let a new app sign in or to need no sign-in.
export const KNOWN = [
  {
    id: 'openui',
    name: 'OpenUI',
    about: 'Screens of real products, for design work',
    good: 'real screens, flows and patterns of finished products as pictures. Look here before you design or judge an interface',
    url: 'https://openui.lol/api/mcp',
  },
  { id: 'linear', name: 'Linear', about: 'Issues and projects', url: 'https://mcp.linear.app/mcp' },
  { id: 'notion', name: 'Notion', about: 'Pages and databases', url: 'https://mcp.notion.com/mcp' },
  { id: 'sentry', name: 'Sentry', about: 'Errors from your apps', url: 'https://mcp.sentry.dev/mcp' },
  { id: 'vercel', name: 'Vercel', about: 'Deployments and logs', url: 'https://mcp.vercel.com' },
  { id: 'atlassian', name: 'Jira and Confluence', about: 'Issues and pages', url: 'https://mcp.atlassian.com/v1/mcp' },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    about: 'Workers, storage and domains',
    url: 'https://mcp.cloudflare.com/mcp',
  },
  { id: 'huggingface', name: 'Hugging Face', about: 'Models, datasets and papers', url: 'https://huggingface.co/mcp' },
  {
    id: 'context7',
    name: 'Context7',
    about: 'Current documentation for code libraries',
    url: 'https://mcp.context7.com/mcp',
  },
];
const clean = (s, n = 200) =>
    String(s ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, n),
  near = h => ['127.0.0.1', 'localhost', '[::1]'].includes(h);
export const words = o =>
  Object.fromEntries(
    Object.entries(o && typeof o === 'object' && !Array.isArray(o) ? o : {})
      .filter(([k, v]) => /^[\w.-]{1,100}$/.test(k) && v !== '' && ['string', 'number', 'boolean'].includes(typeof v))
      .map(([k, v]) => [k, String(v)]),
  );
export const address = u => {
  let x;
  try {
    x = new URL(String(u).trim());
  } catch {
    throw new Error('That is not a web address.');
  }
  if (x.protocol !== 'https:' && !(x.protocol === 'http:' && near(x.hostname)))
    throw new Error('The address has to start with https://.');
  if (x.username || x.password) throw new Error('Leave the password out of the address. Put it in a key instead.');
  return x.href;
};
/* ---------- what may be seen of a connection ---------- */
const SAYS_KEY = /key|token|secret|pass|auth|cred|\bpat\b/i,
  // Long and with digits in it: more likely a key than a word.
  random = w => w.length >= 20 && /\d/.test(w) && /[a-z]/i.test(w) && !/[./\\ ]/.test(w),
  bare = w => path.posix.basename(String(w).replaceAll('\\', '/')).replace(/\.(exe|cmd|bat|ps1)$/i, '');
const isPath = w => /^([/~.\\]|[a-z]:[\\/]|\$\{)/i.test(w);
/** Whether a word of a command can be shown and kept in the open. In doubt it is a key. */
const plain = (w, i, all) => {
  if (/^--?[\w-]+$/.test(w)) return !random(w);
  if (SAYS_KEY.test(all[i - 1] ?? '') && /^-/.test(all[i - 1])) return false;
  if (redact(w) !== w || /[=?]/.test(w) || (/[\s;()]/.test(w) && !isPath(w))) return false; // a script, or a value
  if (/^https?:/.test(w)) return !hides(w);
  return !w.split(/[/\\@]/).some(random);
};
const hides = u => {
  try {
    const x = new URL(u);
    return !!(x.search || x.hash || x.username || x.password || x.pathname.split('/').some(random));
  } catch {
    return true;
  }
};
/** The same connection, whichever tool wrote it down and however: what tells it from others, with nothing secret in it. */
export function markOf({ url, command, args = [] }) {
  if (url)
    try {
      const x = new URL(url);
      return `${x.host}${x.pathname
        .split('/')
        .map(p => (random(p) ? '…' : p))
        .join('/')}`
        .replace(/\/+$/, '')
        .toLowerCase();
    } catch {
      return String(url).split(/[?#]/)[0];
    }
  return [
    bare(command),
    ...args
      .filter((w, i) => plain(w, i, args) && !/^(-y|--yes|-q|--quiet)$/.test(w))
      .map(w => w.replace(/(.)@latest$/, '$1')),
  ].join(' ');
}
/** Where it is, for a person: the site, or the program with what it is called there. */
export function shownAs({ url, command, args = [] }) {
  if (url)
    try {
      return new URL(url).host;
    } catch {
      return 'an address that is filled in later';
    }
  const what = args.filter((w, i) => plain(w, i, args) && !w.startsWith('-')).map(w => (isPath(w) ? bare(w) : w));
  return [bare(command), ...what].join(' ').slice(0, 90);
}
const known = url => {
  try {
    const { host } = new URL(url);
    return KNOWN.find(k => new URL(k.url).host === host);
  } catch {}
};
export const aboutOf = url => known(url)?.about ?? '';
/** What it is good for, in one line for the models: ours, else what it says of itself, else what it can do. */
const goodFor = x => {
  const k = known(x.url),
    own = clean(x.good, 400).match(/^.{8,110}?[.!?](?=\s|$)/)?.[0] ?? clean(x.good, 110);
  return (
    k?.good ||
    k?.about ||
    own ||
    clean(
      (x.tools ?? [])
        .slice(0, 8)
        .map(t => t.name.replace(/[_-]+/g, ' '))
        .join(', '),
      110,
    )
  );
};
// Why a program ended, out of all it wrote: the line that says it, not the last of the trace under it.
const cause = said => {
  const l = said
    .split('\n')
    .map(s => s.trim())
    .filter(
      s =>
        /\w/.test(s) &&
        !/^(at |Node\.js v|node:|code:|requireStack|errno|syscall|path:|File "|Traceback|throw )/.test(s),
    );
  return clean(
    l.findLast(s => /\b\w*error\b|cannot|could not|missing|required|not found|failed/i.test(s)) ?? l.at(-1),
    240,
  );
};
// One line as you would type it in a terminal, cut into its words. No shell ever sees it.
export function cut(line) {
  const out = [];
  let now = '',
    q = '',
    any = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === q) q = '';
      else if (c === '\\' && q === '"' && /["\\]/.test(line[i + 1] ?? '')) now += line[++i];
      else now += c;
    } else if (c === '"' || c === "'") {
      q = c;
      any = true;
    } else if (/\s/.test(c)) {
      if (now || any) out.push(now);
      now = '';
      any = false;
    } else now += c;
  }
  if (q) throw new Error('A quote is still open in that command.');
  if (now || any) out.push(now);
  return out;
}
// Settings copied from another app or a website. Most use the same shape, with a few names of their own.
export function pasted(text) {
  let v;
  try {
    v = JSON.parse(text.trim().replace(/^```\w*\n?|```$/g, ''));
  } catch {
    try {
      v = JSON.parse(`{${text.trim().replace(/,$/, '')}}`);
    } catch {
      throw new Error('This is not complete. Copy the whole block, from the first { to the last }.');
    }
  }
  const all =
      v.mcpServers ?? v.servers ?? v.mcp ?? v.context_servers ?? (v.command || v.url ? { [v.name ?? 'My app']: v } : v),
    out = [];
  for (const [name, x] of Object.entries(all ?? {})) {
    if (!x || typeof x !== 'object') continue;
    const url = x.url ?? x.serverUrl ?? x.httpUrl,
      line = Array.isArray(x.command) ? x.command : x.command ? [x.command, ...(x.args ?? [])] : null;
    if (!url && !line) continue;
    out.push({
      name,
      ...(url
        ? { url, keys: words(x.headers ?? x.http_headers) }
        : { command: line[0], args: line.slice(1).map(String), keys: words(x.env ?? x.environment) }),
    });
  }
  if (!out.length) throw new Error('There is no connection in this. It should have a "url" or a "command" in it.');
  return out;
}
// What changes something, or lets something out, deserves a second look unless the app itself says it only reads.
const HEAVY =
  /(^|[_\W])(delete|remove|drop|purge|destroy|archive|truncate|reset|revoke|cancel|merge|deploy|publish|send|post|invite|pay|charge|refund|transfer|buy|execute|run)(?=$|[_\W])/i;
export const reads = x => x.annotations?.readOnlyHint === true;
const heavy = x =>
  reads(x)
    ? []
    : (x.annotations?.destructiveHint === true && x.annotations?.idempotentHint !== true) ||
        HEAVY.test(x.name.replace(/([a-z])([A-Z])/g, '$1_$2'))
      ? ['Can change things others see, or that cannot be undone']
      : [];

export class Links {
  constructor({
    data,
    vault,
    port,
    emit = () => {},
    out = async () => {},
    kit = () => import('../public/vendor/mcp.mjs'),
    rest = REST,
    again = AGAIN,
    rootOf = async (_key, _tool) => null,
  }) {
    this.file = path.join(data, 'links.json');
    this.vault = vault;
    this.emit = emit;
    this.out = out;
    this.kit = kit;
    this.rest = rest;
    this.again = again;
    this.back_ = `http://127.0.0.1:${port}/links/back`;
    this.items = [];
    this.rev = 0;
    this.live = new Map();
    this.line = [];
    this.starting = 0;
    this.heals = new Map();
    this.rootOf = rootOf;
  }
  async load() {
    const l = await readFile(this.file, 'utf8')
      .then(JSON.parse)
      .catch(() => []);
    this.items = Array.isArray(l)
      ? l.map(x => ({ ...x, state: x.on === false ? 'off' : ['signin', 'key'].includes(x.state) ? x.state : 'ready' }))
      : [];
    return this;
  }
  async keep() {
    const text = JSON.stringify(
        this.items.map(({ why, ...x }) => x),
        null,
        1,
      ),
      at = `${this.file}.new`;
    await (this.busy = (this.busy ?? Promise.resolve())
      .catch(() => {})
      .then(async () => {
        await writeFile(at, text, { mode: 0o600 });
        await swap(at, this.file);
      }));
    this.rev++;
    this.emit('links', this.now());
  }
  /** How it all stands, numbered: an answer to a page can arrive after newer news. */
  now() {
    return { links: this.view(), rev: this.rev };
  }
  // What a page may know: never a key, only its name.
  view() {
    return this.items.map(
      ({ id, name, url, command, args, on, state, why, tools = [], keys = [], lacks, who, plugin }) => ({
        id,
        name,
        where: shownAs({ url, command, args }),
        about: aboutOf(url),
        lacks: lacks ?? [],
        who: who ?? [],
        plugin: plugin?.key.replace(/@[^@]*$/, '') ?? '',
        here: !url,
        on: on !== false,
        state,
        why: why ?? '',
        keys,
        tools: tools.map(x => ({
          name: x.name,
          about: clean(x.title && x.title !== x.name ? x.title : x.description, 160),
          reads: reads(x),
        })),
      }),
    );
  }
  item(id) {
    const x = this.items.find(x => x.id === id);
    if (!x) throw new Error('That connection is gone.');
    return x;
  }
  async set(x, patch) {
    Object.assign(x, patch);
    if (this.items.includes(x)) await this.keep();
  }

  /** Whether this one is connected already. `alone`: nothing else leads to the same place, so another name says nothing. */
  knows(e, alone = true) {
    return this.items.some(
      x =>
        (alone && (x.mark ?? markOf(x)) === e.mark) ||
        (!x.url === !e.url &&
          x.name.toLowerCase() === e.name.toLowerCase() &&
          shownAs(x).split(' ')[0] === shownAs(e).split(' ')[0]),
    );
  }
  /** `lacks`: names of values the user still has to give. `plugin`: it lies in the folder of one, which moves with its updates. */
  async add({ name, url, command, args, keys, cwd, lacks = [], mark, plugin }) {
    if (this.items.length >= MOST) throw new Error(`${MOST} connections is the most. Remove one first.`);
    keys = words(keys);
    if (url)
      for (const k of Object.keys(keys))
        if (/^authorization$/i.test(k) && !/\s/.test(keys[k])) keys[k] = `Bearer ${keys[k]}`;
    const line = url ? [] : args ? [String(command ?? ''), ...args] : cut(String(command ?? ''));
    if (!url && !line[0]) throw new Error('Give an address or a command.');
    if (url) url = lacks.length ? String(url) : address(url);
    // What could be a key inside the address or the command goes to the sealed store as well.
    const hide = url ? hides(url) : !line.slice(1).every(plain),
      open = url && hide ? `${markOf({ url }).includes('…') ? new URL(url).origin : url.split(/[?#]/)[0]}` : url;
    const x = {
      id: randomUUID().slice(0, 8),
      name: this.free(
        clean(name, 40) ||
          (url
            ? new URL(url).hostname.replace(/^(www|mcp|api)\./, '').split('.')[0]
            : path.basename(line.findLast(w => !w.startsWith('-')) ?? line[0])),
      ),
      ...(url ? { url: open } : { command: line[0], args: hide ? line.slice(1).filter(plain) : line.slice(1) }),
      ...(hide ? { sealed: true } : {}),
      mark: mark ?? markOf(url ? { url } : { command: line[0], args: line.slice(1) }),
      ...(cwd ? { cwd } : {}),
      ...(plugin ? { plugin } : {}),
      ...(lacks.length ? { lacks } : {}),
      on: true,
      state: lacks.length ? 'key' : 'starting',
      keys: Object.keys(keys),
      tools: [],
    };
    if (x.keys.length || hide)
      await this.vault.set(x.id, { keys, ...(hide ? (url ? { url } : { args: line.slice(1) }) : {}) });
    this.items.push(x);
    await this.keep();
    if (!lacks.length) this.soon(x.id);
    return x;
  }
  // Not all at once: each can be a program that first has to be fetched.
  soon(id) {
    this.line.push(id);
    const next = () => {
      if (this.starting >= AT_ONCE || !this.line.length) return;
      const now = this.line.shift();
      this.starting++;
      Promise.resolve(this.items.some(x => x.id === now) && this.start(now))
        .catch(() => {})
        .finally(() => {
          this.starting--;
          next();
        });
      next();
    };
    next();
  }
  /** The user gave the values it was waiting for, or a new key in place of one that was not accepted. */
  async key(id, given) {
    const x = this.item(id),
      had = await this.vault.get(id);
    given = words(given);
    if (!Object.keys(given).length) throw new Error('Fill in the key first.');
    if (x.url)
      for (const k of Object.keys(given))
        if (/^authorization$/i.test(k) && !/\s/.test(given[k])) given[k] = `Bearer ${given[k]}`;
    const keys = { ...had.keys, ...given },
      left = (x.lacks ?? []).filter(k => !keys[k]);
    await this.vault.set(id, { keys });
    await this.close(id);
    await this.set(x, {
      keys: Object.keys(keys),
      lacks: left.length ? left : undefined,
      state: left.length ? 'key' : 'starting',
      why: undefined,
    });
    if (!left.length) this.soon(id);
  }
  /** Who may use it: names of providers. Nobody named means everybody. */
  async allow(id, who) {
    const l = [...new Set((Array.isArray(who) ? who : []).map(w => clean(w, 60)).filter(Boolean))].slice(0, 40);
    await this.set(this.item(id), { who: l.length ? l : undefined });
  }
  free(name) {
    const has = n => this.items.some(x => x.name.toLowerCase() === n.toLowerCase());
    if (!has(name)) return name;
    let n = 2;
    while (has(`${name} ${n}`)) n++;
    return `${name} ${n}`;
  }
  async drop(id) {
    const x = this.item(id);
    this.calm(id);
    this.items = this.items.filter(y => y !== x);
    await this.close(id);
    await this.keep();
    await this.vault.drop(id).catch(() => {});
  }
  async turn(id, on) {
    const x = this.item(id);
    this.calm(id);
    await this.set(x, { on: !!on, state: on ? (x.lacks ? 'key' : 'starting') : 'off', why: undefined });
    if (!on) return this.close(id);
    if (x.lacks) return;
    this.start(id).catch(() => {});
  }

  /* ---------- signing in: the app's own page in the user's browser, and only the app's answer comes back here ---------- */
  provider(x, ask) {
    const { vault, back_ } = this,
      of = k => vault.get(x.id).then(s => s[k]),
      put = o => vault.set(x.id, o);
    return {
      get redirectUrl() {
        return back_;
      },
      get clientMetadata() {
        return {
          client_name: 'Huddl',
          redirect_uris: [back_],
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
          token_endpoint_auth_method: 'none',
        };
      },
      state: () => {
        ask.state = randomUUID();
        return ask.state;
      },
      clientInformation: () => of('client'),
      saveClientInformation: client => put({ client }),
      tokens: () => of('tokens'),
      saveTokens: tokens => put({ tokens }),
      codeVerifier: () => of('verifier'),
      saveCodeVerifier: verifier => put({ verifier }),
      saveDiscoveryState: found => put({ found }),
      discoveryState: () => of('found'),
      redirectToAuthorization: url => {
        ask.url = url.href;
      },
      invalidateCredentials: what =>
        put(
          what === 'all'
            ? { client: undefined, tokens: undefined, verifier: undefined, found: undefined }
            : what === 'discovery'
              ? { found: undefined }
              : { [what]: undefined },
        ),
    };
  }
  async signin(id) {
    const x = this.item(id);
    await this.close(id);
    await this.start(id).catch(() => {});
    const ask = this.live.get(id)?.ask;
    if (x.state === 'ready') return;
    if (!ask?.url) throw new Error(x.why || 'It did not offer a sign-in page. It may need a key instead.');
    if (!/^https:/.test(ask.url) && !near(new URL(ask.url).hostname))
      throw new Error('Its sign-in page is not a safe address.');
    await this.out(ask.url);
  }
  async back(q) {
    const found = [...this.live].find(([, l]) => l.ask.state && l.ask.state === q.get('state'));
    if (!found) throw new Error('This sign-in is too old. Start it again in Huddl.');
    const [id, l] = found,
      x = this.item(id);
    if (!q.get('code')) {
      await this.set(x, { why: clean(q.get('error_description') || 'You did not finish signing in.') });
      throw new Error(x.why);
    }
    l.ask.state = null;
    try {
      await l.way.finishAuth(q.get('code'));
    } catch (e) {
      await this.set(x, { why: 'Signing in did not work. Try it again.' });
      throw new Error(x.why, { cause: e });
    }
    await this.close(id);
    await this.start(id);
    return x.name;
  }

  /* ---------- talking to it ---------- */
  async close(id) {
    const l = this.live.get(id);
    if (!l) return;
    this.live.delete(id);
    clearTimeout(l.idle);
    await l.client?.close?.().catch(() => {});
  }
  start(id) {
    const l = this.live.get(id);
    if (l?.ready) return l.ready;
    const now = { ask: {}, open: 0 };
    this.live.set(id, now);
    return (now.ready = this.connect(this.item(id), now).catch(async e => {
      now.ready = null;
      if (this.live.get(id) === now && !now.ask.url) this.live.delete(id);
      throw e;
    }));
  }
  async connect(x, l) {
    if (x.on === false) throw new Error(`${x.name} is turned off.`);
    if (x.lacks) throw new Error(`${x.name} needs a key from the user first, in Settings, Apps.`);
    const kit = await this.kit().catch(() => {
      throw new Error('Huddl is missing the part that connects apps. Install the newest version.');
    });
    if (x.state !== 'ready') await this.set(x, { state: 'starting', why: undefined });
    try {
      const kept = await this.vault.get(x.id),
        root = x.plugin && (await this.rootOf(x.plugin.key, x.plugin.tool)),
        folders = await this.ofPlugin(x, root),
        used = new Set(),
        put = s =>
          String(s).replace(/\$\{([\w./ -]+)\}/g, (all, n) => {
            if (folders[n] !== undefined) return folders[n];
            if (kept.keys?.[n] === undefined) return all;
            used.add(n);
            return kept.keys[n];
          }),
        where = x.url && put(kept.url ?? x.url),
        args = (kept.args ?? x.args ?? []).map(put),
        full = Object.entries(kept.keys ?? {}).map(([k, v]) => [k, put(v)]),
        // One that is part of the address or of another header is not sent a second time.
        keys = Object.fromEntries(full.filter(([k]) => !x.url || !used.has(k))),
        join = async way => {
          l.way = way;
          const c = new kit.Client({ name: 'Huddl', version: '1' }, { capabilities: {} });
          l.client = c;
          await c.connect(way, { timeout: x.url ? FAST : SLOW });
          return c;
        };
      if (x.plugin && !root) throw new Error('The plugin it came with is not there any more.');
      const command = x.command && put(x.command);
      let c,
        said = '';
      if (x.url) {
        const how = {
            requestInit: { headers: keys },
            ...(Object.keys(keys).some(k => /^authorization$/i.test(k))
              ? {}
              : { authProvider: this.provider(x, l.ask) }),
          },
          to = new URL(address(where));
        if (/\/sse\/?$/.test(to.pathname)) c = await join(new kit.SSEClientTransport(to, how));
        else
          try {
            c = await join(new kit.StreamableHTTPClientTransport(to, how));
          } catch (e) {
            if (![400, 404, 405].includes(e.code)) throw e;
            c = await join(new kit.SSEClientTransport(to, how));
          } // older ones speak only the first way
      } else {
        const way = new kit.StdioClientTransport({
          command,
          args,
          ...(x.cwd ? { cwd: x.plugin && root ? root : x.cwd } : {}),
          env: {
            ...kit.getDefaultEnvironment(),
            PATH: process.env.PATH ?? process.env.Path ?? '',
            ...folders,
            ...keys,
          },
          stderr: 'pipe',
        });
        way.stderr?.on('data', d => {
          said = (said + d).slice(-2000);
        });
        c = await join(way).catch(e => {
          e.said = said;
          throw e;
        });
      }
      const tools = [];
      let cursor;
      do {
        const r = await c.listTools({ cursor }, { timeout: FAST });
        tools.push(...r.tools);
        cursor = r.nextCursor;
      } while (cursor && tools.length < 500);
      c.onclose = () => {
        if (this.live.get(x.id) === l) this.live.delete(x.id);
      };
      c.onerror = () => {};
      const now = tools.map(({ name, title, description, inputSchema, annotations }) => ({
        name,
        title: title ?? annotations?.title,
        description: String(description ?? '').slice(0, 4000),
        inputSchema,
        annotations,
      }));
      const me = c.getServerVersion?.() ?? {},
        good = clean(me.description || c.getInstructions?.() || '', 400);
      this.calm(x.id);
      if (x.state !== 'ready' || (x.good ?? '') !== good || JSON.stringify(now) !== JSON.stringify(x.tools))
        await this.set(x, { state: 'ready', why: undefined, tools: now, good: good || undefined });
      this.nap(x, l);
      return c;
    } catch (e) {
      await l.client?.close?.().catch(() => {});
      const sign = e instanceof kit.UnauthorizedError || [401, 403].includes(e.code),
        own = Object.keys((await this.vault.get(x.id).catch(() => ({}))).keys ?? {}).length;
      const wantsKey = sign && !l.ask.url,
        gone =
          e.code === 'ENOENT' ||
          /ENOENT/.test(e.message) ||
          /is not recognized as an internal or external command/.test(e.said ?? '');
      const why = l.ask.url
        ? ''
        : sign
          ? own
            ? 'It did not accept the key. Give it a new one.'
            : 'It wants a key, and offers no sign-in page.'
          : gone
            ? `There is no program called ${bare(x.command)} on this computer.`
            : e.said?.trim()
              ? cause(redact(e.said))
              : x.url
                ? /fetch failed|timed? ?out/i.test(e.message)
                  ? 'It did not answer. Check the address and your internet.'
                  : clean(redact(e.message), 240)
                : /plugin/.test(e.message)
                  ? e.message
                  : 'It stopped right after starting.';
      await this.set(x, { state: l.ask.url ? 'signin' : wantsKey ? 'key' : 'failed', why: why || undefined });
      if (!sign && !gone && x.tools?.length) this.heal(x);
      throw new Error(
        l.ask.url
          ? `${x.name} needs the user to sign in first, in Settings, Apps.`
          : `${x.name} is not working: ${why}`,
        { cause: e },
      );
    }
  }
  // Claude Code tells the servers of a plugin where it lies. An update puts it somewhere else, so it is looked up each time.
  async ofPlugin(x, root) {
    if (!root) return {};
    const data = path.join(
      path.dirname(root).replace(/([\\/]plugins[\\/]).*$/, '$1'),
      'data',
      x.plugin.key.replace(/[^\w-]/g, '-'),
    );
    return { CLAUDE_PLUGIN_ROOT: root, PLUGIN_ROOT: root, CLAUDE_PLUGIN_DATA: data, PLUGIN_DATA: data };
  }
  // It worked before and does not answer now: a server that restarts, or no internet for a moment. It is tried again without a word.
  heal(x) {
    const n = this.heals.get(x.id)?.n ?? 0;
    if (n >= this.again.length) return;
    this.calm(x.id);
    const timer = setTimeout(() => {
      if (this.items.includes(x) && x.on !== false && x.state === 'failed') this.start(x.id).catch(() => {});
    }, this.again[n]);
    timer.unref?.();
    this.heals.set(x.id, { n: n + 1, timer });
  }
  calm(id) {
    clearTimeout(this.heals.get(id)?.timer);
    this.heals.delete(id);
  }
  // A program that nobody has used for a while is closed. The next call starts it again.
  nap(x, l) {
    clearTimeout(l.idle);
    if (l.open) return;
    l.idle = setTimeout(() => this.close(x.id), this.rest);
    l.idle.unref?.();
  }
  call(id, tool, args, signal, reads = false) {
    return this.talk(
      id,
      c =>
        c.callTool({ name: tool, arguments: args }, undefined, {
          signal,
          timeout: LONG,
          resetTimeoutOnProgress: true,
          onprogress: () => {},
        }),
      signal,
      reads,
    );
  }
  /** Something an answer only pointed at. */
  async read(id, uri, signal) {
    return (await this.talk(id, c => c.readResource({ uri }, { signal, timeout: SLOW }), signal, true)).contents;
  }
  async talk(id, what, signal, reads) {
    const x = this.item(id),
      once = async () => {
        const c = await this.start(id),
          l = this.live.get(id);
        if (l) {
          l.open++;
          clearTimeout(l.idle);
        }
        try {
          return await what(c);
        } finally {
          if (l) {
            l.open--;
            this.nap(x, l);
          }
        }
      };
    try {
      return await once();
    } catch (e) {
      if (signal?.aborted) throw e;
      if (e.name === 'UnauthorizedError' || e.code === 401) {
        const key = x.keys?.length > 0;
        await this.set(x, {
          state: key ? 'key' : 'signin',
          why: key ? 'It did not accept the key. Give it a new one.' : undefined,
        });
        await this.close(id);
        throw new Error(
          `${x.name} needs the user to ${key ? 'give it a new key' : 'sign in again'}, in Settings, Apps.`,
        );
      }
      if ((e.code === 404 && x.url) || e.cause?.code === 'ECONNREFUSED') {
        await this.close(id);
        return once();
      }
      // It stopped in the middle. Asking again is safe when it only read; the rest may have happened already.
      if (/connection closed|fetch failed|socket|ECONNRESET|EPIPE|not connected/i.test(e.message)) {
        await this.close(id);
        if (reads) return once();
        throw new Error(
          `${x.name} stopped in the middle of this. It is started again. Look whether it happened before you do it once more.`,
          { cause: e },
        );
      }
      throw e;
    } // 404: it forgot this conversation, which it says before doing anything. Refused: it never heard of it.
  }

  /* ---------- the one tool every model gets ---------- */
  /** Those somebody may use. Without a name: all that are on. */
  open(who) {
    return this.items.filter(x => x.on !== false && (!who || !x.who?.length || x.who.includes(who)));
  }
  /** One line each. It is in front of every model in every conversation, so it is short. */
  says(who) {
    return this.open(who)
      .filter(x => x.tools?.length)
      .map(x => `- ${x.name}: ${goodFor(x)}${x.state === 'signin' ? ' (the user has to sign in again first)' : ''}`)
      .join('\n');
  }
  find(app, who) {
    const l = this.open(who),
      q = clean(app).toLowerCase(),
      x = l.find(x => x.id === q || x.name.toLowerCase() === q) ?? l.find(x => x.name.toLowerCase().startsWith(q) && q);
    if (!x)
      throw new Error(
        l.length
          ? `Nothing by that name is connected. There is: ${l.map(x => x.name).join(', ')}.`
          : 'The user has connected no apps yet. They can in Settings, Apps.',
      );
    return x;
  }
  // Reading about a tool never needs a yes and never starts anything.
  help(app, tool, who) {
    if (!app) return this.says(who) || 'The user has connected no apps yet. They can in Settings, Apps.';
    const x = this.find(app, who);
    if (!tool)
      return (
        x.tools
          .map(t => `${t.name}${reads(t) ? '' : ' (changes things)'}: ${clean(t.description, 220)}`)
          .join('\n')
          .slice(0, 14_000) || `${x.name} is not ready: ${x.why || x.state}`
      );
    const t = this.tool(x, tool);
    return `${t.description}\n\n${JSON.stringify(t.inputSchema)}`.slice(0, 14_000);
  }
  tool(x, name) {
    const t =
      x.tools.find(t => t.name === name) ?? x.tools.find(t => t.name.toLowerCase() === clean(name).toLowerCase());
    if (!t)
      throw new Error(
        `${x.name} has no tool called ${clean(name, 80)}. It has: ${x.tools
          .map(t => t.name)
          .join(', ')
          .slice(0, 1500)}`,
      );
    return t;
  }
  plan(app, name, args, who) {
    const x = this.find(app, who),
      t = this.tool(x, name),
      a = args && typeof args === 'object' && !Array.isArray(args) ? args : {},
      need = (t.inputSchema?.required ?? []).filter(k => a[k] === undefined);
    if (need.length)
      throw new Error(`${t.name} also needs: ${need.join(', ')}.\n${JSON.stringify(t.inputSchema).slice(0, 5000)}`);
    return {
      id: x.id,
      app: x.name,
      tool: t.name,
      title: t.title || t.name.replace(/[_-]+/g, ' '),
      args: a,
      reads: reads(t),
      warn: heavy(t),
    };
  }
  end() {
    for (const id of [...this.heals.keys()]) this.calm(id);
    for (const id of [...this.live.keys()]) this.close(id);
  }
}
