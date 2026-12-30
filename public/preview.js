// The web half of the Preview tab: an app or a page of the project, shown on any screen, with what is needed to see what is wrong with it and to say so. public/code.js decides what is shown; nothing of this exists while it is not looked at.
// The page is not trusted. It lies in a frame on an address of its own, and what its helper (public/preview-inside.js) says is only written down.
import { S, api, cmdKey, esc, groupOf, ib, loader, menu, node, note, setHtml, shut, store, ui } from './core.js';
import { DO, uploadAll } from './app.js';
import { openPair } from './canvas.js';
import { ICON, SIZES, fitAll, held, sizeBy, sizeNow, whereTo } from './preview-sizes.js';
import { asked, heard, news, sayEl, sayFound, sayLog, sayNet } from './preview-news.js';
import { drawDrawer } from './preview-drawer.js';

const LOOKS = { size: 'full', many: null, scheme: '', calm: false, lines: false };
let on = null; // what is shown right now
let wish = null; // where to go in another app that was typed in here
const spots = new Map(); // where somebody was in each app, for when they come back
const look = (() => {
  try {
    return { ...LOOKS, ...JSON.parse(store.previewLook ?? '{}') };
  } catch {
    return { ...LOOKS };
  }
})();
const keep = () => {
  const { size, w, h, turned, many, scheme, calm, tall } = look;
  store.previewLook = JSON.stringify({ size, w, h, turned, many, scheme, calm, tall });
};
const MANY = ['iPhone 17', 'iPad Air', 'Laptop'];
const num = Number.isFinite;

/**
 * Shows an app or a page. `what` is { key, name, url, in, port, path, was }: `in` is the address with the helper, `was` the page in the last commit.
 * `bar` takes the buttons that go next to the name.
 */
export function mountPage(box, bar, what) {
  on?.stop();
  const me = (on = {
    box,
    bar,
    what,
    news: news(),
    panes: [],
    past: [],
    i: -1,
    step: '',
    zoom: null,
    pick: false,
    drawer: store.previewDrawer ?? '',
    beside: false,
    plain: false,
    helped: false,
  });
  box.classList.add('pv');
  box.replaceChildren(
    node('<div class="pv-bar" role="toolbar" aria-label="Preview"></div>'),
    node(
      `<div class="pv-main"><div class="pv-see"><div class="stage"><div class="pv-row"></div></div><div class="zoomer">${ib('minus', 'Smaller', 'data-do="previewZoom" data-by="0.8"')}<button class="num" data-do="previewFit"></button>${ib('plus', 'Bigger', 'data-do="previewZoom" data-by="1.25"')}</div></div><aside class="pv-drawer" hidden><div class="pv-tall" data-tip="Pull it taller"></div><header></header><div class="scroll"></div></aside></div>`,
    ),
  );
  me.row = box.querySelector('.pv-row');
  me.stage = box.querySelector('.stage');
  me.aside = box.querySelector('.pv-drawer');
  me.room = new ResizeObserver(() => requestAnimationFrame(lay));
  me.room.observe(me.stage);
  me.path = (wish && wish.port === what.port ? wish.path : spots.get(what.key)) ?? '';
  wish = null;
  me.stop = () => {
    me.room.disconnect();
    clearTimeout(me.late);
    cancelAnimationFrame(me.soon);
    box.classList.remove('pv');
    box.replaceChildren();
    box._html = null;
    if (on === me) on = null;
  };
  me.again = () => reload();
  me.update = now => {
    // The same app under a new title, or with tools it did not have.
    const fresh = now.in !== me.what.in || now.url !== me.what.url;
    me.what = now;
    fresh ? build() : draw();
  };
  onEdit(me.aside);
  taller(me.aside);
  build();
  return me;
}
const base = () => (on.plain ? on.what.url : on.what.in || on.what.url),
  origin = u => {
    try {
      return new URL(u).origin;
    } catch {
      return '';
    }
  },
  full = (path, from = base()) => (on.what.path || !path ? from : origin(from) + path),
  // The place inside the app, without the address it is shown under.
  placeOf = url => {
    const u = new URL(url);
    return on.what.path
      ? u.pathname.replace(/^\/[a-f0-9]{24}/, '') + u.search + u.hash
      : u.pathname + u.search + u.hash;
  },
  nowAt = () => on.past[on.i] ?? on.path ?? '';
