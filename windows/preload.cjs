// The page may tell the window two things: which colours it wears, and whether to stay on top. It may see whether there is a new version, and ask for it. And it may ask for the threads others shared with this person, which open in windows of their own. Nothing else crosses over.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('huddl', {
  send: (kind, data) => {
    if (kind === 'theme' || kind === 'top')
      ipcRenderer.send(kind, { dark: data?.dark === true, on: data?.on === true });
  },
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
