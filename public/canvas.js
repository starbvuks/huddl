// The canvas: a board of everything visual that is being made, which fills itself. In the panel or wide, and one thing at a time on its own screen, with its versions and the comments on it, which whoever makes it hears at once.
import {
  askFile,
  S,
  $,
  esc,
  ui,
  ib,
  segs,
  setHtml,
  api,
  note,
  face,
  person,
  groupOf,
  ago,
  busyState,
  nameOf,
  manFace,
  menu,
  look,
  store,
} from './core.js';
import { closeReport } from './reports.js';
import { insert } from './app.js';
import { stage, onStage, shaped } from './stage.js';
import { beneath } from './reading.js';
import { wall } from './wall.js';
import { sizeOf } from './frames.js';
import { marks, tint } from './marks.js';
import { placeOf, strayed, madeOn } from './place.js';
const top = () => groupOf(S.cur).id,
  all = () => (S.cur?.sheets ?? []).filter(s => !s.gone).sort((a, b) => b.at.localeCompare(a.at)),
  past = () =>
    (S.cur?.sheets ?? []).filter(s => s.gone && !s.void).sort((a, b) => b.at.localeCompare(a.at) || b.rev - a.rev),
  left = s => s.notes.filter(n => !n.done),
  src = s => `/api/threads/${top()}/canvas/${s.id}?v=${s.rev}`,
  pic = (s, rev = s.rev, small = false) => `/api/threads/${top()}/canvas/${s.id}/${rev}${small ? '/s' : ''}`,
  still = s => !!(s.auto || s.file);
let open = null,
  tool = 'point',
  done = false,
  news = false;
// A page is laid out at its own width and then shown smaller, the way a screen looks from further away.
const fit = new ResizeObserver(l => {
    for (const e of l) scale(e.target);
  }),
  scale = el => {
    const f = el.querySelector('iframe');
    if (f && el.clientWidth) f.style.transform = `scale(${el.clientWidth / +el.dataset.w})`;
  };
const frame = s =>
  `<iframe sandbox="allow-scripts" title="${esc(s.title)}" src="${src(s)}" style="width:${s.w}px;height:${s.h}px" loading="lazy" tabindex="-1"></iframe>`;
const at = id =>
    S.cur.live.find(v => {
      const p = person(id);
      return p && v.id === p.id;
    }),
  busy = id => busyState(at(id));
// Who is changing it right now: they have it open, or were asked for something on it and are at work.
const working = s => {
  const l = S.cur.live
    .filter(
      v =>
        busyState(v) &&
        v.opened?.at(-1)?.startsWith('canvas') &&
        (v.opened.at(-1) === `canvas ${s.title}` || v.opened.at(-1) === `canvas ${s.id}`),
    )
    .map(v => nameOf(v.id));
  if (!l.length) for (const n of left(s)) if (n.to && !n.then && busy(n.to)) l.push(person(n.to)?.name ?? s.name);
  return [...new Set(l)];
};
const by = s => (s.by === 'user' ? 'You' : (person(s.by)?.name ?? s.name)),
  when = d => (ago(d) === 'now' ? 'just now' : `${ago(d)} ago`.replace(/^(\D.*) ago$/, '$1')),
  who = id => (['user', 'guest'].includes(id) ? manFace(id) : face(person(id) ?? { id }, 'small')),
  width = s => (s.page && sizeOf(s.w) !== 'desktop' ? `${sizeOf(s.w) === 'phone' ? 'Phone' : 'Tablet'}, ` : '');

/* ---------- the board ---------- */
// What is new since the user last looked here. While they look, it stays marked.
const saw = () => {
  try {
    return JSON.parse(store.canvasSeen ?? '{}');
  } catch {
    return {};
  }
};
let since = {},
  showing = '';
