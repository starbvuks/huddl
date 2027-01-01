import assert from 'node:assert/strict';
import { appendFile, mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { claudeFile as claudes, codexFile as codexes, event, id, item, stamp } from './made-up.mjs';
import { Sessions, slug, words, writtenBy } from '../src/sessions.mjs';

let root, claude, codex, t3, project;
before(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'sessions-'));
  [claude, codex, t3, project] = ['claude', 'codex', 't3', 'code/shop'].map(d => path.join(root, d));
  await mkdir(project, { recursive: true });
});
after(() => rm(root, { recursive: true, force: true }));

const claudeFile = (n, cwd, list, o) => claudes(n, cwd, list, { home: claude, ...o }),
  codexFile = (n, cwd, list, o) => codexes(n, cwd, list, { home: codex, ...o });
const all = (dirs = [project], o = {}) => new Sessions({ claude, codex, t3, ...o }).list(dirs);

test('the conversations of a project, its subfolders and nobody else, newest first', async () => {
  await claudeFile(1, project, [
    { user: 'Make the shop blue' },
    { says: 'It is blue.' },
    { type: 'ai-title', raw: { aiTitle: 'A blue shop' } },
  ]);
  await claudeFile(
    2,
    path.join(project, 'web'),
    [{ user: 'Only the web part' }, { says: 'Yes.' }, { says: 'Really.' }, { says: 'Done.' }],
    { entry: 't3-code' },
  );
  await claudeFile(3, `${project}-other`, [{ user: 'Another project' }, { says: 'Yes.' }]);
  await codexFile(4, project, [
    event('task_started'),
    item('UserMessage', { id: 'u1', content: [{ type: 'text', text: 'Count the shoes' }] }),
    item('AgentMessage', { content: [{ type: 'Text', text: 'Nine.' }] }),
    event('task_complete'),
    event('x'),
    event('x'),
  ]);
  await codexFile(5, path.join(root, 'code'), [event('user_message', { message: 'Somewhere else' })]);
  const list = await all();
  assert.deepEqual(
    list.map(s => s.title),
    ['Count the shoes', 'Only the web part', 'A blue shop'],
  );
  assert.deepEqual(
    list.map(s => s.app),
    ['Codex', 'T3 Code', 'Claude Code'],
  );
  assert.deepEqual(
    list.map(s => s.model),
    ['gpt-6-luna', 'claude-opus-5-6', 'claude-opus-5-6'],
  );
  assert.equal(list[2].first, 'Make the shop blue');
  assert.equal(list[2].began, Date.parse(stamp(0)));
});

test("helpers, scripts and Huddl's own are left out", async () => {
  const own = path.join(root, 'code/quiet');
  await claudeFile(11, own, [{ user: 'Asked by a script' }, { says: 'Yes.' }], { entry: 'sdk-cli' });
  await claudeFile(12, own, [{ user: 'A helper' }, { says: 'Yes.' }], { more: { isSidechain: true } });
  await claudeFile(
    13,
    own,
    [{ user: '[T3 Code: the agent in T3 thread "x" sent this message, not the user.] Do it' }, { says: 'Yes.' }],
    { entry: 't3-code' },
  );
  await claudeFile(14, own, [{ user: '<command-name>/clear</command-name>' }]);
  await codexFile(15, own, [event('user_message', { message: 'From Huddl' })], { originator: 'idea-room' });
  await codexFile(16, own, [event('user_message', { message: 'A helper' })], { source: { subagent: 'review' } });
  await codexFile(17, own, [event('user_message', { message: 'A script' })], { source: 'exec' });
  assert.deepEqual(await all([own]), []);
});

