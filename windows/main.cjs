// Huddl for Windows: a window onto the same room the Mac app shows. It starts the room's server, keeps it running while the window is closed, and ends it on Quit.
const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  clipboard,
  dialog,
  globalShortcut,
  ipcMain,
  nativeImage,
  net,
  powerSaveBlocker,
  screen,
  session,
  shell,
} = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs'),
  http = require('node:http'),
  path = require('node:path');
const { Updates } = require('./update.cjs'),
  { again, keyOf, menuOf, placed, scaled, waiting } = require('./habits.cjs');

const PORT = +(process.env.IDEA_ROOM_PORT || 4749),
  URL_ = `http://127.0.0.1:${PORT}/`,
  STRIP = 34, // the page keeps this much free for the buttons of the window (pc.css)
  DARK = { color: '#0e0e0e', symbolColor: '#c4c4c4' },
  LIGHT = { color: '#fcfcfc', symbolColor: '#3c3c3c' };
if (process.env.HUDDL_DATA) app.setPath('userData', process.env.HUDDL_DATA); // only for trying it out
const room = app.isPackaged ? path.join(process.resourcesPath, 'room') : path.join(__dirname, '..'),
  data = path.join(app.getPath('userData'), 'room'),
  logs = path.join(app.getPath('userData'), 'room.log'),
  art = path.join(__dirname, 'icon.png');
let win = null,
  tray = null,
  server = null,
  quitting = false,
  tries = 0,
  awake = null,
  busy = 0,
  count = 0, // threads that wait for the person
  mark = null; // and the number of them, as a picture
// Where new versions come from. build.mjs writes update.json, and without it there is no updating.
const from = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, 'update.json'), 'utf8'));
  } catch {
    return null;
  }
})();
const updates = new Updates({
  version: app.getVersion(),
  from: process.platform === 'win32' ? from : null,
  home: app.getPath('userData'),
  exe: process.execPath,
  stored: path.join(process.env.LOCALAPPDATA ?? '', 'huddl-updater', 'installer.exe'),
  fetch: (u, o) => net.fetch(u, o),
  // Started through a second cmd: Windows ends what a program started when the program ends, but not what that started.
  // So Huddl may only leave once the first one is done.
  launch: (script, cwd, env) =>
    new Promise((ok, no) =>
      spawn('cmd.exe', ['/d /c start "" /b cmd /d /c', script], {
        cwd,
        env: { ...process.env, ...env },
        windowsHide: true,
        windowsVerbatimArguments: true,
        stdio: 'ignore',
      })
        .on('error', no)
        .on('exit', code => (code ? no(new Error(`cmd ended with ${code}`)) : ok())),
    ),
  changed: () => win?.webContents.send('update:changed', { ...updates.view(), busy }),
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.setAppUserModelId('com.huddl.app');
  app.on('second-instance', open);
  app.on('window-all-closed', () => {});
  app.on('activate', open);
  app.on('before-quit', e => {
    quitting = true;
    if (!server) return;
    e.preventDefault();
    close(5000).then(() => app.quit());
  });
  app
    .whenReady()
    .then(begin)
    .catch(e => fail(e.message));
}

// Ends the room and waits until it has written everything down.
function close(ms) {
  const s = server;
  server = null;
  if (!s) return Promise.resolve();
  return new Promise(done => {
    const late = setTimeout(() => {
      s.kill();
      setTimeout(done, 1000);
    }, ms);
    s.once('exit', () => {
      clearTimeout(late);
      done();
    });
    try {
      s.send('quit');
    } catch {}
  });
}
function serve() {
  fs.mkdirSync(data, { recursive: true });
  try {
    if (fs.statSync(logs).size > 5e6) fs.renameSync(logs, `${logs}.old`);
  } catch {}
  const log = fs.openSync(logs, 'a');
  const s = spawn(process.execPath, [path.join(room, 'server.mjs')], {
    cwd: room,
    windowsHide: true,
    stdio: ['ignore', log, log, 'ipc'],
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      IDEA_ROOM_PORT: String(PORT),
      IDEA_ROOM_DATA: data,
      IDEA_ROOM_FIRST: '',
    },
  });
  server = s;
  s.on('message', m => {
    if (typeof m?.busy === 'number') {
      busy = m.busy;
      updates.changed();
      calm();
    }
    if (typeof m?.awake === 'boolean') {
      if (m.awake && awake === null) awake = powerSaveBlocker.start('prevent-app-suspension');
      else if (!m.awake && awake !== null) {
        powerSaveBlocker.stop(awake);
        awake = null;
      }
    }
    if (typeof m?.pdf === 'string' && m.job)
      makePdf(m.job)
        .then(
          said => s.send({ pdf: m.pdf, said }),
          e => s.send({ pdf: m.pdf, error: e.message }),
        )
        .catch(() => {});
  });
  s.on('error', () => {});
  s.on('exit', () => {
    fs.closeSync(log);
    if (quitting || server !== s) return;
    server = null;
    if (++tries > 3) return fail('The room keeps stopping.');
    setTimeout(() => {
      serve();
      up().then(
        () => win?.reload(),
        e => fail(e.message),
      );
    }, 800);
  });
}
const answers = () =>
  new Promise(r => {
    const q = http.get(URL_, x => {
      x.resume();
      r(x.statusCode === 200);
    });
    q.on('error', () => r(false));
    q.setTimeout(1500, () => {
      q.destroy();
      r(false);
    });
  });
