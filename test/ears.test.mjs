import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Ear, Terms, cursorHome, hook, slug } from '../src/ears.mjs';
import { Providers } from '../src/providers.mjs';
import { Desk } from '../src/desk.mjs';
import { Thread } from '../src/thread.mjs';
const MAC = process.platform === 'darwin',
  wait = ms => new Promise(r => setTimeout(r, ms)),
  until = async f => {
    for (let i = 0; i < 800 && !f(); i++) await wait(5);
    assert.ok(f(), String(f));
  };
const folder = t => {
  const d = mkdtempSync(path.join(os.tmpdir(), 'ears-'));
  t.after(() => rmSync(d, { recursive: true, force: true }));
  return d;
};
const step = (at, input) =>
  new Promise(ok => {
    const c = execFile('/bin/sh', [path.join(at, 'ear.sh'), path.join(at, 'said')], (_e, out) => ok(out));
    c.stdin.on('error', () => {});
    c.stdin.end(JSON.stringify(input));
  });

test('the hook gives the words to the right one, once, and is silent otherwise', { skip: !MAC }, async t => {
  const at = folder(t),
    dir = path.join(at, 'said');
  hook(at, dir);
  const me = { conversation_id: 'aa-1', tool_name: 'Shell' };
  assert.equal(await step(at, me), '');
  let heard = 0;
  const ear = new Ear({
      file: path.join(dir, 'aa-1.json'),
      heard: () => {
        heard++;
      },
    }),
    going = ear.tell('Make it eight.');
  assert.equal(await step(at, { conversation_id: 'bb-2', tool_name: 'Shell' }), '');
  assert.equal(await step(at, { conversation_id: 'aa-1', parent_tool_call_id: 'x', tool_name: 'Shell' }), '');
  assert.equal(await step(at, { conversation_id: '../aa-1', tool_name: 'Shell' }), '');
  assert.equal(await step(at, { ...me, tool_name: 'WebSearch' }), '');
  assert.equal(
    await step(at, {
      ...me,
      tool_name: 'Write',
      tool_input: { file_path: '/Users/x/.cursor/projects/p/agent-tools/1.txt', content: 'long' },
    }),
    '',
  );
  const [a, b] = await Promise.all([step(at, me), step(at, me)]),
    got = a || b;
  assert.ok(!(a && b));
  assert.match(JSON.parse(got).additional_context, /From Huddl[\s\S]*Make it eight\./);
  assert.equal(await step(at, me), '');
  ear.look();
  assert.equal(await going, true);
  assert.equal(heard, 1);
  // What a tool wrote may name the parent of something: only what stands before the name of the tool counts.
  const next = ear.tell('And nine.');
  assert.match(
    await step(at, { ...me, tool_output: '"parent_tool_call_id": 1, "conversation_id":"bb-2"' }),
    /And nine/,
  );
  const third = ear.tell('And ten.');
  assert.match(
    await step(at, {
      ...me,
      tool_name: 'Write',
      tool_input: { file_path: '/Users/x/shop/a.txt', content: '/projects/p/agent-tools/' },
    }),
    /And ten/,
  );
  ear.end();
  assert.equal(await third, true);
  assert.equal(await next, true);
  assert.deepEqual(readdirSync(dir), []);
});
test('several things wait for one step together, and what nobody heard goes back', async t => {
  const file = path.join(folder(t), 'said', 'a.json'),
    ear = new Ear({ file }),
    one = ear.tell('One.'),
    two = ear.tell('Two "quoted"\nlines.');
  assert.match(JSON.parse(readFileSync(file, 'utf8')).additional_context, /One\.\n\nTwo "quoted"\nlines\./);
  ear.end();
  assert.deepEqual([await one, await two], [false, false]);
  assert.ok(!existsSync(file));
  assert.equal(await ear.tell('Late.'), false);
});
test('whoever waits for an answer is told when a few steps brought nothing across', async () => {
  const ear = new Ear(),
    quiet = ear.tell('Only to know.');
  ear.step();
  ear.step();
  ear.step();
  ear.step();
  let over = false;
  quiet.then(() => {
    over = true;
  });
  await wait(5);
  assert.equal(over, false);
  const asked = ear.tell('Which one?', () => {});
  ear.step();
  ear.step();
  ear.step();
  assert.equal(await asked, false);
});
test('Cursor keeps its own data folder where a connection is signed in', { skip: !MAC }, t => {
  const d = folder(t),
    own = path.join(d, 'own'),
    theirs = path.join(d, 'theirs'),
    at = path.join(d, 'My project'),
    there = path.join(theirs, slug(at));
  mkdirSync(at);
  mkdirSync(there, { recursive: true });
  const go = () => cursorHome(own, at, path.join(d, 'said'), path.join(theirs));
  const name = readdirSync(theirs)[0];
  assert.deepEqual(go(), { CURSOR_DATA_DIR: own });
  const made = readdirSync(path.join(own, 'projects'))[0];
  assert.ok(existsSync(path.join(own, 'projects', made, '.cursor', 'hooks.json')));
  mkdirSync(path.join(theirs, made), { recursive: true });
  writeFileSync(path.join(theirs, made, 'mcp-auth.json'), '{"x":{"clientInfo":{}}}');
  assert.deepEqual(go(), { CURSOR_DATA_DIR: own });
  writeFileSync(path.join(theirs, made, 'mcp-auth.json'), '{"x":{"tokens":{}}}');
  assert.deepEqual(go(), {});
  assert.ok(name);
});

