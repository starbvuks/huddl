// The tools around the editor: the files, searching in them, what changed, and what the checks said.
import { S, $, esc, ui, ib, store, menu, note, setHtml, node, face, person, loader, ago, api } from './core.js';
import { get, hub, on, marksOf, placeName, placeOf, post, Rows, cnt } from './ide-hub.js';
import { busy, feed, fileOf, latest } from './ide-live.js';
import { compare, docs, docOf } from './ide-doc.js';
import { above, cleanName, hitsIn, pattern, plant, rowsOf, sift, splitPath } from './ide-core.js';
import { typeIcon } from './filetypes.js';
import { codeState, loadCode } from './code.js';
const faces = (l, cls = '') =>
    `<span class="stBy ${cls}">${[...new Set(l)]
      .slice(0, 2)
      .map(id => {
        const s = person(id);
        return s ? face(s, 'tiny') : '';
      })
      .join('')}</span>`,
  pic = p => (on('icons') ? typeIcon(p) : '');
const soonOnce = (f, ms) => {
  // biome-ignore lint/correctness/noUnusedVariables: `||=` below reads it
  let t = 0;
  return () => {
    t ||= setTimeout(() => {
      t = 0;
      f();
    }, ms);
  };
};

/* ---------- whose folder ---------- */
export const picker = () =>
  hub.places.length < 2
    ? ''
    : `<button class="pick idePlace" data-ide="place" aria-haspopup="menu" data-tip="Whose files these are">${hub.place ? face1(placeOf(hub.place)) : ui['folder-open']}<span class="cut">${esc(placeName(placeOf(hub.place)))}</span>${ui['chevron-down']}</button>`;
const face1 = p => {
  const s = p?.by && person(p.by);
  return s ? face(s, 'tiny') : ui['git-branch'];
};
export const pickPlace = b =>
  menu(
    b,
    hub.places.map(p => ({
      label: placeName(p),
      sub: p.id ? `A copy of its own, on ${p.branch}` : 'The project itself',
      icon: p.id ? face1(p) : ui['folder-open'],
      on: p.id === hub.place,
      run: () => {
        hub.place = p.id;
        hub.draw();
        load();
        look();
      },
    })),
  );

/* ---------- the files ---------- */
const trees = new Map();
let filter = '',
  sel = '',
  edit = null,
  rows = [],
  list = null,
  dirsOf = '',
  dirs = new Set();
export const treeOf = place => trees.get(place);
export const paths = place => trees.get(place)?.files ?? [];
export async function load(place = hub.place) {
  const t = trees.get(place) ?? { stamp: '', files: null },
    id = hub.id;
  trees.set(place, t);
  if (t.busy) {
    t.again = true;
    return t.busy;
  }
  t.busy = get('tree', { place, was: t.stamp })
    .then(
      got => {
        if (got && id === hub.id) {
          Object.assign(t, got, { root: plant(got.files), why: '' });
          hub.swept?.(place);
        }
      },
      e => {
        t.why = e.message;
      },
    )
    .finally(() => {
      t.busy = null;
      if (id === hub.id && place === hub.place) drawFiles();
      if (t.again) {
        t.again = false;
        load(place);
      }
    });
  return t.busy;
}
const opened = () => {
    if (dirsOf !== hub.id) {
      dirsOf = hub.id;
      try {
        dirs = new Set(JSON.parse(store[`ide:dirs:${hub.id}`] ?? '[]'));
      } catch {
        dirs = new Set();
      }
    }
    return dirs;
  },
  keepDirs = () => {
    store[`ide:dirs:${hub.id}`] = JSON.stringify([...dirs].slice(-400));
  };
