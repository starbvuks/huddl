// Being cut off at an awkward moment must never spoil the next turn.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Providers } from '../src/providers.mjs';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
const nap = ms => new Promise(r => setTimeout(r, ms));
async function made(t, { opening = 0, deaf = 0 } = {}) {
  const dir = await mkdtemp(path.join(import.meta.dirname, '.tmp-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const p = new Providers(path.join(dir, 'empty')),
    rpc = p.rpc.codex,
    log = [];
  let sessions = 0,
    running = 0;
  rpc.ensure = async () => {};
  rpc.open = async () => {
    await nap(opening);
    return `s${++sessions}`;
  };
  rpc.prompt = async (s, text, turn) => {
    assert.equal(running, 0, 'never two at once');
    running++;
    log.push([s, text]);
    turn.stops = 0;
    turn.end = () => {
      if (turn.gone) return;
      turn.gone = true;
      running--;
      turn.over();
    };
    await nap(2);
    turn.heard = true;
    if (text !== 'long') {
      turn.text = `did ${text}`;
      turn.end();
      turn.resolve();
    }
  };
  rpc.cancel = (_s, turn) => {
    if (++turn.stops > deaf) setTimeout(turn.end, 3);
  };
  return { a: p.agent({ provider: 'codex', model: 'm' }, 'brief'), log };
}
test('cut off while its session is still opening: the next turn just works', async t => {
  const { a } = await made(t, { opening: 40 }),
    cut = a.turn('long', () => {}).catch(e => e.message);
  await nap(5);
  a.abort();
  const at = Date.now();
  assert.equal(await cut, 'stopped');
  assert.equal(await a.turn('b', () => {}), 'did b');
  assert.ok(Date.now() - at < 400);
});
test('a stop that gets lost is asked again, and the session survives', async t => {
  const { a, log } = await made(t, { deaf: 1 });
  await a.turn('a', () => {});
  const cut = a.turn('long', () => {}).catch(e => e.message);
  await nap(10);
  a.abort();
  await cut;
  assert.equal(a.fresh, false);
  assert.equal(await a.turn('b', () => {}), 'did b');
  assert.equal(new Set(log.map(l => l[0])).size, 1);
});
test('many cuts in a row leave one turn, the last', async t => {
  const { a, log } = await made(t, { opening: 5 });
  await a.turn('a', () => {});
  const cuts = [];
  for (let i = 0; i < 5; i++) {
    cuts.push(a.turn('long', () => {}).catch(e => e.message));
    await nap(1);
    a.abort();
  }
  assert.equal(await a.turn('b', () => {}), 'did b');
  assert.deepEqual(new Set(await Promise.all(cuts)), new Set(['stopped']));
  assert.equal(log.at(-1)[1], 'b');
});
test('an engine that is started again answers from the new one, not from the one on its way out', async t => {
  const dir = await mkdtemp(path.join(import.meta.dirname, '.tmp-'));
  const p = new Providers(path.join(dir, 'empty')),
    rpc = p.rpc.codex,
    code = `process.on('SIGTERM', () => setTimeout(() => process.exit(), 400)); let s = ''; process.stdin.on('data', d => { s += d; let i; while ((i = s.indexOf('\\n')) >= 0) { const m = JSON.parse(s.slice(0, i)); s = s.slice(i + 1); console.log(JSON.stringify({ id: m.id, result: process.pid })); } });`;
  rpc.command = async () => [process.execPath, ['-e', code]];
  rpc.handshake = async () => {};
  t.after(async () => {
    const c = rpc.child,
      over = new Promise(r => c.once('close', r));
    rpc.kill();
    await over;
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }); // Windows keeps the folder until the program in it has ended
  await rpc.ensure();
  const one = await rpc.call('who');
  const left = rpc.call('late').catch(e => e.message);
  p.renew();
  assert.equal(typeof (await left), 'string');
  await rpc.ensure();
  const two = await rpc.call('who');
  assert.notEqual(two, one);
  await new Promise(r => setTimeout(r, 600));
  assert.equal(await rpc.call('who'), two, 'the end of the old one does not take the new one along');
  p.keyed.set('codex', () => null);
  p.renew();
  assert.equal(await rpc.call('who'), two, 'what runs on a key is left alone');
});
