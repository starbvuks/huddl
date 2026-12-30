// The files the user has open: reading, typing, saving, and what happens when somebody else changes the same one.
// Nobody's work is written over: changes in other places of a file go together by themselves, and where both changed the same lines the user is asked.
import { esc, ui, ib, store, menu, note, setHtml, loader } from './core.js';
import { get, hub, on, opt, placeOf, post, who } from './ide-hub.js';
import { feed, inside, keyOf } from './ide-live.js';
import { splitPath, weave } from './ide-core.js';
import { isPicture } from './filetypes.js';

export const docs = new Map(),
  key = (place, path) => `${place}:${path}`,
  docOf = (place, path) => docs.get(key(place, path));
export const LOOK = () => ({
  wrap: on('wrap'),
  tab: opt('tab'),
  map: on('map'),
  lines: on('lines'),
  fold: on('fold'),
  guides: on('guides'),
  brackets: on('brackets'),
  hints: on('hints'),
});
// What was typed and not saved survives a reload, or the app closing. Files that hold secrets are not kept.
const slot = d => `draft:file:${d.id}:${d.place ? `${d.place}:` : ''}${d.path}`;
export function keep(d) {
  clearTimeout(d.due);
  const t = d.dirty && !d.secret ? textOf(d) : null;
  if (t !== null && t.length < 400_000)
    try {
      store[slot(d)] = JSON.stringify({ d: t, was: d.hash });
    } catch {}
  else store.removeItem(slot(d));
}
export const textOf = d => {
  const s = d.sheets.values().next().value;
  return s ? s.text : d.now;
};

/* ---------- opening ---------- */
export function open(place, path, { fresh = false, sure = false } = {}) {
  const k = key(place, path);
  let d = docs.get(k);
  if (d && !(sure && d.state === 'secret')) return d;
  d ??= { k, id: hub.id, place, path, sheets: new Map(), boxes: new Set(), compare: null, problems: [] };
  docs.set(k, d);
  d.state = 'loading';
  if (isPicture(path) && !fresh) {
    d.state = 'picture';
    d.v = Date.now();
    return d;
  }
  if (fresh) return begin(d, { text: '', hash: '', base: '', crlf: false }, true);
  d.coming = get('file', { place, p: path, ...(sure ? { sure: 1 } : {}) })
    .then(
      got => {
        if (docs.get(k) !== d) return;
        if (got.secret) {
          d.state = 'secret';
          return;
        }
        d.secret = sure;
        begin(d, got);
      },
      e => {
        d.state = 'error';
        d.why = e.message;
      },
    )
    .finally(() => {
      d.coming = null;
      paint(d);
      hub.soon();
    });
  return d;
}
function begin(d, got, fresh) {
  Object.assign(d, {
    state: 'text',
    saved: got.text,
    now: got.text,
    hash: got.hash,
    base: got.base,
    crlf: got.crlf,
    dirty: !!fresh,
    other: false,
    gone: false,
    newer: null,
  });
  if (d.secret) return d;
  const kept = store[slot(d)];
  if (kept)
    try {
      const x = JSON.parse(kept);
      if (x.d !== d.saved) {
        d.now = x.d;
        d.dirty = true;
        if (x.was !== d.hash) {
          d.other = true;
          d.newer = got;
          d.hash = x.was;
        }
      }
    } catch {}
  return d;
}
// Every pane shows it with an editor of its own, over the same words.
export function sheetIn(d, group) {
  let s = d.sheets.get(group);
  if (s || d.state !== 'text' || !hub.kit) return s;
  hub.kit.Sheet.icons = ui;
  s = new hub.kit.Sheet({
    path: d.path,
    text: textOf(d),
    base: d.base,
    look: LOOK(),
    on: {
      change: c => typed(d, s, c),
      save: () => save(d),
      picked: x => hub.ask(x && { ...x, path: d.path, place: d.place, sheet: s }),
      moved: at => hub.at?.(d, at),
      ask: x => hub.ask({ ...x, path: d.path, place: d.place, now: true }),
      line: () => hub.quick(':'),
      bar: () => compare(d, d.compare ? null : {}),
      take: x => take(d, x),
    },
  });
  d.sheets.set(group, s);
  if (d.saved === textOf(d)) d.clean = s.st.doc;
  if (d.problems.length) s.say(d.problems);
  if (d.compare) s.compare(d.compare.mode, d.compare.text, takes(d));
  return s;
}
export const moveSheet = (d, from, to) => {
  const s = d.sheets.get(from);
  if (!s) return;
  d.sheets.delete(from);
  if (d.sheets.has(to)) s.end();
  else d.sheets.set(to, s);
};
export function dropSheet(d, group) {
  const s = d.sheets.get(group);
  if (!s) return;
  d.now = s.text;
  s.end();
  d.sheets.delete(group);
}
export function shut(d) {
  clearTimeout(d.due);
  clearTimeout(d.auto);
  for (const g of [...d.sheets.keys()]) dropSheet(d, g);
  docs.delete(d.k);
  store.removeItem(slot(d));
}
export function closeAll() {
  for (const d of docs.values()) {
    keep(d);
    for (const s of d.sheets.values()) s.end();
  }
  docs.clear();
}
export const dressAll = () => {
  const l = LOOK();
  for (const d of docs.values()) for (const s of d.sheets.values()) s.dress(l);
};

