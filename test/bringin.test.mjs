import assert from 'node:assert/strict';
import { appendFile, mkdir, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { asksOf, requests } from '../public/parts.js';
import { Ahead } from '../src/ahead.mjs';
import { asked } from '../src/asked.mjs';
import { Bringin } from '../src/bringin.mjs';
import { fitting, shownAt, withOld } from '../src/brought.mjs';
import { detail } from '../src/guests.mjs';
import { GET_THREAD } from '../src/http/get.mjs';
import { POST_THREAD } from '../src/http/post-thread.mjs';
import { promptFor } from '../src/prompt.mjs';
import { Sessions } from '../src/sessions.mjs';
import { Thread } from '../src/thread.mjs';
import { claudeFile, codexFile, event, id } from './made-up.mjs';

const MODELS = [
  { id: 'claude', models: [{ id: 'claude-opus-5-6', name: 'Opus 5.6' }] },
  { id: 'codex', models: [{ id: 'gpt-6-luna', name: 'Luna' }] },
];
let root,
  count = 0;
before(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bringin-'));
});
after(() => rm(root, { recursive: true, force: true }));

/** A project of its own with a thread in it. `reply` is what the agents answer. */
async function place({ reply = () => 'Yes.', out = {}, catalog = MODELS, meta = {} } = {}) {
  const at = path.join(root, `p${++count}`),
    project = path.join(at, 'shop'),
    home = path.join(at, 'home'),
    agents = [],
    prompts = [],
    kept = [],
    sent = [];
  await mkdir(project, { recursive: true });
  const bringin = new Bringin({
    sessions: new Sessions({ claude: home, codex: home, t3: home }),
    root: path.join(at, 'attachments'),
    rooms: null,
    catalog: () => catalog,
    out: () => out,
    keep: (...x) => kept.push(x),
  });
  const make = (events = [], more = {}) =>
    new Thread({
      id: 't',
      events,
      defaults: {
        seats: [{ id: 'ann', name: 'Ann', provider: 'kimi', model: 'k' }],
        folder: project,
        files: true,
        ...meta,
        ...more,
      },
      settleMs: 5,
      againMs: 1,
      save: () => {},
      emit: (type, d) => sent.push([type, d]),
      bringin,
      agentFor: seat => {
        const a = {
          seat,
          fresh: true,
          reset() {
            a.fresh = true;
          },
          abort() {},
          async turn(prompt) {
            prompts.push({ id: seat.id, prompt, fork: seat.fork });
            const said = reply(seat, prompt);
            a.fresh = false;
            seat.forked?.();
            return said;
          },
        };
        agents.push(a);
        return a;
      },
    });
  return { project, home, bringin, agents, prompts, kept, sent, make, t: make() };
}
const talk = [
  { user: 'Make the cart green. <system-reminder>noise</system-reminder>' },
  { uses: [{ type: 'tool_use', id: 'w', name: 'Write', input: { file_path: '' } }] },
  { user: [{ type: 'tool_result', tool_use_id: 'w', content: 'ok' }] },
  { says: 'The cart is green.' },
  { user: 'And think about a price tag' },
  { says: 'A price tag would sit on the left.' },
  {
    type: 'cost-state',
    raw: { totalCostUSD: 2, modelUsage: { 'claude-opus-5-6': { inputTokens: 5, outputTokens: 5 } } },
  },
];
const inShop = project =>
  talk.map(x => (x.uses ? { uses: [{ ...x.uses[0], input: { file_path: path.join(project, 'cart.js') } }] } : x));
const key = n => `claude:${id(n)}`;