async function up() {
  for (let i = 0; i < 150; i++) {
    if (await answers()) return;
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('The room did not start.');
}
let failed = false;
function fail(why) {
  if (failed) return; // one question is enough, however many things went wrong
  failed = true;
  const b = updates.before();
  if (b) {
    const back = dialog.showMessageBoxSync({
      type: 'warning',
      title: 'Huddl',
      message: `Huddl ${app.getVersion()} could not start`,
      detail: `${why}\n\nYour conversations are safe. You can go back to version ${b.version}, the one you had before.`,
      buttons: [`Go back to ${b.version}`, 'Try again'],
      noLink: true,
    });
    quitting = true;
    if (back === 0) return updates.back().finally(() => app.quit());
    app.relaunch();
    return app.quit();
  }
  dialog.showErrorBox(
    'Huddl could not start',
    `${why}\n\nIf another copy of Huddl is running, quit it and try again. What happened is written in:\n${logs}`,
  );
  quitting = true;
  app.quit();
}

async function begin() {
  if (await answers()) return fail(`Something else already uses address ${PORT} on this computer.`);
  Menu.setApplicationMenu(null);
  updates.opened();
  serve();
  window_(updates.state.going?.hidden);
  await up();
  await win.loadURL(URL_);
  updates.worked();
  updates.start();
  const ses = session.defaultSession,
    mine = (wc, perm) => wc?.getURL().startsWith(URL_) && ['notifications', 'clipboard-sanitized-write'].includes(perm);
  ses.setPermissionRequestHandler((wc, perm, done) => done(mine(wc, perm)));
  ses.setPermissionCheckHandler((wc, perm) => !!mine(wc, perm));
  tray = new Tray(nativeImage.createFromPath(art).resize({ width: 32, height: 32 }));
  tray.setToolTip('Huddl');
  tray.on('click', open);
  if (process.platform === 'win32') globalShortcut.register('Control+Alt+H', open);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Huddl', click: open },
      ...(updates.on
        ? [
            {
              label: 'Check for updates',
              click: () => {
                open();
                win?.webContents.send('update:open');
                updates.check(true);
              },
            },
          ]
        : []),
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() },
    ]),
  );
  setTimeout(() => {
    tries = 0;
  }, 60_000).unref();
}
// See-through, so whatever look the page has goes on behind them.
const buttons = light => ({ color: '#00000000', symbolColor: (light ? LIGHT : DARK).symbolColor, height: STRIP });
const spot = path.join(app.getPath('userData'), 'window.json');
function window_(hidden) {
  let was = {};
  try {
    was = JSON.parse(fs.readFileSync(spot, 'utf8'));
  } catch {}
  win = new BrowserWindow({
    width: 1360,
    height: 860,
    ...placed(
      was.at,
      screen.getAllDisplays().map(d => d.workArea),
    ),
    minWidth: 420,
    minHeight: 480,
    show: false,
    backgroundColor: was.light ? LIGHT.color : DARK.color,
    title: 'Huddl',
    icon: art,
    titleBarStyle: 'hidden',
    ...(process.platform === 'darwin' ? {} : { titleBarOverlay: buttons(was.light) }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: true,
    },
  });
  const wc = win.webContents;
  wc.setUserAgent(`${wc.getUserAgent()} HuddlPC`);
  win.once('ready-to-show', () => {
    if (process.env.HUDDL_HIDDEN) return app.dock?.hide();
    // It was only in the corner when the update went in, so it comes back there.
    if (hidden) {
      if (was.max) win.once('show', () => win.maximize());
      return;
    }
    if (was.max) win.maximize();
    win.show();
  });
  const may = again();
  wc.on('render-process-gone', (_e, d) => {
    if (d.reason === 'clean-exit' || quitting || !may()) return;
    setTimeout(() => win?.reload(), 500);
  });
  // Only the room itself is ever shown here. Links open in the usual browser.
  const out = url => {
    if (/^https?:\/\//.test(url) && !url.startsWith(URL_)) shell.openExternal(url);
  };
  wc.setWindowOpenHandler(({ url }) => {
    out(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => {
    if (!url.startsWith(URL_)) {
      e.preventDefault();
      out(url);
    }
  });
  wc.on('before-input-event', (e, i) => {
    const how = keyOf(i);
    if (!how) return;
    e.preventDefault();
    if (how === 'full') win.setFullScreen(!win.isFullScreen());
    else if (how === 'reload') wc.reload();
    else if (how === 'tools') wc.toggleDevTools();
    // What is open large takes it first, then the whole app.
    else
      wc.executeJavaScript(`window.huddlZoom?.(${{ in: 1, out: -1, normal: 0 }[how]}) === true`)
        .catch(() => false)
        .then(done => done || wc.setZoomLevel(scaled(wc.getZoomLevel(), how)));
  });
  // Words can be right-clicked like anywhere else.
  wc.on('context-menu', (_e, p) => {
    const t = menuOf(p, wc, { copy: s => clipboard.writeText(s), home: URL_ });
    if (t.length) Menu.buildFromTemplate(t).popup({ window: win });
  });
  const keep = () => {
    try {
      fs.writeFileSync(
        spot,
        JSON.stringify({ at: win.getNormalBounds(), max: win.isMaximized(), light: win.light, told: was.told }),
      );
    } catch {}
  };
  win.on('close', e => {
    const first = !quitting && !was.told; // it is said once, not after every start
    if (first) was.told = true;
    keep();
    if (quitting) return;
    e.preventDefault();
    win.hide();
    if (first) {
      tray?.displayBalloon?.({
        title: 'Huddl keeps going',
        content: 'Conversations carry on. Open or quit it from the icon down here.',
      });
    }
  });
  win.on('closed', () => {
    win = null;
  });
  win.on('focus', () => win.flashFrame(false));
  win.on('show', () => number()); // a window that was hidden comes back with a bare icon
  // Windows shuts down or signs out and does not wait for long: the room writes down what it has.
  win.on('session-end', () => {
    quitting = true;
    try {
      server?.send('quit');
    } catch {}
  });
}
// How many threads wait, on the icon in the taskbar and the one in the corner.
function number() {
  tray?.setToolTip(['Huddl', waiting(count)].filter(Boolean).join(': '));
  if (process.platform === 'win32') win?.setOverlayIcon(mark, waiting(count));
}
function open() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}
// Updating: now, or as soon as nobody is in the middle of something.
async function update() {
  try {
    await updates.install({ close: () => close(20_000), leave: () => app.quit(), hidden: !win?.isVisible() });
  } catch (e) {
    // Nothing was replaced yet: the room opens again as it was.
    updates.set(updates.next ? 'ready' : 'idle', updates.plain(e));
    if (server) return;
    serve();
    await up().catch(x => fail(x.message));
    win?.reload();
  }
}
let still = null;
function calm() {
  clearTimeout(still);
  if (updates.at !== 'waiting' || busy) return;
  // A moment of quiet, because between two messages everybody is quiet too.
  still = setTimeout(() => updates.at === 'waiting' && !busy && update(), 20_000);
}
const ours = e => e.senderFrame?.url.startsWith(URL_);
ipcMain.handle('update', e => (ours(e) ? { ...updates.view(), busy } : null));
ipcMain.handle('update:check', e => ours(e) && updates.check(true));
ipcMain.handle('update:now', e => {
  if (ours(e)) update();
});
ipcMain.handle('update:later', (e, on) => {
  if (!ours(e) || !['ready', 'waiting'].includes(updates.at)) return;
  updates.set(on === true ? 'waiting' : 'ready');
  calm();
});
ipcMain.handle('update:read', e => {
  if (ours(e)) updates.news = null;
});
// A document as a PDF: laid out in a hidden window of its own that cannot reach the network, with only the layout script given by the service.
async function makePdf(job) {
  if (job.shot) return job.url ? see(job) : makeShot(job);
  const { html, js, title, w, h } = job;
  const file = path.join(data, 'page.html'),
    own = session.fromPartition('pages');
  own.webRequest.onBeforeRequest((d, ok) => ok({ cancel: !/^(file|data|devtools):/.test(d.url) }));
  const p = new BrowserWindow({
      show: false,
      width: 900,
      height: 1200,
      webPreferences: { session: own, sandbox: true, contextIsolation: true, nodeIntegration: false },
    }),
    late = setTimeout(() => p.destroy(), 28_000);
  try {
    p.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    fs.writeFileSync(file, html);
    await p.loadFile(file);
    const said = await p.webContents.executeJavaScript(
      `(async () => { ${js.replace('transform:scale(.75);transform-origin:0 0', '')} })()`,
    );
    await p.webContents.insertCSS(
      '.paper .sheet { break-after: page; } .paper .sheet:last-child { break-after: auto; }',
    );
    await p.webContents.executeJavaScript(`document.title = ${JSON.stringify(title)}`);
    const pdf = await p.webContents.printToPDF({
      printBackground: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
      pageSize: { width: w / 72, height: h / 72 },
    });
    return { ...said, pdf: pdf.toString('base64') };
  } finally {
    clearTimeout(late);
    if (!p.isDestroyed()) p.destroy();
  }
}
// A picture of a page someone put on the canvas. It may run its own scripts, but has no network and its own policy.
let shots = 0;
async function makeShot({ html, w, h, look, blind }) {
  const file = path.join(data, `shot-${++shots % 8}.html`),
    own = session.fromPartition('shots');
  own.webRequest.onBeforeRequest((d, ok) => ok({ cancel: !/^(file|data|blob|devtools):/.test(d.url) }));
  const p = new BrowserWindow({
      show: false,
      width: Math.round(w),
      height: Math.round(h),
      useContentSize: true,
      webPreferences: { session: own, sandbox: true, contextIsolation: true, nodeIntegration: false, offscreen: true },
    }),
    late = setTimeout(() => p.destroy(), 28_000);
  try {
    p.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    fs.writeFileSync(file, html);
    await p.loadFile(file);
    if (!blind) await new Promise(ok => setTimeout(ok, 700));
    const said = look
      ? await p.webContents
          .executeJavaScriptInIsolatedWorld(77, [{ code: `(async () => { ${look} })()` }])
          .catch(() => '')
      : '';
    if (blind) return { said };
    const trouble = await p.webContents.executeJavaScript("String(window.__trouble || '')").catch(() => ''),
      image = await p.webContents.capturePage(undefined, { stayHidden: true });
    return { png: (w > 1100 ? image.resize({ width: 1100 }) : image).toPNG().toString('base64'), trouble, said };
  } finally {
    clearTimeout(late);
    if (!p.isDestroyed()) p.destroy();
    fs.rmSync(file, { force: true });
  }
}
const { see } = require('./see.cjs');
const others = require('./shared.cjs').shared({
  allowed: url => url.startsWith(URL_),
  art,
  light: () => !!win?.light,
  changed: () => win?.webContents.send('shared:changed'),
});
app.on('before-quit', () => others.close());
ipcMain.on('theme', (_e, d) => {
  if (!win) return;
  win.light = !d.dark;
  win.setBackgroundColor(d.dark ? DARK.color : LIGHT.color);
  if (process.platform !== 'darwin') win.setTitleBarOverlay(buttons(!d.dark));
});
ipcMain.on('top', (_e, d) => win?.setAlwaysOnTop(d.on));
ipcMain.on('front', e => ours(e) && open());
ipcMain.on('reload', e => ours(e) && win?.reload());
ipcMain.on('shut', e => ours(e) && win?.close());
ipcMain.on('badge', (e, d) => {
  if (!ours(e) || !win) return;
  const more = d.n > count;
  count = d.n;
  mark = d.n && /^data:image\/png;/.test(d.icon) ? nativeImage.createFromDataURL(d.icon) : null;
  number();
  if (more && win.isVisible() && !win.isFocused()) win.flashFrame(true);
});
