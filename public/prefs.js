// The pages of the settings that come from the list in options.js: drawn, searched, changed and put back, one row at a time.
import {
  S,
  $,
  esc,
  ui,
  node,
  store,
  look,
  api,
  note,
  menu,
  show,
  shut,
  placePop,
  PC,
  MODES,
  ACCESS,
  DEPTHS,
  depthName,
  accessPatch,
  soulOf,
  modelName,
  EFFORT,
  mark,
  calm,
} from './core.js';
import { OPTIONS, PAGES, clean, option, pack, search, unpack } from './options.js';
import { COMMANDS, FIXED, command, refuse, show as keysShown, usedBy } from './keymap.js';
import {
  ACCENTS,
  SIDE,
  accentOf,
  alone,
  usual,
  freeWidths,
  get,
  isSet,
  keyOf,
  keysOf,
  listen,
  mineKeys,
  put,
  setKeys,
  setTabs,
  sideWidth,
  sound,
  tabs,
} from './comfort.js';
import { asking } from './side.js';
import { THEMES, picture, sidesOf, solid, themeOf } from './themes.js';
import { tryOn } from './skin.js';
import { patterns, tones, wireTones } from './hues.js';
import { MOST_PEOPLE, dress, nextTone, paint } from './tones.js';

export const offered = o => !o.app || S.inApp || (o.app !== 'mac' && !!window.huddl);
let redraw = () => {},
  save = () => {},
  thread = {};
export const startPrefs = o => {
    ({ redraw, save } = o);
  },
  startThread = o => {
    thread = o;
  };
const words = s => esc(s ?? '').replace(/\{([^}]+)\}/g, (_, k) => keysShown(k, PC)),
  here = o =>
    offered(o) &&
    (o.at !== 'thread' || alone()) &&
    (!o.art || get('art') !== 'plain') &&
    (!o.bare || get('art') === 'plain'),
  needed = o => !o.needs || get(o.needs) === 'on';
const card = rows => (rows.filter(Boolean).length ? `<div class="card">${rows.filter(Boolean).join('')}</div>` : '');
// What can be chosen for the few that share their choices with the rest of the app.
const FROM = {
    mode: () => Object.entries(MODES).map(([k, v]) => [k, v[0], v[1], v[2]]),
    depth: () => DEPTHS.map(n => [n, n ? depthName(n) : 'Auto, they decide']),
    access: () => Object.entries(ACCESS).map(([k, v]) => [k, v[0], v[1], v[2]]),
    builder: () => [
      ['', 'Huddl decides', 'Whoever is best at it and has time'],
      ...S.settings.lineup.map(s => [s.id, s.name]),
    ],
    designer: () => [['', 'Huddl decides', 'Whoever has the best eye'], ...S.settings.lineup.map(s => [s.id, s.name])],
    't.designer': () => [
      ['', 'Huddl decides', 'Whoever has the best eye'],
      ...(S.cur?.seats ?? []).map(s => [soulOf(S.cur, s), s.name]),
    ],
    't.builder': () => [
      ['', 'Huddl decides', 'Whoever is best at it and has time'],
      ...(S.cur?.seats ?? []).map(s => [soulOf(S.cur, s), s.name]),
    ],
  },
  of = o => (FROM[o.k] ?? FROM[o.k.replace('t.', '')])?.() ?? o.of;
