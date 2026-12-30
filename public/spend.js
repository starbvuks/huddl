// The Usage page: what was used, when, by whom and what for. It is loaded when somebody opens it. The server adds up
// (src/spend.mjs); here it is drawn. A click in a list narrows everything else on the page.
import { S, api, clock, esc, loader, mark, modelName, note, segs, show, shut, ui } from './core.js';
import { providerMark } from './icons.js';
import { sideLook } from './side.js';
import { hex, lch, paint } from './tones.js';
import { NAMES, resets } from './usage.js';

const DAY = 864e5;
// Side by side these stay apart, also for someone who sees few colours. The numbers are their usual places in tones.js.
const TONE = { claude: 0, codex: 1, opencode: 4, cursor: 2, kimi: 3 },
  ORDER = Object.keys(TONE),
  SPARE = [6, 5, 7, 9, 12, 10, 15, 11];
const PERIODS = [
    ['today', 'Today'],
    ['7', '7 days'],
    ['30', '30 days'],
    ['all', 'All'],
  ],
  MEASURES = [
    ['tokens', 'Tokens'],
    ['cost', 'Cost'],
    ['turns', 'Turns'],
  ],
  WHY = {
    answer: 'Answers',
    job: 'Jobs',
    helper: 'Helpers',
    chat: 'Private chats',
    own: 'Names, notes and recaps',
  };
const now = { period: '7', from: 0, to: 0, by: 'provider', what: 'tokens', picks: {}, more: new Set(), at: null };
let box = null,
  view = null,
  asking = 0,
  clockwork = 0;

