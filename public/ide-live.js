// Everyone at work: the file each of them has open, filling up while they write it. All of them side by side, or one you follow.
import { loader, esc, ui, ib, face, person, setHtml, calm, menu, node } from './core.js';
import { cnt, hub, placeAt, who } from './ide-hub.js';
import { splitPath } from './ide-core.js';
const FRESH = 3 * 60_000,
  STAY = 900,
  WORDS = {
    write: 'Writing',
    file: 'Writing',
    run: 'Running',
    browser: 'In the browser',
    ask: 'Waiting for you',
    think: 'Thinking',
  },
  count = f => (f.gone ? '<span class="cnt"><del>Gone</del></span>' : cnt(f.add, f.del));
export const feed = { files: new Map(), people: [], ready: false, typed: new Map() },
  grids = new Set();
let source = null;
const info = id => feed.people.find(p => p.id === id),
  typing = id => Date.now() - (feed.typed.get(id) ?? 0);
export const busy = id => !!info(id)?.doing || typing(id) < 2500;
export const latest = id =>
  [...feed.files.values()].filter(f => f.by[0] === id && !f.gone).sort((a, b) => b.at - a.at)[0];
export const saying = id => {
  const i = info(id),
    d = typing(id) < 1500 ? 'write' : i?.doing;
  return WORDS[d] ?? (i?.job ? 'Between steps' : 'Done');
};
// Who gets a place: whoever is making something now or did a moment ago. They keep their place, so nothing jumps around.
let order = [];
export function shown() {
  const now = Date.now(),
    last = id => Math.max(0, ...[...feed.files.values()].filter(f => f.by[0] === id).map(f => f.at));
  let l = feed.people
    .map(p => p.id)
    .filter(id => {
      const i = info(id);
      return i.job || (i.doing && i.doing !== 'think') || now - last(id) < FRESH;
    });
  if (!l.length)
    l = feed.people
      .map(p => p.id)
      .filter(id => last(id))
      .sort((a, b) => last(b) - last(a))
      .slice(0, 2);
  order = [...order.filter(id => l.includes(id)), ...l.filter(id => !order.includes(id))];
  return order.slice(0, 6);
}
// Who is in a file right now: it is the last one they touched, and they are still at it.
export const inside = k => {
  const f = feed.files.get(k);
  return f ? f.by.filter(id => id !== 'user' && busy(id) && latest(id)?.k === k) : [];
};

export function listen(id, disk) {
  hush();
  source = new EventSource(`/api/threads/${id}/live`);
  const mine = source,
    on = (t, f) =>
      source.addEventListener(t, e => {
        if (source === mine) f(JSON.parse(e.data));
      });
  on('all', d => {
    feed.people = d.people;
    feed.files = new Map(d.files.map(f => [f.k, f]));
    const again = feed.ready;
    feed.ready = true;
    for (const g of grids)
      for (const p of g.panes.values()) {
        const f = feed.files.get(p.k);
        if (!f) g.empty(p);
        else if (p.ed && p.ed.doc !== f.text) p.ed.open(f.path, f.base, f.text);
      }
    if (again) disk({ all: true });
    hub.soon();
  });
  on('people', d => {
    feed.people = d.people;
    for (const g of grids) for (const p of g.panes.values()) if (!busy(p.id)) p.ed?.still();
    hub.soon();
  });
  on('file', changed);
  on('disk', disk);
  on('drop', ({ k }) => {
    feed.files.delete(k);
    for (const g of grids)
      for (const p of g.panes.values())
        if (p.k === k) {
          p.pin = false;
          g.empty(p);
        }
    hub.soon();
  });
}
export function hush() {
  source?.close();
  source = null;
  feed.files = new Map();
  feed.people = [];
  feed.ready = false;
  feed.typed.clear();
  order = [];
}

function changed(e) {
  let f = feed.files.get(e.k);
  const fresh = !f,
    before = fresh ? (e.base ?? '') : f.text,
    next = fresh ? e.put : before.slice(0, e.from) + e.put + before.slice(e.from + e.cut),
    was = f?.by[0];
  f = {
    ...f,
    ...e,
    base: e.base ?? f?.base ?? '',
    path: e.path ?? f.path,
    title: e.title ?? f?.title ?? '',
    text: next,
  };
  feed.files.set(e.k, f);
  const id = f.by[0];
  if (id && !e.quiet) feed.typed.set(id, Date.now());
  if (!e.quiet)
    for (const g of grids)
      for (const p of g.panes.values()) {
        const mine = p.id === id,
          here = p.k === f.k;
        if (!here && (!mine || p.pin || (p.typing && Date.now() - p.typing < STAY && feed.files.get(p.k)?.typing)))
          continue;
        if (!g.up) {
          p.k = '';
          continue;
        }
        if (!here) {
          g.load(p, f, before);
          if (!p.ed) continue;
        }
        p.typing = Date.now();
        p.ed.write(...(here && !fresh ? [e.from, e.cut, e.put] : [0, before.length, next]), who(id), {
          play: !e.typing && !calm() && !document.hidden,
          follow: () => p.follow,
        });
        clearTimeout(p.rest);
        p.rest = setTimeout(() => {
          p.ed?.still();
          hub.soon();
        }, 2500);
      }
  if (fresh || was !== id || !f.typing) hub.soon();
}