/* ---------- Kimi's commands, run by the room ---------- */
const call = (terms, method, params) =>
  terms.serve({ method: `terminal/${method}`, params: { sessionId: 's', ...params } });
test('a command runs in the walls of whoever asked, and what was said goes under its result, once', async () => {
  const wrapped = [],
    words = ['Make it eight.'],
    terms = new Terms({
      wrap: (c, a) => {
        wrapped.push(c);
        return [c, a];
      },
      word: () => words.shift() ?? '',
    });
  const {
    result: { terminalId },
  } = await call(terms, 'create', {
    command: process.execPath,
    args: ['-e', 'console.log("out"); console.error("err"); console.log(process.env.MINE); process.exitCode = 3'],
    env: [{ name: 'MINE', value: 'yes' }],
  });
  assert.deepEqual(wrapped, [process.execPath]);
  assert.deepEqual((await call(terms, 'wait_for_exit', { terminalId })).result, { exitCode: 3, signal: null });
  const { result } = await call(terms, 'output', { terminalId });
  assert.match(result.output, /out/);
  assert.match(result.output, /err/);
  assert.match(result.output, /yes[\s\S]*Make it eight\.\n$/);
  assert.equal(result.exitStatus.exitCode, 3);
  assert.equal((await call(terms, 'output', { terminalId })).result.output, result.output);
  assert.doesNotMatch(terms.of([{ type: 'terminal', terminalId }]).out, /eight/);
  await call(terms, 'release', { terminalId });
  terms.drop(terms.of([{ type: 'terminal', terminalId }]));
  assert.equal(terms.all.size, 0);
});
test('Stop ends a command with everything it started', { skip: !MAC }, async () => {
  const terms = new Terms({ word: () => 'never' }),
    {
      result: { terminalId },
    } = await call(terms, 'create', { command: '/bin/sh', args: ['-c', 'sleep 47.31 & echo $!; wait'] }),
    x = terms.all.get(terminalId);
  await until(() => /\d+\n/.test(x.out));
  const kid = +x.out;
  await call(terms, 'kill', { terminalId });
  assert.equal((await call(terms, 'wait_for_exit', { terminalId })).result.signal, 'SIGTERM');
  await until(() => {
    try {
      process.kill(kid, 0);
      return false;
    } catch {
      return true;
    }
  });
  assert.doesNotMatch((await call(terms, 'output', { terminalId })).result.output, /never/);
});

