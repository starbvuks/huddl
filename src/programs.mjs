// The programs already on this computer that a model can use through Huddl: the browser BrowserOS neo, and Cua for the
// apps of the Mac. Both speak MCP, neo over HTTP and Cua over a pipe.
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { HOME } from './platform.mjs';

export const DEJA = path.join(HOME, '.local/bin/deja');
const NEO = 'http://127.0.0.1:9010/mcp';
const CUA = [
  '/Applications/Cua Spaces.app/Contents/Helpers/cua-driver',
  [
    'mcp',
    '--embedded',
    '--socket',
    path.join(HOME, '.cua/run/cua-driver.sock'),
    '--host-bundle-id',
    'com.trycua.spaces.macos',
  ],
];
/** What Cua can do and a model may not: it is for whoever sets Cua up, or there is a better tool for it. */
export const NOT_FOR_THEM =
  /^(set_agent|get_agent|install_|check_for|replay_|start_recording|stop_recording|get_recording|browser_|page$|get_browser|set_config|get_config|run_script)/;

export class Neo {
  constructor() {
    this.n = 0;
  }
  async post(body, signal) {
    const res = await fetch(NEO, {
      method: 'POST',
      signal,
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        ...(this.session ? { 'mcp-session-id': this.session } : {}),
      },
      body: JSON.stringify({ jsonrpc: '2.0', ...body }),
    });
    if (!res.ok) {
      this.session = null;
      this.ready = null;
      throw new Error(`The browser answered ${res.status}. Ask again.`);
    }
    this.session = res.headers.get('mcp-session-id') ?? this.session;
    if (body.id === undefined) return;
    const text = await res.text(),
      all = /event-stream/.test(res.headers.get('content-type') ?? '')
        ? text
            .split('\n')
            .filter(l => l.startsWith('data:') && l.length > 7)
            .map(l => JSON.parse(l.slice(5)))
        : [JSON.parse(text)];
    const m = all.find(x => x.id === body.id);
    if (!m) throw new Error('The browser did not answer.');
    if (m.error) throw new Error(m.error.message);
    return m.result;
  }
  start() {
    return (this.ready ??= (async () => {
      await this.post({
        id: ++this.n,
        method: 'initialize',
        params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'idea-room', version: '1' } },
      });
      await this.post({ method: 'notifications/initialized' });
    })().catch(e => {
      this.ready = null;
      throw e.cause ? new Error('BrowserOS neo is not running.') : e;
    }));
  }
  async list() {
    await this.start();
    return (await this.post({ id: ++this.n, method: 'tools/list' })).tools;
  }
  async call(name, args, signal) {
    await this.start();
    return this.post({ id: ++this.n, method: 'tools/call', params: { name, arguments: args } }, signal);
  }
}
export class Cua {
  constructor() {
    this.n = 0;
    this.open = new Map();
  }
  start() {
    return (this.ready ??= (async () => {
      if (!existsSync(CUA[0])) throw new Error('Computer use is not installed here.');
      const child = spawn(...CUA, { stdio: ['pipe', 'pipe', 'ignore'] });
      this.child = child;
      child.stdin.on('error', () => {});
      const gone = () => {
        this.ready = null;
        for (const p of this.open.values()) p.reject(new Error('Computer use is not available. Is Cua Spaces open?'));
        this.open.clear();
      };
      child.on('error', gone);
      child.on('close', gone);
      createInterface({ input: child.stdout }).on('line', l => {
        let m;
        try {
          m = JSON.parse(l);
        } catch {
          return;
        }
        const p = this.open.get(m.id);
        if (!p) return;
        this.open.delete(m.id);
        m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result);
      });
      await this.post('initialize', {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'idea-room', version: '1' },
      });
      child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
      this.tools = (await this.post('tools/list', {})).tools;
    })().catch(e => {
      this.ready = null;
      throw e;
    }));
  }
  post(method, params) {
    const id = ++this.n;
    return new Promise((resolve, reject) => {
      this.open.set(id, { resolve, reject });
      this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  }
  async call(name, args) {
    await this.start();
    return this.post('tools/call', { name, arguments: args });
  }
  kill() {
    this.child?.kill();
  }
}
/** Runs a program to its end. It never throws: `code` says how it went. */
export const sh = (cmd, args, o = {}) =>
  new Promise(r =>
    execFile(cmd, args, { maxBuffer: 8e6, timeout: 30_000, windowsHide: true, ...o }, (e, out, err) =>
      r({ code: e ? (e.code ?? 1) : 0, out: String(out ?? ''), err: String(err ?? '') }),
    ),
  );