/** How a person would name where they are, and on what. */
const where = () => {
  const s = on.panes[0]?.size;
  return `${on.title || on.what.name} (${on.what.path ?? `${on.what.url.replace(/\/$/, '')}${nowAt() || '/'}`})${s?.w ? `, ${s.w} wide` : ''}`;
};

/* ---------- the screens ---------- */
function screens() {
  const one = sizeNow(look);
  if (on.beside && on.what.was)
    return [
      { size: one, url: on.what.was, name: 'Last commit', still: true },
      { size: one, name: 'Now' },
    ];
  if (look.many?.length > 1)
    return look.many
      .map(n => sizeBy(n))
      .filter(Boolean)
      .map(size => ({ size, name: size.name }));
  return [{ size: one }];
}
function build() {
  const url = full(on.path);
  on.panes = screens().map(p => ({ ...p, made: null }));
  on.helped = false;
  on.news = news();
  on.pick = false;
  on.row.replaceChildren(
    ...on.panes.map((p, i) => {
      const el = node(
        `<figure class="pv-pane" data-kind="${p.size.kind}">${p.name ? `<figcaption><b>${esc(p.name)}</b>${p.size.w && !p.still && look.many ? `<small>${p.size.w} × ${p.size.h}</small>` : ''}</figcaption>` : ''}<div class="sheet"><iframe title="${esc(p.name ?? on.what.name)}" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads"></iframe></div></figure>`,
      );
      p.el = el;
      p.sheet = el.querySelector('.sheet');
      p.frame = el.querySelector('iframe');
      p.url = p.url ?? url;
      const until = node(loader('Opening the app'));
      p.sheet.classList.add('coming');
      p.sheet.append(until);
      p.frame.onload = p.frame.onerror = () => {
        p.sheet.classList.remove('coming');
        until.remove();
        if (!i) check();
      };
      if (p.size.w && on.panes.length === 1) pulls(p);
      p.frame.style.colorScheme = hue();
      p.frame.src = p.url;
      return el;
    }),
  );
  lay();
  draw();
}
// Without an answer from the helper the page is still there to look at, only without the tools.
const check = () => {
  clearTimeout(on.late);
  on.late = setTimeout(() => on && draw(), 1500);
};
function reload() {
  if (!on) return;
  on.news = news();
  on.helped = false;
  for (const p of on.panes) p.frame.src = p.still ? p.url : full(nowAt());
  draw();
}
function go(path, how = '') {
  if (!on) return;
  const url = full(path);
  if (on.helped) for (const p of on.panes) !p.still && tell(p, { go: url, how });
  else {
    for (const p of on.panes) if (!p.still) p.frame.src = url;
    went(path);
  }
}
const worn = p => ({ scheme: look.scheme, calm: look.calm, touch: /phone|tablet/.test(p.size.kind) });
const night = matchMedia('(prefers-color-scheme: dark)'),
  // A frame is as light or dark as what it lies in. Huddl's own colours are not the computer's.
  hue = () => look.scheme || (night.matches ? 'dark' : 'light');
const tell = (p, d) => p.frame.contentWindow?.postMessage({ preview: d }, origin(p.frame.src) || '*'),
  all = d => {
    for (const p of on?.panes ?? []) tell(p, d);
  };
