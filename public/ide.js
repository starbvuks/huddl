// The code view: panes with tabs in the middle, tools around them, and everyone who is writing on top. How it is laid out is the user's, and it is kept.
import { S, $, esc, ui, ib, store, look, menu, note, setHtml, loader, node, face, person, hideTip } from './core.js';
import { get, hub, on, placeName, placeOf, who } from './ide-hub.js';
import { feed, GRID_DO, Grid, busy, hush, latest, listen, saying, shown } from './ide-live.js';
import * as D from './ide-doc.js';
import * as T from './ide-side.js';
import {
  aim,
  closeTab,
  dockOf,
  docksOf,
  fileTab,
  findFiles,
  fresh,
  landing,
  moveTab,
  moveTool,
  openTab,
  pinTab,
  readTab,
  showTool,
  splitPath,
  splitTab,
  sweep,
  whole,
  secretish,
} from './ide-core.js';
import { ids, places, pull } from './tiles.js';
import { typeIcon, typeName } from './filetypes.js';
import { pick } from './panel.js';
import { insert } from './app.js';
import { keyOf as keysFor } from './comfort.js';
import { SDO } from './shell.js';
import { codeState } from './code.js';
import { openSettings } from './settings.js';

const LEAST = { w: 190, h: 130 },
  TOOL = {
    files: ['Files', 'folder-open'],
    find: ['Search', 'search'],
    changes: ['Changes', 'git-branch'],
    checks: ['Checks', 'list-checks'],
    terminal: ['Terminal', 'terminal'],
    chat: ['Conversation', 'messages-square'],
  },
  DOCK = { main: 'panel-left', low: 'panel-bottom', far: 'panel-right' };
const box = () => $('studio'),
  at = q => box().querySelector(q),
  read = k => {
    try {
      return JSON.parse(store[k] ?? 'null');
    } catch {
      return null;
    }
  },
  big = () => box().clientWidth;
let wins = fresh(),
  docks = docksOf(read('ide:docks')),
  groups = new Map(),
  tools = {},
  body = null,
  closed = [],
  lately = [],
  due = 0,
  chosen = null,
  narrow = false,
  over = '';
hub.front = () => {
  const t = readTab(wins.groups[wins.on]?.on ?? '');
  return t.kind === 'file' ? D.docOf(t.place, t.path) : null;
};
const sheetNow = () => hub.front()?.sheets.get(wins.on);

/* ---------- coming and going ---------- */
export async function startIde(id) {
  hub.id = id;
  hub.box = box();
  const k_ = dockOf(docks, 'terminal'),
    up_ = !$('shell').hidden;
  if (up_) docks = showTool(docks, 'terminal');
  else if (docks[k_].on === 'terminal') docks[k_].open = false;
  dressIt();
  wins = whole(read(`ide:open:${id}`));
  lately = read(`ide:late:${id}`) ?? [];
  closed = [];
  hub.place = '';
  hub.places = [];
  build();
  draw();
  hub.kit ??= await import('/vendor/editor.js').catch(() => null);
  if (!hub.kit) return note('The code view could not load. Press ⌘R.');
  if (hub.id !== id) return;
  hub.places = await get('places').catch(() => []);
  if (hub.id !== id) return;
  tidyPlaces(true);
  listen(id, stirred);
  draw();
  T.load();
  T.look();
  T.loadChecks();
  T.codeSoon();
}
export function stopIde() {
  if (!hub.id) return;
  T.leaveLook();
  clearTimeout(due);
  due = 0;
  keepWins();
  for (const g of groups.values()) bare(g);
  D.closeAll();
  hush();
  T.clearSide();
  hub.changed.clear();
  home();
  hub.id = '';
  ask(null);
  $('note')?.classList.remove('up');
}
const keepWins = () => {
    if (hub.id) store[`ide:open:${hub.id}`] = JSON.stringify(wins);
  },
  keepDocks = () => {
    store['ide:docks'] = JSON.stringify(docks);
  };
// A copy that was brought in takes its tabs with it, unless something in them is not saved.
function tidyPlaces() {
  const has = id => hub.places.some(p => p.id === id);
  if (!has(hub.place)) hub.place = '';
  set(
    sweep(wins, id => {
      const t = readTab(id);
      return t.kind !== 'file' || has(t.place) || !!D.docOf(t.place, t.path)?.dirty;
    }),
  );
}
const ofPlaces = async () => {
  const id = hub.id,
    l = await get('places').catch(() => null);
  if (!l || id !== hub.id || JSON.stringify(l) === JSON.stringify(hub.places)) return;
  hub.places = l;
  tidyPlaces();
  draw();
  T.load();
  T.look();
};
function stirred(e) {
  if (e.all) {
    D.stirred(e);
    T.load();
    T.lookSoon();
    T.codeSoon();
    return ofPlaces();
  }
  D.stirred(e);
  const p = hub.places.find(p => p.dir === e.dir);
  if (!p) return ofPlaces();
  if (e.git || e.many || p.id !== hub.place || e.paths.some(x => !T.paths(p.id).includes(x)) || e.paths.length) {
    if (p.id === hub.place) T.loadSoon();
    else if (T.treeOf(p.id)) T.treeOf(p.id).stamp = '';
  }
  if (p.id === hub.place) T.lookSoon();
  T.codeSoon();
}
let ran = '';
const runs = () => {
  const k = feed.people.map(p => `${p.id}${p.run?.at ?? ''}${p.run?.state ?? ''}`).join();
  if (k !== ran) {
    ran = k;
    clearTimeout(runs.t);
    runs.t = setTimeout(() => hub.id && T.loadChecks(), 700);
  }
  if (
    hub.places.length !== 1 + new Set([...hub.places].filter(p => p.id).map(p => p.id)).size ||
    feed.people.some(p => p.job && !hub.places.some(x => x.by === p.id))
  ) {
    clearTimeout(ofPlaces.t);
    ofPlaces.t = setTimeout(ofPlaces, 1500);
  }
};
hub.soon = now => {
  if (now === true) {
    drawTabs();
    foot();
  }
  due ||= setTimeout(() => {
    due = 0;
    if (!hub.id) return;
    T.marks();
    runs();
    draw();
  }, 120);
};
document.addEventListener('code', () => {
  if (hub.id) hub.soon();
});
document.addEventListener('dress', () => {
  if (hub.id) {
    dressIt();
    D.dressAll();
    draw();
  }
});
const dressIt = () => {
  const s = box().style,
    l = look('ide.lead');
  s.setProperty('--ide-size', `${look('ide.size')}px`);
  s.setProperty('--ide-lead', { tight: 1.4, normal: 1.6, loose: 1.85 }[l]);
  box().dataset.liga = look('ide.liga');
  box().dataset.lines = look('ide.lines');
};
hub.settings = () => openSettings('ide');

