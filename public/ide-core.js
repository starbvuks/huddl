// The code view, as far as it is only thinking: no page in here, so the server and the tests use the same.
import { drop as land, ids, insert, tidy, without } from './tiles.js';

/* ---------- names ---------- */
export const splitPath = p => {
  const i = p.lastIndexOf('/');
  return [p.slice(i + 1), i < 0 ? '' : p.slice(0, i)];
};
// Files that usually hold passwords or keys. They open only on purpose, and are left out of searches.
const SECRET =
  /(^|\/)(\.env(?!\.(example|sample|template|dist|defaults)$)(\.[^/]*)?|\.netrc|\.npmrc|\.pypirc|\.pgpass|\.htpasswd|id_(rsa|dsa|ecdsa|ed25519)|[^/]*credentials?(\.(json|ya?ml|toml|ini|csv))?|secrets?\.(json|ya?ml|toml|ini|env)|service-?account[^/]*\.json|[^/]*\.(pem|key|p8|p12|pfx|jks|keystore|kdbx|mobileprovision))$/i;
export const secretish = p => SECRET.test(String(p).replaceAll('\\', '/'));
// A name someone typed for a file or folder, relative to the project. Empty when it cannot be one.
export const cleanName = s => {
  const p = String(s ?? '')
    .trim()
    .replaceAll('\\', '/')
    .replace(/^(\.?\/)+/, '')
    .replace(/\/{2,}/g, '/')
    .replace(/\/+$/, '');
  return p && !/[\0-\x1f]/.test(p) && !p.split('/').some(x => x === '..' || x === '.' || !x.trim() || x.length > 200)
    ? p
    : '';
};
// "app.js:12:3" is a file and a place in it.
export function aim(q) {
  const m = String(q)
    .trim()
    .match(/^(.*?)(?::(\d{1,7}))?(?::(\d{1,5}))?:?$/);
  return { name: m[1].trim(), line: +(m[2] ?? 0), col: +(m[3] ?? 0) };
}