/* ---------- typing and saving ---------- */
function typed(d, s, changes) {
  for (const o of d.sheets.values()) if (o !== s) o.sync(changes);
  const was = d.dirty;
  d.dirty = !(d.clean && s.st.doc.eq(d.clean));
  if (d.dirty && !d.clean) d.dirty = s.text !== d.saved || !d.hash;
  clearTimeout(d.due);
  d.due = setTimeout(() => keep(d), 500);
  if (was !== d.dirty) hub.soon(true);
  hub.pin?.(d);
  clearTimeout(d.auto);
  if (opt('save') === 'pause' && !d.secret) d.auto = setTimeout(() => save(d, true), 1200);
}
const neat = d => {
  const s = d.sheets.values().next().value;
  if (!s || !on('trim') || /\.(md|mdx|markdown)$/i.test(d.path)) return;
  const t = s.text,
    l = t.replace(/[ \t]+$/gm, '').replace(/\n*$/, '\n');
  if (l !== t && t.trim()) s.edit(l);
};
export async function save(d, quiet = false) {
  if (d?.state !== 'text' || d.saving || !d.dirty || (d.other && quiet)) return !d?.dirty;
  if (d.other) {
    note('Choose first whose version stays.');
    return false;
  }
  if (!quiet) neat(d);
  d.saving = true;
  hub.soon(true);
  const s = d.sheets.values().next().value,
    doc = s?.st.doc,
    text = textOf(d),
    fresh = !d.hash;
  let ok = false;
  try {
    const { hash } = await post({ do: 'write', place: d.place, path: d.path, text, was: d.hash, crlf: d.crlf });
    d.hash = hash;
    d.saved = text;
    d.clean = doc;
    d.gone = false;
    d.dirty = textOf(d) !== text;
    keep(d);
    ok = true;
    if (fresh) hub.moved?.(d.place);
  } catch (e) {
    d.saving = false;
    if (/meanwhile/.test(e.message)) {
      await refresh(d);
      if (!d.other && d.dirty && !d.again) {
        d.again = true;
        ok = await save(d, quiet);
        d.again = false;
      }
    } else if (!quiet) note(e.message);
  }
  d.saving = false;
  paint(d);
  hub.soon(true);
  return ok;
}
export const unsaved = () => [...docs.values()].filter(d => d.dirty);
export const leaving = d => {
  if (opt('save') === 'leave' && d?.dirty && !d.secret) save(d, true);
};