/* ---------- words and numbers ---------- */
const short = n => {
    for (const [k, s] of [
      [1e9, 'B'],
      [1e6, 'M'],
      [1e3, 'k'],
    ])
      if (n >= k * 0.9995) {
        const v = n / k;
        return `${v < 99.95 ? v.toFixed(1).replace(/\.0$/, '') : Math.round(v)}${s}`;
      }
    return String(Math.round(n));
  },
  money = n => (n && n < 0.01 ? 'under $0.01' : `$${n < 1000 ? n.toFixed(2) : Math.round(n).toLocaleString()}`),
  many = (n, one, more = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : more}`,
  share = (a, b) => (b ? (a && a / b < 0.01 ? 'under 1%' : `${Math.round((a / b) * 100)}%`) : ''),
  time = ms => {
    const m = Math.round(ms / 60_000);
    return m < 1
      ? `${Math.round(ms / 1000)} s`
      : m < 60
        ? `${m} min`
        : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
  },
  date = (at, o = { day: 'numeric', month: 'short' }) => new Date(at).toLocaleDateString([], o),
  value = n => (now.what === 'cost' ? money(n) : now.what === 'turns' ? n.toLocaleString() : short(n)),
  silent = x => (now.what === 'tokens' && !x.tokens) || (now.what === 'cost' && !x.cost);
const provider = id =>
    NAMES[id] ?? S.keys?.have?.find(x => x.id === id)?.name ?? S.catalog?.find(p => p.id === id)?.name ?? id,
  split = id => {
    const at = id.indexOf(' ');
    return [id.slice(0, at), id.slice(at + 1)];
  },
  model = id => {
    const [p, m] = split(id);
    return m ? modelName(p, m) : `${provider(p)}, model not said`;
  },
  project = path => sideLook().names?.[path] ?? path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
const NAMED = {
  provider,
  model,
  who: id => id || 'Huddl',
  thread: (id, x) => (id ? (x?.title ?? 'A deleted thread') : 'Not in a thread'),
  room: (id, x) => (id ? (x?.title ?? 'A deleted room') : 'The thread itself'),
  project: id => (id ? project(id) : 'No folder'),
  why: id => WHY[id] ?? id,
};

/* ---------- colours: a provider has its own, its models are shades of it ---------- */
const spare = new Map(),
  shades = new Map();
const colour = id => {
  if (id === null) return 'var(--faint)';
  const [p, m] = id.includes(' ') ? split(id) : [id];
  if (!(p in TONE) && !spare.has(p)) spare.set(p, SPARE[spare.size % SPARE.length]);
  const base = paint(TONE[p] ?? spare.get(p));
  if (m === undefined) return base;
  const had = shades.get(p) ?? shades.set(p, []).get(p);
  if (!had.includes(m)) had.push(m);
  const [l, c, h] = lch(base);
  return had[0] === m
    ? base
    : hex(Math.min(0.88, Math.max(0.34, l + [0, 0.15, -0.14, 0.24, -0.22][had.indexOf(m) % 5])), c * 0.85, h);
};
const rank = id => {
  if (id === null) return 1e4;
  const [p, m] = id.includes(' ') ? split(id) : [id, ''],
    i = ORDER.indexOf(p);
  return (i < 0 ? ORDER.length + [...spare.keys()].indexOf(p) : i) * 50 + Math.max(0, shades.get(p)?.indexOf(m) ?? 0);
};
const sign = (id, c = colour(id)) =>
  `<span class="us-sign" style="--c:${c}">${id === null ? ui.ellipsis : providerMark(id.split(' ')[0]) || ui.plug}</span>`;
const seatOf = name => {
  for (const t of S.threads.values()) {
    const i = t.seats?.findIndex(s => s.name === name) ?? -1;
    if (i >= 0) return { s: t.seats[i], c: paint(t.seats[i].color, i) };
  }
  return null;
};
const face = name => {
  const p = name && seatOf(name);
  return p
    ? `<span class="face small${p.s.image ? ' photo' : ''}" style="--c:${p.c}">${mark({ ...p.s, from: undefined })}</span>`
    : `<span class="face small" style="--c:var(--dim)">${name ? ui.user : ui.sparkles}</span>`;
};

/* ---------- asking ---------- */
function span() {
  const day = new Date();
  day.setHours(0, 0, 0, 0);
  const next = new Date(day);
  next.setDate(next.getDate() + 1);
  if (now.period === 'own') return { from: now.from, to: now.to };
  if (now.period === 'all') return { to: +next };
  day.setDate(day.getDate() - (now.period === 'today' ? 0 : now.period - 1));
  return { from: +day, to: +next };
}
async function ask() {
  const mine = ++asking,
    q = new URLSearchParams({
      ...span(),
      by: now.by,
      ...Object.fromEntries(Object.entries(now.picks).map(([k, p]) => [k, p.id])),
    });
  try {
    const v = await api(`spend?${q}`);
    if (mine !== asking) return;
    view = v;
    draw();
  } catch (e) {
    if (mine !== asking || !box?.isConnected) return;
    if (view) note(e.message);
    else box.innerHTML = `<p class="us-none">${esc(e.message)}</p>`;
  }
}

/* ---------- the chart ---------- */
// Lines at round numbers, two or three of them.
function ticks(most) {
  if (!(most > 0)) return [1];
  const p = 10 ** Math.floor(Math.log10(most / 2)),
    step = [1, 2, 2.5, 5, 10].map(k => k * p).find(s => most / s <= 3.2) ?? p * 10,
    whole = now.what === 'turns' ? Math.max(1, Math.ceil(step)) : step;
  return Array.from({ length: Math.max(1, Math.ceil(most / whole - 1e-9)) }, (_, i) => (i + 1) * whole);
}
const until = i => view.starts[i + 1] ?? Math.max(view.to, view.starts[i] + 1),
  named = i => {
    const at = view.starts[i];
    return view.step === 'hour'
      ? `${date(at, { weekday: 'short', day: 'numeric', month: 'short' })}, ${clock(at)}`
      : view.step === 'day'
        ? date(at, { weekday: 'long', day: 'numeric', month: 'long' })
        : view.step === 'week'
          ? `Week of ${date(at, { day: 'numeric', month: 'long' })}`
          : date(at, { month: 'long', year: 'numeric' });
  },
  under = i => {
    const at = view.starts[i];
    return view.step === 'hour'
      ? clock(at)
      : view.step === 'month'
        ? date(at, { month: 'short' })
        : view.starts.length <= 8 && view.step === 'day'
          ? date(at, { weekday: 'short', day: 'numeric' })
          : date(at);
  };
function chart(bars) {
  const n = view.starts.length,
    sums = view.starts.map((_, i) => bars.reduce((a, b) => a + b[now.what][i], 0)),
    lines = ticks(Math.max(...sums)),
    top = lines.at(-1),
    every = Math.ceil(n / 8),
    ahead = view.starts.map(at => at > Date.now());
  const cols = view.starts
    .map((_, i) => {
      const parts = bars.filter(b => b[now.what][i] > 0),
        says = `${named(i)}: ${sums[i] ? `${value(sums[i])}${now.what === 'tokens' ? ' tokens' : now.what === 'turns' ? ' turns' : ''}. ${parts.map(b => `${b.name} ${value(b[now.what][i])}`).join(', ')}` : 'nothing'}`;
      return `<button class="us-col" data-k="col${i}" data-col="${i}" tabindex="${i === (now.at ?? n - 1) ? 0 : -1}"${ahead[i] ? ' disabled' : ''} aria-label="${esc(says)}"><span style="height:${(sums[i] / top) * 100}%">${parts
        .toReversed()
        .map(b => `<i style="flex-grow:${b[now.what][i]};--c:${b.c}"></i>`)
        .join('')}</span></button>`;
    })
    .join('');
  return `<div class="us-chart" role="group" aria-label="${esc(`${MEASURES.find(m => m[0] === now.what)[1]} over time. Arrow keys go from bar to bar.`)}">
    <div class="us-lines" aria-hidden="true">${lines.map(l => `<i style="bottom:${(l / top) * 100}%"><b>${now.what === 'cost' ? `$${l < 10 && l % 1 ? l.toFixed(2) : short(l)}` : short(l)}</b></i>`).join('')}</div>
    <div class="us-cols">${cols}</div>
    <div class="us-days" aria-hidden="true">${view.starts.map((_, i) => `<span>${i % every === 0 && (n - i >= every / 2 || i === 0) ? `<b>${esc(under(i))}</b>` : ''}</span>`).join('')}</div>
    <div class="us-read" hidden></div>
  </div>`;
}
const legend = bars =>
  bars.length > 1
    ? `<ul class="us-key">${bars.map(b => `<li>${sign(b.id, b.c)}${esc(b.name)}</li>`).join('')}</ul>`
    : '';
// What one bar holds, beside it.
function read(i) {
  const r = box?.querySelector('.us-read'),
    col = box?.querySelector(`[data-col="${i}"]`);
  if (!r || !col) return;
  for (const c of box.querySelectorAll('.us-col.on')) c.classList.remove('on');
  r.hidden = i === null;
  if (i === null) return;
  col.classList.add('on');
  const bars = series().filter(b => b[now.what][i] > 0),
    sum = bars.reduce((a, b) => a + b[now.what][i], 0);
  r.innerHTML = `<header>${esc(named(i))}</header>${
    bars.length
      ? `${bars.map(b => `<div>${sign(b.id, b.c)}<span class="grow cut">${esc(b.name)}</span><b>${value(b[now.what][i])}</b></div>`).join('')}${bars.length > 1 ? `<footer><span class="grow">Together</span><b>${value(sum)}</b></footer>` : ''}`
      : `<p>${now.what === 'cost' ? 'No cost was reported' : 'Nothing'}</p>`
  }`;
  const a = col.getBoundingClientRect(),
    b = r.parentElement.getBoundingClientRect(),
    right = a.left - b.left + a.width / 2 > b.width / 2;
  r.style.left = right ? 'auto' : `${a.right - b.left + 4}px`;
  r.style.right = right ? `${b.right - a.left + 4}px` : 'auto';
}
const series = () =>
  view.bars
    .filter(b => b[now.what].some(n => n > 0))
    .map(b => ({ ...b, name: b.id === null ? 'Others' : NAMED[now.by](b.id), c: colour(b.id) }))
    .sort((a, b) => rank(a.id) - rank(b.id));

/* ---------- the rest of the page ---------- */
const fact = (name, big, small = '', tip = '') =>
  `<div${tip ? ` data-tip="${esc(tip)}"` : ''}><span>${name}</span><b>${big}</b><small>${small}</small></div>`;
function facts(t) {
  const { jobs } = view,
    all = t.in + t.hit + t.make,
    no = '<i>Not reported</i>',
    has = t.tokens > 0;
  return `<div class="us-facts">${[
    fact(
      'Input',
      has ? short(t.in + t.make) : no,
      has ? 'not from the cache' : '',
      has
        ? `${(t.in + t.make).toLocaleString()} tokens\n${t.make.toLocaleString()} of them were also saved to the cache`
        : '',
    ),
    fact(
      'From cache',
      has ? short(t.hit) : no,
      has ? `${share(t.hit, all)} of all it read` : '',
      has ? `${t.hit.toLocaleString()} tokens\nRead again from the cache, which costs a fraction` : '',
    ),
    fact(
      'Output',
      has ? short(t.out) : no,
      t.think ? `${short(t.think)} of it thinking` : '',
      has ? `${t.out.toLocaleString()} tokens written` : '',
    ),
    fact(
      'Cost',
      t.paid ? money(t.cost) : no,
      t.paid ? `${t.paid.toLocaleString()} of ${many(t.turns, 'turn')}` : '',
      t.paid
        ? 'What the tools themselves say, at API prices\nWith a plan you do not pay this'
        : 'None of these say what a turn costs',
    ),
    fact(
      'Turns',
      t.turns.toLocaleString(),
      t.turns > t.told ? `${(t.turns - t.told).toLocaleString()} not reported` : '',
      t.turns > t.told ? 'Kimi, and Cursor when it may do everything,\ndo not say how many tokens they use' : '',
    ),
    fact('Time worked', time(t.ms), t.turns ? `${time(t.ms / t.turns)} a turn` : ''),
    fact(
      'Finished jobs',
      jobs.n.toLocaleString(),
      jobs.n && jobs.tokens ? `${short(jobs.tokens / jobs.n)} tokens each` : '',
    ),
  ].join('')}</div>`;
}
const ICON = {
  provider: id => sign(id),
  model: id => sign(id),
  who: id => face(id),
};
// One list to choose from. What is chosen stays marked, and choosing it again lets go.
function list(k, title) {
  const { rows, more } = view.lists[k],
    all = rows.toSorted((a, b) => b[now.what] - a[now.what] || b.turns - a.turns),
    most = Math.max(...all.map(x => x[now.what]), 0),
    picked = now.picks[k]?.id,
    few = now.more.has(k) ? all : all.filter((x, i) => i < 5 || x.id === picked),
    left = all.length - few.length;
  return section(
    title,
    few.length
      ? `${few
          .map(x => {
            const name = NAMED[k](x.id, x),
              no = silent(x),
              tip = `${name}\n${[x.tokens ? `${x.tokens.toLocaleString()} tokens` : 'tokens not reported', many(x.turns, 'turn'), x.paid ? money(x.cost) : '', x.tokens ? `${share(x.hit, x.in + x.hit + x.make)} read from cache` : ''].filter(Boolean).join(', ')}`;
            return `<button class="us-row" data-only="${k}" data-id="${esc(x.id)}" data-k="${k}:${esc(x.id)}" aria-pressed="${picked === x.id}" data-tip="${esc(tip)}">${ICON[k]?.(x.id) ?? ''}<span class="grow cut">${esc(name)}</span>${no ? '<em>Not reported</em>' : `<span class="gauge" aria-hidden="true"><i style="width:${most ? Math.max(2, (x[now.what] / most) * 100) : 0}%"></i></span><b>${value(x[now.what])}</b>`}</button>`;
          })
          .join(
            '',
          )}${left || now.more.has(k) ? `<button class="us-all" data-more="${k}" data-k="more:${k}">${left ? `Show ${left} more` : 'Show fewer'}${left || !more ? '' : `<small>and ${more} smaller ones</small>`}</button>` : ''}`
      : '<p class="us-none">Nothing in this time</p>',
  );
}
const section = (title, inside, end = '') =>
  `<section class="us-part"><h3>${title}${end}</h3><div class="card">${inside}</div></section>`;
// How it goes on if they work as they did since the meter began.
const LASTS = { 'This week': 7 * DAY, '5-hour limit': 5 * 36e5 };
function pace(l) {
  const whole = LASTS[l.label.split(',')[0]],
    end = +new Date(l.resets ?? 0),
    gone = whole - (end - Date.now());
  if (!whole || !(end > Date.now()) || gone < whole * 0.1 || l.used >= 100) return '';
  const last = l.used / (gone / whole);
  if (last <= 100) return `At this pace ${Math.round(last)}% by then`;
  const at = end - whole + gone * (100 / l.used);
  // A guess, so no minutes: in some hours, or the day.
  return `At this pace it is full ${at < Date.now() + DAY ? `in ${Math.max(1, Math.round((at - Date.now()) / 36e5))} h` : `on ${date(at, { weekday: 'long' })}`}`;
}
function plans() {
  const only = now.picks.provider?.id,
    all = Object.keys(S.usage ?? {}).filter(
      id => S.usage[id]?.limits?.some(l => l.used !== undefined) && (!only || only === id),
    );
  if (!all.length) return only ? '' : section('Limits', '<p class="us-none">No plan says its limits right now</p>');
  return section(
    'Limits',
    all
      .map(
        id =>
          `<div class="us-plan"><header>${sign(id)}<b class="grow">${esc(provider(id))}</b>${S.usage[id].plan ? `<small>${esc(S.usage[id].plan)}</small>` : ''}</header>${S.usage[
            id
          ].limits
            .filter(l => l.used !== undefined)
            .map(l => {
              const says = pace(l),
                hot = l.used >= (S.usage[id].caps?.[l.label] ?? 85);
              return `<div class="limit"><div><span class="grow">${esc(l.label)}</span><b>${l.used}%</b></div><span class="gauge${hot ? ' hot' : ''}" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${l.used}" aria-label="${esc(`${provider(id)}, ${l.label}`)}"><i style="width:${Math.max(l.used, l.used ? 2 : 0)}%"></i></span><div><small class="grow">${says}</small>${l.resets ? `<small>${esc(resets(l.resets))}</small>` : ''}</div></div>`;
            })
            .join('')}</div>`,
      )
      .join(''),
  );
}
const hour = () =>
  section(
    'Last hour',
    view.hour.length
      ? view.hour
          .map(
            x =>
              `<div class="us-row">${face(x.id)}<span class="grow cut">${esc(x.id || 'Huddl')}</span><small>${many(x.turns, 'turn')}</small>${x.tokens ? `<b>${short(x.tokens)}</b>` : '<em>Not reported</em>'}</div>`,
          )
          .join('')
      : '<p class="us-none">Nobody finished a turn</p>',
  );
function biggest() {
  const what = now.what === 'cost' ? 'cost' : 'tokens',
    l = view.top[what];
  if (!l.length) return '';
  return section(
    what === 'cost' ? 'Most expensive turns' : 'Biggest turns',
    l
      .map(x => {
        const to = x.room ?? x.thread,
          way = to && x.title !== undefined && x.n !== undefined,
          inside = `${face(x.who)}<span class="who">${esc(x.who ?? '')}</span><span class="grow cut">${esc(x.thread ? (x.title ?? 'A deleted thread') : 'Private chat')}</span><small class="cut">${esc(model(`${x.provider} ${x.model ?? ''}`))}</small><small class="when">${esc(`${date(x.at)}, ${clock(x.at)}`)}</small><b>${what === 'cost' ? money(x.cost) : short(x.tokens)}</b>`;
        const tip = `${x.tokens.toLocaleString()} tokens in ${time(x.ms)}\n${short(x.in + x.make)} new, ${short(x.hit)} from cache, ${short(x.out)} written${x.paid ? `, ${money(x.cost)}` : ''}`;
        return way
          ? `<button class="us-row" data-do="turnAt" data-id="${esc(to)}" data-n="${x.n}" data-tip="${esc(tip)}">${inside}<span class="us-go">${ui['chevron-right']}</span></button>`
          : `<div class="us-row" data-tip="${esc(tip)}">${inside}<span class="us-go"></span></div>`;
      })
      .join(''),
  );
}
const chips = () => {
  const l = Object.entries(now.picks);
  return l.length
    ? `<div class="us-picks">${l.map(([k, p]) => `<button class="chip" data-letgo="${k}" data-k="drop:${k}" aria-label="${esc(`Stop showing only ${p.name}`)}">${ICON[k]?.(p.id) ?? ''}<span class="cut">${esc(p.name)}</span>${ui.x}</button>`).join('')}${l.length > 1 ? '<button class="us-clear" data-letgo="" data-k="drop">Show everything</button>' : ''}</div>`
    : '';
};
const between = () =>
  date(view.from) === date(view.to - 1)
    ? date(view.from, { weekday: 'long', day: 'numeric', month: 'long' })
    : `${date(view.from)} to ${date(Math.min(view.to - 1, Date.now()))}`;
const heading = (big, t) =>
  `<header><div class="grow"><b class="us-big">${big}</b><small>${esc(between())}${now.what === 'cost' && t.paid ? ', what the tools reckon at API prices' : ''}</small></div>${segs('usWhat', now.what, MEASURES)}${segs(
    'usBy',
    now.by,
    [
      ['provider', 'By provider'],
      ['model', 'By model'],
    ],
  )}</header>`;
function draw() {
  if (!box?.isConnected || !view) return;
  const t = view.total,
    bars = series(),
    one = now.picks.thread,
    some = t.turns || t.tokens || Object.keys(now.picks).length,
    since = date(view.since, { day: 'numeric', month: 'long', year: 'numeric' }),
    big =
      now.what === 'cost'
        ? t.paid
          ? money(t.cost)
          : 'Not reported'
        : now.what === 'turns'
          ? many(t.turns, 'turn')
          : t.tokens || !t.turns
            ? `${short(t.tokens)} tokens`
            : 'Not reported',
    held = box.parentElement.contains(document.activeElement) && document.activeElement.dataset;
  // The name of a thread that was only known by its id.
  for (const [k, p] of Object.entries(now.picks))
    p.name = NAMED[k](p.id, view.lists[k].rows.find(x => x.id === p.id) ?? { title: p.name });
  box.innerHTML = `${chips()}
    <div class="card us-main">${
      t.turns || t.tokens
        ? `${heading(big, t)}${chart(bars)}${legend(bars)}${facts(t)}`
        : view.any
          ? `${heading('Nothing', t)}<div class="us-empty">${ui.gauge}<b>Nobody worked in this time</b><small>Choose a longer one above.</small></div>`
          : `<div class="us-empty">${ui.gauge}<b>Nothing counted yet</b><small>Every turn from now on shows up here.</small></div>`
    }</div>
    ${view.any ? '' : `<div class="us-wide">${plans()}</div>`}
    <div class="us-two"${view.any ? '' : ' hidden'}><div>${plans()}${some ? `${one ? (view.lists.room.rows.some(x => x.id) ? list('room', 'Rooms') : '') : list('thread', 'Threads')}${one ? '' : list('project', 'Projects')}${list('provider', 'Providers')}` : ''}</div><div>${hour()}${some ? `${list('who', 'People')}${list('model', 'Models')}${list('why', 'What for')}` : ''}</div></div>
    ${some ? biggest() : ''}
    <p class="us-foot">Counted on this Mac since ${esc(since)}. Nothing from before that day is known.</p>`;
  const head = box.parentElement.querySelector('.us-when');
  if (head) head.innerHTML = when();
  // Whoever goes by the keyboard stays where they were.
  const same = held?.k ? `[data-k="${CSS.escape(held.k)}"]` : held?.v && `[data-do="${held.do}"][data-v="${held.v}"]`;
  if (same) box.parentElement.querySelector(same)?.focus({ focusVisible: false, preventScroll: true });
}
const when = () =>
  segs('usWhen', now.period, [
    ...PERIODS,
    ['own', now.period === 'own' ? [...new Set([date(now.from), date(now.to - 1)])].join(' – ') : 'Choose'],
  ]);

/* ---------- doing ---------- */
const again = () => {
  now.at = null;
  ask();
};
const iso = at => {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
function choose(b) {
  const { from = view?.from ?? Date.now(), to = Date.now() } = span(),
    p = show(
      b,
      `<div class="us-range"><label>From<input type="date" name="from" value="${iso(from)}" max="${iso(Date.now())}"></label><label>To<input type="date" name="to" value="${iso(Math.min(to - 1, Date.now()))}" max="${iso(Date.now())}"></label><button class="btn main">Show</button></div>`,
      { end: true },
    );
  if (!p) return;
  const [a, z] = p.querySelectorAll('input');
  a.focus({ focusVisible: false });
  const go = () => {
    const [x, y] = [a.value, z.value].sort();
    if (!x || !y) return;
    now.period = 'own';
    now.from = +new Date(`${x}T00:00`);
    const last = new Date(`${y}T00:00`);
    last.setDate(last.getDate() + 1);
    now.to = +last;
    shut();
    again();
  };
  p.querySelector('.btn').onclick = go;
  p.onkeydown = e => e.key === 'Enter' && go();
}
export const SPEND_DO = {
  usWhen: b => {
    if (b.dataset.v === 'own') return choose(b);
    now.period = b.dataset.v;
    again();
  },
  usWhat: b => {
    now.what = b.dataset.v;
    draw();
    box.querySelector(`[data-do=usWhat][data-v=${now.what}]`)?.focus({ focusVisible: false });
  },
  usBy: b => {
    now.by = b.dataset.v;
    ask().then(() => box.querySelector(`[data-do=usBy][data-v=${now.by}]`)?.focus({ focusVisible: false }));
  },
};
function click(e) {
  const b = e.target.closest('button');
  if (!b) return;
  const { only: pick, id, letgo: drop, more, col } = b.dataset;
  if (SPEND_DO[b.dataset.do]) return SPEND_DO[b.dataset.do](b);
  if (pick) {
    if (now.picks[pick]?.id === id) delete now.picks[pick];
    else now.picks[pick] = { id, name: b.querySelector('.grow').textContent };
    if (pick === 'thread') delete now.picks.room;
    again();
  } else if (drop !== undefined) {
    if (!drop || drop === 'thread') delete now.picks.room;
    if (drop) delete now.picks[drop];
    else now.picks = {};
    again();
  } else if (more) {
    now.more.has(more) ? now.more.delete(more) : now.more.add(more);
    draw();
  } else if (col && view.step !== 'hour') {
    // Closer: a day by its hours, a week or a month by its days.
    Object.assign(now, { period: 'own', from: view.starts[col], to: until(+col) });
    again();
  }
}
function keys(e) {
  const at = e.target.dataset?.col,
    by = { ArrowLeft: -1, ArrowRight: 1, Home: -1e4, End: 1e4 }[e.key];
  if (at === undefined || !by) return;
  e.preventDefault();
  const all = [...box.querySelectorAll('.us-col:not(:disabled)')],
    to = all[Math.min(all.length - 1, Math.max(0, all.indexOf(e.target) + by))];
  e.target.tabIndex = -1;
  to.tabIndex = 0;
  now.at = +to.dataset.col;
  to.focus();
}
const over = e => {
  const c = e.target.closest?.('.us-col');
  read(c && !c.disabled ? +c.dataset.col : null);
};
/** Shows it in `el`. With a thread, only that one, all its rooms included; with null, everything. */
export function usage(el, aim) {
  if (!document.querySelector('link[href="/spend.css"]')) {
    const l = document.createElement('link');
    Object.assign(l, { rel: 'stylesheet', href: '/spend.css' });
    document.head.append(l);
  }
  if (aim !== undefined) {
    now.picks = aim ? { thread: { id: aim.id, name: aim.title } } : {};
    view = null;
  }
  el.innerHTML = `<header class="us-head"><h2>Usage</h2><div class="us-when">${when()}</div></header><div class="us-body">${view ? '' : loader()}</div>`;
  box = el.querySelector('.us-body');
  el.querySelector('.us-when').onclick = click;
  box.onclick = click;
  box.onkeydown = keys;
  box.onmouseover = box.onfocusin = over;
  box.addEventListener('focusin', over);
  box.onmouseleave = () => read(null);
  box.addEventListener('focusout', () => read(null));
  draw();
  ask();
  // Fresh while it is looked at.
  clearInterval(clockwork);
  clockwork = setInterval(() => {
    if (!box.isConnected) clearInterval(clockwork);
    else if (!document.hidden && box.offsetParent && !document.querySelector('#pop, .us-read:not([hidden])')) ask();
  }, 30_000);
}