// Panes of people. With `only` it is one of them, wherever they go.
export class Grid {
  constructor(host, only = '') {
    this.host = host;
    this.only = only;
    this.panes = new Map();
    this.up = true;
    this.changes = localStorage['studio:changes'] === '1';
    host.classList.add('stGrid');
    host._grid = this;
    grids.add(this);
  }
  end() {
    for (const p of this.panes.values()) this.drop(p);
    this.panes.clear();
    grids.delete(this);
    this.host._grid = null;
  }
  drop(p) {
    clearTimeout(p.rest);
    p.ed?.end();
    p.el.remove();
  }
  empty(p) {
    p.ed?.end();
    p.ed = null;
    p.k = '';
    p.el.querySelector('.stEd').innerHTML = '';
  }
  load(p, f, text = f.text) {
    if (!hub.kit) return;
    p.k = f.k;
    p.follow = true;
    if (!p.ed) {
      const el = p.el.querySelector('.stEd');
      el.innerHTML = '';
      p.ed = new hub.kit.Editor({
        parent: el,
        onScroll: () => {
          if (p.follow && busy(p.id)) {
            p.follow = false;
            hub.soon();
          }
        },
        onPick: x => hub.ask(x && { ...x, path: feed.files.get(p.k)?.path ?? '', from: x.from }),
      });
    }
    p.ed.compare(this.changes);
    p.ed.open(f.path, f.base, text);
  }
  draw() {
    if (!this.up) return;
    const list = this.only ? [this.only] : shown(),
      grid = this.host;
    for (const [id, p] of this.panes)
      if (!list.includes(id)) {
        this.drop(p);
        this.panes.delete(id);
      }
    if (!list.length) {
      setHtml(
        grid,
        feed.ready
          ? `<div class="empty">${ui['file-pen']}<b>Nobody is writing yet</b><p>When someone changes a file it opens here, and you see it as they write.</p></div>`
          : loader(),
      );
      grid.style.setProperty('--n', 1);
      return;
    }
    if (grid._html) {
      grid.innerHTML = '';
      grid._html = '';
    }
    const w = grid.clientWidth || 900,
      n = list.length;
    grid.style.setProperty('--n', Math.max(1, Math.min(n < 2 ? 1 : n < 5 ? 2 : 3, Math.floor(w / 300))));
    list.forEach((id, i) => {
      let p = this.panes.get(id);
      if (!p) {
        p = {
          id,
          el: node(
            '<section class="stPane"><header></header><div class="stEd"></div><div class="stCmd" hidden></div></section>',
          ),
          k: '',
          follow: true,
          pin: false,
          typing: 0,
        };
        this.panes.set(id, p);
      }
      if (grid.children[i] !== p.el) grid.insertBefore(p.el, grid.children[i] ?? null);
      const f = feed.files.get(p.k) ?? latest(id);
      if (f && p.k !== f.k) this.load(p, f);
      this.paint(p, f);
    });
  }
  paint(p, f) {
    const s = person(p.id),
      i = info(p.id),
      name = f ? splitPath(f.path)[0] : '',
      on = busy(p.id),
      id = esc(p.id);
    p.el.style.setProperty('--by', who(p.id).color);
    p.el.classList.toggle('busy', on);
    p.el.dataset.id = p.id;
    setHtml(
      p.el.querySelector('header'),
      `${s ? face(s, 'small') : ui['file-text']}<span class="stName"><b class="cut">${esc(who(p.id).name)}</b><small class="cut">${on ? `<span class="shine">${saying(p.id)}</span>` : saying(p.id)}${i?.job ? `<span class="stJob"> · ${esc(i.job)}</span>` : ''}</small></span>${f ? `<button class="stFile" data-do="studioFiles" data-id="${id}" data-tip="${esc(f.path)}"><span class="cut">${esc(name)}</span>${ui['chevron-down']}</button>${count(f)}` : ''}${on && !p.follow && p.ed ? `<button class="btn sm" data-do="studioFollow" data-id="${id}">${ui['arrow-down']}Follow</button>` : ''}${f ? ib('file-diff', this.changes ? 'Show the file as it is' : 'Show what changed', `data-do="studioDiff" aria-pressed="${this.changes}"`) : ''}${f && !f.gone && fileOf(f) ? ib('file-pen', 'Open the file here', `data-do="studioOpen" data-k="${esc(f.k)}"`) : ''}${this.only ? '' : ib('maximize', `Follow only ${who(p.id).name}`, `data-do="studioOne" data-id="${id}"`)}`,
    );
    if (!f)
      setHtml(
        p.el.querySelector('.stEd'),
        `<p class="stNone">${esc(i?.doing === 'think' ? 'Reading and thinking. Nothing written yet.' : i?.doing === 'run' ? 'Running a command. Nothing written yet.' : 'Nothing written yet.')}</p>`,
      );
    else p.el.querySelector('.stEd')._html = null;
    const c = p.el.querySelector('.stCmd'),
      r = i?.run,
      live = r && (r.state === 'running' || Date.now() - Date.parse(r.at) < FRESH);
    c.hidden = !live;
    if (live)
      setHtml(
        c,
        `<button data-do="studioCmd" data-id="${id}" aria-expanded="${!!p.out}">${ui.terminal}<code class="cut${r.state === 'running' ? ' shine' : ''}">${esc(r.title.replace(/^cd ("[^"]*"|'[^']*'|\S+)\s*(&&|;|\n)\s*/, ''))}</code><small>${r.state === 'running' ? 'Running' : r.state === 'waiting' ? 'Waiting for you' : r.state === 'done' && !r.code ? 'Done' : r.code ? `Ended with ${r.code}` : r.state === 'failed' ? 'Did not work' : 'Stopped'}</small></button>${p.out ? `<pre class="scroll">${esc(r.out || (r.state === 'running' ? 'No output yet.' : 'No output.'))}</pre>` : ''}`,
      );
    const pre = c.querySelector('pre');
    if (pre) pre.scrollTop = pre.scrollHeight;
  }
}
// The folder and the path a file of theirs is at, for opening it as a file of your own.
export const fileOf = f => {
  const k = f.k.replaceAll('\\', '/'),
    rel = f.path.replaceAll('\\', '/'),
    p = placeAt(k.slice(0, -rel.length - 1));
  return p && k.endsWith(`/${rel}`) ? { place: p.id, path: rel } : null;
};
export const keyOf = (place, path) => {
  const p = hub.places.find(p => p.id === place);
  return p
    ? [...feed.files.keys()].find(
        k => k.length === p.dir.length + path.length + 1 && k.replaceAll('\\', '/') === `${p.dir}/${path}`,
      )
    : '';
};
const at = b => b.closest('.stGrid')?._grid,
  pane = b => at(b)?.panes.get(b.dataset.id);