// Every size its own frame, laid out at that size and then shown smaller, as a screen looks from further away.
function lay() {
  if (!on) return;
  const P = on.stage.clientWidth,
    Q = on.stage.clientHeight,
    l = on.panes;
  if (!P || !Q || !l.length) return;
  const one = l[0].size,
    full = one.kind === 'full',
    many = l.length > 1;
  on.row.classList.toggle('full', full && !many);
  let fit;
  if (many)
    fit = fitAll(
      l.map(p => (p.size.w ? p.size : { w: Math.max(360, (P - 60) / l.length), h: Q - 80 })),
      P,
      Q,
    );
  else if (full) fit = Math.min(1, P / Math.max(P, l[0].made?.w ?? 0));
  else fit = Math.max(0.2, Math.min(1, (P - 40) / one.w, (Q - 40) / one.h));
  const z = on.zoom ?? fit;
  for (const p of l) {
    const w = p.size.w ?? (many ? Math.max(360, (P - 60) / l.length) : Math.max(P, p.made?.w ?? 0)),
      h = p.size.h ?? (many ? Q - 80 : p.made?.h || Math.ceil(Q / fit));
    Object.assign(p.frame.style, { width: `${w}px`, height: `${h}px`, transform: z === 1 ? '' : `scale(${z})` });
    Object.assign(p.sheet.style, { width: `${Math.floor(w * z)}px`, height: `${Math.floor(h * z)}px` });
  }
  Object.assign(on, { z, fit });
  const n = on.box.querySelector('.zoomer .num');
  n.textContent = `${Math.round(z * 100)}%`;
  n.dataset.tip = on.zoom === null ? 'Show it at full size' : 'Fit the panel';
}
// It stays on the point under the pointer, or on the middle.
function zoomTo(z, x, y) {
  if (!on) return;
  const { stage, z: was } = on,
    px = x ?? stage.clientWidth / 2,
    py = y ?? stage.clientHeight / 2,
    at = [(stage.scrollLeft + px) / was, (stage.scrollTop + py) / was];
  z = Math.min(4, Math.max(Math.min(0.1, on.fit), z));
  on.zoom = Math.abs(z - on.fit) < 0.01 ? null : z;
  lay();
  stage.scrollLeft = at[0] * on.z - px;
  stage.scrollTop = at[1] * on.z - py;
}
// A screen can be pulled to any size at its edges.
function pulls(p) {
  for (const side of ['x', 'y', 'xy']) {
    const g = node(`<div class="pv-pull ${side}" ${side === 'xy' ? 'data-tip="Pull it to any size"' : ''}></div>`);
    g.onpointerdown = e => {
      e.preventDefault();
      g.setPointerCapture(e.pointerId);
      const { w, h } = p.size,
        [x, y] = [e.clientX, e.clientY],
        z = on.z;
      on.zoom = z;
      on.box.classList.add('pulling');
      g.onpointermove = m => {
        // It stands in the middle, so its edge goes twice as far as the pointer.
        const size = {
          size: 'free',
          turned: false,
          w: held(w + (side.includes('x') ? (2 * (m.clientX - x)) / z : 0)),
          h: held(h + (side.includes('y') ? (2 * (m.clientY - y)) / z : 0)),
        };
        Object.assign(look, size);
        p.size = sizeNow(look);
        lay();
        sizeWords();
      };
      g.onpointerup = g.onpointercancel = () => {
        g.onpointermove = null;
        on?.box.classList.remove('pulling');
        if (!on) return;
        on.zoom = null;
        keep();
        lay();
        draw();
      };
    };
    p.sheet.append(g);
  }
}

