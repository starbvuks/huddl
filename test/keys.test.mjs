import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Keys, address, KNOWN } from '../src/keys.mjs';
import { Vault } from '../src/vault.mjs';
import { redact } from '../src/redact.mjs';
async function setup(t, probe = async () => {}) {
  const data = await mkdtemp(path.join(os.tmpdir(), 'keys-'));
  t.after(() => rm(data, { recursive: true, force: true }));
  let kept = '';
  const on = new Map(),
    vault = new Vault({
      data,
      store: {
        get: async () => kept,
        put: async k => {
          kept = k;
        },
      },
    });
  const make = () => new Keys({ data, vault, make: (id, env) => on.set(id, env), drop: id => on.delete(id), probe });
  return { data, vault, on, make, keys: await make().load() };
}
test('a provider with a key stands by itself, and the key is only in its own engine and the vault', async t => {
  const h = await setup(t),
    key = 'plain-looking-key-77';
  await h.keys.add({ id: 'deepseek', key: ` ${key}\n` });
  const env = h.on.get('deepseek');
  assert.equal(env.DEEPSEEK_API_KEY, key);
  assert.deepEqual(env.config, { enabled_providers: ['deepseek'] });
  assert.ok(env.XDG_DATA_HOME.startsWith(h.data));
  assert.ok(!JSON.stringify(h.keys.view()).includes(key));
  for (const f of ['links.sealed', 'keys/keys.json'])
    assert.ok(!(await readFile(path.join(h.data, f), 'utf8')).includes(key), f);
  assert.equal(redact(`it is ${key}.`), 'it is [key removed].');
  h.on.clear();
  const again = await h.make().load();
  assert.ok(again.has('deepseek'));
  assert.equal(h.on.get('deepseek').DEEPSEEK_API_KEY, key);
  await again.remove('deepseek');
  assert.ok(!again.has('deepseek'));
  assert.equal(h.on.size, 0);
  assert.deepEqual(await h.vault.get('key:deepseek'), {});
});
test('a wrong key is not kept, and the one that worked before stays', async t => {
  let ok = true;
  const h = await setup(t, async () => {
    if (!ok) throw new Error('Authentication required: provider authentication required');
  });
  await h.keys.add({ id: 'groq', key: 'good-key-123' });
  ok = false;
  await assert.rejects(h.keys.add({ id: 'groq', key: 'bad-key-123' }), /did not accept/);
  assert.equal(h.on.get('groq').GROQ_API_KEY, 'good-key-123');
  await assert.rejects(h.keys.add({ id: 'xai', key: 'bad-key-123' }), /did not accept/);
  assert.ok(!h.keys.has('xai'));
  assert.ok(!h.on.has('xai'));
  await assert.rejects(h.keys.add({ id: 'xai', key: '' }), /Paste the key/);
  await assert.rejects(h.keys.add({ id: 'xai', key: 'two words' }), /spaces/);
});
test('what is wrong besides the key is said, without the key in it', async t => {
  const h = await setup(t, async () => {
    throw new Error('Insufficient balance for account of my-own-key-55');
  });
  await h.keys.add({ id: 'deepseek', key: 'my-own-key-55' });
  assert.equal(h.keys.view().have[0].trouble, 'Insufficient balance for account of …');
});
test('any address that works like OpenAI can be added, and its models are asked for', async t => {
  const h = await setup(t),
    s = http.createServer((q, r) => {
      const ok = q.headers.authorization === 'Bearer the-right-one';
      r.writeHead(ok ? 200 : 401, { 'content-type': 'application/json' });
      r.end(JSON.stringify(ok ? { data: [{ id: 'coder' }, { id: 'embed-1' }] } : {}));
    });
  await new Promise(ok => s.listen(0, '127.0.0.1', ok));
  t.after(() => s.close());
  const url = `http://127.0.0.1:${s.address().port}/v1`;
  await assert.rejects(h.keys.add({ name: 'Mine', url, key: 'wrong-one' }), /did not accept/);
  const x = await h.keys.add({ name: 'Mine', url: `${url}/chat/completions`, key: 'the-right-one' });
  assert.deepEqual([x.id, x.url, x.models], ['own-mine', url, ['coder']]);
  const { config } = h.on.get('own-mine');
  assert.equal(config.providers['own-mine'].settings.apiKey, '{env:HUDDL_KEY}');
  assert.ok(!JSON.stringify(config).includes('the-right-one'));
  assert.equal((await h.keys.add({ name: 'Mine', url, key: 'the-right-one' })).id, 'own-mine-2');
  assert.equal((await h.keys.add({ id: 'own-mine', name: 'Renamed', key: '' })).name, 'Renamed');
  assert.equal(h.keys.list.length, 2);
});
test('a key never goes out in the open', () => {
  assert.equal(address('https://api.x.com/v1/'), 'https://api.x.com/v1');
  assert.equal(address('http://192.168.1.4:1234/v1'), 'http://192.168.1.4:1234/v1');
  for (const a of ['http://api.x.com/v1', 'ftp://x', 'https://a:b@x.com', 'nothing', 'http://127.evil.com'])
    assert.throws(() => address(a));
  assert.equal(new Set(KNOWN.map(k => k.id)).size, KNOWN.length);
});