const looked = () => {
  const id = top(),
    l = saw();
  if (showing !== id) {
    showing = id;
    since[id] ??= l[id] ?? '';
  }
  l[id] = new Date().toISOString();
  store.canvasSeen = JSON.stringify(
    Object.fromEntries(
      Object.entries(l)
        .sort((a, b) => b[1].localeCompare(a[1]))
        .slice(0, 60),
    ),
  );
};
const fresh = s => s.last !== 'The user' && !!since[top()] && s.at > since[top()];
const leave = () => {
  if (showing) {
    delete since[showing];
    showing = '';
  }
};
let board = null;
const make = () =>
  (board ??= wall({
    src: (s, small) => pic(s, s.rev, small),
    raw: s => (still(s) ? null : frame(s)),
    label: s => {
      const on = working(s),
        n = left(s).length,
        t = on.length
          ? `<small class="cut shine">${esc(on[0])} is on it</small>`
          : `<small class="cut">${width(s)}${ago(s.at)}</small>`;
      return {
        html: `${fresh(s) ? '<i class="dot"></i>' : ''}${who(s.by)}<b class="cut">${esc(s.title)}</b>${t}${n ? `<span class="n">${ui['message-circle']}${n}</span>` : ''}`,
        says: `${width(s)}by ${by(s)}, ${when(s.at)}${n ? `, ${n} open comment${n > 1 ? 's' : ''}` : ''}`,
        fresh: s.id === newest()?.id,
      };
    },
    pins: (s, k) =>
      left(s)
        .map((n, i) =>
          !placeOf(n, s) || placeOf(n, s).y * k > 100
            ? ''
            : `<button class="cv-pin${n.then ? ' met' : ''}" data-c="${n.id}" tabindex="-1" style="left:${placeOf(n, s).x}%;top:${placeOf(n, s).y * k}%;--c:${tint(n)}" data-tip="${esc(n.text.slice(0, 160))}">${i + 1}</button>`,
        )
        .join(''),
    act: {
      open: (id, c) => {
        openIt(id);
        if (c) EASEL.sheetPin({ dataset: { c } });
      },
      spot: (id, text, p) => say(text, p, id),
      move: (id, x, y) => {
        const s = all().find(s => s.id === id);
        if (s) Object.assign(s, { x: Math.round(x), y: Math.round(y) });
        if (!S.guest) change(id, { do: 'move', x, y });
      },
    },
  }));
const newest = () => all().find(fresh);
export function drawCanvas() {
  if (!S.cur) return;
  const l = all(),
    box = $('canvas'),
    badge = $('tabs').querySelector('[data-v=canvas] .badge');
  if (!box.hidden) {
    news = false;
    looked();
  } else leave();
  badge.classList.toggle('quiet', news);
  setHtml(badge, news ? '<i></i>' : '');
  if (box.hidden) return drawEasel();
  const n = past().length;
  setHtml(
    $('paneBar'),
    `<span class="label">${l.length ? `${l.length} on the canvas` : ''}</span><span class="grow"></span>${n ? ib('history', 'Taken down earlier', 'data-do="sheetPast"') : ''}${ib('plus', 'Put a picture up', 'data-do="sheetAdd"')}`,
  );
  if (!l.length) {
    if (box.firstElementChild === board?.el) box._html = null;
    return setHtml(
      box,
      `<div class="empty">${ui.frame}<b>Nothing to look at yet</b><p>Pages, pictures and drawings show up here by themselves while they are being made. You can comment on any spot of them.</p><button class="btn" data-do="sheetAsk">Ask for a mock-up</button></div>`,
    );
  }
  const b = make();
  if (box.firstElementChild !== b.el) {
    box._html = null;
    box.replaceChildren(b.el);
  }
  b.draw(l, { newest: newest()?.id ?? null, id: top() });
  onStage({ box: b.el, by: b.zoom, reset() {}, fit: () => b.zoom(0) }, () => b.el.matches(':hover, :focus-within'));
  drawEasel();
}
// The panel turns to the canvas by itself for the first thing of a new piece of work, unless something else there is being used.
let used = 0;
if (!S.side && !S.pane)
  for (const k of ['pointerdown', 'wheel', 'keydown'])
    $('room')?.addEventListener(
      k,
      () => {
        used = Date.now();
      },
      { passive: true, capture: true },
    );
