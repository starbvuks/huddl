// The conversation: what everyone says, live, including anything they draw.
import {
  S,
  $,
  look,
  esc,
  node,
  ui,
  logo,
  dressed,
  face,
  setHtml,
  seat,
  nameOf,
  meIs,
  man,
  mine,
  manName,
  manFace,
  colorOf,
  linked,
  mark,
  brings,
  modelName,
  byNumber,
  links,
  plain,
  clock,
  busyState,
  calm,
  list,
} from './core.js';
import { drawAsk } from './ask.js';
import { askBlocks } from './asks.js';
import { groupsAfter, showInFeed } from './acts.js';
import { cards } from './reports.js';
import { liveSteps, moved, onHost, onSteps, partsOf, traced } from './trace.js';
import { cardAfter, carded, counted, hasRow, homeOf, onRowed, results, stale, touch } from './card.js';
import { begin, end, ledTo, onTale, pass, spoken, tale, talesAfter } from './tale.js';
import { answer, hydrate } from './answer.js';
import { aimIn, seen } from './shown.js';
import { drawFacts, handed, proof, watch } from './results.js';
import { kindOfLook, since, story } from './steps.js';
import { troubleOf } from './accounts.js';
import { NAMES } from './usage.js';

/* ---------- words ---------- */
const tokens = new WeakMap();
function tokenFor(seats) {
  const t = tokens.get(seats);
  if (t) return t;
  const names = seats
    .map(x => x.name)
    .sort((a, b) => b.length - a.length)
    .map(n => esc(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const token = new RegExp(
    `(\`[^\`\\n]+\`)|(\\*\\*[^*\\n]+\\*\\*)|\\[([^\\]\\n]+)\\]\\((https?://[^\\s)]+)\\)|\\[([^\\]\\n]+)\\]\\((?:&#60;|&lt;)?(?:file://)?((?:~?/|[A-Za-z]:[\\\\/])[^)\\n]+?)(?:&#62;|&gt;)?\\)|(https?://[^\\s<>()"']+[^\\s<>()"'.,;:!?])|(^|[^\\w&/#])#(\\d+)\\b|(@(?:${[...names, 'everyone', 'all'].join('|')})(?!\\w))|!\\[([^\\]\\n]*)\\]\\(([^)\\n]+)\\)|(?<![\\w*])\\*(?=[^\\s*])([^*\\n]+?)\\*(?![\\w*])`,
    'gi',
  );
  tokens.set(seats, token);
  return token;
}
export function inline(s) {
  return esc(s).replace(
    tokenFor(S.cur.seats),
    (all, code, bold, label, to, named, path, url, pre, n, at, alt, pic, soft) => {
      if (code) return `<code>${code.slice(1, -1)}</code>`;
      if (bold) return `<strong>${bold.slice(2, -2).replace(/`([^`]+)`/g, '<code>$1</code>')}</strong>`;
      if (soft) return `<em>${soft}</em>`;
      if (pic) return alt || pic.split(/[\\/]/).pop();
      if (path)
        return S.guest
          ? named
          : `<button class="ref" data-do="fileAt" data-path="${path}" data-tip="${path}">${named.replace(/^`|`$/g, '')}</button>`;
      if (to || url) return `<a href="${to || url}" target="_blank" rel="noopener noreferrer">${label || url}</a>`;
      if (at) return `<span class="at">${at}</span>`;
      if (!byNumber(+n)) return all;
      const b = `<button class="ref" data-do="goto" data-n="${n}">#${n}</button>`;
      return pre === '(' ? `<span class="nb">(${b}</span>` : pre + b;
    },
  );
}
function split(text) {
  // words, code, and the two kinds of drawing
  const parts = [];
  let at = 0;
  for (const m of text.matchAll(/```([\w-]*)[^\n]*\n([\s\S]*?)(```|$)/g)) {
    if (text.slice(at, m.index).trim()) parts.push({ kind: 'prose', src: text.slice(at, m.index) });
    const l = m[1].toLowerCase();
    parts.push({
      kind: l === 'ask' ? 'ask' : /^openui/.test(l) ? 'ui' : /^(html|svg)$/.test(l) ? 'page' : 'code',
      lang: l,
      src: m[2],
      open: !m[3],
    });
    at = m.index + m[0].length;
  }
  if (text.slice(at).trim() || !parts.length) parts.push({ kind: 'prose', src: text.slice(at) });
  return parts;
}
let visual;
const loadVisual = () => {
  if (!visual) {
    document.head.append(node('<link rel="stylesheet" href="/vendor/visual.css">'));
    visual = import('/vendor/visual.js');
  }
  return visual;
};
let onVisual = () => {};
export const visualAction = f => {
  onVisual = f;
};
const dark = () => document.documentElement.dataset.theme === 'dark',
  cssVars = () => {
    const c = getComputedStyle(document.documentElement),
      v = {};
    for (const k of ['--text', '--dim', '--line', '--fill', '--card', '--accent', '--font'])
      v[k] = c.getPropertyValue(k).trim();
    return v;
  };
// A page of their own keeps the plain white paper every browser gives it; a drawing takes on the look of the room.
const PAPER = { vars: { '--text': '#111', '--font': 'system-ui' }, dark: false },
  frames = new Set();
addEventListener('message', e => {
  for (const f of frames) {
    if (!f.isConnected) {
      frames.delete(f);
      continue;
    }
    if (f.contentWindow !== e.source) continue;
    if (e.data?.ready)
      f.contentWindow.postMessage({ html: f._src, ...(f._page ? PAPER : { vars: cssVars(), dark: dark() }) }, '*');
    if (typeof e.data?.say === 'string' && e.data.say.trim()) offer(f, e.data.say.trim().slice(0, 1200));
    if (Number.isFinite(e.data?.height)) f.style.height = `${Math.min(1200, Math.max(40, e.data.height + 2))}px`;
  }
});
// A drawing can suggest an answer, but only the user's own click sends it.
function offer(f, words) {
  const part = f.closest('.part');
  if (!part?.closest('#list, .inuse')) return;
  let b = part.querySelector('.offer');
  if (!b) {
    b = node(
      '<div class="offer"><span class="grow words"></span><button class="ib sm" data-do="dropOffer" data-tip="Dismiss" aria-label="Dismiss">' +
        ui.x +
        '</button><button class="btn main" data-do="sendOffer">Send to the room</button></div>',
    );
    part.append(b);
  }
  b._words = words;
  b.querySelector('.words').textContent = words;
}
export const sealed = (html, title = 'A drawing by a model', page = false) => {
  const f = node('<iframe sandbox="allow-scripts" src="/frame"></iframe>');
  f.title = title;
  f._src = html;
  f._page = page;
  frames.add(f);
  return f;
};
// While someone writes, only the last sentence is new. What stands already is not read again: WebKit takes its time over the pattern above.
const reader = el => {
  const was = el._said,
    now = new Map();
  el._said = now;
  return s => {
    if (!now.has(s)) now.set(s, was?.get(s) ?? inline(s));
    return now.get(s);
  };
};
export function render(body, text, live, bare, own = bare) {
  const parts = split(text);
  if (bare) for (const p of parts) if (p.kind !== 'prose') p.kind = 'code'; // what the other person writes is words and code, never something that runs here
  while (body.children.length > parts.length) body.lastElementChild.remove();
  parts.forEach((p, i) => {
    let el = body.children[i];
    if (!el || el._kind !== p.kind) {
      const n = node(`<div class="part ${p.kind}"></div>`);
      n._kind = p.kind;
      el ? el.replaceWith(n) : body.append(n);
      el = n;
    }
    if (el._src === p.src && el._open === p.open && !(el._early && !live)) return;
    el._early = !!live && p.kind === 'ask';
    const grew = live && p.kind === 'prose' && el._src && p.src.startsWith(el._src);
    el._src = p.src;
    el._open = p.open;
    if (p.kind === 'prose') {
      const next = answer(p.src, live ? reader(el) : inline, own),
        was = el._blocks ?? [];
      let k = 0;
      while (k < was.length && k < next.length && was[k] === next[k]) k++;
      while (el.children.length > Math.max(k, Math.min(was.length, next.length))) el.lastElementChild.remove();
      for (; k < next.length; k++) {
        const n = node(next[k]),
          old = el.children[k];
        if (!old) {
          if (grew) n.classList.add('fresh');
          el.append(n);
        } else if (old.tagName === n.tagName) old.innerHTML = n.innerHTML;
        else old.replaceWith(n);
      }
      el._blocks = next;
      hydrate(el);
    }
    if (p.kind === 'code')
      el.innerHTML = `<div class="codehead"><span>${esc(p.lang || 'text')}</span><button class="ib sm" data-do="copyCode" data-tip="Copy">${ui.copy}</button></div><pre>${esc(p.src.replace(/\n$/, ''))}</pre>`;
    if (p.kind === 'ask') drawAsk(el, live);
    if (p.kind === 'ui') {
      el._tools ??= tools(el, 'openui');
      el._box ??= el.appendChild(node('<div class="canvas"></div>'));
      loadVisual().then(
        v =>
          el.isConnected &&
          v.draw(el._box, el._src, { live: !!(live && p.open), dark: dark(), onAction: e => onVisual(e, el) }),
        () => {
          el._box.textContent = 'This drawing could not be shown.';
        },
      );
    }
    if (p.kind === 'page') {
      if (live && p.open) {
        if (!el._wait) {
          el._wait = true;
          el.innerHTML = `<div class="wait">${ui.sparkles}<span class="shine">Drawing</span></div>`;
        }
        return;
      }
      el._wait = false;
      el.replaceChildren();
      tools(el, 'html');
      el.append(sealed(p.src));
    }
  });
}
const tools = el => {
  const t = node(
    `<div class="arttools"><button class="ib sm" data-do="copyArt" data-tip="Copy source">${ui.copy}</button></div>`,
  );
  el.append(t);
  return t;
};
export function restyle() {
  for (const f of frames)
    if (f.isConnected && !f._page) f.contentWindow?.postMessage({ vars: cssVars(), dark: dark() }, '*');
  if (visual)
    document.querySelectorAll('.part.ui').forEach(el => {
      loadVisual().then(v => v.draw(el._box, el._src, { live: false, dark: dark(), onAction: e => onVisual(e, el) }));
    });
}

/* ---------- messages ---------- */
const KIND = { spark: ['💡', 'Sparked something for'], agree: ['👍', 'Agreed:'], doubt: ['🤔', 'Doubted by'] };
export const REACT = [
  ['agree', '👍'],
  ['❤️', '❤️'],
  ['😂', '😂'],
  ['🔥', '🔥'],
  ['👀', '👀'],
  ['✅', '✅'],
  ['spark', '💡'],
  ['doubt', '🤔'],
];
// What someone opened while thinking, in the words of a person: files, pages, searches, know-how.
const sort = o =>
  o.startsWith('? ')
    ? ['search', 'Looked up', o.slice(2)]
    : /^https?:/.test(o)
      ? ['globe', 'Read', o.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')]
      : o.startsWith('skill ')
        ? ['zap', 'Used the skill', o.slice(6)]
        : o.startsWith('canvas')
          ? ['frame', 'Looked at', o === 'canvas' ? 'the canvas' : `“${o.slice(7)}” on the canvas`]
          : ['file-text', 'Looked at', o.split(/[\\/]/).pop()];
const NOW = {
  'Looked up': 'Looking up',
  Read: 'Reading',
  'Used the skill': 'Using the skill',
  'Looked at': 'Looking at',
};
export const doing = o => {
  const [icon, did, what] = sort(o);
  return { icon, text: `${NOW[did]} ${what}`, did: `${did} ${what}` };
};
// Conversations from before their steps were kept know only what was opened.
function looked(m) {
  const l = m.opened ?? [];
  if (!l.length || traced(m)) return [];
  const all = l.map(sort),
    sum = {};
  for (const o of l) {
    const k = kindOfLook(o);
    sum[k] = (sum[k] ?? 0) + 1;
  }
  return [
    node(
      `<div class="trace"><button class="tr-head" data-do="opened" aria-expanded="false"><span class="cut">${esc(story(sum))}</span>${ui['chevron-right']}</button><div class="files" hidden>${l.map((o, i) => `<span>${ui[all[i][0]]}${esc(o.replace(/^(\? |skill )/, ''))}</span>`).join('')}</div></div>`,
    ),
  ];
}
const has = m =>
  m.takes?.length
    ? `<span class="has">${m.takes.map(id => (seat(id) ? face(seat(id), 'small') : '')).join('')}${esc(list(m.takes.map(nameOf)))} ${m.takes.length > 1 ? 'have' : 'has'} this</span>`
    : '';
const head = (m, live) => {
  const to = !live && m.round !== 'first' ? links(m) : [];
  return `<div class="head">${face(m, 'small')}<b style="--c:${colorOf(m.from)}">${esc(m.name ?? nameOf(m.from))}</b><span class="model cut">${dressed(m) ? logo(m) : ''}${esc(modelName(m.provider, m.model))}</span>${m.via ? (m.room && S.threads.has(m.room) ? `<button class="to cut toRoom" data-do="open" data-id="${esc(m.room)}">from ${esc(S.threads.get(m.room).title)}</button>` : `<span class="to cut">from ${esc(m.via)}</span>`) : ''}${to.length ? `<span class="to cut">to ${esc(to.map(nameOf).join(', '))}</span>` : ''}<span class="grow"></span>${live ? '' : `${acts(m)}<span class="num">#${m.n}</span>${stamp(m)}`}</div>`;
};
const stamp = m => `<time class="sent">${clock(m.at)}</time>`,
  own = m => m.from === 'user' && !m.who && !m.reply?.values;
const acts = m =>
  `<span class="acts"><time>${clock(m.at)}</time><button class="ib sm" data-do="react" data-n="${m.n}" data-tip="React">${ui['smile-plus']}</button><button class="ib sm" data-do="reply" data-n="${m.n}" data-tip="Reply">${ui.reply}</button>${S.side ? `<button class="ib sm" data-do="share" data-n="${m.n}" data-tip="Send to the room">${ui.users}</button>` : `${m.from !== 'user' && seat(m.from) ? `<button class="ib sm" data-do="asideOn" data-n="${m.n}" data-tip="Talk on the side">${ui['message-circle']}</button>` : ''}<button class="ib sm" data-do="keep" data-n="${m.n}" data-tip="Keep on the board">${ui['sticky-note']}</button>`}<button class="ib sm" data-do="copy" data-n="${m.n}" data-tip="Copy">${ui.copy}</button>${S.guest ? '' : `${own(m) ? `<button class="ib sm" data-do="again" data-n="${m.n}" data-tip="Change it and send again">${ui.pencil}</button>` : ''}${S.side ? '' : `<button class="ib sm" data-do="msgMore" data-n="${m.n}" aria-label="More">${ui.ellipsis}</button>`}`}</span>`;
// Work that had to wait, or went to a room that was open already. What became of a message is on its work card.
function site(m) {
  if (S.cur.queue?.some(q => q.n === m.n))
    return '<span class="has">Everyone has their hands full. This starts as soon as someone is free.</span>';
  const t = m.room && S.threads.get(m.room),
    w = t?.room?.work;
  return carded(m.n)
    ? ''
    : w
      ? `<button class="has toRoom" data-do="open" data-id="${esc(t.id)}">${ui['door-open']}Went to ${esc(t.title)}</button>`
      : null;
}
export const sites = id => {
  stale();
  touch(true);
  for (const m of S.cur?.messages ?? []) if (m.from === 'user' && m.room && (!id || m.room === id)) updateExtras(m.n);
  for (const el of $('list').querySelectorAll('.msg > .pr-box')) {
    const m = byNumber(+el.parentElement.dataset.n);
    if (m) drawFacts(el, m);
  }
};
setInterval(() => sites(), 30_000);
export function extras(m) {
  const by = {};
  for (const r of S.cur.reactions) if (r.n === m.n) (by[r.kind] ??= []).push(r.by);
  return (
    (m.planned ? `<span class="kept">${ui['calendar-clock']}<span>Planned</span></span>` : '') +
    (m.from === 'user' ? (site(m) ?? has(m)) : '') +
    (m.added ?? [])
      .map(
        a =>
          `<span class="kept${a.kind === 'decided' ? ' decided' : ''}">${ui[a.kind === 'idea' ? 'lightbulb' : a.kind === 'decided' ? 'circle-check' : 'circle-question-mark']}<span>${esc(a.text)}</span></span>`,
      )
      .join('') +
    Object.entries(by)
      .map(([k, who]) => {
        const [sign, says] = KIND[k] ?? [k, ''];
        return `<button class="react${who.some(meIs) ? ' mine' : ''}" data-do="reactWith" data-n="${m.n}" data-k="${esc(k)}" data-tip="${esc(`${says} ${list(who.map(nameOf))}`.trim())}"><b>${esc(sign)}</b><span>${who.length > 1 ? who.length : esc(nameOf(who[0]))}</span></button>`;
      })
      .join('') +
    (m.cut ? '<span class="cutoff">Stopped here</span>' : '')
  );
}
const abouts = m =>
  m.reply
    ? answering(m)
    : m.about?.length
      ? `<div class="abouts">${m.about.map(a => `<button class="quote" ${a.n ? `data-do="goto" data-n="${a.n}"` : 'disabled'}>${ui[a.kind === 'idea' ? 'lightbulb' : a.kind === 'question' ? 'circle-question-mark' : 'quote']}<span>${esc(a.text)}</span></button>`).join('')}</div>`
      : '';
function answering(m) {
  const from = byNumber(m.reply.n);
  if (!from) return '';
  const qs = m.reply.values && askBlocks(from.text)[m.reply.k ?? 0];
  return `<div class="abouts"><button class="quote" data-do="goto" data-n="${from.n}">${ui.reply}<span>${esc(qs?.length === 1 ? qs[0].q : `Answering ${nameOf(from.from)}`)}</span></button></div>`;
}
// What one of them says to another while they work, in a project: one line until it is opened, so the results stand out. Never what needs the user.
const FOR_YOU =
  /\b(the user|you)\b[^.!?\n]{0,60}\b(ok|okay|yes|approv\w*|decide|decision|permission|choose|confirm)\b|\b(needs?|waits? for|ask) the user\b/i;
const talks = new WeakMap(),
  among = m => {
    let v = talks.get(m);
    if (v?.t !== m.text) {
      v = { t: m.text, on: between(m) };
      talks.set(m, v);
    }
    return v.on;
  },
  full = n => {
    const m = byNumber(n);
    return !!m && !among(m);
  };
const between = m =>
  m.from !== 'user' &&
  m.round !== 'first' &&
  !!m.to?.length &&
  /^\s*@/.test(m.text) &&
  !!S.cur?.folder &&
  !S.cur.dm &&
  !S.cur.room &&
  !S.side &&
  !m.files?.length &&
  !m.links?.length &&
  !m.reports?.length &&
  !askBlocks(m.text).length &&
  !/```/.test(m.text) &&
  !FOR_YOU.test(m.text);
export const unfold = (el, on = !el.classList.contains('open')) => {
  el.classList.toggle('open', on);
  el.querySelector(':scope > .fold')?.setAttribute('aria-expanded', on);
};
// Several in a row from one person read as one: the name and the face stand at the first.
const follows = m => {
  if (look('times') === 'always') return false;
  const was = S.cur.messages[S.cur.messages.indexOf(m) - 1];
  return (
    !!was &&
    was.from === m.from &&
    m.from !== 'user' &&
    m.round !== 'first' &&
    was.round !== 'first' &&
    !m.via &&
    !links(m).length &&
    !among(m) &&
    !among(was) &&
    new Date(m.at) - new Date(was.at) < 15 * 60_000
  );
};
function fill(el, m) {
  el.dataset.n = m.n;
  el.dataset.seat = m.from;
  el.classList.toggle('among', among(m));
  const was = el._live && el.querySelector('.body'),
    user = m.from === 'user';
  el._live = false;
  el.classList.toggle('same', follows(m));
  if (user)
    el.innerHTML = `${mine(m) ? manFace(man(m), 'mine') : `<div class="head">${manFace(man(m))}<b>${esc(manName(man(m), m))}</b></div>`}${abouts(m)}${handed({ ...m, links: null })}<div class="body bubble"${m.text ? '' : ' hidden'}></div>${handed({ ...m, files: null })}<div class="extra">${extras(m)}</div><div class="under">${stamp(m)}${acts(m)}</div>`;
  else
    el.innerHTML = `${among(m) ? spoken(m) : ''}${head(m)}<div class="body"${m.text ? '' : ' hidden'}></div>${handed(m)}${seen(m)}<div class="reps">${cards(m)}</div><div class="extra">${extras(m)}</div>${among(m) ? `<button class="refold" data-do="unfold" data-n="${m.n}">Fold</button>` : ''}`;
  if (was) {
    was.hidden = !m.text;
    el.querySelector('.body').replaceWith(was);
    was.querySelector('.fresh')?.classList.remove('fresh');
    was.querySelectorAll(':scope > .wait, :scope > .oops').forEach(x => {
      x.remove();
    });
  }
  render(el.querySelector('.body'), m.text, false, !!m.who, user);
  if (!user) {
    const work = workOf(m);
    if (work.length) el.querySelector(':scope > .extra').before(proof(m, work));
    once(el, m);
  }
  watch(el);
  aimIn(el);
  return el;
}
// A link that has its card is not shown a second time as a button.
function once(el, m) {
  for (const l of m.links ?? [])
    for (const a of el.querySelectorAll('.body .go[href]'))
      if (a.href === new URL(l.url, location.href).href) {
        const said = a.querySelector('b')?.textContent,
          card =
            !l.title && said && !/[/:]/.test(said) && [...el.querySelectorAll('.lcard')].find(c => c.href === a.href);
        if (card) card.querySelector('b').textContent = said;
        const row = a.parentElement;
        a.remove();
        if (!row.children.length) row.remove();
      }
}
const workOf = m => (among(m) ? [] : [...partsOf(m), ...(look('opened') === 'off' ? [] : looked(m))]);
const factsOf = n => {
  const m = byNumber(n),
    el = m && $('list').querySelector(`.msg[data-n="${n}"]`);
  if (!el || m.from === 'user') return;
  el.querySelector(':scope > .pr-box')?.remove();
  const work = workOf(m);
  if (work.length) el.querySelector(':scope > .extra').before(proof(m, work));
};
// Several of them answering what you just said stand side by side, whether it woke them or they were at work already. What they say to
// each other first does not count; the first word to each other after that, or a second one from somebody, ends it.
const SOON = 10 * 60_000;
export function answers(m) {
  if (m.from === 'user' || look('takes') === 'list') return [];
  const l = S.cur.messages,
    i = l.lastIndexOf(m);
  let u = i;
  while (u >= 0 && i - u < 40 && l[u].from !== 'user') u--;
  if (l[u]?.from !== 'user') return m.round === 'first' ? [m] : [];
  const run = [];
  for (let k = u + 1; k < l.length && l[k].from !== 'user'; k++) {
    const x = l[k];
    if (among(x)) {
      if (run.length) break;
      continue;
    }
    if (run.some(y => y.from === x.from) || (x.round !== 'first' && Date.parse(x.at) - Date.parse(l[u].at) > SOON))
      break;
    run.push(x);
  }
  return run.includes(m) && (run.length > 1 || m.round === 'first') ? run : [];
}
let takes = null;
const shape = () => {
  if (takes)
    takes.dataset.n =
      Math.min(takes.children.length, 2) + (takes.children.length > 2 && takes.children.length % 2 ? '-odd' : '');
};
const liveEl = id =>
  $('live').querySelector(`[data-seat="${CSS.escape(id)}"]`) ??
  [...(takes?.children ?? [])].find(c => c.dataset.seat === id && c._live);
let into = $('list');
// A conversation from outside is one line (src/brought.mjs says what). Opening it is up to bring.js.
const broughtIn = ({ n, text, brought: b }) =>
  `<article class="msg brought" data-n="${n}"><button class="oldHead" data-do="brought" aria-expanded="false">${mark(b)}<span class="grow"><b>${esc(text)}</b><small>${esc(b.says)}</small></span>${ui['chevron-right']}</button><div class="oldIn" hidden></div></article>`;
export function place(m, animate, past) {
  if (S.deck) return; // with several threads open, each pane draws its own
  if (m.brought) {
    takes = null;
    const el = node(broughtIn(m));
    into.append(el);
    return el;
  }
  const human = m.from === 'user',
    w = !human && !past && liveEl(m.from);
  let el;
  const run = human ? [] : answers(m);
  if (human) {
    takes = null;
    el = node(`<article class="msg me${mine(m) ? '' : ' them'}"></article>`);
    into.append(fill(el, m));
  } else if (run.length) {
    if (w && w.parentNode === takes) return fill(w, m);
    const n = String(run[0].n);
    if (takes && !takes.dataset.of) takes.dataset.of = n; // begun by somebody still writing
    if (takes?.dataset.of !== n) {
      const alone = run[0] !== m && into.querySelector(`:scope > .msg[data-n="${n}"]`); // it stood there by itself until now
      takes = node(`<div class="takes" data-of="${n}"></div>`);
      if (alone) {
        alone.replaceWith(takes);
        alone.classList.remove('line');
        takes.append(alone);
      } else into.append(takes);
    }
    el = w || node('<article class="msg"></article>');
    el.classList.remove('line');
    takes.append(fill(el, m));
    shape();
  } else {
    const was = w && w.parentNode === $('live');
    el = was ? w : node('<article class="msg line"></article>');
    if (!was) into.append(el);
    fill(el, m);
    if (was) {
      into.append(el);
      prune();
      arrived(m);
      return el;
    }
  }
  if (animate) el.classList.add('in');
  if (!past) {
    prune();
    arrived(m);
  }
  return el;
}
// What came with a message: the card of what it started, the lines that led to it, and whether it is the result.
function arrived(m) {
  if (m.from === 'user') return stale();
  ledTo(m);
  finals();
}
const finals = () => {
  const set = S.cur.jobs?.length ? results(m => !among(m)) : null;
  for (const el of $('list').querySelectorAll('.msg[data-n]')) {
    const on = !!set?.has(+el.dataset.n);
    if (el.classList.contains('final') !== on) el.classList.toggle('final', on);
  }
};
/* Only the recent part of a long conversation is on the page. Scrolling up brings in more, and going back down lets it go again. */
const STEP = 50,
  FIRST = 20;
let start = 0; // the first look takes only what fits and a little more, so a thread is there at once
const whole = i => {
  const l = S.cur.messages;
  const run = l[i] ? answers(l[i]) : [];
  return Math.max(0, run.length ? l.indexOf(run[0]) - 1 : i);
};
function build(from, to) {
  begin();
  const keep = takes,
    box = document.createDocumentFragment();
  into = box;
  takes = null;
  for (let i = from; i < to; i++) {
    const m = S.cur.messages[i];
    place(m, false, true);
    if (m.from === 'user') box.append(...cardAfter(m.n));
    if (S.cur.acts?.length) box.append(...groupsAfter(m.n));
    box.append(...talesAfter(m.n));
    if (S.cur.branch?.n === m.n)
      box.append(
        node(
          `<div class="split-here"><span>You carried on here from ${S.threads.has(S.cur.branch.from) ? `<button data-do="open" data-id="${S.cur.branch.from}">${esc(S.threads.get(S.cur.branch.from).title)}</button>` : esc(S.cur.branch.title)}</span></div>`,
        ),
      );
  }
  into = $('list');
  const last = takes;
  takes = keep;
  end();
  return { box, last };
}
function older(to = whole(start - STEP)) {
  if (start <= to || document.body.classList.contains('coming-in')) return;
  const { box } = build(to, start),
    gap = feed.scrollHeight - feed.scrollTop;
  start = to;
  $('list').prepend(box);
  counted();
  finals();
  feed.scrollTop = feed.scrollHeight - gap;
}
function prune() {
  const l = $('list');
  if (!scroll.stick || l.children.length < STEP * 3) return;
  const cut = whole(S.cur.messages.length - STEP),
    first = S.cur.messages[cut]?.n;
  if (cut <= start) return;
  while (l.firstElementChild) {
    const n = +(
      l.firstElementChild.dataset.n ??
      l.firstElementChild.querySelector('.msg')?.dataset.n ??
      l.firstElementChild.dataset.g?.split('-')[0] ??
      first - 1
    );
    if (n >= first) break;
    l.firstElementChild.remove();
  }
  start = cut;
  counted();
}
export function placeAct(a) {
  if (S.deck) return;
  const g = showInFeed(a);
  if (g) putAfter(g, a.after);
}
// A record that stands on its own goes right after the message it followed.
function putAfter(g, n) {
  if (n < (S.cur.messages[start]?.n ?? 0)) return;
  const l = $('list'),
    at = [...l.querySelectorAll('.msg[data-n]')].findLast(e => +e.dataset.n <= n);
  if (!at) return l.append(g);
  let el = at;
  while (el.parentNode !== l) el = el.parentNode;
  while (el.nextElementSibling?.matches('.did, .tl, .wk')) el = el.nextElementSibling;
  el.after(g);
  g.classList.add('in');
}
// A job began, moved or ended: its card is there and says it.
export function worked(job, went, n = homeOf(job)) {
  stale();
  if (n && carded(n) && !$('feed').querySelector(`[data-wk="${n}"]`)) {
    $('list')
      .querySelector(`.msg[data-n="${n}"]`)
      ?.after(...cardAfter(n));
    updateExtras(n);
  }
  touch(true);
  if (went) pass(went);
  if (job.state === 'done') finals();
}
onTale(full, putAfter);
onSteps(g => {
  if (g.m) factsOf(g.m);
  tale(g);
  if (hasRow(g.by)) touch();
}, hasRow);
onRowed(id => {
  const v = S.cur.live.find(v => v.id === id);
  if (v) {
    drawLive(v);
    moved(v);
  }
});
onHost(
  id => {
    const el = liveEl(id);
    return el?._live ? el : null;
  },
  v => drawLive(v),
);
export function drawLive(v) {
  if (S.deck) return;
  const s = seat(v.id);
  if (!s) return;
  let el = liveEl(v.id);
  const quiet =
    hasRow(v.id) &&
    v.state !== 'error' &&
    (!v.live || (/^\s*@/.test(v.live) && !!S.cur.folder && look('talk') === 'fold'));
  if (hasRow(v.id)) touch();
  if (quiet || (!busyState(v) && v.state !== 'error')) {
    if (el) {
      const p = el.parentNode;
      el.remove();
      if (p === takes) {
        if (takes.children.length) shape();
        else {
          takes.remove();
          takes = null;
        }
      }
    }
    return moved(v);
  }
  if (!el) {
    const first = v.round === 'first' && look('takes') !== 'list';
    el = node(`<article class="msg${first ? '' : ' line in'}" data-seat="${esc(v.id)}"></article>`);
    el._live = true;
    if (first) {
      if (!takes) {
        takes = node('<div class="takes in"></div>');
        $('list').append(takes);
      }
      takes.append(el);
      shape();
    } else $('live').append(el);
    el.innerHTML = `${head({ ...s, from: s.id }, true)}<div class="body"></div>`;
  }
  const body = el.querySelector('.body'),
    at = liveSteps(v);
  body.hidden = at && !v.live && v.state !== 'error';
  if (v.state === 'error') {
    const own = S.keys?.have?.find(k => k.id === s.provider),
      { says, fix } = troubleOf(
        v.error,
        own?.name ?? NAMES[s.provider] ?? S.catalog?.find(p => p.id === s.provider)?.name ?? s.name,
        !!own,
      );
    body.replaceChildren(
      node(
        `<div class="oops">${ui['circle-alert']}<span class="grow">${fix ? esc(says) : `${esc(s.name)} could not answer. ${esc(says)}`}</span>${fix ? `<button class="btn sm main" data-do="accounts">${fix}</button>` : ''}<button class="btn sm" data-do="retry" data-seat="${esc(v.id)}">Try again</button></div>`,
      ),
    );
    body._wait = null;
  } else if (v.live) {
    if (body._wait) {
      body.replaceChildren();
      body._wait = null;
    }
    render(body, v.live, true);
  } else if (at) {
    body.replaceChildren();
    body._wait = null;
  } else {
    const held = S.cur.acts?.some(a => a.by === v.id && a.state === 'waiting'),
      file = !held && v.opened?.at(-1);
    if (!body._wait) {
      body.replaceChildren((body._wait = node('<div class="wait"></div>')));
    }
    setHtml(
      body._wait,
      `${file ? ui[doing(file).icon] : ''}<span class="shine cut">${file ? esc(doing(file).text) : held ? 'Waiting for your OK' : 'Thinking'}</span>${since(v.since ?? Date.now())}`,
    );
  }
}
export const updateExtras = n => {
  const m = byNumber(n),
    el = m && $('list').querySelector(`.msg[data-n="${n}"] .extra`);
  if (el) setHtml(el, extras(m));
  if (el && m.from !== 'user') setHtml(el.parentElement.querySelector(':scope > .reps'), cards(m));
};
// Where a new thread begins: the project, and what there is of it already. One list, so there is one place to look.
const opening = () => {
  const { folder } = S.cur,
    at = folder?.replace(/[\\/]+$/, '').match(/^(.*?)[\\/]?([^\\/]+)$/);
  return `<div class="begin">${
    folder
      ? `<button class="bRow is" data-do="folder" data-tip="${esc(folder)}">${ui['folder-open']}<b class="cut">${esc(at?.[2] ?? folder)}</b><small class="cut">${esc(at?.[1] ?? '')}</small><span>Change</span></button>`
      : `<div class="near"></div><button class="bRow" data-do="folder">${ui['folder-open']}<span class="cut">Open another project</span></button><button class="bRow" data-do="newProject">${ui['folder-plus']}<span class="cut">New project</span></button>`
  }${brings() ? `<button class="bRow" data-do="bringIn">${ui.history}<span class="cut">Bring in a conversation</span><small class="cut">Claude Code, Codex, T3 Code</small></button>` : ''}</div>`;
};
export function hello() {
  if (S.deck) return;
  $('list').querySelector('.hello')?.remove();
  if (!S.cur.messages.length)
    $('list').prepend(
      node(
        `<div class="hello"><div class="crowd">${S.cur.seats.map(s => face(s, 'big')).join('')}</div>${S.cur.dm ? `<h2>${esc(S.cur.seats[0].name)}</h2><p>Only the two of you see this. The others never hear of it.</p>` : `<h2>${S.cur.room ? 'Nobody has said anything here yet' : 'What are you thinking about?'}</h2><p>${S.cur.room ? esc(S.cur.room.purpose) : S.cur.seats.some(s => linked(s.provider)) ? 'Everyone hears it at the same moment.' : 'Nobody here is connected yet. Connect one AI account and you can start.'}</p>${S.side || S.cur.room ? '' : !S.cur.seats.some(s => linked(s.provider)) ? '<button class="btn main" data-do="accounts">Connect an AI account</button>' : opening()}`}</div>`,
      ),
    );
}
// Side by side or one after another: seen at once in the thread that is open.
let laid = look('takes');
document.addEventListener('dress', () => {
  if (laid === look('takes')) return;
  laid = look('takes');
  if (S.cur) drawAll();
});
export function drawAll() {
  fresh = performance.now() + 1500;
  $('list').replaceChildren();
  $('live').replaceChildren();
  takes = null;
  if (S.deck) return;
  start = whole(S.cur.messages.length - FIRST);
  const { box, last } = build(start, S.cur.messages.length);
  takes = last;
  $('list').append(box);
  counted();
  finals();
  while (start && feed.scrollHeight < feed.clientHeight + 1000) older();
  hello();
  for (const v of S.cur.live) drawLive(v);
}

/* ---------- scrolling ---------- */
const feed = $('feed');
export const scroll = { stick: true };
let far = () => {};
export const onFar = f => {
  far = f;
};
feed.addEventListener(
  'scroll',
  () => {
    const s = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 80;
    if (s && performance.now() < going) return;
    if (s !== scroll.stick) {
      scroll.stick = s;
      far();
      if (s) prune();
    }
    if (start && feed.scrollTop < 900) older();
  },
  { passive: true },
);
// What a message is made of follows the settings: only a change in one of these draws the messages again.
const drawn = () => ['times', 'links', 'opened'].map(k => look(k)).join();
let how = drawn();
document.addEventListener('dress', () => {
  if (how === (how = drawn()) || !S.cur) return;
  const at = feed.scrollTop,
    stick = scroll.stick;
  drawAll();
  if (!stick) feed.scrollTop = at;
});
// With following off, only a thread that was just opened keeps to its end. After that the user moves, not the page.
let fresh = 0;
const settle = () => {
  if (look('follow') === 'off' && performance.now() > fresh) {
    const s = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 80;
    if (s !== scroll.stick) {
      scroll.stick = s;
      far();
    }
    return;
  }
  if (scroll.stick) feed.scrollTop = feed.scrollHeight;
};
for (const id of ['list', 'live']) new ResizeObserver(settle).observe($(id));
export const latest = () => {
  scroll.stick = true;
  feed.scrollTo({ top: feed.scrollHeight, behavior: calm() ? 'auto' : 'smooth' });
  far();
};
// A jump starts at the bottom more often than not, so for a moment being near the bottom does not mean wanting to stay there.
let going = 0;
// Puts one message at the top, as a place to start reading from.
export const stand = n => {
  going = performance.now() + 900;
  scroll.stick = false;
  const i = S.cur.messages.findIndex(m => m.n === n);
  if (i >= 0 && i < start) older(whole(i - 4));
  const el = $('list').querySelector(`.msg[data-n="${n}"]`);
  if (!el) return;
  feed.scrollTop += el.getBoundingClientRect().top - feed.getBoundingClientRect().top - 18;
  far();
};
export const go = n => {
  if (S.deck) return S.deck.go(n);
  if (!byNumber(n)) return void import('./bring.js').then(p => p.goOld(n, go));
  going = performance.now() + 900;
  scroll.stick = false;
  const i = S.cur.messages.findIndex(m => m.n === n);
  if (i >= 0 && i < start) older(whole(i - 12));
  const el = $('list').querySelector(`.msg[data-n="${n}"]`);
  if (!el) return;
  if (el.classList.contains('among')) unfold(el, true);
  const way = Math.abs(el.getBoundingClientRect().top);
  el.scrollIntoView({ block: 'center', behavior: calm() || way > innerHeight * 2 ? 'auto' : 'smooth' });
  far();
  el.classList.remove('flash', 'in');
  void el.offsetWidth;
  el.classList.add('flash');
};
let peek;
export const hidePeek = () => {
  peek?.remove();
  peek = null;
};
document.addEventListener('mouseover', e => {
  const r = e.target.closest?.('.ref');
  if (!r) return hidePeek();
  const m = byNumber(+r.dataset.n);
  if (!m || peek) return;
  const a = r.getBoundingClientRect();
  peek = node(
    `<div id="peek"><div class="head">${m.from === 'user' ? `<b>${esc(manName(man(m), m))}</b>` : `${face(m, 'small')}<b>${esc(m.name)}</b>`}<span class="grow"></span><span class="num">#${m.n}</span></div><div class="clamp">${esc(plain(m.text).slice(0, 500))}</div></div>`,
  );
  document.body.append(peek);
  Object.assign(peek.style, {
    left: `${Math.max(8, Math.min(a.left, innerWidth - 328))}px`,
    top: `${a.top - peek.offsetHeight - 8 > 8 ? a.top - peek.offsetHeight - 8 : a.bottom + 8}px`,
  });
});
