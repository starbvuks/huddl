// A new project, and a thread that begins to make something without one.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { Finder } from '../src/app/finder.mjs';
import { Places } from '../src/app/places.mjs';
import { bring, folderName, freeName, onTheWeb, usualPlace } from '../src/find/begin.mjs';
import { HOME, full } from '../src/platform.mjs';

const dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'huddl-begin-'))),
  git = (at, ...a) => execFileSync('git', ['-C', at, ...a], { encoding: 'utf8' }).trim();
after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
const DAY = 86_400_000,
  p = (at, more = {}) => ({ path: path.join(HOME, at), project: true, ...more });

describe('where a new project goes', () => {
  const now = Date.now();
  test('beside the ones the user works on', () => {
    const list = [
      p('code/apps/shop', { times: 3, used: now }),
      p('code/apps/radio', { used: now - 3 * DAY }),
      p('code/old/one', { used: now - 900 * DAY }),
      p('code/old/two', { used: now - 900 * DAY }),
      p('Downloads/zip-a', { used: now }),
      p('Downloads/zip-b', { used: now }),
      p('code/apps/shop-copy', { used: now, of: 'x' }),
    ];
    assert.equal(
      usualPlace(list, now, () => false),
      path.join(HOME, 'code/apps'),
    );
  });
  test('somebody new gets one plain folder, or the one they have', () => {
    assert.equal(
      usualPlace([], now, () => false),
      path.join(HOME, 'Projects'),
    );
    assert.equal(
      usualPlace([], now, f => f.endsWith(`${path.sep}Developer`)),
      path.join(HOME, 'Developer'),
    );
  });
  test('a link to a project, and what is none', () => {
    for (const raw of [
      'https://github.com/acme/rain-alarm',
      'github.com/acme/rain-alarm/',
      'https://github.com/acme/rain-alarm.git',
      'https://www.github.com/acme/rain-alarm/tree/main/src?x=1#top',
      'https://github.com/acme/rain-alarm/pull/12',
    ])
      assert.deepEqual(onTheWeb(raw), { url: 'https://github.com/acme/rain-alarm.git', name: 'rain-alarm' }, raw);
    assert.equal(onTheWeb('git@github.com:acme/rain.js.git').name, 'rain.js');
    assert.equal(onTheWeb('https://gitlab.com/a/b/c').url, 'https://gitlab.com/a/b/c.git');
    assert.equal(onTheWeb('https://git.acme.dev/team/app.git').url, 'https://git.acme.dev/team/app.git');
    for (const raw of [
      '',
      'rain alarm',
      '~/code/rain',
      'https://acme.dev/a/b',
      'https://github.com/acme',
      'file:///etc/x/y.git',
      'ext::sh -c x/y.git',
      'https://github.com/acme/--upload-pack',
      'https://github.com/../x',
    ])
      assert.equal(onTheWeb(raw), null, raw);
  });
  test('names', () => {
    assert.equal(folderName('  Snake: the "game"?  '), 'Snake the game');
    assert.equal(folderName('../..'), '');
    assert.equal(
      freeName('/x', 'snake', f => /snake(-2)?$/.test(f)),
      'snake-3',
    );
  });
});