export function clearSide() {
  trees.clear();
  filter = '';
  edit = null;
  since.clear();
  checks = null;
  found = null;
  hunt?.abort();
}
export function filesTool(el) {
  if (el.firstChild) return drawFiles();
  el.innerHTML = `<div class="ideRow"><label class="find">${ui.search}<input id="ideFilter" type="search" placeholder="Filter" autocomplete="off" spellcheck="false" aria-label="Filter the files"></label>${ib('file-plus', 'New file', 'data-ide="newFile"')}${ib('folder-plus', 'New folder', 'data-ide="newDir"')}${ib('chevrons-down-up', 'Close all folders', 'data-ide="foldAll"')}</div><div class="tList" tabindex="0" role="tree" aria-label="Files"></div>`;
  list = new Rows(el.querySelector('.tList'), 26, treeRow);
  const box = list.el;
  box.addEventListener('keydown', keys);
  box.addEventListener('click', e => {
    const r = rowAt(e);
    if (!r) return;
    pickRow(r);
    if (r.dir) flip(r);
    else hub.open(r.path, { place: hub.place, peek: true });
  });
  box.addEventListener('dblclick', e => {
    const r = rowAt(e);
    if (r && !r.dir) hub.open(r.path, { place: hub.place });
  });
  box.addEventListener('focus', () => list.paint('all'));
  box.addEventListener('blur', () => list.paint('all'));
  box.addEventListener('contextmenu', e => {
    e.preventDefault();
    e.stopPropagation();
    const r = rowAt(e);
    if (r) pickRow(r);
    more(hub.spot(e), r);
  });
  el.querySelector('input').addEventListener('input', e => {
    filter = e.target.value;
    list.el.scrollTop = 0;
    drawFiles();
  });
  el.querySelector('input').addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      box.focus();
      pickRow(rows.find(r => !r.dir) ?? rows[0]);
    }
    if (e.key === 'Enter') {
      const r = rows.find(r => !r.dir);
      if (r) hub.open(r.path, { place: hub.place });
    }
    if (e.key === 'Escape' && filter) {
      e.stopPropagation();
      filter = e.target.value = '';
      drawFiles();
    }
  });
  drawFiles();
}
const rowAt = e => {
    const r = e.target.closest('.tRow');
    return r && rows[+r.dataset.i];
  },
  pickRow = r => {
    if (!r) return;
    sel = r.path;
    list.paint('all');
  },
  flip = (r, to = !r.open) => {
    opened();
    to ? dirs.add(r.path) : dirs.delete(r.path);
    keepDirs();
    drawFiles();
  };
let hot = new Map(),
  warm = new Map(),
  changedIn = new Set(),
  front = '';