const nice = t => {
  const [h, m] = t.split(':');
  return new Date(2026, 0, 1, +h, +m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
};

/* ---------- one row ---------- */
const FONTS = [
  'SF Mono',
  'Menlo',
  'Monaco',
  'JetBrains Mono',
  'Fira Code',
  'Cascadia Code',
  'Cascadia Mono',
  'Consolas',
  'Source Code Pro',
  'IBM Plex Mono',
  'Hack',
  'Geist Mono',
  'Berkeley Mono',
  'Commit Mono',
  'Iosevka',
  'Roboto Mono',
  'Ubuntu Mono',
  'Inconsolata',
  'Courier New',
];
let have = null;
const fonts = () =>
  (have ??= (() => {
    const c = document.createElement('canvas').getContext('2d'),
      wide = f => {
        c.font = `40px ${f}`;
        return c.measureText('mmiWWl10@#').width;
      };
    return FONTS.filter(f => ['monospace', 'serif', 'sans-serif'].some(b => wide(`'${f}', ${b}`) !== wide(b)));
  })());
const pauseText = v =>
  +v > Date.now()
    ? `Until ${new Date(+v).toLocaleString([], { ...(+v - Date.now() > 12 * 3600e3 ? { weekday: 'short' } : {}), hour: 'numeric', minute: '2-digit' })}`
    : 'Not paused';
const select = (o, text) =>
  `<button class="select" data-pick="${o.k}"><span class="cut">${text}</span>${ui['chevron-down']}</button>`;
export const CONTROL = {
  switch: o => {
    const on = [true, 'on'].includes(get(o.k));
    return `<button class="switch" role="switch" aria-checked="${on}" aria-label="${esc(o.name)}" data-flick="${o.k}"><i class="sw"></i></button>`;
  },
  pick: o => select(o, words(String((of(o).find(([v]) => v === get(o.k)) ?? of(o)[0])[1]))),
  mono: o => select(o, esc(get(o.k) || 'System')),
  pause: o => select(o, esc(pauseText(get(o.k)))),
  folder: o => select(o, esc(get(o.k) || 'Beside your other projects')),
  step: o =>
    `<span class="stepper" role="group" aria-label="${esc(o.name)}"><button data-step="${o.k}" data-by="-1" aria-label="Smaller" ${+get(o.k) <= o.min ? 'disabled' : ''}>${ui.minus}</button><output>${get(o.k)}</output><button data-step="${o.k}" data-by="1" aria-label="Larger" ${+get(o.k) >= o.max ? 'disabled' : ''}>${ui.plus}</button></span>`,
  time: o =>
    `<input type="time" class="field clockin" data-time="${o.k}" value="${get(o.k)}" aria-label="${esc(o.name)}">`,
  slide: o =>
    `<label class="dial"><input type="range" min="0" max="100" step="5" value="${get(o.k)}" data-dial="${o.k}" aria-label="${esc(o.name)}" style="--at:${get(o.k)}%"><output>${get(o.k)}</output></label>`,
  accent: () => {
    const now = look('accent'),
      dark = document.documentElement.dataset.theme === 'dark',
      mine = now.startsWith('#'),
      own = themeOf(look('art'));
    return `<div class="dots">${(own ? ['theme'] : [])
      .concat(Object.keys(ACCENTS))
      .map(
        k =>
          `<button data-tint="${k}" data-tip="${k === 'theme' ? `From ${own.name}` : k[0].toUpperCase() + k.slice(1)}" aria-label="${k}" aria-pressed="${now === k || (!own && now === 'theme' && k === 'blue')}" style="background:${k === 'theme' ? own[dark ? 'dark' : 'light'].accent : ACCENTS[k][+dark]}"></button>`,
      )
      .join(
        '',
      )}<label class="owntint${mine ? ' on' : ''}" data-tip="A colour of your own" style="${mine ? `--t:${accentOf(now, dark)}` : ''}"><input type="color" data-own-tint value="${mine ? now : '#2563eb'}" aria-label="A colour of your own"></label></div>`;
  },
  widths: () => {
    const w = +store.panelWidth || 360,
      s = sideWidth();
    return w === 360 && s === SIDE
      ? '<span class="quiet">As they came</span>'
      : '<button class="btn" data-free>Back to normal</button>';
  },
};
// Every theme as the app in small, on the side that would show: the threads, a conversation and the box to write in.
const PLAIN = {
    light: { bg: '#fcfcfc', side: '#f6f6f6', card: '#ffffff', text: '#262626', accent: '#2563eb' },
    dark: { bg: '#0e0e0e', side: '#151515', card: '#141414', text: '#f0f0f0', accent: '#6ea2ff' },
  },
  wants = () =>
    look('theme') === 'dark' || (look('theme') === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
function gallery() {
  const now = look('art'),
    at = +look('strength'),
    one = (id, name, t) => {
      const night = t && sidesOf(t).length < 2 ? !!t.dark : wants(),
        c = (t ?? PLAIN)[night ? 'dark' : 'light'],
        v = solid(night, at, t?.calm),
        see = (h, a) => (t ? `color-mix(in srgb, ${h} ${Math.round(a * 100)}%, transparent)` : h),
        sides = !t ? '' : sidesOf(t).length > 1 ? 'Light and dark' : t.dark ? 'Dark' : 'Light';
      return `<button data-art-is="${id}" aria-pressed="${now === id}" aria-label="${esc([name, sides].filter(Boolean).join(', '))}"><span class="shotlet" style="--m-bg:${c.bg};--m-pane:${see(c.bg, v.main - 0.06)};--m-side:${see(c.side, v.side - 0.1)};--m-box:${night ? 'rgb(255 255 255 / .08)' : see(c.card, 0.8)};--m-line:${night ? 'rgb(255 255 255 / .12)' : 'rgb(0 0 0 / .1)'};--m-text:${c.text};--m-accent:${c.accent}${t ? `;--m-near:url(${picture(t.id, night)('-small')})` : ''}"><span><i class="on"></i><i></i><i style="width:70%"></i><i style="width:85%"></i></span><span><i class="me"></i><i style="width:82%"></i><i style="width:64%"></i><i class="box"></i></span></span><b>${name}</b><small>${sides}</small></button>`;
    };
  return one('plain', 'Plain') + THEMES.map(t => one(t.id, t.name, t)).join('');
}
const undo = o =>
    isSet(o)
      ? `<button class="ib sm back" data-reset="${o.k}" data-tip="${o.at === 'thread' ? 'Same as in new threads' : `Back to ${esc(plainOf(o))}`}" aria-label="Put ${esc(o.name)} back">${ui['undo-2']}</button>`
      : '',
  plainOf = o =>
    o.kind === 'switch'
      ? [true, 'on'].includes(o.def)
        ? 'on'
        : 'off'
      : ['step', 'slide'].includes(o.kind)
        ? o.def
        : o.kind === 'time'
          ? nice(o.def)
          : o.kind === 'accent'
            ? 'how it came'
            : o.kind === 'tabs'
              ? 'how they came'
              : o.kind === 'folder'
                ? 'beside your other projects'
                : o.kind === 'mono'
                  ? 'System'
                  : String(of(o)?.find(([v]) => v === o.def)?.[1] ?? 'normal').replace(/\{([^}]+)\}/g, (_, k) =>
                      keysShown(k, PC),
                    );
const BIG = {
  theme: o => {
    const t = themeOf(look('art')),
      only = t && sidesOf(t).length < 2 && sidesOf(t)[0];
    return `<div class="themes${only ? ' fixed' : ''}" data-row="theme"${only ? ' inert' : ''}>${o.of.map(([k, n]) => `<button data-theme-is="${k}" aria-pressed="${(only || look('theme')) === k}"><span class="shot ${k}"><i></i><i></i></span>${n}</button>`).join('')}</div>${only ? `<p class="always">${t.name} is always ${only}</p>` : ''}`;
  },
  art: () => `<div class="skins" data-row="art">${gallery()}</div>`,
  words: o =>
    `<div class="srow tall" data-row="${o.k}"><b>${esc(o.name)}</b><small>${esc(o.sub)}</small><textarea id="rules" rows="4" maxlength="2000" aria-label="${esc(o.name)}">${esc(S.settings.rules)}</textarea></div>`,
  tabs: o =>
    `<div class="srow tall" data-row="tabs"><div class="rowhead"><span class="grow"><b>${esc(o.name)}</b><small>${esc(o.sub)}</small></span>${undo(o)}</div><div class="tabrows">${tabs()
      .map(
        t =>
          `<div class="tabrow${t.on ? '' : ' off'}" data-tab="${t.name}"><button class="grabber" data-grab aria-label="Move ${esc(t.label)}. Use the up and down keys"><i class="grab"></i></button>${t.b.querySelector('svg').outerHTML}<span class="grow">${esc(t.label)}</span>${t.there ? '' : '<small>In projects</small>'}<button class="switch" role="switch" aria-checked="${t.on}" aria-label="${esc(t.label)}" data-show-tab="${t.name}"><i class="sw"></i></button></div>`,
      )
      .join('')}</div></div>`,
  people: () => people(),
};
export function row(o, where) {
  if (!here(o)) return '';
  if (BIG[o.kind]) return ['theme', 'art'].includes(o.kind) ? '' : BIG[o.kind](o);
  const sub = /^(t\.)?access$/.test(o.k) ? ACCESS[get(o.k)][1] : o.sub,
    off = !needed(o);
  return `<div class="srow${off ? ' idle' : ''}" data-row="${o.k}"${off ? ' inert' : ''}><div class="grow"><b>${esc(o.name)}</b>${sub ? `<small>${words(sub)}</small>` : ''}${where ? `<small class="path">${esc([o.pageName, o.group].filter(Boolean).join(', '))}</small>` : ''}</div>${undo(o)}${CONTROL[o.kind](o)}</div>`;
}

/* ---------- pages ---------- */
const LEDE = {
  get here() {
    return `Only for “${esc(S.cur?.title ?? '')}”, and it counts from the next message.`;
  },
  fresh: 'What a new thread starts with. Each thread can have its own, in This thread.',
  layout: '',
  tidy: 'Archived threads are kept, never deleted.',
};
export const SECTIONS = Object.fromEntries(
  PAGES.filter(p => p[3].length).map(([id, title, , groups]) => [
    id,
    () =>
      `<h2>${title}</h2>${LEDE[id] ? `<p class="lede">${LEDE[id]}</p>` : ''}${groups
        .map(([name, l]) => {
          const big = l
              .filter(o => ['theme', 'art'].includes(o.kind))
              .map(o => BIG[o.kind](o))
              .join(''),
            rows = card(l.map(o => row(o)));
          return big || rows ? `${name ? `<h3>${name}</h3>` : ''}${big}${rows}` : '';
        })
        .join('')}${EXTRA[id]?.() ?? ''}${endOf(id)}`,
  ]),
);
const endOf = id =>
  OPTIONS.some(o => o.page === id && here(o) && isSet(o))
    ? `<div class="pageend"><button class="btn" data-reset-page="${id}">${ui['undo-2']}Put this page back to normal</button></div>`
    : '';
let hunt = '';
const EXTRA = {
  alerts: () =>
    `<div class="pageend"><button class="btn" data-try>${ui.bell}Send a test</button>${!S.inApp && !window.huddl && window.Notification?.permission !== 'granted' ? `<span class="quiet">${window.Notification?.permission === 'denied' ? 'This browser blocks them. Allow them for this page in the browser.' : 'Your browser will ask you first.'}</span>` : ''}</div>`,
  tidy: () => {
    const l = [...S.threads.values()].filter(t => t.archived && !t.dm).sort((a, b) => b.at.localeCompare(a.at));
    return `<h3>Archived threads<span class="n">${l.length || ''}</span></h3>${l.length > 8 ? `<label class="find skillfind">${ui.search}<input data-hunt placeholder="Find an archived thread" autocomplete="off" spellcheck="false" value="${esc(hunt)}" aria-label="Find an archived thread"></label>` : ''}<div id="oldList">${olds(l)}</div>`;
  },
};
const olds = l => {
  const q = hunt.toLowerCase(),
    hits = l.filter(t => t.title.toLowerCase().includes(q));
  return l.length
    ? hits.length
      ? card(
          hits
            .slice(0, 200)
            .map(
              t =>
                `<div class="srow"><div class="grow"><b class="cut">${esc(t.title)}</b><small>${t.count} ${t.count === 1 ? 'message' : 'messages'}, ${new Date(t.at).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}</small></div><button class="btn" data-back="${t.id}">Bring back</button></div>`,
            ),
        )
      : '<p class="quiet pad">Nothing by that name.</p>'
    : `<div class="empty small">${ui.archive}<b>Nothing archived</b><p>Archive a thread from its menu, and it waits for you here.</p></div>`;
};

/* ---------- shortcuts ---------- */
let wrong = null;
const keyRow = (c, where) => {
  const now = keysOf()[c.id],
    mine = mineKeys();
  return `<div class="srow keyrow" data-row="key:${c.id}"><div class="grow"><b>${esc(c.name)}</b>${wrong?.id === c.id ? `<small class="bad">${esc(wrong.text)}</small>` : ''}${where ? '<small class="path">Shortcuts</small>' : ''}</div>${c.id in mine ? `<button class="ib sm back" data-key-reset="${c.id}" data-tip="${c.key ? `Back to ${keysShown(c.key, PC)}` : 'Back to none'}" aria-label="Put it back">${ui['undo-2']}</button>` : ''}<button class="keycap${now ? '' : ' none'}" data-record="${c.id}" aria-label="${esc(c.name)}: ${now ? esc(keyOf(c.id)) : 'none'}. Change it">${now ? esc(keyOf(c.id)) : 'Add'}</button></div>`;
};
SECTIONS.keys = () =>
  `<h2>Shortcuts</h2><p class="lede">Click one and press the keys you want. ${keysShown('backspace', PC)} takes it away, Esc leaves it as it is.${S.inApp || window.huddl ? '' : ' Your browser keeps a few for itself, like the one for a new window.'}</p>${[...new Set(COMMANDS.map(c => c.group))].map(g => `<h3>${g}</h3>${card(COMMANDS.filter(c => c.group === g).map(c => keyRow(c)))}`).join('')}<h3>These stay as they are</h3>${card(
    [
      ...(look('send') === 'mod'
        ? [
            ['Send', 'mod+enter'],
            ['New line', 'enter'],
          ]
        : [
            ['Send', 'enter'],
            ['New line', 'shift+enter'],
          ]),
      [
        look('busy') === 'soft' ? 'Stop them and answer now' : 'Add without stopping them',
        look('send') === 'mod' ? 'mod+alt+enter' : 'alt+enter',
      ],
      ...FIXED,
      ...(S.inApp ? [['Open Huddl from anywhere', 'ctrl+alt+i']] : []),
      ...(window.huddl
        ? [
            ['Open Huddl from anywhere', 'ctrl+alt+h'],
            ['Full screen', 'f11'],
          ]
        : []),
    ].map(
      ([n, k]) =>
        `<div class="srow"><div class="grow"><b>${esc(n)}</b></div>${k
          .split(' ')
          .map(x => `<kbd class="keycap still">${esc(/^[@/]$/.test(x) ? x : keysShown(x, PC))}</kbd>`)
          .join('')}</div>`,
    ),
  )}${Object.keys(mineKeys()).length ? `<div class="pageend"><button class="btn" data-keys-all>${ui['undo-2']}Put all shortcuts back</button></div>` : ''}`;
function record(id) {
  const b = $('settings').querySelector(`[data-record="${id}"]`);
  if (!b) return;
  wrong = null;
  b.textContent = 'Press the keys';
  b.classList.add('hearing');
  const end = () => {
      listen(null);
      removeEventListener('pointerdown', away, true);
    },
    away = e => {
      end();
      if (!e.target.closest?.('[data-record]')) redraw();
    };
  addEventListener('pointerdown', away, true);
  listen(k => {
    if (!k) return;
    if (k === 'esc') {
      end();
      return redraw();
    }
    const mine = mineKeys();
    if (k === 'backspace' || k === 'delete') {
      end();
      setKeys({ ...mine, [id]: '' });
      return redraw();
    }
    const no = refuse(k, PC);
    if (no) {
      b.textContent = keysShown(k, PC);
      wrong = { id, text: no };
      end();
      return redraw();
    }
    end();
    const other = usedBy(keysOf(), k, id);
    setKeys({ ...mine, ...(other ? { [other.id]: '' } : {}), [id]: k });
    redraw();
    if (other)
      note(`${other.name} had those keys and has none now`, {
        label: 'Undo',
        run: () => {
          setKeys(mine);
          redraw();
        },
      });
  });
}

/* ---------- who is in a new thread ---------- */
const lazy = {},
  effortsOf = s =>
    lazy[s.model]?.efforts ??
    S.catalog?.find(p => p.id === s.provider)?.models.find(m => m.id === s.model)?.efforts ??
    [],
  fastOf = s => !!S.catalog?.find(p => p.id === s.provider)?.models.find(m => m.id === s.model)?.fast;
const people = () => {
  const l = S.settings.lineup;
  return (
    l
      .map(
        (s, i) =>
          `<div class="srow personrow" data-who="${esc(s.id)}"><button class="face" data-dye="${esc(s.id)}" data-tip="Colour" aria-label="Colour of ${esc(s.name)}" style="--c:${paint(s.color, i)}">${mark(s)}</button><input class="nameis" value="${esc(s.name)}" maxlength="24" aria-label="Name" autocomplete="off" spellcheck="false"><button class="select" data-model="${esc(s.id)}"><span class="cut">${esc(modelName(s.provider, s.model) || 'Choose a model')}</span>${ui['chevron-down']}</button><button class="select thin" data-effort="${esc(s.id)}" ${effortsOf(s).length || fastOf(s) || s.effort ? '' : 'disabled'}><span class="cut">${esc([EFFORT[s.effort] ?? s.effort, s.fast && 'fast'].filter(Boolean).join(', ') || 'Normal')}</span>${ui['chevron-down']}</button><button class="ib sm" data-out="${esc(s.id)}" data-tip="Take ${esc(s.name)} out" aria-label="Take ${esc(s.name)} out" ${l.length < 2 ? 'disabled' : ''}>${ui.x}</button></div>`,
      )
      .join('') +
    (l.length < MOST_PEOPLE
      ? `<button class="srow addrow" data-more-people>${ui['user-plus']}Add someone</button>`
      : '') +
    (l.length > 1 ? `<div class="srow"><b>Colours</b><span class="grow"></span>${patterns(l)}</div>` : '')
  );
};
const line = l => save({ seats: l }),
  change = (id, p) => line(S.settings.lineup.map(s => (s.id === id ? { ...s, ...p } : s)));
function models(at, now, chosen) {
  const p = show(
    at,
    `<label class="find">${ui.search}<input placeholder="Search models" autocomplete="off" aria-label="Search models"></label><div class="mpick scroll"></div>`,
    { end: true, cls: 'models-pop' },
  );
  if (!p) return;
  const input = p.querySelector('input'),
    out = p.querySelector('.mpick');
  const draw = () => {
    const q = input.value.trim().toLowerCase();
    let some = false;
    out.innerHTML =
      (S.catalog ?? [])
        .map(c => {
          const l = c.models.filter(m => `${c.name} ${m.name} ${m.id}`.toLowerCase().includes(q)).slice(0, q ? 60 : 30);
          if (!l.length) return '';
          const rows = l.map((m, i) => {
            const chosen = now?.model === m.id && now.provider === c.id;
            return `<button class="opt${some || i ? '' : ' on'}" data-p="${esc(c.id)}" data-m="${esc(m.id)}">${mark({ provider: c.id, model: m.id })}<span class="grow cut">${esc(m.name.split(' / ').pop())}</span>${chosen ? `<span class="tick">${ui.check}</span>` : ''}</button>`;
          });
          some = true;
          return `<h4>${esc(c.name)}</h4>${rows.join('')}`;
        })
        .join('') ||
      (S.catalog && !S.catalog.length
        ? '<p class="quiet pad">No AI account is connected yet. Connect one under AI accounts.</p>'
        : `<p class="quiet pad">${S.catalog ? 'No models match' : 'Looking for models'}</p>`);
  };
  draw();
  input.oninput = draw;
  placePop(false, true);
  input.focus();
  const take = b => {
    const c = S.catalog.find(c => c.id === b.dataset.p),
      m = c.models.find(m => m.id === b.dataset.m);
    shut();
    chosen({
      provider: c.id,
      model: m.id,
      effort: m.effort ?? m.efforts?.at(-1) ?? '',
      fast: false,
      name: m.name.split(' / ').pop(),
    });
  };
  input.onkeydown = e => {
    const all = [...out.querySelectorAll('.opt')],
      i = all.findIndex(b => b.classList.contains('on'));
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      all[i]?.classList.remove('on');
      const b = all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length];
      b?.classList.add('on');
      b?.scrollIntoView({ block: 'nearest' });
    }
    if (e.key === 'Enter' && all[i]) {
      e.preventDefault();
      take(all[i]);
    }
  };
  out.onclick = e => {
    const b = e.target.closest('.opt');
    if (b) take(b);
  };
}
const free = (name, but) => {
  const used = S.settings.lineup.filter(s => s.id !== but).map(s => s.name.toLowerCase()),
    base = name.replace(/[@\n]/g, '').trim().slice(0, 20) || 'Guest';
  let n = base,
    i = 2;
  while (used.includes(n.toLowerCase())) n = `${base} ${i++}`;
  return n;
};
async function effort(at, s) {
  const m = S.catalog?.find(p => p.id === s.provider)?.models.find(m => m.id === s.model);
  if (m?.lazy && !lazy[s.model])
    lazy[s.model] = await api(`efforts?provider=${s.provider}&model=${encodeURIComponent(s.model)}`).catch(() => ({
      efforts: [],
    }));
  const l = effortsOf(s);
  if (!l.length && !fastOf(s)) return note('This model has no such choice.');
  menu(
    at,
    [
      ...(l.length
        ? [
            { head: 'Reasoning' },
            ...l.map(e => ({ label: EFFORT[e] ?? e, on: s.effort === e, run: () => change(s.id, { effort: e }) })),
          ]
        : []),
      ...(fastOf(s) ? ['-', { label: 'Faster replies', toggle: !!s.fast, run: fast => change(s.id, { fast }) }] : []),
    ],
    { end: true },
  );
}