/* ---------- the frame ---------- */
function build() {
  const b = box();
  if (b.firstChild) return;
  b.innerHTML = `<div class="stBar"><div class="ideWho" role="group" aria-label="Who is writing"></div><span class="grow"></span><div class="ideActs"></div></div><div class="ideBody"><aside class="ideDock" data-dock="main"></aside><div class="ideMid"><div class="ideWins"></div><aside class="ideDock" data-dock="low"></aside></div><aside class="ideDock" data-dock="far"></aside></div><footer class="ideFoot"></footer>`;
  body = at('.ideWins');
  for (const [k, [name]] of Object.entries(TOOL)) {
    tools[k] = node(`<section class="ideTool" data-tool="${k}" aria-label="${name}" hidden></section>`);
  }
  for (const d of b.querySelectorAll('.ideDock'))
    d.innerHTML = `<div class="ideGrip" aria-hidden="true"></div><header></header><div class="ideIn"></div>`;
  b.addEventListener(
    'scroll',
    e => {
      if (e.target.matches?.('.cm-scroller, .cm-mergeView')) ask(null);
    },
    { capture: true, passive: true },
  );
  new ResizeObserver(() => {
    if (hub.id) {
      lay();
      const n = big() < 660;
      if (n !== narrow) {
        narrow = n;
        over = '';
        draw();
      }
    }
  }).observe(b);
}
function draw() {
  if (!hub.id || !body) return;
  narrow = big() > 0 && big() < 660;
  top();
  drawDocks();
  lay();
  drawTabs();
  for (const g of groups.values()) g.grid?.draw();
  foot();
}
hub.draw = draw;
function top() {
  const front = readTab(wins.groups[wins.on]?.on ?? ''),
    all = shown(),
    extra = Object.values(wins.groups)
      .flatMap(g => g.tabs)
      .map(t => readTab(t.id))
      .filter(t => t.kind === 'who' && !all.includes(t.who))
      .map(t => t.who),
    n = feed.people.filter(p => busy(p.id)).length;
  setHtml(
    at('.ideWho'),
    `<button class="stWho" data-do="studioOne" data-id="" aria-pressed="${front.kind === 'all'}" data-tip="Everyone side by side">${ui.users}<b>Everyone</b></button>${[
      ...new Set([...all, ...extra]),
    ]
      .map(id => {
        const s = person(id),
          f = latest(id);
        return `<button class="stWho${busy(id) ? ' busy' : ''}" data-do="studioOne" data-id="${esc(id)}" aria-pressed="${front.kind === 'who' && front.who === id}" data-tip="Follow ${esc(who(id).name)}${f ? `, now in ${esc(f.path)}` : ''}">${s ? face(s, 'tiny') : ''}<b>${esc(who(id).name)}</b><small>${busy(id) && f && saying(id) === 'Writing' ? esc(splitPath(f.path)[0]) : saying(id)}</small></button>`;
      })
      .join('')}`,
  );
  at('.ideWho').dataset.busy = n;
  setHtml(
    at('.ideActs'),
    `<button class="ideGo" data-ide="quick" data-tip="Open a file by its name" data-key="${esc(keysFor('open'))}">${ui.search}<span>Open a file</span></button>${['main', 'low', 'far'].map(k => ib(DOCK[k === 'main' && on2right() ? 'far' : k === 'far' && on2right() ? 'main' : k], `${up(k) ? 'Hide' : 'Show'} ${docks[k].tools.map(t => TOOL[t][0].toLowerCase()).join(', ') || 'this side'}`, `data-ide="dock" data-k="${k}" aria-pressed="${up(k)}"${docks[k].tools.length ? '' : ' disabled'}`)).join('')}${ib('sliders-horizontal', 'Arrange', 'data-ide="arrange" aria-haspopup="menu"')}`,
  );
}
const up = k => (narrow && k !== 'low' ? over === k : docks[k].open);
const on2right = () => look('ide.side') === 'right';

/* ---------- the tools and where they stand ---------- */
function drawDocks() {
  box().classList.toggle('narrow', narrow);
  at('.ideBody').classList.toggle('flipped', on2right());
  for (const k of ['main', 'far', 'low']) {
    const d = docks[k],
      el = at(`[data-dock=${k}]`),
      open = d.open && !!d.tools.length && (!narrow || k === 'low' || over === k);
    el.hidden = !open;
    if (!open) {
      for (const t of d.tools) if (tools[t].parentNode === el.lastChild) tools[t].hidden = true;
      continue;
    }
    el.style.setProperty('--dock', `${d.size}px`);
    setHtml(
      el.children[1],
      `<div role="tablist" class="ideKinds">${d.tools.map(t => `<button role="tab" class="ideKind" data-ide="tool" data-t="${t}" aria-selected="${t === d.on}" data-tip="${TOOL[t][0]}${keyTool(t)}" aria-label="${TOOL[t][0]}">${ui[TOOL[t][1]]}${badge(t)}</button>`).join('')}</div>${['files', 'find', 'changes'].includes(d.on) ? T.picker() : ''}`,
    );
    for (const t of d.tools) if (tools[t].parentNode !== el.lastChild) el.lastChild.append(tools[t]);
    for (const t of d.tools) {
      const was = tools[t].hidden;
      tools[t].hidden = t !== d.on;
      if (t === d.on) fill(t, was);
    }
  }
  const lent = k => {
    const d = docks[dockOf(docks, k)];
    return d.open && d.on === k && !(narrow && over !== dockOf(docks, k) && dockOf(docks, k) !== 'low');
  };
  lend('chat', lent('chat'));
  lend('terminal', lent('terminal'));
}
const keyTool = t => {
  const k = {
    files: 'codefiles',
    find: 'codefind',
    changes: 'codechanges',
    checks: 'codechecks',
    terminal: 'terminal',
  }[t];
  return k && keysFor(k) ? `  ${esc(keysFor(k))}` : '';
};
const badge = t => {
  const n = t === 'changes' ? T.filesOf().length : t === 'checks' ? T.badCount() : 0,
    nu = t === 'changes' && on('looked') && T.fresh().length;
  return n || nu ? `<i class="${t === 'checks' ? 'bad' : nu ? 'nu' : ''}">${n > 99 ? '99+' : n || nu}</i>` : '';
};
const fill = t =>
  ({ files: T.filesTool, find: T.findTool, changes: T.changesTool, checks: T.drawChecks })[t]?.(tools[t]);
// The conversation and the terminal are the app's own. While they stand in here they are lent, and they go back to their place afterwards.
const HOME = { chat: ['#feed', '#main > .dock, .ideTool > .dock'], terminal: ['#shell'] },
  marks = {};