export function drawFiles() {
  if (!list?.el.isConnected) return;
  const t = trees.get(hub.place);
  if (!t?.files) {
    list.el.classList.add('coming');
    if (t?.why) {
      list.el.classList.remove('coming');
      setHtml(list.inner, `<p class="quiet pad">${esc(t.why)}</p>`);
    } else setHtml(list.inner, loader());
    if (!t) load();
    return;
  }
  if (list.inner._html) {
    list.inner._html = '';
    list.html = '';
    list.el.classList.remove('coming');
  }
  if (filter.trim()) {
    if (t.sifted !== filter || t.siftedOf !== t.stamp) {
      t.sifted = filter;
      t.siftedOf = t.stamp;
      t.some = plant(sift(t.files, filter));
    }
    rows = rowsOf(t.some, new Set(), true);
  } else rows = rowsOf(t.root, opened());
  if (edit) {
    const at = edit.path
      ? rows.findIndex(r => r.path === edit.path)
      : edit.dir
        ? rows.findIndex(r => r.path === edit.dir) + 1
        : 0;
    edit.at = Math.max(0, at);
    if (!edit.path) rows.splice(edit.at, 0, { blank: true, deep: edit.deep });
  }
  // Who is where, and what differs from the last commit. A closed folder says it for what is in it.
  hot = new Map();
  warm = marksOf(hub.place);
  changedIn = new Set();
  for (const p of warm.keys()) for (const a of above(p)) changedIn.add(a);
  for (const p of feed.people)
    if (busy(p.id)) {
      const f = latest(p.id),
        at = f && fileOf(f);
      if (at && at.place === hub.place)
        for (const x of [at.path, ...above(at.path)]) hot.set(x, [...(hot.get(x) ?? []), p.id]);
    }
  const d = hub.front?.();
  front = d && d.place === hub.place ? d.path : '';
  list.set(rows.length);
  if (!rows.length)
    setHtml(list.inner, `<p class="quiet pad">${filter ? 'No file by that name.' : 'This folder is empty.'}</p>`);
  placeEdit();
}
function treeRow(i, y) {
  const r = rows[i];
  if (r.blank) return '';
  const m = warm.get(r.path),
    who_ = hot.get(r.path),
    here = !r.dir && r.path === front,
    d = !r.dir && docOf(hub.place, r.path),
    kind = m?.kind ?? '';
  return `<div class="tRow${r.dir ? ' dir' : ''}${here ? ' on' : ''}${r.path === sel && document.activeElement === list.el ? ' sel' : ''}${kind ? ` k${kind}` : ''}" role="treeitem" ${r.dir ? `aria-expanded="${r.open}"` : ''} data-i="${i}" style="top:${y}px;--d:${r.deep}"${r.path.length > 30 ? ` data-tip="${esc(r.path)}"` : ''}>${r.dir ? ui['chevron-right'] : pic(r.path)}<span class="cut">${esc(r.name)}</span>${who_ && (!r.dir || !r.open) ? faces(who_) : ''}${d?.dirty ? '<i class="unsaved" aria-label="Not saved"></i>' : ''}${kind && !r.dir ? `<em aria-label="${{ A: 'New', D: 'Deleted' }[kind] ?? 'Changed'}">${{ A: 'N', R: 'R' }[kind] ?? 'M'}</em>` : r.dir && !r.open && changedIn.has(r.path) ? '<i class="tDot"></i>' : ''}</div>`;
}
function keys(e) {
  const i = rows.findIndex(r => r.path === sel),
    r = rows[i],
    go = n => {
      const x = rows[Math.max(0, Math.min(rows.length - 1, n))];
      if (x) {
        sel = x.path;
        list.show(rows.indexOf(x));
        list.paint('all');
      }
    };
  if (e.metaKey || (e.ctrlKey && !['Home', 'End'].includes(e.key))) return;
  const f = {
    ArrowDown: () => go(i + 1),
    ArrowUp: () => (i <= 0 ? $('ideFilter').focus() : go(i - 1)),
    Home: () => go(0),
    End: () => go(rows.length - 1),
    PageDown: () => go(i + 15),
    PageUp: () => go(i - 15),
    ArrowRight: () => r?.dir && (r.open ? go(i + 1) : flip(r, true)),
    ArrowLeft: () =>
      r?.dir && r.open ? flip(r, false) : go(rows.findLastIndex((x, k) => k < i && x.deep < (r?.deep ?? 0))),
    Enter: () => r && (r.dir ? flip(r) : hub.open(r.path, { place: hub.place })),
    ' ': () => r && !r.dir && hub.open(r.path, { place: hub.place, peek: true, stay: true }),
    F2: () => r && rename(r),
    Delete: () => r && drop(r),
    Backspace: () => r && drop(r),
  }[e.key];
  if (f) {
    e.preventDefault();
    f();
  }
}
const goTo = p => {
  for (const a of above(p)) opened().add(a);
  keepDirs();
  sel = p;
  filter = '';
  const i = $('ideFilter');
  if (i) i.value = '';
  drawFiles();
  const n = rows.findIndex(r => r.path === p);
  if (n >= 0) list.middle(n);
};
let shownFor = '';
export function reveal(place, p, force) {
  if (!list || !trees.get(place)?.files) return;
  const k = `${place}:${p}`;
  if ((k === shownFor && !force) || (filter && !force)) return;
  if (place !== hub.place) {
    if (!force) return;
    hub.place = place;
    hub.draw();
  }
  shownFor = k;
  goTo(p);
}
// New, another name, away: right where it happens in the list.
const nearDir = () => {
  const r = rows.find(r => r.path === sel);
  return !r ? '' : r.dir ? r.path : splitPath(r.path)[1];
};
export function make(kind, dir = nearDir(), first = false) {
  filter = '';
  if ($('ideFilter')) $('ideFilter').value = '';
  if (dir) for (const a of [...above(dir), dir]) opened().add(a);
  drawFiles();
  edit = { kind, dir, first, path: '', value: '', deep: (rows.find(r => r.path === dir)?.deep ?? -1) + 1 };
  drawFiles();
}
export const rename = r => {
  edit = {
    kind: 'name',
    dir: splitPath(r.path)[1],
    path: r.path,
    value: splitPath(r.path)[0],
    deep: r.deep,
    isDir: r.dir,
  };
  drawFiles();
};
function placeEdit() {
  let f = list.el.querySelector('.tEdit');
  if (!edit) return f?.remove();
  if (!f) {
    f = node(
      `<form class="tEdit"><input class="field" autocomplete="off" spellcheck="false" aria-label="Name" placeholder="${edit.first ? `First file in ${esc(splitPath(edit.dir)[0])}` : edit.kind === 'dir' ? 'Name of the folder' : 'Name of the file'}"></form>`,
    );
    list.el.append(f);
    const i = f.firstChild;
    i.value = edit.value;
    requestAnimationFrame(() => {
      i.focus();
      const dot = edit?.value.lastIndexOf('.');
      i.setSelectionRange(0, dot > 0 && !edit.isDir ? dot : i.value.length);
    });
    list.show(edit.at);
    const end = () => {
      if (!edit) return;
      edit = null;
      f.remove();
      drawFiles();
    };
    i.onkeydown = e => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        end();
        list.el.focus();
      }
    };
    i.onblur = () => (i.value.trim() && i.value !== edit?.value ? f.requestSubmit() : end());
    f.onsubmit = async e => {
      e.preventDefault();
      const x = edit,
        name = cleanName(i.value);
      if (!x || x.done) return;
      if (!name) return note('That name does not work.');
      x.done = true;
      edit = null;
      f.remove();
      await named(x, x.dir ? `${x.dir}/${name}` : name);
    };
  }
  Object.assign(f.style, { top: `${edit.at * 26}px`, '--d': edit.deep });
}
async function named(x, to) {
  const place = hub.place;
  try {
    if (x.kind === 'name') {
      if (to !== x.path) {
        await post({ do: 'rename', place, path: x.path, to });
        hub.renamed(place, x.path, to, x.isDir);
      }
    } else if (x.kind === 'dir') return make('file', to, true);
    else {
      if (paths(place).includes(to)) {
        hub.open(to, { place });
        return drawFiles();
      }
      await post({ do: 'write', place, path: to, text: '', was: '', crlf: false });
      hub.open(to, { place });
    }
    sel = to;
    await load(place);
    goTo(to);
  } catch (e) {
    note(e.message);
    drawFiles();
  }
}
export function drop(r, at) {
  const place = hub.place,
    inn = r.dir ? paths(place).filter(p => p.startsWith(`${r.path}/`)).length : 0,
    el = at ?? list.el.querySelector(`[data-i="${rows.indexOf(r)}"]`) ?? list.el;
  menu(el, [
    { head: `Delete ${splitPath(r.path)[0]}${inn ? ` and the ${inn} ${inn === 1 ? 'file' : 'files'} in it` : ''}?` },
    {
      label: 'Delete',
      sub: 'Kept aside for a week, so you can take it back',
      icon: ui['trash-2'],
      bad: true,
      run: async () => {
        try {
          const { id } = await post({ do: 'remove', place, path: r.path });
          hub.removed(place, r.path, r.dir);
          await load(place);
          note(`${splitPath(r.path)[0]} is deleted`, {
            label: 'Undo',
            run: () =>
              post({ do: 'restore', place, id }).then(
                () => load(place),
                e => note(e.message),
              ),
          });
        } catch (e) {
          note(e.message);
        }
      },
    },
    { label: 'Keep it', icon: ui.x, run: () => {} },
  ]);
}
function more(at, r) {
  const p = r?.path ?? '',
    dir = r?.dir ? p : splitPath(p)[1],
    full = `${placeOf(hub.place)?.dir}/${p}`;
  menu(at, [
    ...(r && !r.dir
      ? [
          { label: 'Open', icon: ui['file-text'], run: () => hub.open(p, { place: hub.place }) },
          { label: 'Open beside', icon: ui['columns-2'], run: () => hub.open(p, { place: hub.place, beside: true }) },
          ...(warm.has(p)
            ? [{ label: 'Show what changed', icon: ui['file-diff'], run: () => changeAt(hub.place, p, 'base') }]
            : []),
          '-',
        ]
      : []),
    { label: 'New file', icon: ui['file-plus'], run: () => make('file', dir) },
    { label: 'New folder', icon: ui['folder-plus'], run: () => make('dir', dir) },
    ...(r
      ? [
          { label: 'Rename', icon: ui.pencil, key: 'F2', run: () => rename(r) },
          ...(r.dir
            ? [{ label: 'Search in this folder', icon: ui.search, run: () => search({ where: p }) }]
            : [{ label: 'Ask about this file', icon: ui['messages-square'], run: () => hub.askFile(hub.place, p) }]),
          {
            label: 'Copy the path',
            icon: ui.copy,
            run: () => navigator.clipboard.writeText(p).then(() => note('Copied')),
          },
          {
            label: 'Copy the full path',
            icon: ui.copy,
            run: () => navigator.clipboard.writeText(full).then(() => note('Copied')),
          },
          '-',
          { label: 'Delete', icon: ui['trash-2'], bad: true, run: () => drop(r) },
        ]
      : []),
  ]);
}

