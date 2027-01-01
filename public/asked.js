// What you asked for, and what became of it: the board's own page for it, and the line under the code that says for which words of yours a line was written.
// The server puts it together from the messages, the work, Git and the checks (src/asked.mjs, src/why.mjs). It is loaded when somebody looks at it.
import {
  $,
  S,
  act,
  ago,
  api,
  esc,
  face,
  groupOf,
  loader,
  menu,
  note,
  person,
  setHtml,
  show,
  shut,
  ui,
} from './core.js';

const STATE = {
    there: ['Done', 'circle-check', 'done'],
    doing: ['Making', '', ''],
    waiting: ['Waiting', 'clock', ''],
    broken: ['Broken', 'circle-alert', 'broken'],
    leaving: ['Being taken out', '', ''],
    gone: ['Taken back', 'undo-2', 'gone'],
    before: ['From before', 'history', ''], // from a conversation that was brought in, and not looked at here yet
    talk: ['Only talked about', 'message-circle', 'talk'],
  },
  PAGE = 40,
  MOST = 12, // pieces of work shown for one thing they asked for
  files = new Map(); // by job: what it changed never changes any more
let of = '',
  asks = null,
  only = '',
  limit = PAGE,
  asking = null,
  again = false;
const top = () => groupOf(S.cur)?.id ?? S.cur?.id,
  lamp = s => (s === 'doing' || s === 'leaving' ? '<i></i>' : ui[STATE[s]?.[1] ?? 'clock']),
  stateOf = j =>
    j.state === 'done' ? 'there' : j.state === 'check' ? 'doing' : j.state in STATE ? j.state : 'waiting',
  who = soul => {
    const s = person(soul);
    return s ? face(s, 'small') : '';
  };

const fileRow = f =>
  `<button class="ref asFile" data-do="askedFile" data-path="${esc(f.path)}" data-tip="${esc(f.path)}"><span class="cut">${esc(f.path.split('/').pop())}</span>${f.plus ? `<i class="plus">+${f.plus}</i>` : ''}${f.minus ? `<i class="minus">−${f.minus}</i>` : ''}</button>`;