function lend(t, yes) {
  const el = tools[t],
    here = el.childElementCount > 0;
  if (yes === here) return;
  if (yes) {
    if (t === 'terminal' && $('shell').hidden) SDO.shell();
    for (const q of HOME[t]) {
      const x = document.querySelector(q),
        m = (marks[q] ??= document.createComment(q));
      x.before(m);
      el.append(x);
    }
  } else
    for (const q of HOME[t]) {
      const m = marks[q],
        x = el.firstElementChild;
      if (m?.isConnected && x) m.replaceWith(x);
    }
  document.body.classList.toggle(`lent-${t}`, yes);
  if (t === 'chat')
    requestAnimationFrame(() => {
      $('feed').scrollTop = $('feed').scrollHeight;
      dispatchEvent(new Event('resize'));
    });
}
const home = () => {
  for (const t of ['chat', 'terminal']) if (tools[t]?.childElementCount) lend(t, false);
};
document.addEventListener('shell', () => {
  if (!hub.id) return;
  const k = dockOf(docks, 'terminal'),
    up = docks[k].open && docks[k].on === 'terminal';
  if (!$('shell').hidden !== up) show('terminal', !$('shell').hidden);
});
function show(t, yes = true) {
  const k = dockOf(docks, t);
  if (!k) return;
  docks = showTool(docks, t, yes);
  if (narrow && k !== 'low') over = yes ? k : '';
  keepDocks();
  if (t === 'terminal' && !yes && !$('shell').hidden) SDO.shell();
  draw();
}
hub.show = show;
function flipDock(k) {
  const d = docks[k],
    was = up(k);
  if (!d.tools.length) return;
  if (d.on === 'terminal') return show('terminal', !was);
  const side = narrow && k !== 'low';
  docks = { ...docks, [k]: { ...d, open: side || !was } };
  if (side) over = was ? '' : k;
  keepDocks();
  draw();
}
// Shows a tool, or puts it away when it is what you are in.
export function toggleTool(t) {
  const k = dockOf(docks, t),
    d = docks[k],
    shows = d.on === t && up(k),
    el = tools[t];
  if (shows && el.contains(document.activeElement)) {
    show(t, false);
    return focus();
  }
  if (t === 'find') {
    const s = sheetNow()?.picked?.()?.text;
    return T.search(s && !s.includes('\n') && s.length < 200 ? { q: s } : {});
  }
  show(t);
  (el.querySelector('.tList') ?? el.querySelector('textarea:not([hidden])') ?? el.querySelector('button'))?.focus();
  if (t === 'files') {
    const d = hub.front();
    if (d) T.reveal(d.place, d.path, true);
  }
}

