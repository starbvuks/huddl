// The canvas, the preview, the budgets and the ice of the invented world.
(() => {
  const F = window.FILM, ago = m => new Date(Date.now() - m * 60000).toISOString(), OF = { id: 'golden', title: 'Golden hour' }, NAME = Object.fromEntries(F.B.seats.map(s => [s.id, s.name]));
  F.order = ['timer', 'far', 'dusk', 'noon', 'tab', 'lap', 'rose'];
  const sheet = (id, title, by, w, h, x, y, rev, m, more = {}) => ({ id, title, by: `s-${by}`, name: NAME[by], seat: by, rev, at: ago(m), last: NAME[by], w, h, x, y, open: false, made: ago(90 - F.order.indexOf(id)), of: OF, notes: [], vers: Array.from({ length: rev }, (_, i) => ({ rev: i + 1, w, h, at: ago(m + (rev - i) * 4), by: `s-${by}`, name: NAME[by] })), ...more });
  F.sheets = () => [sheet('timer', 'Timer', 'gemini', 390, 844, null, null, 1, 6), sheet('far', 'Timer, far north', 'kimi', 390, 844, null, null, 1, 5), sheet('dusk', 'Before the light', 'muse', 390, 844, null, null, 1, 9), sheet('tab', 'Tablet', 'sonnet', 820, 1100, null, null, 1, 12), sheet('lap', 'Laptop', 'gemini', 1280, 800, null, null, 1, 14), sheet('rose', 'Laptop, last light', 'muse', 1280, 800, null, null, 1, 11), sheet('noon', 'Midday', 'muse', 390, 844, null, null, 1, 17)];
  F.sheet = (id, patch) => { const t = F.DB.get(F.MAIN), i = t.sheets.findIndex(s => s.id === id), s = { ...t.sheets[i], ...patch }; t.sheets[i] = s; F.emit('sheet', { thread: F.MAIN, sheet: s }); };
  F.note = (id, n) => { const s = F.DB.get(F.MAIN).sheets.find(s => s.id === id), l = [...s.notes], i = l.findIndex(x => x.id === n.id); const v = { rev: s.rev, done: false, at: F.iso(), ...(l[i] ?? {}), ...n }; i < 0 ? l.push(v) : l[i] = v; F.sheet(id, { notes: l }); };
  const G = '5 hours', soon = h => new Date(Date.now() + h * 3600e3).toISOString();
  F.usage = { claude: { plan: 'Max', limits: [{ label: '5 hours', used: 38, resets: soon(2.6) }, { label: 'Week', used: 21, resets: soon(80) }], caps: {}, here: { day: 41, week: 212 } }, codex: { plan: 'Pro', limits: [{ label: '5 hours', used: 52, resets: soon(1.4) }, { label: 'Week', used: 34, resets: soon(101) }], caps: {}, here: { day: 63, week: 340 } }, kimi: { plan: 'Allegretto', limits: [{ label: 'Week', used: 17, resets: soon(60) }], caps: {}, here: { day: 22, week: 97 } }, cursor: { plan: 'Pro', limits: [], caps: {}, page: 'https://cursor.com/dashboard', here: { day: 18, week: 80 } }, opencode: { plan: '', limits: [], caps: {}, here: { day: 30, week: 122 } } };
  F.meter = () => F.emit('usage', { usage: structuredClone(F.usage) });
  const LINK = ['claude', 'codex', 'kimi', 'cursor', 'opencode'].map(id => ({ id, name: { claude: 'Claude', codex: 'Codex', kimi: 'Kimi', cursor: 'Cursor', opencode: 'OpenCode' }[id], state: 'ready', ready: true, installed: true, signedIn: true, version: '', who: '' }));
  const api = window.__api; window.__api = (p, o, q) => { const [, , a, id, sub] = p.split('/');
    if (a === 'threads' && sub === 'canvas') return { ok: true };
    if (a === 'threads' && sub === 'previews') return { running: [{ port: 5173, name: 'lowsun', title: 'Low Sun', url: 'http://localhost:5173/', in: '' + new URL('tromso.html', location.href).href + '', path: '', app: 'web', live: true }], pages: [], copies: [] };
    if (a === 'keys') return { have: [], makers: [], list: [] }; if (a === 'devices') return { devices: [] }; if (a === 'usage') return structuredClone(F.usage);
    if (a === 'budgets') { const b = JSON.parse(o.body ?? '{}'); if (F.usage[b.id]) { F.usage[b.id].caps = b.at < 100 ? { ...F.usage[b.id].caps, [b.label]: b.at } : {}; } return structuredClone(F.usage); }
    if (a === 'tools' || a === 'accounts' || a === 'setup' || a === 'providers') { (window.__miss ??= []).push('ACC ' + p); return LINK; }
    const r = api(p, o, q); if (a === 'state') r.usage = structuredClone(F.usage); return r; };
  const was = window.__world; F.dressed = DB => { const t = DB.get(F.MAIN); t.sheets = F.sheets(); };
})();
