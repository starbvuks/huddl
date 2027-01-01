import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Answers, edges, parts } from '../src/answers.mjs';
import { Desk } from '../src/desk.mjs';
import { Files } from '../src/files.mjs';
import { promptFor } from '../src/prompt.mjs';
import { Thread } from '../src/thread.mjs';

// The smallest real picture, and the head of a very long one.
const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  ),
  picture = { type: 'image', data: PNG.toString('base64'), mimeType: 'image/png' },
  kinds = r => r.content.map(c => c.type),
  wait = ms => new Promise(r => setTimeout(r, ms));
async function files(t) {
  const d = await mkdtemp(path.join(tmpdir(), 'answers-'));
  t.after(() => rm(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  return new Files(d);
}

test('a picture stays a picture, however the app sends it, and in its place between the words', async t => {
  const a = new Answers({ files: await files(t) }),
    asked = [];
  const r = await a.shape(
    't',
    {
      content: [
        { type: 'text', text: 'First' },
        picture,
        { type: 'text', text: `Second data:image/png;base64,${PNG.toString('base64').padEnd(240, 'A')} end` },
        { type: 'resource', resource: { uri: 'shot://1', mimeType: 'image/png', blob: PNG.toString('base64') } },
        { type: 'resource_link', uri: 'shot://2', name: 'Checkout', mimeType: 'image/png' },
        { type: 'resource_link', uri: 'https://a.dev/x.png', name: 'Web', mimeType: 'image/png' },
        { type: 'resource_link', uri: 'note://3', name: 'Notes', mimeType: 'text/markdown', description: 'Why' },
      ],
    },
    {
      app: 'Shots',
      read: async uri => {
        asked.push(uri);
        return [{ uri, mimeType: 'image/png', blob: PNG.toString('base64') }];
      },
    },
  );
  assert.deepEqual(kinds(r), ['text', 'image', 'text', 'image', 'text', 'image', 'text', 'image', 'text', 'text']);
  assert.ok(r.content.filter(c => c.type === 'image').every(c => c.mimeType === 'image/png' && c.data.length > 50));
  assert.deepEqual(asked, ['shot://2'], 'Huddl goes to no web address by itself');
  assert.match(
    r.content.at(-1).text,
    /Notes, text\/markdown, Why: note:\/\/3 \(open it with apps: app "Shots", read "note:\/\/3"\)/,
  );
});
test('what is no picture a model can take is saved, and says where', async t => {
  const f = await files(t),
    a = new Answers({ files: f }),
    pdf = Buffer.from('%PDF-1.4\n\0\x01\x02'),
    r = await a.shape(
      't',
      {
        content: [
          {
            type: 'resource',
            resource: { uri: 'x://a/plan.pdf', mimeType: 'application/pdf', blob: pdf.toString('base64') },
          },
        ],
      },
      { app: 'X' },
    );
  const at = r.content[0].text.match(/saved as (.+)\)$/)[1];
  assert.deepEqual(await readFile(at), pdf);
  const none = await new Answers().shape(
    't',
    { content: [{ type: 'audio', data: Buffer.from([0, 1, 2]).toString('base64'), mimeType: 'audio/wav' }] },
    { app: 'X' },
  );
  assert.match(none.content[0].text, /cannot be shown/);
  const odd = await a.shape('t', { content: [], structuredContent: { a: 1 } }, { app: 'X' });
  assert.match(odd.content[0].text, /"a": 1/);
  assert.match((await a.shape('t', { content: [], isError: true }, { app: 'X' })).content[0].text, /nothing/);
});
test('a long answer comes in parts, only to the thread that asked, and nothing of it is lost', async () => {
  const a = new Answers(),
    long = Array.from({ length: 6000 }, (_, i) => `line ${i} of the list`).join('\n'),
    r = await a.shape('t', { content: [{ type: 'text', text: long }, picture] }, { app: 'X' });
  assert.equal(r.content[1].type, 'image', 'a picture is never held back by a long text');
  const id = r.content.at(-1).text.match(/more "(\w+)-1"/)[1];
  let all = r.content[0].text;
  for (let n = 1; ; n++) {
    const x = a.more('t', `${id}-${n}`);
    all += x.content[0].text;
    if (/last part/.test(x.content.at(-1).text)) break;
    assert.match(x.content.at(-1).text, new RegExp(`"${id}-${n + 1}"`));
  }
  assert.equal(all, long);
  assert.ok(r.content[0].text.endsWith('\n'), 'cut at the end of a line');
  assert.throws(() => a.more('other', `${id}-1`), /not kept/);
  assert.throws(() => a.more('t', `${id}-99`), /parts/);
  assert.equal(parts('😀'.repeat(20), 5).join(''), '😀'.repeat(20));
  assert.ok(parts('😀'.repeat(20), 5).every(p => !/[\uD800-\uDBFF]$/.test(p)));
});
test('many pictures come eight at a time', async () => {
  const a = new Answers(),
    r = await a.shape('t', { content: Array(19).fill(picture) }, { app: 'X' });
  assert.equal(kinds(r).filter(k => k === 'image').length, 8);
  const id = r.content.at(-1).text.match(/11 pictures.*more "(\w+)-1"/)[1];
  assert.equal(kinds(a.more('t', `${id}-1`)).filter(k => k === 'image').length, 8);
  assert.equal(kinds(a.more('t', `${id}-2`)).filter(k => k === 'image').length, 3);
});
test('the size of a picture is read from its first bytes', () => {
  assert.deepEqual(edges(PNG), { w: 1, h: 1 });
  const gif = Buffer.concat([Buffer.from('GIF89a'), Buffer.from([0x20, 3, 0x58, 2]), Buffer.alloc(8)]);
  assert.deepEqual(edges(gif), { w: 800, h: 600 });
  const jpg = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 2, 0x58, 3, 0x20, 3, 1, 1, 1, 1, 1, 1, 1, 1,
  ]);
  assert.deepEqual(edges(jpg), { w: 800, h: 600 });
  const webp = Buffer.concat([
    Buffer.from('RIFF\0\0\0\0WEBPVP8X\0\0\0\0\0\0\0\0', 'latin1'),
    Buffer.from([0x1f, 3, 0, 0x57, 2, 0]),
  ]);
  assert.deepEqual(edges(webp), { w: 800, h: 600 });
  assert.equal(edges(Buffer.from('hello')), null);
});