/* ---------- the bar ---------- */
const sizeWords = () => {
  const s = sizeNow(look),
    b = on.box.querySelector('[data-do="pvSize"] span');
  if (b) b.textContent = look.many ? `${look.many.length} sizes` : s.w ? `${s.w} × ${s.h}` : '';
};
function draw() {
  if (!on) return;
  const s = sizeNow(look),
    { bad } = on.news,
    off = on.helped ? '' : 'disabled',
    at = on.what.path && !nowAt() ? on.what.path : nowAt() || '/',
    bar = on.box.firstElementChild;
  setHtml(on.bar, `${ib('external-link', 'Open in your browser', 'data-do="previewOut"')}`);
  const typing = bar.querySelector('input') === document.activeElement;
  if (!bar.firstChild)
    bar.innerHTML =
      '<div class="pv-go"></div><form class="pv-at"><input class="field" aria-label="Address" spellcheck="false" autocapitalize="off" autocomplete="off"></form><div class="pv-do"></div>';
  const [a, form, b] = bar.children,
    input = form.firstElementChild;
  setHtml(
    a,
    `${ib('chevron-left', 'Back', `data-do="pvBack" ${on.i > 0 ? '' : 'disabled'}`)}${ib('chevron-right', 'Forward', `data-do="pvOn" ${on.i < on.past.length - 1 ? '' : 'disabled'}`)}${ib('rotate-cw', 'Load it again', 'data-do="previewAgain"')}`,
  );
  if (!typing && input.value !== at) input.value = at;
  input.readOnly = !!on.what.path;
  form.onsubmit = e => {
    e.preventDefault();
    visit(input.value);
    input.blur();
  };
  input.onkeydown = e => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    input.value = at;
    input.blur();
  };
  const tools = on.helped ? '' : ', once the page is there';
  setHtml(
    b,
    `<button class="pick pv-size" data-do="pvSize" data-tip="${look.many ? 'Sizes' : esc(s.name)}">${ui[look.many ? 'columns-2' : (ICON[s.kind] ?? 'app-window')]}<span></span></button>${ib('mouse-pointer', `Point at something${tools}`, `data-do="pvPick" aria-pressed="${on.pick}" ${off}`)}<button class="ib sm pv-dr" data-do="pvDrawer" data-tip="${bad ? `${bad} ${bad === 1 ? 'thing went' : 'things went'} wrong` : `Console, network and checks${tools}`}" aria-label="Console, network and checks" aria-pressed="${!!on.drawer}" ${off}>${ui['panel-bottom']}${bad ? `<i>${bad > 99 ? '99+' : bad}</i>` : ''}</button>${ib('ellipsis', 'More', 'data-do="pvMore"')}`,
  );
  sizeWords();
  on.aside.hidden = !on.drawer || !on.helped;
  if (look.tall) on.aside.style.setProperty('--tall', `${look.tall}px`);
  if (!on.aside.hidden) drawDrawer(on.aside, on.news, on.drawer, on.pick);
}
const soon = () => {
  if (!on) return;
  cancelAnimationFrame(on.soon);
  on.soon = requestAnimationFrame(draw);
};
function visit(text) {
  const to = whereTo(text, full(nowAt()) || on.what.url);
  if (!to) return;
  if (to.out) {
    window.open(to.out, '_blank', 'noopener');
    return note('Only what runs in this project is shown here. That page opens in your browser.');
  }
  if (to.port && on.what.port && to.port !== on.what.port) {
    wish = to;
    document.dispatchEvent(new CustomEvent('preview-port', { detail: to }));
    return;
  }
  go(to.path);
}

