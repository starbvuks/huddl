// The recap: what someone needs who was away and has twenty seconds. First what waits for them, then what they can look at, what was settled or went wrong, and what is running.
// Everything is counted from what happened. Only a few lines are written by a model, and those come in parts (gist.js).
import {
  S,
  $,
  esc,
  ui,
  node,
  face,
  seat,
  person,
  nameOf,
  colorOf,
  mine,
  man,
  mark,
  ago,
  clock,
  byNumber,
  list,
  groupOf,
  soulOf,
  busyState,
  menu,
  act,
  api,
  setHtml,
  oncePerFrame,
} from './core.js';
import { openAsks, askBlocks } from './asks.js';
import { drawAsk } from './ask.js';
import { KINDS, diff } from './acts.js';
import { inline } from './chat.js';
import { gistOf } from './gist.js';
const HOUR = 3600_000,
  plain = t =>
    t
      .replace(/```[\s\S]*?(```|$)/g, ' ')
      .replace(/^#+\s+|[*_`>]+(?=\S)|\[([^\]]+)\]\([^)]*\)/gm, (_m, l) => l ?? '')
      .replace(/[*_`]+/g, '')
      .replace(/\s+/g, ' ')
      .trim();
export const first = (t, n) => {
  const s = plain(t),
    e = s.slice(0, n).search(/[.!?](\s|$)/);
  return e > 24 ? s.slice(0, e + 1) : s.length > n ? `${s.slice(0, n).replace(/\s\S*$/, '')} …` : s;
};
const many = (n, one, more = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : more}`,
  WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'],
  word = n => WORDS[n] ?? String(n);

/* ---------- which stretch of time ---------- */
const SPANS = { wrote: 'Since you wrote', day: 'Last 24 hours', week: 'Last 7 days' },
  spans = new Map(),
  spanOf = () => spans.get(S.cur.id) ?? 'wrote';
// Everything since you last wrote. If nobody has spoken since, it is what came before that.
export function since(ms = S.cur.messages, span = 'wrote', now = Date.now()) {
  if (span !== 'wrote') {
    const at = new Date(now - (span === 'day' ? 24 : 168) * HOUR).toISOString(),
      n = ms.findLast(m => m.at <= at)?.n ?? 0;
    return { n, at, ms: ms.filter(m => m.n > n && !mine(m)) };
  }
  const own = ms.filter(m => mine(m) && !m.reply),
    last = ms.at(-1);
  let a = own.at(-1),
    back = !!a && mine(last);
  if (back) a = own.at(-2) ?? { n: 0, at: ms[0].at };
  return { back, n: a?.n ?? 0, at: a?.at ?? ms[0]?.at ?? '', ms: ms.filter(m => m.n > (a?.n ?? 0) && !mine(m)) };
}

/* ---------- the facts ---------- */
const PIC = /^(png|jpe?g|gif|webp|avif|heic|svg|bmp)$/,
  SHOWN =
    /^(png|jpe?g|gif|webp|avif|heic|svg|bmp|mp4|mov|webm|m4v|mp3|wav|m4a|pdf|docx?|xlsx?|pptx?|pages|numbers|key|odt|ods|odp|epub)$/,
  LIVE = ['doing', 'check'];
// Things to look at, each once, the ones that say the most first.
function results(c, s, sum, made) {
  const l = [],
    had = new Set(),
    after = x => x > s.at,
    put = (k, x) => {
      if (!had.has(k)) {
        had.add(k);
        l.push({ k, ...x });
      }
    },
    pics =
      sum?.pics ??
      s.ms.flatMap(m =>
        (m.files ?? [])
          .filter(f => /^image\//.test(f.type))
          .map(f => ({ t: c.id, n: m.n, id: f.id, name: f.name, by: nameOf(m.from), at: m.at })),
      );
  for (const x of c.dm ? [] : shown(c.sheets ?? []))
    if (after(x.at)) put(`s${x.id}`, { type: 'sheet', w: 4, title: x.title, by: x.name, at: x.at, sheet: x });
  for (const r of c.reports ?? [])
    if (after(r.at))
      put(`r${r.id}`, {
        type: 'doc',
        w: 4,
        title: r.title,
        by: r.name,
        at: r.at,
        t: c.id,
        id: r.id,
        rev: r.rev,
        n: c.messages.findLast(m => m.reports?.includes(r.id))?.n,
      });
  for (const p of pics)
    put(`p${p.id}`, {
      type: 'pic',
      w: 3,
      title: p.name.replace(/\.\w+$/, ''),
      by: p.by,
      at: p.at,
      t: p.t,
      n: p.n,
      src: `/api/threads/${p.t}/files/${p.id}`,
    });
  for (const f of made ?? []) {
    if (!after(f.at) || (c.dm || c.room || c.side ? f.thread !== c.id : f.private)) continue;
    const x = { title: f.title, by: f.name, at: f.at, t: f.thread, n: f.n, id: f.id };
    if (f.type === 'report') put(`r${f.id}`, { ...x, type: 'doc', w: 4 });
    else if (f.type === 'drawing')
      put(
        `${f.thread} ${f.id}`,
        f.cat === 'live' ? { ...x, type: 'live', w: 3 } : { ...x, type: 'svg', w: 2, svg: f.svg },
      );
    else if (SHOWN.test(f.ext))
      put(`f${f.id}`, {
        ...x,
        type: 'file',
        w: PIC.test(f.ext) ? 2 : 1,
        ext: f.ext,
        src: PIC.test(f.ext) ? `/api/threads/${c.id}/made/${f.id}?${+new Date(f.at)}` : '',
      });
  }
  return l.sort((a, b) => b.w - a.w || b.at.localeCompare(a.at));
}
export function facts(c = S.cur, s = since(c.messages, spanOf()), sum = null, made = null) {
  const after = x => x > s.at,
    jobs = c.dm || c.side ? [] : (c.jobs ?? []).filter(j => !c.room || j.room === c.id),
    ended = jobs.filter(j => after(j.at ?? '')),
    rooms =
      c.dm || c.room || c.side || S.guest
        ? []
        : [...S.threads.values()].filter(t => t.room?.from === c.id && !t.room.pair && !t.archived);
  const acts = c.acts.filter(a => a.state === 'waiting'),
    asks = c.dm ? [] : openAsks(c.messages, c.skipped).toReversed(),
    away = rooms.filter(t => t.asks + (t.cards ?? 0) > 0),
    broken = c.dm || c.room ? [] : (c.build?.broken ?? []),
    stuck = c.dm || c.room ? '' : (c.build?.stuck ?? '');
  const on = jobs.filter(j => LIVE.includes(j.state)),
    busyIds = new Set(on.map(j => (j.state === 'check' ? (j.checker ?? j.by) : j.by))),
    gist = gistOf(c.digest, c.messages.at(-1)?.n ?? 0);
  return {
    s,
    acts,
    asks,
    rooms: away,
    needs: acts.length + asks.length + away.reduce((n, t) => n + t.asks + (t.cards ?? 0), 0),
    looks: results(c, s, sum, made),
    done: ended.filter(j => j.state === 'done').sort((a, b) => !!a.part - !!b.part || b.at.localeCompare(a.at)),
    dropped: ended.filter(j => j.state === 'dropped'),
    broken,
    stuck,
    errors: c.live.filter(v => v.state === 'error' && seat(v.id)),
    on,
    open: jobs.filter(j => j.state === 'open').length,
    busy: c.live.filter(v => busyState(v) && seat(v.id) && !busyIds.has(soulOf(c, seat(v.id)))),
    decided: c.board.filter(i => i.kind === 'decided' && !i.done && (i.n ?? 0) > s.n).toReversed(),
    gist: (c.digest?.upto ?? 0) > s.n ? gist : null,
    behind: c.messages.filter(m => m.n > (c.digest?.upto ?? 0) && !mine(m)).length,
    sum,
  };
}
// The one line on top: what needs you comes before what was done, and what was done before how much was said.
export function headline(f) {
  const n = f.needs,
    back = f.s.back,
    bad = f.broken.length + (f.stuck ? 1 : 0),
    did = [
      f.done.length && `${many(f.done.length, 'job')} done`,
      f.dropped.length && `${f.dropped.length} given up`,
      bad && `${bad} broken`,
    ]
      .filter(Boolean)
      .map(x => x.replaceAll(' ', '\u00a0')),
    who = [...new Set(f.s.ms.map(m => man(m) ?? m.from))],
    said = f.s.ms.length;
  const from = `from ${list(who.length > 4 ? [...who.slice(0, 2).map(nameOf), `${who.length - 2} more`] : who.map(nameOf))}`,
    talk = said ? `${many(said, back ? 'message' : 'new message')} ${from}` : '',
    on = f.on.length + f.busy.length,
    now = on ? `${on === 1 ? 'One is' : `${word(on)} are`} still working` : '';
  if (n) return [`${word(n)} ${n === 1 ? 'thing needs' : 'things need'} you`, did.length ? did.join(', ') : talk];
  if (did.length) return [did.join(', '), talk];
  if (said && !(back && said <= 6))
    return [many(said, back ? 'message' : 'new message'), [from, now.toLowerCase()].filter(Boolean).join(', ')];
  return [spanOf() === 'wrote' ? 'Nothing new since you wrote' : 'Nothing happened here', now];
}

/* ---------- who worked when ---------- */
const dayOf = at => {
  const d = new Date(at),
    days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / (24 * HOUR));
  return days
    ? `${days === 1 ? 'Yesterday' : days < 7 ? d.toLocaleDateString('en', { weekday: 'long' }) : d.toLocaleDateString('en', { month: 'short', day: 'numeric' })} ${clock(at)}`
    : clock(at);
};
export function lanes(people, from, to) {
  // pieces closer together than the eye can tell are one piece
  const all = Math.max(1, to - from),
    gap = all / 36;
  return people.map(p => {
    const out = [];
    for (const x of p.spans) {
      const a = Math.max(x.from, from),
        l = out.at(-1);
      if (l && a - l.to < gap) {
        l.to = Math.max(l.to, x.to);
        l.steps += x.steps;
        l.said += x.said;
      } else out.push({ ...x, from: a });
    }
    return {
      ...p,
      spans: out.map(x => ({ ...x, x: ((x.from - from) / all) * 100, w: ((x.to - x.from) / all) * 100 })),
    };
  });
}
const told = c => {
  const by = new Map();
  for (const m of since(c.messages, spanOf()).ms) {
    if (m.from === 'user') continue;
    const s = seat(m.from),
      k = s ? soulOf(c, s) : m.from;
    if (!by.has(k)) by.set(k, { id: k, name: nameOf(m.from), spans: [] });
    by.get(k).spans.push({ from: +new Date(m.at) - 45_000, to: +new Date(m.at), steps: 0, said: 1, t: c.id, n: m.n });
  }
  return [...by.values()];
}; // a guest is not told more than what was said
function timeline(f) {
  const c = S.cur,
    now = Date.now(),
    from = +new Date(f.s.at),
    people = f.sum?.people ?? told(c),
    n = people.reduce((n, p) => n + p.spans.reduce((k, x) => k + x.steps + x.said, 0), 0);
  if (n < 8 || now - from < 5 * 60_000) return '';
  const order = c.seats.map(s => soulOf(c, s)),
    l = lanes(people, from, now).sort((a, b) => (order.indexOf(a.id) + 1 || 99) - (order.indexOf(b.id) + 1 || 99));
  return `<div class="rc-time" role="group" aria-label="Who worked when">${l
    .map(p => {
      const s = person(p.id),
        color = s ? colorOf(s.id) : 'var(--faint)';
      return `<div class="rc-lane" style="--c:${color}"><span class="rc-who" data-tip="${esc(p.name)}">${s ? mark(s) : ui.user}</span><span class="rc-line">${p.spans
        .map(x => {
          const what = [x.steps && many(x.steps, 'step'), x.said && many(x.said, 'message')].filter(Boolean).join(', ');
          return `<button ${to(x.t, x.n)} style="left:${x.x.toFixed(2)}%;width:${x.w.toFixed(2)}%" data-tip="${esc(p.name)}, ${esc(dayOf(x.from))}${clock(x.from) === clock(x.to) ? '' : ` to ${clock(x.to)}`}: ${what}" aria-label="${esc(p.name)}, ${esc(dayOf(x.from))}, ${what}"></button>`;
        })
        .join('')}</span></div>`;
    })
    .join('')}<div class="rc-ends"><time>${esc(dayOf(from))}</time><time>Now</time></div></div>`;
}

/* ---------- the parts ---------- */
const more = new Set(),
  opened = new Set(),
  key = k => `${S.cur.id} ${k}`; // what was unfolded stays unfolded
const to = (t, n) =>
  t && t !== S.cur.id
    ? n
      ? `data-do="rcVisit" data-t="${esc(t)}" data-n="${n}"`
      : `data-do="open" data-id="${esc(t)}"`
    : n
      ? `data-do="goto" data-n="${n}"`
      : '';
const sec = (title, body, { n = 0, end = '' } = {}) =>
  body
    ? `${title ? `<header><h3>${title}${n > 1 ? `<span class="n">${n}</span>` : ''}</h3>${end}</header>` : ''}${body}`
    : '';
const some = (k, l, n, draw, wrap = h => h, spare = 1) => {
  const all = more.has(key(k)) || l.length <= n + spare,
    rest = l.length - n;
  return (
    wrap((all ? l : l.slice(0, n)).map(draw).join('')) +
    (l.length > n + spare
      ? `<button class="rc-more" data-do="rcMore" data-k="${k}">${all ? 'Show fewer' : `Show ${rest} more`}</button>`
      : '')
  );
};
const nameFace = s => (s ? face(s, 'small') : `<span class="rc-ic">${ui.user}</span>`),
  change = (p, m) =>
    p || m
      ? `<span class="rc-pm">${p ? `<i class="plus">+${p.toLocaleString('en')}</i>` : ''}${m ? `<i class="minus">−${m.toLocaleString('en')}</i>` : ''}</span>`
      : '';
function needAct(a) {
  const [icon, does] = KINDS[a.kind] ?? ['circle-alert', 'do something'],
    where =
      a.kind === 'file'
        ? a.path
        : a.kind === 'run'
          ? a.folder
          : a.kind === 'browser'
            ? a.site
            : a.kind === 'person'
              ? ''
              : a.title;
  return `<div class="rc-need"><div class="rc-from">${nameFace(seat(a.by))}<span><b>${esc(nameOf(a.by))}</b> wants to ${esc(a.kind === 'file' && a.fresh ? 'create a file' : does)}</span></div>${a.why ? `<p class="rc-why">${esc(a.why)}</p>` : ''}<div class="rc-what">${where ? `<div class="rc-where">${ui[icon]}<span>${esc(where)}</span></div>` : ''}${a.detail ? (a.kind === 'file' ? diff(a.detail) : `<pre>${esc(a.detail)}</pre>`) : ''}</div>${a.warn?.length ? `<p class="rc-warn">${ui['circle-alert']}<span>${esc(a.warn.join('. '))}</span></p>` : ''}<div class="rc-acts"><button class="btn main" data-do="rcAct" data-id="${esc(a.id)}" data-how="allow">Allow</button><button class="btn" data-do="rcAct" data-id="${esc(a.id)}" data-how="deny">No</button></div></div>`;
}
// One question with a few answers is answered here with a tap. Anything longer folds out in its place, and it is the same card as in the chat.
function needAsk(m) {
  const b = askBlocks(m.text),
    q = b[0]?.[0],
    easy = b.length === 1 && b[0].length === 1 && q.type === 'one' && q.options.length < 5,
    on = easy || opened.has(key(m.n)),
    n = b.flat().length;
  return `<div class="rc-need"><div class="rc-from">${face(m, 'small')}<button ${to(null, m.n)}><b>${esc(nameOf(m.from))}</b> asks</button></div>${on ? `<div class="msg rc-ask" data-n="${m.n}"></div>` : `<p class="rc-q">${esc(q?.q ?? 'A question')}</p>`}<div class="rc-acts${on ? ' rc-late' : ''}">${on ? '' : `<button class="btn main" data-do="rcAsk" data-n="${m.n}">Answer</button>`}<button class="btn plain" data-do="quizSkip" data-n="${m.n}">Skip</button>${n > 1 && !on ? `<span class="rc-side">${n} questions</span>` : ''}</div></div>`;
}
const needRoom = t =>
  `<button class="rc-need rc-room" data-do="open" data-id="${esc(t.id)}"><span class="rc-ic">${ui['door-open']}</span><span class="grow"><b>${esc(t.title)}</b><small>${[t.cards && many(t.cards, 'question'), t.asks && `${t.asks} to allow`].filter(Boolean).join(', ')} in this room</small></span>${ui['chevron-right']}</button>`;
// What fills the canvas by itself is there many times over: the newest eight, and a page once, not again for the phone.
const shown = l => {
  const auto = l
    .filter(x => !x.gone && x.auto && !(x.page && x.w < 600))
    .sort((a, b) => (a.at < b.at ? 1 : -1))
    .slice(0, 8);
  return l.filter(x => !x.gone && (!x.auto || auto.includes(x)));
};
const view = x =>
  x.type === 'sheet' && x.sheet.auto
    ? `<img src="/api/threads/${S.cur.id}/canvas/${esc(x.sheet.id)}/${x.sheet.rev}/s" alt="${esc(x.title)}" loading="lazy" decoding="async">`
    : x.type === 'sheet'
      ? `<span class="rc-sheet" data-w="${x.sheet.w}"><iframe sandbox="allow-scripts" title="${esc(x.title)}" src="/api/threads/${S.cur.id}/canvas/${esc(x.sheet.id)}?${x.sheet.rev}" style="width:${x.sheet.w}px;height:${x.sheet.h}px" loading="lazy" tabindex="-1"></iframe></span>`
      : x.type === 'doc'
        ? `<span class="rc-page" data-doc="${esc(x.t)}/${esc(x.id)}" data-at="${esc(x.at)}"><b>${esc(x.title)}</b></span>`
        : x.src || x.svg
          ? `<img${x.svg ? ' class="whole"' : ''} src="${x.src || `data:image/svg+xml,${encodeURIComponent(x.svg)}`}" alt="${esc(x.title)}" loading="lazy" decoding="async">`
          : `<span class="rc-ph">${ui[x.type === 'live' ? 'app-window' : 'file-text']}<small>${x.type === 'live' ? 'Interactive' : x.ext ? esc(x.ext.toUpperCase()) : 'Drawing'}</small></span>`;
const open = x =>
  x.type === 'sheet'
    ? `data-do="sheetOpen" data-id="${esc(x.sheet.id)}"`
    : x.type === 'doc'
      ? `data-do="report" data-id="${esc(x.id)}" data-t="${esc(x.t)}"`
      : x.src || x.svg
        ? 'data-do="zoom"'
        : `data-do="fileOpen" data-id="${esc(x.id)}" data-t="${esc(x.t)}"`;
const tile = x =>
  `<div class="rc-tile"><button class="rc-view" ${open(x)} aria-label="Open ${esc(x.title)}">${view(x)}</button><${x.n ? `button ${to(x.t, x.n)}` : 'div'} class="rc-cap"><b>${esc(x.title)}</b><small>${esc(x.by ?? '')}</small></${x.n ? 'button' : 'div'}></div>`;
function job(j, f) {
  const who = person(j.by),
    eye = person(j.checker),
    d = f.sum?.jobs[j.id],
    says = j.result ? first(j.result, 150) : '',
    sure = [j.proof && 'its test passed', eye && eye !== who && `${eye.name} checked it`].filter(Boolean),
    at =
      to(d?.t, d?.n) ||
      (j.room && j.room !== S.cur.id && S.threads.has(j.room) ? to(j.room) : `data-do="rcJob" data-id="${esc(j.id)}"`);
  return `<button class="rc-job" ${at}>${nameFace(who)}<span class="grow"><b>${esc(j.title)}</b>${says ? `<small>${esc(says)}</small>` : ''}</span><span class="rc-end">${change(d?.plus, d?.minus)}${sure.length ? `<span class="rc-ok" data-tip="${esc(`${who?.name ?? 'Someone'} did it, ${list(sure)}`)}" aria-label="${esc(list(sure))}">${ui['shield-check']}</span>` : ''}</span></button>`;
}
const said = m =>
  `<button class="rc-said" ${to(null, m.n)}>${face(m, 'small')}<span class="grow"><b>${esc(nameOf(m.from))}</b><span>${esc(first(m.text, 220)) || 'Shared something'}</span></span></button>`;
const point = x => {
  const m = x.n && byNumber(x.n),
    at = m ? to(null, x.n) : '';
  return `<${at ? `button ${at}` : 'div'} class="rc-point">${m && m.from !== 'user' ? face(m, 'small') : `<span class="rc-ic">${ui.lightbulb}</span>`}<span>${esc(x.text)}</span></${at ? 'button' : 'div'}>`;
};
const named = n => S.cur.seats.find(s => s.name.toLowerCase() === n.toLowerCase());
const split = x =>
  `<${x.n && byNumber(x.n) ? `button ${to(null, x.n)}` : 'div'} class="rc-split"><${x.sides.length ? 'b' : 'span'}>${esc(x.about)}</${x.sides.length ? 'b' : 'span'}>${
    x.sides.length
      ? `<span class="rc-sides">${x.sides
          .map(s => {
            const p = named(s.name);
            return `<span style="--c:${p ? colorOf(p.id) : 'var(--faint)'}"><em>${p ? mark(p) : ''}${esc(s.name)}</em>${esc(s.says)}</span>`;
          })
          .join('')}</span>`
      : ''
  }${x.settle ? `<small>To settle it: ${esc(x.settle)}</small>` : ''}</${x.n && byNumber(x.n) ? 'button' : 'div'}>`;
const wrong = (title, sub, attrs, end = '') =>
  `<div class="rc-bad"><${attrs ? `button ${attrs}` : 'div'} class="grow">${ui['circle-alert']}<span class="grow"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span></${attrs ? 'button' : 'div'}>${end}</div>`;
const going = j => {
  const who = person(j.state === 'check' && !j.proving ? (j.checker ?? j.by) : j.by),
    t = ago(j.began ?? j.at),
    far = j.room && j.room !== S.cur.id && S.threads.get(j.room);
  return `<button class="rc-now" ${far ? to(j.room) : `data-do="rcJob" data-id="${esc(j.id)}"`}>${who ? face(who, 'small') : `<span class="rc-ic">${ui.circle}</span>`}<span class="grow"><b>${esc(j.title)}</b><small>${j.proving ? 'Huddl is trying it' : j.state === 'check' ? `${esc(who?.name ?? 'Someone')} is checking it` : esc(who?.name ?? 'Someone')}${far ? ` in ${esc(far.title)}` : ''}</small></span><time>${t === 'now' ? 'Just started' : t}</time></button>`;
};
const BARS = n =>
  `<span class="rc-bars" aria-hidden="true">${Array.from({ length: n }, () => '<i></i>').join('')}</span>`;

/* ---------- putting it on the page ---------- */
let writing = null,
  failed = new Set();
const wrote = new Map(),
  sums = new Map(),
  docs = new Map();
const listed = rows => `<div class="rc-list">${rows}</div>`;
/** What the messages of this stretch point back at, or react to, most: worth reading when nothing is written yet. */
function mostTalkedAbout({ s }) {
  const score = new Map(),
    add = (n, by) => score.set(n, (score.get(n) ?? 0) + by);
  for (const m of s.ms) {
    const named = new Set([...m.text.matchAll(/#(\d+)\b/g)].map(x => +x[1]));
    for (const n of named) if (n > s.n && n < m.n) add(n, 2);
  }
  for (const r of S.cur.reactions) if (r.n > s.n) add(r.n, 1);
  return [...score]
    .filter(([, points]) => points > 1)
    .sort((a, b) => b[1] - a[1])
    .map(([n]) => byNumber(n))
    .filter(m => m && m.from !== 'user' && plain(m.text))
    .slice(0, 3);
}
function troublesIn(f) {
  const board = 'data-do="tab" data-v="board"',
    retry = v => (S.guest ? '' : `<button class="btn sm" data-do="retry" data-seat="${esc(v.id)}">Try again</button>`),
    broke = p => (p.since ? `Worked until “${p.since}” came in` : 'Worked before, and does not any more');
  return [
    ...(f.stuck ? [wrong('Your open version could not be updated', first(f.stuck, 160), board)] : []),
    ...f.broken.map(p => wrong(p.title, broke(p), board)),
    ...f.errors.map(v => wrong(`${nameOf(v.id)} could not answer`, v.error, '', retry(v))),
    ...f.dropped.map(j =>
      wrong(j.title, j.note || 'Nobody carried on with it', `data-do="rcJob" data-id="${esc(j.id)}"`),
    ),
  ];
}
const decision = i =>
  `<button class="rc-dec" ${to(null, i.n)}><span class="rc-ic">${ui.check}</span><span>${esc(i.text)}</span></button>`;
function idea({ text }) {
  const x = { text: text.replace(/\.$/, '') };
  return S.guest
    ? `<div class="rc-next"><span>${esc(x.text)}</span></div>`
    : `<button class="rc-next" data-do="rcNext" data-text="${esc(x.text)}" data-tip="Put it in the message box"><span>${esc(x.text)}</span>${ui['arrow-up']}</button>`;
}

/**
 * The parts of the page, from the most pressing to what could come next: `[name, html]`, with no html for a part that has
 * nothing to say. `busy` is while the summary is being written, `little` is when there is too little to write one.
 */
const PARTS = {
  head(f, { busy }) {
    const g = f.gist,
      [head, rest] = headline(f);
    return `<h2>${esc(head)}${rest ? `<span>${esc(rest)}</span>` : ''}</h2>${g ? `<p class="rc-lead${busy ? ' old' : ''}">${inline(g.lead)}</p>` : busy ? `<div class="rc-lead" role="status" aria-label="Writing the summary">${BARS(2)}</div>` : failed.has(S.cur.id) ? `<p class="rc-lead rc-failed">The summary could not be written.<button class="btn sm" data-do="digest">Try again</button></p>` : f.s.ms.length > 6 ? `<button class="btn sm rc-ask-for" data-do="digest">Sum it up for me</button>` : ''}`;
  },
  time(f) {
    const all =
      f.needs + f.looks.length + f.done.length + f.decided.length + f.dropped.length + f.broken.length + f.s.ms.length;
    return all ? timeline(f) : '';
  },
  needs(f) {
    const waits = [
      ...f.acts.map(a => () => needAct(a)),
      ...f.asks.map(m => () => needAsk(m)),
      ...f.rooms.map(t => () => needRoom(t)),
    ];
    return sec('Needs you', waits.length && some('needs', waits, 3, draw => draw()));
  },
  looks({ looks: tiles }) {
    const few = Math.min(tiles.length, 4),
      wide = more.has(key('looks')) ? tiles.length : few,
      frame = html => `<div class="rc-tiles${wide % 2 ? ' odd' : ''}" data-n="${wide}">${html}</div>`;
    return sec('To look at', tiles.length && some('looks', tiles, few, tile, frame, 0), { n: tiles.length });
  },
  done(f) {
    const files = f.sum?.files,
      end = files?.n
        ? `<button class="rc-files" data-do="rcCode">${many(files.n, 'file')}${change(files.plus, files.minus)}</button>`
        : '';
    return sec('Done', f.done.length && some('done', f.done, 4, j => job(j, f), listed), { n: f.done.length, end });
  },
  wrong(f) {
    const troubles = troublesIn(f);
    return sec('Went wrong', troubles.length && some('wrong', troubles, 3, html => html, listed), {
      n: troubles.length,
    });
  },
  decided: ({ decided }) =>
    sec('Decided', decided.length && some('decided', decided, 4, decision), { n: decided.length }),
  points(f, { busy, little }) {
    if (f.gist) return sec('What came out of it', f.gist.points.map(point).join(''));
    if (busy) return `<div class="rc-ghost">${BARS(3)}</div>`;
    if (!little) return sec('Worth reading', mostTalkedAbout(f).map(said).join(''));
    const others = f.s.ms.filter(m => m.from !== 'user' || !mine(m));
    return sec(f.s.back ? 'Before that' : '', others.map(said).join(''));
  },
  split: f => sec('They disagree', f.gist?.split.map(split).join('')),
  now(f) {
    const any = f.on.length + f.busy.length + f.open;
    return sec(
      'Running now',
      any
        ? `<div class="rc-list">${f.on.slice(0, 6).map(going).join('')}${f.busy.map(v => `<div class="rc-now">${face(seat(v.id), 'small live')}<span class="grow"><b>${esc(nameOf(v.id))}</b><small>${{ writing: 'Writing a message', reading: 'Reading' }[v.state] ?? 'Thinking'}</small></span></div>`).join('')}${f.open ? `<div class="rc-queue">${many(f.open, 'job')} not started yet</div>` : ''}</div>`
        : '',
      { n: f.on.length },
    );
  },
  next: f => sec('You could ask for', f.gist?.next.map(idea).join('')),
};
function parts(f) {
  const how = { busy: writing === S.cur.id, little: f.s.ms.length > 0 && f.s.ms.length <= 6 && !f.gist };
  return Object.entries(PARTS).map(([name, draw]) => [name, draw(f, how)]);
}
const BLANK = `<div class="empty">${ui['notebook-text']}<b>Nothing to catch up on yet</b><p>Come back after they have talked for a while.</p></div>`;
export function drawRecap(ib) {
  const c = S.cur,
    host = $('digest'),
    s = since(c.messages, spanOf()),
    known = sums.get(key(spanOf())),
    f = facts(c, s, known?.sum, known?.made);
  if (writing !== c.id && c.digest && f.gist) failed.delete(c.id);
  setHtml(
    $('paneBar'),
    c.messages.length
      ? `<button class="pick rc-span" data-do="rcSpan" aria-haspopup="menu">${spanOf() !== 'wrote' ? SPANS[spanOf()] : !s.n ? 'From the start' : s.back && s.ms.length > 6 ? 'Before you wrote' : SPANS.wrote}${spanOf() === 'wrote' && s.n && !s.back && s.at && ago(s.at) !== 'now' ? `<span class="n">${ago(s.at)}</span>` : ''}${ui['chevron-down']}</button><span class="grow"></span>${f.gist && f.behind && writing !== c.id ? ib('rotate-cw', `Write the summary again, with ${many(f.behind, 'newer message')}`, 'data-do="digest"') : ''}`
      : '',
  );
  if (!c.messages.length) {
    host._of = null;
    return setHtml(host, BLANK);
  }
  if (host._of !== c.id) {
    host._of = c.id;
    host._html = null;
    host.replaceChildren(node('<div class="rc"></div>'));
    host.scrollTop = 0;
  }
  const box = host.firstElementChild,
    typing =
      document.activeElement?.closest?.('#digest [data-k=needs]') && document.activeElement.matches('input, textarea');
  let at = 0;
  for (const [k, html] of parts(f)) {
    let el = box.querySelector(`:scope > [data-k=${k}]`);
    if (!html) {
      if (!(k === 'needs' && typing)) el?.remove();
      continue;
    }
    if (!el) el = node(`<section class="rc-sec" data-k="${k}"></section>`);
    if (box.children[at] !== el) box.insertBefore(el, box.children[at] ?? null);
    at++;
    if (k === 'needs' && typing) continue;
    if (el._html === html) continue;
    setHtml(el, html);
    if (el._html === html) dress(el);
  }
}
// What cannot be written down as text: the question cards, the first lines of a document, a canvas at the size of its tile.
function dress(el) {
  for (const box of el.querySelectorAll('.rc-ask')) {
    const m = byNumber(+box.dataset.n);
    for (const [, src] of m?.text.matchAll(/```ask[^\n]*\n([\s\S]*?)(?:```|$)/g) ?? []) {
      const p = node('<div class="part ask"></div>');
      p._src = src;
      box.append(p);
      drawAsk(p, false);
    }
  }
  for (const d of el.querySelectorAll('[data-doc]')) page(d);
  for (const v of el.querySelectorAll('.rc-sheet')) fit.observe(v);
}
const fit =
  typeof ResizeObserver === 'undefined'
    ? null
    : new ResizeObserver(l => {
        for (const { target: v } of l)
          if (v.isConnected && v.offsetWidth)
            v.firstElementChild.style.transform = `scale(${v.offsetWidth / v.dataset.w})`;
          else if (!v.isConnected) fit.unobserve(v);
      });
async function page(el) {
  const { doc, at } = el.dataset,
    [t, id] = doc.split('/'),
    k = `${doc} ${at}`;
  if (!docs.has(k)) {
    if (docs.size > 60) docs.clear();
    docs.set(
      k,
      api(`threads/${t}/reports/${id}`).then(
        r =>
          r.text
            .replace(/```[\s\S]*?(```|$)/g, '')
            .split(/\n+/)
            .map(l => ({
              h: /^#/.test(l),
              li: /^\s*([-*•]|\d+[.)])\s/.test(l),
              t: plain(l.replace(/^\s*([-*•]|\d+[.)])\s+/, '')),
            }))
            .filter(l => l.t)
            .slice(0, 12),
        () => [],
      ),
    );
  }
  const l = await docs.get(k);
  if (el.isConnected && el.children.length < 2)
    el.append(...l.map(x => node(`<span class="${x.h ? 'h' : x.li ? 'li' : ''}">${esc(x.t.slice(0, 400))}</span>`)));
}

/* ---------- keeping it true ---------- */
const stamp = c =>
  `${c.messages.length} ${c.acts.length} ${c.acts.findLast(a => a.state !== 'waiting')?.state ?? ''} ${(c.jobs ?? []).map(j => j.state[1]).join('')} ${c.reports?.length ?? 0}`;
let due = 0;
async function count() {
  const c = S.cur,
    span = spanOf(),
    k = key(span),
    had = sums.get(k),
    now = stamp(c);
  if (due || S.pane || (had && (had.busy || (had.stamp === now && had.at === since(c.messages, span).at.slice(0, 15)))))
    return;
  if (had && Date.now() - had.read < 2500) {
    due = setTimeout(() => {
      due = 0;
      if (S.cur && !$('digest').hidden) count();
    }, 2500);
    return;
  }
  const at = since(c.messages, span).at,
    me = { ...had, busy: true, stamp: now, at: at.slice(0, 15), read: Date.now() };
  sums.set(k, me);
  const [sum, made] = await Promise.all([
    S.guest ? null : api(`threads/${c.id}/recap?since=${encodeURIComponent(at)}`).catch(() => had?.sum ?? null),
    api(`threads/${c.dm || c.room || c.side || S.guest ? c.id : groupOf(c).id}/made`).catch(() => had?.made ?? null),
  ]);
  Object.assign(me, { sum, made, busy: false });
  if (sums.size > 40) sums.delete(sums.keys().next().value);
  if (S.cur === c || S.cur?.id === c.id) again();
}
let paint = () => {};
export const again = oncePerFrame(() => {
  paint();
  if (S.cur && !$('digest').hidden) count();
});
export const onDraw = f => {
  paint = f;
};
// It is written when you open it and there is enough new, at most every ten minutes.
export async function openRecap() {
  again();
  const c = S.cur,
    n = since(c.messages).ms.filter(m => m.n > (c.digest?.upto ?? 0)).length;
  if (
    writing ||
    failed.has(c.id) ||
    n < 10 ||
    Date.now() - Math.max(wrote.get(c.id) ?? 0, +new Date(c.digest?.at ?? 0)) < 600_000
  )
    return;
  await write();
}
export async function write() {
  if (writing) return;
  const { id } = S.cur;
  writing = id;
  wrote.set(id, Date.now());
  failed.delete(id);
  again();
  try {
    await api(`threads/${id}/digest`, {});
  } catch {
    failed.add(id);
  }
  writing = null;
  again();
}

export const RECAP = {
  rcMore: b => {
    const k = key(b.dataset.k);
    more.has(k) ? more.delete(k) : more.add(k);
    paint();
  },
  rcAsk: b => {
    opened.add(key(b.dataset.n));
    paint();
    $('digest')
      .querySelector(`.rc-ask[data-n="${b.dataset.n}"] :is(button, input, textarea, [tabindex])`)
      ?.focus({ focusVisible: false });
  },
  rcSpan: b =>
    menu(
      b,
      Object.entries(SPANS).map(([k, label]) => ({
        label,
        on: spanOf() === k,
        run: () => {
          spans.set(S.cur.id, k);
          again();
        },
      })),
    ),
  rcVisit: b => document.dispatchEvent(new CustomEvent('visit', { detail: { id: b.dataset.t, n: +b.dataset.n } })),
  rcJob: b => document.dispatchEvent(new CustomEvent('tojob', { detail: b.dataset.id })),
  rcAct: async b => {
    const all = b.closest('.rc-need').querySelectorAll('button');
    for (const x of all) x.disabled = true;
    await act('act', { id: b.dataset.id, do: b.dataset.how });
    for (const x of all) x.disabled = false;
  },
};