const appear = () => {
  const how = look('canvas.open');
  if (how === 'never' || S.side || S.pane || S.guest || open || !$('canvas').hidden) return;
  const off = document.body.classList.contains('noroom'),
    room = $('room');
  if (
    off ? how !== 'always' || innerWidth <= 1000 : room.matches(':hover, :focus-within') || Date.now() - used < 60_000
  )
    return;
  if (['settings', 'reader'].some(id => $(id) && !$(id).hidden) || document.querySelector('dialog[open]')) return;
  document.dispatchEvent(new CustomEvent('show-canvas'));
};
export function sheetChanged(s, was) {
  const first =
    !was && !s.gone && s.by !== 'user' && !all().some(x => x.id !== s.id && (x.of?.id ?? '') === (s.of?.id ?? ''));
  if (!s.gone && s.rev !== was?.rev && s.by !== 'user' && (first || news || !was?.auto)) news = true;
  if (first) appear();
  drawCanvas();
}

/* ---------- one of them, large ---------- */
export const easelOpen = () => !!open;
export function closeEasel(sure) {
  if (!open || (drop() && !sure)) return;
  open = null;
  layers = [];
  ver = null;
  aft = null;
  cmp = '';
  $('easel').hidden = true;
  beneath();
  $('easel').replaceChildren();
  if (!$('canvas').hidden && board) {
    board.el.querySelector(`[data-id="${last}"]`)?.focus({ preventScroll: true });
    drawCanvas();
  } else $('text').focus({ preventScroll: true });
}
const now = () => (S.cur?.sheets ?? []).find(s => s.id === open && !s.gone);
let big = null,
  last = '',
  ver = null,
  cmp = '',
  aft = null,
  cut = 50,
  talking = false, // the comments are open beside it
  had = 0; // ver: the version that is looked at, or compared with. aft: what it is compared to, when that is not the newest. cmp: '', slide or two
const openIt = id => {
    closeReport();
    open = last = id;
    drop();
    done = false;
    ver = null;
    aft = null;
    cmp = '';
    had = now() ? left(now()).length : 0;
    talking = had > 0;
    drawEasel();
  },
  before = s => (s.vers?.length > 1 ? s.vers.findLast(v => v.rev !== s.rev)?.rev : null);
