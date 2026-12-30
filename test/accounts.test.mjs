// Signing in, out and over to somebody else's account, with stand-ins for the makers' commands. No real one is ever run here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Setup, reason, script } from '../src/setup.mjs';
import { failedSays, full, saysNow, stateOf, stepsOf } from '../public/accounts.js';

const day = 86400_000,
  at = n => new Date(Date.now() + n).toISOString(),
  on = { installed: true, ready: true };
test('each account says plainly how it stands', () => {
  const is = (t, u) => stateOf(t, u).says;
  assert.equal(is({}), 'Not installed');
  assert.equal(is({ installed: true }), 'Needs sign-in');
  assert.equal(is(on), 'Ready');
  assert.equal(is({ ...on, way: { step: 'signin' } }), 'Signing in');
  assert.equal(is({ installed: true, way: { step: 'failed' } }), 'Did not finish');
  const l = (label, used, resets) => ({ label, used, resets });
  assert.equal(is(on, { limits: [l('5-hour limit', 99), l('This week', 40)] }), 'Ready');
  assert.equal(is(on, { limits: [l('5-hour limit', 100, at(day / 24))] }), 'At its limit');
  assert.equal(
    is(on, { limits: [l('This week, Opus', 100), l('This week', 40)] }),
    'Ready',
    'one model at its limit leaves the others',
  );
  assert.equal(is({ installed: true }, { limits: [l('This week', 100)] }), 'Needs sign-in');
  assert.equal(
    full({ limits: [l('5-hour limit', 100, at(1e6)), l('This week', 100, at(day))] }).label,
    'This week',
    'the one that opens last is the one to wait for',
  );
});
test('the steps and the words follow what is happening', () => {
  assert.deepEqual(stepsOf({ step: 'installing', installs: true }), [
    ['Install', 'now'],
    ['Sign in', 'next'],
    ['Ready', 'next'],
  ]);
  assert.deepEqual(stepsOf({ step: 'signin', installs: true })[0], ['Install', 'done']);
  assert.deepEqual(stepsOf({ step: 'signin' }), [
    ['Sign in', 'now'],
    ['Ready', 'next'],
  ]);
  assert.deepEqual(stepsOf({ step: 'signin', change: true }), [
    ['Sign out', 'done'],
    ['Sign in', 'now'],
    ['Ready', 'next'],
  ]);
  assert.deepEqual(stepsOf({ step: 'signout' }), []);
  assert.deepEqual(stepsOf({ step: 'failed', installs: true }), []);
  assert.match(saysNow({ step: 'signin', since: 0 }, 1000), /Opening/);
  assert.match(saysNow({ step: 'signin', since: 0 }, 20_000), /No page yet/);
  assert.match(saysNow({ step: 'signin', since: 0, url: 'x' }, 20_000), /in your browser/);
  assert.match(saysNow({ step: 'installing', since: 0 }, 200_000), /Still/);
  assert.match(failedSays({ failed: 'signout' }), /sign-out/);
});
test('what went wrong never says whose account it is, and shows no key', () => {
  assert.equal(reason('Signed in as me@example.com but refused'), 'Signed in as your account but refused');
  assert.doesNotMatch(reason('Bad token sk-abc123def456ghi789jkl012mno'), /abc123/);
});
test('signing out and changing account use the maker’s own command and nothing else', {
  skip: process.platform === 'win32',
}, async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'huddl-')),
    was = process.env.PATH,
    bin = path.join(dir, 'fakeai'),
    file = n => path.join(dir, n);
  process.env.PATH = `${dir}:${was}`;
  t.after(async () => {
    process.env.PATH = was;
    await rm(dir, { recursive: true, force: true });
  });
  await writeFile(
    bin,
    `#!/bin/sh\necho "$@" >> "${file('calls')}"\ncase "$1" in\n logout) [ -f "${file('stuck')}" ] && { echo "Could not reach the server for me@example.com" >&2; exit 1; }; rm -f "${file('in')}";;\n login) echo "Open https://example.com/device"; while [ ! -f "${file('go')}" ]; do sleep 0.02; done; rm "${file('go')}"; touch "${file('in')}";;\nesac\n`,
  );
  await chmod(bin, 0o755);
  await writeFile(file('in'), '');
  await writeFile(file('calls'), '');
  const here = async () => {
      try {
        await readFile(file('in'));
        return true;
      } catch {
        return false;
      }
    },
    base = { name: 'Fake', sub: '', cmd: 'fakeai', mac: 'false', login: 'fakeai login', signed: here };
  const s = new Setup(dir, () => [], {
      fake: { ...base, out: 'fakeai logout' },
      own: { ...base, leave: 'Only in its own app.' },
      pick: { ...base, pick: 'fakeai logout' },
    }),
    get = async id => (await s.status()).find(x => x.id === id),
    calls = async () => (await readFile(file('calls'), 'utf8')).trim().split('\n').filter(Boolean);
  const until = async (id, f) => {
    for (let i = 0; i < 300; i++) {
      const x = await get(id);
      if (f(x)) return x;
      await new Promise(r => setTimeout(r, 15));
    }
    throw new Error('never happened');
  };
  let x = await get('fake');
  assert.equal(x.ready, true);
  assert.equal(x.out, 'here');
  assert.equal((await get('own')).out, '');
  assert.equal((await get('own')).leave, 'Only in its own app.');
  assert.equal((await get('pick')).out, 'window');
  s.leave('fake');
  x = await until('fake', x => !x.ready && !x.way);
  assert.deepEqual(await calls(), ['logout'], 'signed out, and not signed in again');
  await writeFile(file('in'), '');
  s.change('fake');
  x = await until('fake', x => x.way?.url);
  assert.equal(x.way.step, 'signin');
  assert.equal(x.way.change, true);
  assert.equal(x.ready, false);
  await writeFile(file('go'), '');
  x = await until('fake', x => x.ready && !x.way);
  assert.deepEqual(await calls(), ['logout', 'logout', 'login']);
  await writeFile(file('stuck'), '');
  s.leave('fake');
  x = await until('fake', x => x.way?.step === 'failed');
  assert.equal(x.way.failed, 'signout');
  assert.equal(x.way.why, 'Could not reach the server for your account');
  assert.equal(x.ready, true, 'still signed in, and it says so');
  s.cancel('fake');
  assert.equal((await get('fake')).way, undefined);
  assert.throws(
    () => s.leave('own'),
    e => e.code === 409 && /own app/.test(e.message),
  );
  assert.throws(() => s.leave('constructor'), /no tool/);
  await assert.rejects(s.inWindow('own', true), /window/);
  assert.match(script('opencode', false, true), /opencode auth logout/);
  assert.match(script('opencode', true, true), /opencode auth logout/);
  assert.doesNotMatch(script('opencode', false, true), /auth login/);
});
