// How the list of threads is arranged. Only sorting and checking, no page: the app, the server and the tests use the same.
export const BY = ['project', 'date', 'none'],
  SORT = ['recent', 'made', 'name'],
  SHOW = [3, 5, 10, 0];
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : ''),
  strs = (v, n, most) =>
    [...new Set((Array.isArray(v) ? v : []).filter(x => typeof x === 'string' && x && x.length <= n))].slice(0, most),
  obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v) : []);

// Whatever is saved or sent, this comes out whole.
export function tidy(v) {
  const groups = (Array.isArray(v?.groups) ? v.groups : [])
      .filter(g => /^[\w-]{1,12}$/.test(g?.id) && str(g.name, 60).trim())
      .slice(0, 60)
      .map(g => ({ id: g.id, name: str(g.name, 60).trim() })),
    ids = new Set(groups.map(g => g.id));
  return {
    by: BY.includes(v?.by) ? v.by : 'project',
    sort: SORT.includes(v?.sort) ? v.sort : 'recent',
    dms: v?.dms !== false,
    first: v?.first === true,
    show: SHOW.includes(v?.show) ? v.show : 5,
    groups,
    put: Object.fromEntries(
      obj(v?.put)
        .filter(([id, g]) => id.length <= 60 && ids.has(g))
        .slice(-3000),
    ),
    names: Object.fromEntries(
      obj(v?.names)
        .map(([f, n]) => [f, str(n, 60).trim()])
        .filter(([f, n]) => f.length <= 500 && n)
        .slice(-300),
    ),
    order: strs(v?.order, 510, 400),
    fold: strs(v?.fold, 510, 400),
    rows: Object.fromEntries(
      obj(v?.rows)
        .filter(([k]) => k.length <= 510)
        .map(([k, l]) => [k, strs(l, 60, 500)])
        .filter(([, l]) => l.length)
        .slice(-300),
    ),
  };
}
const SORTS = {
  recent: (a, b) => b.at.localeCompare(a.at),
  made: (a, b) => (b.made ?? '').localeCompare(a.made ?? ''),
  name: (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }),
};
// What was put somewhere by hand stays there. What is new since comes on top.
export const byHand = (list, order, key) => {
  if (!order?.length) return list;
  const at = new Map(order.map((k, i) => [k, i]));
  return [
    ...list.filter(x => !at.has(key(x))),
    ...list.filter(x => at.has(key(x))).sort((a, b) => at.get(key(a)) - at.get(key(b))),
  ];
};
export const baseOf = f => f.split(/[\\/]/).filter(Boolean).pop() ?? f;

// list: the threads that stand on their own. Returns the parts from top to bottom: [{ key, kind, name, path, list }].
// needs: how much a thread wants the user. With 'first' on, those go to the top of their part, whatever the order.
export function arrange(list, look, now = Date.now(), needs = () => 0) {
  const day = d => new Date(d).toDateString(),
    today = day(now),
    before = day(now - 864e5),
    parts = new Map(),
    add = (key, kind, name, more = {}) => {
      if (!parts.has(key)) parts.set(key, { key, kind, name, ...more, list: [] });
      return parts.get(key);
    };
  add('pinned', 'pinned', 'Pinned');
  for (const g of look.groups) add(`g:${g.id}`, 'own', g.name, { id: g.id });
  for (const t of list) {
    const g = look.put[t.id];
    if (t.pinned) add('pinned').list.push(t);
    else if (g && parts.has(`g:${g}`)) parts.get(`g:${g}`).list.push(t);
    else if (look.by === 'project' && t.folder)
      add(`p:${t.folder}`, 'project', look.names[t.folder] || baseOf(t.folder), { path: t.folder }).list.push(t);
    else if (look.by === 'none') add('all', 'all', 'Threads').list.push(t);
    else {
      const d = day(t.at),
        k = d === today ? 'today' : d === before ? 'yesterday' : 'earlier';
      add(k, 'date', { today: 'Today', yesterday: 'Yesterday', earlier: 'Earlier' }[k]).list.push(t);
    }
  }
  const sort = SORTS[look.sort];
  for (const p of parts.values()) {
    p.list.sort(sort);
    if (p.kind !== 'date') p.list = byHand(p.list, look.rows[p.key], t => t.id);
    if (look.first) p.list = p.list.toSorted((a, b) => needs(b) - needs(a));
  }
  const all = [...parts.values()],
    top = f => p => p.list.reduce((m, t) => ((f(t) ?? '') > m ? f(t) : m), ''),
    on = { recent: top(t => t.at), made: top(t => t.made), name: null }[look.sort],
    moving = all.filter(p => p.kind === 'own' || p.kind === 'project');
  // A group that is still empty is one you just made: it stays in sight.
  moving.sort((a, b) =>
    on
      ? !b.list.length - !a.list.length || on(b).localeCompare(on(a))
      : a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
  );
  return [
    ...all.filter(p => p.kind === 'pinned' && p.list.length),
    ...byHand(moving, look.order, p => p.key),
    ...['today', 'yesterday', 'earlier', 'all'].map(k => parts.get(k)).filter(Boolean),
  ];
}
// Puts one thing in front of another, or at the end.
export const moved = (keys, key, to) => {
  const l = keys.filter(k => k !== key),
    i = to == null ? l.length : l.indexOf(to);
  l.splice(i < 0 ? l.length : i, 0, key);
  return l;
};
