// Simulators and phones, with made-up tools: nothing here starts one, asks for one or fetches anything.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Desk } from '../src/desk.mjs';
import { Devices, checked, sizeOf, started } from '../src/devices.mjs';
import { pictures, readTree, sdk, word } from '../src/devices/android.mjs';
import { piece, pieces } from '../src/devices/helper.mjs';
import { Ios, crashIn, read, running } from '../src/devices/ios.mjs';
import { keysFor } from '../src/devices/keyboard.mjs';
import { PARTS, fetched } from '../src/devices/parts.mjs';
import { builds, isOf, made, ownerOf } from '../src/devices/project.mjs';
import { address, asDiff, asList, deviceStep, meant, stepOf } from '../src/devices/tool.mjs';
import { cutter, usageOf } from '../public/wire.js';

const nap = ms => new Promise(ok => setTimeout(ok, ms)),
  room = async t => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'dv-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    return dir;
  },
  PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );
const node = (ref, role, label, y, more = {}) => ({
  ref,
  role,
  label,
  value: '',
  name: '',
  off: false,
  x: 20,
  y,
  w: 100,
  h: 40,
  ...more,
});
/** An engine that writes down what it is asked. */
class Fake {
  constructor(list) {
    this.at = list;
    this.did = [];
    this.app = 'com.example.shop';
    this.starts = 0;
    this.nodes = [node('@e1', 'heading', 'Shop', 80), node('@e2', 'button', 'Sign in', 300)];
    for (const k of ['type', 'set', 'press', 'link', 'push', 'touch', 'key', 'install', 'settle', 'reset'])
      this[k] = async (...a) => {
        this.did.push([k, ...a.slice(1)]);
        return k === 'install' ? 'com.example.shop' : undefined;
      };
  }
  async list() {
    return this.at.map(d => ({ ...d }));
  }
  async boot(id) {
    Object.assign(
      this.at.find(d => d.id === id),
      { state: 'on', since: `start ${++this.starts}` },
    );
    this.did.push(['boot', id]);
  }
  async off(id) {
    this.at.find(d => d.id === id).state = 'off';
    this.did.push(['off', id]);
  }
  live() {
    return false;
  }
  drop() {}
  async stream(_id, { take, signal }) {
    this.streams = (this.streams ?? 0) + 1;
    take(2, piece(2, 'picture'));
    await new Promise(ok => signal.addEventListener('abort', ok, { once: true }));
    this.streams--;
  }
  async open(_id, app) {
    this.did.push(['open', app]);
    this.app = app;
    return 77;
  }
  async front() {
    return this.app;
  }
  async shot() {
    return PNG;
  }
  async tree() {
    return { screen: { w: 400, h: 800 }, nodes: this.nodes };
  }
  async tap(_id, ref) {
    this.did.push(['tap', ref]);
    return { added: [node('@e9', 'heading', 'Welcome', 80)], changed: [], removed: ['@e2'] };
  }
  async apps() {
    return [{ app: 'com.example.shop', name: 'Shop', own: true }];
  }
  async lately() {
    return [
      '2026-12-30 00:10:42.123-0600 Shop[12:34] [ui] slow',
      `token=${['sk', 'ant', 'api03', 'a'.repeat(30)].join('-')}`,
      'said',
    ];
  }
  async crash() {
    return this.fell ?? null;
  }
}
const phone = (id, name, more = {}) => ({
    id,
    kind: 'ios',
    name,
    model: 'iPhone 17',
    type: 'phone',
    os: 'iOS 27.2',
    state: 'off',
    since: '',
    ...more,
  }),
  set = async (t, list, more = {}) => {
    const e = new Fake(list),
      devices = new Devices({ data: await room(t), folder: x => x.at, engines: async () => [e], ...more });
    t.after(() => devices.close());
    return { e, devices };
  },
  thread = (more = {}) => ({
    id: 't1',
    at: '/code/shop',
    meta: { access: 'yolo' },
    acts: [],
    guest: () => false,
    name: x => (x === 'ada' ? 'Ada' : x),
    attach() {},
    ...more,
  }),
  use = async (devices, a, t = thread()) => {
    const s = await deviceStep({ devices }, { t, by: 'ada', a, act: {} });
    return s.go ? s.go({}) : s;
  };