/* ---------- searching ---------- */
const Q = { q: '', exact: false, word: false, re: false, where: '' };
let found = null,
  hunt = null,
  huntDue = 0,
  hits = [],
  at = -1,
  foundRows = null,
  folded = new Set();
export function findTool(el) {
  if (el.firstChild) return drawFound();
  const flick = (k, t, tip) =>
    `<button type="button" class="cmFlick" data-q="${k}" aria-pressed="${Q[k]}" data-tip="${tip}" aria-label="${tip}">${t}</button>`;
  el.innerHTML = `<div class="ideHunt"><label class="cmField"><input id="ideFind" placeholder="Search in all files" autocomplete="off" spellcheck="false" aria-label="Search in all files">${flick('exact', 'Aa', 'Capitals matter')}${flick('word', 'ab', 'Whole words')}${flick('re', '.*', 'As a pattern')}</label><label class="cmField"><input id="ideWhere" placeholder="Only in, like src or *.ts, !test" autocomplete="off" spellcheck="false" aria-label="Only in these files"></label></div><div class="fSum" role="status"></div><div class="fList" tabindex="0" role="list" aria-label="What was found"></div>`;
  const say = el.querySelector('#ideFind'),
    where = el.querySelector('#ideWhere');
  say.value = Q.q;
  where.value = Q.where;
  const go = now => {
    Q.q = say.value;
    Q.where = where.value;
    clearTimeout(huntDue);
    huntDue = setTimeout(look4, now ? 0 : 220);
  };
  say.oninput = where.oninput = () => go();
  el.querySelectorAll('[data-q]').forEach(b => {
    b.onclick = () => {
      Q[b.dataset.q] = !Q[b.dataset.q];
      b.setAttribute('aria-pressed', Q[b.dataset.q]);
      go(true);
    };
  });
  el.querySelector('.ideHunt').onkeydown = e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (found && found.q === JSON.stringify(Q)) stepHit(e.shiftKey ? -1 : 1, true);
      else go(true);
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      foundRows.el.focus();
      if (at < 0) stepHit(1, true);
    }
  };
  foundRows = new Rows(el.querySelector('.fList'), 24, foundRow);
  foundRows.el.onclick = e => {
    const r = e.target.closest('.fRow'),
      x = r && hits[+r.dataset.i];
    if (!x) return;
    if (x.file) {
      folded.has(x.path) ? folded.delete(x.path) : folded.add(x.path);
      return lay();
    }
    at = +r.dataset.i;
    openHit(true);
  };
  foundRows.el.ondblclick = () => openHit(false);
  foundRows.el.onkeydown = e => {
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      stepHit(e.key === 'ArrowDown' ? 1 : -1, true);
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      openHit(false);
    }
  };
  drawFound();
}
export function search(o = {}) {
  Object.assign(Q, o);
  hub.show('find');
  const i = $('ideFind'),
    w = $('ideWhere');
  if (!i) return;
  if (o.q !== undefined) i.value = o.q;
  if (o.where !== undefined) w.value = o.where;
  i.focus();
  i.select();
  if (Q.q) look4();
}
async function look4() {
  hunt?.abort();
  if (!Q.q.trim()) {
    found = null;
    return lay();
  }
  const c = new AbortController();
  hunt = c;
  const key = JSON.stringify(Q),
    t = setTimeout(() => $('studio').querySelector('.fSum')?.classList.add('busy'), 150);
  let got;
  try {
    const r = await fetch(
      `/api/threads/${hub.id}/ide/search?${new URLSearchParams({ place: hub.place, q: Q.q, where: Q.where, ...(Q.exact ? { exact: 1 } : {}), ...(Q.word ? { word: 1 } : {}), ...(Q.re ? { re: 1 } : {}) })}`,
      { signal: c.signal },
    );
    if (!r.ok) throw new Error(await r.text());
    got = await r.json();
  } catch (e) {
    if (e.name === 'AbortError') return clearTimeout(t);
    got = { files: [], n: 0, why: e.message };
  }
  clearTimeout(t);
  $('studio').querySelector('.fSum')?.classList.remove('busy');
  if (hunt !== c) return;
  found = { ...got, q: key, place: hub.place, rx: pattern(Q) };
  at = -1;
  folded.clear();
  foundRows.el.scrollTop = 0;
  lay();
}
const lay = () => {
  hits = [];
  for (const f of found?.files ?? []) {
    hits.push({ file: true, path: f.path, n: f.lines.length, i: hits.length });
    if (!folded.has(f.path)) for (const [line, text] of f.lines) hits.push({ path: f.path, line, text });
  }
  drawFound();
};
export function drawFound() {
  if (!foundRows?.el.isConnected) return;
  const f = found;
  setHtml(
    foundRows.el.previousElementSibling,
    !f
      ? ''
      : f.why
        ? esc(f.why)
        : f.n
          ? `${f.more ? 'The first ' : ''}${f.n.toLocaleString()} in ${f.files.length.toLocaleString()} ${f.files.length === 1 ? 'file' : 'files'}`
          : 'Nothing found.',
  );
  foundRows.set(hits.length);
}
function foundRow(i, y) {
  const x = hits[i],
    on = i === at ? ' on' : '';
  if (x.file) {
    const [n, d] = splitPath(x.path);
    return `<div class="fRow file" role="listitem" data-i="${i}" style="top:${y}px" aria-expanded="${!folded.has(x.path)}" data-tip="${esc(x.path)}">${ui['chevron-right']}${pic(x.path)}<span class="cut">${esc(n)}<small>${esc(d)}</small></span><em>${x.n}</em></div>`;
  }
  const l = hitsIn(x.text, found.rx, 8),
    lead = x.text.match(/^\s*/)[0].length,
    a = l[0] ? Math.max(lead, l[0][0] - 14) : lead;
  let h = a > lead ? '…' : '',
    p = a;
  for (const [s, e] of l) {
    if (s < p) continue;
    h += `${esc(x.text.slice(p, s))}<mark>${esc(x.text.slice(s, e))}</mark>`;
    p = e;
  }
  h += esc(x.text.slice(p, p + 160));
  return `<div class="fRow${on}" role="listitem" data-i="${i}" style="top:${y}px"><i>${x.line}</i><code class="cut">${h}</code></div>`;
}
function openHit(stay) {
  const x = hits[at];
  if (!x || x.file) return;
  const h = hitsIn(x.text, found.rx, 1)[0];
  foundRows.paint('all');
  foundRows.show(at);
  hub.open(x.path, {
    place: found.place,
    line: x.line,
    col: (h?.[0] ?? 0) + 1,
    len: h ? h[1] - h[0] : 0,
    peek: stay,
    stay,
  });
}
export function stepHit(d, stay) {
  if (!hits.some(h => !h.file)) return found ? null : search();
  let i = at;
  for (let k = 0; k < hits.length; k++) {
    i = (i + d + hits.length) % hits.length;
    if (!hits[i].file) break;
  }
  at = i;
  openHit(stay === true);
}

