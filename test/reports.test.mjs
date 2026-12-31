import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import { Thread } from '../src/thread.mjs';
import { Desk } from '../src/desk.mjs';
import { docx } from '../src/docx.mjs';
import { blocks, pieces, plainText, spans } from '../public/md.js';

const wait = ms => new Promise(r => setTimeout(r, ms)),
  TEXT = '## Why\n\nBecause the brass one lasts far longer than the other.';
function room(reply, meta = {}) {
  const saved = [],
    prompts = [],
    sent = [];
  let desk;
  const seats = ['Ann', 'Bob'].map(name => ({ id: name.toLowerCase(), name, provider: 'claude', model: 'm' }));
  const make = events =>
    new Thread({
      id: 't',
      events,
      defaults: { seats, depth: 1, ...meta },
      settleMs: 5,
      graceMs: 10,
      retryMs: 5,
      againMs: 1,
      save: (_, e) => saved.push(JSON.parse(JSON.stringify(e))),
      emit: (type, d) => sent.push([type, d]),
      agentFor: seat => ({
        fresh: true,
        reset() {},
        abort() {
          this.stop?.(new Error('stopped'));
        },
        turn(p) {
          this.fresh = false;
          prompts.push([seat.id, p]);
          return new Promise((ok, no) => {
            this.stop = no;
            Promise.resolve(reply(seat.id, p, prompts.length)).then(ok, no);
          });
        },
      }),
    });
  const t = make([]);
  desk = new Desk({ data: '/nowhere', port: 1, thread: () => t });
  const tool = async (who, args) => {
    const r = await desk.serve(desk.door('t', who).split('/').pop(), {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'report', arguments: args },
    });
    return { text: r.body.result.content[0].text, bad: !!r.body.result.isError };
  };
  const quiet = async () => {
    for (let i = 0, calm = 0; i < 400 && calm < 6; i++) {
      await wait(5);
      calm = t.summary().busy ? 0 : calm + 1;
    }
  };
  return { t, tool, quiet, saved, prompts, sent, again: () => make(saved) };
}
test('a report arrives with the message being written, is saved, and the others hear of it', async () => {
  let x, got;
  x = room(
    async id => {
      if (id === 'ann' && !got) {
        got = await x.tool('ann', {
          action: 'write',
          title: 'Which lantern',
          summary: 'Buy the brass one.',
          text: TEXT,
        });
        return 'It is brass. #1';
      }
      return 'PASS';
    },
    { depth: 2 },
  );
  x.t.say('Which lantern? @Ann');
  await x.quiet();
  assert.equal(got.bad, false);
  const m = x.t.messages.find(m => m.reports),
    r = x.t.reports[0];
  assert.deepEqual(m.reports, [r.id]);
  assert.equal(m.from, 'ann');
  assert.equal(m.text, 'It is brass. #1');
  assert.equal(r.text, TEXT);
  assert.equal(r.rev, 1);
  assert.equal(x.t.summary().reports[0].text, undefined);
  assert.equal(x.again().reports[0].text, TEXT);
  x.t.say('And you, @Bob?');
  await new Promise(ok => setTimeout(ok, 60));
  const heard = x.prompts.find(([id, p]) => id === 'bob' && p.includes(r.id));
  assert.match(heard[1], /handed over the report "Which lantern".*Buy the brass one/);
  assert.doesNotMatch(heard[1], /lasts far longer/);
  assert.match((await x.tool('bob', { action: 'read', id: r.id })).text, /lasts far longer/);
  assert.match((await x.tool('bob', { action: 'list' })).text, /Which lantern/);
});
test('a report is never lost: no message, a cut, or a failure still hands it over', async () => {
  for (const [how, end] of [
    ['nothing said', () => 'PASS'],
    [
      'failed',
      () => {
        throw new Error('gone');
      },
    ],
    ['cut off', () => new Promise(() => {})],
  ]) {
    let x,
      n = 0;
    x = room(async id => {
      if (id !== 'ann' || n++) return 'PASS';
      await x.tool('ann', { action: 'write', title: 'T', summary: 'The short of it.', text: TEXT });
      return end();
    });
    x.t.say('Go @Ann');
    await wait(40);
    if (how === 'cut off') x.t.stop();
    await x.quiet();
    const m = x.t.messages.filter(m => m.reports);
    assert.equal(m.length, 1, how);
    assert.equal(m[0].text, 'The short of it.', how);
    x.t.stop();
  }
});
test('one report per question, and whoever read it can write its next version', async () => {
  const x = room(() => new Promise(() => {}));
  x.t.say('Go');
  await wait(20);
  const w = (who, more) => x.tool(who, { action: 'write', title: 'T', summary: 'S', text: TEXT, ...more });
  assert.equal((await w('ann')).bad, false);
  const id = x.t.reports[0].id;
  assert.match((await w('bob')).text, /Ann just wrote "T"/);
  assert.match((await w('bob', { id })).text, /Read it first/);
  await x.tool('bob', { action: 'read', id });
  assert.equal((await w('bob', { id })).bad, false);
  assert.deepEqual([x.t.reports[0].rev, x.t.reports[0].by], [2, 'bob']);
  assert.match((await w('ann', { id })).text, /Read it first/);
  await x.tool('ann', { action: 'read', id });
  assert.equal((await w('bob', { separate: true })).bad, false);
  assert.match((await w('ann', { id, text: `${TEXT} More.` })).text, /Replaced/);
  assert.equal(x.t.reports.length, 2);
  assert.equal(x.t.reports[0].rev, 3);
  assert.equal((await w('ann', { id: 'nothere1' })).bad, true);
  assert.equal((await w('ann', { text: 'x' })).bad, true);
  x.t.stop();
  assert.match((await w('ann', { separate: true })).text, /your turn/);
});
test('Markdown is read the way models write it', () => {
  const b = blocks(
    'Intro *one*\nsame line\n\n# A\n- x\n  - y\n    more\n\n- z\n\n| a | b |\n|:--|--:|\n| 1 \\| 2 | `c` |\n\n> q\n> r\n\n3. three\n4. four\n\n```js\n# not a heading\n```\n***',
  );
  assert.deepEqual(
    b.map(x => x.t),
    ['p', 'h', 'list', 'table', 'quote', 'list', 'code', 'hr'],
  );
  assert.equal(b[0].text, 'Intro *one* same line');
  assert.deepEqual(
    b[2].items.map(i => [i.d, i.text]),
    [
      [0, 'x'],
      [1, 'y more'],
      [0, 'z'],
    ],
  );
  assert.deepEqual(b[3].rows, [['1 | 2', '`c`']]);
  assert.equal(b[3].align[1], 'right');
  assert.equal(b[5].items[0].n, 3);
  assert.equal(b[6].text, '# not a heading');
  const s = t => spans(t).map(({ text, ...k }) => [text, ...Object.keys(k)]);
  assert.deepEqual(s('a **b *c*** d'), [['a '], ['b ', 'b'], ['c', 'b', 'i'], [' d']]);
  assert.deepEqual(s('snake_case_x 2 * 3 * 4'), [['snake_case_x 2 * 3 * 4']]);
  assert.deepEqual(s('[x](javascript:alert(1))'), [['[x](javascript:alert(1))']]);
  assert.equal(spans('see https://a.b/c.')[1].href, 'https://a.b/c');
  assert.equal(pieces('The Plan', '# The plan\n\nGo')[0].t, 'p');
  assert.equal(plainText('## A\n\n- **b**'), 'A\nb');
  const t = performance.now();
  blocks('| a '.repeat(40_000));
  blocks('*a '.repeat(3000));
  spans('**a _b '.repeat(1500));
  assert.ok(performance.now() - t < 1500, 'odd text stays quick');
});
test('the Word file is a sound zip and nothing in the text can break it', () => {
  const b = docx({
      title: 'A & <B>',
      text: 'x < y & "z" \u0007 [l](https://a.b/?q=1&r="2")\n\n1. a\n\nmid\n\n1. b',
      by: 'Ann',
      at: Date.now(),
      about: '',
    }),
    files = {};
  let i = 0;
  while (b.readUInt32LE(i) === 0x04034b50) {
    const size = b.readUInt32LE(i + 18),
      n = b.readUInt16LE(i + 26),
      at = i + 30 + n;
    files[b.toString('utf8', i + 30, at)] = inflateRawSync(b.subarray(at, at + size)).toString();
    i = at + size;
  }
  const d = files['word/document.xml'];
  assert.match(d, /A &amp; &lt;B&gt;/);
  assert.doesNotMatch(d, /\u0007/);
  assert.equal(new Set(d.match(/w:numId w:val="\d+"/g)).size, 2);
  assert.ok(files['word/styles.xml'] && files['[Content_Types].xml']);
  assert.match(files['word/_rels/document.xml.rels'], /q=1&amp;r=/);
});
