import test from 'node:test';
import assert from 'node:assert/strict';
import { given } from './source.mjs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { cleanGist, gistOf, gistText, oldGist, readGist } from '../public/gist.js';
import { digest } from '../src/recap.mjs';

test('the written part is taken in parts, and only what fits the page', () => {
  const g = readGist(
    'Here you go:\n```json\n{"lead":"**It works.**","points":[{"text":"Faster now (#12)","n":12},"Mails go out (see #3)",{"text":"Too far","n":99},{"text":""},7],"split":[{"about":"Price","sides":[{"name":"@Codex","says":"48 hours"},{"name":"","says":"x"}],"settle":"Numbers","n":4}],"next":["Show it"]}\n```',
    20,
  );
  assert.deepEqual(g, {
    lead: 'It works.',
    points: [{ text: 'Faster now', n: 12 }, { text: 'Mails go out', n: 3 }, { text: 'Too far' }],
    split: [{ about: 'Price', sides: [{ name: 'Codex', says: '48 hours' }], settle: 'Numbers', n: 4 }],
    next: [{ text: 'Show it' }],
  });
  for (const bad of ['', 'no', '{"lead":', '{"points":[]}', '[]', null]) assert.equal(readGist(bad, 5), null);
  assert.equal(cleanGist({ lead: 'a', points: 'b', split: 3, next: {} }).points.length, 0);
});
test('recaps written before there were parts can still be read', () => {
  const g = oldGist(
    'Winter pays off only with the café.\n\n**What came out of it**\n- Heating costs €9,000 (#4)\n- The café covers it\n\nWhere they disagree:\n- Grok wants to try it #7\n\nWhat you could do next\n- Ask the owner',
    9,
  );
  assert.equal(g.lead, 'Winter pays off only with the café.');
  assert.deepEqual(g.points, [{ text: 'Heating costs €9,000', n: 4 }, { text: 'The café covers it' }]);
  assert.equal(g.split[0].n, 7);
  assert.deepEqual(g.split[0].sides, []);
  assert.equal(g.next[0].text, 'Ask the owner');
  assert.deepEqual(gistOf({ text: gistText(g) }, 9).points, g.points);
  assert.equal(gistOf(null), null);
  assert.equal(gistOf({ text: '' }), null);
});
test('a recap keeps its parts, and a broken one is not kept', async () => {
  const t = {
    messages: [
      { n: 1, from: 'user', text: 'Go' },
      { n: 2, from: 'c', text: 'Done' },
    ],
    name: () => 'Codex',
  };
  let seen;
  const d = await digest(t, async (_how, text) => {
    seen = text;
    return '{"lead":"It is done.","points":[{"text":"Done","n":2}]}';
  });
  assert.match(seen, /#2 Codex: Done/);
  assert.equal(d.parts.points[0].n, 2);
  assert.equal(d.upto, 2);
  assert.match(d.text, /^It is done\.\n\nWhat came out of it\n- Done \(#2\)/);
  await assert.rejects(
    digest(t, async () => '{"lead":"It is'),
    /unreadable/,
  );
  await assert.rejects(
    digest(t, async () => ''),
    /unreadable/,
  );
  assert.equal((await digest(t, async () => 'Just words.')).parts, undefined);
});
test('what happened is counted here and in the open rooms, never from a private chat', {
  skip: process.platform === 'win32',
}, async t => {
  const dir = await mkdtemp(path.join(import.meta.dirname, '.tmp-')),
    port = 42000 + (process.pid % 15000),
    at = `http://127.0.0.1:${port}`,
    id = k => `0000000${k}-0000-4000-8000-000000000000`,
    ago = m => new Date(Date.now() - m * 60_000).toISOString();
  await mkdir(path.join(dir, 'data', 'threads'), { recursive: true });
  const thread = (k, more, ...events) =>
    writeFile(
      path.join(dir, 'data', 'threads', `${id(k)}.jsonl`),
      `${[
        {
          t: 'meta',
          created: ago(200),
          title: `T${k}`,
          seats: ['claude', 'codex'].map(s => ({
            id: s,
            name: s === 'codex' ? 'Codex' : 'Claude',
            provider: s,
            model: 'x',
            soul: `00000001-${s}`,
          })),
          mode: 'open',
          depth: 0,
          v: 2,
          named: true,
          stopped: true,
          ...more,
        },
        ...events,
      ]
        .map(e => JSON.stringify(e))
        .join('\n')}\n`,
    );
  const say = (n, from, m, text, more) => ({ t: 'msg', n, from, text, at: ago(m), round: 'chat', ...more }),
    file = (key, by, m, p, plus) => ({
      t: 'act',
      id: key,
      by,
      after: 1,
      at: ago(m),
      began: ago(m),
      ms: 9,
      why: '',
      warn: [],
      state: 'done',
      kind: 'file',
      title: p,
      path: p,
      plus,
      minus: 1,
      job: 'j1',
      detail: '',
      out: '',
    }),
    pic = name => ({ files: [{ id: name, name, type: 'image/png', size: 9 }] });
  await thread(
    1,
    {},
    say(1, 'user', 100, 'Go'),
    say(2, 'claude', 90, 'Early', pic('seen.png')),
    file('a1', 'claude', 80, '/x/a.js', 5),
    say(3, 'user', 60, 'And now?'),
    file('a2', 'claude', 50, '/x/a.js', 7),
    file('a3', 'claude', 49, '/x/b.js', 2),
    say(4, 'claude', 48, 'Here', pic('new.png')),
  );
  await thread(
    2,
    { room: { from: id(1), by: '00000001-codex', purpose: 'p', admins: [] } },
    say(1, 'codex', 20, 'In the room', pic('room.png')),
  );
  await thread(
    3,
    {
      room: {
        from: id(1),
        by: '00000001-codex',
        purpose: 'p',
        admins: [],
        pair: ['00000001-claude', '00000001-codex'],
      },
    },
    say(1, 'codex', 20, 'Only for you', pic('pair.png')),
  );
  await thread(4, { side: id(1), dm: '00000001-codex' }, say(1, 'codex', 20, 'Between us', pic('dm.png')));
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: path.join(import.meta.dirname, '..'),
    stdio: ['ignore', 'pipe', 'inherit'],
    env: {
      HOME: dir,
      PATH: '/nowhere',
      IDEA_ROOM_PORT: port,
      IDEA_ROOM_DATA: path.join(dir, 'data'),
      IDEA_ROOM_FIRST: path.join(dir, 'none'),
    },
  });
  t.after(async () => {
    const over = new Promise(r => child.once('close', r));
    child.kill();
    await over;
    await rm(dir, { recursive: true, force: true });
  });
  await new Promise((r, no) => {
    child.stdout.once('data', r);
    child.once('exit', c => no(new Error(`the server ended with ${c}`)));
  });
  const get = async (k, since) =>
      (
        await fetch(`${at}/api/threads/${id(k)}/recap?since=${encodeURIComponent(since)}`, {
          headers: { 'sec-fetch-site': 'same-origin' },
        })
      ).json(),
    r = await get(1, ago(60));
  assert.deepEqual(r.pics.map(p => p.name).sort(), ['new.png', 'room.png']);
  assert.deepEqual(r.files, { n: 2, plus: 9, minus: 2 });
  assert.deepEqual(r.people.map(p => p.id).sort(), ['00000001-claude', '00000001-codex']);
  assert.equal(
    r.people.find(p => p.id.endsWith('codex')).spans.reduce((n, s) => n + s.said, 0),
    1,
  );
  assert.equal(r.pics.find(p => p.name === 'room.png').by, 'Codex');
  assert.deepEqual(
    (await get(2, ago(60))).pics.map(p => p.name),
    ['room.png'],
  );
  assert.deepEqual(
    (await get(4, ago(60))).pics.map(p => p.name),
    ['dm.png'],
  );
  assert.deepEqual((await get(1, ago(1))).people, []);
});
test('the page is given everything the recap needs', async () => {
  for (const f of ['recap.js', 'gist.js', 'recap.css']) assert.equal((await given(f))?.code, 200, f);
});