/* ---------- when somebody else changes it ---------- */
export async function refresh(d) {
  if (d.state === 'picture') {
    d.v = Date.now();
    return paint(d);
  }
  if (d.state === 'error') {
    docs.delete(d.k);
    const n = open(d.place, d.path);
    n.boxes = d.boxes;
    await n.coming;
    return paint(n);
  }
  if (d.state !== 'text' || !d.hash) return;
  if (d.looking) {
    d.twice = true;
    return;
  }
  d.looking = true;
  try {
    const got = await get('file', {
      place: d.place,
      p: d.path,
      was: d.other ? (d.newer?.hash ?? '') : d.hash,
      ...(d.secret ? { sure: 1 } : {}),
    });
    if (got && docs.get(d.k) === d && !d.saving && got.hash !== d.hash) {
      const by = by_(d),
        text = textOf(d);
      if (d.gone) d.gone = false;
      if (!d.dirty) take_(d, got, by);
      else {
        const both = weave(d.saved, text, got.text);
        if (both !== null) {
          const lost = both === got.text;
          Object.assign(d, {
            saved: got.text,
            hash: got.hash,
            base: got.base,
            crlf: got.crlf,
            other: false,
            newer: null,
            dirty: !lost,
            clean: null,
          });
          for (const s of d.sheets.values()) {
            s.swap(both, by);
            s.setBase(got.base);
          }
          if (!d.sheets.size) d.now = both;
          if (lost) d.clean = d.sheets.values().next().value?.st.doc;
          keep(d);
          if (!lost) d.said = `${by?.name ?? 'Someone'} changed other lines of this file. Both changes are in it now.`;
          clearTimeout(d.hushed);
          d.hushed = setTimeout(() => {
            d.said = '';
            paint(d);
          }, 7000);
        } else {
          d.other = true;
          d.newer = got;
        }
      }
      if (d.compare?.kind === 'base') aim(d);
    }
  } catch (e) {
    if (/gone|not here|no longer|ENOENT/i.test(e.message)) {
      d.gone = true;
    }
  }
  d.looking = false;
  paint(d);
  hub.soon(true);
  if (d.twice) {
    d.twice = false;
    refresh(d);
  }
}
const by_ = d => {
  const f = feed.files.get(keyOf(d.place, d.path)),
    id = f?.by[0];
  return id && id !== 'user' ? who(id) : null;
};
function take_(d, got, by) {
  Object.assign(d, {
    saved: got.text,
    now: got.text,
    hash: got.hash,
    base: got.base,
    crlf: got.crlf,
    dirty: false,
    other: false,
    gone: false,
    newer: null,
  });
  for (const s of d.sheets.values()) {
    s.swap(got.text, by ?? { name: 'Changed', color: 'var(--accent)' });
    s.setBase(got.base);
    d.clean = s.st.doc;
  }
  keep(d);
}
// Something moved on the disk. Only what is open is read again.
export function stirred({ dir, paths, many, all, git }) {
  const p = hub.places.find(p => p.dir === dir);
  for (const d of docs.values())
    if (
      all ||
      (p && d.place === p.id && (many || git || paths.includes(d.path) || paths.some(x => d.path.startsWith(`${x}/`))))
    )
      refresh(d);
}

/* ---------- comparing ---------- */
const AGAINST = d => {
    const p = placeOf(d.place);
    return {
      base: p?.id ? `Before ${p.by ? who(p.by).name : 'the work'} began` : 'The last commit',
      looked: 'When you last looked',
      project: 'The file in the project',
      theirs: 'Their version',
    };
  },
  takes = d => !!d.place && ['base', 'project'].includes(d.compare?.kind);