/* ---------- what the page says ---------- */
function went(path, how = '') {
  if (on.step) {
    on.i = Math.min(on.past.length - 1, Math.max(0, on.i + (on.step === 'back' ? -1 : 1)));
    on.past[on.i] = path;
    on.step = '';
  } else if (on.past[on.i] !== path) {
    if (how === 'swap' && on.i >= 0) on.past[on.i] = path;
    else {
      on.past.splice(on.i + 1, Infinity, path);
      on.i = on.past.length - 1;
      if (on.i > 60) {
        on.past.shift();
        on.i--;
      }
    }
  }
  on.path = path;
  if (on.what.port) spots.set(on.what.key, path);
}
addEventListener('message', e => {
  const d = e.data?.huddl,
    p = on?.panes.find(p => e.source === p.frame.contentWindow);
  if (!d || !p || typeof d !== 'object') return;
  const first = p === (on.panes.find(p => !p.still) ?? on.panes[0]);
  if (d.hello) {
    tell(p, {
      wear: worn(p),
      step: on.panes.length > 1,
      ...(look.lines ? { lines: true } : {}),
    });
    if (first) {
      on.helped = true;
      if (on.pick) tell(p, { pick: true });
      soon();
    }
  }
  if (num(d.w) && num(d.h)) return grown(p, d);
  if (num(d.zoom)) {
    const r = p.sheet.getBoundingClientRect(),
      s = on.stage.getBoundingClientRect();
    return zoomTo(
      on.z * Math.min(2, Math.max(0.5, d.zoom)),
      (d.x || 0) * on.z + r.left - s.left,
      (d.y || 0) * on.z + r.top - s.top,
    );
  }
  if (num(d.dx) && num(d.dy)) return on.stage.scrollBy(d.dx, d.dy);
  if (d.at) {
    let path;
    try {
      if (origin(d.at.url) !== origin(p.frame.src)) return;
      path = placeOf(d.at.url);
    } catch {
      return;
    }
    if (first) {
      const moved = path !== nowAt();
      went(path, String(d.at.how));
      on.title = String(d.at.title ?? '').slice(0, 80);
      if (d.at.how === 'load' && moved) on.news.el = null;
      if (moved && on.news.found) on.news.found = null;
      if (moved) for (const o of on.panes) if (o !== p && !o.still && o.path !== path) tell(o, { go: full(path) });
      soon();
    }
    p.path = path;
    return;
  }
  if (d.did && on.panes.length > 1) {
    for (const o of on.panes) if (o !== p) tell(o, { follow: d.did });
    return;
  }
  if (d.key && p.frame === document.activeElement) return KEYS[d.key]?.();
  if (!first) return;
  if (d.log) heard(on.news, d.log);
  else if (d.net) asked(on.news, d.net);
  else if (d.found)
    on.news.found = Array.isArray(d.found)
      ? d.found.slice(0, 300).map(x => ({
          what: String(x.what),
          more: String(x.more ?? ''),
          path: String(x.path ?? ''),
          text: String(x.text ?? ''),
        }))
      : [];
  else if (d.picked) picked(d);
  else if (d.quit) return pick(false);
  else return;
  soon();
});
const KEYS = {
  r: reload,
  l: () => on?.box.querySelector('.pv-at input').select(),
  '[': () => PREVIEW.pvBack(),
  ']': () => PREVIEW.pvOn(),
};
// A page that says it is wider or taller than its frame gets the room it needs.
function grown(p, d) {
  if (p.size.w || on.panes.length > 1) return;
  const W = p.frame.clientWidth,
    H = p.frame.clientHeight,
    made = p.made,
    w = d.w > W + 8 ? Math.min(8000, d.w) : made?.w && W >= made.w ? made.w : 0,
    h = !d.stuck ? 0 : d.h > H + 1 ? Math.min(20000, d.h) : w && d.body > 0 && d.body < H - 1 ? d.body : (made?.h ?? 0);
  if (w === made?.w && h === made?.h) return;
  p.made = { w, h };
  lay();
}

/* ---------- one element ---------- */
const str = (x, n = 400) => String(x ?? '').slice(0, n),
  nums = l => [0, 1, 2, 3].map(i => +l?.[i] || 0),
  pairs = o =>
    Object.fromEntries(
      Object.entries(o ?? {})
        .slice(0, 40)
        .map(([k, v]) => [str(k, 40), str(v)]),
    );