/* ---------- what changed ---------- */
const since = new Map();
let words = '',
  out = new Set(),
  sending = false;
export async function look(place = hub.place) {
  if (!on('looked') || !hub.id) return;
  const id = hub.id;
  try {
    let s = await get('since', { place });
    if (!s.at) {
      await post({ do: 'look', place });
      s = { at: new Date().toISOString(), files: [] };
    }
    if (id === hub.id) {
      since.set(place, s);
      hub.soon();
    }
  } catch {
    /* a folder without Git has no such thing */
  }
}
const byUser = (place, p) => {
  const dir = placeOf(place)?.dir,
    f = feed.files.get(`${dir}/${p}`);
  return f?.by[0] === 'user';
};
export const fresh = (place = hub.place) => (since.get(place)?.files ?? []).filter(f => !byUser(place, f.path));
export const seen = async (place = hub.place) => {
  try {
    const { at } = await post({ do: 'look', place });
    since.set(place, { at, files: [] });
    hub.soon();
    drawChanges();
  } catch (e) {
    note(e.message);
  }
};
// Leaving with nothing left to look at means it was looked at.
export const leaveLook = () => {
  if (!on('looked')) return;
  const id = hub.id;
  for (const [place, s] of since)
    if (!fresh(place).length && s.at) api(`threads/${id}/ide`, { do: 'look', place }).catch(() => {});
};
export const lookSoon = soonOnce(() => look(), 1200),
  loadSoon = soonOnce(() => load(), 500),
  codeSoon = soonOnce(() => loadCode(), 700);