/* ---------- taking everything along ---------- */
let found = null;
SECTIONS.backup = () =>
  `<h2>Backup</h2><p class="lede">Your settings and shortcuts in one small file, to keep or to take to another computer.</p>${card([`<div class="srow"><div class="grow"><b>Save them to a file</b><small>What agents may do, your wishes for the room and your threads are not in it</small></div><button class="btn" data-export>${ui.download}Save</button></div>`, `<div class="srow"><div class="grow"><b>Bring them in from a file</b><small>You see what changes first. It never changes what agents may do</small></div><button class="btn" data-import>Choose a file</button></div>`])}${found ? `<h3>${esc(found.name)}</h3>${found.list.length ? `${card(found.list.map(([n, v]) => `<div class="srow slim"><div class="grow">${esc(n)}</div><span class="quiet cut">${esc(v)}</span></div>`))}<div class="pageend"><button class="btn main" data-take>Use ${found.list.length === 1 ? 'this' : `these ${found.list.length}`}</button><button class="btn" data-drop-file>Cancel</button>${found.left ? `<span class="quiet">${found.left} left out: not known here, or not for a file to decide</span>` : ''}</div>` : '<p class="quiet pad">Everything in it is already so.</p>'}` : ''}<h3>Start over</h3>${card([`<div class="srow"><div class="grow"><b>Put every setting back to normal</b><small>Looks, layout, notifications and shortcuts. Your threads, people, wishes and what agents may do stay</small></div><button class="btn" data-reset-all>Put back</button></div>`])}`;
