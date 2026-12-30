// A picture of a page of a project at its own address on this computer, in a window that is never shown: the whole page from top to bottom, signed in nowhere.
// The same answer as from the Mac's helper (mac/pdf.swift), so that nothing else has to know which of the two took it.
const { BrowserWindow, nativeImage, session } = require('electron');

const HERE = ['127.0.0.1', 'localhost', '[::1]'],
  WAIT = 25_000,
  SMALL = 480;
// What moves is at its end, and what is loaded late is there.
const READY = `(async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  document.documentElement.style.scrollBehavior = 'auto';
  for (let y = 0; y < Math.min(document.documentElement.scrollHeight, 6000); y += innerHeight) { scrollTo(0, y); await wait(60); }
  scrollTo(0, 0);
  await Promise.race([Promise.all([...document.images].map(i => { i.loading = 'eager'; return i.decode().catch(() => {}); }).concat(document.fonts.ready)), wait(2500)]);
  for (const a of document.getAnimations()) { try { a.finish(); } catch { a.pause(); } }
  return Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0);
})()`;
// One so small that two pictures can be compared by it: red, green and blue of 24 by 48 dots.
const signOf = image => {
  const dots = image.resize({ width: 24, height: 48, quality: 'good' }).toBitmap(),
    sign = Buffer.alloc(24 * 48 * 3);
  for (let i = 0; i < 24 * 48; i++) for (let k = 0; k < 3; k++) sign[i * 3 + k] = dots[i * 4 + 2 - k];
  return sign.toString('base64');
};
let count = 0;
async function see({ url, w, h, most = 4000, look, dark, first, last }) {
  const home = URL.parse(String(url));
  if (home?.protocol !== 'http:' || !HERE.includes(home.hostname)) throw new Error('only pages on this computer');
  // Its own store, in the memory only, and emptied afterwards.
  const own = session.fromPartition(`see-${++count % 6}`);
  own.setPermissionRequestHandler((_w, _p, ok) => ok(false));
  own.removeAllListeners('will-download');
  own.on('will-download', e => e.preventDefault());
  const p = new BrowserWindow({
      show: false,
      width: Math.round(w),
      height: Math.round(h),
      useContentSize: true,
      enableLargerThanScreen: true,
      webPreferences: { session: own, sandbox: true, contextIsolation: true, nodeIntegration: false, offscreen: true },
    }),
    page = p.webContents;
  let left = '',
    end;
  const late = new Promise((_, no) => {
    end = setTimeout(() => no(new Error('it took too long')), WAIT);
  });
  try {
    return await Promise.race([late, take()]);
  } finally {
    clearTimeout(end);
    if (!p.isDestroyed()) p.destroy();
    own.clearStorageData().catch(() => {});
  }
  async function take() {
    page.setAudioMuted(true);
    page.setWindowOpenHandler(() => ({ action: 'deny' }));
    // It stays on the page's own address. Anything else, a sign-in elsewhere for one, is not the project.
    const stay = (e, to) => {
      if (URL.parse(to)?.origin === home.origin) return;
      e.preventDefault();
      left = 'it left the project';
    };
    page.on('will-navigate', stay);
    page.on('will-redirect', (e, to, _same, main) => main !== false && stay(e, to));
    page.debugger.attach('1.3');
    const ask = (what, more) => page.debugger.sendCommand(what, more);
    await ask('Page.enable');
    if (first) await ask('Page.addScriptToEvaluateOnNewDocument', { source: first });
    if (typeof dark === 'boolean')
      await ask('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }],
      });
    await ask('Emulation.setScrollbarsHidden', { hidden: true });
    const k = w < 600 ? 2 : Math.min(1.25, 1600 / w);
    await ask('Emulation.setDeviceMetricsOverride', {
      width: Math.round(w),
      height: Math.round(h),
      deviceScaleFactor: k,
      mobile: false,
    });
    await p.loadURL(home.href).catch(e => {
      throw new Error(left || e.message);
    });
    await new Promise(ok => setTimeout(ok, 500));
    const tall = Math.min(Math.max(+(await page.executeJavaScript(READY)) || h, h), most);
    if (left) throw new Error(left);
    const { data } = await ask('Page.captureScreenshot', {
        format: 'jpeg',
        quality: 80,
        captureBeyondViewport: true,
        clip: { x: 0, y: 0, width: w, height: tall, scale: 1 },
      }),
      whole = nativeImage.createFromBuffer(Buffer.from(data, 'base64')),
      said = look
        ? await page.executeJavaScriptInIsolatedWorld(77, [{ code: `(async () => { ${look} })()` }]).catch(() => '')
        : '',
      heard = last ? await page.executeJavaScript(`(async () => { ${last} })()`).catch(() => '') : '',
      text = s => (typeof s === 'string' ? s : '');
    return {
      jpg: data,
      small: whole.resize({ width: SMALL, quality: 'better' }).toJPEG(74).toString('base64'),
      sign: signOf(whole),
      w,
      h: tall,
      title: page.getTitle(),
      said: text(said),
      heard: text(heard),
      url: page.getURL(),
    };
  }
}
module.exports = { see };
