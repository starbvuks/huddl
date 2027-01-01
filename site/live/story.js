// The backend of the film: the invented world from base.json, and events that change it. Runs in the app's page.
(() => {
  const B = window.BASE, MAIN = B.MAIN, iso = () => new Date().toISOString(); let src = B[window.LOOK?.world ?? 'early'];
  const load = src => new Map(src.state.map(s => [s.id, structuredClone(src.detail[s.id] ?? { ...s, messages: [], live: [], acts: [], jobs: [], board: [], reactions: [], sheets: [], pins: [] })])); let DB = load(src), map = structuredClone(src.map), md; import('./mapdata.js').then(m => { md = m; }); const by = Object.fromEntries(B.seats.map(s => [s.id, s]));
  let sums = new Map(src.state.map(s => [s.id, s])); const sum = t => { const o = {}; for (const k of Object.keys(sums.get(t.id) ?? sums.get(MAIN))) o[k] = t[k] ?? null; o.count = t.messages.length || sums.get(t.id)?.count || 0; if (t.did) o.did = t.did; o.asks = (t.acts ?? []).filter(a => a.state === 'waiting').length; return o; };
  for (const [id, s] of sums) localStorage[`seen:${id}`] = s.count;
  const emit = window.__emit, miss = new Set();
  window.__api = (p, o, q) => { const [, , a, id, sub] = p.split('/');
    if (a === 'state') return { setup: false, threads: [...DB.values()].map(sum), sides: [], settings: B.settings, catalog: B.catalog, usage: {}, checks: [] };
    if (a === 'threads' && id && !sub) return DB.get(id);
    if (sub === 'bringin') return o?.method === 'POST' ? { n: window.__old.bring().n } : { list: window.__old.list() };
    if (sub === 'map') return q.has('run') ? src.run : q.has('reel') ? src.reel : mapNow();
    if (sub === 'step') return DB.get(id).acts.find(x => x.id === p.split('/')[5]);
    if (sub === 'trace') { const g = DB.get(id).trace.find(x => x.id === p.split('/')[5]); return { ...g, from: 0, all: g.last.length, steps: g.last }; }
    if (sub === 'previews') return { running: [], pages: [], copies: [] };
    if (sub === 'say' || sub === 'act') window.__said?.(id, sub, o);
    const k = [a, sub].join('/'); if (!miss.has(k)) { miss.add(k); (window.__miss ??= []).push(p); } return []; };
  const MORE = ['mode', 'depth', 'files', 'web', 'hands', 'access', 'rooms', 'split', 'pair', 'builder', 'further', 'full', 'trust', 'memory', 'voices', 'folder', 'own'];
  const soul = id => id === 'user' ? 'user' : `s-${id}`;
  // the map keeps up with what happens, the way the app itself does it
  const mapNow = () => { const live = {}; for (const t of DB.values()) if (t.id === MAIN || t.room) for (const v of t.live ?? []) if (v.state && v.state !== 'idle' && !t.seats.find(s => s.id === v.id)?.away) live[soul(v.id)] = { r: t.id, state: v.state, since: v.since ?? null, error: null }; const m = DB.get(MAIN).messages.at(-1), q = m?.text.includes('```ask') ? [{ r: MAIN, n: m.n, by: soul(m.from), x: m.text.match(/\?\s*(.+)/)[1] }] : []; return { ...map, live, asks: q }; };
  const world = k => { src = B[k]; const had = DB.get(MAIN); DB = load(src); F.DB = DB; map = structuredClone(src.map); F.map = map; sums = new Map(src.state.map(s => [s.id, s])); for (const [id, s] of sums) localStorage[`seen:${id}`] = s.count + 9; window.__world?.(DB, had); emit('hello', {}); };
  const thread = (id, patch = {}) => { const t = DB.get(id); Object.assign(t, patch); emit('thread', { thread: id, summary: sum(t), ...Object.fromEntries(MORE.map(k => [k, t[k]])) }); };
  const push = (id, m) => { const t = DB.get(id), s = by[m.from], msg = { n: (t.messages.at(-1)?.n ?? 0) + 1, from: m.from, text: m.text, at: iso(), round: 'chat', ...(s ? { name: s.name, model: s.model, provider: s.provider } : {}), ...m.x }; t.messages.push(msg); t.at = msg.at; if (md && (id === MAIN || t.room)) md.say(map, id, soul(m.from), msg, (m.x?.to ?? []).map(soul)); emit('message', { thread: id, message: msg }); return msg; };
  const seatIs = (id, sid, v) => { const t = DB.get(id), i = t.live.findIndex(x => x.id === sid), was = t.live[i] ?? { id: sid }, next = { id: sid, live: null, opened: [], round: null, since: Date.now(), ...v }; if (JSON.stringify({ ...was, since: 0 }) === JSON.stringify({ ...next, since: 0 })) return; if (was.state === next.state && was.since) next.since = was.since; t.live[i < 0 ? t.live.length : i] = next; emit('seat', { thread: id, ...next }); };
  const act = (id, a) => { const t = DB.get(id), i = t.acts.findIndex(x => x.id === a.id), next = { ...(t.acts[i] ?? {}), ...a }; i < 0 ? t.acts.push(next) : t.acts[i] = next; emit('act', { thread: id, act: next }); };
  const trace = (id, g) => { const t = DB.get(id), i = t.trace.findIndex(x => x.id === g.id); i < 0 ? t.trace.push(g) : t.trace[i] = g; emit('trace', { thread: id, group: g }); };
  const job = j => { const t = DB.get(MAIN), i = t.jobs.findIndex(x => x.id === j.id), next = { ...(t.jobs[i] ?? {}), ...j }; i < 0 ? t.jobs.push(next) : t.jobs[i] = next; for (const x of DB.values()) if (x.room && x.id !== B.R.sun) x.jobs = t.jobs; emit('job', { thread: MAIN, job: next }); };
  const Q = []; let seq = 0; const at = (t, f) => Q.push({ t, f, s: seq++ }), need = (t, ok) => Q.push({ t, ok, s: seq++ }), during = (a, b, f) => { const n = Math.max(1, Math.round((b - a) * 60)); for (let i = 1; i <= n; i++) at(a + (b - a) * i / n, () => f(i / n)); };
  const tidy = s => { s = s.replace(/\*$/, m => s.endsWith('**') ? '**' : ''); if ((s.match(/`/g) ?? []).length % 2) s = s.endsWith('`') ? s.slice(0, -1) : s + '`'; if ((s.match(/\*\*/g) ?? []).length % 2) s = s.endsWith('**') ? s.slice(0, -2) : s.replace(/\s$/, '') + '**'; return s; };
  const write = (id, who, text, a, b, x = {}) => { during(a, b, k => seatIs(id, who, { state: 'writing', live: tidy(text.slice(0, Math.max(1, Math.round(text.length * k)))), round: x.round ?? null })); at(b + .01, () => { push(id, { from: who, text, x }); seatIs(id, who, { state: 'idle' }); }); };
  // the same outside the story, in real time
  const write2 = (id, who, text) => { const t0 = performance.now(), go = () => { const k = Math.min(1, (performance.now() - t0) / 1500); if (k < 1) { seatIs(id, who, { state: 'writing', live: tidy(text.slice(0, Math.max(1, Math.round(text.length * k)))) }); setTimeout(go, 40); } else { push(id, { from: who, text }); seatIs(id, who, { state: 'idle' }); } }; go(); };
  const F = window.FILM = { write2, B, MAIN, R: B.R, DB, map, world, soul, at, need, during, write, push, seatIs, act, trace, job, thread, iso, emit, by };
  let list; window.__story = t => { list ??= Q.sort((a, b) => a.t - b.t || a.s - b.s); while (list.length && list[0].t <= t) { const e = list[0]; if (e.ok) { e.since ??= performance.now(); if (!e.ok() && performance.now() - e.since < 2500) return e.t; list.shift(); continue; } list.shift(); try { e.f(); } catch (x) { console.error('story', e.t, x.message); } } };
  window.__opened = s => { if (s.u.startsWith('/events')) s.say('hello', {}); };
})();
