// Stand-ins for the models: `node --import ./bench/cast.mjs server.mjs`. The real server runs, but whoever answers in it is made up here: they write at an even pace, take a step now and then, and reach nothing and nobody.
import http from 'node:http';
import { registerHooks } from 'node:module';

const here = import.meta.url;
registerHooks({
  resolve: (what, how, next) =>
    /(^|\/)src\/providers\.mjs$|^\.\.?\/providers\.mjs$/.test(what)
      ? { url: `${here}?cast`, format: 'module', shortCircuit: true }
      : next(what, how),
});

// Counts what goes out on the lines to the pages. Whoever started this server asks for it.
if (process.send && !http.sent) {
  http.sent = {};
  const write = http.ServerResponse.prototype.write;
  http.ServerResponse.prototype.write = function (d, ...more) {
    if (typeof d === 'string' && d.includes('event: '))
      for (const one of d.split('\n\n')) {
        const kind = one.match(/^event: (.*)$/m)?.[1];
        if (!kind) continue;
        http.sent[kind] ??= { n: 0, bytes: 0 };
        http.sent[kind].n++;
        http.sent[kind].bytes += Buffer.byteLength(one) + 2;
      }
    return write.call(this, d, ...more);
  };
  // What it used itself comes along, which is the same on every system.
  process.on('message', () => {
    const { user, system } = process.cpuUsage();
    process.send({ sent: http.sent, cpu: (user + system) / 1000, memory: process.memoryUsage().rss / 1e6 });
  });
  process.channel.unref();
}

const wait = ms => new Promise(r => setTimeout(r, ms)),
  // How fast a quick model writes, and how often one of them does something.
  EVERY = 40,
  LETTERS = 10,
  STEP = 2200,
  LONG = 9000;
const WORDS =
  'the page opens with the menu and the prices stand next to it so nobody has to look twice while the list below keeps its order and every row says what it is for'.split(
    ' ',
  );
// The same words every time, so two runs draw the same thing.
export const prose = (seed, n) => {
  let s = `## Part ${seed}\n\n`,
    i = seed * 7;
  while (s.length < n) {
    const k = i++ % 61;
    s += `${WORDS[(i * 5 + seed) % WORDS.length]}${k === 20 ? '.\n\n- **One thing**: ' : k === 34 ? '\n- `price.mjs` holds it, see #1. ' : k === 60 ? '.\n\n' : ' '}`;
  }
  return s.slice(0, n);
};
const STEPS = [
  { kind: 'tool', title: 'Look at the menu', tool: 'look', detail: 'menu' },
  { kind: 'tool', title: 'Try the page', tool: 'try', detail: 'page' },
  { kind: 'tool', title: 'Search for prices', tool: 'find', detail: 'prices' },
];

// What a turn used, made up like everything here. Not everybody says it, as in life.
let book = { turn: () => () => {} };
export const steady = ask => ask();
export const keepBook = b => {
  book = b;
};
const TELL = new Set(['claude', 'codex', 'opencode']);
class Actor {
  constructor(seat) {
    Object.assign(this, { seat, fresh: true, n: 0, cut: false });
  }
  get load() {
    return { size: 200_000, used: 20_000 + this.n * 900 };
  }
  reset() {
    this.fresh = true;
  }
  close() {}
  abort() {
    this.cut = true;
  }
  async turn(_, onText = () => {}) {
    this.fresh = false;
    this.cut = false;
    const seed = ++this.n + (this.seat.id?.charCodeAt(0) ?? 0),
      all = prose(seed, LONG),
      from = Date.now(),
      bill = book.turn(this.seat);
    let steps = 0;
    for (;;) {
      await wait(EVERY);
      if (this.cut) throw new Error('stopped');
      const ms = Date.now() - from,
        n = Math.round((ms / EVERY) * LETTERS);
      if (this.seat.permit && ms > (steps + 1) * STEP) {
        const key = `${this.n}-${++steps}`;
        this.seat
          .permit({ ...STEPS[steps % STEPS.length], why: 'See that it holds', key, args: {} })
          .then(() => wait(700))
          .then(() => this.seat.over?.(key, { ok: steps % 5 !== 0, out: 'It holds.\n'.repeat(20) }));
      }
      onText(all.slice(0, n));
      if (n < LONG) continue;
      bill({ used: TELL.has(this.seat.provider) ? { in: 900, hit: 20_000 + seed, make: 400, out: 2_250 } : null });
      return all;
    }
  }
}
const rpc = () => ({ ensure: async () => {}, call: async () => ({}), kill() {}, renew() {}, turns: new Map() });
export const onPaid = () => {},
  FORKS = new Set();
export class Providers {
  constructor(cwd) {
    Object.assign(this, { cwd, warm: {}, rpc: { codex: rpc(), kimi: rpc(), opencode: rpc() }, spent: () => false });
  }
  agent(seat) {
    return new Actor(seat);
  }
  ready() {
    return true;
  }
  async ask() {
    return 'PASS';
  }
  async catalog() {
    return ['claude', 'codex', 'cursor', 'kimi', 'opencode'].map(id => ({
      id,
      name: id,
      ready: true,
      models: [{ id: 'm', name: 'Made up', efforts: [] }],
    }));
  }
  async efforts() {
    return [];
  }
  async probe() {
    return [];
  }
  soon() {}
  key() {}
  unkey() {}
  renew() {}
  kill() {}
}