export const GRID_DO = {
  studioDiff: b => {
    const g = at(b);
    if (!g) return;
    g.changes = !g.changes;
    localStorage['studio:changes'] = g.changes ? '1' : '0';
    for (const p of g.panes.values()) p.ed?.compare(g.changes);
    g.draw();
  },
  studioCmd: b => {
    const p = pane(b);
    if (p) {
      p.out = !p.out;
      at(b).draw();
    }
  },
  studioFollow: b => {
    const p = pane(b),
      g = at(b);
    if (!p) return;
    p.follow = true;
    p.pin = false;
    const f = latest(p.id);
    if (f && f.k !== p.k) g.load(p, f);
    p.ed?.toCaret();
    g.draw();
  },
  studioOpen: b => {
    const f = feed.files.get(b.dataset.k),
      to = f && fileOf(f);
    if (to) hub.open(to.path, { place: to.place });
  },
  studioFiles: b => {
    const id = b.dataset.id,
      g = at(b),
      l = [...feed.files.values()]
        .filter(f => f.by.includes(id))
        .sort((x, y) => y.at - x.at)
        .slice(0, 20);
    menu(
      b,
      l.map(f => ({
        label: splitPath(f.path)[0],
        sub: `${splitPath(f.path)[1] || 'Top folder'}${f.gone ? ', removed' : `, +${f.add} −${f.del}`}`,
        on: g.panes.get(id)?.k === f.k,
        run: () => {
          const p = g.panes.get(id);
          if (!p) return;
          g.load(p, f);
          p.pin = f.k !== latest(id)?.k;
          p.follow = !p.pin;
          g.draw();
        },
      })),
    );
  },
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) for (const g of grids) for (const p of g.panes.values()) p.ed?.stop();
});
