// Everything here happens in a made-up home folder with made-up keys. The user's own settings are never opened.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Found, entry, fill } from '../src/found.mjs';
import { Links, markOf, shownAs } from '../src/links.mjs';
import { plugins, rootOf } from '../src/plugins.mjs';
import { jsonc, toml } from '../src/toml.mjs';

const plainly = v => JSON.parse(JSON.stringify(v)),
  KEY = 'sk-made-up-0123456789abcdef0123',
  apps = h =>
    process.platform === 'win32'
      ? path.join(h, 'AppData', 'Roaming')
      : process.platform === 'darwin'
        ? path.join(h, 'Library', 'Application Support')
        : path.join(h, '.config');
async function house(t, files) {
  const home = await mkdtemp(path.join(tmpdir(), 'found-'));
  t.after(() => rm(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  for (const [f, v] of Object.entries(files(home))) {
    const at = path.join(home, f);
    await mkdir(path.dirname(at), { recursive: true });
    await writeFile(at, typeof v === 'string' ? v : JSON.stringify(v));
  }
  return home;
}
const memory = () => {
    const m = new Map();
    return {
      m,
      get: async id => m.get(id) ?? {},
      set: async (id, o) => m.set(id, { ...m.get(id), ...o }),
      drop: async id => m.delete(id),
    };
  },
  linksIn = (home, vault = memory()) => {
    const l = new Links({
      data: home,
      vault,
      port: 1,
      kit: async () => {
        throw new Error('nothing starts here');
      },
    });
    l.started = [];
    l.start = async id => {
      l.started.push(id);
    };
    return l;
  };

test('settings with comments and TOML are read', () => {
  assert.deepEqual(jsonc('{ // hi\n "a": "x // no", /* b */ "c": [1, 2,], }'), { a: 'x // no', c: [1, 2] });
  assert.deepEqual(
    plainly(
      toml(`a = 1 # one
[mcp_servers."x y"]
command = 'C:\\npx'
args = [
  "-y", # yes
  "b\\tc",
]
env = { K = "v", "L.M" = "w" }
[mcp_servers.z.http_headers]
"X-Key" = "1"
[[many]]
n = true
[[many]]
n = false
`),
    ),
    {
      a: 1,
      mcp_servers: {
        'x y': { command: 'C:\\npx', args: ['-y', 'b\tc'], env: { K: 'v', 'L.M': 'w' } },
        z: { http_headers: { 'X-Key': '1' } },
      },
      many: [{ n: true }, { n: false }],
    },
  );
  assert.throws(() => toml('a = '), /line 1/);
});
test('an entry is understood however its tool writes it down', () => {
  assert.deepEqual(entry('a', { command: ['npx', '-y', 'x@latest'], environment: { K: '1' } }).args, [
    '-y',
    'x@latest',
  ]);
  assert.equal(
    entry('a', { command: 'npx', args: ['-y', 'x@latest'] }).mark,
    entry('b', { command: 'npx.cmd', args: ['x'] }).mark,
  );
  assert.notEqual(markOf({ command: 'npx', args: ['@a/mcp'] }), markOf({ command: 'npx', args: ['@b/mcp'] }));
  const t3 = entry('t', {
    enabled: true,
    transport: { type: 'http', url: 'https://a.dev/mcp', headers: [{ name: 'X-K', value: 'v' }] },
  });
  assert.deepEqual([t3.url, t3.keys], ['https://a.dev/mcp', { 'X-K': 'v' }]);
  const over = entry('r', {
    command: 'npx',
    args: ['mcp-remote@latest', 'https://b.dev/mcp', '--header', `X-A: $\{T}`],
    env: { T: 'q' },
  });
  assert.deepEqual([over.url, over.command, over.keys], ['https://b.dev/mcp', undefined, { 'X-A': 'q' }]);
  assert.equal(entry('c', { url: 'https://c.dev', bearer_token_env_var: 'C_T' }).keys.Authorization, `Bearer $\{C_T}`);
  assert.equal(entry('room', { url: 'http://127.0.0.1:4749/desk/abcdefghijklmnopqrstuv' }), null, 'Huddl itself');
  assert.equal(entry('n', { note: 1 }), null);
  assert.deepEqual(fill(`a $\{X:-d} {env:Y} $\{env:Z}`, { Y: 'y' }), { text: `a d y $\{Z}`, lacks: ['Z'] });
});
test('what could be a key is never shown', () => {
  for (const args of [
    ['srv', '--api-key', 'hunter2'],
    ['srv', `--api-key=${KEY}`],
    ['srv', KEY],
    ['-e', `TOKEN=${KEY}`, 'srv'],
    ['srv', `https://a.dev/${KEY}/mcp`],
    ['srv', `postgresql://me:${KEY}@db.dev/x`],
  ]) {
    const s = shownAs({ command: 'npx', args }) + markOf({ command: 'npx', args });
    assert.ok(!s.includes(KEY) && !s.includes('hunter2'), s);
    assert.match(s, /srv/);
  }
  assert.equal(shownAs({ url: `https://a.dev/mcp?key=${KEY}` }), 'a.dev');
  assert.equal(shownAs({ command: '/usr/local/bin/node', args: ['/Users/me/x/index.js'] }), 'node index.js');
});

const everywhere = home => ({
  '.claude.json': {
    mcpServers: {
      tracker: { type: 'http', url: 'https://tracker.dev/mcp' },
      room: { url: 'http://127.0.0.1:4749/desk/abcdefghijklmnopqrstuv' },
      secret: { command: 'npx', args: ['-y', 'secret-mcp', '--token', KEY], env: { S_KEY: KEY } },
    },
    projects: {
      [path.join(home, 'work')]: {
        mcpServers: { local: { command: 'node', args: ['local.mjs'] } },
        enabledMcpjsonServers: ['trusted'],
      },
    },
  },
  'work/.mcp.json': {
    mcpServers: { trusted: { command: 'node', args: ['t.mjs'] }, stranger: { command: 'node', args: ['s.mjs'] } },
  },
  '.codex/config.toml': `[mcp_servers.Tracker]\nurl = "https://tracker.dev/mcp/"\n[mcp_servers.asks]\nurl = "https://asks.dev/mcp"\nbearer_token_env_var = "ASKS_TOKEN"\n[plugins."drawer@shop"]\nenabled = true\n`,
  '.codex/plugins/cache/shop/drawer/1.0.0/.codex-plugin/plugin.json': { name: 'drawer' },
  '.codex/plugins/cache/shop/drawer/1.0.0/.mcp.json': {
    mcpServers: { drawer: { command: 'node', args: ['./d.mjs'] } },
  },
  '.cursor/mcp.json': '{ "mcpServers": { "tracker": { "url": "https://tracker.dev/mcp", }, }, } // mine',
  '.config/opencode/opencode.json': { mcp: { off: { type: 'local', command: ['off-mcp'], enabled: false } } },
  '.kimi-code/mcp.json': { mcpServers: { kim: { command: 'uvx', args: ['kim-mcp'] } } },
  '.gemini/settings.json': '{ not json',
  [path.relative(home, path.join(apps(home), 'Code', 'User', 'mcp.json'))]: {
    servers: { code: { command: 'npx', args: ['code-mcp', `$\{input:code_key}`] } },
  },
  [path.relative(home, path.join(apps(home), 'Claude', 'claude_desktop_config.json'))]: {
    mcpServers: { desk: { command: 'npx', args: ['desk-mcp'] } },
  },
  '.t3/userdata/settings.json': {
    mcpServers: {
      tee: {
        enabled: true,
        transport: { type: 'http', url: 'https://tee.dev/mcp', headers: [{ name: 'X-Tee', value: KEY }] },
      },
    },
  },
  '.claude/plugins/installed_plugins.json': {
    version: 2,
    plugins: {
      'helper@shop': [{ scope: 'user', installPath: path.join(home, '.claude/plugins/cache/shop/helper/2.0.0') }],
      'gone@shop': [{ scope: 'user', installPath: path.join(home, 'nowhere') }],
      'quiet@shop': [{ scope: 'user', installPath: path.join(home, '.claude/plugins/cache/shop/quiet/1.0.0') }],
    },
  },
  '.claude/settings.json': { enabledPlugins: { 'helper@shop': true, 'quiet@shop': false } },
  '.claude/plugins/cache/shop/helper/2.0.0/.claude-plugin/plugin.json': {
    name: 'helper',
    mcpServers: './servers.json',
  },
  '.claude/plugins/cache/shop/helper/2.0.0/servers.json': {
    helper: { command: 'node', args: [`$\{CLAUDE_PLUGIN_ROOT}/h.mjs`], env: { AT: `$\{CLAUDE_PLUGIN_ROOT}/data` } },
  },
  '.claude/plugins/cache/shop/helper/2.0.0/hooks/hooks.json': {},
  '.claude/plugins/cache/shop/helper/2.0.0/skills/fold-paper/SKILL.md':
    '---\nname: fold-paper\ndescription: Folds\n---\n',
  '.claude/plugins/cache/shop/quiet/1.0.0/skills/quiet/SKILL.md': '---\nname: quiet\n---\n',
});
test('what the user set up for other tools is shown once each, with where it was found and no key', async t => {
  const home = await house(t, everywhere),
    links = linksIn(home),
    f = new Found({ links, home, port: 4749 }),
    { list, unread } = await f.view(),
    of = n => list.find(x => x.name.toLowerCase() === n);
  assert.deepEqual(list.map(x => x.name).sort(), [
    'asks',
    'code',
    'desk',
    'drawer',
    'helper',
    'kim',
    'local',
    'off',
    'secret',
    'stranger',
    'tee',
    'tracker',
    'trusted',
  ]);
  assert.deepEqual(
    of('tracker').in.map(a => a.tool),
    ['Claude Code', 'Codex', 'Cursor'],
  );
  assert.deepEqual(unread, ['Gemini'], 'a file that cannot be read is said, not passed over');
  assert.equal(of('off').off, true);
  assert.equal(of('stranger').shared, true);
  assert.equal(of('trusted').shared, false);
  assert.deepEqual(of('asks').lacks, ['Authorization']);
  assert.deepEqual(of('code').lacks, ['code_key']);
  assert.deepEqual([of('helper').in[0].plugin, of('helper').runs, of('drawer').runs], ['helper', true, false]);
  assert.equal(of('secret').keyed, true);
  assert.ok(!JSON.stringify(list).includes(KEY), 'no key reaches a page');
  assert.deepEqual([links.items.length, links.started.length], [0, 0], 'looking connects nothing');
});
test('one click takes one, one click takes all, and keys go only into the sealed store', async t => {
  const home = await house(t, everywhere),
    vault = memory(),
    links = linksIn(home, vault),
    f = new Found({ links, home, port: 4749 }),
    one = (await f.view()).list.find(x => x.name === 'secret');
  await f.bring([one.id]);
  const x = links.items[0];
  assert.deepEqual([x.name, x.state, x.keys], ['secret', 'starting', ['S_KEY']]);
  assert.deepEqual(vault.m.get(x.id), { keys: { S_KEY: KEY }, args: ['-y', 'secret-mcp', '--token', KEY] });
  assert.equal(
    (await f.view()).list.some(e => e.name === 'secret'),
    false,
    'connected ones are not offered again',
  );
  await f.bring('all');
  assert.deepEqual(links.items.map(x => x.name).sort(), [
    'asks',
    'code',
    'desk',
    'drawer',
    'helper',
    'kim',
    'local',
    'secret',
    'tee',
    'tracker',
    'trusted',
  ]);
  const text = await readFile(path.join(home, 'links.json'), 'utf8');
  assert.ok(!text.includes(KEY) && !JSON.stringify(links.view()).includes(KEY));
  const asks = links.items.find(x => x.name === 'asks');
  assert.equal(asks.state, 'key');
  await new Promise(r => setTimeout(r, 20));
  assert.ok(!links.started.includes(asks.id), 'one that lacks a key waits for it');
  await links.key(asks.id, { Authorization: 'abc' });
  assert.deepEqual(
    [(await vault.get(asks.id)).keys.Authorization, asks.state, asks.lacks],
    ['Bearer abc', 'starting', undefined],
  );
  assert.deepEqual((await f.view()).list.map(x => x.name).sort(), ['off', 'stranger']);
  await assert.rejects(f.bring(['made-up']), /not there/);
});
test('a plugin counts for its skills and servers, wherever its last update put it', async t => {
  const home = await house(t, everywhere),
    l = await plugins(home);
  assert.deepEqual(
    l.map(p => [p.name, p.tool, p.skills.map(s => path.basename(s)), Object.keys(p.servers), p.runs]),
    [
      ['helper', 'Claude Code', ['fold-paper'], ['helper'], true],
      ['drawer', 'Codex', [], ['drawer'], false],
    ],
  );
  assert.match(await rootOf('helper@shop', 'Claude Code', home), /2\.0\.0$/);
  assert.equal(await rootOf('quiet@shop', 'Claude Code', home), null);
});
test('two accounts at one place stay two, and an empty computer shows nothing', async t => {
  const home = await house(t, () => ({
      '.claude.json': {
        mcpServers: {
          home: { command: 'npx', args: ['chat-mcp'], env: { T: '1' } },
          work: { command: 'npx', args: ['chat-mcp'], env: { T: '2' } },
        },
      },
    })),
    links = linksIn(home),
    f = new Found({ links, home });
  const { list } = await f.view();
  assert.equal(list.length, 2);
  await f.bring([list[0].id]);
  assert.deepEqual(
    (await f.view()).list.map(x => x.name),
    ['work'],
  );
  const bare = await house(t, () => ({}));
  assert.deepEqual(await new Found({ links: linksIn(bare), home: bare }).view(), { unread: [], list: [] });
});