/* ---------- finding a file by its name ---------- */
// Letters in order, wherever they are. Beginnings of words, letters in a row and the name itself count more than the folders. null: not in it.
export function match(path, q) {
  const s = path.toLowerCase(),
    n = q.length;
  if (!n) return { score: 0, at: [] };
  const from = path.lastIndexOf('/') + 1;
  const starts = j => {
    const before = path[j - 1],
      code = path.charCodeAt(j);
    return !before || '/._- '.includes(before) || (code > 64 && code < 91 && path.charCodeAt(j - 1) > 96);
  };
  const run = (start, words) => {
    const at = [];
    let i = start,
      score = 0,
      last = -2;
    for (let k = 0; k < n; k++) {
      const c = q[k];
      if (c === ' ') continue;
      let j = s.indexOf(c, i);
      if (j < 0) return null;
      if (words && !starts(j))
        for (let w = j; w >= 0; w = s.indexOf(c, w + 1))
          if (starts(w)) {
            j = w;
            break;
          }
      score += j === last + 1 ? 9 : 0;
      score += j === from ? 12 : starts(j) ? 7 : 0;
      score -= Math.min(6, last < 0 ? 0 : j - last - 1);
      at.push(j);
      last = j;
      i = j + 1;
    }
    return { score, at };
  };
  const best = i => {
      const a = run(i),
        b = a && run(i, true);
      return b && b.score > a.score ? b : a;
    },
    name = best(from),
    whole = s.indexOf(q, from),
    any = name ?? best(0);
  if (!any) return null;
  if (whole >= 0) {
    const at = Array.from({ length: n }, (_, i) => whole + i);
    return {
      score:
        200 +
        (whole === from ? 60 : 0) +
        (s.length === whole + n ? 40 : 0) +
        (s.length - whole > n && s[whole + n] === '.' ? 25 : 0) -
        path.length / 10,
      at,
    };
  }
  return { score: any.score + (name ? 60 : 0) - path.length / 10, at: any.at };
}
export function findFiles(paths, q, most = 60, near = []) {
  q = q.toLowerCase().replace(/^\.?\//, '');
  const lately = new Map(near.map((p, i) => [p, near.length - i]));
  if (!q)
    return near
      .filter(p => paths.includes(p))
      .concat(paths.length < 200 ? paths.filter(p => !lately.has(p)) : [])
      .slice(0, most)
      .map(path => ({ path, at: [] }));
  const out = [];
  let low = -Infinity;
  for (const path of paths) {
    const m = match(path, q);
    if (!m) continue;
    const score = m.score + (lately.has(path) ? 14 : 0);
    if (out.length >= most * 4 && score <= low) continue;
    out.push({ path, at: m.at, score });
    if (out.length >= most * 8) {
      out.sort((a, b) => b.score - a.score);
      out.length = most * 4;
      low = out.at(-1).score;
    }
  }
  return out
    .sort((a, b) => b.score - a.score || a.path.length - b.path.length || (a.path < b.path ? -1 : 1))
    .slice(0, most);
}

/* ---------- the tree ---------- */
const order = new Intl.Collator('en', { numeric: true, sensitivity: 'base' }).compare;
// Folders are put in order only once they are opened, so twenty thousand files cost next to nothing.
export function plant(paths) {
  const root = { dirs: new Map(), files: [], n: 0 };
  let had = '',
    at = root;
  for (const p of paths) {
    const i = p.lastIndexOf('/'),
      dir = i < 0 ? '' : p.slice(0, i);
    if (dir !== had) {
      had = dir;
      at = root;
      if (dir)
        for (const k of dir.split('/')) {
          let d = at.dirs.get(k);
          if (!d) {
            d = { dirs: new Map(), files: [], n: 0 };
            at.dirs.set(k, d);
          }
          at = d;
        }
    }
    at.files.push(p.slice(i + 1));
    at.n++;
  }
  return root;
}
const sorted = d => {
  if (!d.sorted) {
    d.sorted = [...d.dirs.keys()].sort(order);
    d.files.sort(order);
  }
  return d;
};
// The rows you see, from top to bottom. A folder with nothing but one folder in it shares its row.
export function rowsOf(root, open, all = false) {
  const out = [],
    walk = (d, at, deep) => {
      for (const k of sorted(d).sorted) {
        let x = d.dirs.get(k),
          name = k,
          path = at + k;
        while (!x.files.length && x.dirs.size === 1) {
          const [n, y] = x.dirs.entries().next().value;
          name += `/${n}`;
          path += `/${n}`;
          x = y;
        }
        const on = all || open.has(path);
        out.push({ path, name, deep, dir: true, open: on });
        if (on) walk(x, `${path}/`, deep + 1);
      }
      for (const f of d.files) out.push({ path: at + f, name: f, deep, dir: false });
    };
  walk(root, '', 0);
  return out;
}
// Every folder on the way to a file.
export const above = p => {
  const l = p.split('/').slice(0, -1);
  return l.map((_, i) => l.slice(0, i + 1).join('/'));
};
// Typing in the filter: files whose name or path has every word in it.
export function sift(paths, q, most = 3000) {
  const w = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!w.length) return paths;
  const out = [];
  for (const p of paths) {
    const s = p.toLowerCase();
    if (w.every(x => s.includes(x))) {
      out.push(p);
      if (out.length >= most) break;
    }
  }
  return out;
}

/* ---------- searching in files ---------- */
// The same search the server runs, for colouring what it found. null when the pattern makes no sense.
export function pattern({ q, re, word, exact }) {
  if (!q) return null;
  try {
    const s = re ? q : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(word ? `(?<![\\w])(?:${s})(?![\\w])` : s, exact ? 'g' : 'gi');
  } catch {
    return null;
  }
}
export function hitsIn(text, rx, most = 20) {
  const out = [];
  if (!rx) return out;
  rx.lastIndex = 0;
  for (let m; out.length < most && (m = rx.exec(text)); ) {
    if (!m[0]) {
      rx.lastIndex++;
      continue;
    }
    out.push([m.index, m.index + m[0].length]);
  }
  return out;
}

