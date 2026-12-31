// The apps the user connects: Linear, Notion, their own server, anything that speaks the Model Context Protocol. Connected once,
// every model in the room can use them, whoever made the model. Models see one tool, not a hundred: they ask for the details of what they need.
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { swap } from './platform.mjs';

const FAST = 20_000,
  SLOW = 90_000,
  LONG = 5 * 60_000,
  REST = 10 * 60_000,
  MOST = 40;
// The ones people use most, all checked to let a new app sign in or to need no sign-in.
export const KNOWN = [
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
const words = o =>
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
  }) {
    this.file = path.join(data, 'links.json');
    this.vault = vault;
    this.emit = emit;
    this.out = out;
    this.kit = kit;
    this.rest = rest;
    this.back_ = `http://127.0.0.1:${port}/links/back`;
    this.items = [];
    this.live = new Map();
  }
  async load() {
    const l = await readFile(this.file, 'utf8')
      .then(JSON.parse)
      .catch(() => []);
    this.items = Array.isArray(l)
      ? l.map(x => ({ ...x, state: x.on === false ? 'off' : x.state === 'signin' ? 'signin' : 'ready' }))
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
    this.emit('links', { links: this.view() });
  }
  // What a page may know: never a key, only its name.
  view() {
    return this.items.map(({ id, name, url, command, args, on, state, why, tools = [], keys = [] }) => ({
      id,
      name,
      where: url ? new URL(url).host : [command, ...(args ?? [])].join(' ').slice(0, 200),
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
    }));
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

  async add({ name, url, command, args, keys }) {
    if (this.items.length >= MOST) throw new Error(`${MOST} connections is the most. Remove one first.`);
    keys = words(keys);
    if (url)
      for (const k of Object.keys(keys))
        if (/^authorization$/i.test(k) && !/\s/.test(keys[k])) keys[k] = `Bearer ${keys[k]}`;
    const line = url ? [] : args ? [String(command ?? ''), ...args] : cut(String(command ?? ''));
    if (!url && !line[0]) throw new Error('Give an address or a command.');
    const x = {
      id: randomUUID().slice(0, 8),
      name: this.free(
        clean(name, 40) ||
          (url
            ? new URL(address(url)).hostname.replace(/^(www|mcp|api)\./, '').split('.')[0]
            : path.basename(line.findLast(w => !w.startsWith('-')) ?? line[0])),
      ),
      ...(url ? { url: address(url) } : { command: line[0], args: line.slice(1) }),
      on: true,
      state: 'starting',
      keys: Object.keys(keys),
      tools: [],
    };
    if (x.keys.length) await this.vault.set(x.id, { keys });
    this.items.push(x);
    await this.keep();
    this.start(x.id).catch(() => {});
    return x;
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
    this.items = this.items.filter(y => y !== x);
    await this.close(id);
    await this.keep();
    await this.vault.drop(id).catch(() => {});
  }
  async turn(id, on) {
    const x = this.item(id);
    await this.set(x, { on: !!on, state: on ? 'starting' : 'off', why: undefined });
    if (!on) return this.close(id);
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
    const kit = await this.kit().catch(() => {
      throw new Error('Huddl is missing the part that connects apps. Install the newest version.');
    });
    if (x.state !== 'ready') await this.set(x, { state: 'starting', why: undefined });
    try {
      const keys = (await this.vault.get(x.id)).keys ?? {},
        join = async way => {
          l.way = way;
          const c = new kit.Client({ name: 'Huddl', version: '1' }, { capabilities: {} });
          l.client = c;
          await c.connect(way, { timeout: x.url ? FAST : SLOW });
          return c;
        };
      let c,
        said = '';
      if (x.url) {
        const how = {
            requestInit: { headers: keys },
            ...(Object.keys(keys).some(k => /^authorization$/i.test(k))
              ? {}
              : { authProvider: this.provider(x, l.ask) }),
          },
          to = new URL(x.url);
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
          command: x.command,
          args: x.args,
          env: { ...kit.getDefaultEnvironment(), PATH: process.env.PATH ?? process.env.Path ?? '', ...keys },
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
      const kept = tools.map(({ name, title, description, inputSchema, annotations }) => ({
        name,
        title: title ?? annotations?.title,
        description: String(description ?? '').slice(0, 4000),
        inputSchema,
        annotations,
      }));
      if (x.state !== 'ready' || JSON.stringify(kept) !== JSON.stringify(x.tools))
        await this.set(x, { state: 'ready', why: undefined, tools: kept });
      this.nap(x, l);
      return c;
    } catch (e) {
      await l.client?.close?.().catch(() => {});
      const sign = e instanceof kit.UnauthorizedError || [401, 403].includes(e.code),
        own = Object.keys((await this.vault.get(x.id).catch(() => ({}))).keys ?? {}).length;
      const why = l.ask.url
        ? ''
        : sign
          ? own
            ? 'It did not accept the key. Remove it and add it again with a new one.'
            : 'It wants a key, and offers no sign-in page.'
          : e.code === 'ENOENT' ||
              /ENOENT/.test(e.message) ||
              /is not recognized as an internal or external command/.test(e.said ?? '')
            ? `There is no program called ${x.command} on this computer.`
            : e.said
              ? clean(
                  e.said
                    .trim()
                    .split('\n')
                    .findLast(s => s.trim()) ?? '',
                  240,
                )
              : x.url
                ? /fetch failed|timed? ?out/i.test(e.message)
                  ? 'It did not answer. Check the address and your internet.'
                  : clean(e.message, 240)
                : 'It stopped right after starting.';
      await this.set(x, { state: l.ask.url ? 'signin' : 'failed', why: why || undefined });
      throw new Error(
        l.ask.url
          ? `${x.name} needs the user to sign in first, in Settings, Apps.`
          : `${x.name} is not working: ${why}`,
        { cause: e },
      );
    }
  }
  // A program that nobody has used for a while is closed. The next call starts it again.
  nap(x, l) {
    clearTimeout(l.idle);
    if (l.open) return;
    l.idle = setTimeout(() => this.close(x.id), this.rest);
    l.idle.unref?.();
  }
  async call(id, tool, args, signal) {
    const x = this.item(id),
      once = async () => {
        const c = await this.start(id),
          l = this.live.get(id);
        if (l) {
          l.open++;
          clearTimeout(l.idle);
        }
        try {
          return await c.callTool({ name: tool, arguments: args }, undefined, {
            signal,
            timeout: LONG,
            resetTimeoutOnProgress: true,
            onprogress: () => {},
          });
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
        await this.set(x, { state: 'signin' });
        await this.close(id);
        throw new Error(`${x.name} needs the user to sign in again, in Settings, Apps.`);
      }
      if (e.code === 404 && x.url) {
        await this.close(id);
        return once();
      }
      throw e;
    } // 404: it forgot this conversation, which it says before doing anything
  }

  /* ---------- the one tool every model gets ---------- */
  ready() {
    return this.items.filter(x => x.on !== false && x.tools?.length && x.state !== 'off');
  }
  says() {
    return this.ready()
      .map(
        x =>
          `${x.name}: ${x.tools
            .map(t => t.name)
            .join(', ')
            .slice(0, 900)}${x.state === 'signin' ? ' (the user has to sign in again first)' : ''}`,
      )
      .join('\n');
  }
  find(app) {
    const l = this.items.filter(x => x.on !== false),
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
  help(app, tool) {
    if (!app) return this.says() || 'The user has connected no apps yet. They can in Settings, Apps.';
    const x = this.find(app);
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
  plan(app, name, args) {
    const x = this.find(app),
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
    for (const id of [...this.live.keys()]) this.close(id);
  }
}