test('the agent goes on in a copy, and the original is not touched', async () => {
  const p = await place(),
    file = await claudeFile(1, p.project, inShop(p.project), { home: p.home, entry: 't3-code' }),
    was = [await readFile(file), (await stat(file)).mtimeMs];
  const [s] = await p.bringin.list(p.t);
  assert.deepEqual([s.app, s.name, s.file, s.here], ['T3 Code', 'Opus 5.6', undefined, undefined]);
  const r = await p.bringin.bring(p.t, key(1)),
    head = p.t.messages[0];
  assert.equal(p.t.messages.length, 1);
  assert.deepEqual([r.state, head.n, head.text], ['waiting', 3, 'Brought in from T3 Code: Make the cart green.']);
  assert.equal(p.t.meta.title, 'Make the cart green.');
  const seat = p.t.seat(r.seat);
  assert.deepEqual([seat.provider, seat.model, seat.name], ['claude', 'claude-opus-5-6', 'Opus 5.6']);
  // What it had cost before it came here is not counted as spent here.
  assert.deepEqual(
    p.kept.map(([f, x]) => [path.extname(f), x.cost]),
    [['.jsonl', 2]],
  );
  // Nobody starts talking because of it.
  assert.equal(p.t.active(), false);
  const copy = p.bringin.at(p.t, head.brought.id, 'jsonl');
  assert.deepEqual(await readFile(copy), was[0]);

  await p.t.speak(seat.id, 'chat');
  const [mine] = p.prompts;
  assert.equal(mine.fork, copy);
  assert.match(mine.prompt, /It was yours: everything up to here is your own memory/);
  assert.doesNotMatch(mine.prompt, /The cart is green/);
  assert.equal(p.t.messages[0].brought.state, 'in');
  assert.equal(p.agents.at(-1).seat.fork, undefined);
  for (let i = 0; i < 100 && (await stat(copy).catch(() => null)); i++) await new Promise(r => setTimeout(r, 5));
  await assert.rejects(stat(copy));
  assert.deepEqual([await readFile(file), (await stat(file)).mtimeMs], was);
});

