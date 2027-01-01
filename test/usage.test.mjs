// The meters: what each tool says about its plan, in its own words, turned into the same few numbers. And connecting, with made-up tools.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, chmod, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Usage, fromCodex, fromClaude, fromKimi, fromCursor, fromOpenCode, plainText, steady } from '../src/usage.mjs';
import { Setup, askedIn } from '../src/setup.mjs';

test("each tool's own words become the same few numbers", () => {
  assert.deepEqual(
    fromCodex({
      rateLimits: {
        primary: { usedPercent: 28.4, windowDurationMins: 10080, resetsAt: 1798000000 },
        secondary: null,
        planType: 'pro',
      },
    }),
    { limits: [{ label: 'This week', used: 28, resets: new Date(1798000000e3).toISOString() }], plan: 'ChatGPT Pro' },
  );
  const now = new Date('2026-12-27T12:00:00'),
    c = fromClaude(
      'Current session: 3% used · resets 4:10pm (America/Chicago)\nCurrent week (all models): 5% used · day 2 of 7 · resets Jan 1, 2027 at 8pm (America/Chicago)\nCurrent week (Opus): 0% used\nSomething else',
      now,
    );
  assert.deepEqual(
    c.limits.map(l => [l.label, l.used]),
    [
      ['5-hour limit', 3],
      ['This week', 5],
      ['This week, Opus', 0],
    ],
  );
  assert.equal(+new Date(c.limits[0].resets), +new Date('2026-12-27T16:10:00'));
  assert.equal(+new Date(c.limits[1].resets), +new Date('2027-01-01T20:00:00'));
  assert.equal(c.limits[2].resets, undefined);
  assert.deepEqual(
    fromKimi({
      kind: 'ok',
      quota: {
        usages: { limit5h: { usedRatio: 0.42, resetAt: '2026-12-27T20:00:00Z' }, monthTotal: { usedRatio: 1.3 } },
      },
    }).limits,
    [
      { label: '5-hour limit', used: 42, resets: '2026-12-27T20:00:00Z' },
      { label: 'This month', used: 100 },
    ],
  );
  const said = more => fromKimi({ kind: 'ok', quota: { usages: { monthTotal: { usedRatio: 0.1 }, ...more } } }).says;
  assert.match(said({}), /what Kimi counts/);
  assert.equal(said({ limit7d: { usedRatio: 0.2 } }), undefined);
  assert.throws(() => fromKimi({ kind: 'error', message: 'sign in' }), /sign in/);
  assert.deepEqual(fromClaude('nothing useful'), { limits: [] });
});
test('a tool that does not answer keeps its last numbers, a new one is asked at once, one signed out disappears', async () => {
  const told = [],
    u = new Usage({ cwd: tmpdir(), counts: () => ({ a: { day: 2, week: 9 } }), tell: v => told.push(v) });
  let n = 0,
    ok = true;
  u.ask = {
    a: async () => {
      n++;
      if (!ok) throw new Error('x');
      return { limits: [{ label: 'This week', used: 10 }] };
    },
    b: async () => ({ limits: [] }),
  };
  await u.read(['a']);
  assert.equal(u.view().a.limits[0].used, 10);
  assert.deepEqual(u.view().a.here, { day: 2, week: 9 });
  await u.read(['a', 'b']);
  await u.read(['a', 'b'], true);
  assert.equal(n, 1);
  assert.ok(u.view().b);
  ok = false;
  u.tried.a = 0;
  await u.read(['a', 'b']);
  assert.equal(n, 2);
  assert.equal(u.view().a.limits[0].used, 10);
  assert.equal(u.view().a.quiet, true);
  await u.read(['b']);
  assert.deepEqual(Object.keys(u.view()), ['b']);
  assert.ok(told.length >= 3);
});
test('numbers stay through a restart, and an empty answer never wipes them', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'usage-')),
    file = path.join(dir, 'usage.json'),
    a = new Usage({ cwd: dir, file });
  let l = [
    { label: 'This month', used: 41, resets: '2999-01-01T00:00:00Z' },
    { label: '5-hour limit', used: 90, resets: '2020-01-01T00:00:00Z' },
  ];
  a.ask = { cursor: async () => ({ limits: l, page: 'x' }) };
  await a.read(['cursor']);
  l = [];
  a.tried.cursor = 0;
  await a.read(['cursor']);
  assert.equal(a.view().cursor.limits[0].used, 41);
  assert.equal(a.missed.cursor, 1);
  assert.equal(a.view().cursor.limits[1].used, 0); // that one started over
  a.tried.cursor = Date.now() - 31_000;
  l = [{ label: 'This month', used: 42 }];
  await a.read(['cursor']);
  assert.equal(a.view().cursor.limits[0].used, 42); // asked again soon, not in 15 minutes
  const b = new Usage({ cwd: dir, file });
  assert.equal(b.view().cursor.limits[0].used, 42);
  await b.read([]);
  assert.deepEqual(b.view(), {});
  await rm(dir, { recursive: true });
});
test('the page and the code are picked out of a sign-in', () => {
  assert.deepEqual(askedIn('Open this page: https://auth.kimi.com/device?x=1\nand enter code: W9DD-R3HG'), {
    url: 'https://auth.kimi.com/device?x=1',
    code: 'W9DD-R3HG',
  });
  assert.deepEqual(askedIn('visit https://claude.com/cai/oauth?a=b\nPaste code here if prompted > '), {
    url: 'https://claude.com/cai/oauth?a=b',
    paste: true,
  });
  assert.deepEqual(askedIn('Starting'), {});
});
test('connecting runs inside Huddl: sign in, paste a code, cancel, fail in plain words', {
  skip: process.platform === 'win32',
}, async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'huddl-')),
    bin = path.join(dir, 'faketool'),
    was = process.env.PATH;
  process.env.PATH = `${dir}:${was}`;
  t.after(async () => {
    process.env.PATH = was;
    await rm(dir, { recursive: true, force: true });
  });
  const put = async body => {
    await writeFile(bin, `#!/bin/sh\n${body}\n`);
    await chmod(bin, 0o755);
  };
  let inside = false;
  const s = new Setup(dir, () => [], {
    fake: { name: 'Fake', sub: '', cmd: 'faketool', mac: `false`, login: 'faketool login', signed: async () => inside },
    gone: {
      name: 'Gone',
      sub: '',
      cmd: 'nosuchtool',
      mac: 'echo "no network" >&2; exit 3',
      login: 'nosuchtool',
      signed: async () => false,
    },
  });
  const until = async f => {
      for (let i = 0; i < 200; i++) {
        const r = f(await s.status());
        if (r) return r;
        await new Promise(r => setTimeout(r, 20));
      }
      throw new Error('never happened');
    },
    of = id => l => l.find(x => x.id === id);
  await put(
    'echo "Go to https://example.com/login"; echo "Paste code here if prompted >"; read c; [ "$c" = "abc" ] || { echo "Wrong for me@example.com"; exit 1; }',
  );
  s.connect('fake');
  let w = await until(l => of('fake')(l).way?.paste && of('fake')(l).way);
  assert.equal(w.url, 'https://example.com/login');
  assert.equal(w.step, 'signin');
  s.type('fake', 'nope');
  w = await until(l => of('fake')(l).way?.step === 'failed' && of('fake')(l).way);
  assert.equal(w.why, 'Wrong for your account');
  s.connect('fake');
  await until(l => of('fake')(l).way?.paste);
  inside = true;
  s.type('fake', 'abc');
  await until(l => of('fake')(l).ready && !of('fake')(l).way);
  s.again('fake');
  await until(l => of('fake')(l).way?.paste);
  s.cancel('fake');
  assert.equal(of('fake')(await s.status()).way, undefined);
  assert.throws(() => s.type('fake', 'x'), /not waiting/);
  s.connect('gone');
  w = await until(l => of('gone')(l).way?.step === 'failed' && of('gone')(l).way);
  assert.equal(w.failed, 'installing');
  assert.equal(w.why, 'no network');
  assert.throws(() => s.connect('constructor'), /no tool/);
});