test('where a computer has no tools for it, nothing is offered and nothing goes wrong', async t => {
  const none = new Devices({ data: await room(t), engines: async () => [] });
  assert.equal(await none.any(), false);
  assert.deepEqual(none.list(), []);
  assert.deepEqual(await none.view('/code/shop', 't1'), { devices: [], app: '', live: '', pick: '' });
  await none.saw(thread(), {
    kind: 'run',
    id: 'a',
    state: 'running',
    detail: 'xcodebuild',
    at: new Date().toISOString(),
  });
  assert.equal(none.eyes.size, 0);
  assert.equal(none.timer, undefined, 'and nothing ticks');
  await assert.rejects(use(none, { action: 'list' }), /no devices/);
  assert.equal(
    sdk({}, () => false),
    null,
  );
});
test('what simctl lists is read, without watches and without what cannot run', () => {
  const l = read({
    devices: {
      'com.apple.CoreSimulator.SimRuntime.iOS-27-2': [
        {
          udid: 'A',
          name: 'shop iPhone',
          state: 'Booted',
          isAvailable: true,
          lastBootedAt: 'x',
          deviceTypeIdentifier: 'com.apple.CoreSimulator.SimDeviceType.iPhone-17',
        },
        { udid: 'B', name: 'Old', state: 'Shutdown', isAvailable: false, deviceTypeIdentifier: 'x.iPhone-8' },
        { udid: 'C', name: 'iPad', state: 'Shutdown', deviceTypeIdentifier: 'x.iPad-Pro-11-inch-M5' },
      ],
      'com.apple.CoreSimulator.SimRuntime.watchOS-27-2': [
        { udid: 'W', name: 'Watch', state: 'Booted', deviceTypeIdentifier: 'x.Apple-Watch' },
      ],
    },
  });
  assert.deepEqual(
    l.map(d => [d.id, d.os, d.type, d.state, d.since]),
    [
      ['A', 'iOS 27.2', 'phone', 'on', 'x'],
      ['C', 'iOS 27.2', 'tablet', 'off', ''],
    ],
  );
});
test("a project's own device comes first, then one that is on, and never one of another project", async t => {
  assert.equal(ownerOf({ name: 'shoes-ios iPhone 2' }), 'shoesios');
  assert.equal(ownerOf({ name: 'iPhone 17 Pro' }), '');
  assert.equal(isOf({ name: 'shop iPhone' }, '/code/shop'), true);
  const list = [
      phone('other', 'shoes iPhone', { state: 'on', since: '1' }),
      phone('pro', 'iPhone 17 Pro', { model: 'iPhone 17 Pro' }),
      phone('plain', 'iPhone 17'),
      phone('own', 'shop iPhone'),
    ],
    { devices } = await set(t, list);
  assert.equal((await devices.prefer('/code/shop')).id, 'own');
  assert.equal((await devices.prefer('/code/else')).id, 'plain', 'the plain one, and not what is on for somebody else');
  list[1].state = 'on';
  await devices.look(true);
  assert.equal((await devices.prefer('/code/else')).id, 'pro');
  assert.equal(devices.foreign(list[0], '/code/shop'), 'shoes');
});
test('only what Huddl started is turned off, and only once nobody has needed it for a while', async t => {
  let now = 1e6;
  const list = [phone('a', 'iPhone 17'), phone('b', 'iPhone Air', { state: 'on', since: 'theirs' })],
    { e, devices } = await set(t, list, { now: () => now, rest: 1000, idle: 5000 });
  await devices.boot('a');
  await assert.rejects(devices.shut('b'), /was on already/);
  devices.use('b');
  now += 3000;
  await devices.sweep();
  assert.equal(list[0].state, 'on', 'not yet');
  now += 9000;
  await devices.look(true);
  await devices.sweep();
  assert.deepEqual([list[0].state, list[1].state], ['off', 'on']);
  // Started by Huddl, then started again by somebody else: it is theirs.
  await devices.boot('a');
  Object.assign(list[0], { since: 'somebody else' });
  assert.equal((await devices.look(true)).find(d => d.id === 'a').ours, false);
  now += 99_000;
  await devices.sweep();
  assert.equal(list[0].state, 'on');
  assert.equal(e.did.filter(d => d[0] === 'off').length, 1);
});
test('what it started is still known after Huddl was closed', async t => {
  const list = [phone('a', 'iPhone 17')],
    { e, devices } = await set(t, list);
  await devices.boot('a');
  devices.close();
  const again = new Devices({ data: path.dirname(devices.data), engines: async () => [e] });
  t.after(() => again.close());
  assert.equal((await again.look(true))[0].ours, true);
});
test('the picture is read only while somebody looks', async t => {
  const { e, devices } = await set(t, [phone('a', 'iPhone 17', { state: 'on', since: '1' })]),
    got = [],
    look = await devices.watch('a', { key: 'k', take: b => got.push(b) });
  await nap(20);
  assert.equal(e.streams, 1);
  assert.equal(got[0][4], 9, 'first how things are');
  assert.ok(got.some(b => b[4] === 2));
  devices.drive('a', { by: 'ada', name: 'Ada', doing: 'Pressing', x: 0.5, y: 0.25 });
  assert.equal(JSON.parse(got.at(-1).subarray(5)).wheel.y, 0.25);
  look.stop();
  await nap(20);
  assert.equal(e.streams, 0);
  const n = got.length;
  devices.drive('a', { by: 'ada' });
  assert.equal(got.length, n);
});
test('the user takes it with a touch, and a model waits until it is handed back', async t => {
  const { e, devices } = await set(t, [phone('a', 'iPhone 17', { state: 'on', since: '1' })]);
  await devices.input('a', [{ type: 'begin', x: 0.1, y: 0.1 }]);
  assert.equal(devices.has('a'), false, 'nobody else was there, so there is nothing to take');
  await devices.mine('a', { by: 'ada' });
  await devices.input('a', [{ type: 'end', x: 0.1, y: 0.1 }]);
  assert.equal(devices.has('a'), true);
  await assert.rejects(devices.mine('a', { by: 'ada' }, 10), /own hands/);
  setTimeout(() => devices.give('a'), 50);
  await devices.mine('a', { by: 'ada' }, 2000);
  assert.equal(e.did.filter(d => d[0] === 'touch').length, 2);
});
test('from the page come touches, keys and text, and nothing else', () => {
  assert.deepEqual(checked({ type: 'move', x: 2, y: -1, evil: 1 }), { type: 'move', x: 1, y: 0 });
  assert.deepEqual(checked({ type: 'begin', x: 0.5, y: 0.5, x2: 0.1, y2: 0.2 }).x2, 0.1);
  for (const bad of [
    null,
    {},
    { type: 'exec', x: 0, y: 0 },
    { type: 'move', x: '1', y: 0 },
    { usage: 999, type: 'down' },
  ])
    assert.equal(checked(bad), null);
  assert.equal(checked({ text: 'x'.repeat(3000) }), null);
});
test('hearing when an app was started works like any other event, and says who, where and what', async t => {
  const { devices } = await set(t, [phone('a', 'iPhone 17', { state: 'on', since: '1' })]),
    heard = [];
  devices.on('ran', x => heard.push(x));
  await use(devices, { action: 'open', app: 'com.example.shop' });
  assert.deepEqual(heard, [
    { id: 'a', name: 'iPhone 17', app: 'com.example.shop', folder: '/code/shop', thread: 't1', by: 'ada' },
  ]);
  const { bytes, w, h, app } = await devices.shot('a');
  assert.deepEqual([bytes.length > 0, w, h, app], [true, 1, 1, 'com.example.shop']);
});
const U = '06DFA400-56E3-41F5-9365-F13E6DBFFDC6',
  row = (pid, when, app = 'Shop', bin = app) =>
    ` ${pid} ${when} /Users/me/Library/Developer/CoreSimulator/Devices/${U}/data/Containers/Bundle/Application/AB-12/${app}.app/${bin}`;