const seats = [{ id: 'ann', name: 'Ann', provider: 'codex', model: 'm' }];
const thread = more =>
  new Thread({
    id: 't',
    defaults: { seats, hands: true },
    save() {},
    emit() {},
    settleMs: 5,
    agentFor: seat => ({ fresh: true, seat, abort() {}, reset() {}, turn: async () => 'PASS' }),
    ...more,
  });
test('a picture that took long is seen in the next turn', async t => {
  const f = await files(t),
    heard = [],
    room = thread({
      load: x => f.load('t', x),
      agentFor: seat => ({
        fresh: true,
        seat,
        abort() {},
        reset() {},
        async turn(text) {
          heard.push({ text, got: room.run.get('ann').pictures });
          return 'PASS';
        },
      }),
    }),
    desk = new Desk({
      data: f.root,
      port: 1,
      thread: () => room,
      files: f,
      holdMs: 20,
      links: {
        plan: () => ({ id: 'x', app: 'Shots', tool: 'find', title: 'find', args: {}, reads: true, warn: [] }),
        call: () => wait(120).then(() => ({ content: [picture] })),
      },
      neo: () => ({ list: async () => [], call: async () => ({}) }),
      cua: { start: async () => {}, kill() {} },
    });
  t.after(() => room.halt());
  const token = desk.door('t', 'ann').split('/').at(-1),
    r = await desk.served(
      token,
      { id: 1, method: 'tools/call', params: { name: 'apps', arguments: { app: 'Shots', tool: 'find', args: {} } } },
      () => false,
    );
  assert.match(r.body.result.content[0].text, /running/);
  while (!room.acts.some(a => a.state === 'done')) await wait(5);
  while (!heard.length) await wait(5);
  const [{ text, got }] = heard;
  assert.equal(got.length, 1);
  assert.deepEqual(await readFile(got[0].path), PNG);
  assert.match(text, /\(image 1 is from Shots: find\)/);
});
test('what is there to use is told once, again when it changes, and again when the conversation was cut short', t => {
  let apps = '- OpenUI: real screens';
  const room = thread({
      tools: {
        apps: who => (who === 'codex' ? apps : ''),
        skills: (_who, full) => (full ? '- a: x' : '- a: x\n- b: y'),
      },
    }),
    r = room.run.get('ann'),
    say = () => promptFor(room, 'ann', 'first');
  t.after(() => room.halt());
  assert.match(say(), /Connected apps[^\n]*\n- OpenUI: real screens[\s\S]*More skills of the user[^\n]*\n- a: x\n/);
  r.agent.fresh = false;
  assert.doesNotMatch(say(), /OpenUI|More skills of the user/);
  apps = '- OpenUI: real screens\n- Tracker: issues';
  assert.match(say(), /Tracker/);
  r.agent.load = { used: 90_000, size: 200_000 };
  assert.doesNotMatch(say(), /Tracker/);
  r.agent.load = { used: 20_000, size: 200_000 };
  assert.match(say(), /Tracker[\s\S]*More skills of the user/);
  assert.doesNotMatch(say(), /Tracker/);
  apps = '';
  assert.match(say(), /No app is connected any more/);
  apps = '- Secret: x';
  room.meta.guest = { name: 'Dad' };
  r.agent.fresh = true;
  assert.doesNotMatch(say(), /Secret|More skills of the user/, 'never in a thread shared with a guest');
});