test('Cursor: the usage page it draws becomes the same numbers', () => {
  const page = plainText(
    '\x1b[2K\x1b[1G  Loading usage data...\r\n────\n\x1b[1m Usage • Ultra\x1b[22m                         Resets Dec 31\n Monthly plan and on-demand usage\n\n Category        Current             Usage\n Included        42% used            ████░░\n   Auto          42% used            ████░░\n   API           7.6% used           ░░░░░░\n On-Demand       $0                  ————\n',
  );
  const u = fromCursor(page, new Date('2026-12-28T12:00:00'));
  assert.equal(u.plan, 'Cursor Ultra');
  assert.deepEqual(
    u.limits.map(l => [l.label, l.used]),
    [
      ['This week', 42],
      ['Named models', 8],
    ],
  );
  assert.equal(new Date(u.limits[0].resets).getMonth(), 11);
  assert.equal(
    new Date(
      fromCursor(page.replace('Dec 31', 'Jan 4'), new Date('2026-12-28T12:00:00')).limits[0].resets,
    ).getFullYear(),
    2027,
  );
  assert.equal(
    fromCursor(page.replace('Dec 31', 'Jan 20'), new Date('2026-12-28T12:00:00')).limits[0].label,
    'This month',
    'a plan that starts over in three weeks counts a month',
  );
  const end = { resets: '2027-01-20T06:00:00.000Z' },
    on = d => Date.parse(`2027-01-${d}T12:00:00Z`),
    read = (d, before, at) =>
      steady([{ label: on(d) < on(12) ? 'This month' : 'This week', used: 9, ...end }], before, at, on(d));
  const early = read('02', [], undefined);
  assert.equal(early[0].label, 'This month');
  assert.equal(
    read('16', read('13', early, on('02')), on('13'))[0].label,
    'This month',
    'and goes on doing so to its last day',
  );
  assert.equal(
    read('16', [{ label: 'This month', used: 4, ...end }], '2027-01-15T12:00:00Z')[0].label,
    'This week',
    'what it was called before proves nothing',
  );
  assert.equal(
    read('16', [{ label: 'This month', used: 4, ...end }], '2027-01-03T12:00:00Z')[0].label,
    'This month',
    'unless it was seen long before its end',
  );
  assert.throws(() => fromCursor('Loading usage data...'));
});
test('OpenCode: its plan has three limits, and no plan means none', () => {
  const u = fromOpenCode({
    data: {
      go: { rolling: { percent: 1, resetsAt: 1798511737000 }, weekly: { percent: 1.4 }, monthly: { percent: 8 } },
    },
  });
  assert.deepEqual(
    u.limits.map(l => [l.label, l.used]),
    [
      ['5-hour limit', 1],
      ['This week', 1],
      ['This month', 8],
    ],
  );
  assert.ok(u.limits[0].resets.startsWith('20'));
  assert.deepEqual(fromOpenCode({ data: { workspace: {} } }), { limits: [] });
});
test('Cursor: its page is read although the tool takes seconds to draw anything and loses what is typed before', {
  skip: process.platform === 'win32',
}, async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'cursor-')),
    was = process.env.PATH;
  t.after(async () => {
    process.env.PATH = was;
    await rm(dir, { recursive: true, force: true });
  });
  await writeFile(
    path.join(dir, 'cursor-agent'),
    `#!${process.execPath}
process.stdin.setRawMode(true); process.stdin.resume();
setTimeout(() => {
  let typed = '';
  process.stdout.write('  Cursor Agent\\r\\n  \\u2192 Plan, search, build anything\\r\\n');
  process.stdin.on('data', d => {
    for (const c of String(d)) {
      if (c !== '\\r') { typed += c; if (typed === '/usage') setTimeout(() => { process.stdout.write('  \\u2192 /usage\\r\\n   \\u2192 /usage      Show plan\\r\\n'); typed = 'ready'; }, 900); continue; }
      if (typed === 'ready') process.stdout.write('Usage \\u2022 Ultra   Monthly plan\\r\\nResets Jan 7\\r\\nIncluded  30% used\\r\\nEsc to close\\r\\n');
    }
  });
}, 2000);
process.stdin.once('data', () => {});
`,
    { mode: 0o755 },
  );
  process.env.PATH = `${dir}:${was}`;
  const got = await new Usage({ cwd: dir, counts: () => ({}) }).ask.cursor();
  assert.deepEqual([got.limits[0].used, got.plan], [30, 'Cursor Ultra']);
});
test('a saved number of Cursor gets its right name at once, not only once it is read again', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'cursor-')),
    file = path.join(dir, 'usage.json'),
    saved = async (more, at) => {
      const l = { label: 'This month', used: 27, resets: '2027-01-07T06:00:00Z', ...more };
      await writeFile(file, JSON.stringify({ cursor: { limits: [l], at } }));
      return new Usage({ cwd: dir, file, counts: () => ({}) }).now.cursor.limits[0].label;
    };
  t.after(() => rm(dir, { recursive: true, force: true }));
  assert.equal(await saved({}, '2027-01-01T08:45:00Z'), 'This week');
  assert.equal(await saved({}, '2026-12-20T08:45:00Z'), 'This month');
  assert.equal(await saved({ long: true }, '2027-01-05T08:45:00Z'), 'This month');
});
