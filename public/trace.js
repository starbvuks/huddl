// The way to a result, in the conversation: what someone opened, ran and changed, as it happens. When they are done it folds into one line under what they say, and opens again to every step, with its time and what came of it.
// The page only ever holds a summary of each part. Its steps come when it is opened, a piece at a time, and what is inside a step comes when that is opened.
import { look as pref, S, esc, node, ui, api, mark, colorOf, busyState, clock } from './core.js';
import { line, body } from './acts.js';
import { sentence, since, story } from './steps.js';
import { liveSeen } from './shown.js';
const LOOK = {
    read: ['file-text', 'Read'],
    see: ['image', 'Looked at'],
    page: ['globe', 'Opened'],
    search: ['search', 'Searched for'],
    skill: ['zap', 'Used the skill'],
    canvas: ['frame', 'Worked on'],
  },
  NOW = {
    read: 'Reading',
    see: 'Looking at',
    page: 'Opening',
    search: 'Searching for',
    skill: 'Using the skill',
    canvas: 'Working on',
  };
const list = () => S.cur?.trace ?? [],
  people = thread => (thread && thread !== S.cur.id ? S.threads.get(thread)?.seats : S.cur.seats) ?? [],
  who = (id, thread) => people(thread).find(s => s.id === id);
const shutBy = new Set(),
  opened = new Set(); // what the user opened stays open while it is drawn again
export const traced = m => list().some(g => g.m === m.n);

/* ---------- one step ---------- */
const act = (s, by) => ({
  id: s.id,
  by,
  kind: s.k,
  title: s.t,
  state: s.s,
  why: s.why ?? '',
  at: s.at,
  began: s.at,
  ms: s.ms,
  plus: s.plus,
  minus: s.minus,
  fresh: s.fresh,
  undone: s.undone,
  queued: s.queued,
  c: s.c,
  brief: true,
});
const keyed = (s, live) => [s.s, s.undone, s.plus, s.minus, s.queued, s.c?.pass, s.c?.fail, live].join();
function look(s, live) {
  const [icon, did] = LOOK[s.k] ?? LOOK.read,
    el = node(
      `<details class="act tr-look${live ? ' tr-now' : ''}" data-act="${esc(s.id)}"><summary><span class="ic">${ui[icon]}</span><span class="cut grow">${live ? (NOW[s.k] ?? 'Reading') : did} <b>${esc(s.t)}</b></span><span class="st"></span><span class="chev">${ui['chevron-right']}</span></summary><div class="in"></div></details>`,
    );
  el.addEventListener('toggle', async () => {
    if (!el.open || el._in) return;
    el._in = true;
    const box = el.lastElementChild,
      thread = el.closest('[data-thread]')?.dataset.thread ?? S.cur.id;
    try {
      const { what, at } = await api(`threads/${thread}/step/${s.id}`),
        path = what.replace(/^(\? |skill )/, '');
      box.innerHTML = `<div class="cap">${clock(at)}</div>${/^https?:/.test(what) ? `<p><a href="${esc(what)}" target="_blank" rel="noopener noreferrer">${esc(what)}</a></p>` : `<pre>${esc(path)}</pre>`}${['read', 'see'].includes(s.k) && /^[~/]|^[a-z]:[\\/]/i.test(path) ? `<div class="go"><button class="btn sm" data-do="fileAt" data-path="${esc(path)}">Open the file</button></div>` : ''}`;
    } catch {
      box.innerHTML = `<pre>${esc(s.t)}</pre>`;
    }
  });
  return el;
}
const step = (s, by, live) => {
  const el = s.s === undefined ? look(s, live) : line(act(s, by), { who: false });
  el._k = keyed(s, live);
  return el;
};
// Many files read one after the other are one line that opens to all of them.
function rows(steps, by) {
  const out = [];
  let min = '';
  const timed = (el, s) => {
    const t = clock(s.at);
    el.firstElementChild.dataset.time = t === min ? '' : (min = t);
    return el;
  };
  for (let i = 0; i < steps.length; ) {
    let k = i;
    while (steps[k]?.s === undefined && steps[k]?.k === steps[i].k && k < steps.length) k++;
    const run = steps.slice(i, Math.max(k, i + 1));
    if (steps[i].s === undefined && run.length > 3) {
      const names = [...new Set(run.map(s => s.t))],
        [icon] = LOOK[run[0].k] ?? LOOK.read,
        el = node(
          `<details class="act many" data-run="${esc(run[0].id)}"><summary><span class="ic">${ui[icon]}</span><span class="cut grow">${esc(sentence({ [run[0].k]: names.length }).text)} <em>${esc(names.slice(0, 6).join(', '))}</em></span><span class="chev">${ui['chevron-right']}</span></summary><div class="in"></div></details>`,
        );
      el.addEventListener('toggle', () => {
        if (el.open && !el._in) {
          el._in = true;
          el.lastElementChild.append(...run.map(s => step(s, by)));
        }
      });
      out.push(timed(el, run[0]));
      i += run.length;
    } else {
      out.push(timed(step(steps[i], by), steps[i]));
      i++;
    }
  }
  return out;
}
// Only what changed is drawn again, so a step somebody opened stays open under their hands.
function sync(box, steps, by, live, gone = () => {}) {
  const keep = new Map([...box.children].map(el => [el.dataset.act, el]));
  let at = null;
  for (const s of steps) {
    const now = live && s === steps.at(-1),
      old = keep.get(s.id);
    keep.delete(s.id);
    let el = old;
    if (!old || old._k !== keyed(s, now)) {
      el = step(s, by, now);
      if (old?.open) {
        el.open = true;
        if (s.s !== undefined) body(el);
      }
      if (old) old.replaceWith(el);
      else if (box._drawn) el.classList.add('new');
    }
    const next = at ? at.nextElementSibling : box.firstElementChild;
    if (next !== el) box.insertBefore(el, next);
    at = el;
  }
  for (const el of keep.values())
    if (!el.open) {
      el.remove();
      gone(el);
    }
  box._drawn = true;
}