// Simulators only exist on a Mac, and so do the paths of what runs in them.
const onMac = { skip: process.platform === 'win32' && 'there are no simulators on Windows' };
test('an app a model started in its own shell is noticed once, and only while a command runs', onMac, async t => {
  const now = new Date(),
    at = `${now.toDateString().slice(0, 10).replace(/ 0/, '  ')} ${now.toTimeString().slice(0, 8)} ${now.getFullYear()}`,
    ps = [row(5, 'Mon Jan  5 10:00:00 2026', 'Old'), row(7, at), row(8, at, 'Shop', 'ShopWidget')].join('\n');
  assert.deepEqual(
    started(ps).map(p => [p.pid, p.name, p.id]),
    [
      [5, 'Old', U],
      [7, 'Shop', U],
    ],
    'the parts of an app are not apps',
  );
  let asked = 0;
  const { devices } = await set(t, [phone(U, 'iPhone 17', { state: 'on', since: '1' })], {
      ps: async () => {
        asked++;
        return ps;
      },
    }),
    heard = [];
  devices.peekMs = 5;
  devices.on('ran', x => heard.push(x));
  const act = { kind: 'run', id: 'c', by: 'bo', state: 'running', at: now.toISOString() };
  await devices.saw(thread(), { ...act, detail: 'git status' });
  await nap(20);
  assert.equal(asked, 0, 'a command that has nothing to do with it costs nothing');
  await devices.saw(thread(), { ...act, detail: 'xcrun simctl launch booted com.example.shop' });
  await nap(60);
  devices.eyes.clear();
  await nap(20);
  const n = asked;
  await nap(30);
  assert.equal(asked, n, 'nobody at work, nothing asked');
  if (process.platform !== 'darwin') return;
  assert.deepEqual(
    heard.map(x => [x.id, x.app, x.by, x.thread, x.folder]),
    [[U, 'Shop', 'bo', 't1', '/code/shop']],
  );
});

