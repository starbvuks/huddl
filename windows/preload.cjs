// The page may tell the window a few things: which colours it wears, whether to stay on top, to come to the front, and how many threads wait. It may see whether there is a new version, and ask for it. It may ask for the threads others shared with this person, which open in windows of their own. And it learns where a file lies that the person dropped here. Nothing else crosses over.
const { contextBridge, ipcRenderer, webUtils } = require('electron');
// The number on the icon in the taskbar, drawn here because only a page can draw.
const disc = n => {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const d = c.getContext('2d');
  d.fillStyle = '#d13438';
  d.beginPath();
  d.arc(16, 16, 16, 0, 7);
  d.fill();
  d.fillStyle = '#fff';
  d.font = `600 ${n > 9 ? 17 : 22}px "Segoe UI", sans-serif`;
  d.textAlign = 'center';
  d.textBaseline = 'middle';
  d.fillText(n > 9 ? '9+' : String(n), 16, 17);
  return c.toDataURL();
};
contextBridge.exposeInMainWorld('huddl', {
  send: (kind, data) => {
    if (kind === 'theme' || kind === 'top')
      ipcRenderer.send(kind, { dark: data?.dark === true, on: data?.on === true });
    if (['front', 'reload', 'shut'].includes(kind)) ipcRenderer.send(kind);
    if (kind === 'badge') {
      const n = Math.max(0, Math.min(999, Math.trunc(data?.n) || 0));
      ipcRenderer.send('badge', { n, icon: n ? disc(n) : '' });
    }
  },
  path: file => webUtils.getPathForFile(file),
  update: {
    state: () => ipcRenderer.invoke('update'),
    check: () => ipcRenderer.invoke('update:check'),
    now: () => ipcRenderer.invoke('update:now'),
    later: on => ipcRenderer.invoke('update:later', on === true),
    read: () => ipcRenderer.invoke('update:read'),
    changed: f => ipcRenderer.on('update:changed', (_e, s) => f(s)),
    open: f => ipcRenderer.on('update:open', () => f()),
  },
  shared: {
    list: () => ipcRenderer.invoke('shared'),
    join: link => ipcRenderer.invoke('shared:join', String(link)),
    open: id => ipcRenderer.invoke('shared:open', String(id)),
    leave: id => ipcRenderer.invoke('shared:leave', String(id)),
    changed: f => ipcRenderer.on('shared:changed', () => f()),
  },
});
// These two also mean something in the terminal, which keeps them to itself. So they count only when nobody in the page took them.
// A pane beside this thread sees its own keys and passes them on (comfort.js).
window.addEventListener('keydown', e => {
  if (!e.isTrusted || e.defaultPrevented || !e.ctrlKey || e.altKey || e.metaKey) return;
  const k = e.key.toLowerCase();
  if (k !== 'r' && (k !== 'w' || e.shiftKey)) return;
  e.preventDefault();
  ipcRenderer.send(k === 'r' ? 'reload' : 'shut');
});