/* ---------- what is open: panes, and the tabs in each ---------- */
// { tree, on, groups: { g1: { tabs: [{ id, peek }], on } } }. The tree is one of tiles.js. A tab is 'all', 'who:<someone>' or 'f:<place>:<path>'.
export const MOST = 4,
  fileTab = (place, path) => `f:${place}:${path}`;
export const readTab = id => {
  const m = String(id).match(/^f:([^:]*):(.+)$/s);
  return m
    ? { kind: 'file', place: m[1], path: m[2] }
    : String(id).startsWith('who:')
      ? { kind: 'who', who: id.slice(4) }
      : { kind: 'all' };
};
export const fresh = () => ({ tree: { id: 'g1' }, on: 'g1', groups: { g1: { tabs: [{ id: 'all' }], on: 'all' } } });
const isFile = t => t.id.startsWith('f:');
// A pane shows people in one tab of its own: another person takes the place of the one before. Who there is stands in the row on top.
const onePeople = (tabs, on) => {
  const keep = tabs.find(t => !isFile(t) && t.id === on) ?? tabs.find(t => !isFile(t));
  return tabs.filter(t => isFile(t) || t === keep);
};
// Whatever was kept, or comes out of a change, is whole: no pane without tabs, no tabs without a pane, and never nothing at all.
export function whole(s) {
  const groups = {};
  for (const id of ids(tidy(s?.tree))) {
    const g = s.groups?.[id],
      tabs = [];
    for (const t of Array.isArray(g?.tabs) ? g.tabs : [])
      if (typeof t?.id === 'string' && /^(all$|who:.|f:[^:]*:.)/s.test(t.id) && !tabs.some(x => x.id === t.id))
        tabs.push({ id: t.id, ...(t.peek ? { peek: true } : {}) });
    if (tabs.length) {
      const some = onePeople(tabs, g.on);
      groups[id] = { tabs: some, on: some.some(t => t.id === g.on) ? g.on : some[0].id };
    }
  }
  const tree = tidy(s?.tree, id => !!groups[id]);
  if (!tree) return fresh();
  return { tree, on: groups[s.on] ? s.on : ids(tree)[0], groups };
}
const change = (s, g, f) => ({ ...s, groups: { ...s.groups, [g]: f(s.groups[g]) } }),
  name = s => {
    let i = 1;
    while (s.groups[`g${i}`]) i++;
    return `g${i}`;
  };