test('the others get what the user said, what came of it, the last state and the files', async () => {
  const p = await place();
  await claudeFile(1, p.project, inShop(p.project), { home: p.home, entry: 't3-code' });
  await p.bringin.bring(p.t, key(1));
  const text = promptFor(p.t, 'ann', 'chat');
  assert.match(text, /#1 \(2026-11-03 10:00\) Make the cart green\.\n/);
  assert.match(text, /What came of it: The cart is green\. \(changed cart\.js\)/);
  assert.match(text, /#2 .*And think about a price tag/);
  assert.match(text, /How it stood at the end:\n<<<\nA price tag would sit on the left\./);
  assert.match(text, /Opus 5\.6 had that conversation and remembers all of it, so ask Opus 5\.6/);
  assert.match(text, /All of it can be read in .*brought-[0-9a-f]{12}\.md/);
  assert.doesNotMatch(text, /noise/);
});

test('what they asked for there is asked for here', async () => {
  const p = await place();
  await claudeFile(1, p.project, inShop(p.project), { home: p.home });
  await p.bringin.bring(p.t, key(1));
  const { messages } = p.t,
    of = jobs => asked({ messages, jobs, here: 't' });
  assert.deepEqual(
    of([]).map(a => [a.n, a.state, a.old.app]),
    [
      [2, 'before', 'Claude Code'],
      [1, 'before', 'Claude Code'],
    ],
  );
  // The planner reads them with what came of each, and a piece it makes of one belongs to that wish and shows at the entry.
  const saved = [],
    ahead = new Ahead({
      ask: null,
      work: { rooms: { people: () => [] }, jobs: () => [], live: () => [], save: (_, j) => saved.push(j) },
    });
  assert.match(
    ahead.tell(p.t, ['ann'], ahead.said(p.t), ['Ann']),
    /#1 \[said earlier, in Claude Code; what came of it there: The cart is green\., changed cart\.js\] Make the cart green/,
  );
  ahead.put(p.t, { title: 'A price tag', said: [2], missing: 'all', where: '' });
  const job = { ...saved[0], state: 'done', landed: new Date().toISOString() };
  assert.match(job.words, /^#2: And think about a price tag/);
  assert.deepEqual([job.n, shownAt(messages, 2)], [3, 3]);
  assert.equal(of([job]).find(a => a.n === 2).state, 'there');
  assert.deepEqual([...requests({ messages, jobs: [job], here: 't' }).keys()], [3]);
  // The entry itself is no wish.
  assert.deepEqual(asksOf(messages), []);
  assert.deepEqual(
    withOld(messages).map(m => m.n),
    [1, 2],
  );
});

test('bringing it in again adds only what is new', async () => {
  const p = await place(),
    file = await claudeFile(1, p.project, inShop(p.project), { home: p.home });
  await p.bringin.bring(p.t, key(1));
  await assert.rejects(p.bringin.bring(p.t, key(1)), /Nothing new/);
  assert.equal((await p.bringin.list(p.t))[0].here.more, false);
  const [copy] = [p.bringin.at(p.t, p.t.messages[0].brought.id, 'jsonl')],
    at = '2026-11-03T11:00:00.000Z',
    line = x => `${JSON.stringify({ cwd: p.project, timestamp: at, parentUuid: '1-5', ...x })}\n`;
  await appendFile(
    file,
    line({ type: 'user', uuid: 'new', message: { content: 'Now make it round' } }) +
      line({
        type: 'assistant',
        uuid: 'a',
        parentUuid: 'new',
        message: { model: 'm', stop_reason: 'end_turn', content: [{ type: 'text', text: 'It is round.' }] },
      }),
  );
  assert.equal((await p.bringin.list(p.t))[0].here.more, true);
  const r = await p.bringin.bring(p.t, key(1)),
    { brought } = p.t.messages[1];
  assert.deepEqual(
    [r.state, brought.asks.map(a => [a.n, a.text]), brought.last],
    ['more', [[4, 'Now make it round']], 'It is round.'],
  );
  assert.equal(p.t.meta.seats.length, 2);
  // The agent has not begun yet, so it begins with all of it.
  assert.deepEqual(await readFile(copy), await readFile(file));
  assert.match(promptFor(p.t, 'ann', 'chat'), /since it was brought in before, oldest first:\n#4/);
});

test('while it is still working, it says so', async () => {
  const p = await place();
  await claudeFile(1, p.project, talk.slice(0, 2), { home: p.home });
  assert.equal((await p.bringin.list(p.t))[0].busy, true);
  const r = await p.bringin.bring(p.t, key(1));
  assert.equal(p.t.messages[0].brought.busy, true);
  assert.match(promptFor(p.t, r.seat, 'chat'), /in the middle of something when it was brought in/);
});

test('without its provider it comes in as text, and says why', async () => {
  for (const [o, why] of [
    [{ out: { claude: true } }, /^Claude is not connected here, so what was said came along, but not Claude itself\.$/],
    [{ catalog: [{ id: 'claude', error: 'no', models: [] }] }, /^Claude does not answer right now/],
  ]) {
    const p = await place(o);
    await claudeFile(1, p.project, inShop(p.project), { home: p.home });
    const r = await p.bringin.bring(p.t, key(1));
    assert.equal(r.state, 'text');
    assert.match(r.why, why);
    assert.equal(p.t.meta.seats.length, 1);
    assert.match(promptFor(p.t, 'ann', 'chat'), /Nobody here remembers more of it than what is below/);
  }
});

test('when it cannot be picked up again, the agent goes by what was said', async () => {
  let tries = 0;
  const p = await place({
    reply: seat => {
      if (!seat.fork) return 'I read it.';
      tries++;
      throw new Error('No conversation found with that id');
    },
  });
  await claudeFile(1, p.project, inShop(p.project), { home: p.home });
  const { seat } = await p.bringin.bring(p.t, key(1));
  await p.t.speak(seat, 'chat');
  const { brought } = p.t.messages[0];
  assert.deepEqual([tries, brought.state, p.t.messages.at(-1).text], [2, 'text', 'I read it.']);
  assert.match(brought.why, /could not go on in that conversation/);
  assert.match(p.prompts.at(-1).prompt, /Make the cart green/);
});

test('out of usage it waits, and still has its memory after', async () => {
  const p = await place({
    reply: () => {
      throw new Error('You have hit your usage limit');
    },
  });
  await claudeFile(1, p.project, inShop(p.project), { home: p.home });
  const { seat } = await p.bringin.bring(p.t, key(1));
  await p.t.speak(seat, 'chat');
  assert.equal(p.t.messages[0].brought.state, 'waiting');
  assert.ok(p.agents.at(-1).seat.fork);
});

test('after a restart it still goes on where it was', async () => {
  const p = await place();
  await claudeFile(1, p.project, inShop(p.project), { home: p.home });
  const { seat } = await p.bringin.bring(p.t, key(1)),
    again = p.make([{ t: 'meta', ...p.t.meta }, ...p.t.messages.map(m => ({ t: 'msg', ...m }))]);
  assert.equal(
    p.agents.findLast(a => a.seat.id === seat).seat.fork,
    p.bringin.at(p.t, again.messages[0].brought.id, 'jsonl'),
  );
});

test('Codex goes on by the number of the conversation', async () => {
  const p = await place();
  await codexFile(
    2,
    p.project,
    [
      event('user_message', { message: 'Count the shoes' }),
      event('agent_message', { message: 'Nine.' }),
      event('task_complete'),
    ],
    { home: p.home },
  );
  const { seat } = await p.bringin.bring(p.t, `codex:${id(2)}`),
    { fork, apart } = p.agents.findLast(a => a.seat.id === seat).seat;
  assert.deepEqual([fork, apart, p.t.seat(seat).name], [id(2), 'Count the shoes (in Huddl)', 'Luna']);
});

test('the page gets the entry, and the old conversation only when it is opened', async () => {
  const p = await place();
  await claudeFile(1, p.project, inShop(p.project), { home: p.home });
  await p.bringin.bring(p.t, key(1));
  const [m] = p.t.detail().messages;
  assert.equal(m.brought.asks, 2);
  assert.doesNotMatch(JSON.stringify([m, p.sent]), /price tag/);
  const r = await p.bringin.read(p.t, m.brought.id);
  assert.deepEqual(
    r.turns.map(x => [x.text, x.said]),
    [
      ['Make the cart green.', ['The cart is green.']],
      ['And think about a price tag', ['A price tag would sit on the left.']],
    ],
  );
  assert.equal(await p.bringin.read(p.t, '../../secret'), null);
});

test('where a guest is, there is nothing of it', async () => {
  const p = await place();
  await claudeFile(1, p.project, inShop(p.project), { home: p.home });
  await p.bringin.bring(p.t, key(1));
  const shared = p.make([
      { t: 'meta', ...p.t.meta, guest: { name: 'Eve' }, files: false },
      ...p.t.messages.map(m => ({ t: 'msg', ...m })),
    ]),
    codes = [],
    ask = {
      app: { bringin: p.bringin },
      t: shared,
      rest: [],
      b: { key: key(1) },
      end: c => codes.push(c),
      json: () => codes.push(200),
    };
  await GET_THREAD.bringin(ask);
  await GET_THREAD.bringin({ ...ask, rest: [shared.messages[0].brought.id] });
  await POST_THREAD.bringin(ask);
  assert.deepEqual(codes, [404, 404, 404]);
  assert.deepEqual(detail(shared.detail(), {}).messages, []);
  assert.doesNotMatch(promptFor(shared, 'ann', 'chat'), /cart/);
  assert.ok(p.agents.slice(-2).every(a => !a.seat.fork));
});

test('all their words come along, and only the longest are cut', () => {
  const l = fitting(['short', 'x'.repeat(9000), 'y'.repeat(9000)], 8000, 12_000);
  assert.equal(l[0], 'short');
  assert.ok(l[1].endsWith('… (cut short)') && l.join('').length < 8100);
});