const valued = (o, v) =>
  o.k === 'lineup'
    ? v.map(s => s.name).join(', ')
    : o.kind === 'switch'
      ? [true, 'on'].includes(v)
        ? 'On'
        : 'Off'
      : o.of
        ? String(of(o).find(([x]) => x === v)?.[1] ?? v).replace(/\{([^}]+)\}/g, (_, k) => keysShown(k, PC))
        : o.kind === 'tabs'
          ? v
              .split(',')
              .filter(x => x[0] !== '-')
              .join(', ') || 'As they came'
          : String(v || 'System');
const same = (o, v) =>
  o.k === 'lineup' ? JSON.stringify(v) === JSON.stringify(pack(get, {}).settings.lineup) : get(o.k) === v;
async function read(file) {
  try {
    const { set, keys, left } = unpack(await file.text()),
      list = Object.entries(set).filter(([k, v]) => !same(option(k), v)),
      now = keysOf(),
      before = mineKeys();
    setKeys(keys);
    const mine = mineKeys();
    setKeys(before);
    const ks = Object.entries(mine).filter(([id, k]) => now[id] !== k);
    found = {
      name: file.name,
      set: Object.fromEntries(list),
      keys: mine,
      left,
      list: [
        ...list.map(([k, v]) => [option(k).name, valued(option(k), v)]),
        ...ks.map(([id, k]) => [command(id).name, keysShown(k, PC) || 'No shortcut']),
      ],
    };
  } catch (e) {
    note(e.message);
  }
  redraw();
}
export function toServer(p) {
  const { lineup, ...rest } = p,
    seats = lineup?.map((s, i) => ({ id: `s${Date.now().toString(36)}${i}`, ...s }));
  if (seats || Object.keys(rest).length) return save({ ...rest, ...(seats ? { seats } : {}) });
}
export function apply(set) {
  const far = {};
  for (const [k, v] of Object.entries(set)) {
    const o = option(k);
    if (!o) continue;
    if (o.at === 'server' && !k.startsWith('side.')) far[k] = v;
    else put(k, v);
  }
  return toServer(far);
}