/* ---------- panes and tabs ---------- */
function lay() {
  if (!body) return;
  const w = body.clientWidth,
    h = body.clientHeight;
  if (!w || !h) return;
  const { panes, bars } = places(wins.tree, w, h, LEAST),
    live = new Set(panes.map(p => p.id));
  for (const [id, g] of groups)
    if (!live.has(id)) {
      bare(g);
      g.el.remove();
      groups.delete(id);
    }
  for (const p of panes) {
    let g = groups.get(p.id);
    if (!g) {
      g = {
        id: p.id,
        el: node(
          `<section class="ideWin" data-g="${p.id}" aria-label="Open files"><header class="ideTabs"><div class="ideStrip" role="tablist"></div><div class="ideEnds"></div></header><div class="idePath"></div><div class="ideView"></div></section>`,
        ),
      };
      groups.set(p.id, g);
      body.append(g.el);
      {
        const strip = g.el.querySelector('.ideStrip');
        new ResizeObserver(() =>
          strip.querySelector('.ideTab.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
        ).observe(strip);
      }
      g.el.addEventListener(
        'pointerdown',
        () => {
          if (wins.on !== p.id && wins.groups[p.id]) {
            wins = { ...wins, on: p.id };
            keepWins();
            drawTabs();
            foot();
            top();
          }
        },
        true,
      );
      g.el.addEventListener('focusin', () => {
        if (wins.on !== p.id && wins.groups[p.id]) {
          wins = { ...wins, on: p.id };
          keepWins();
          drawTabs();
          foot();
        }
      });
    }
    Object.assign(g.el.style, { left: `${p.x}px`, top: `${p.y}px`, width: `${p.w}px`, height: `${p.h}px` });
    g.el.classList.toggle('edgeX', p.x > 0);
    g.el.classList.toggle('edgeY', p.y > 0);
  }
  const old = [...body.querySelectorAll('.ideSplit')];
  bars.forEach((b, i) => {
    const el = old[i] ?? body.appendChild(node('<div class="ideSplit"></div>'));
    el.className = `ideSplit ${b.dir}`;
    el._bar = b;
    Object.assign(
      el.style,
      b.dir === 'row'
        ? { left: `${b.x}px`, top: `${b.y}px`, height: `${b.long}px`, width: '' }
        : { left: `${b.x}px`, top: `${b.y}px`, width: `${b.long}px`, height: '' },
    );
  });
  for (const el of old.slice(bars.length)) el.remove();
  views();
}
function bare(g) {
  if (g.doc) {
    g.doc.boxes.delete(g.view);
    g.doc.sheets.get(g.id)?.leave();
    g.doc = null;
  }
  g.grid?.end();
  g.grid = null;
  g.view?.remove();
  g.view = null;
  g.shown = '';
}
// What is in front in each pane. Anything behind it costs nothing.
const hold = g => {
  const v = g.el.lastElementChild;
  if (!v.firstChild) v.innerHTML = loader();
};
function views() {
  if (!hub.kit) return groups.forEach(hold);
  for (const [id, g] of groups) {
    const s = wins.groups[id];
    if (!s) continue;
    const t = readTab(s.on);
    if (g.shown === s.on && (t.kind !== 'file' || g.doc === D.docOf(t.place, t.path))) continue;
    if (t.kind === 'file' && !hub.places.length) {
      hold(g);
      continue;
    }
    const was = g.doc;
    bare(g);
    g.shown = s.on;
    g.view = node(`<div class="${t.kind === 'file' ? 'ideDoc' : ''}"></div>`);
    g.el.lastElementChild.replaceChildren(g.view);
    if (was) D.leaving(was);
    if (t.kind === 'file') {
      g.doc = D.open(t.place, t.path);
      D.dress(g.view, g.doc, id);
      if (id === wins.on) queueMicrotask(() => T.reveal(t.place, t.path));
    } else {
      g.grid = new Grid(g.view, t.who);
      g.grid.draw();
    }
  }
}
function drawTabs() {
  for (const [id, g] of groups) {
    const s = wins.groups[id];
    if (!s) continue;
    const names = s.tabs.map(t => {
      const x = readTab(t.id);
      return x.kind === 'file' ? splitPath(x.path)[0] : '';
    });
    g.el.classList.toggle('here', id === wins.on && groups.size > 1);
    g.el.firstChild.hidden = groups.size < 2 && !s.tabs.some(t => readTab(t.id).kind === 'file');
    const [strip, ends] = g.el.firstChild.children,
      was = strip.querySelector('[aria-selected=true]')?.dataset.id;
    setHtml(
      strip,
      s.tabs
        .map(t => {
          const x = readTab(t.id),
            on_ = t.id === s.on;
          if (x.kind !== 'file' && groups.size < 2) return ''; // the row on top has them
          if (x.kind !== 'file')
            return `<div class="ideTab${on_ ? ' on' : ''}" data-id="${esc(t.id)}"><button role="tab" aria-selected="${on_}" data-ide="tab" data-id="${esc(t.id)}">${x.kind === 'who' ? (person(x.who) ? face(person(x.who), 'tiny') : ui.user) : ui.users}<span class="cut">${x.kind === 'who' ? esc(who(x.who).name) : 'Everyone'}</span></button><button class="shut" data-ide="shutTab" data-id="${esc(t.id)}" aria-label="Close">${ui.x}</button></div>`;
          const d = D.docOf(x.place, x.path),
            [n, dir] = splitPath(x.path),
            p = placeOf(x.place),
            twin = names.filter(y => y === n).length > 1,
            in_ = D.facesIn(x.place, x.path),
            bad = d?.problems.length;
          return `<div class="ideTab${on_ ? ' on' : ''}${t.peek ? ' peek' : ''}${d?.dirty ? ' dirty' : ''}${d?.gone ? ' gone' : ''}" data-id="${esc(t.id)}" data-tip="${esc(x.path)}${p?.id ? `, ${esc(placeName(p))}` : ''}"><button role="tab" aria-selected="${on_}" data-ide="tab" data-id="${esc(t.id)}">${on('icons') ? typeIcon(x.path) : ''}<span class="cut${bad ? ' bad' : ''}">${esc(n)}</span>${twin && dir ? `<small class="cut">${esc(splitPath(dir)[0])}</small>` : ''}${
            in_.length
              ? in_
                  .slice(0, 2)
                  .map(i => face(person(i), 'tiny'))
                  .join('')
              : p?.by && person(p.by)
                ? face(person(p.by), 'tiny')
                : ''
          }</button><button class="shut" data-ide="shutTab" data-id="${esc(t.id)}" aria-label="Close ${esc(n)}${d?.dirty ? ', not saved' : ''}">${ui.x}</button></div>`;
        })
        .join(''),
    );
    if (was !== s.on) strip.querySelector('.ideTab.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const x = readTab(s.on),
      d = g.doc;
    setHtml(
      ends,
      `${x.kind === 'file' && d?.state === 'text' ? ib('file-diff', d.compare ? 'Stop comparing' : 'Compare with how it was', `data-ide="compare" aria-pressed="${!!d.compare}"`) : ''}${ib('columns-2', 'Split', 'data-ide="split" aria-haspopup="menu"')}`,
    );
    const path = g.el.children[1];
    path.hidden = x.kind !== 'file' || !on('path');
    if (!path.hidden) {
      const p = placeOf(x.place),
        l = x.path.split('/');
      setHtml(
        path,
        `${p?.id ? `<span class="cut own">${esc(placeName(p))}</span>${ui['chevron-right']}` : ''}${l.map((n, i) => (i < l.length - 1 ? `<button data-ide="crumb" data-place="${esc(x.place)}" data-p="${esc(l.slice(0, i + 1).join('/'))}">${esc(n)}</button>${ui['chevron-right']}` : `<span class="cut">${esc(n)}</span>`)).join('')}`,
      );
    }
  }
}
// Whatever changes about the panes goes through here.
function set(next, focusIt) {
  next = whole(next);
  const had = new Map(Object.entries(wins.groups).flatMap(([g, s]) => s.tabs.map(t => [`${g} ${t.id}`, [g, t.id]]))),
    has = new Set(Object.entries(next.groups).flatMap(([g, s]) => s.tabs.map(t => `${g} ${t.id}`)));
  wins = next;
  for (const [k, [g, id]] of had)
    if (!has.has(k)) {
      const t = readTab(id),
        d = t.kind === 'file' && D.docOf(t.place, t.path);
      if (!d) continue;
      const to = Object.entries(next.groups)
          .filter(([, s]) => s.tabs.some(x => x.id === id))
          .map(([g]) => g),
        x = groups.get(g);
      if (x?.doc === d) bare(x);
      const free = to.find(g => !d.sheets.has(g));
      if (free) D.moveSheet(d, g, free);
      else if (to.length) D.dropSheet(d, g);
      else D.shut(d);
    }
  keepWins();
  if (hub.id) {
    draw();
    if (focusIt) focus();
  }
}
const focus = () => requestAnimationFrame(() => sheetNow()?.focus());
export { focus as focusIde };
hub.open = (
  path,
  { place = hub.place, peek = false, line = 0, col = 1, len = 0, stay = false, beside = false } = {},
) => {
  const id = fileTab(place, path);
  let next = wins;
  if (beside && ids(wins.tree).length > 1) {
    const l = ids(wins.tree);
    next = { ...wins, on: l[(l.indexOf(wins.on) + 1) % l.length] };
    beside = false;
  }
  const g =
    Object.entries(next.groups).find(([k, s]) => k === next.on && s.tabs.some(t => t.id === id)) ??
    (beside ? null : Object.entries(next.groups).find(([, s]) => s.on === id));
  if (g) next = { ...next, on: g[0] };
  next = openTab(next, id, { peek: peek && on('peek') });
  if (beside) next = splitTab(next, next.on, id, 'right');
  lately = [id, ...lately.filter(x => x !== id)].slice(0, 40);
  store[`ide:late:${hub.id}`] = JSON.stringify(lately);
  if (narrow) over = '';
  set(next);
  const d = D.docOf(place, path);
  if (d) {
    T.tellDoc(d);
    Promise.resolve(d.coming).then(() => {
      const s = d.sheets.get(wins.on);
      if (line && s) s.go(line, col, len);
      if (!stay) s?.focus();
    });
  }
  return d;
};
hub.pin = d => {
  const id = fileTab(d.place, d.path);
  if (Object.values(wins.groups).some(g => g.tabs.some(t => t.id === id && t.peek))) {
    wins = pinTab(wins, id);
    keepWins();
    drawTabs();
  }
};
hub.renamed = (place, from, to, dir) => {
  const turn = id => {
    const t = readTab(id);
    return t.kind === 'file' && t.place === place && (t.path === from || (dir && t.path.startsWith(`${from}/`)))
      ? fileTab(place, to + t.path.slice(from.length))
      : id;
  };
  for (const d of [...D.docs.values()])
    if (d.place === place && turn(fileTab(place, d.path)) !== fileTab(place, d.path)) {
      if (d.dirty)
        store[`draft:file:${d.id}:${place ? `${place}:` : ''}${readTab(turn(fileTab(place, d.path))).path}`] =
          JSON.stringify({ d: D.textOf(d), was: d.hash });
      for (const g of groups.values()) if (g.doc === d) bare(g);
      D.shut(d);
    }
  wins = {
    ...wins,
    groups: Object.fromEntries(
      Object.entries(wins.groups).map(([k, g]) => [
        k,
        { tabs: g.tabs.map(t => ({ ...t, id: turn(t.id) })), on: turn(g.on) },
      ]),
    ),
  };
  set(wins);
};
hub.removed = (place, p, dir) =>
  set(
    sweep(wins, id => {
      const t = readTab(id);
      return (
        !(t.kind === 'file' && t.place === place && (t.path === p || (dir && t.path.startsWith(`${p}/`)))) ||
        !!D.docOf(place, t.path)?.dirty
      );
    }),
  );
hub.moved = place => T.load(place);
function shutTab(id, g = wins.on, b) {
  const t = readTab(id),
    d = t.kind === 'file' && D.docOf(t.place, t.path),
    else_ = Object.entries(wins.groups).some(([k, s]) => k !== g && s.tabs.some(x => x.id === id)),
    go = () => {
      if (t.kind === 'file') closed = [...closed, id].slice(-20);
      set(closeTab(wins, g, id), true);
    };
  if (!d?.dirty || else_) return go();
  menu(b ?? groups.get(g).el.querySelector('.ideTab.on') ?? box(), [
    { head: `${splitPath(d.path)[0]} is not saved` },
    {
      label: 'Save and close',
      icon: ui.check,
      run: async () => {
        if (await D.save(d)) go();
      },
    },
    { label: 'Close without saving', icon: ui['trash-2'], bad: true, run: go },
  ]);
}
const cycle = d => {
  const g = wins.groups[wins.on],
    i = g.tabs.findIndex(t => t.id === g.on);
  set(
    {
      ...wins,
      groups: { ...wins.groups, [wins.on]: { ...g, on: g.tabs[(i + d + g.tabs.length) % g.tabs.length].id } },
    },
    true,
  );
};
function tabMenu(at_, id, g) {
  const t = readTab(id),
    s = wins.groups[g],
    many = (keep, l) => {
      for (const x of l)
        if (!(readTab(x.id).kind === 'file' && D.docOf(readTab(x.id).place, readTab(x.id).path)?.dirty))
          wins = closeTab(wins, g, x.id);
      set(wins);
      if (keep.some(x => !s.tabs.includes(x))) return;
    },
    i = s.tabs.findIndex(x => x.id === id);
  menu(at_, [
    { label: 'Close', icon: ui.x, key: keysFor('tabshut'), run: () => shutTab(id, g) },
    ...(s.tabs.length > 1
      ? [
          {
            label: 'Close the others',
            run: () =>
              many(
                [],
                s.tabs.filter(x => x.id !== id),
              ),
          },
          ...(i < s.tabs.length - 1
            ? [{ label: 'Close those to the right', run: () => many([], s.tabs.slice(i + 1)) }]
            : []),
        ]
      : []),
    '-',
    ...['right', 'bottom'].map(k => ({
      label: k === 'right' ? 'Split to the right' : 'Split below',
      icon: ui[k === 'right' ? 'columns-2' : 'panel-bottom'],
      run: () => split(k, id, g),
    })),
    ...(t.kind === 'file'
      ? [
          '-',
          {
            label: 'Show it in the files',
            icon: ui['folder-open'],
            run: () => {
              show('files');
              T.reveal(t.place, t.path, true);
            },
          },
          { label: 'Ask about this file', icon: ui['messages-square'], run: () => hub.askFile(t.place, t.path) },
          {
            label: 'Copy the path',
            icon: ui.copy,
            run: () => navigator.clipboard.writeText(t.path).then(() => note('Copied')),
          },
        ]
      : []),
  ]);
}
function split(side, id = wins.groups[wins.on].on, g = wins.on) {
  const next = splitTab(wins, g, id, side, { copy: true });
  if (next === wins) return note('Four panes is the most.');
  set(next, true);
}

/* ---------- moving things ---------- */
function drag(e, start, move, end, cls = 'moving') {
  const x = e.clientX,
    y = e.clientY;
  let on_ = false,
    last = null;
  const mv = m => {
      if (!on_ && Math.hypot(m.clientX - x, m.clientY - y) < 5) return;
      if (!on_) {
        on_ = true;
        hideTip();
        start?.();
        document.body.classList.add(cls);
      }
      last = m;
      move(m);
    },
    up = m => {
      removeEventListener('pointermove', mv, true);
      removeEventListener('pointerup', up, true);
      removeEventListener('pointercancel', off, true);
      removeEventListener('keydown', esc_, true);
      document.body.classList.remove(cls);
      if (on_) {
        addEventListener('click', stop, { capture: true, once: true });
        setTimeout(() => removeEventListener('click', stop, true), 0);
        end(m && last);
      }
    },
    off = () => up(null),
    stop = c => {
      c.stopPropagation();
      c.preventDefault();
    },
    esc_ = k => {
      if (k.key === 'Escape') {
        k.stopPropagation();
        k.preventDefault();
        up(null);
      }
    };
  addEventListener('pointermove', mv, true);
  addEventListener('pointerup', up, true);
  addEventListener('pointercancel', off, true);
  addEventListener('keydown', esc_, true);
}
document.addEventListener('pointerdown', e => {
  if (e.button || !hub.id || !box().contains(e.target)) return;
  const tab = e.target.closest('.ideTab'),
    kind = e.target.closest('.ideKind'),
    bar = e.target.closest('.ideSplit'),
    grip = e.target.closest('.ideGrip');
  if (grip) {
    e.preventDefault();
    const k = grip.parentElement.dataset.dock,
      size = docks[k].size,
      low = k === 'low',
      way = low ? -1 : (k === 'main') !== on2right() ? 1 : -1,
      most = low ? body.parentElement.clientHeight * 0.75 : big() * 0.6;
    return drag(
      e,
      null,
      m => {
        docks[k].size = Math.round(
          Math.max(low ? 90 : 160, Math.min(most, size + way * (low ? m.clientY - e.clientY : m.clientX - e.clientX))),
        );
        grip.parentElement.style.setProperty('--dock', `${docks[k].size}px`);
        lay();
      },
      keepDocks,
      'dragging',
    );
  }
  if (bar) {
    e.preventDefault();
    const b = bar._bar,
      r = body.getBoundingClientRect(),
      t = wins.tree,
      from = b.dir === 'row' ? b.x : b.y;
    return drag(
      e,
      null,
      m => {
        wins = {
          ...wins,
          tree: pull(t, b, (b.dir === 'row' ? m.clientX - r.left : m.clientY - r.top) - from + b.got[b.i]),
        };
        lay();
      },
      keepWins,
      'dragging',
    );
  }
  if (kind) {
    const t = kind.dataset.t;
    let ghost,
      zones = {},
      to = null,
      place = Infinity;
    return drag(
      e,
      () => {
        ghost = node(`<div class="ideGhost">${ui[TOOL[t][1]]}${TOOL[t][0]}</div>`);
        document.body.append(ghost);
        for (const k of ['main', 'far', 'low']) {
          const el = at(`[data-dock=${k}]`);
          zones[k] = el.hidden ? node(`<div class="ideZone" data-z="${k}"></div>`) : el;
          if (el.hidden) at('.ideBody').append(zones[k]);
        }
      },
      m => {
        ghost.style.transform = `translate(${m.clientX + 10}px, ${m.clientY + 8}px)`;
        to = null;
        for (const [k, el] of Object.entries(zones)) {
          const r = el.getBoundingClientRect(),
            hit = !to && m.clientX >= r.left && m.clientX <= r.right && m.clientY >= r.top && m.clientY <= r.bottom;
          el.classList.toggle('ideInto', hit);
          if (hit) {
            to = k;
            const l = [...el.querySelectorAll('.ideKind')];
            place = l.findIndex(b => m.clientX < b.getBoundingClientRect().left + b.offsetWidth / 2);
            if (place < 0) place = Infinity;
          }
        }
      },
      done => {
        ghost.remove();
        for (const el of Object.values(zones)) {
          el.classList.remove('ideInto');
          if (el.matches('.ideZone')) el.remove();
        }
        if (done && to) toolTo(t, to, place);
      },
    );
  }
  if (!tab || e.target.closest('.shut')) return;
  const id = tab.dataset.id,
    from = tab.closest('.ideWin').dataset.g;
  let ghost,
    mark,
    to = null;
  drag(
    e,
    () => {
      ghost = node(`<div class="ideGhost">${tab.firstElementChild.innerHTML}</div>`);
      mark = node('<div class="ideMark" hidden></div>');
      document.body.append(ghost, mark);
    },
    m => {
      ghost.style.transform = `translate(${m.clientX + 10}px, ${m.clientY + 8}px)`;
      to = null;
      const r = body.getBoundingClientRect(),
        put = (x, y, w, h, line) => {
          mark.hidden = false;
          mark.classList.toggle('line', !!line);
          Object.assign(mark.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
        };
      mark.hidden = true;
      const strip = document.elementFromPoint(m.clientX, m.clientY)?.closest?.('.ideTabs');
      if (strip) {
        const g = strip.closest('.ideWin').dataset.g,
          l = [...strip.querySelectorAll('.ideTab')];
        let i = l.findIndex(t => {
          const b = t.getBoundingClientRect();
          return m.clientX < b.left + b.width / 2;
        });
        if (i < 0) i = l.length;
        const b = (l[i] ?? l.at(-1)).getBoundingClientRect();
        to = { g, i };
        return put((l[i] ? b.left : b.right) - 1, b.top + 2, 2, b.height - 4, true);
      }
      const x = m.clientX - r.left,
        y = m.clientY - r.top;
      if (x < 0 || y < 0 || x > r.width || y > r.height) return;
      const got = landing(wins, from, id, x, y, r.width, r.height, LEAST);
      if (got?.box) {
        to = got;
        put(r.left + got.box.x + 4, r.top + got.box.y + 4, got.box.w - 8, got.box.h - 8);
      }
    },
    done => {
      ghost?.remove();
      mark?.remove();
      if (!done || !to) return;
      if (to.g) set(moveTab(wins, from, id, to.g, to.i), true);
      else if (to.how === 'in') set(moveTab(wins, from, id, to.on), true);
      else set(splitTab(wins, from, id, to.how, { beside: to.on }), true);
    },
  );
});
document.addEventListener('dblclick', e => {
  const g = e.target.closest?.('#studio .ideGrip'),
    b = e.target.closest?.('#studio .ideSplit'),
    t = e.target.closest?.('#studio .ideTab');
  if (g) {
    docks = docksOf({
      ...docks,
      [g.parentElement.dataset.dock]: { ...docks[g.parentElement.dataset.dock], size: undefined },
    });
    keepDocks();
    draw();
  }
  if (b) {
    wins = { ...wins, tree: pull(wins.tree, b._bar, b._bar.both / 2) };
    keepWins();
    lay();
  }
  if (t) {
    wins = pinTab(wins, t.dataset.id);
    keepWins();
    drawTabs();
  }
});
const toolTo = (t, k, i) => {
  const was = dockOf(docks, t);
  docks = moveTool(docks, t, k, i);
  if (was !== k) home();
  keepDocks();
  draw();
};
function arrange(b) {
  const side = { main: on2right() ? 'right' : 'left', far: on2right() ? 'left' : 'right', low: 'below' };
  menu(
    b,
    [
      { head: 'Tools' },
      ...Object.entries(TOOL).map(([t, [name, icon]]) => {
        const k = dockOf(docks, t),
          up = docks[k].open && docks[k].on === t;
        return {
          label: name,
          sub: `${up ? 'Showing' : 'Hidden'}, ${side[k] === 'below' ? 'below' : `on the ${side[k]}`}`,
          icon: ui[icon],
          run: () =>
            menu(
              b,
              [
                { head: name },
                { label: up ? 'Hide' : 'Show', icon: ui.eye, run: () => show(t, !up) },
                ...['main', 'far', 'low']
                  .filter(x => x !== k)
                  .map(x => ({
                    label: side[x] === 'below' ? 'Move it below' : `Move it to the ${side[x]}`,
                    icon: ui[DOCK[side[x] === 'left' ? 'main' : side[x] === 'right' ? 'far' : 'low']],
                    run: () => toolTo(t, x),
                  })),
              ],
              { end: true },
            ),
        };
      }),
      '-',
      {
        label: 'Everything back in its place',
        icon: ui['undo-2'],
        run: () => {
          home();
          docks = docksOf(null);
          keepDocks();
          set({
            ...fresh(),
            groups: { g1: { tabs: ids(wins.tree).flatMap(g => wins.groups[g].tabs), on: wins.groups[wins.on].on } },
          });
        },
      },
      { label: 'Settings of the code view', icon: ui.settings, run: () => hub.settings() },
    ],
    { end: true },
  );
}

/* ---------- the line at the bottom ---------- */
function foot() {
  const el = at('.ideFoot');
  if (!el) return;
  el.hidden = !on('status');
  if (el.hidden) return;
  const { code: c } = codeState(),
    p = placeOf(hub.place),
    d = hub.front(),
    s = sheetNow(),
    n = T.filesOf().length,
    bad = T.badCount(),
    i = s?.at?.(),
    st = d?.dirty ? (d.saving ? 'Saving' : 'Not saved') : '';
  setHtml(
    el,
    `${c?.repo ? (hub.place ? `<span class="fBit">${ui['git-branch']}<span class="cut">${esc(p?.branch ?? '')}</span></span>` : `<button class="fBit" data-do="codeBranch" data-tip="Branches">${ui['git-branch']}<span class="cut">${esc(c.branch || 'No branch')}</span></button>`) : ''}${n ? `<button class="fBit" data-ide="show" data-t="changes">${n} changed</button>` : ''}${!hub.place && c?.ahead && !c.own ? `<button class="fBit" data-do="codePush" data-tip="Send ${c.ahead} ${c.ahead === 1 ? 'commit' : 'commits'} to where this project is shared">${ui['arrow-up-from-line']}${c.ahead}</button>` : ''}${bad ? `<button class="fBit bad" data-ide="show" data-t="checks">${ui['circle-alert']}${bad} ${bad === 1 ? 'problem' : 'problems'}</button>` : ''}<span class="grow"></span>${d?.state === 'text' && i ? `${because.w && whySays(because.w) ? `<button class="fBit fWhy" data-ide="why" data-tip="What this line is for">${ui['message-circle']}<span class="cut">${esc(whySays(because.w))}</span></button>` : ''}${st ? `<button class="fBit" data-ide="save" data-tip="Save">${st}</button>` : ''}<button class="fBit fAt" data-ide="line" data-tip="Go to a line">${where(i)}</button><span class="fBit fLang">${esc(typeName(d.path))}</span>` : ''}`,
  );
}
const where = i =>
  i.chars
    ? `${i.chars.toLocaleString()} selected${i.many > 1 ? ` in ${i.many} places` : ''}`
    : i.many > 1
      ? `${i.many} cursors`
      : `Line ${i.line}, ${i.col}`;
// Which words of the user the line under the cursor was written for. Asked once the cursor rests, and only for what is saved.
const because = { k: '', w: null, t: 0 };
let whySays = () => '',
  whyPage = null;
const wonder = (d, i) => {
  const k = `${d.place}\n${d.path}\n${i.line}\n${d.rev ?? d.hash ?? ''}`;
  if (k === because.k) return;
  clearTimeout(because.t);
  because.k = k;
  if (!d.dirty)
    because.t = setTimeout(async () => {
      whyPage ??= await import('./asked.js');
      whySays = whyPage.whySays;
      const w = await whyPage.whyOf(hub.id, d.place, d.path, i.line, d.rev ?? d.hash ?? '');
      if (because.k !== k) return;
      because.w = w;
      foot();
    }, 350);
  else if (because.w) {
    because.w = null;
    foot();
  }
};
hub.at = (d, i) => {
  if (d !== hub.front()) return;
  wonder(d, i);
  const b = at('.fAt');
  if (b) {
    b.textContent = where(i);
    at('.ideFoot')._html = null;
  } else foot();
};

/* ---------- opening by name ---------- */
export function quick(start = '') {
  const b = $('palette');
  if (b.open) b.close();
  if (!hub.id) return;
  const place = hub.place,
    doc = hub.front(),
    sheet = sheetNow();
  b.innerHTML = `<label class="find">${ui.search}<input placeholder="${start ? 'Go to a line' : `Open a file of ${esc(placeName(placeOf(place)))}`}" aria-label="Open a file by its name" autocomplete="off" spellcheck="false"></label><div class="results scroll"></div>`;
  const i = b.querySelector('input'),
    out = b.querySelector('.results');
  i.value = start;
  let l = [],
    n = 0;
  if (!T.treeOf(place)?.files) T.load(place).then(() => b.open && draw_());
  const near = lately
      .map(readTab)
      .filter(t => t.place === place && t.path !== doc?.path)
      .map(t => t.path),
    row = (f, k) => {
      const [name, dir] = splitPath(f.path),
        cut = f.path.length - name.length,
        on_ = new Set(f.at),
        lit = (s, o) => [...s].map((c, j) => (on_.has(o + j) ? `<b>${esc(c)}</b>` : esc(c))).join(''),
        who_ = D.facesIn(place, f.path);
      return `<button class="opt${k === n ? ' on' : ''}" data-n="${k}">${typeIcon(f.path)}<span class="grow cut">${lit(name, cut)}<small>${lit(dir, 0)}</small></span>${who_.map(x => face(person(x), 'tiny')).join('')}</button>`;
    };
  const draw_ = () => {
    const a = aim(i.value);
    if (!a.name && a.line) {
      l = [];
      out.innerHTML =
        doc && sheet
          ? `<button class="opt on" data-line="${a.line}">${ui['arrow-right'] ?? ui['chevron-right']}<span class="grow">Line ${Math.min(a.line, sheet.at().lines).toLocaleString()} of ${esc(splitPath(doc.path)[0])}</span></button>`
          : '';
      return;
    }
    l = findFiles(T.paths(place), a.name, 40, near);
    n = Math.max(0, Math.min(n, l.length - 1));
    out.innerHTML = l.length
      ? `${!a.name && near.length ? '<h4>Lately</h4>' : ''}${l
          .map(
            (f, k) =>
              (!a.name &&
              near.length &&
              k ===
                Math.min(
                  near.length,
                  l.findIndex(x => !near.includes(x.path)),
                ) &&
              k
                ? '<h4>All files</h4>'
                : '') + row(f, k),
          )
          .join('')}`
      : i.value === ':'
        ? `<p class="quiet pad">${sheet ? `A number from 1 to ${sheet.at().lines.toLocaleString()}` : 'No file is open.'}</p>`
        : `<p class="quiet pad">${a.name ? 'No file by that name.' : 'Type a part of its name.'}</p>`;
    out.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  };
  const go = (k, beside) => {
    const a = aim(i.value);
    b.close();
    if (!a.name && a.line) {
      sheet?.go(a.line, a.col || 1);
      return sheet?.focus();
    }
    const f = l[k];
    if (f) hub.open(f.path, { place, line: a.line, col: a.col || 1, beside });
  };
  i.oninput = () => {
    n = 0;
    draw_();
  };
  b.onkeydown = e => {
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      n = (n + (e.key === 'ArrowDown' ? 1 : l.length - 1)) % Math.max(1, l.length);
      draw_();
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      go(n, e.metaKey || e.ctrlKey);
    }
  };
  b.onclick = e => {
    if (e.target === b) return b.close();
    const x = e.target.closest('.opt');
    if (x) go(+(x.dataset.n ?? 0), e.metaKey || e.ctrlKey);
  };
  draw_();
  b.showModal();
  i.focus();
  i.setSelectionRange(9, 9);
}
hub.quick = quick;

/* ---------- asking about a piece of it ---------- */
document.addEventListener('mousedown', e => {
  if (e.target.closest?.('#stAsk')) e.preventDefault();
}); // the editor keeps what is selected
const askBtn = () =>
  $('stAsk') ??
  box().appendChild(
    node(
      `<div id="stAsk" hidden><button data-ide="ask">${ui['messages-square']}Ask about this</button><button data-ide="askWho" aria-haspopup="menu" aria-label="Ask one of them">${ui['chevron-down']}</button></div>`,
    ),
  );
function ask(x) {
  if (x?.now) {
    chosen = x;
    return send();
  }
  if (!x && (!$('stAsk') || ($('stAsk').hidden && !chosen))) return;
  const b = askBtn();
  if (!x?.text.trim() || !x.box || x.text.length < 2) {
    chosen = null;
    b.hidden = true;
    return;
  }
  chosen = x;
  const r = box().getBoundingClientRect();
  b.hidden = false;
  b.style.left = `${Math.max(8, Math.min(r.width - b.offsetWidth - 12, x.box.left - r.left))}px`;
  b.style.top = `${Math.min(r.height - 60, x.box.bottom - r.top + 6)}px`;
}
hub.ask = ask;
function send(name) {
  const x = chosen;
  if (!x) return;
  const p = placeOf(x.place),
    where_ = p?.id ? ` (${placeName(p)}, in ${p.dir})` : '';
  pick(`code:${x.path}:${x.from}`, {
    kind: 'quote',
    text: `In ${x.path}${where_}, ${x.from === x.to ? `line ${x.from}` : `lines ${x.from} to ${x.to}`}:\n${x.text.slice(0, 4000)}`,
  });
  if (name && !$('text').value.includes(`@${name}`)) insert(`@${name} `);
  askBtn().hidden = true;
  if (dockOf(docks, 'chat') && narrow) over = '';
  $('text').focus();
}
hub.askFile = (place, path) => {
  if (secretish(path)) return note('That file may hold secrets, so it is not sent along.');
  const p = placeOf(place);
  pick(`file:${place}:${path}`, {
    kind: 'quote',
    text: `The file ${path}${p?.id ? ` (${placeName(p)}, in ${p.dir})` : ''}`,
  });
  $('text').focus();
};
const spot = node('<i class="ideSpot" aria-hidden="true"></i>');
hub.spot = e => {
  if (!spot.isConnected) document.body.append(spot);
  Object.assign(spot.style, { left: `${e.clientX}px`, top: `${e.clientY}px` });
  return spot;
};

/* ---------- what the buttons do ---------- */
const g_ = b => b.closest('.ideWin')?.dataset.g ?? wins.on,
  ACT = {
    ...T.SIDE,
    quick: () => quick(),
    line: () => quick(':'),
    why: b => because.w && whyPage.whyCard(b, because.w),
    dock: b => flipDock(b.dataset.k),
    arrange,
    tool: b => {
      const t = b.dataset.t;
      show(t);
    },
    show: b => show(b.dataset.t),
    save: () => D.save(hub.front()),
    compare: b => {
      const d = groups.get(g_(b))?.doc;
      if (d) D.compare(d, d.compare ? null : {});
    },
    tab: b => {
      const g = g_(b);
      set({ ...wins, on: g, groups: { ...wins.groups, [g]: { ...wins.groups[g], on: b.dataset.id } } }, true);
    },
    shutTab: b => shutTab(b.dataset.id, g_(b), b),
    split: b => {
      const g = g_(b);
      menu(
        b,
        [
          {
            label: 'To the right',
            icon: ui['columns-2'],
            key: keysFor('codesplit'),
            run: () => split('right', wins.groups[g].on, g),
          },
          { label: 'Below', icon: ui['panel-bottom'], run: () => split('bottom', wins.groups[g].on, g) },
        ],
        { end: true },
      );
    },
    crumb: b => {
      show('files');
      T.reveal(b.dataset.place, `${b.dataset.p}/x`, true);
    },
    ask: () => send(),
    askWho: b =>
      menu(b, [
        { head: 'Ask only' },
        ...S.cur.seats
          .filter(s => !s.away)
          .map(s => ({ label: s.name, icon: face(s, 'tiny'), run: () => send(s.name) })),
      ]),
    shut: b => {
      const g = g_(b);
      shutTab(wins.groups[g].on, g, b);
    },
  };
document.addEventListener('click', e => {
  const b = e.target.closest('#studio [data-ide]');
  if (!b || b.disabled || !hub.id) return;
  const k = b.dataset.ide,
    d = D.DOC_DO[k] && b.closest('.ideDoc')?._doc;
  if (d) return D.DOC_DO[k](d, b);
  ACT[k]?.(b);
});
document.addEventListener('auxclick', e => {
  const b = e.button === 1 && e.target.closest('#studio .ideTab');
  if (b) {
    e.preventDefault();
    shutTab(b.dataset.id, g_(b), b);
  }
});
document.addEventListener(
  'contextmenu',
  e => {
    if (!hub.id) return;
    const t = e.target.closest?.('#studio .ideTab'),
      k = e.target.closest?.('#studio .ideKind');
    if (t) {
      e.preventDefault();
      e.stopImmediatePropagation();
      tabMenu(hub.spot(e), t.dataset.id, g_(t));
    }
    if (k) {
      e.preventDefault();
      e.stopImmediatePropagation();
      arrange(hub.spot(e));
    }
  },
  true,
);
document.addEventListener('mousedown', e => {
  if (e.button === 1 && e.target.closest?.('#studio .ideTab')) e.preventDefault();
});
export const IDE_DO = {
  ...GRID_DO,
  studioOne: b => set(openTab(wins, b.dataset.id ? `who:${b.dataset.id}` : 'all', { peek: false })),
};
// By key. Each says whether it did something, so a key that has nothing to do here is left alone.
export const IDE_CMD = {
  codefiles: () => toggleTool('files'),
  codefind: () => toggleTool('find'),
  codechanges: () => toggleTool('changes'),
  codechecks: () => toggleTool('checks'),
  codesplit: () => split('right'),
  codecompare: () => {
    const d = hub.front();
    if (d) D.compare(d, d.compare ? null : {});
  },
  codenext: () => sheetNow()?.hop(1),
  codeprev: () => sheetNow()?.hop(-1),
  hitnext: () => T.stepHit(1),
  hitprev: () => T.stepHit(-1),
  tabnext: () => cycle(1),
  tabprev: () => cycle(-1),
  tabshut: () => shutTab(wins.groups[wins.on].on),
  tabback: () => {
    const id = closed.pop();
    if (id) {
      const t = readTab(id);
      hub.open(t.path, { place: t.place });
    }
  },
};
export const ideOn = () => !!hub.id;
// Finding in the file you are in, unless the conversation is what you are in.
export const findIn = () => {
  const s = sheetNow();
  if (!s || document.activeElement?.closest('[data-tool=chat]')) return false;
  s.find();
  return true;
};
