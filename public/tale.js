// The story between the messages: a plain line for what each of them did, with the pictures and pages in it, and a line of its own when a job changes hands. The words come from told.js.
import { look, S, $, esc, node, ui, mark, seat, nameOf, colorOf, person } from './core.js';
import { stretches, talk, told } from './told.js';
import { HOME } from './parts.js';
import { hosted, openSteps } from './trace.js';
import { whenNear } from './results.js';
import { whereIs } from './answer.js';
let real = () => true,
  put = () => {};
export const onTale = (f, place) => {
  real = f;
  put = place;
};
const opened = new Set(),
  passesHere = () => (S.guest ? [] : (S.cur.passes ?? []).filter(p => p.room === S.cur.id));
let at = null,
  where = new Map(); // which line a part of the trace is told in
const all = () => {
  if (at !== S.cur) {
    at = S.cur;
    where = new Map();
  }
  const l = stretches(
    (S.cur.trace ?? []).filter(g => !hosted(g)),
    { ns: S.cur.messages.map(m => m.n), real, passes: passesHere() },
  );
  where = new Map(l.flatMap(s => s.groups.map(g => [g.id, s.key])));
  return l;
};

/* ---------- one line ---------- */
const site = u => u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''),
  page = u => {
    const s = site(u),
      here = HOME.test(s);
    return `<a class="tl-page" href="${esc(u)}" target="_blank" rel="noopener noreferrer" title="${esc(s)}">${ui[here ? 'app-window' : 'globe']}<span class="cut">${esc(here ? 'The running page' : s.split(/[/?#]/)[0])}</span></a>`;
  };