/* ---------- changing things ---------- */
export async function set(k, v) {
  const o = option(k);
  if (!o) return;
  if (o.at === 'thread') {
    if ((await thread.change(k.slice(2), v)) === false) return redraw();
    return setTimeout(redraw);
  }
  if (o.at !== 'server' || k.startsWith('side.')) {
    put(k, v);
    return redraw();
  }
  return save(k === 'access' ? accessPatch(v) : { [k]: v });
}
const reset = l => {
  if (l.some(o => o.at === 'thread')) {
    for (const o of l) set(o.k, usual(o));
    return;
  }
  const far = {};
  for (const o of l)
    if (o.at === 'server' && !o.k.startsWith('side.')) far[o.k] = o.def;
    else put(o.k, o.def);
  if ('access' in far) {
    Object.assign(far, accessPatch(far.access));
    if (!far.hands) delete far.access;
  }
  Object.keys(far).length ? save(far) : redraw();
};
const wait = days => {
  const since = Date.now() - days * 864e5;
  return [...S.threads.values()].filter(
    t => !t.archived && !t.pinned && !t.room && !t.dm && !t.guest && !t.busy && !asking(t) && +new Date(t.at) < since,
  ).length;
};
function choose(b, o) {
  if (o.kind === 'mono')
    return menu(
      b,
      [
        { label: 'System', on: !get('mono'), run: () => set('mono', '') },
        ...fonts().map(f => ({ label: f, on: get('mono') === f, run: () => set('mono', f) })),
        '-',
        {
          label: 'Another font',
          sub: 'By its name, as your computer knows it',
          icon: ui.pencil,
          run: () => ownFont($('settings').querySelector('[data-pick=mono]')),
        },
      ],
      { end: true },
    );
  if (o.kind === 'pause') {
    const at = (h, day = 0) => {
      const d = new Date();
      d.setDate(d.getDate() + day);
      d.setHours(h, 0, 0, 0);
      return +d;
    };
    return menu(
      b,
      [
        { label: 'Not paused', on: +get('pause') <= Date.now(), run: () => set('pause', '0') },
        ...[
          ['For half an hour', Date.now() + 18e5],
          ['For two hours', Date.now() + 72e5],
          ['Until tomorrow at 8', at(8, 1)],
        ].map(([label, t]) => ({ label, run: () => set('pause', String(t)) })),
      ],
      { end: true },
    );
  }
  menu(
    b,
    of(o).map(([v, label, sub, icon]) => ({
      label: String(label).replace(/\{([^}]+)\}/g, (_, k) => keysShown(k, PC)),
      sub: o.k === 'tidy' && v ? `${wait(v) || 'None'} right now` : sub,
      icon: icon ? ui[icon] : '',
      on: get(o.k) === v,
      run: () => set(o.k, v),
    })),
    { end: true },
  );
}
function ownFont(at) {
  const p =
    at &&
    show(
      at,
      '<input class="field" maxlength="60" placeholder="Name of the font" aria-label="Name of the font" autocomplete="off" spellcheck="false"><div class="ends"><span class="grow"></span><button class="btn main">Use it</button></div>',
      { cls: 'keepbox', end: true },
    );
  if (!p) return;
  const i = p.querySelector('input'),
    go = () => {
      const v = i.value.trim();
      if (clean('mono', v) === undefined || !v) return note('Type the name of a font.');
      shut();
      set('mono', v);
    };
  i.value = get('mono');
  i.focus();
  i.select();
  i.onkeydown = e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      go();
    }
  };
  p.querySelector('button').onclick = go;
}