export async function compare(d, o) {
  if (d?.state !== 'text') return;
  if (!o) {
    d.compare = null;
    for (const s of d.sheets.values()) s.compare('off');
    paint(d);
    return hub.soon();
  }
  d.compare = {
    kind: o.kind ?? d.compare?.kind ?? 'base',
    mode: o.mode ?? d.compare?.mode ?? (opt('compare') === 'side' ? 'side' : 'in'),
    text: '',
  };
  await aim(d);
  paint(d);
  hub.soon();
  if (o.hop) for (const s of d.sheets.values()) s.hop(1);
}
async function aim(d) {
  const c = d.compare;
  try {
    c.text =
      c.kind === 'base'
        ? d.base
        : c.kind === 'theirs'
          ? (d.newer?.text ?? d.saved)
          : c.kind === 'project'
            ? ((await get('file', { place: '', p: d.path }).catch(() => ({ text: '' }))).text ?? '')
            : (await get('was', { place: d.place, p: d.path })).text;
  } catch (e) {
    return note(e.message);
  }
  if (d.compare === c) for (const s of d.sheets.values()) s.compare(c.mode, c.text, takes(d));
}
// One change out of somebody's copy goes into the project, where it can be undone again.
async function take(d, { was, next }) {
  try {
    let here = null;
    try {
      here = await get('file', { place: '', p: d.path });
    } catch {}
    if (here?.secret) return note('Open that file in the project first.');
    const text = here ? weave(was, here.text, next) : next;
    if (text === null)
      return note('The project has other changes on the same lines. Compare the two and put it in by hand.');
    if (here && text === here.text) note('That is in the project already.');
    else {
      const { hash } = await post({
        do: 'write',
        place: '',
        path: d.path,
        text,
        was: here?.hash ?? '',
        crlf: here?.crlf ?? d.crlf,
      });
      note('This change is in the project now', {
        label: 'Undo',
        run: () =>
          (here
            ? post({ do: 'write', place: '', path: d.path, text: here.text, was: hash, crlf: here.crlf })
            : post({ do: 'remove', place: '', path: d.path })
          ).then(
            () => note('Taken out again'),
            e => note(e.message),
          ),
      });
    }
    if (d.compare) {
      d.compare.text = next;
      for (const s of d.sheets.values()) s.compare(d.compare.mode, next, true);
    }
  } catch (e) {
    note(e.message);
  }
}