test('a model reads the screen as short lines, without the clock and what lies outside', () => {
  const nodes = [
    node('@e1', 'text', '9:41 AM', 10, { h: 20 }),
    node('@e2', 'group', '', 0),
    node('@e3', 'button', 'Sign in', 300),
    node('@e4', 'text', 'Sign in', 300),
    node('@e5', 'field', '', 400, { name: 'email', value: 'a@b.co' }),
    node('@e6', 'button', 'Far below', 900),
    node('@e7', 'button', 'Pay', 500, { off: true }),
  ];
  assert.deepEqual(asList({ screen: { w: 400, h: 800 }, nodes }), [
    '@e3 button Sign in',
    '@e5 field email = a@b.co',
    '@e7 button Pay (off)',
  ]);
  assert.match(
    asList({ screen: {}, nodes: Array.from({ length: 200 }, (_, i) => node(`@e${i}`, 'text', `Row ${i}`, 99 + i)) }).at(
      -1,
    ),
    /^and 110 more/,
  );
  assert.equal(
    asDiff({ added: [node('@e8', 'text', 'Hi', 99)], changed: [], removed: [1, 2] }),
    '+ @e8 text Hi\n- 2 gone',
  );
  assert.equal(asDiff(null), '');
  const tree = { nodes };
  assert.equal(meant(tree, 'e3').ref, '@e3');
  assert.equal(meant(tree, 'sign in').ref, '@e3', 'what can be pressed before what is only text');
  assert.equal(meant(tree, 'email').ref, '@e5');
  assert.equal(meant(tree, 'nothing'), null);
});
test('a model presses, writes and goes through steps, and hears what changed', async t => {
  const { e, devices } = await set(t, [phone('a', 'iPhone 17', { state: 'on', since: '1' })]);
  const tap = await use(devices, { action: 'tap', on: 'Sign in' });
  assert.equal(tap.content[0].text, 'Pressed Sign in\n+ @e9 heading Welcome\n- 1 gone');
  assert.deepEqual(e.did, [['tap', '@e2']]);
  const run = await use(devices, {
    action: 'run',
    steps: [{ tap: 'Sign in' }, { type: 'x', on: 'Shop' }, { tap: '@e55' }],
  });
  assert.equal(run.isError, true);
  assert.match(
    run.content[0].text,
    /1\. Pressed Sign in\n2\. Typed "x"\nStep 3 did not work: "@e55" is not on the screen/,
  );
  const look = await use(devices, { action: 'look' });
  assert.equal(look.content.length, 1, 'no picture unless it is asked for');
  assert.equal((await use(devices, { action: 'look', picture: true })).content[1].type, 'image');
  const logs = (await use(devices, { action: 'logs' })).content[0].text;
  assert.match(logs, /^00:10:42 \[ui\] slow\n/);
  assert.doesNotMatch(logs, /api03-aaa/);
  e.fell = { app: 'com.example.shop', name: 'Shop', why: 'SIGTRAP', where: ['V.load()'], at: 5 };
  devices.crashes.set('a', 1);
  const fell = await use(devices, { action: 'look' });
  assert.match(fell.content[0].text, /Shop crashed: SIGTRAP\n {2}in V.load\(\)/);
  assert.equal(fell.isError, true);
});
test('steps are written the short way, and links that read files or run something are refused', () => {
  assert.deepEqual(stepOf({ type: 'x', on: 'Email' }), { on: 'Email', kind: 'type', text: 'x' });
  assert.deepEqual(stepOf({ set: { look: 'dark' } }), { kind: 'set', look: 'dark' });
  assert.throws(() => stepOf({ shell: 'rm' }), /A step is one of/);
  assert.equal(address('shop://cart?id=1'), 'shop://cart?id=1');
  for (const bad of ['file:///etc/passwd', 'javascript:alert(1)', 'no link', '-x', 'https://a b'])
    assert.throws(() => address(bad), /not a link/);
});
test('it follows how a thread is allowed to work, and a thread with a guest never gets it', async t => {
  const { devices } = await set(t, [
      phone('a', 'iPhone 17', { state: 'on', since: '1' }),
      phone('b', 'shoes iPhone', { state: 'on', since: '2' }),
    ]),
    passes = async (access, a) => {
      const x = thread({ meta: { access } });
      return Desk.prototype.passes(x, (await deviceStep({ devices }, { t: x, by: 'ada', a, act: {} })).act);
    };
  // blank() gives every act its list of warnings; these have their own.
  assert.equal(await passes('yolo', { action: 'tap', on: 'x' }), true);
  assert.equal(await passes('yolo', { action: 'tap', on: 'x', device: 'shoes iPhone' }), true);
  assert.equal(await passes('ask', { action: 'tap', on: 'x' }), false);
  assert.equal(await passes('ask', { action: 'look' }), true, 'only reading');
  assert.equal(await passes('auto', { action: 'tap', on: 'x' }), true);
  assert.equal(await passes('auto', { action: 'tap', on: 'x', device: 'shoes iPhone' }), false, "another project's");
  await assert.rejects(use(devices, { action: 'look' }, thread({ guest: () => true })), /no devices/);
  await assert.rejects(use(devices, { action: 'off' }), /not started by Huddl/);
  await assert.rejects(use(devices, { action: 'erase' }), /^Error: Actions: /);
});
test('a second simulator is not started while another one is in use', async t => {
  const { e, devices } = await set(t, [
    phone('a', 'shoes iPhone', { state: 'on', since: '1' }),
    phone('b', 'shop iPhone'),
  ]);
  await assert.rejects(
    use(devices, { action: 'open', app: 'com.example.shop' }),
    /only one runs at a time.*leave it alone/,
  );
  assert.deepEqual(e.did, []);
});