const box = $('settings');
// A theme is tried on while the pointer rests on it. Leaving it, or the list, puts the chosen one back.
let rest = 0;
box.addEventListener('pointerover', e => {
  if (e.pointerType === 'touch') return;
  const b = e.target.closest?.('[data-art-is]'),
    was = e.relatedTarget?.closest?.('[data-art-is]');
  if (b === was) return;
  clearTimeout(rest);
  rest = setTimeout(() => tryOn(b ? b.dataset.artIs : null), b ? 140 : 60);
});
box.addEventListener('pointerleave', () => {
  clearTimeout(rest);
  tryOn(null);
});
box.addEventListener('input', e => {
  const k = e.target.dataset.dial;
  if (!k) return;
  e.target.style.setProperty('--at', `${e.target.value}%`);
  e.target.nextElementSibling.value = e.target.value;
  put(k, e.target.value);
});
box.addEventListener('change', e => {
  if (e.target.dataset.dial) redraw();
});
box.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.themeIs) return set('theme', d.themeIs);
  if (d.artIs) {
    clearTimeout(rest);
    return void tryOn(d.artIs).then(() => {
      set('art', d.artIs);
      tryOn(null);
    });
  }
  if (d.tint) return set('accent', d.tint);
  if (d.pick && option(d.pick).kind === 'folder')
    return void import('./pickfolder.js').then(p =>
      p.pickFolder(b, { only: true, now: get(d.pick), choose: v => set(d.pick, v) }),
    );
  if (d.pick) return choose(b, option(d.pick));
  if (d.reset) return reset([option(d.reset)]);
  if (d.resetPage) return reset(OPTIONS.filter(o => o.page === d.resetPage && isSet(o) && here(o)));
  if (d.flick) {
    const o = option(d.flick),
      on = b.getAttribute('aria-checked') !== 'true';
    b.setAttribute('aria-checked', on);
    if (o.k.startsWith('ring.') && on && !S.inApp) window.Notification?.requestPermission?.();
    return void setTimeout(() => set(o.k, o.at ? on : on ? 'on' : 'off'), calm() ? 0 : 160);
  }
  if (d.step) return set(d.step, String(+get(d.step) + +d.by));
  if ('free' in d) {
    freeWidths();
    return redraw();
  }
  if (d.showTab) {
    const l = tabs(),
      t = l.find(t => t.name === d.showTab);
    if (t.on && l.filter(t => t.on).length < 2) return note('One tab has to stay.');
    t.on = !t.on;
    b.setAttribute('aria-checked', t.on);
    return void setTimeout(
      () => {
        setTabs(l);
        redraw();
      },
      calm() ? 0 : 160,
    );
  }
  if (d.record) return record(d.record);
  if (d.keyReset) {
    const m = mineKeys();
    delete m[d.keyReset];
    const c = command(d.keyReset),
      other = usedBy(keysOf(), c.key, c.id);
    if (other) m[other.id] = '';
    setKeys(m);
    return redraw();
  }
  if ('keysAll' in d) {
    const m = mineKeys();
    setKeys({});
    redraw();
    return note('All shortcuts are back', {
      label: 'Undo',
      run: () => {
        setKeys(m);
        redraw();
      },
    });
  }
  if ('try' in d) {
    if (!S.inApp && window.Notification?.permission === 'default')
      return Notification.requestPermission().then(() => {
        redraw();
        sound({ title: 'Huddl', body: 'This is how it tells you.' });
      });
    return sound({ title: 'Huddl', body: 'This is how it tells you.' });
  }
  if (d.model) {
    const s = S.settings.lineup.find(s => s.id === d.model);
    return models(b, s, m =>
      change(s.id, { ...m, name: s.name === modelName(s.provider, s.model) ? free(m.name, s.id) : s.name }),
    );
  }
  if (d.effort)
    return effort(
      b,
      S.settings.lineup.find(s => s.id === d.effort),
    );
  if (d.dye) {
    const i = S.settings.lineup.findIndex(s => s.id === d.dye),
      pop = show(b, tones(S.settings.lineup[i].color ?? i), { cls: 'dyer' });
    return (
      pop &&
      wireTones(pop, {
        seen: c => box.querySelector(`[data-dye="${d.dye}"]`)?.style.setProperty('--c', c),
        chosen: c => change(d.dye, { color: c }),
      })
    );
  }
  if (d.pattern) return line(dress(S.settings.lineup, d.pattern));
  if (d.out) return line(S.settings.lineup.filter(s => s.id !== d.out));
  if ('morePeople' in d)
    return models(b, null, m =>
      line([
        ...S.settings.lineup,
        {
          id: `s${Date.now().toString(36)}`,
          ...m,
          name: free(m.name),
          color: nextTone(S.settings.lineup, m.provider),
        },
      ]),
    );
  if ('export' in d) {
    const u = URL.createObjectURL(
        new Blob([JSON.stringify(pack(get, mineKeys()), null, 2)], { type: 'application/json' }),
      ),
      a = document.createElement('a');
    a.href = u;
    a.download = 'Huddl settings.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 5000);
    return;
  }
  if ('import' in d) {
    const i = node('<input type="file" accept="application/json,.json">');
    i.onchange = () => i.files[0] && read(i.files[0]);
    return i.click();
  }
  if ('dropFile' in d) {
    found = null;
    return redraw();
  }
  if ('take' in d) {
    const f = found;
    found = null;
    setKeys(f.keys);
    Promise.resolve(apply(f.set)).then(() => {
      redraw();
      note('Your settings are in');
    });
    return;
  }
  if ('resetAll' in d) {
    if (!d.sure) {
      d.sure = '1';
      b.textContent = 'Sure? Put all of it back';
      return;
    }
    setKeys({});
    freeWidths();
    reset(OPTIONS.filter(o => !o.keep && o.at !== 'thread' && !['words', 'people'].includes(o.kind) && o.def !== null));
    return note('Everything is back to normal');
  }
});
box.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.time && t.value) set(t.dataset.time, t.value);
  if ('ownTint' in t.dataset) set('accent', t.value);
  if (t.matches('.nameis')) {
    const id = t.closest('[data-who]').dataset.who,
      v = t.value.trim();
    if (!v) return redraw();
    change(id, { name: free(v, id) });
  }
});
box.addEventListener('input', e => {
  if ('ownTint' in e.target.dataset)
    document.documentElement.style.setProperty(
      '--accent',
      accentOf(e.target.value, document.documentElement.dataset.theme === 'dark'),
    );
  if ('hunt' in e.target.dataset) {
    hunt = e.target.value;
    $('oldList').innerHTML = olds(
      [...S.threads.values()].filter(t => t.archived && !t.dm).sort((a, b) => b.at.localeCompare(a.at)),
    );
  }
});
// Tabs are moved by dragging their handle, or with the arrow keys on it.
const shift = (name, to) => {
  const l = tabs(),
    i = l.findIndex(t => t.name === name),
    [t] = l.splice(i, 1);
  l.splice(Math.max(0, Math.min(l.length, to)), 0, t);
  setTabs(l);
  redraw();
  box.querySelector(`[data-tab="${name}"] [data-grab]`)?.focus({ focusVisible: false });
};
box.addEventListener('keydown', e => {
  const h = e.target.closest?.('[data-grab]');
  if (h && ['ArrowUp', 'ArrowDown'].includes(e.key)) {
    e.preventDefault();
    const name = h.closest('.tabrow').dataset.tab;
    shift(name, tabs().findIndex(t => t.name === name) + (e.key === 'ArrowUp' ? -1 : 1));
    box.querySelector(`[data-tab="${name}"] [data-grab]`)?.focus();
  }
  if (e.key === 'Enter' && e.target.matches?.('.nameis')) e.target.blur();
});
box.addEventListener('pointerdown', e => {
  const h = e.target.closest?.('[data-grab]');
  if (!h || e.button) return;
  e.preventDefault();
  const r = h.closest('.tabrow'),
    all = [...r.parentNode.children],
    tall = r.offsetHeight,
    from = all.indexOf(r),
    y = e.clientY;
  let to = from;
  h.setPointerCapture(e.pointerId);
  r.classList.add('held');
  h.onpointermove = m => {
    const by = Math.max(-from * tall, Math.min((all.length - 1 - from) * tall, m.clientY - y));
    to = from + Math.round(by / tall);
    r.style.transform = `translateY(${by}px)`;
    all.forEach((x, i) => {
      if (x !== r)
        x.style.transform =
          i > from && i <= to ? `translateY(${-tall}px)` : i < from && i >= to ? `translateY(${tall}px)` : '';
    });
  };
  h.onpointerup = h.onpointercancel = () => {
    h.onpointermove = h.onpointerup = h.onpointercancel = null;
    if (to !== from) shift(r.dataset.tab, to);
    else {
      for (const x of all) x.style.transform = '';
      r.classList.remove('held');
    }
  };
});