// Opens it in the pane you are in, or goes to where it is open there. A peek takes the place of the last peek.
export function openTab(s, id, { peek = false, group = s.on } = {}) {
  const g = s.groups[group] ? group : s.on,
    has = s.groups[g].tabs.find(t => t.id === id),
    out = change(s, g, x => {
      if (has) return { on: id, tabs: x.tabs.map(t => (t.id === id && t.peek && !peek ? { id } : t)) };
      const tab = { id, ...(peek ? { peek: true } : {}) },
        old = isFile(tab) ? (peek ? x.tabs.findIndex(t => t.peek) : -1) : x.tabs.findIndex(t => !isFile(t));
      if (old >= 0) return { on: id, tabs: x.tabs.map((t, i) => (i === old ? tab : t)) };
      const at = x.tabs.findIndex(t => t.id === x.on) + 1;
      return { on: id, tabs: [...x.tabs.slice(0, at), tab, ...x.tabs.slice(at)] };
    });
  return { ...out, on: g };
}
export const pinTab = (s, id) => ({
  ...s,
  groups: Object.fromEntries(
    Object.entries(s.groups).map(([k, g]) => [k, { ...g, tabs: g.tabs.map(t => (t.id === id ? { id } : t)) }]),
  ),
});
export function closeTab(s, group, id) {
  const g = s.groups[group];
  if (!g) return s;
  const i = g.tabs.findIndex(t => t.id === id);
  if (i < 0) return s;
  const tabs = g.tabs.filter(t => t.id !== id);
  if (tabs.length)
    return change(s, group, () => ({ tabs, on: g.on === id ? tabs[Math.min(i, tabs.length - 1)].id : g.on }));
  const l = ids(s.tree);
  if (l.length < 2) return fresh();
  const { [group]: _, ...groups } = s.groups,
    tree = without(s.tree, group),
    at = l.indexOf(group);
  return { tree, groups, on: s.on === group ? l[at ? at - 1 : 1] : s.on };
}
// Puts a tab into another pane, before the tab at `to`, or at another place in its own.
export function moveTab(s, from, id, group, to = Infinity) {
  const tab = s.groups[from]?.tabs.find(t => t.id === id);
  if (!tab || !s.groups[group]) return s;
  if (from === group)
    return change({ ...s, on: group }, group, g => {
      const i = g.tabs.findIndex(t => t.id === id),
        rest = g.tabs.filter(t => t.id !== id),
        k = to > i ? to - 1 : to;
      return { on: id, tabs: [...rest.slice(0, k), { id }, ...rest.slice(k)] };
    });
  const there = change({ ...s, on: group }, group, g => ({
      on: id,
      tabs: g.tabs.some(t => t.id === id) ? g.tabs : [...g.tabs.slice(0, to), { id }, ...g.tabs.slice(to)],
    })),
    out = closeTab(there, from, id);
  return out.groups[group] ? { ...out, on: group } : out;
}
// A pane of its own for it, beside another one. copy: it stays where it was as well.
export function splitTab(s, from, id, side, { beside = from, copy = false } = {}) {
  const g = s.groups[from];
  if (!g?.tabs.some(t => t.id === id) || (ids(s.tree).length >= MOST && (copy || g.tabs.length > 1))) return s;
  const k = name(s),
    out = { tree: insert(s.tree, beside, side, k), on: k, groups: { ...s.groups, [k]: { tabs: [{ id }], on: id } } };
  if (!ids(out.tree).includes(k)) return s;
  if (copy) return out;
  const left = closeTab(out, from, id);
  return left.groups[k] ? { ...left, on: k } : s;
}
// Where a tab you drag would go: onto the edge of a pane, or into it.
export function landing(s, from, _id, x, y, w, h, least) {
  const got = land(s.tree, '~', x, y, w, h, least);
  if (!got) return null;
  const alone = s.groups[from]?.tabs.length < 2,
    full = ids(s.tree).length >= MOST && !alone;
  if (got.how === 'in' || full) {
    const p = got.how === 'in' ? got : null;
    return p && p.on !== from ? { how: 'in', on: p.on, box: p.box } : null;
  }
  if (alone && got.on === from) return null;
  return { how: got.how, on: got.on ?? null, box: got.box };
}
// The tabs of files that are not there any more go, with nothing left behind.
export const sweep = (s, ok) =>
  Object.entries(s.groups).reduce(
    (x, [k, g]) => g.tabs.filter(t => !ok(t.id)).reduce((y, t) => closeTab(y, k, t.id), x),
    s,
  );

/* ---------- the tools around it ---------- */
// Three places for them: beside the editor, on its other side, and under it.
export const TOOLS = ['files', 'find', 'changes', 'checks', 'terminal', 'chat'],
  DOCKS = ['main', 'far', 'low'];
const START = {
  main: { tools: ['files', 'find', 'changes', 'checks'], on: 'files', open: true, size: 248 },
  far: { tools: ['chat'], on: 'chat', open: false, size: 380 },
  low: { tools: ['terminal'], on: 'terminal', open: false, size: 220 },
};
export function docksOf(v) {
  const used = new Set(),
    out = {};
  for (const k of DOCKS) {
    const d = v?.[k],
      tools = (Array.isArray(d?.tools) ? d.tools : v ? [] : START[k].tools).filter(
        t => TOOLS.includes(t) && !used.has(t) && used.add(t),
      );
    out[k] = {
      tools,
      on: tools.includes(d?.on) ? d.on : (tools[0] ?? ''),
      open: typeof d?.open === 'boolean' ? d.open : START[k].open,
      size: Number.isFinite(d?.size) ? Math.max(k === 'low' ? 90 : 160, Math.min(900, d.size)) : START[k].size,
    };
  }
  for (const k of DOCKS)
    for (const t of START[k].tools)
      if (!used.has(t)) {
        used.add(t);
        out[k].tools.push(t);
        out[k].on ||= t;
      }
  return out; // a tool that came later, or got lost, is back where it belongs
}
export const dockOf = (d, tool) => DOCKS.find(k => d[k].tools.includes(tool));
export function moveTool(d, tool, to, at = Infinity) {
  const from = dockOf(d, tool);
  if (!from || !d[to]) return d;
  const out = { ...d, [from]: { ...d[from], tools: d[from].tools.filter(t => t !== tool) } };
  if (from !== to) {
    out[from].on = out[from].tools.includes(out[from].on) ? out[from].on : (out[from].tools[0] ?? '');
    out[from].open = out[from].open && out[from].tools.length > 0;
  }
  const l = out[to].tools,
    i = from === to && at > d[to].tools.indexOf(tool) ? at - 1 : at;
  out[to] = { ...out[to], tools: [...l.slice(0, i), tool, ...l.slice(i)], on: tool, open: true };
  return out;
}
export const showTool = (d, tool, open = true) => {
  const k = dockOf(d, tool);
  return { ...d, [k]: { ...d[k], on: open ? tool : d[k].on, open } };
};