test('the part that shows a simulator is taken only when it is exactly the one that was meant', async t => {
  const root = await room(t);
  await assert.rejects(fetched(root, { get: async () => Buffer.from('else') }), /not the file it should be/);
  assert.deepEqual(await readdir(root), [], 'and nothing of it stays');
  const asked = [],
    sums = PARTS.map(p => p.sum);
  t.after(() => {
    for (const [i, p] of PARTS.entries()) p.sum = sums[i];
  });
  for (const p of PARTS) p.sum = createHash('sha512').update(p.name).digest('base64');
  const main = await fetched(root, {
    get: async url => {
      asked.push(url);
      return Buffer.from(url.includes('/ws/') ? 'ws' : 'serve-sim');
    },
    tar: async (_, a) => {
      await mkdir(path.join(a[3], 'dist'), { recursive: true });
      await writeFile(path.join(a[3], 'dist/serve-sim.js'), '');
    },
  });
  assert.ok(existsSync(main));
  assert.ok(asked.every(u => /^https:\/\/registry\.npmjs\.org\/.+-\d+\.\d+\.\d+\.tgz$/.test(u)));
  assert.equal(await fetched(root, { get: () => assert.fail('it is there already') }), main);
});
test('pieces of a stream come out whole however they were cut, here and in the page', () => {
  const all = Buffer.concat([piece(2, 'one'), piece(9, '{"a":1}'), piece(3, 'x'.repeat(500))]);
  for (const size of [1, 3, 7, 1000]) {
    const a = [],
      b = [],
      eat = pieces((tag, x) => a.push([tag, String(x.subarray(5))])),
      cut = cutter((tag, x) => b.push([tag, Buffer.from(x).toString()]));
    for (let i = 0; i < all.length; i += size) {
      eat(new Uint8Array(all.subarray(i, i + size)));
      cut(new Uint8Array(all.subarray(i, i + size)));
    }
    assert.deepEqual(
      a.map(x => x[0]),
      [2, 9, 3],
    );
    assert.deepEqual(a, b);
  }
  assert.throws(() => pieces(() => {})(Buffer.from([255, 255, 255, 255, 1])), /not a picture stream/);
});
test('keys are told apart, and letters no key has go another way', () => {
  assert.equal(usageOf('KeyA'), 4);
  assert.equal(usageOf('Digit0'), 39);
  assert.ok(keysFor('text', 'aB!').length > 6);
  assert.equal(keysFor('text', 'é'), null);
});
test('what a crash report says about this simulator is told, any other is left alone', () => {
  const report = id =>
    `${JSON.stringify({ app_name: 'Shop', bundleID: 'com.example.shop' })}\n${JSON.stringify({
      procName: 'Shop',
      procPath: `/Users/me/Library/Developer/CoreSimulator/Devices/${id}/data/x/Shop.app/Shop`,
      exception: { type: 'EXC_BREAKPOINT', signal: 'SIGTRAP' },
      faultingThread: 0,
      usedImages: [{ name: 'Shop' }, { name: 'UIKit' }],
      threads: [
        {
          frames: [
            { imageIndex: 1, symbol: 'send' },
            { imageIndex: 0, symbol: 'V.load()', sourceFile: 'V.swift', sourceLine: 9 },
          ],
        },
      ],
    })}`;
  if (path.sep === '/')
    assert.deepEqual(crashIn(report(U), U), {
      app: 'com.example.shop',
      name: 'Shop',
      why: 'EXC_BREAKPOINT, SIGTRAP',
      where: ['V.load() (V.swift:9)'],
    });
  assert.equal(crashIn(report('ELSE'), U), null);
  assert.equal(crashIn('no report', U), null);
});
test('names and files that are no apps never reach the tools', async t => {
  const e = new Ios({ data: await room(t), tool: '/nowhere/simctl' });
  await assert.rejects(e.open('a', '--help'), /not the name of an app/);
  await assert.rejects(e.install('a', '/etc/hosts'), /not an app for a simulator/);
  assert.deepEqual(
    running(`${row(3, '').trim()}\n4 /usr/bin/login`).map(p => p.pid),
    path.sep === '/' ? [3] : [],
  );
});

