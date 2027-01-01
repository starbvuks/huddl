// Somebody new: they see what they connected themselves and nothing else, and a sign-in that is blocked finds another way.
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { Setup, askedIn, callName } from '../src/setup.mjs';
import { spelled, troubleOf } from '../public/accounts.js';
import { Providers } from '../src/providers.mjs';
import { atHand, reseat } from '../src/app/threads.mjs';

const unix = { skip: process.platform === 'win32' && 'the stand-in is a shell script' };
const here = new URL('.', import.meta.url).pathname;

async function fake(t) {
  const dir = await mkdtemp(path.join(here, '.tmp-'));
  await mkdir(path.join(dir, 'bin'));
  const exe = path.join(dir, 'bin/freshai');
  await writeFile(
    exe,
    `#!/bin/sh
case "$*" in
  status) [ -f ${dir}/silent ] && sleep 5; [ -f ${dir}/in ] || exit 1;;
  login) [ -f ${dir}/mute ] && exec sleep 30; echo "Port 127.0.0.1:1455 is already in use" >&2; exit 1;;
  "login --code") printf '1. Open this link\\n   https://auth.example.com/device\\n2. Enter this one-time code (expires in 15 minutes)\\n   ABCD-EF123\\n'
    while [ ! -f ${dir}/typed ]; do sleep 0.05; done; touch ${dir}/in;;
esac
`,
  );
  await chmod(exe, 0o755);
  const was = process.env.PATH;
  process.env.PATH = `${dir}/bin:${was}`;
  t.after(async () => {
    process.env.PATH = was;
    await rm(dir, { recursive: true, force: true });
  });
  return dir;
}
const until = async f => {
  for (let i = 0; i < 300; i++) {
    const x = await f();
    if (x) return x;
    await new Promise(r => setTimeout(r, 20));
  }
  throw new Error('never happened');
};

test('the code of a sign-in by code is found, with what it says about it in between', () => {
  const said =
    'Open https://auth.openai.com/codex/device\nEnter this one-time code (expires in 15 minutes)\n   ABCD-EF123\n';
  assert.deepEqual(askedIn(said), { url: 'https://auth.openai.com/codex/device', code: 'ABCD-EF123' });
});

test('a sign-in whose way back is blocked goes on with a code by itself', unix, async t => {
  const dir = await fake(t),
    { run } = await import('../src/platform.mjs'),
    s = new Setup(dir, () => [], {
      fresh: {
        name: 'Fresh',
        sub: '',
        cmd: 'freshai',
        mac: 'false',
        login: 'freshai login',
        byCode: 'freshai login --code',
        signed: async () => !!(await run('freshai', ['status'])),
      },
    }),
    get = async () => (await s.status())[0];
  assert.deepEqual(await s.connected(), []);
  s.connect('fresh');
  const x = await until(async () => {
    const x = await get();
    return x.way?.code && x;
  });
  assert.equal(x.way.step, 'signin');
  assert.equal(x.way.byCode, true);
  assert.equal(x.way.url, 'https://auth.example.com/device');
  await writeFile(path.join(dir, 'typed'), '');
  await until(async () => (await get()).ready);
  assert.deepEqual(await s.connected(), ['fresh']);
});

test('a sign-in that says nothing at all goes on with a code', unix, async t => {
  const dir = await fake(t);
  await writeFile(path.join(dir, 'mute'), '');
  const s = new Setup(dir, () => [], {
    fresh: {
      name: 'Fresh',
      sub: '',
      cmd: 'freshai',
      mac: 'false',
      login: 'freshai login',
      byCode: 'freshai login --code',
      signed: async () => false,
    },
  });
  s.patience = 300;
  s.connect('fresh');
  const x = await until(async () => {
    const x = (await s.status())[0];
    return x.way?.code && x;
  });
  assert.equal(x.way.byCode, true);
  s.cancel('fresh');
});

test('a tool that does not answer stays as it was, one that says no is out', unix, async t => {
  const dir = await fake(t),
    { run } = await import('../src/platform.mjs'),
    s = new Setup(dir, () => [], {
      fresh: { cmd: 'freshai', signed: async () => !!(await run('freshai', ['status'], { timeout: 300 })) },
    });
  await writeFile(path.join(dir, 'in'), '');
  assert.deepEqual(await s.connected(), ['fresh']);
  s.good = {};
  await writeFile(path.join(dir, 'silent'), '');
  assert.deepEqual(await s.connected(), ['fresh'], 'too busy to answer is not signed out');
  assert.equal(s.out.fresh, false);
  await rm(path.join(dir, 'silent'));
  await rm(path.join(dir, 'in'));
  s.good = {};
  assert.deepEqual(await s.connected(), []);
  assert.equal(s.out.fresh, true);
});

test('an engine that is only lent does not count as connected until the person asks for it', unix, async t => {
  const dir = await fake(t),
    s = new Setup(dir, () => [], { fresh: { name: 'Fresh', cmd: 'freshai', free: true, signed: async () => true } });
  await mkdir(s.dir, { recursive: true });
  await writeFile(s.loan('fresh'), '');
  assert.deepEqual(await s.connected(), []);
  s.connect('fresh');
  await until(async () => (await s.connected()).length);
  assert.equal(existsSync(s.loan('fresh')), false);
});

test('models are asked only of what is connected', async () => {
  const asked = [],
    p = {
      added: new Map(),
      rpc: { codex: { ensure: async () => asked.push('codex'), quiet() {}, call: async () => ({ data: [] }) } },
      acpModels: async id => {
        asked.push(id);
        return [];
      },
    };
  const catalog = await Providers.prototype.catalog.call(p, [], ['codex']);
  assert.deepEqual(
    catalog.map(x => x.id),
    ['codex'],
  );
  assert.deepEqual(asked, ['codex']);
  assert.deepEqual(await Providers.prototype.catalog.call(p, [], []), []);
});