/* ---------- two people in one file ---------- */
const linesOf = s => {
  const l = s.split('\n');
  return l;
};
// Runs of lines that differ, as [from, to, from, to] in a and b. Lines only one side has are the anchors (patience), so it stays quick in long files.
export function diffLines(a, b) {
  const out = [],
    put = (a0, a1, b0, b1) => {
      const l = out.at(-1);
      if (l && l[1] === a0 && l[3] === b0) {
        l[1] = a1;
        l[3] = b1;
      } else out.push([a0, a1, b0, b1]);
    };
  const go = (a0, a1, b0, b1) => {
    while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) {
      a0++;
      b0++;
    }
    while (a1 > a0 && b1 > b0 && a[a1 - 1] === b[b1 - 1]) {
      a1--;
      b1--;
    }
    if (a0 === a1 && b0 === b1) return;
    if (a0 === a1 || b0 === b1) return put(a0, a1, b0, b1);
    const n = new Map();
    for (let i = a0; i < a1; i++) {
      const x = n.get(a[i]);
      if (x) x.a++;
      else n.set(a[i], { a: 1, b: 0, at: i });
    }
    for (let i = b0; i < b1; i++) {
      const x = n.get(b[i]);
      if (x) {
        x.b++;
        x.to = i;
      }
    }
    const pairs = [...n.values()].filter(x => x.a === 1 && x.b === 1).sort((x, y) => x.at - y.at),
      top = [],
      back = [];
    for (const p of pairs) {
      let lo = 0,
        hi = top.length;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (top[m].to < p.to) lo = m + 1;
        else hi = m;
      }
      p.prev = top[lo - 1];
      top[lo] = p;
    }
    for (let p = top.at(-1); p; p = p.prev) back.push(p);
    if (!back.length) return put(a0, a1, b0, b1);
    let x = a0,
      y = b0;
    for (const p of back.reverse()) {
      go(x, p.at, y, p.to);
      x = p.at + 1;
      y = p.to + 1;
    }
    go(x, a1, y, b1);
  };
  go(0, a.length, 0, b.length);
  return out;
}
// Both changed the same file since `base`. If they were in different places, both changes stand. null: they touched the same lines, so someone has to choose.
export function weave(base, mine, theirs) {
  if (mine === base) return theirs;
  if (theirs === base || mine === theirs) return mine;
  const o = linesOf(base),
    a = linesOf(mine),
    b = linesOf(theirs),
    x = diffLines(o, a),
    y = diffLines(o, b),
    out = [];
  let i = 0,
    j = 0,
    at = 0;
  while (i < x.length || j < y.length) {
    const p = x[i],
      q = y[j],
      first = !q || (p && p[0] <= q[0]) ? p : q,
      other = first === p ? q : p;
    if (other && other[0] <= first[1]) return null;
    for (; at < first[0]; at++) out.push(o[at]);
    const src = first === p ? a : b;
    for (let k = first[2]; k < first[3]; k++) out.push(src[k]);
    at = first[1];
    if (first === p) i++;
    else j++;
  }
  for (; at < o.length; at++) out.push(o[at]);
  return out.join('\n');
}