function picked({ picked: e, tried }) {
  const n = on.news;
  n.el = {
    tag: str(e.tag, 40),
    path: str(e.path, 600),
    id: str(e.id, 80),
    classes: (Array.isArray(e.classes) ? e.classes : []).slice(0, 12).map(c => str(c, 80)),
    text: str(e.text),
    plain: !!e.plain,
    html: str(e.html),
    box: { x: +e.box?.x || 0, y: +e.box?.y || 0, w: +e.box?.w || 0, h: +e.box?.h || 0 },
    margin: nums(e.margin),
    border: nums(e.border),
    padding: nums(e.padding),
    role: str(e.role, 40),
    name: str(e.name),
    focus: !!e.focus,
    contrast: e.contrast ? { ratio: +e.contrast.ratio || 0, need: +e.contrast.need || 0 } : null,
    style: pairs(e.style),
    vars: pairs(e.vars),
    up: (Array.isArray(e.up) ? e.up : []).slice(0, 8).map(x => str(x, 80)),
    file: str(e.file),
    names: (Array.isArray(e.names) ? e.names : []).slice(0, 5).map(x => str(x, 60)),
  };
  if (tried) return;
  n.tried = new Map();
  n.words = '';
  on.drawer = 'element';
  pick(false);
}
function pick(want) {
  if (!on?.helped) return;
  on.pick = want;
  const p = on.panes.find(p => !p.still);
  tell(p, { pick: want });
  if (want) p.frame.focus({ preventScroll: true });
  draw();
}
// The drawer is as tall as it was pulled the last time.
function taller(aside) {
  const g = aside.querySelector('.pv-tall');
  g.onpointerdown = e => {
    e.preventDefault();
    g.setPointerCapture(e.pointerId);
    const from = aside.offsetHeight + e.clientY;
    on.box.classList.add('pulling');
    g.onpointermove = m => {
      look.tall = Math.max(120, Math.round(from - m.clientY));
      aside.style.setProperty('--tall', `${look.tall}px`);
    };
    g.onpointerup = g.onpointercancel = () => {
      g.onpointermove = null;
      on?.box.classList.remove('pulling');
      keep();
    };
  };
}
// What is typed in the drawer. A value is tried on the page while it is written.
function onEdit(aside) {
  aside.addEventListener('input', e => {
    const t = e.target,
      what = t.dataset.try,
      n = on?.news;
    if (!n?.el) return;
    if (t.matches('.pv-ask textarea')) {
      n.words = t.value;
      return;
    }
    if (!what) return;
    const old = what === 'text' ? n.el.text : (n.tried.get(what)?.[0] ?? n.el.style[what]),
      was = n.tried.get(what)?.[0] ?? old;
    n.tried.set(what, [was, t.value]);
    if (was === t.value) n.tried.delete(what);
    if (t.type === 'color') t.nextElementSibling.value = t.value;
    tell(
      on.panes.find(p => !p.still),
      { set: { what, value: t.value } },
    );
    t.closest('label').classList.toggle('on', n.tried.has(what));
  });
  aside.addEventListener('change', e => e.target.dataset.try && setTimeout(soon, 60));
  aside.addEventListener('submit', e => {
    e.preventDefault();
    send('el', '', e.target.querySelector('textarea').value);
  });
  aside.addEventListener('keydown', e => {
    if (e.key === 'Enter' && cmdKey(e) && e.target.matches('textarea')) {
      e.preventDefault();
      e.target.form.requestSubmit();
    }
    // A number goes up and down with the arrows, ten at a time with Shift.
    const step = { ArrowUp: 1, ArrowDown: -1 }[e.key];
    if (!step || !e.target.dataset.try || !/^-?[\d.]+(px|rem|em|%)?$/.test(e.target.value)) return;
    e.preventDefault();
    const [, n, unit = ''] = e.target.value.match(/^(-?[\d.]+)(.*)$/),
      by = (e.shiftKey ? 10 : 1) * (/em/.test(unit) || +n < 2 ? 0.1 : e.target.dataset.try === 'font-weight' ? 100 : 1);
    e.target.value = `${+(+n + step * by).toFixed(2)}${unit}`;
    e.target.dispatchEvent(new Event('input', { bubbles: true }));
  });
  aside.addEventListener('pointerover', e => {
    const b = e.target.closest('.pv-hit');
    if (b) all({ point: b.dataset.path });
  });
  aside.addEventListener('pointerout', e => e.target.closest('.pv-hit') && all({ point: '' }));
}

