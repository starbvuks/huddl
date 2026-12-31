// The models' own tools: shown and allowed like everything else, and never quietly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Desk } from '../src/desk.mjs';
import { Thread } from '../src/thread.mjs';
import { Skills } from '../src/skills.mjs';
import { cursorPick, Warm } from '../src/providers.mjs';
import { askedAs, edited, fromAcp, fromClaude, fromCodex, other, alike } from '../src/native.mjs';

async function desk(t, access = 'ask') {
  const dir = await mkdtemp(path.join(import.meta.dirname, '.tmp-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const room = new Thread({
      id: 't',
      defaults: { access, folder: dir, seats: [{ id: 'ann', name: 'Ann', provider: 'claude', model: 'm' }] },
      settleMs: 5,
      save() {},
      emit() {},
      agentFor: () => ({ fresh: true, reset() {}, abort() {}, turn: async () => 'PASS' }),
    }),
    d = new Desk({
      data: path.join(dir, 'data'),
      port: 4749,
      thread: id => (id === 't' ? room : null),
      neo: () => ({ list: async () => [] }),
      cua: { tools: [], start: async () => {} },
    });
  const asked = async () => {
      for (let i = 0; i < 300 && !room.acts.some(a => a.state === 'waiting'); i++)
        await new Promise(r => setTimeout(r, 5));
      return room.acts.find(a => a.state === 'waiting');
    },
    ended = async id => {
      for (let i = 0; i < 300 && ['waiting', 'running'].includes(room.acts.find(a => a.id === id).state); i++)
        await new Promise(r => setTimeout(r, 5));
      return room.acts.find(a => a.id === id);
    };
  return { dir, room, d, asked, ended };
}
test('a command of its own waits for a yes, and what came of it is kept', async t => {
  const x = await desk(t),
    p = x.d.permit('t', 'ann', { kind: 'run', key: 'k', command: 'make all', why: 'build' }),
    a = await x.asked();
  assert.equal(a.title, 'make all');
  let done = false;
  p.then(() => {
    done = true;
  });
  await new Promise(r => setTimeout(r, 20));
  assert.equal(done, false);
  x.d.allow(x.room, a.id);
  assert.deepEqual(await p, { yes: true });
  x.d.over('t', 'ann', 'k', { ok: false, out: 'no rule', code: 2 });
  const e = await x.ended(a.id);
  assert.equal(e.state, 'failed');
  assert.equal(e.out, 'no rule');
  assert.equal(e.code, 2);
});
test('a no reaches the tool with the reason', async t => {
  const x = await desk(t),
    p = x.d.permit('t', 'ann', { kind: 'run', key: 'k', command: 'make x' }),
    a = await x.asked();
  x.d.deny(x.room, a.id, 'use make');
  const r = await p;
  assert.equal(r.yes, false);
  assert.match(r.say, /use make/);
  assert.equal((await x.d.permit('t', 'ann', { kind: 'run', key: 'l', command: 'ls -la' })).yes, true);
});
test('changes to several files are shown together and undone together', async t => {
  const x = await desk(t, 'auto'),
    a = path.join(x.dir, 'a.txt'),
    b = path.join(x.dir, 'b.txt');
  await writeFile(a, 'one\n');
  assert.equal(
    (
      await x.d.permit('t', 'ann', {
        kind: 'file',
        key: 'f',
        changes: [
          { path: 'a.txt', edits: [{ old_string: 'one', new_string: 'two' }] },
          { path: b, diff: '+new' },
        ],
      })
    ).yes,
    true,
  );
  await writeFile(a, 'two\n');
  await writeFile(b, 'new');
  x.d.over('t', 'ann', 'f');
  const act = await x.ended(x.room.acts[0].id);
  assert.equal(act.state, 'done');
  assert.equal(act.auto, true);
  assert.match(act.detail, /\+two/);
  assert.equal(act.files.length, 2);
  await x.d.undo(x.room, act.id);
  assert.equal(await readFile(a, 'utf8'), 'one\n');
  await assert.rejects(readFile(b));
});
test('risky things and the room itself ask in Auto, nothing asks in YOLO', async t => {
  const x = await desk(t, 'auto');
  for (const q of [
    { kind: 'run', command: 'rm -rf x' },
    { kind: 'run', command: 'cat ~/Library/idea-room/workspace/threads/a' },
    { kind: 'tool', tool: 'gmail/send_message', title: 'gmail: send message', warn: ['Reaches other people'] },
  ]) {
    const p = x.d.permit('t', 'ann', { ...q, key: 'k' }),
      a = await x.asked();
    assert.ok(a, JSON.stringify(q));
    x.d.deny(x.room, a.id);
    await p;
  }
  x.room.edit({ access: 'yolo' });
  assert.equal((await x.d.permit('t', 'ann', { kind: 'run', command: 'rm -rf x', key: 'y' })).yes, true);
  const p = x.d.permit('t', 'ann', { kind: 'run', command: 'cat ~/Library/idea-room/workspace/threads/a', key: 'z' });
  assert.equal((await p).yes, true);
  x.room.edit({ access: 'auto' });
  const w = x.d.permit('t', 'ann', { kind: 'run', command: 'rm -rf z', key: 'w' });
  assert.ok(await x.asked());
  x.room.edit({ access: 'yolo' });
  x.d.release(x.room);
  assert.equal((await w).yes, true);
  assert.equal(
    (
      await x.d.permit('t', 'ann', {
        kind: 'file',
        key: 'd',
        changes: [{ path: path.join(x.dir, 'data', 'x'), next: 'a' }],
      })
    ).yes,
    false,
  );
});
test('one tool can be allowed for good without allowing the others', async t => {
  const x = await desk(t),
    q = n => ({ kind: 'tool', tool: `figma/${n}`, title: n, key: n }),
    p = x.d.permit('t', 'ann', q('create_file')),
    a = await x.asked();
  x.d.allow(x.room, a.id, false, true);
  await p;
  assert.equal((await x.d.permit('t', 'ann', q('create_file'))).yes, true);
  const o = x.d.permit('t', 'ann', q('make_branch'));
  assert.ok(await x.asked());
  x.d.over('t', 'ann');
  assert.equal((await o).yes, false);
});
test('what is only looking asks nothing, what does something asks', () => {
  for (const [s, n] of [
    ['', 'Agent'],
    ['', 'WebSearch'],
    ['claude_ai_Gmail', 'search_threads'],
    ['claude_ai_Figma', 'get_screenshot'],
    ['context7', 'query-docs'],
    ['deja', 'deja'],
  ])
    assert.equal(other(s, n), null, n);
  assert.equal(other('claude_ai_Gmail', 'send_message').warn[0], 'Reaches other people');
  assert.equal(other('claude_ai_Google_Drive', 'trash_file').warn[0], 'Can delete things');
  assert.equal(other('claude_ai_Gmail', 'create_draft').title, 'Gmail: create draft');
  assert.ok(other('x', 'frobnicate'));
  assert.ok(other('', 'WebFetch', {}, false));
  assert.ok(other('a', 'get_and_delete_item'));
  assert.equal(other('browseros-neo', 'run', { code: 'x' }).kind, 'browser');
});
test('every maker says it differently, the room hears the same', () => {
  assert.deepEqual(fromClaude('Bash', { command: 'ls', description: 'look' }), {
    kind: 'run',
    command: 'ls',
    why: 'look',
  });
  assert.equal(fromClaude('Edit', { file_path: '/a', old_string: 'x', new_string: 'y' }).changes[0].edits.length, 1);
  assert.equal(fromClaude('Read', { file_path: '/a' }), null);
  assert.equal(
    fromCodex('item/commandExecution/requestApproval', { command: "/bin/zsh -lc 'touch a'", cwd: '/w' }).command,
    'touch a',
  );
  assert.equal(
    fromCodex('item/fileChange/requestApproval', {}, { changes: [{ path: '/a', kind: { type: 'add' }, diff: 'hi\n' }] })
      .changes[0].diff,
    '+hi',
  );
  assert.equal(
    fromAcp({
      kind: 'execute',
      title: 'Bash',
      rawInput: {},
      content: [{ type: 'content', content: { type: 'text', text: '{"command": "touch b"}' } }],
    }).command,
    'touch b',
  );
  assert.equal(fromAcp({ kind: 'execute', title: '`touch c`', rawInput: {} }).command, 'touch c');
  assert.equal(
    fromAcp({ kind: 'edit', title: 'x', content: [{ type: 'diff', path: '/a', oldText: null, newText: 'hi' }] })
      .changes[0].next,
    'hi',
  );
  assert.equal(fromAcp({ kind: 'read', title: 'x' }), null);
  assert.equal(edited('a b a', [{ old_string: 'a', new_string: '$&', replace_all: true }]), '$& b $&');
  assert.equal(edited('a', [{ old_string: 'z', new_string: 'y' }]), null);
  assert.equal(
    cursorPick(
      [
        {
          id: 'model',
          options: [{ value: 'grok-4.7[context=256k,reasoning_effort=high,fast=true]', name: 'grok-4.7' }],
        },
      ],
      { model: 'grok-4.7', effort: 'low', fast: false },
    ),
    'grok-4.7[context=256k,reasoning_effort=high,fast=true]',
  ); // only what it offers
  assert.equal(
    cursorPick(
      [
        {
          id: 'model',
          options: [
            { value: 'a[effort=high,fast=true]', name: 'a' },
            { value: 'a[effort=low,fast=false]', name: 'a' },
          ],
        },
      ],
      { model: 'a', effort: 'low', fast: false },
    ),
    'a[effort=low,fast=false]',
  );
});
test('what one of them works out, everyone can use', async t => {
  const dir = await mkdtemp(path.join(import.meta.dirname, '.tmp-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const s = new Skills({ home: dir, own: path.join(dir, 'own') });
  await assert.rejects(s.teach({ teach: 'x', when: 'a', how: 'b' }, 'Ann'));
  await s.teach(
    {
      teach: 'Release the app!',
      when: 'When the app has to go out: "now"',
      how: '1. Run the tests.\n2. Tag it.\n3. Push the tag and wait for the build.',
    },
    'Ann',
  );
  assert.match(await s.tool({ find: 'release the app' }), /release-the-app: When the app has to go out: "now"/);
  assert.match(await s.tool({ read: 'release-the-app' }), /Push the tag/);
});
test('YOLO asks nothing, also in a thread without a folder; Auto still asks about the room itself', async t => {
  const x = await desk(t, 'yolo'),
    home = '~/Library/Application Support/idea-room/workspace',
    own = `${home}/attachments/${x.room.id.slice(0, 8)}/a.png`;
  for (const [command, cwd] of [
    ['touch a.txt', `${home}/empty`],
    ['python3 -c "print(\'the idea room\')"', undefined],
    [`sips "${own}"`, `${home}/empty`],
    ['node a.js', `${home}/empty`],
  ])
    assert.equal((await x.d.permit('t', 'ann', { kind: 'run', command, cwd, key: command })).yes, true, command);
  assert.equal((await x.d.permit('t', 'ann', { kind: 'run', command: 'killall Huddl', key: 'k' })).yes, true);
  x.room.edit({ access: 'auto' });
  for (const [command, cwd] of [
    ['tar c ../threads', `${home}/empty`],
    [`tar c "${home}/empty/../threads"`],
    [`tar c "${own}/../../../threads"`],
    [`tar c "${home}/threads"`],
    [`tar c "${home}/attachments/other/a.png"`],
    ['killall Huddl'],
  ]) {
    const p = x.d.permit('t', 'ann', { kind: 'run', command, cwd, key: command }),
      a = await x.asked();
    assert.ok(a, command);
    x.d.deny(x.room, a.id);
    assert.equal((await p).yes, false);
  }
});
test('what every Claude seat reads first is read once and copied, and read again when it is old, changed or gone', async () => {
  let now = 1,
    made = 0;
  const w = new Warm(
      async () => {
        await new Promise(r => setTimeout(r, 5));
        return `base${++made}`;
      },
      '',
      () => now,
    ),
    key = { model: 'm', effort: 'low', cwd: '/nowhere' };
  assert.deepEqual(await Promise.all([w.take(key), w.take(key), w.take({ ...key, cwd: '/else' })]), [
    'base1',
    'base1',
    'base2',
  ]);
  assert.equal(await w.take(key), 'base1');
  now += 13 * 3600_000;
  assert.equal(await w.take(key), 'base3');
  w.drop('base3');
  assert.equal(await w.take(key), 'base4');
  w.mark = () => 'new';
  assert.equal(await w.take(key), 'base5');
  const bad = new Warm(async () => {
    throw new Error('no');
  });
  assert.equal(await bad.take(key), null);
});
test('a skill called with a slash is told to the models, and a path is not taken for one', async t => {
  const dir = await mkdtemp(path.join(import.meta.dirname, '.tmp-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  let off = [];
  const s = new Skills({ home: dir, own: path.join(dir, 'own'), off: () => off });
  await s.teach(
    {
      teach: 'tidy-up',
      when: 'When something has to be tidied',
      how: 'Look at everything first, then take away what nobody needs.',
    },
    'Ann',
  );
  await s.list();
  assert.deepEqual(s.called('/tidy-up the page, then /tidy-up'), ['tidy-up']);
  assert.deepEqual(s.called('look in /Users/tidy-up or a/tidy-up, not /other'), []);
  off = ['tidy-up'];
  assert.deepEqual(s.called('/tidy-up'), []);
});
test('whoever only hears "rejected" still learns why nothing was written', async t => {
  const x = await desk(t, 'yolo'),
    q = { kind: 'file', changes: [{ path: 'a.txt', next: 'two' }] };
  x.d.work = {
    hold() {
      throw new Error('Bob is changing that file right now.');
    },
  };
  const news = () => x.room.run.get('ann').news.filter(n => /Bob is changing/.test(n.text ?? ''));
  assert.match((await x.d.permit('t', 'ann', { ...q, key: 'a' })).say, /Bob is changing/);
  assert.equal(news().length, 0);
  assert.equal((await x.d.permit('t', 'ann', { ...q, key: 'b', deaf: true })).yes, false);
  assert.equal(news().length, 1);
  assert.match(news()[0].text, /a\.txt was not written/);
});

test('a finished tool call of Codex finds the step it was asked as', () => {
  const asked = [
      { key: 'ask1', server: 'neo', with: alike({ code: 'a', n: { y: 1, x: 2 } }) },
      { key: 'ask2', server: 'neo', with: alike({ code: 'b' }) },
      { key: 'ask3', server: 'notes', with: alike(undefined) },
    ],
    did = (server, args, type = 'mcpToolCall') => askedAs(asked, { type, id: 'call', server, arguments: args });
  assert.equal(did('neo', { code: 'b' }, 'commandExecution'), null);
  assert.equal(did('neo', { code: 'c' }), null, 'two are open and it is neither');
  assert.equal(did('neo', { n: { x: 2, y: 1 }, code: 'a' }), 'ask1');
  assert.equal(did('neo', { code: 'b', more: true }), 'ask2', 'the only one left there');
  assert.equal(did('notes', { q: 1 }), 'ask3');
  assert.equal(asked.length, 0);
});