const jobRow = j => {
  const s = stateOf(j),
    l = files.get(j.id),
    says = [
      j.since && `Since "${j.since}"`,
      j.missing && s !== 'there' && j.missing,
      j.holds && 'Checked, and it still works',
    ]
      .filter(Boolean)
      .join('. ');
  return `<div class="proof asJob${s === 'broken' ? ' bad' : ''}"><span class="lamp">${lamp(s)}</span><span class="grow"><span>${esc(j.title)}</span>${says ? `<small>${esc(says)}</small>` : ''}${l?.length ? `<span class="asFiles">${l.slice(0, 8).map(fileRow).join('')}${l.length > 8 ? `<small>and ${l.length - 8} more</small>` : ''}</span>` : ''}</span>${who(j.by)}</div>`;
};
const row = a => {
  const [, , cls] = STATE[a.state],
    n = a.jobs.length,
    left = a.jobs.filter(j => j.state !== 'done').length,
    when =
      a.state === 'there' && a.when
        ? `Done ${ago(a.when) === 'now' ? 'just now' : `${ago(a.when)} ago`}`
        : a.state === 'before'
          ? `${a.old.files ? 'Worked on' : 'Asked'} in ${a.old.app}, not checked here`
          : left && left < n && !['leaving', 'gone'].includes(a.state)
            ? `${n - left} of ${n} done`
            : STATE[a.state][0],
    faces = [...new Set(a.jobs.map(j => j.by).filter(Boolean))].slice(0, 3).map(who).join('');
  return `<details class="job asRow ${cls}" data-job="ask:${a.n}" data-n="${a.n}"><summary><span class="lamp">${lamp(a.state)}</span><span class="grow"><b class="asWords">${esc(a.text)}</b><small>${esc(when)}</small></span><span class="asFaces">${faces}</span></summary><div class="in">${a.old?.came ? `<p class="asCame"><small>What came of it there</small>${esc(a.old.came)}</p>` : ''}${a.jobs.slice(-MOST).toReversed().map(jobRow).join('')}${a.jobs.length > MOST ? `<small class="asRest">and ${a.jobs.length - MOST} more before that</small>` : ''}<div class="asDo"><button class="btn" data-do="goto" data-n="${a.n}">In the chat</button>${a.state === 'talk' || (a.state === 'before' && !a.old.files) ? `<button class="btn" data-do="askedMake" data-n="${a.n}">Have it made</button>` : `<button class="btn" data-do="askedChange" data-n="${a.n}">Change it</button>`}${a.jobs.some(j => j.commit) && !['leaving', 'gone'].includes(a.state) ? `<button class="btn" data-do="askedBack" data-n="${a.n}">Take it back</button>` : ''}</div></div></details>`;
};
function draw(box) {
  const id = top();
  if (!asks || of !== id) return setHtml(box, loader('Going through what you asked for'));
  const count = k => asks.filter(a => a.state === k).length,
    l = asks.filter(a => (only ? a.state === only : a.state !== 'talk')),
    kinds = Object.keys(STATE).filter(count),
    open = new Set([...box.querySelectorAll('details[open]')].map(d => d.dataset.job));
  setHtml(
    box,
    asks.length
      ? `<div class="asBar" role="group" aria-label="Show">${['', ...kinds].map(k => `<button class="chip" data-do="askedOnly" data-v="${k}" aria-pressed="${only === k}">${k ? STATE[k][0] : 'All'}<span class="n">${k ? count(k) : asks.length - count('talk')}</span></button>`).join('')}</div><section class="group"><div class="list">${l.slice(0, limit).map(row).join('')}</div></section>${l.length > limit ? `<button class="morebtn" data-do="askedMore">Show ${Math.min(PAGE, l.length - limit)} more</button>` : ''}`
      : `<div class="empty">${ui['message-circle']}<b>Nothing asked for yet</b><p>Everything you ask for shows here with what came of it, and whether it still works.</p></div>`,
  );
  for (const d of box.querySelectorAll('details')) if (open.has(d.dataset.job)) d.open = true;
}
const here = () => $('boardList').querySelector('.asked');
async function load() {
  // While one answer is on its way more can happen: then it is asked once more, not once for each.
  if (asking) {
    again = true;
    return asking;
  }
  const id = top();
  asking = api(`threads/${id}/ide/asked`)
    .then(r => {
      if (top() !== id) return;
      of = id;
      asks = r.asks;
      if (only && !asks.some(a => a.state === only)) only = '';
    })
    .catch(e => {
      if (of !== id) asks = null;
      note(e.message);
    })
    .finally(() => {
      asking = null;
      if (here()) draw(here());
      if (again) {
        again = false;
        load();
      }
    });
  return asking;
}
/** Draws the page into the board. Called whenever something about the work changed. */
export function drawAsked(list) {
  if (!here()) {
    list._html = null;
    list.innerHTML = '<div class="asked"></div>';
    limit = PAGE;
    here().addEventListener('toggle', e => e.target.open && open(e.target), true);
  }
  draw(here());
  load();
}
// Which files, once somebody wants to know.
async function open(d) {
  const id = top(),
    a = asks?.find(x => x.n === +d.dataset.n),
    want = (a?.jobs ?? []).slice(-MOST).filter(j => j.commit && !files.has(j.id));
  if (!want.length) return;
  await Promise.all(
    want.map(j =>
      api(`threads/${id}/ide/asked?job=${encodeURIComponent(j.id)}`).then(
        r => files.set(j.id, r.files),
        () => {},
      ),
    ),
  );
  if (here() && top() === id) draw(here());
}
const one = n => asks?.find(a => a.n === n);
function change(a, by = 'user') {
  // The box below the chat, with their words above it: what they write now is about that.
  document.dispatchEvent(
    new CustomEvent('about', { detail: { key: `asked${a.n}`, item: { kind: 'quote', text: a.text, by, n: a.n } } }),
  );
}
async function back(n) {
  const id = top();
  try {
    const w = await api(`threads/${id}/ide`, { do: 'takeback', n });
    await act('job', { action: 'add', ...w });
    note('It is on the list. Whoever is free takes it out');
  } catch (e) {
    note(e.message);
  }
}
export const ASKED = {
  askedOnly: b => {
    only = b.dataset.v;
    limit = PAGE;
    draw(here());
  },
  askedMore: () => {
    limit += PAGE;
    draw(here());
  },
  askedChange: b => change(one(+b.dataset.n)),
  askedMake: async b => {
    const a = one(+b.dataset.n);
    b.disabled = true;
    try {
      await act('job', {
        action: 'add',
        title: a.text.replace(/\s+/g, ' ').slice(0, 120),
        words: `#${a.n}: ${a.text}`,
      });
      note('It is on the list, for whoever is free');
      load();
    } catch (e) {
      note(e.message);
      b.disabled = false;
    }
  },
  askedBack: b => {
    const n = +b.dataset.n;
    menu(
      b,
      [
        {
          label: 'Take it out of the project',
          icon: ui['undo-2'],
          sub: 'What was built since stays',
          run: () => back(n),
        },
      ],
      { end: true },
    );
  },
};

/* ---------- under the code ---------- */
const lines = new Map();
/** For which words of the user a line was written: { ask, made, title, at, fresh }, or {} when nobody knows. */
export async function whyOf(id, place, path, line, rev) {
  const k = [id, place, path, line, rev].join('\n');
  if (!lines.has(k)) {
    if (lines.size > 400) lines.clear();
    lines.set(
      k,
      api(`threads/${id}/ide/why?${new URLSearchParams({ place, p: path, line })}`).catch(() => ({})),
    );
  }
  return lines.get(k);
}
/** In a few words, for the line at the bottom. */
export const whySays = w => (w?.ask ? `“${w.ask.text}”` : w?.made ? w.made.title : w?.title || '');
export function whyCard(at, w) {
  const by = who(w.made?.by),
    el = document.createElement('div');
  el.innerHTML = `<div class="asWhy">${w.ask ? `<small>You asked${w.ask.at ? ` ${ago(w.ask.at) === 'now' ? 'just now' : `${ago(w.ask.at)} ago`}` : ''}</small><p>${esc(w.ask.text)}</p>` : '<small>From before anything was asked for here</small>'}${w.made ? `<div class="asBy">${by}<span class="grow">${esc(w.made.title)}</span></div>` : w.title ? `<div class="asBy"><span class="grow">${esc(w.title)}</span><small>${esc(ago(w.at))}</small></div>` : ''}${w.ask ? `<div class="asDo"><button class="btn" data-w="chat">In the chat</button><button class="btn" data-w="change">Change it</button></div>` : ''}</div>`;
  el.addEventListener('click', e => {
    const f = e.target.closest('[data-w]')?.dataset.w;
    if (!f) return;
    shut();
    f === 'chat' ? document.dispatchEvent(new CustomEvent('tomessage', { detail: w.ask.n })) : change(w.ask);
  });
  show(at, el.firstChild ? el : el, { up: true });
}