/* ---------- searching ---------- */
export function results(q, others) {
  const l = search(q).filter(here),
    w = q.toLowerCase().trim(),
    keys = COMMANDS.filter(c => `${c.name} ${keyOf(c.id)} shortcut`.toLowerCase().includes(w)),
    go = others.filter(([, n, , more]) => `${n} ${more ?? ''}`.toLowerCase().includes(w));
  return `<h2>Found for “${esc(q.trim())}”</h2>${go.length ? card(go.map(([id, n, i]) => `<button class="srow gorow" data-page="${id}">${ui[i]}<b class="grow">${esc(n)}</b>${ui['chevron-right']}</button>`)) : ''}${l.some(o => o.kind === 'theme') ? BIG.theme(option('theme')) : ''}${card(
    l
      .filter(o => o.kind !== 'theme')
      .slice(0, 24)
      .map(o =>
        BIG[o.kind]
          ? `<button class="srow gorow" data-page="${o.page}" data-to="${o.k}"><span class="grow"><b>${esc(o.name)}</b><small>${esc(o.sub)}</small></span>${ui['chevron-right']}</button>`
          : row(o, true),
      ),
  )}${keys.length ? `<h3>Shortcuts</h3>${card(keys.slice(0, 12).map(c => keyRow(c)))}` : ''}${l.length || keys.length || go.length ? '' : `<div class="empty">${ui.search}<b>No setting by that name</b><p>Try a plainer word, like size, quiet or colour.</p></div>`}`;
}
// Brings one setting into sight and shows which one it is.
export function point(k) {
  const r = box.querySelector(`[data-row="${CSS.escape(k)}"]`);
  if (!r) return;
  r.scrollIntoView({ block: 'center' });
  r.classList.add('pointed');
  setTimeout(() => r.classList.remove('pointed'), 1600);
}