test('who is still at work', async () => {
  const own = path.join(root, 'code/busy');
  await claudeFile(21, own, [
    { user: 'Build it' },
    { uses: [{ type: 'tool_use', id: 'a', name: 'Bash', input: { command: 'make' } }] },
  ]);
  await claudeFile(22, own, [{ user: 'Build it' }, { says: 'Built.' }]);
  await codexFile(23, own, [event('task_started'), event('user_message', { message: 'Go' })]);
  await codexFile(24, own, [event('task_started'), event('user_message', { message: 'Go' }), event('task_complete')]);
  const busy = async now =>
    Object.fromEntries((await all([own], now ? { now: () => now } : {})).map(s => [Number(s.id.slice(-2)), s.busy]));
  assert.deepEqual(await busy(), { 21: true, 22: false, 23: true, 24: false });
  // Nobody works for hours without a word: that one was left in the middle.
  assert.deepEqual(await busy(Date.now() + 3600_000), { 21: false, 22: false, 23: false, 24: false });
});

test("T3 Code's worktrees that are gone, and the folder above a project of several repositories", async () => {
  const tree = path.join(t3, 'worktrees/shop/t3-1/web');
  await mkdir(tree, { recursive: true });
  await claudeFile(
    31,
    path.join(t3, 'worktrees/shop/t3-0/web'),
    [{ user: 'In a worktree that is gone' }, { says: 'Yes.' }],
    { entry: 't3-code' },
  );
  await claudeFile(32, path.join(t3, 'worktrees/shop/t3-0'), [{ user: 'Over both repositories' }, { says: 'Yes.' }], {
    entry: 't3-code',
  });
  await claudeFile(33, path.join(t3, 'worktrees/shop/t3-0/api'), [{ user: 'The other repository' }, { says: 'Yes.' }], {
    entry: 't3-code',
  });
  await claudeFile(34, path.join(t3, 'worktrees/bank/t3-0/web'), [{ user: 'The other project' }, { says: 'Yes.' }], {
    entry: 't3-code',
  });
  assert.deepEqual((await all([tree])).map(s => s.first).sort(), [
    'In a worktree that is gone',
    'Over both repositories',
  ]);
  const web = path.join(root, 'code/two/web');
  await claudeFile(35, path.dirname(web), [{ user: 'From above, in T3 Code' }, { says: 'Yes.' }], { entry: 't3-code' });
  await claudeFile(36, path.dirname(web), [{ user: 'From above, in a terminal' }, { says: 'Yes.' }]);
  assert.deepEqual(
    (await all([web])).map(s => s.first),
    ['From above, in T3 Code'],
  );
});

test('a folder on Windows is the same with either slash and either case', async () => {
  const home = path.join(root, 'win'),
    cwd = 'C:\\Users\\Ann\\Code\\Shop';
  assert.equal(slug(cwd), 'C--Users-Ann-Code-Shop');
  await claudeFile(41, cwd, [{ user: 'Hello from Windows' }, { says: 'Hello.' }], { home });
  await claudeFile(42, `${cwd}\\web`, [{ user: 'Hello from below' }, { says: 'Hello.' }], { home });
  await claudeFile(43, 'D:\\Users\\Ann\\Code\\Shop', [{ user: 'Another drive' }, { says: 'Hello.' }], { home });
  await codexFile(44, `\\\\?\\${cwd}`, [event('user_message', { message: 'Codex on Windows' })], { home });
  const list = await new Sessions({ claude: home, codex: home, t3 }).list(['c:/users/ann/code/shop']);
  assert.deepEqual(list.map(s => s.first).sort(), ['Codex on Windows', 'Hello from Windows', 'Hello from below']);
});

test('a very long path is found by its first 200 letters', async () => {
  const deep = path.join(root, 'code', 'a'.repeat(120), 'b'.repeat(120)),
    name = slug(deep);
  await claudeFile(51, deep, [{ user: 'Far down' }, { says: 'Yes.' }], { folder: `${name.slice(0, 200)}-1x2y3z` });
  assert.deepEqual(
    (await all([deep])).map(s => s.first),
    ['Far down'],
  );
});