/* ---------- what stands around the text ---------- */
export function paint(d) {
  for (const b of d.boxes) if (b.isConnected) dress(b, d, b._group);
}
export function dress(box, d, group) {
  d.boxes.add(box);
  box._group = group;
  box._doc = d;
  if (!box.firstChild || box.dataset.is !== 'doc') {
    box.dataset.is = 'doc';
    box.innerHTML = '<div class="ideSays" hidden></div><div class="ideHold" hidden></div><div class="ideEd"></div>';
  }
  const says = box.children[0],
    hold = box.children[1],
    ed = box.children[2],
    text = d.state === 'text';
  ed.hidden = !text;
  hold.hidden = text;
  if (!text) {
    const say = {
      loading: () => loader(),
      secret: () =>
        `<div class="ideGate">${ui.lock}<b>This file usually holds passwords or keys</b><p>It stays closed until you ask for it, and nobody is shown what is in it.</p><button class="btn" data-ide="sure">Open it</button></div>`,
      error: () =>
        `<div class="ideGate">${ui['circle-alert']}<b>${esc(splitPath(d.path)[0])}</b><p>${esc(d.why)}</p></div>`,
      picture: () =>
        `<div class="idePic"><img alt="${esc(d.path)}" src="/api/threads/${esc(d.id)}/ide/picture?${new URLSearchParams({ place: d.place, p: d.path, v: d.v })}"></div>`,
    }[d.state];
    setHtml(hold, say());
  }
  const c = d.compare,
    A = AGAINST(d);
  let bar = '';
  if (d.gone)
    bar = `<span class="grow">${ui['trash-2']}This file is not there any more.</span><button class="btn sm" data-ide="mine">Save it again</button><button class="btn sm" data-ide="shut">Close</button>`;
  else if (d.other && c?.kind !== 'theirs')
    bar = `<span class="grow">${ui['circle-alert']}${esc(by_(d)?.name ?? 'Someone')} changed the same lines while you were in it.</span><button class="btn sm" data-ide="look">Compare</button><button class="btn sm" data-ide="theirs">Take theirs</button><button class="btn sm" data-ide="mine">Keep mine</button>`;
  else if (c)
    bar = `<button class="pick" data-ide="against" aria-haspopup="menu" data-tip="What it is held against">${ui['file-diff']}<span class="cut">${esc(A[c.kind])}</span>${ui['chevron-down']}</button><span class="grow"></span>${d.other ? '<button class="btn sm" data-ide="theirs">Take theirs</button><button class="btn sm" data-ide="mine">Keep mine</button>' : ''}${ib('arrow-up', 'The change before', 'data-ide="hop" data-d="-1"')}${ib('arrow-down', 'The next change', 'data-ide="hop" data-d="1"')}<span class="stSeg" role="tablist"><button role="tab" data-ide="mode" data-m="in" aria-selected="${c.mode === 'in'}" aria-label="In the text" data-tip="In the text">${ui['file-text']}</button><button role="tab" data-ide="mode" data-m="side" aria-selected="${c.mode === 'side'}" aria-label="Side by side" data-tip="Side by side">${ui['columns-2']}</button></span>${ib('x', 'Stop comparing', 'data-ide="same"')}`;
  else if (d.said)
    bar = `<span class="grow">${ui['git-merge']}${esc(d.said)}</span>${ib('x', 'Close', 'data-ide="hush"')}`;
  says.hidden = !bar;
  says.classList.toggle('calm', (!!c && !d.other) || !!d.said);
  if (bar) setHtml(says, bar);
  if (!text) return;
  const s = sheetIn(d, group);
  if ((s && s.box !== ed) || (s && !s.view)) s.mount(ed);
}
export const DOC_DO = {
  sure: d => {
    open(d.place, d.path, { sure: true });
    paint(d);
  },
  look: d => compare(d, { kind: 'theirs' }),
  theirs: d => {
    if (!d.newer) return;
    const mine = textOf(d),
      n = d.newer;
    if (d.compare?.kind === 'theirs') compare(d, null);
    take_(d, n, null);
    paint(d);
    hub.soon(true);
    note('Their version is in', {
      label: 'Get mine back',
      run: () => {
        for (const s of d.sheets.values()) {
          s.edit(mine);
          break;
        }
      },
    });
  },
  mine: d => {
    if (d.compare?.kind === 'theirs') compare(d, null);
    d.hash = d.gone ? '' : (d.newer?.hash ?? d.hash);
    d.other = d.gone = false;
    d.newer = null;
    d.dirty = true;
    save(d);
  },
  hop: (_d, b) => sheet(b)?.hop(+b.dataset.d),
  mode: (d, b) => compare(d, { mode: b.dataset.m }),
  same: d => compare(d, null),
  hush: d => {
    d.said = '';
    paint(d);
  },
  against: (d, b) => {
    const A = AGAINST(d);
    menu(b, [
      { head: 'Hold it against' },
      ...[
        'base',
        ...(on('looked') ? ['looked'] : []),
        ...(d.place ? ['project'] : []),
        ...(d.other ? ['theirs'] : []),
      ].map(k => ({ label: A[k], on: d.compare.kind === k, run: () => compare(d, { kind: k }) })),
    ]);
  },
};
const sheet = b => {
  const x = b.closest('.ideDoc');
  return x?._doc.sheets.get(x._group);
};
export const facesIn = (place, path) => {
  const k = keyOf(place, path);
  return k ? inside(k) : [];
};
addEventListener('beforeunload', () => {
  for (const d of docs.values()) keep(d);
});
addEventListener('blur', () => {
  for (const d of docs.values()) leaving(d);
});
