// Threads somebody else shared with the person at this computer. Each opens in a window of its own that can show that one address and nothing else,
// keeps its sign-in apart from Huddl, and has no line to the rest of the app. The links stay on this computer.
const { BrowserWindow, Menu, app, clipboard, ipcMain, session, shell } = require('electron');
const fs = require('node:fs'),
  path = require('node:path'),
  { createHash } = require('node:crypto'),
  { keyOf, menuOf, scaled } = require('./habits.cjs');

// The address Tailscale gives a computer, the door's port, and the key.
const LINK =
    /^http:\/\/((?:100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3})(?::\d{2,5})?)\/join\/([\w-]{32})\/?$/,
  TRY = process.env.HUDDL_SHARED_TEST ? /^http:\/\/(127\.0\.0\.1:\d+)\/join\/([\w-]{32})$/ : null;
const read = link => {
  const m =
    String(link ?? '')
      .trim()
      .match(LINK) ??
    (TRY && String(link).trim().match(TRY));
  return (
    m && {
      id: createHash('sha256').update(m[0]).digest('hex').slice(0, 12),
      host: m[1],
      link: `http://${m[1]}/join/${m[2]}`,
    }
  );
};
const LOST = host =>
  `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><meta name="color-scheme" content="dark light"><title>Shared thread</title><style>body{font:14px/1.55 "Segoe UI",system-ui,sans-serif;display:grid;place-content:center;height:100vh;margin:0;text-align:center}h1{font-size:17px;font-weight:600;margin:0 0 6px}p{margin:0 auto 18px;max-width:380px;opacity:.7}a{justify-self:center;color:inherit;border:1px solid currentColor;border-radius:9px;padding:7px 14px;text-decoration:none}</style><h1>The other computer does not answer</h1><p>It has to be on, with Huddl open, and Tailscale has to be on for both of you.</p><a href="http://${host}/">Try again</a>`)}`;

exports.shared = ({ allowed, art, light, changed }) => {
  const may = perm => ['notifications', 'clipboard-sanitized-write'].includes(perm);
  const file = path.join(app.getPath('userData'), 'shared.json'),
    open = new Map();
  let list = [];
  try {
    list = JSON.parse(fs.readFileSync(file, 'utf8'))
      .filter(x => read(x.link))
      .map(x => ({ ...read(x.link), title: String(x.title ?? '') || 'Shared thread' }));
  } catch {}
  const keep = () => {
      fs.writeFileSync(`${file}.new`, JSON.stringify(list), { mode: 0o600 });
      fs.renameSync(`${file}.new`, file);
    },
    view = () => list.map(({ id, title }) => ({ id, title }));
  function show(x) {
    const was = open.get(x.id);
    if (was) {
      if (!was.webContents.getURL().startsWith(`http://${x.host}/#`)) was.loadURL(x.link).catch(() => {});
      if (was.isMinimized()) was.restore();
      was.show();
      return was.focus();
    }
    const partition = `persist:shared-${x.id}`,
      ses = session.fromPartition(partition);
    ses.setPermissionRequestHandler((_wc, perm, done) => done(may(perm)));
    ses.setPermissionCheckHandler((_wc, perm) => may(perm));
    const w = new BrowserWindow({
        width: 1080,
        height: 780,
        minWidth: 420,
        minHeight: 480,
        show: !process.env.HUDDL_HIDDEN,
        title: x.title,
        icon: art,
        backgroundColor: light() ? '#fcfcfc' : '#0e0e0e',
        autoHideMenuBar: true,
        webPreferences: { partition, contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true },
      }),
      wc = w.webContents,
      home = `http://${x.host}/`;
    open.set(x.id, w);
    w.on('closed', () => open.delete(x.id));
    const out = url => {
      if (/^https?:\/\//.test(url) && !url.startsWith(home)) shell.openExternal(url);
    };
    wc.setWindowOpenHandler(({ url }) => {
      out(url);
      return { action: 'deny' };
    });
    wc.on('will-navigate', (e, url) => {
      if (!url.startsWith(home)) {
        e.preventDefault();
        out(url);
      }
    });
    wc.on('context-menu', (_e, p) => {
      const t = menuOf(p, wc, { copy: s => clipboard.writeText(s), home });
      if (t.length) Menu.buildFromTemplate(t).popup({ window: w });
    });
    wc.on('before-input-event', (e, i) => {
      const how = i.type === 'keyDown' && i.control && !i.alt && i.key.toLowerCase() === 'r' ? 'reload' : keyOf(i);
      if (!how || how === 'tools') return;
      e.preventDefault();
      if (how === 'full') w.setFullScreen(!w.isFullScreen());
      else if (how === 'reload') wc.reload();
      else wc.setZoomLevel(scaled(wc.getZoomLevel(), how));
    });
    wc.on('did-fail-load', (_e, code, _why, url, main) => {
      if (main && code !== -3 && url.startsWith(home)) w.loadURL(LOST(x.host));
    });
    wc.on('page-title-updated', (_e, title) => {
      if (!wc.getURL().startsWith(home) || !title || title === x.title || title === 'Huddl') return;
      x.title = title.slice(0, 120);
      keep();
      changed();
    });
    w.loadURL(x.link).catch(() => {});
  }
  const on = (name, f) =>
    ipcMain.handle(name, (e, v) => {
      if (!allowed(e.senderFrame?.url ?? '')) throw new Error('Not allowed');
      return f(v);
    });
  on('shared', view);
  on('shared:join', link => {
    const x = read(link);
    if (!x)
      return {
        error:
          'That is not a link to a shared thread. The one you were sent starts with http://100 and has /join/ in it.',
      };
    if (!list.some(y => y.id === x.id)) list.push({ ...x, title: 'Shared thread' });
    keep();
    show(list.find(y => y.id === x.id));
    return { list: view() };
  });
  on('shared:open', id => {
    const x = list.find(y => y.id === id);
    if (x) show(x);
  });
  on('shared:leave', id => {
    open.get(id)?.close();
    session
      .fromPartition(`persist:shared-${id}`)
      .clearStorageData()
      .catch(() => {});
    list = list.filter(y => y.id !== id);
    keep();
    return view();
  });
  return {
    close: () => {
      for (const w of open.values()) w.destroy();
    },
  };
};