/* ---------- one part of the work ---------- */
const title = g => (S.cur.jobs ?? []).find(j => j.id === g.job)?.title ?? '',
  counts = g => `${g.plus ? `<i class="plus">+${g.plus}</i>` : ''}${g.minus ? `<i class="minus">−${g.minus}</i>` : ''}`;
function head(g, thread) {
  const text = story(g.sum, g.to - g.from),
    s = who(g.by, thread),
    named = thread || !g.m,
    job = title(g);
  return `<button class="tr-head" data-do="trace" data-id="${esc(g.id)}" aria-expanded="${opened.has(g.id)}">${named ? `<b>${esc(s?.name ?? S.cur.messages.findLast(m => m.from === g.by)?.name ?? 'Someone')}</b>` : ''}<span class="cut">${esc(named ? text[0].toLowerCase() + text.slice(1) : text)}</span>${named ? counts(g) : ''}${named && job ? `<span class="cut job">${esc(job)}</span>` : ''}${ui['chevron-right']}</button>`;
}
export const partLine = (g, thread) => part(g, thread);
function part(g, thread) {
  const loose = thread || !g.m,
    el = node(
      `<section class="trace${loose ? ' loose' : ''}" data-trace="${esc(g.id)}"${thread ? ` data-thread="${esc(thread)}"` : ''}>${loose ? `<span class="who" style="--c:${colorOf(g.by)}">${who(g.by, thread) ? mark(who(g.by, thread)) : ''}</span>` : ''}<div class="grow">${head(g, thread)}</div></section>`,
    );
  el._g = g;
  if (opened.has(g.id) || (pref('steps') === 'last' && !thread && !shutBy.has(g.id) && g === list().at(-1))) unfold(el);
  return el;
}
export async function openSteps(into, g, thread = S.cur.id, but = []) {
  into.querySelector(':scope > .tr-steps')?.remove();
  const steps = node('<div class="tr-steps scroll" tabindex="-1"><p class="tr-wait">Opening</p></div>');
  into.append(steps);
  try {
    const got = await api(`threads/${thread}/trace/${g.id}`),
      job = title(g);
    got.steps = got.steps.filter(s => !but.includes(s.id));
    steps.replaceChildren(
      node(
        `<div class="cap">${job ? `${esc(job)}, ` : ''}${clock(g.from)}${g.to - g.from > 60_000 ? ` to ${clock(g.to)}` : ''}${g.bad ? `, ${g.bad} did not work` : ''}</div>`,
      ),
    );
    fill(steps, got, g.by, thread);
    steps.append(...rows(got.steps, g.by));
    if (got.from) steps.scrollTop = steps.scrollHeight;
  } catch (e) {
    steps.innerHTML = `<p class="tr-wait">${esc(e.message === 'Not found' ? 'These steps are not kept any more.' : e.message)}</p>`;
  }
}
const unfold = el => {
  el.querySelector('.tr-head').setAttribute('aria-expanded', 'true');
  return openSteps(el.querySelector(':scope > .grow'), el._g, el.dataset.thread);
};
// A very long part opens at its end; what came before is one press away.
function fill(steps, got, by, thread) {
  steps.querySelector('.tr-more')?.remove();
  if (!got.from) return;
  const n = Math.min(200, got.from),
    b = node(
      `<button class="tr-more">${n === got.from ? `Show the first ${n}` : `Show ${n} earlier`} of ${got.all} steps</button>`,
    );
  b.onclick = async () => {
    b.disabled = true;
    try {
      const more = await api(`threads/${thread}/trace/${got.id}?from=${got.from - n}`),
        was = steps.scrollHeight - steps.scrollTop,
        some = rows(more.steps.slice(0, n), by);
      b.after(...some);
      fill(steps, { ...got, from: got.from - n }, by, thread);
      steps.scrollTop = steps.scrollHeight - was;
    } catch {
      b.disabled = false;
    }
  };
  steps.firstElementChild.after(b);
}
const close = el => {
  el.querySelector('.tr-head').setAttribute('aria-expanded', 'false');
  el.querySelector('.tr-steps')?.remove();
};