test('thousands of files are quick, and nothing is read twice', async () => {
  const home = path.join(root, 'many'),
    own = path.join(root, 'code/many');
  for (let n = 0; n < 2000; n += 100)
    await Promise.all(
      Array.from({ length: 100 }, (_, i) =>
        (n + i) % 2
          ? codexFile(
              n + i,
              n + i > 1500 ? own : '/somewhere/else',
              [event('user_message', { message: `Ask ${n + i}` })],
              { home },
            )
          : claudeFile(n + i, own, [{ user: `Ask ${n + i}` }, { says: 'Yes.' }], { home }),
      ),
    );
  const s = new Sessions({ claude: home, codex: home, t3 }),
    first = await s.list([own]);
  assert.equal(first.length, 300);
  const looked = s.opened,
    began = performance.now();
  assert.equal((await s.list([own])).length, 300);
  assert.ok(performance.now() - began < 1500);
  assert.equal(s.opened, looked, 'the second time only sizes and times were asked');
  const file = first.find(x => x.provider === 'claude').file;
  await appendFile(file, `${JSON.stringify({ type: 'ai-title', aiTitle: 'Named just now' })}\n`);
  await utimes(file, new Date(), new Date(Date.now() + 5000));
  assert.ok((await s.list([own])).some(x => x.title === 'Named just now'));
  assert.equal(s.opened, looked + 1);
});

test('the title T3 Code shows, when its database is there', async () => {
  const { DatabaseSync } = await import('node:sqlite'),
    home = path.join(root, 't3-named'),
    own = path.join(root, 'code/named');
  await mkdir(path.join(home, 'userdata'), { recursive: true });
  const file = path.join(home, 'userdata/statev2.sqlite'),
    db = new DatabaseSync(file);
  db.exec('CREATE TABLE orchestration_v2_projection_threads (thread_id TEXT, title TEXT)');
  db.exec('CREATE TABLE orchestration_v2_projection_provider_threads (thread_id TEXT, payload_json TEXT)');
  db.prepare('INSERT INTO orchestration_v2_projection_threads VALUES (?, ?)').run('t', 'The new checkout');
  db.prepare('INSERT INTO orchestration_v2_projection_provider_threads VALUES (?, ?)').run(
    't',
    JSON.stringify({ nativeThreadRef: { nativeId: id(61) } }),
  );
  db.close();
  const was = await readFile(file);
  await claudeFile(61, own, [{ user: 'make a checkout' }, { says: 'Yes.' }], { entry: 't3-code' });
  assert.deepEqual(
    (await all([own], { t3: home })).map(s => s.title),
    ['The new checkout'],
  );
  assert.deepEqual(await readFile(file), was);
  await writeFile(file, 'no database at all');
  assert.deepEqual(
    (await all([own], { t3: home })).map(s => s.title),
    ['make a checkout'],
  );
});

test('what the user said, without what programs put around it', () => {
  assert.equal(words('<system-reminder>\nnoise\n</system-reminder>\nMake it red'), 'Make it red');
  assert.equal(
    words(
      '<command-message>review</command-message><command-name>/review</command-name><command-args>the cart</command-args>',
    ),
    '/review the cart',
  );
  assert.equal(
    words('# Context from my IDE setup:\n\n## Open tabs:\n- a.ts\n\n## My request for Codex:\nFix it\n'),
    'Fix it',
  );
  for (const s of [
    '<command-name>/compact</command-name>',
    '[Request interrupted by user]',
    '<task-notification>x</task-notification>',
  ])
    assert.equal(words(s), '');
});

test('files a plain command wrote', () => {
  assert.deepEqual(
    writtenBy("cat > notes.md <<'E'\nif (a > b.c) x\nE\necho a >> /p/web/log.txt; echo b > /dev/null 2>&1", '/p'),
    ['notes.md', 'web/log.txt'],
  );
  assert.deepEqual(writtenBy('x => y.z; test 1 > 0.5; echo > ../out.txt; echo > "$A/b.txt"', '/p'), []);
});

