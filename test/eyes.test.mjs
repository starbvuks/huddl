// What a model is told about a page besides its picture, and the picture itself in Huddl for Windows.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { LISTEN, TELL, heard } from '../src/eyes.mjs';
import { ACTIONS } from '../src/canvas-actions.mjs';

const EL = {
  path: 'main > button',
  text: 'Pay',
  file: 'src/Pay.jsx:4',
  box: { x: 1, y: 2, w: 30, h: 20 },
  padding: [1, 2, 1, 2],
  margin: [0, 0, 0, 0],
  role: 'button',
  name: '',
  focus: true,
  contrast: { ratio: 2.1, need: 4.5 },
  style: { color: '#fff', opacity: '1', border: '0px none rgb(0, 0, 0)' },
};
test('what went wrong and one element are said in a few lines', () => {
  const words = heard(
    JSON.stringify({
      logs: [...Array.from({ length: 3 }, () => ['error', 'no oven', '/a.js:1:2']), ['warn', 'old way', '']],
      nets: [
        ['GET', '/api', 500, 'broken'],
        ['GET', '/a.png', 0, ''],
      ],
      el: EL,
    }),
    'button',
  );
  assert.match(words, /error: no oven \(\/a\.js:1:2\) ×3\nwarning: old way/);
  assert.match(words, /GET \/api answered 500: broken\nGET \/a\.png did not come/);
  assert.match(words, /main > button "Pay", in src\/Pay\.jsx:4\nbox 1,2 30×20/);
  assert.match(words, /button, without a name for a screen reader, contrast 2\.1 \(needs 4\.5\)\ncolor: #fff$/);
});
test('a page that is fine costs no words, and one that never stops complaining costs few', () => {
  assert.equal(heard(JSON.stringify({ logs: [], nets: [] }), ''), '');
  assert.equal(heard('', ''), '', 'a helper that is older than this');
  assert.equal(heard(undefined, ''), '');
  assert.match(heard(JSON.stringify({ logs: [], nets: [] }), '.gone'), /Nothing on it is "\.gone"/);
  const many = Array.from({ length: 40 }, (_, i) => ['error', `${i} ${'x'.repeat(5000)}`, '']);
  assert.ok(heard(JSON.stringify({ logs: many, nets: [] }), '').length < 3000);
});
test('what is asked for never becomes code of the page', () => {
  assert.match(TELL('a"); alert(1); ("'), /l\.about\("a\\"\); alert\(1\); \(\\""\)/);
  assert.match(LISTEN(), /^window\.__huddlSees = \[\];/);
});
test('the look tool gives the picture together with the errors and the element', async () => {
  let job;
  const got = await ACTIONS.shot(
    {
      page: async j => {
        job = j;
        return { jpg: 'x', said: '', heard: JSON.stringify({ logs: [['error', 'no oven', '']], nets: [], el: EL }) };
      },
    },
    { a: { url: 'http://127.0.0.1:5173/', width: 390, height: 800, on: 'Pay' } },
  );
  assert.match(job.last, /l\.about\("Pay"\)/);
  assert.match(got.content[0].text, /at 390 by 800\.\nIn its console:\nerror: no oven\nmain > button/);
  assert.equal(got.content[1].data, 'x');
});

// Electron, as far as windows/see.cjs uses it.
function electron({ to = '' } = {}) {
  const did = [],
    image = { resize: () => image, toBitmap: () => Buffer.alloc(24 * 48 * 4, 7), toJPEG: () => Buffer.from('small') };
  class Page extends EventEmitter {
    debugger = {
      attach() {},
      sendCommand: async (what, more) => {
        did.push([what, more]);
        return { data: Buffer.from('whole').toString('base64') };
      },
    };
    setAudioMuted() {}
    setWindowOpenHandler() {}
    executeJavaScript = async js => (js.includes('scrollHeight') ? 9000 : 'heard it');
    executeJavaScriptInIsolatedWorld = async () => 'said it';
    getTitle = () => 'Shop';
    getURL = () => 'http://127.0.0.1:5173/';
  }
  class BrowserWindow {
    webContents = new Page();
    constructor(o) {
      did.push(['window', o]);
    }
    async loadURL() {
      if (!to) return;
      const e = { preventDefault: () => did.push(['stopped']) };
      this.webContents.emit('will-redirect', e, to, false, true);
      throw new Error('ERR_ABORTED');
    }
    isDestroyed = () => false;
    destroy = () => did.push(['gone']);
  }
  const own = Object.assign(new EventEmitter(), { setPermissionRequestHandler() {}, clearStorageData: async () => {} });
  return {
    did,
    it: { BrowserWindow, nativeImage: { createFromBuffer: () => image }, session: { fromPartition: () => own } },
  };
}
function seeWith(it) {
  const need = createRequire(import.meta.url),
    file = need.resolve('../windows/see.cjs'),
    real = Module._load;
  delete need.cache[file];
  Module._load = (name, ...more) => (name === 'electron' ? it : real(name, ...more));
  try {
    return need(file).see;
  } finally {
    Module._load = real;
  }
}
test('Huddl for Windows takes the same picture, in a window that is never shown', async () => {
  const { did, it } = electron(),
    got = await seeWith(it)({
      url: 'http://127.0.0.1:5173/',
      w: 390,
      h: 800,
      most: 4000,
      dark: true,
      first: '1',
      last: '2',
      look: '3',
    });
  assert.deepEqual([got.w, got.h, got.title, got.said, got.heard], [390, 4000, 'Shop', 'said it', 'heard it']);
  assert.equal(Buffer.from(got.sign, 'base64').length, 24 * 48 * 3);
  const said = Object.fromEntries(did);
  assert.equal(said.window.show, false);
  assert.equal(said['Emulation.setEmulatedMedia'].features[0].value, 'dark');
  assert.equal(did.at(-1)[0], 'gone');
});
test('there it does not leave the project either', async () => {
  const { did, it } = electron({ to: 'https://sign-in.example/' }),
    see = seeWith(it);
  await assert.rejects(see({ url: 'http://127.0.0.1:5173/', w: 390, h: 800 }), /it left the project/);
  assert.ok(did.some(d => d[0] === 'stopped') && did.at(-1)[0] === 'gone');
  await assert.rejects(see({ url: 'https://example.com/', w: 390, h: 800 }), /only pages on this computer/);
});