/* ---------- a turn of each, with a stand-in for the program ---------- */
// play(say, rpc) is what the program does during one prompt. say(update) is one thing it tells.
function seat(t, provider, play, more = {}) {
  const p = new Providers(path.join(folder(t), 'empty')),
    agent = p.agent(
      {
        id: 'a',
        provider,
        model: 'm',
        full: true,
        folder: '',
        permit: async () => ({ yes: true }),
        over: (...a) => more.over?.(...a),
        ...more.seat,
      },
      'brief',
    ),
    rpc = agent.rpc;
  rpc.ensure = async () => {};
  rpc.open = async () => 'sess-1';
  rpc.hooked = provider === 'cursor';
  rpc.cancel = () => {};
  const say = u => rpc.onEvent({ method: 'session/update', params: { sessionId: 'sess-1', update: u } }),
    words = (text, messageId) =>
      say({
        sessionUpdate: 'agent_message_chunk',
        content: { type: 'text', text },
        ...(messageId ? { messageId } : {}),
      }),
    begin = (id, x = {}) =>
      say({ sessionUpdate: 'tool_call', toolCallId: id, title: 'Shell', kind: 'execute', status: 'pending', ...x }),
    done = (id, x = {}) => say({ sessionUpdate: 'tool_call_update', toolCallId: id, status: 'completed', ...x });
  const steers = [];
  rpc.call = async (method, params) => {
    if (method === '_session/steering') {
      steers.push(params.prompt[0].text);
      return more.steer?.(steers.length) ?? { outcome: 'injected' };
    }
    assert.equal(method, 'session/prompt');
    await play({ words, begin, done, rpc, p, agent });
    return { stopReason: 'end_turn' };
  };
  return { agent, rpc, steers, p };
}
const said = p => path.join(path.dirname(p.cwd), 'ears', 'sess-1.json');
test('Cursor: heard at the end of the step, the first words after it are the answer, and the turn goes on', async t => {
  const at = {},
    h = seat(t, 'cursor', async ({ words, begin, done, p }) => {
      begin('1');
      at.ok = h.agent.tell('Make it eight.', w => {
        at.answer = w;
      });
      await wait(5);
      assert.match(readFileSync(said(p), 'utf8'), /Make it eight/);
      rmSync(said(p));
      done('1');
      words('Eight it is.');
      begin('2');
      assert.equal(at.answer, 'Eight it is.');
      done('2');
      words('All done, with eight.');
    });
  assert.equal(await h.agent.turn('go', () => {}), 'All done, with eight.');
  assert.equal(await at.ok, true);
});
test('a turn that ends first gives the words back before it counts as over', async t => {
  for (const who of ['cursor', 'kimi']) {
    const order = [],
      h = seat(t, who, async ({ words, begin, done }) => {
        begin('1');
        done('1');
        words('Finished.');
        h.agent.tell('Too late.', () => assert.fail('nobody answered')).then(ok => order.push([ok, h.agent.ending]));
      });
    await h.agent.turn('go', () => {}).then(x => order.push(x));
    assert.deepEqual(order, [[false, true], 'Finished.']);
    assert.equal(await h.agent.tell('Nobody there.'), false);
  }
});
test('Kimi: the words come with what its command wrote, and never to a helper', async t => {
  const overs = [],
    h = seat(
      t,
      'kimi',
      async ({ words, begin, done, rpc }) => {
        const run = async id => {
          begin(id, { title: 'Bash' });
          const { terminalId } = rpc.terms
            ? (
                await rpc.refuse({
                  id: 1,
                  method: 'terminal/create',
                  params: { sessionId: 'sess-1', command: 'echo', args: [id] },
                })
              ).result
            : {};
          rpc.onEvent({
            method: 'session/update',
            params: {
              sessionId: 'sess-1',
              update: {
                sessionUpdate: 'tool_call_update',
                toolCallId: id,
                status: 'in_progress',
                content: [{ type: 'terminal', terminalId }],
              },
            },
          });
          await rpc.refuse({ id: 2, method: 'terminal/wait_for_exit', params: { sessionId: 'sess-1', terminalId } });
          const o = (
            await rpc.refuse({ id: 3, method: 'terminal/output', params: { sessionId: 'sess-1', terminalId } })
          ).result.output;
          await rpc.refuse({ id: 4, method: 'terminal/release', params: { sessionId: 'sess-1', terminalId } });
          done(id);
          return o;
        };
        const ok = h.agent.tell('Make it eight.', w => overs.push(w));
        begin('h', { title: 'Agent', rawInput: { subagent_type: 'coder' } });
        assert.equal(await run('one'), 'one\n');
        assert.equal(h.agent.take(), '');
        done('h');
        assert.match(await run('two'), /^two\n\n\[From Huddl[\s\S]*Make it eight\.\n$/);
        assert.equal(await ok, true);
        words('Eight.');
        begin('3');
        done('3');
        words('Done.');
      },
      { over: (_k, r) => r && overs.push(r) },
    );
  if (!h.rpc.terms) return;
  h.rpc.terms.wrap = (c, a) => [c, a];
  assert.equal(await h.agent.turn('go', () => {}), 'Done.');
  assert.deepEqual(
    overs.filter(x => x.out?.trim()),
    [
      { ok: true, out: 'one\n', code: 0 },
      { ok: true, out: 'two\n', code: 0 },
    ],
  );
  assert.ok(overs.includes('Eight.'));
  assert.equal(h.rpc.terms.all.size, 0);
});
test('OpenCode takes it in by itself: what it still says from before is not the answer', async t => {
  const got = [],
    h = seat(t, 'opencode', async ({ words, begin, done }) => {
      begin('1');
      assert.equal(await h.agent.tell('Make it eight.', w => got.push(w)), true);
      words('Now the second.', 'm1');
      begin('2');
      assert.deepEqual(got, []);
      done('2');
      words('Eight it is.', 'm2');
      begin('3');
      done('3');
      words('Done.', 'm3');
    });
  assert.equal(await h.agent.turn('go', () => {}), 'Done.');
  assert.deepEqual(got, ['Eight it is.']);
  assert.match(h.steers[0], /Make it eight/);
});
test('OpenCode told in its last words keeps them and goes on, and says no when nothing runs', async t => {
  const h = seat(t, 'opencode', async ({ words }) => {
    words('Here is the whole answer.', 'm1');
    await h.agent.tell('Only to know.');
    words(' Bye.', 'm1');
    words('PASS', 'm2');
  });
  assert.equal(await h.agent.turn('go', () => {}), 'Here is the whole answer. Bye.');
  let ok;
  const x = seat(
    t,
    'opencode',
    async ({ words }) => {
      words('Done.', 'm1');
      ok = x.agent.tell('Late.');
      await wait(20);
    },
    { steer: () => ({ outcome: 'promptRequired', reason: 'noRunningTurn' }) },
  );
  let first = '';
  const turn = x.agent
    .turn('go', () => {})
    .then(() => {
      first ||= 'turn';
    });
  await wait(5);
  ok.then(() => {
    first ||= 'no';
  });
  await turn;
  assert.equal(await ok, false);
  assert.equal(first, 'no');
});
test('stopped in the middle, nothing that waits is heard later', async t => {
  const h = seat(t, 'cursor', async ({ begin }) => {
      begin('1');
      await wait(60);
    }),
    turn = h.agent.turn('go', () => {}).catch(e => e.message);
  await wait(15);
  const ok = h.agent.tell('Make it eight.');
  await wait(5);
  assert.ok(existsSync(said(h.p)));
  h.agent.abort();
  assert.equal(await turn, 'stopped');
  assert.equal(await ok, false);
  assert.ok(!existsSync(said(h.p)));
});
test('in a shared thread the hook lies inside the walls, and its rules keep the words unread', {
  skip: !MAC,
}, async t => {
  const p = new Providers(path.join(folder(t), 'empty')),
    a = p.agent({ provider: 'cursor', model: 'm', closed: true, thread: 'th1' }, 'brief'),
    d = path.join(path.dirname(p.cwd), 'closed', 'th1');
  assert.equal(a.ears, path.join(d, 'ears'));
  assert.match(readFileSync(path.join(d, '.cursor', 'hooks.json'), 'utf8'), /closed\/th1\/ears/);
  assert.ok(
    !JSON.parse(readFileSync(path.join(d, '.cursor', 'cli.json'), 'utf8')).permissions.allow.includes('Read(**)'),
  );
  assert.equal(typeof a.tell, 'function');
  assert.equal(await a.tell('Nobody runs.'), false);
  assert.equal(p.agent({ provider: 'claude', model: 'm', closed: true, thread: 'th1' }, 'brief').tell, undefined);
  assert.match(readFileSync(new URL('../src/providers.mjs', import.meta.url), 'utf8'), /const CHATS = \[[^\]]*'ears'/);
});
test('Cursor in a process for each turn hears it the same way', { skip: !MAC }, async t => {
  const dir = folder(t),
    fake = path.join(dir, 'cursor'),
    p = new Providers(path.join(dir, 'data', 'empty')),
    got = [];
  writeFileSync(
    fake,
    `#!/bin/sh\nsay() { echo "$1"; }\nsay '{"session_id":"s-9"}'\nsay '{"type":"tool_call","subtype":"started","tool_call":{}}'\nfor i in $(seq 200); do [ -f "$EARS/s-9.json" ] && break; sleep .02; done\nprintf '{"conversation_id":"s-9","tool_name":"Shell"}' | /bin/sh "$HOOK" "$EARS" > "$EARS/../got"\nsay '{"type":"tool_call","subtype":"completed"}'\nsay '{"type":"assistant","timestamp_ms":1,"message":{"content":[{"type":"text","text":"Eight."}]}}'\nsay '{"type":"tool_call","subtype":"started","tool_call":{}}'\nsay '{"type":"assistant","timestamp_ms":1,"message":{"content":[{"type":"text","text":"Done."}]}}'\nsay '{"type":"result"}'\n`,
  );
  chmodSync(fake, 0o755);
  const a = p.agent({ provider: 'cursor', model: 'm' }, 'brief');
  a.command = () => ['/usr/bin/env', [`EARS=${a.ears}`, `HOOK=${path.join(p.cwd, '.cursor', 'ear.sh')}`, fake]];
  const turn = a.turn('go', () => {});
  await until(() => a.ear);
  assert.equal(await a.tell('Make it eight.', w => got.push(w)), true);
  assert.equal(await turn, 'Done.');
  assert.deepEqual(got, ['Eight.']);
  assert.match(readFileSync(path.join(a.ears, '..', 'got'), 'utf8'), /Make it eight/);
  assert.equal(await a.tell('Nobody.'), false);
});

/* ---------- the room around it ---------- */
test('a result of the room carries what waits, to the one who asked and only when it arrives', async () => {
  const waits = ['[From Huddl] Make it eight.'],
    t = {
      id: 't',
      seat: id => (id === 'a' ? { id } : null),
      run: new Map([['a', { agent: { take: () => waits.shift() ?? '' } }]]),
    },
    desk = Object.create(Desk.prototype);
  desk.doors = new Map([['k', { thread: 't', seat: 'a' }]]);
  desk.thread = () => t;
  desk.served = async (_, b) => ({
    status: 200,
    body: { id: b.id, result: { content: [{ type: 'text', text: 'ok' }] } },
  });
  const texts = async (body, gone) => (await desk.serve('k', body, gone)).body.result.content.map(c => c.text.trim());
  assert.deepEqual(await texts({ id: 1, method: 'tools/call' }, () => true), ['ok']);
  assert.deepEqual(await texts({ id: 1, method: 'tools/list' }), ['ok']);
  assert.deepEqual(await texts({ id: 1, method: 'tools/call' }), ['ok', '[From Huddl] Make it eight.']);
  assert.deepEqual(await texts({ id: 1, method: 'tools/call' }), ['ok']);
});
test('what came too late is the next thing they hear, all of it, once, and nobody is cut off', async t => {
  const prompts = [],
    cut = [],
    waits = [];
  let open, main;
  const agent = {
    fresh: false,
    ending: false,
    abort() {
      cut.push(1);
    },
    reset() {},
    tell: text => new Promise(ok => waits.push([text, ok])),
    turn: p => {
      agent.ending = false;
      prompts.push(p);
      return prompts.length > 1
        ? Promise.resolve('PASS')
        : new Promise(ok => {
            open = ok;
          });
    },
  };
  main = new Thread({
    id: 'late',
    defaults: {
      title: 'T',
      seats: ['Ann', 'Bob'].map(n => ({
        id: n.toLowerCase(),
        name: n,
        provider: n,
        model: 'm',
        ...(n === 'Bob' ? { muted: true } : {}),
      })),
      depth: 1,
      mode: 'open',
      hands: true,
      files: true,
    },
    agentFor: s => (s.id === 'ann' ? agent : { ...agent, turn: async () => 'PASS' }),
    emit() {},
    save() {},
    settleMs: 2,
    graceMs: 20,
    top: () => main,
    present: () => Date.now(),
  });
  t.after(() => main.halt());
  main.say('Fix the price in the shop');
  await until(() => open);
  main.lead = { id: 'ann', n: 1, at: new Date().toISOString() };
  main.add('bob', '@Ann the tax is rounded twice');
  main.say('actually make the price eight, not five');
  await until(() => waits.length === 2);
  assert.doesNotMatch(waits[1][0], /rounded twice/);
  agent.ending = true;
  for (const [, ok] of waits) ok(false);
  await wait(0);
  open('It is five now.');
  await until(() => prompts.length > 1);
  assert.equal(prompts.slice(1).join().split('rounded twice').length, 2);
  assert.match(prompts[1], /make the price eight/);
  assert.deepEqual(cut, []);
  assert.ok(main.messages.some(m => m.text === 'It is five now.'));
  await until(() => !main.talking());
  await wait(40);
  assert.equal(prompts.length, 2);
});
test('looking whether something was said takes a moment only', { skip: !MAC }, t => {
  const at = folder(t);
  hook(at, path.join(at, 'said'));
  // Read from a file: the script often ends before it has read everything, and writing to it then fails.
  writeFileSync(path.join(at, 'call'), '{"conversation_id":"a","tool_name":"Shell"}');
  const ms = [];
  for (let i = 0; i < 25; i++) {
    const a = performance.now();
    execFileSync('/bin/sh', [path.join(at, 'ear.sh'), path.join(at, 'said')], {
      stdio: [openSync(path.join(at, 'call')), 'pipe', 'inherit'],
    });
    ms.push(performance.now() - a);
  }
  ms.sort((a, b) => a - b);
  t.diagnostic(`median ${ms[12].toFixed(1)} ms`);
  assert.ok(ms[12] < 60, `${ms[12]} ms`);
});