const once = l => {
  const by = new Map();
  for (const u of l) by.set(HOME.test(site(u)) ? 'here' : site(u).split(/[/?#]/)[0], u);
  return [...by.values()];
};
function shot(p) {
  const name = p.p ? p.p.split(/[\\/]/).pop() : 'A picture',
    b = node(
      `<button class="tl-pic" data-do="zoom" aria-label="Open ${esc(name)}" data-tip="${esc(name)}"><img alt="${esc(name)}" decoding="async"></button>`,
    ),
    img = b.firstElementChild;
  b._key = p.f ?? p.p;
  img.onerror = () => {
    b.remove();
  };
  img.onload = () => b.classList.add('here');
  if (p.f) img.src = `/api/threads/${S.cur.id}/files/${p.f}`;
  else
    whenNear(b, () =>
      whereIs(p.p).then(src => {
        if (src) img.src = src;
        else b.remove();
      }),
    );
  return b;
}
// The other jobs of the same person in the same stretch are told apart by their name.
const jobOf = (s, l) =>
  l.some(x => x !== s && x.by === s.by && x.at === s.at && x.job !== s.job)
    ? ((S.cur.jobs ?? []).find(j => j.id === s.job)?.title ?? '')
    : '';
function line(s, l) {
  const el = node(
    `<section class="tl" data-g="${s.at}-t" data-tale="${esc(s.key)}"><span class="who" style="--c:${colorOf(s.by)}">${seat(s.by) ? mark(seat(s.by)) : ''}</span><div class="tl-in"><div class="tl-row"><button class="tl-line" data-do="tale" aria-expanded="false"></button><span class="tl-pages"></span></div><div class="tl-pics"></div></div></section>`,
  );
  fill(el, s, l);
  if (opened.has(s.key) || (look('steps') === 'last' && s === l.at(-1) && !shut.has(s.key))) unfold(el);
  return el;
}
const shut = new Set();
function fill(el, s, l) {
  el._s = s;
  const t = told(s),
    job = jobOf(s, l),
    [row, pics] = el.lastElementChild.children,
    [btn, pages] = row.children,
    words = `<b>${esc(nameOf(s.by))}</b> <span>${esc(t.text)}</span>${t.plus ? ` <ins>+${t.plus}</ins>` : ''}${t.minus ? ` <del>−${t.minus}</del>` : ''}${job ? ` <em>${esc(job)}</em>` : ''}${ui['chevron-right']}`,
    links = once(t.pages).map(page).join('');
  el.classList.toggle('bad', t.bad);
  if (btn._h !== words) {
    btn._h = words;
    btn.innerHTML = words;
  }
  if (pages._h !== links) {
    pages._h = links;
    pages.innerHTML = links;
  }
  const want = t.pics,
    keys = want.map(p => p.f ?? p.p).join('\n');
  if (pics._k !== keys) {
    pics._k = keys;
    const had = new Map([...pics.children].map(b => [b._key, b]));
    pics.replaceChildren(...want.map(p => had.get(p.f ?? p.p) ?? shot(p)));
  }
}
const unfold = async el => {
    el.querySelector('.tl-line').setAttribute('aria-expanded', 'true');
    el.querySelector('.tl-all')?.remove();
    const box = node('<div class="tl-all"></div>');
    el.lastElementChild.append(box);
    for (const g of el._s.groups.slice(-6)) {
      const one = node('<div></div>');
      box.append(one);
      openSteps(one, g);
    }
  },
  fold = el => {
    el.querySelector('.tl-line').setAttribute('aria-expanded', 'false');
    el.querySelector('.tl-all')?.remove();
  };

/* ---------- a change of hands ---------- */
const short = s => (s.length > 70 ? `${s.slice(0, 70).replace(/\s+\S*$/, '')}…` : s),
  name = soul => person(soul)?.name ?? 'someone else';
function change(p, n) {
  const s = person(p.to),
    why = String(p.note ?? '').trim();
  return node(
    `<section class="tl tl-pass" data-g="${n}-p" data-pass="${esc(p.id)} ${esc(p.at)}"><span class="who" style="--c:${s ? colorOf(s.id) : 'var(--faint)'}">${s ? mark(s) : ''}</span><div class="tl-in"><button class="tl-line" data-do="wkBoard" data-id="${esc(p.id)}"><b>${esc(name(p.to))}</b> <span>took over</span> <q>${esc(short(p.title))}</q> <span>from ${esc(name(p.from))}</span></button>${why ? `<p>${esc(/[.!?]$/.test(why) ? why : `${why}.`)}</p>` : ''}</div></section>`,
  );
}
const after = p => S.cur.messages.findLast(m => m.at <= p.at)?.n ?? 0;

/* ---------- where they stand ---------- */
let tales = null; // while many messages are drawn at once the list is only made once
export const begin = () => {
    const l = all(),
      by = new Map(),
      add = (n, x) => {
        if (!by.has(n)) by.set(n, []);
        by.get(n).push(x);
      };
    for (const s of l) add(s.at, [s.from, () => line(s, l)]);
    for (const p of passesHere()) {
      const n = after(p);
      add(n, [+new Date(p.at), () => change(p, n)]);
    }
    tales = by;
  },
  end = () => {
    tales = null;
  };
export const talesAfter = n => (tales?.get(n) ?? []).sort((a, b) => a[0] - b[0]).map(([, f]) => f());
const find = key => $('list').querySelector(`[data-tale="${CSS.escape(key)}"]`);
function sync(key, l) {
  const s = l.find(s => s.key === key),
    el = find(key);
  if (!s) return el?.remove();
  if (el) return fill(el, s, l);
  put(line(s, l), s.at);
}
// A step was made, or a message came that a part led to: only the line it is told in changes.
export function tale(g) {
  if (!S.cur || S.deck) return;
  if (at !== S.cur) {
    at = S.cur;
    where = new Map();
  }
  if (g.m && !S.cur.messages.some(m => m.n === g.m)) return;
  const was = where.get(g.id),
    l = all(),
    now = where.get(g.id);
  if (was && was !== now) sync(was, l);
  if (now) sync(now, l);
}
export const ledTo = m => {
  for (const g of S.cur.trace ?? []) if (g.m === m.n) tale(g);
};
export function pass(p) {
  if (p.room !== S.cur.id || S.deck) return;
  const n = after(p);
  put(change(p, n), n);
}
export const TALE = {
  tale: b => {
    const el = b.closest('.tl'),
      k = el.dataset.tale,
      on = b.getAttribute('aria-expanded') !== 'true';
    if (on) {
      opened.add(k);
      shut.delete(k);
      unfold(el);
    } else {
      opened.delete(k);
      shut.add(k);
      fold(el);
    }
  },
};

/* ---------- what they say to each other ---------- */
export const spoken = m => {
  const to = (m.to ?? []).map(nameOf),
    t = talk(
      m.text,
      S.cur.seats.map(s => s.name),
    ),
    names =
      to.length > 3
        ? `${to.length} others`
        : to.length > 1
          ? `${to.slice(0, -1).join(', ')} and ${to.at(-1)}`
          : (to[0] ?? 'the others');
  return `<button class="fold" data-do="unfold" data-n="${m.n}" aria-expanded="false"${t.more ? '' : ' data-short'}><span class="who" style="--c:${colorOf(m.from)}">${seat(m.from) ? mark(seat(m.from)) : ''}</span><span class="fold-in"><b>${esc(m.name ?? nameOf(m.from))} to ${esc(names)}</b> <span>${esc(t.line)}</span>${t.more ? ui['chevron-down'] : ''}</span></button>`;
};