// The marks in the tree and on the tabs come from the same look at Git as the Code tab.
export function marks() {
  const { code } = codeState();
  if (!code) return;
  hub.changed.set('', new Map((code.files ?? []).map(f => [f.path, f])));
  for (const c of code.copies ?? []) hub.changed.set(c.id, new Map((c.files ?? []).map(f => [f.path, f])));
}
export const filesOf = () => {
  const { code } = codeState();
  return (hub.place ? code?.copies?.find(c => c.id === hub.place)?.files : code?.files) ?? [];
};
export async function changeAt(place, p, kind) {
  const was = marksOf(place).get(p);
  if (was?.kind === 'D') return note('That file is deleted.');
  const d = hub.open(p, { place, peek: true });
  await d?.coming;
  if (docs.has(d?.k)) compare(d, { kind, hop: true });
}
const box = () => $('studio').querySelector('[data-tool=changes]');
export function changesTool(el) {
  if (!el.firstChild) {
    el.innerHTML =
      '<div class="cScroll scroll"></div><form class="cSay" hidden><textarea class="field" rows="1" maxlength="2000" placeholder="What changed?" aria-label="What changed"></textarea><button class="btn main"></button></form>';
    const f = el.querySelector('form'),
      t = f.firstChild;
    t.oninput = () => {
      words = t.value;
    };
    t.onkeydown = e => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        f.requestSubmit();
      }
    };
    f.onsubmit = commit;
  }
  if (!codeState().code) loadCode();
  drawChanges();
}
const chRow = (f, kind) => {
  const [n, d] = splitPath(f.path),
    skip = kind === 'base' && out.has(f.path);
  return `<div class="cRow${skip ? ' out' : ''}">${kind === 'base' && !hub.place ? `<button class="cTick" role="checkbox" aria-checked="${!skip}" aria-label="Include ${esc(f.path)}" data-ide="include" data-p="${esc(f.path)}">${skip ? '' : ui.check}</button>` : ''}<button class="grow" data-ide="change" data-p="${esc(f.path)}" data-kind="${kind}" data-tip="${esc(f.path)}">${pic(f.path)}<span class="cut k${f.kind}">${esc(n)}<small>${esc(d)}</small></span>${f.add === null ? '' : cnt(f.add, f.del)}</button></div>`;
};
export function drawChanges() {
  const el = box();
  if (!el?.firstChild || el.hidden) return;
  const { code: c } = codeState(),
    top = el.firstChild,
    f = el.children[1];
  if (!c) return setHtml(top, loader());
  if (!c.repo) {
    f.hidden = true;
    return setHtml(top, '<p class="quiet pad">This folder does not use Git, so there is nothing to compare.</p>');
  }
  const l = filesOf(),
    nu = on('looked') ? fresh() : [],
    s = since.get(hub.place),
    mine = !hub.place;
  for (const p of out) if (!l.some(f => f.path === p)) out.delete(p);
  const n = l.length - out.size,
    sum = l.reduce((a, f) => [a[0] + (f.add ?? 0), a[1] + (f.del ?? 0)], [0, 0]);
  setHtml(
    top,
    `${
      nu.length
        ? `<section class="cNew"><header>Since you looked<small>${s?.at ? (ago(s.at) === 'now' ? 'just now' : `${ago(s.at)} ago`) : ''}</small><span class="grow"></span><button class="btn sm" data-ide="seen" data-tip="Starts counting from here">Got it</button></header>${nu
            .slice(0, 60)
            .map(f => chRow(f, 'looked'))
            .join('')}${nu.length > 60 ? `<p class="hint pad">And ${nu.length - 60} more</p>` : ''}</section>`
        : ''
    }<section><header>${l.length ? 'Not committed' : 'Everything is committed'}${l.length ? `<span class="n">${l.length + (mine ? (c.more ?? 0) : 0)}</span><span class="grow"></span>${cnt(...sum)}` : ''}</header>${l.map(f => chRow(f, 'base')).join('')}${mine && c.more ? `<p class="hint pad">And ${c.more} more</p>` : ''}</section>${
      mine && c.commits?.length
        ? `<section class="cLog"><header>Commits</header>${c.commits
            .slice(0, 12)
            .map(
              x =>
                `<button class="cRow" data-do="review" data-hash="${x.hash}" data-tip="${esc(x.subject)}"><span class="cut">${esc(x.subject)}</span><time>${ago(x.at)}</time></button>`,
            )
            .join('')}</section>`
        : ''
    }`,
  );
  f.hidden = !mine || !l.length;
  const t = f.firstChild,
    b = f.children[1];
  if (t.value !== words) t.value = words;
  b.disabled = !n || sending;
  const say = sending ? 'Saving' : out.size ? `Commit ${n}` : 'Commit';
  if (b.textContent !== say) b.textContent = say;
}
async function commit(e) {
  e.preventDefault();
  if (!words.trim()) return box().querySelector('textarea').focus();
  const l = filesOf().filter(f => !out.has(f.path));
  if (!l.length || sending) return;
  sending = true;
  drawChanges();
  try {
    const { hash } = await api(`threads/${S.cur.id}/code`, {
      do: 'commit',
      message: words.trim(),
      files: l.flatMap(f => (f.from ? [f.path, f.from] : [f.path])),
    });
    words = '';
    out.clear();
    note(`Committed as ${hash}`);
  } catch (x) {
    note(x.message);
  }
  sending = false;
  await loadCode();
  drawChanges();
}

