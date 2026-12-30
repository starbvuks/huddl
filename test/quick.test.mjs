// One question to someone quick: the program for it is started while the user still types, so nobody waits for it.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { Providers } from '../src/providers.mjs';
const FAKE = `#!${process.execPath}
const fs = require('fs'); fs.appendFileSync(process.env.QUICK_LOG, 'start ' + process.pid + '\\n'); let s = '';
process.stdin.on('data', d => { s += d; const i = s.indexOf('\\n'); if (i < 0) return; const said = JSON.parse(s.slice(0, i)).message.content[0].text; s = ''; if (said === 'break') { console.error('no such luck'); process.exit(1); } console.log(JSON.stringify({ type: 'result', subtype: 'success', result: process.pid + ' heard ' + said })); });
process.stdin.on('end', () => process.exit());`;
test('the one who sorts messages is started ahead, once, and used up by one question', {
  skip: process.platform === 'win32' && 'a script cannot stand in for a program there',
}, async t => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'quick-')),
    bin = path.join(dir, 'bin'),
    cwd = path.join(dir, 'empty'),
    log = path.join(dir, 'log'),
    was = process.env.PATH;
  mkdirSync(bin);
  mkdirSync(cwd);
  writeFileSync(log, '');
  writeFileSync(path.join(bin, 'claude'), FAKE);
  chmodSync(path.join(bin, 'claude'), 0o755);
  Object.assign(process.env, { PATH: `${bin}${path.delimiter}${was}`, QUICK_LOG: log });
  const p = new Providers(cwd),
    starts = () => readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).length;
  t.after(() => {
    p.quick.close();
    process.env.PATH = was;
    delete process.env.QUICK_LOG;
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  });
  p.quick.ready('m', 'Sort it.');
  p.quick.ready('m', 'Sort it.');
  const ready = p.quick.spare.get('m Sort it.').child.pid;
  assert.equal(await p.quick.ask('m', 'Sort it.', 'one'), `${ready} heard one`);
  assert.equal(starts(), 1, 'typing on starts no second one');
  assert.equal(p.quick.spare.size, 0);
  const second = await p.quick.ask('m', 'Sort it.', 'two');
  assert.match(second, /heard two/);
  assert.ok(!second.startsWith(String(ready)));
  await assert.rejects(p.quick.ask('m', 'Sort it.', 'break'), /no such luck/);
});