/* ---------- to the others ---------- */
async function send(what, id, words = '') {
  const n = on.news,
    x = {
      log: () => sayLog(n, id, where()),
      net: () => sayNet(n, id, where()),
      found: () => sayFound(n, where()),
      el: () => sayEl(n, words, where()),
    }[what]();
  if (!x) return note('Say what should change first.');
  try {
    await api(`threads/${S.cur.id}/say`, { text: x.text, about: [{ kind: 'quote', text: x.about, by: 'user' }] });
    note('They have it');
    if (what === 'el') {
      n.tried = new Map();
      n.words = '';
      const box = on?.aside.querySelector('.pv-ask textarea');
      if (box) {
        box.value = '';
        box.blur();
      }
      soon();
    }
  } catch (e) {
    note(e.message);
  }
}
// A picture of what is seen, or of the element, goes into the message that is being written.
async function shot(el = '') {
  const s = on.panes[0].size,
    q = new URLSearchParams({
      url: full(nowAt(), on.what.url),
      w: String(s.w ?? Math.round(on.stage.clientWidth / on.z)),
      h: String(s.h ?? 800),
      dark: hue() === 'dark' ? '1' : '0',
      ...(el ? { el } : {}),
    }),
    name = `${el ? on.news.el.tag : on.title || on.what.name}.jpg`;
  note('Taking a picture');
  try {
    const got = await api(`threads/${S.cur.id}/see?${q}`),
      bytes = Uint8Array.from(atob(got.jpg), c => c.charCodeAt(0));
    let file = new Blob([bytes], { type: 'image/jpeg' });
    if (el && got.box) file = await cut(file, got);
    uploadAll([new File([file], name.replace(/[\\/:]+/g, ' '), { type: 'image/jpeg' })]);
  } catch (e) {
    note(e.message);
  }
}
async function cut(file, { box: [x, y, w, h], w: wide }) {
  const i = await createImageBitmap(file),
    k = i.width / wide,
    pad = 16,
    a = [Math.max(0, x - pad) * k, Math.max(0, y - pad) * k],
    b = [Math.min(i.width - a[0], (w + 2 * pad) * k), Math.min(i.height - a[1], (h + 2 * pad) * k)];
  if (b[0] < 1 || b[1] < 1) return file;
  const c = new OffscreenCanvas(b[0], b[1]);
  c.getContext('2d').drawImage(i, ...a, ...b, 0, 0, ...b);
  return c.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
}
// The pictures of this very page that were taken while it was being changed.
const kept = () => {
  const at = nowAt().replace(/\/$/, '') || '/';
  return (groupOf(S.cur).sheets ?? S.cur.sheets ?? []).find(
    s =>
      !s.gone &&
      s.vers?.length > 1 &&
      s.page &&
      (on.what.path
        ? s.page.file === on.what.path
        : !s.page.file && (s.page.route === at || (at === '/' && s.page.route === '/'))),
  );
};