// One change of it, as a message showed it: what it was, and what it became then.
export const openPair = (id, was, rev) => {
  openIt(id);
  const s = now(),
    has = r => !!r && !!s?.vers?.some(v => v.rev === r);
  if (!s) return false;
  if (has(was)) [cmp, ver, cut] = ['slide', was, 50];
  else if (has(rev) && rev !== s.rev) ver = rev;
  if (has(was) && has(rev) && rev !== s.rev) aft = rev;
  drawEasel();
  return true;
};
const after = s => s.vers?.find(v => v.rev === aft) ?? s;
const shown = s => {
  const vs = s.vers ?? [],
    v = cmp ? (vs.find(v => v.rev === (ver ?? before(s))) ?? null) : ver ? vs.find(v => v.rev === ver) : null;
  return v ?? null;
};
function sight(s) {
  const v = shown(s),
    img = (rev, w, h, name) =>
      `<div class="ez-one">${name ? `<span class="ez-cap">${esc(name)}</span>` : ''}<img alt="${esc(s.title)}" draggable="false" src="${pic(s, rev)}" style="aspect-ratio:${w} / ${h};background-image:url('${pic(s, rev, true)}')"></div>`;
  if (!cmp || !v) return `<div class="ez-view">${v ? img(v.rev, v.w, v.h) : img(s.rev, s.w, s.h)}</div>`;
  const then = `Before, ${when(v.at)}`,
    n = after(s),
    is = n === s ? 'Now' : `After, ${when(n.at)}`;
  if (cmp === 'two') return `<div class="ez-view two">${img(v.rev, v.w, v.h, then)}${img(n.rev, n.w, n.h, is)}</div>`;
  return `<div class="ez-view" style="--cut:${cut}%"><div class="ez-one"><span class="ez-cap right">${esc(is)}</span><img alt="${esc(s.title)}" draggable="false" src="${pic(s, n.rev)}" style="aspect-ratio:${n.w} / ${n.h}"><span class="ez-cap">${esc(then)}</span><div class="ez-was"><img alt="" draggable="false" src="${pic(s, v.rev)}" style="aspect-ratio:${v.w} / ${v.h}"></div><div class="ez-grip" role="slider" tabindex="0" aria-label="Before and now" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(cut)}"></div></div></div>`;
}
function strip(s) {
  const l = s.vers ?? [];
  if (l.length < 2) return '';
  const v = shown(s),
    on = r => (cmp ? r === v?.rev : r === (v?.rev ?? s.rev));
  return `<div class="ez-vers">${l.map((x, i) => `<button class="ez-ver" data-do="sheetVer" data-v="${x.rev}" aria-pressed="${on(x.rev)}" ${cmp && x.rev === after(s).rev ? 'disabled' : ''}><span class="pic" style="background-image:url('${pic(s, x.rev, true)}')"></span><span><b>${i === l.length - 1 ? 'Now' : i === 0 && x.rev === 1 ? 'First' : `Version ${i + 1}`}</b><small>${esc(person(x.by)?.name ?? x.name)}, ${ago(x.at)}</small></span></button>`).join('')}</div>${segs(
    'sheetCmp',
    cmp,
    [
      ['', 'One'],
      ['slide', 'Slide over'],
      ['two', 'Side by side'],
    ],
  )}`;
}
// What became of a comment, from what happened since. Nobody has to report it.
export function became(n, s, compare = true) {
  const name = esc(person(n.to)?.name ?? s.name),
    said = n.said ? `<p class="ez-said">${esc(n.said)}</p>` : '';
  if (n.done)
    return `${said}<div class="ez-then"><span>${ui.check}Settled${n.ended?.name ? ` by ${esc(n.ended.by === 'user' ? 'you' : n.ended.name)}` : ''}</span></div>`;
  if (n.then) {
    const can = s.vers?.some(v => v.rev === n.rev) && n.rev !== s.rev;
    return `${said}<div class="ez-then"><span>${ui.check}${name} changed it since</span>${can && compare ? `<button data-do="sheetThen" data-v="${n.rev}">Compare</button>` : ''}</div>`;
  }
  return n.to
    ? `${said}<div class="ez-then">${busy(n.to) ? `<span class="shine">${name} is on it</span>` : `<span>${name} knows</span>`}</div>`
    : said;
}
// A comment whose spot is not on the newest version shows a piece of the one it was made on, and opens it.
function was(n, s) {
  if (n.done || !strayed(n, s)) return '';
  const rev = madeOn(n, s),
    v = s.vers?.find(v => v.rev === rev);
  if (!v) return '<p class="ez-gone">Made on an older version that is not kept any more.</p>';
  const tall = (v.h / v.w) * 200;
  return `<button class="ez-spot" data-do="sheetVer" data-v="${rev}" data-tip="Open the version it was made on"><span style="background-image:url('${pic(s, rev)}');background-position:${Math.min(0, Math.max(100 - 200, 50 - 2 * n.x))}px ${Math.min(0, Math.max(64 - tall, 32 - (tall * n.y) / 100))}px"></span>Not on the newest version. This is what it was about.</button>`;
}
const old_ = s => shown(s)?.h ?? 0;
function drawEasel() {
  if (!open) return;
  const s = now(),
    box = $('easel');
  if (!s) return closeEasel();
  const l = all(),
    at = l.findIndex(x => x.id === s.id),
    fresh = !box.firstChild;
  if (fresh)
    box.innerHTML = `<button class="ez-go prev" data-do="sheetGo" data-v="-1" aria-label="The one before">${ui['chevron-left']}</button><div class="ez-win shaped" tabindex="-1"><header class="top"><div></div><span class="grow"></span><div class="zoomer"></div><div></div></header><div class="easel-in"><div class="ez-col"><div class="wallbox"><div class="wall"><div class="sheetframe"><div class="view"></div></div></div></div><div class="ez-strip" hidden></div></div><aside><div class="scroll"></div><form><textarea class="field" rows="1" maxlength="1200" placeholder="Comment on all of it"></textarea><button class="round" aria-label="Send">${ui['arrow-up']}</button></form></aside></div></div><button class="ez-go next" data-do="sheetGo" data-v="1" aria-label="The next one">${ui['chevron-right']}</button>`;
  const [back, card, on_] = box.children,
    [head, body] = card.children,
    [name, , zoom, tools] = head.children,
    [col, side] = body.children,
    [walls, foot] = col.children,
    wall = walls.firstElementChild,
    on = working(s),
    n = left(s).length;
  if (n > had) talking = true;
  had = n;
  back.disabled = at < 1;
  on_.disabled = at < 0 || at > l.length - 2;
  side.hidden = !talking;
  setHtml(
    name,
    `<b class="cut">${esc(s.title)}</b><small class="cut">${on.length ? `<span class="shine">${esc(on[0])} is changing it</span>` : `${esc(by(s))}${s.last && s.last !== s.name && s.last !== 'The user' ? `, last changed by ${esc(s.last)}` : ''}, ${width(s).toLowerCase()}${when(s.at)}`}</small>${l.length > 1 ? `<small class="ez-n">${at + 1} of ${l.length}</small>` : ''}`,
  );
  setHtml(
    tools,
    `${
      still(s)
        ? s.page?.url
          ? `<a class="btn" href="${esc(s.page.url)}" target="_blank" rel="noreferrer">${ui['external-link']}Open the page</a>`
          : s.doc
            ? `<button class="btn" data-do="report" data-id="${esc(s.doc)}">Open the document</button>`
            : ''
        : segs('sheetTool', tool, [
            ['point', 'Comment'],
            ['use', 'Try it'],
          ])
    }<button class="btn" data-do="sheetTalk">Talk about it</button><button class="btn ez-notes" data-do="sheetNotes" aria-pressed="${talking}" aria-label="Comments" data-tip="${talking ? 'Hide the comments' : 'Comments'}">${ui['message-square-plus']}${n || ''}</button>${ib('ellipsis', 'More', 'data-do="sheetMore"')}${ib('x', 'Close', 'data-do="sheetClose"')}`,
  );
  const f = wall.firstElementChild,
    v = f.firstElementChild,
    old = shown(s),
    drawn = s.vers?.some(v => v.rev === s.rev), // comments go on the very picture everyone else is shown, not on a page that may look different here
    flat = still(s) || !!old || !!cmp || (tool === 'point' && drawn),
    k = `${s.id} ${s.rev} ${cmp} ${old?.rev ?? ''} ${aft ?? ''} ${flat}`;
  f.classList.toggle('use', !flat && tool === 'use');
  f.classList.toggle('flat', flat);
  setHtml(foot, strip(s));
  foot.hidden = !foot.firstChild;
  card.classList.toggle('withnotes', talking);
  card.classList.toggle('versed', !foot.hidden);
  shaped(card, { w: s.w * (cmp === 'two' ? 2.08 : 1), h: Math.max(after(s).h, old_(s)), most: 2 });
  box.hidden = false;
  if (fresh) card.focus({ preventScroll: true });
  if (v._k !== k) {
    const same = v._k?.startsWith(`${s.id} `),
      y = same ? wall.scrollTop : 0;
    v._k = k;
    v.dataset.w = s.w;
    v.style.aspectRatio = flat ? '' : `${s.w} / ${s.h}`;
    v.innerHTML = flat ? sight(s) : frame(s);
    if (!flat && !drawn) fetch(pic(s)).catch(() => {}); // has its picture taken, which comes back as a change
    grip(v);
    lay(v, s);
    fit.observe(v);
    if (!wall._on) {
      wall._on = true;
      big = stage({
        box: wall,
        inner: f,
        bar: zoom,
        dims: () => {
          const x = now(),
            o = x && shown(x);
          return (
            x && {
              w: x.w * (cmp === 'two' ? 2.08 : 1),
              h: Math.max(after(x).h, o?.h ?? 0),
              most: 2,
              over: cmp ? 30 : 0,
            }
          );
        },
        sized: () => scale(v),
      });
    }
    if (!same || cmp !== v._cmp) big.reset();
    v._cmp = cmp;
    onStage(big);
    big.fit();
    if (same) wall.scrollTop = y;
    else wall.scrollTo(0, 0);
  }
  pins();
  foot.querySelector('[aria-pressed="true"].ez-ver')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const text = side.querySelector('textarea');
  side.querySelector('form').onsubmit = e => {
    e.preventDefault();
    say(text.value).then(ok => {
      if (ok) text.value = '';
    });
  };
  text.onkeydown = e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      side.querySelector('form').requestSubmit();
    }
  };
  const open_ = left(s),
    past_ = s.notes.filter(n => n.done),
    one = (n, i) =>
      `<div class="remark${n.done ? ' done' : ''}" data-c="${n.id}">${['user', 'guest'].includes(n.by) ? manFace(n.by) : face(person(n.by) ?? { id: n.by }, 'small')}<div class="grow"><b>${esc(['user', 'guest'].includes(n.by) ? nameOf(n.by) : (person(n.by)?.name ?? n.name))}</b>${placeOf(n, s) && !n.done ? `<span class="num">${i + 1}</span>` : ''}<time>${ago(n.at)}</time><p>${esc(n.text)}</p>${was(n, s)}${became(n, s)}</div>${ib(n.done ? 'undo-2' : 'check', n.done ? 'Open it again' : 'Settled', `data-do="sheetSettle" data-c="${n.id}" data-on="${!n.done}"`)}</div>`;
  setHtml(
    side.firstElementChild,
    `${open_.length ? open_.map(one).join('') : `<div class="empty">${ui['message-square-plus']}<b>No open comments</b><p>Click anywhere on it to say what you want there. ${esc(s.by === 'user' ? 'Everyone' : by(s))} hears it right away.</p></div>`}${past_.length ? `<button class="morebtn" data-do="sheetDone">${done ? 'Hide' : 'Show'} ${past_.length} settled</button>${done ? past_.toReversed().map(one).join('') : ''}` : ''}`,
  );
}
// Before and now under one line that is pushed across, with the mouse or the arrow keys.
function grip(v) {
  const g = v.querySelector('.ez-grip'),
    box = g?.closest('.ez-view');
  if (!g) return;
  const set = n => {
    cut = Math.min(100, Math.max(0, n));
    box.style.setProperty('--cut', `${cut}%`);
    g.setAttribute('aria-valuenow', Math.round(cut));
  };
  g.onpointerdown = e => {
    e.stopPropagation();
    g.setPointerCapture(e.pointerId);
    g.onpointermove = m => {
      const r = box.getBoundingClientRect();
      set((100 * (m.clientX - r.left)) / r.width);
    };
    g.onpointerup = g.onpointercancel = () => {
      g.onpointermove = null;
    };
  };
  g.onkeydown = e => {
    const d = { ArrowLeft: -4, ArrowRight: 4, Home: -100, End: 100 }[e.key];
    if (d) {
      e.preventDefault();
      set(cut + d);
    }
  };
}
// Every picture has its own layer of comments, exactly as large as it is. Next to an older version lie the comments that were made on that one.
let layers = [];
const pins = () => {
    for (const l of layers) l.draw();
  },
  drop = () => layers.map(l => l.drop()).includes(true);
