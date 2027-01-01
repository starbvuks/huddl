// Waiting in line makes sense only while the computer is really busy.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Pulse, used } from '../src/pulse.mjs';
import { Turns } from '../src/turns.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms));
function line(now, more = {}) {
  const q = new Turns({ most: 2, top: 5, everyMs: 20, now, ...more }),
    backs = [];
  for (let i = 0; i < 8; i++) q.take().then(b => backs.push(b));
  return { q, backs };
}

test('how much of the processor was in use between two looks', () => {
  assert.equal(used({ idle: 0, all: 0 }, { idle: 50, all: 100 }), 0.5);
  assert.equal(used({ idle: 5, all: 9 }, { idle: 5, all: 9 }), 0);
  const looks = [
      { idle: 0, all: 0 },
      { idle: 10, all: 100 },
    ],
    p = new Pulse({ look: () => looks.shift(), everyMs: 1e6 });
  assert.equal(p.busy(), 0);
  p.beat();
  assert.equal(p.busy(), 0.9);
  clearInterval(p.timer);
});

test('who waits begins one by one while the processor has room, up to the limit', async () => {
  // A beat long enough that a slow computer waking up late does not see two at once.
  const { q, backs } = line({ busy: () => 0.5, tight: () => 0 }, { everyMs: 300 });
  await wait(5);
  assert.equal(backs.length, 2);
  await wait(330);
  assert.equal(backs.length, 3, 'one more, not all at once');
  await wait(1200);
  assert.equal(backs.length, 5);
  for (let i = 0; i < 8; i++) {
    backs[i]();
    await wait(320);
  }
  assert.equal(q.on.size, 0);
  assert.equal(backs.length, 8);
});

test('a busy processor lets nobody else in, and as soon as it has room they begin', async () => {
  let busy = 0.9;
  const { backs } = line({ busy: () => busy, tight: () => 0 });
  await wait(120);
  assert.equal(backs.length, 2);
  busy = 0.3;
  await wait(200);
  assert.equal(backs.length, 5);
});

test('little memory left: fewer more, and none when it is nearly gone', async () => {
  const some = line({ busy: () => 0.1, tight: () => 1 }, { top: 9 }),
    none = line({ busy: () => 0.1, tight: () => 2 }, { top: 9 });
  await wait(250);
  assert.equal(some.backs.length, 4);
  assert.equal(none.backs.length, 1);
});