const wear = () => {
  keep();
  for (const p of on.panes) {
    p.frame.style.colorScheme = hue();
    tell(p, { wear: worn(p) });
  }
};
const PREVIEW = {
  pvBack: () => {
    if (!on || on.i < 1) return;
    on.step = 'back';
    go(on.past[on.i - 1], 'back');
  },
  pvOn: () => {
    if (!on || on.i >= on.past.length - 1) return;
    on.step = 'on';
    go(on.past[on.i + 1], 'on');
  },
  previewAgain: reload,
  previewZoom: b => zoomTo(on.z * +b.dataset.by),
  previewFit: () => {
    if (on.zoom === null && on.fit < 0.99) return zoomTo(1, 0, 0);
    on.zoom = null;
    lay();
  },
  previewOut: () => window.open(full(nowAt(), on.what.url), '_blank', 'noopener'),
  pvSize: b => {
    const now = sizeNow(look),
      many = look.many,
      set = more => {
        Object.assign(look, { turned: false }, more);
        on.zoom = null;
        keep();
        build();
      },
      row = s => ({
        label: s.name,
        key: `${s.w} × ${s.h}`,
        icon: ui[ICON[s.kind]],
        ...(many
          ? {
              toggle: many.includes(s.name),
              run: yes => {
                const l = SIZES.filter(x => (x.name === s.name ? yes : look.many.includes(x.name))).map(x => x.name);
                if (l.length) set({ many: l });
              },
            }
          : { on: look.size === s.name, run: () => set({ size: s.name }) }),
      });
    menu(
      b,
      [
        ...(many
          ? [{ label: 'One at a time', icon: ui['app-window'], run: () => set({ many: null }) }]
          : [
              {
                label: 'Fit the panel',
                icon: ui['app-window'],
                on: now.kind === 'full',
                run: () => set({ size: 'full' }),
              },
              {
                label: 'Side by side',
                sub: 'Several sizes, in step with each other',
                icon: ui['columns-2'],
                run: () => set({ many: MANY }),
              },
              ...(now.w ? [{ label: 'Turn it', icon: ui['rotate-cw'], run: () => set({ turned: !look.turned }) }] : []),
            ]),
        { head: 'Phones' },
        ...SIZES.filter(s => s.kind === 'phone').map(row),
        { head: 'Tablets' },
        ...SIZES.filter(s => s.kind === 'tablet').map(row),
        { head: 'Computers' },
        ...SIZES.filter(s => s.kind === 'screen').map(row),
      ],
      { end: true },
    );
  },
  pvPick: () => pick(!on.pick),
  pvDrawer: () => {
    on.drawer = on.drawer ? '' : on.news.el ? 'element' : 'console';
    store.previewDrawer = on.drawer === 'element' ? '' : on.drawer;
    if (!on.drawer) all({ drop: true });
    draw();
    if (on.drawer === 'checks') PREVIEW.pvCheck();
  },
  pvTab: b => {
    on.drawer = b.dataset.v;
    if (on.drawer !== 'element') store.previewDrawer = on.drawer;
    draw();
    if (on.drawer === 'checks' && !on.news.found) PREVIEW.pvCheck();
  },
  pvCheck: () => {
    on.news.found = null;
    draw();
    tell(
      on.panes.find(p => !p.still),
      { check: true },
    );
  },
  pvOnly: () => {
    on.news.only = on.news.only ? '' : 'bad';
    draw();
  },
  pvClear: () => {
    Object.assign(on.news, { logs: [], nets: new Map(), bad: 0 });
    draw();
  },
  pvOpen: b => {
    const { open } = on.news,
      { id } = b.dataset;
    if (getSelection().toString()) return;
    open.has(id) ? open.delete(id) : open.add(id);
    draw();
  },
  pvSend: b => {
    b.disabled = true;
    send(b.dataset.what, b.dataset.id).finally(() => {
      b.disabled = false;
    });
  },
  pvChoose: b => all({ choose: b.dataset.path }),
  pvOuter: b =>
    tell(
      on.panes.find(p => !p.still),
      { outer: +b.dataset.i },
    ),
  pvUndo: () => {
    on.news.tried = new Map();
    document.activeElement?.blur();
    on.aside.querySelector('.scroll')._html = null;
    all({ reset: true });
  },
  pvShotEl: () => shot(on.news.el.path),
  pvMore: b => {
    const had = kept();
    menu(
      b,
      [
        {
          seg: [
            ['', 'As it is', 'Like your computer'],
            ['light', 'Light', 'As people see it by day'],
            ['dark', 'Dark', 'As people see it who like it dark'],
          ].map(([v, label, says]) => ({
            label,
            says,
            on: look.scheme === v,
            run: () => {
              look.scheme = v;
              wear();
            },
          })),
        },
        {
          label: 'Less motion',
          icon: ui.pause,
          toggle: look.calm,
          run: v => {
            look.calm = v;
            wear();
          },
        },
        {
          label: 'Outlines',
          icon: ui.frame,
          toggle: !!look.lines,
          run: v => {
            look.lines = v;
            all({ lines: v });
          },
        },
        '-',
        ...(on.what.was
          ? [
              {
                label: 'Next to the last commit',
                icon: ui.history,
                toggle: on.beside,
                run: v => {
                  on.beside = v;
                  shut();
                  build();
                },
              },
            ]
          : []),
        ...(had
          ? [
              {
                label: 'Before and now',
                sub: 'From the pictures on the canvas',
                icon: ui['arrow-left-right'],
                run: () => openPair(had.id, had.vers.at(-2).rev, had.rev),
              },
            ]
          : []),
        { label: 'Picture into your message', icon: ui.image, run: () => shot() },
        {
          label: 'Check how easy it is to use',
          icon: ui['list-checks'],
          run: () => PREVIEW.pvTab({ dataset: { v: 'checks' } }),
        },
        ...(on.what.in
          ? [
              '-',
              {
                label: 'Without these tools',
                sub: `Straight from ${on.what.url.replace(/^http:\/\/|\/$/g, '')}`,
                icon: ui.eye,
                toggle: on.plain,
                run: v => {
                  on.plain = v;
                  shut();
                  build();
                },
              },
            ]
          : []),
      ],
      { end: true },
    );
  },
};
Object.assign(DO, PREVIEW);
