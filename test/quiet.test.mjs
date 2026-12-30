import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';
import { NOTE, Quiet } from '../src/quiet.mjs';

// The helper, as far as the service can tell: it reads lines and writes lines.
function rig(on = () => true) {
  const made = [];
  const quiet = new Quiet({
    on,
    helper: import.meta.filename,
    start: () => {
      const c = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), heard: '' });
      c.kill = () => c.emit('exit', 0);
      c.stdin.on('data', d => {
        c.heard += d;
      });
      made.push(c);
      return c;
    },
  });
  quiet.look();
  return { quiet, made };
}
const turn = () => new Promise(r => setTimeout(r, 10));

test('a command is told that a window it opened was kept off the screen, and only that command', async () => {
  const { quiet, made } = rig(),
    mine = quiet.watch(100),
    other = quiet.watch(200);
  made[0].stdout.write('trusted true\nhidden 300<150<100 Drive Lab\n');
  await turn();
  assert.equal(mine(), true);
  assert.equal(other(), false);
  assert.equal(quiet.trusted, true);
  assert.match(NOTE, /canvas with shot/);
});
test('what the user asked to see is let through, until it is over', async () => {
  const { quiet, made } = rig(),
    over = quiet.show(100);
  over();
  await turn();
  assert.equal(made[0].heard, 'show 100\nhide 100\n');
});
test('work that needs a real window waits until nobody is at the Mac', async () => {
  const { quiet, made } = rig();
  const soon = quiet.away();
  made[0].stdout.write('idle 3\n');
  assert.equal(await soon, false);
  const later = quiet.away();
  made[0].stdout.write('idle 600\n');
  assert.equal(await later, true);
});
test('off means off, and without the helper everything else still works', async () => {
  const { quiet, made } = rig(() => false);
  assert.equal(made.length, 0);
  assert.equal(await quiet.away(), false);
  assert.equal(quiet.watch(1)(), false);
  quiet.show(2)();
});