describe('a project that is begun', () => {
  const finder = new Finder({ data: dir, threads: new Map(), begin: () => assert.fail('no search here') });
  test('has a history with one commit, also for somebody who never told Git their name', async () => {
    const was = { ...process.env };
    Object.assign(process.env, { GIT_CONFIG_GLOBAL: path.join(dir, 'none'), GIT_CONFIG_NOSYSTEM: '1' });
    try {
      const at = full((await finder.project({ at: dir, name: 'Rain alarm' })).path);
      assert.equal(git(at, 'log', '--format=%s'), 'Start the project');
      assert.equal(git(at, 'branch', '--show-current'), 'main');
      await assert.rejects(finder.project({ at: dir, name: 'Rain alarm' }), /there already/);
      // Inside another project it is a part of that one.
      const in_ = full((await finder.project({ at, name: 'part' })).path);
      assert.ok(!existsSync(path.join(in_, '.git')));
    } finally {
      process.env = was;
    }
  });

  test('one from elsewhere comes with its history, and one that is not there says so', async () => {
    const from = full((await finder.project({ at: dir, name: 'origin one' })).path),
      to = path.join(dir, 'brought');
    await bring(from, to);
    assert.equal(git(to, 'log', '--format=%s'), 'Start the project');
    await assert.rejects(bring(path.join(dir, 'nowhere'), path.join(dir, 'x')), /not there/);
  });

  const scene = (meta = {}) => {
    const t = {
        id: 'a',
        meta: { hands: true, seats: [{ id: 's' }], ...meta },
        said: [],
        edit(x) {
          Object.assign(this.meta, x);
        },
        whisper(by, text) {
          this.said.push([by, text]);
        },
      },
      room = { ...t, id: 'r', meta: { hands: true, room: 'a', seats: [] }, said: [] },
      lines = [],
      places = new Places({
        scratch: path.join(dir, 'empty'),
        threads: new Map(),
        rooms: {
          top: x => (x === room ? t : x),
          family: () => [t, room],
          dms: () => [],
          log: (x, by, title) => lines.push([x.id, by, title]),
        },
        copies: { own: () => assert.fail('a project begun here needs no branch') },
        settings: { now: {} },
        showing: null,
        finder: { project: o => finder.project({ ...o, at: dir }) },
        ports: [],
      });
    return { t, room, lines, places };
  };
  test('two who think of it at once get the same one, in the room and in its thread, and the chat says where', async () => {
    const { t, room, lines, places } = scene(),
      said = await Promise.all([
        places.begin(t, { by: 's', name: 'Snake House' }),
        places.begin(room, { by: 's', name: 'Snake game' }),
      ]);
    assert.match(t.meta.folder, /snake-house$/);
    assert.equal(room.meta.folder, t.meta.folder);
    assert.equal(lines.length, 1);
    assert.match(said[0], /its own new project now.*Git with an empty first commit/s);
    assert.match(said[1], /^This thread works in .*snake-house\./);
    assert.ok(!existsSync(path.join(dir, 'Snake game')));
    await places.branchFor(t, 'make it faster');
  });
  test('a name that is taken gets a number, and never somebody else’s folder', async () => {
    const { t, places } = scene();
    await places.begin(t, { by: 's', name: 'snake house' });
    assert.match(t.meta.folder, /snake-house-2$/);
  });
  test('a shared thread, and one where nobody writes, get none', async () => {
    for (const meta of [{ guest: true }, { shared: true }, { hands: false }]) {
      const { t, places } = scene(meta);
      await assert.rejects(places.begin(t, { by: 's', name: 'no' }));
      assert.equal(t.meta.folder, undefined);
    }
  });
  test('a project that was moved away is said to be gone, before anyone starts in it', () => {
    const { t, places } = scene({ folder: path.join(dir, 'moved-away') });
    assert.throws(() => places.mend(t), /not there any more/);
    assert.doesNotThrow(() => places.mend(scene({ folder: dir }).t));
    assert.doesNotThrow(() => places.mend(scene().t));
  });
  test('a file that went where the user never looks: whoever wrote it hears it once', () => {
    const { t, places } = scene();
    mkdirSync(path.join(dir, 'empty'), { recursive: true });
    const act = { by: 's', kind: 'file', state: 'done', folder: path.join(dir, 'empty', 'game') };
    places.stray(t, { ...act, state: 'running' });
    places.stray(t, { ...act, folder: path.join(dir, 'empty-not') });
    assert.equal(t.said.length, 0);
    places.stray(t, act);
    places.stray(t, act);
    assert.equal(t.said.length, 1);
    assert.match(t.said[0][1], /action project/);
  });
});