test('two of one maker get names of their own and the colour of the maker', () => {
  assert.equal(callName('GPT-6.3 Sol', 'Codex'), 'Sol');
  assert.equal(callName('Sonnet 5.6', 'Claude'), 'Sonnet');
  assert.equal(callName('OpenCode Zen / Muse Ember', 'Muse'), 'Ember');
  assert.equal(callName('K3.1 Pro', 'K3.1'), 'K3.1 2');
  assert.equal(callName('OpenCode Zen / Big Pickle'), 'Big Pickle');
  assert.equal(callName('DeepSeek V4.1 Flash 1214 Free', 'Big Pickle'), 'DeepSeek');
  const s = new Setup('/nowhere', () => null),
    seats = s.lineup(
      [
        {
          id: 'codex',
          models: [
            { id: 'a', name: 'GPT-6.3 Astra' },
            { id: 'b', name: 'GPT-6.3 Sol' },
          ],
        },
      ],
      [
        { id: 'claude', name: 'Claude', provider: 'claude', model: 'x' },
        { id: 'codex', name: 'Codex', provider: 'codex', model: 'a' },
      ],
      [{ id: 'codex', ready: true }],
    );
  assert.deepEqual(
    seats.map(x => [x.name, x.provider]),
    [
      ['Codex', 'codex'],
      ['Sol', 'codex'],
    ],
  );
  assert.equal(seats[0].color, 1);
  assert.notEqual(seats[1].color, 0, 'the colour of Claude is left for Claude');
});

test('who cannot answer says why in plain words, and where to put it right', () => {
  assert.match(
    troubleOf("API Error: Opus 5.6's safeguards flagged this message (https://x)", 'Claude').says,
    /^The safety check of Claude stopped/,
  );
  assert.deepEqual(troubleOf('unexpected status 401 Unauthorized: {"error":{"message":"x"}}', 'Codex'), {
    says: 'Codex is signed out.',
    fix: 'Sign in',
  });
  assert.equal(troubleOf('spawn codex ENOENT', 'Codex').fix, 'Set it up');
  assert.equal(troubleOf('Please run /login', 'Claude').says, 'Claude is signed out.');
  assert.equal(troubleOf('Unauthorized', 'DeepSeek', true).fix, 'Check the key');
  assert.deepEqual(troubleOf('400 {"detail":"This model needs a newer Codex."}', 'Codex'), {
    says: 'This model needs a newer Codex.',
  });
  assert.deepEqual(troubleOf('You have hit your usage limit until 5 PM', 'Codex'), {
    says: 'You have hit your usage limit until 5 PM',
  });
});

test('a model that cannot be looked up is still spelled properly', () => {
  assert.equal(spelled('gpt-6.3-sol'), 'GPT-6.3 Sol');
  assert.equal(spelled('claude-opus-5-6'), 'Opus 5.6');
  assert.equal(spelled('kimi-code/k3.1-pro'), 'K3.1 Pro');
  assert.equal(spelled(undefined), '');
});

test('a new thread starts with whoever can answer here', () => {
  const usual = ['claude', 'codex', 'mine'].map(id => ({ id, name: id, provider: id, model: 'm' })),
    app = (out, catalog = null, list = []) => ({
      setup: { out, lineup: Setup.prototype.lineup },
      settings: { now: { lineup: usual } },
      catalog,
      keys: { list },
    }),
    who = a => atHand(a).map(s => s.provider);
  assert.deepEqual(who(app({})), ['claude', 'codex', 'mine'], 'nobody was asked yet');
  assert.deepEqual(who(app({ claude: false, codex: true })), ['claude', 'mine'], 'who is signed out stays away');
  assert.equal(atHand(app({ claude: true }))[0].color, 1, 'and nobody takes their colour');
  const out = { claude: true, codex: true, mine: true };
  assert.deepEqual(who(app(out, [])), ['claude', 'codex', 'mine'], 'with nobody at all it says so in the thread');
  const key = { id: 'k1', name: 'Checker' };
  assert.deepEqual(who(app(out, [{ ...key, models: [{ id: 'echo-1', name: 'Echo' }] }], [key])), ['k1']);
});

test('a thread nobody has written in follows who was connected, any other stays as it is', () => {
  const usual = ['claude', 'codex'].map(id => ({ id, name: id, provider: id, model: 'm' })),
    thread = (seats, more = {}, messages = []) => ({
      messages,
      meta: { seats, ...more },
      people(l) {
        this.meta.seats = l;
      },
    }),
    fresh = thread(usual),
    used = thread(usual, {}, [{ n: 1 }]),
    dm = thread(usual, { side: 'x', dm: true }),
    picked = thread([usual[1], { ...usual[0], id: 'mine' }]),
    all = [fresh, used, dm, picked],
    app = {
      setup: { out: { claude: true, codex: true }, lineup: Setup.prototype.lineup },
      settings: { now: { lineup: usual } },
      catalog: [],
      keys: { list: [] },
      threads: new Map(all.map((t, i) => [i, t])),
    },
    who = () => all.map(t => t.meta.seats.map(s => s.id).join());
  const as = who();
  reseat(app);
  assert.deepEqual(who(), as, 'nobody connected: it stays, and says so');
  app.setup.out.codex = false;
  reseat(app);
  assert.deepEqual(who(), ['codex', ...as.slice(1)]);
  app.setup.out.claude = false;
  reseat(app);
  assert.deepEqual(who(), as, 'and grows again with the next one');
});