/* ---------- checks and problems ---------- */
let checks = null;
export const checksNow = () => checks ?? [];
export async function loadChecks() {
  const id = hub.id;
  try {
    const l = await get('checks');
    if (id !== hub.id) return;
    checks = l;
  } catch {
    checks ??= [];
  }
  for (const d of docs.values()) tellDoc(d);
  drawChecks();
  hub.soon();
}
export function tellDoc(d) {
  const l = checksNow()
    .filter(c => c.place === d.place && !c.ok)
    .flatMap(c => c.problems.filter(p => p.path === d.path));
  if (JSON.stringify(l) === JSON.stringify(d.problems)) return;
  d.problems = l;
  for (const s of d.sheets.values()) s.say(l);
}
export const badCount = () =>
  checksNow()
    .filter(c => !c.ok)
    .reduce((n, c) => n + Math.max(1, c.problems.length), 0);
// Somebody changed one of these files after the check ran, so what it says may be over.
const stale = (c, p) => {
  const dir = placeOf(c.place)?.dir,
    f = feed.files.get(`${dir}/${p.path}`);
  return !!f && f.at > +new Date(c.at);
};
export function drawChecks() {
  const el = $('studio').querySelector('[data-tool=checks]');
  if (!el || el.hidden) return;
  if (!checks) return setHtml(el, loader());
  const say = c =>
    c.ok
      ? c.pass === null
        ? 'Passed'
        : `${c.pass} passed`
      : c.fail
        ? `${c.fail} of ${c.fail + (c.pass ?? 0)} failed`
        : c.problems.length
          ? `${c.problems.length} ${c.problems.length === 1 ? 'problem' : 'problems'}`
          : 'Failed';
  setHtml(
    el,
    checks.length
      ? `<div class="scroll kScroll">${checks
          .map(c => {
            const s = person(c.by),
              p = placeOf(c.place);
            return `<section class="kOne"><header class="${c.ok ? 'ok' : 'bad'}">${ui[c.ok ? 'circle-check' : 'circle-alert']}<span class="cut grow" data-tip="${esc(c.title)}">${esc(c.title)}</span><b>${say(c)}</b></header><p>${s ? face(s, 'tiny') : ''}${esc(c.name ?? 'Someone')}${p?.id ? `, in ${esc(p.title || 'a copy')}` : ''}, ${ago(c.at) === 'now' ? 'just now' : `${ago(c.at)} ago`}</p>${
              c.ok
                ? ''
                : c.problems
                    .slice(0, 80)
                    .map(
                      x =>
                        `<button class="kRow ${x.level === 'warning' ? 'warn' : ''}${stale(c, x) ? ' old' : ''}" data-ide="problem" data-place="${esc(c.place)}" data-p="${esc(x.path)}" data-line="${x.line}" data-col="${x.col || 1}" data-tip="${esc(x.text)}"><span class="cut2">${esc(x.text)}</span><small class="cut">${esc(splitPath(x.path)[0])}:${x.line}${stale(c, x) ? ' · changed since' : ''}</small></button>`,
                    )
                    .join('')
            }</section>`;
          })
          .join('')}</div>`
      : '<p class="quiet pad">No checks ran yet. When someone runs the tests, a build or a linter, what it says stands here.</p>',
  );
}
export const SIDE = {
  newFile: () => make('file'),
  newDir: () => make('dir'),
  foldAll: () => {
    dirs.clear();
    keepDirs();
    drawFiles();
  },
  place: pickPlace,
  seen: () => seen(),
  include: b => {
    const p = b.dataset.p;
    out.has(p) ? out.delete(p) : out.add(p);
    drawChanges();
  },
  change: b => changeAt(hub.place, b.dataset.p, b.dataset.kind),
  problem: b =>
    hub.open(b.dataset.p, { place: b.dataset.place, line: +b.dataset.line, col: +b.dataset.col, peek: true }),
};