test('a whole conversation with Claude: words said in between, what was taken back, and files', async () => {
  const own = path.join(root, 'code/whole'),
    file = await claudeFile(71, own, [
      { user: 'Make a cart', uuid: 'one' },
      { uses: [{ type: 'tool_use', id: 'w', name: 'Write', input: { file_path: path.join(own, 'cart.js') } }] },
      {
        type: 'attachment',
        raw: {
          attachment: {
            type: 'queued_command',
            commandMode: 'prompt',
            prompt: [{ type: 'text', text: 'And make it green' }],
          },
        },
      },
      { user: [{ type: 'tool_result', tool_use_id: 'w', content: 'ok' }] },
      { uses: [{ type: 'tool_use', id: 'f', name: 'Edit', input: { file_path: path.join(own, 'broken.js') } }] },
      { user: [{ type: 'tool_result', tool_use_id: 'f', is_error: true, content: 'no' }] },
      { says: 'The cart is there.', uuid: 'end' },
      { user: 'Now delete it all', uuid: 'wrong' },
      { says: 'Deleted.' },
      { user: 'Add a price', parent: 'end' },
      { says: 'The price is there.' },
      { type: 'cost-state', raw: { totalCostUSD: 1.5, modelUsage: { m: {} } } },
    ]),
    r = await new Sessions({ claude, codex, t3 }).read({ provider: 'claude', file });
  assert.deepEqual(
    r.turns.map(t => t.text),
    ['Make a cart', 'And make it green', 'Add a price'],
  );
  assert.deepEqual(
    r.turns.map(t => t.said),
    [[], ['The cart is there.'], ['The price is there.']],
  );
  assert.deepEqual(r.files, ['cart.js']);
  assert.equal(r.last, 'The price is there.');
  assert.equal(r.totals.cost, 1.5);
});

test('a conversation Claude shortened is whole', async () => {
  const file = await claudeFile(72, project, [
      { user: 'The first wish', uuid: 'a' },
      { says: 'Done.', uuid: 'b' },
      { type: 'system', uuid: 'cut', parent: null, raw: { logicalParentUuid: 'not here' } },
      { user: 'This session is being continued from a previous conversation', raw: { isCompactSummary: true } },
      { user: 'The second wish' },
      { says: 'Done too.' },
    ]),
    r = await new Sessions({ claude, codex, t3 }).read({ provider: 'claude', file });
  assert.deepEqual(
    r.turns.map(t => t.text),
    ['The first wish', 'The second wish'],
  );
});

test('a whole conversation with Codex, in the old way of writing and the new one', async () => {
  const s = new Sessions({ claude, codex, t3 }),
    old = await codexFile(81, project, [
      event('user_message', { message: 'Make a cart' }),
      event('patch_apply_end', { success: true, changes: { [path.join(project, 'cart.js')]: {} } }),
      event('agent_message', { message: 'There.' }),
      event('user_message', { message: 'Oh no' }),
      event('agent_message', { message: 'Sorry.' }),
      event('thread_rolled_back', { num_turns: 1 }),
      event('user_message', { message: 'A price' }),
    ]),
    a = await s.read({ provider: 'codex', file: old });
  assert.deepEqual(
    a.turns.map(t => t.text),
    ['Make a cart', 'A price'],
  );
  assert.deepEqual(a.files, ['cart.js']);
  const now = await codexFile(82, project, [
      item('UserMessage', { id: 'u1', content: [{ type: 'text', text: 'Make a cart' }] }),
      item('CommandExecution', { exit_code: 0, command: ['/bin/zsh', '-lc', 'echo > a.txt'] }),
      item('FileChange', { status: 'completed', changes: [{ path: path.join(project, 'b.js') }] }),
      item('AgentMessage', { content: [{ type: 'Text', text: 'There.' }] }),
    ]),
    b = await s.read({ provider: 'codex', file: now });
  assert.deepEqual([b.turns[0].key, b.files, b.last], ['u1', ['a.txt', 'b.js'], 'There.']);
});