test('an Android screen is read with references that stay, and its text can not leave the quotes', () => {
  const xml = (label, more = '') =>
      `<hierarchy><node class="android.widget.FrameLayout" bounds="[0,0][1080,2400]"/><node text="${label}" resource-id="com.x:id/go" class="android.widget.Button" clickable="true" enabled="true" bounds="[40,100][400,220]"/>${more}</hierarchy>`,
    known = new Map(),
    a = readTree(xml('Tom &amp; Go'), known),
    b = readTree(
      xml('Tom &amp; Go', '<node text="New" class="android.widget.TextView" bounds="[0,300][90,340]"/>'),
      known,
    );
  assert.deepEqual(a.screen, { w: 1080, h: 2400 });
  assert.deepEqual([a.nodes[0].role, a.nodes[0].label, a.nodes[0].name], ['button', 'Tom & Go', 'go']);
  assert.equal(b.nodes[0].ref, a.nodes[0].ref);
  assert.notEqual(b.nodes[1].ref, a.nodes[0].ref);
  assert.equal(word("it's; rm -rf $HOME"), `'it'\\''s; rm -rf $HOME'`);
});
test('the film of an Android phone comes apart into pictures', async () => {
  const unit = (kind, ...b) => Buffer.from([0, 0, 0, 1, kind, ...b]),
    got = [],
    eat = pictures(tag => got.push(tag), 5),
    all = Buffer.concat([unit(0x67, 1, 1), unit(0x68, 2, 2), unit(0x65, 3, 3), unit(0x41, 4, 4), unit(0x41, 5, 5)]);
  for (let i = 0; i < all.length; i += 4) eat(all.subarray(i, i + 4));
  await nap(30);
  assert.deepEqual(got, [5, 6, 6]);
});
test('what a folder is for and what was built in it', async t => {
  const at = await room(t),
    app = path.join(at, 'build/ios/iphonesimulator/Runner.app');
  assert.equal(await made(at), '');
  await writeFile(path.join(at, 'package.json'), '{"dependencies":{"expo":"1"}}');
  assert.equal(await made(at), 'both');
  await mkdir(app, { recursive: true });
  await mkdir(path.join(at, 'build/ios/iphonesimulator/ShopUITests-Runner.app'), { recursive: true });
  await mkdir(path.join(at, 'build/Mac.app/Contents'), { recursive: true });
  assert.deepEqual(
    (await builds(at, path.join(at, 'none'))).map(b => [b.name, b.kind]),
    [['Runner', 'ios']],
    'not what runs tests, and not one for the Mac',
  );
});
test('the size of a picture is read from the picture', () => {
  assert.deepEqual(sizeOf(PNG), { w: 1, h: 1 });
  assert.deepEqual(sizeOf(Buffer.from('nothing at all')), { w: 0, h: 0 });
});
test('the page does not open its style or a stream before a device is shown', async () => {
  const js = await readFile(new URL('../public/device.js', import.meta.url), 'utf8'),
    html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /device\.css/);
  assert.match(js, /export async function devices\(\)/);
  assert.match(js, /export function mountDevice\(box, bar, id\)/);
});

test('a phone a test in a terminal turned on is turned off once nobody needs it, never during a test', async t => {
  let now = 1e6;
  const list = [phone('ID-1', 'iPhone 17'), phone('ID-2', 'iPhone 17 Pro'), phone('ID-3', 'iPhone Air')],
    { devices } = await set(t, list, { now: () => now, rest: 1000, idle: 5000 }),
    on = i => Object.assign(list[i], { state: 'on', since: `s${i}` }),
    state = () => list.map(d => d.state).join(' ');
  const after = await devices.during("xcodebuild test -destination 'platform=iOS Simulator,name=iPhone 17 Pro'");
  on(1);
  on(2); // the user opens another one meanwhile
  now += 60_000;
  await devices.look(true);
  await devices.sweep();
  assert.equal(state(), 'off on on', 'a long test keeps its phone');
  await after();
  assert.deepEqual(
    (await devices.look(true)).map(d => !!d.ours),
    [false, true, false],
    'only the one the test named',
  );
  now += 9000;
  await devices.sweep();
  assert.equal(state(), 'off off on');
});