function lay(v, s) {
  drop();
  const wall = v.closest('.wall'),
    old = shown(s)?.rev,
    on = [...v.querySelectorAll('.ez-one')];
  layers = (on.length ? on : [v]).map((el, i) => {
    const rev = old && cmp !== 'slide' && i === 0 ? old : aft;
    return marks({
      on: el,
      sheet: now,
      rev: () => rev ?? now()?.rev,
      send: (text, at) => say(text, { ...at, ...(rev ? { rev } : {}) }),
      pick: n => EASEL.sheetPin({ dataset: { c: n.id } }),
      ready: () => tool === 'point' && !big?.moved,
      within: wall,
    });
  });
}
async function say(text, at = {}, id = open) {
  if (text.trim().length < 2) return false;
  try {
    await api(`threads/${top()}/canvas`, { id, do: 'comment', text, x: at.x ?? null, y: at.y ?? null, rev: at.rev });
    return true;
  } catch (e) {
    note(e.message);
    return false;
  }
}
const change = (id, what) => api(`threads/${top()}/canvas`, { id, ...what }).catch(e => note(e.message));
$('easel').addEventListener('beside', () => closeEasel());
document.addEventListener('keydown', e => {
  const way = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (!way || !open || !$('reader').hidden || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.target.closest?.('input, textarea, select, [contenteditable], [role="slider"], .marking')) return;
  e.preventDefault();
  EASEL.sheetGo({ dataset: { v: way } });
});
export const EASEL = {
  sheetOpen: b => openIt(b.dataset.id),
  sheetClose: () => {
    drop();
    closeEasel();
  },
  sheetGo: b => {
    const l = all(),
      x = l[l.findIndex(s => s.id === open) + +b.dataset.v];
    if (x) openIt(x.id);
  },
  sheetNotes: () => {
    talking = !talking;
    drawEasel();
    if (talking) $('easel').querySelector('textarea').focus({ preventScroll: true });
  },
  sheetTool: b => {
    tool = b.dataset.v;
    drop();
    drawEasel();
  },
  sheetDone: () => {
    done = !done;
    drawEasel();
  },
  sheetVer: b => {
    const s = now(),
      n = +b.dataset.v;
    ver = !cmp && n === s.rev ? null : n;
    if (!cmp || n > (aft ?? n)) aft = null;
    drop();
    drawEasel();
  },
  sheetCmp: b => {
    cmp = b.dataset.v;
    if (!cmp) aft = null;
    if (cmp && ver === now().rev) ver = null;
    drop();
    drawEasel();
  },
  sheetThen: b => {
    ver = +b.dataset.v;
    cmp = 'slide';
    aft = null;
    drawEasel();
  },
  sheetSettle: b => change(open, { do: 'settle', comment: b.dataset.c, done: b.dataset.on === 'true' }),
  sheetPin: b => {
    const el = $('easel').querySelector(`.remark[data-c="${b.dataset.c}"]`);
    el?.scrollIntoView({ block: 'nearest' });
    el?.classList.remove('lit');
    void el?.offsetWidth;
    el?.classList.add('lit');
  },
  sheetTalk: () => {
    const s = now();
    drop();
    closeEasel();
    insert(`“${s.title}” on the canvas: `);
  },
  sheetAsk: () => insert('Put a mock-up on the canvas: '),
  sheetPast: b =>
    menu(
      b,
      past()
        .slice(0, 30)
        .map(s => ({
          label: s.title,
          sub: `${by(s)}, ${when(s.at)}`,
          icon: ui['undo-2'],
          run: () => {
            change(s.id, { do: 'restore' });
            note('Back on the canvas');
          },
        })),
      { end: true },
    ),
  sheetMore: b => {
    const s = now();
    menu(
      b,
      [
        ...(s.x != null
          ? [{ label: 'Put it back in its row', icon: ui.frame, run: () => change(s.id, { do: 'move', x: null }) }]
          : []),
        {
          label: 'Take it down',
          icon: ui['trash-2'],
          run: () => {
            change(s.id, { do: 'remove' });
            note('Taken off the canvas');
          },
        },
      ],
      { end: true },
    );
  },
  sheetAdd: () => {
    const id = top();
    askFile(
      async f => {
        try {
          const r = await fetch(`/api/threads/${id}/upload`, {
            method: 'POST',
            headers: { 'content-type': 'application/x-room-file', 'x-name': encodeURIComponent(f.name) },
            body: f,
          });
          if (!r.ok) throw new Error(await r.text());
          const file = await r.json();
          await api(`threads/${id}/canvas`, { do: 'add', title: f.name.replace(/\.\w+$/, ''), file });
        } catch (e) {
          note(e.message);
        }
      },
      { accept: 'image/*' },
    );
  },
};