/* ---------- where it stands ---------- */
// Shown under their name at the end of the conversation while they are at it, unless a row of the work card says it already.
export const hosted = g => g.open && !g.m && !hasRow(g.by) && busyState(S.cur.live.find(v => v.id === g.by));
// Inside the message it led to. Everything else is told between the messages (tale.js).
export const partsOf = m =>
  m.from === 'user'
    ? []
    : list()
        .filter(g => g.m === m.n)
        .map(g => part(g));
let seen = () => {},
  hasRow = () => false;
export const onSteps = (f, row) => {
  seen = f;
  hasRow = row;
};
export function onTrace(g) {
  const l = (S.cur.trace ??= []),
    i = l.findLastIndex(x => x.id === g.id);
  if (i < 0) l.push(g);
  else l[i] = g;
  seen(g);
  const v = S.cur.live.find(v => v.id === g.by);
  if (hosted(g)) drawn(v);
}
// Under their name while they are at it: the last few steps, the one going on now among them.
const most = new Set();
let host = () => null,
  drawn = () => {};
export const onHost = (f, draw) => {
  host = f;
  drawn = draw;
};
export function liveSteps(v) {
  const el = host(v.id);
  if (!el) return false;
  const g = busyState(v) && pref('steps.live') !== 'off' ? list().findLast(g => g.by === v.id && g.open && !g.m) : null;
  let box = el.querySelector(':scope > .tr-live');
  if (!g || hasRow(v.id)) {
    box?.remove();
    return false;
  }
  if (!box) {
    box = node(
      `<div class="tr-live"><button class="tr-head" data-do="traceLive"><span class="spin"></span><b></b>${since(v.since ?? g.from)}<span class="cut"></span>${ui['chevron-right']}</button><div class="tr-all"></div><div class="tr-last"></div></div>`,
    );
    el.querySelector('.body').after(box);
  }
  const [top, all, last] = box.children,
    on = most.has(g.id),
    says = (x, t) => {
      if (x.textContent !== t) x.textContent = t;
    },
    held = S.cur.acts?.some(a => a.by === v.id && a.state === 'waiting');
  top.dataset.id = g.id;
  top.setAttribute('aria-expanded', on);
  top.disabled = g.n <= g.last.length;
  box.classList.toggle('held', !!held);
  says(top.children[1], held ? 'Waiting for your OK' : v.live ? 'Writing' : 'Working');
  says(top.children[3], g.n > 1 ? story(g.sum) : title(g));
  liveSeen(box, v.id);
  if (!on) all.replaceChildren();
  else if (!all.firstChild)
    openSteps(
      all,
      g,
      undefined,
      g.last.map(s => s.id),
    );
  sync(last, g.last, g.by, true, el => {
    const steps = all.querySelector('.tr-steps');
    if (!steps?.querySelector('.cap')) return;
    const low = steps.scrollHeight - steps.scrollTop - steps.clientHeight < 30;
    el.classList.remove('tr-now', 'new');
    steps.append(el);
    if (low) steps.scrollTop = steps.scrollHeight;
  });
  return true;
}
// They began or stopped: their part moves between the end of the conversation and where it belongs.
export function moved(v) {
  const g = list().findLast(g => g.by === v.id && !g.m);
  if (g) seen(g);
}

export const TRACE = {
  trace: b => {
    const el = b.closest('.trace'),
      id = b.dataset.id,
      on = b.getAttribute('aria-expanded') !== 'true';
    if (on) {
      opened.add(id);
      shutBy.delete(id);
    } else {
      opened.delete(id);
      shutBy.add(id);
    }
    on ? unfold(el) : close(el);
  },
  traceLive: b => {
    const id = b.dataset.id,
      on = b.getAttribute('aria-expanded') !== 'true',
      v = S.cur.live.find(v => v.id === list().find(g => g.id === id)?.by);
    on ? most.add(id) : most.delete(id);
    if (v) liveSteps(v);
  },
};
document.addEventListener('dress', () => {
  for (const v of S.cur?.live ?? []) liveSteps(v);
});
