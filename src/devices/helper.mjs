// One running serve-sim for one simulator: its picture, its touches and keys, what is on its screen. Huddl alone talks to it, over 127.0.0.1. It opens no window, and it is only there while somebody looks at the simulator or works in it.
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import net from 'node:net';
import { BASE, end, start, yields, ENGINE } from '../platform.mjs';

export const TAG = { touch: 3, button: 4, two: 5, key: 6, turn: 7, memory: 9, scroll: 0x0b };
const ACK = 0x84,
  CONFIG = 0x82;

/** Takes a stream of [length][tag][bytes] apart. `take` hears every whole piece, with its head still on. */
export function pieces(take) {
  let rest = Buffer.alloc(0);
  return chunk => {
    rest = rest.length ? Buffer.concat([rest, chunk]) : Buffer.from(chunk.buffer, chunk.byteOffset, chunk.length);
    let at = 0;
    while (rest.length - at >= 5) {
      const n = rest.readUInt32BE(at);
      if (!n || n > 3e7) throw new Error('That is not a picture stream.');
      if (rest.length - at < 4 + n) break;
      take(rest[at + 4], rest.subarray(at, at + 4 + n));
      at += 4 + n;
    }
    rest = rest.subarray(at);
  };
}
export const piece = (tag, body) => {
  const b = typeof body === 'string' ? Buffer.from(body) : body,
    head = Buffer.alloc(5);
  head.writeUInt32BE(b.length + 1);
  head[4] = tag;
  return Buffer.concat([head, b]);
};

// It takes a port it is told, and would end whoever is on it. So it gets one that nobody has.
const free = () =>
  new Promise((ok, no) => {
    const s = net.createServer();
    s.once('error', no);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });

export class Helper {
  constructor({ id, main, home = BASE, node = process.execPath, begin = start }) {
    Object.assign(this, { id, main, home, node, begin });
    this.token = randomUUID();
    this.wants = new Map();
    this.n = 0;
    this.screen = null;
    this.onEnd = () => {};
    this.onScreen = () => {};
  }
  /** Ready once it says where it listens. */
  up() {
    return (this.ready ??= this.go());
  }
  async go() {
    await mkdir(this.home, { recursive: true });
    const child = this.begin(this.node, [this.main, '--no-preview', '-q', '-p', String(await free()), this.id], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        TMPDIR: `${this.home}/`, // what it notes down stays apart from a serve-sim of the user's own
        SERVE_SIM_AUTH_TOKEN: this.token,
        SERVE_SIM_DISABLE_DEVICE_HUB_KEYBOARD: '1', // keys go in directly, without a window
        SERVE_SIM_CONTROL: '0',
      },
    });
    yields(child, ENGINE);
    this.child = child;
    let err = '';
    child.stderr.on('data', d => {
      err = (err + d).slice(-2000);
    });
    child.once('close', () => this.over());
    const said = await new Promise((ok, no) => {
      let out = '';
      const late = setTimeout(() => no(new Error('it did not start')), 60_000);
      child.once('error', no);
      child.once('close', () => no(new Error(err.trim().split('\n').at(-1) || 'it stopped')));
      child.stdout.on('data', d => {
        out += d;
        const line = out.split('\n').find(l => l.startsWith('{') && l.includes('"port"'));
        if (!line) return;
        clearTimeout(late);
        ok(JSON.parse(line));
      });
    }).catch(e => {
      this.stop();
      throw new Error(`The simulator cannot be shown: ${e.message}.`);
    });
    this.url = `http://127.0.0.1:${+said.port}/helper/${encodeURIComponent(this.id)}`;
    await this.dial();
    return this;
  }
  async dial() {
    const ws = new WebSocket(`${this.url.replace('http', 'ws')}/ws`);
    ws.binaryType = 'arraybuffer';
    await new Promise((ok, no) => {
      ws.onopen = ok;
      ws.onerror = () => no(new Error('The simulator does not answer.'));
    });
    this.ws = ws;
    ws.onmessage = e => this.heard(e.data);
    ws.onclose = () => {
      if (this.ws === ws) this.ws = null;
      for (const f of this.wants.values()) f(false);
      this.wants.clear();
    };
  }
  heard(data) {
    if (typeof data === 'string') return;
    const b = Buffer.from(data);
    let d;
    try {
      d = JSON.parse(b.subarray(1).toString());
    } catch {
      return;
    }
    if (b[0] === ACK) {
      this.wants.get(d.ack)?.(d.ok !== false);
      this.wants.delete(d.ack);
    } else if (b[0] === CONFIG && d.width) {
      this.screen = d;
      this.onScreen(d);
    }
  }
  /** Puts one touch or key in. True once the simulator has it. */
  async send(tag, what) {
    await this.up();
    if (!this.ws) await this.dial();
    const silent = tag === TAG.turn || tag === TAG.memory; // these it never answers
    if (silent) return this.ws.send(Buffer.concat([Buffer.from([tag]), Buffer.from(JSON.stringify(what))]));
    const ack = ++this.n;
    this.ws.send(Buffer.concat([Buffer.from([tag]), Buffer.from(JSON.stringify({ ...what, ack }))]));
    return new Promise(ok => {
      const late = setTimeout(() => {
        this.wants.delete(ack);
        ok(false);
      }, 5000);
      this.wants.set(ack, x => {
        clearTimeout(late);
        ok(x);
      });
    });
  }
  async ask(where, { body, signal, ms = 20_000 } = {}) {
    await this.up();
    const until = AbortSignal.timeout(ms);
    return fetch(this.url + where, {
      signal: signal ? AbortSignal.any([signal, until]) : until,
      headers: { authorization: `Bearer ${this.token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
    });
  }
  /** The picture as it changes. It has no end, so it has no time limit either. */
  async stream(kind, signal) {
    await this.up();
    return fetch(`${this.url}/stream.${kind}`, { signal, headers: { authorization: `Bearer ${this.token}` } });
  }
  over() {
    if (this.gone) return;
    this.gone = true;
    this.ws?.close();
    this.onEnd();
  }
  stop() {
    end(this.child);
    this.over();
  }
}
