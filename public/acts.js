// What the models ask to do on this Mac: the request you decide on, and the record of what happened.
import { helperBody, helperFlow } from './helpers.js';
import {
  loader,
  list,
  S,
  $,
  esc,
  node,
  ui,
  setHtml,
  act,
  api,
  note,
  face,
  nameOf,
  seat,
  mark,
  colorOf,
  clock,
} from './core.js';
import { brief, since, time } from './steps.js';
export { brief };
export const KINDS = {
  run: ['terminal', 'run a command', 'Ran', 'commands'],
  file: ['file-pen', 'change a file', 'Changed', 'file changes'],
  browser: ['globe', 'use your browser', 'Browser', 'the browser'],
  mac: ['mouse-pointer', 'use your Mac', 'Mac', 'your Mac apps'],
  device: ['smartphone', 'use a device', 'Device', 'your simulators and phones'],
  past: ['history', 'search past chats', 'Searched past chats', ''],
  room: ['door-open', '', '', ''],
  self: ['sparkles', '', '', ''],
  seat: ['arrow-left-right', '', '', ''],
  helper: ['git-fork', '', 'Helper', ''],
  person: ['user-plus', 'bring in someone new', 'Bring in', ''],
  picture: ['image', 'make a picture', 'Made', ''],
  saved: ['bookmark', '', '', ''],
  memory: ['brain', '', '', ''],
  tool: ['plug', 'use a tool', 'Used', 'this tool'],
  taught: ['lightbulb', '', '', ''],
};
const STATE = {
  waiting: 'Waiting for you',
  running: 'Working',
  done: 'Done',
  failed: 'Did not work',
  denied: 'You said no',
  stopped: 'Stopped',
  lost: 'Interrupted',
};
export const waitingActs = () => (S.cur?.acts ?? []).filter(a => a.state === 'waiting');
const tail = (p = '') => {
  const s = p.split(/(?<=[\\/])/);
  return p.length < 80 || s.length < 4 ? p : `…/${s.slice(-3).join('')}`;
}; // a long place keeps its end, where the name is
const flows = new Map(),
  tested = c => (c.fail ? `<i class="minus">${c.fail} failed</i>` : `<i class="plus">${c.pass} passed</i>`);
const verb = a =>
  a.kind === 'file'
    ? a.state !== 'done'
      ? a.fresh
        ? 'Create'
        : 'Change'
      : a.fresh
        ? 'Created'
        : 'Changed'
    : (KINDS[a.kind]?.[2] ?? 'Did');
export const diff = t =>
  `<div class="diff">${t
    .split('\n')
    .map(
      l =>
        `<div class="${l[0] === '+' ? 'l-in' : l[0] === '-' ? 'l-out' : l[0] === '@' ? 'l-cut' : ''}">${l[0] === '@' ? '' : esc(l) || ' '}</div>`,
    )
    .join('')}</div>`;
const what = a => (!a.detail ? '' : a.kind === 'file' ? diff(a.detail) : `<pre>${esc(a.detail)}</pre>`);
export const near = s =>
  s.length > 56 && /^([~/]|[A-Z]:)/.test(s) && !s.includes(', ')
    ? s
        .split(/(?=[\\/])/)
        .slice(-3)
        .join('')
        .slice(1)
    : s;
// The name first, then where it is: in a narrow row the name is what has to stay.
const named = t => {
  const l = t.split(/[\\/]/),
    name = l.pop();
  return `<b title="${esc(t)}">${esc(name)}</b>${l.length ? ` <em>${esc(l.slice(-2).join('/'))}</em>` : ''}`;
};
export const social = a => ['room', 'self', 'seat', 'saved', 'memory', 'taught'].includes(a.kind),
  says = a =>
    a.kind === 'memory'
      ? `will remember for next time: ${a.title}`
      : a.kind === 'saved'
        ? /^Opened /.test(a.title)
          ? `opened ${a.title.slice(7)} from your Karakeep`
          : `looked for “${a.title}” in your Karakeep`
        : a.title;
const state = a =>
  social(a)
    ? ''
    : a.undone
      ? 'Undone'
      : a.c
        ? tested(a.c)
        : a.state === 'done'
          ? a.kind === 'file' && (a.plus || a.minus)
            ? [a.plus ? `<i class="plus">+${a.plus}</i>` : '', a.minus ? `<i class="minus">−${a.minus}</i>` : '']
                .join(' ')
                .trim()
            : time(a.ms ?? 0) || 'Done'
          : a.queued
            ? 'Waits its turn'
            : a.state === 'running'
              ? `<span class="spin"></span>${since(+new Date(a.began))}`
              : STATE[a.state];
// One line that opens to show everything. The same in the conversation and in the panel.
// Who went to which room: their faces, one sentence, and the way there.
function moved(a) {
  const l = a.went.map(id => seat(id)).filter(Boolean),
    names = l.map(s => s.name),
    title = S.threads.get(a.room)?.title ?? a.title.replace(/^(went to|opened a room:) /, ''),
    said =
      names.length > 4
        ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} others`
        : list(names.length ? names : [a.was ?? 'Somebody']);
  return node(
    `<button class="act moved" data-act="${a.id}" data-do="open" data-id="${esc(a.room)}"${a.why ? ` data-tip="${esc(a.why)}"` : ''}><span class="faces">${l
      .slice(0, 4)
      .map(s => face(s, 'tiny'))
      .join(
        '',
      )}</span><span class="cut"><b>${esc(said)}</b> ${/^opened/.test(a.title) && l.length < 2 ? 'opened' : 'moved to'} <b data-title="${esc(a.room)}">${esc(title)}</b></span>${ui['chevron-right']}</button>`,
  );
}
/** The room got another name: the lines that lead there say so too. */
export function renamed(id, title) {
  for (const b of document.querySelectorAll(`.moved [data-title="${CSS.escape(id)}"]`))
    if (b.textContent !== title) b.textContent = title;
}
export function line(a, { who = true } = {}) {
  if (a.went) return moved(a);
  const el = node(
    `<details class="act ${a.state}${a.undone ? ' undone' : ''}" data-act="${a.id}"><summary>${who ? `<span class="who" style="--c:${colorOf(a.by)}">${seat(a.by) && !['You', 'Huddl'].includes(a.was) ? mark(seat(a.by)) : ''}</span>` : ''}<span class="ic">${ui[a.kind === 'room' && /\bon ice\b/.test(a.title) ? 'snowflake' : a.kind === 'room' && /^(?:Started a new project|Work goes) in /.test(a.title) ? 'folder-plus' : KINDS[a.kind]?.[0]] ?? ''}</span><span class="cut grow">${a.kind === 'run' ? (a.why && a.why.length <= 110 ? esc(a.why.replace(/\.$/, '')) : `<code>${esc(brief(a.title))}</code>`) : social(a) ? `<b>${esc(a.was ?? nameOf(a.by))}</b> ${esc(says(a))}` : a.kind === 'browser' || a.kind === 'mac' ? `<b>${esc(a.title)}</b>` : `${esc(verb(a))} ${a.kind === 'file' && a.brief ? named(a.title) : `<b>${esc(a.kind === 'file' ? near(a.title) : a.title)}</b>`}`}</span><span class="st">${state(a)}</span><span class="chev">${ui['chevron-right']}</span></summary><div class="in"></div></details>`,
  );
  el.addEventListener('toggle', () => {
    if (el.open) body(el);
  });
  el._c = a.c;
  el._brief = a.brief;
  return el;
}
// The diff and what came out are long, so the page has them only once a step was opened. A step may also belong to a room of work that is shown here.
const known = new Map();
export async function whole(id, thread = S.cur.id) {
  const here = thread === S.cur.id && S.cur.acts.find(x => x.id === id);
  if (here && !here.light) return here;
  const k = `${thread} ${id} ${here?.undone ?? ''}`;
  if (!known.has(k)) {
    if (known.size > 80) known.clear();
    known.set(k, await api(`threads/${thread}/step/${id}`));
  }
  const a = known.get(k);
  if (['running', 'waiting'].includes(a.state)) known.delete(k);
  return here ? { ...a, ...here, detail: a.detail, out: a.out } : a;
}
export async function body(el) {
  const box = el.querySelector('.in'),
    thread = el.closest('[data-thread]')?.dataset.thread ?? S.cur.id,
    elsewhere = thread !== S.cur.id,
    now = !elsewhere && S.cur.acts.find(x => x.id === el.dataset.act);
  let a = now;
  if (!a || a.light) {
    if (!box.firstChild) box.innerHTML = loader();
    try {
      a = await whole(el.dataset.act, thread);
    } catch (e) {
      box.innerHTML = `<p>${esc(e.message === 'Not found' ? 'This step is not kept any more.' : e.message)}</p>`;
      return;
    }
    if (!el.isConnected) return;
  }
  if (a.kind === 'helper') return void setHtml(box, helperBody(a, thread));
  setHtml(
    box,
    `<div class="cap">${esc((S.threads.get(thread)?.seats ?? S.cur.seats).find(s => s.id === a.by)?.name ?? nameOf(a.by))}, ${clock(a.at)}${a.folder ? ` in ${esc(a.folder)}` : ''}${a.auto ? ', allowed by your setting' : ''}</div>${a.why ? `<p>${esc(a.why)}</p>` : ''}${what(a)}${(a.out && a.kind !== 'file') || a.state === 'failed' ? `<pre class="out">${esc(a.out)}</pre>` : ''}${a.state === 'running' ? `<pre class="out" data-flow="${a.id}">${esc(flows.get(a.id) ?? '')}</pre>` : ''}${a.kind === 'picture' && a.file?.id ? `<button class="pic" data-do="zoom" aria-label="Open the picture"><img src="/api/threads/${thread}/files/${esc(a.file.id)}" alt="${esc(a.title)}" loading="lazy"></button>` : ''}${!elsewhere && a.kind === 'file' && a.state === 'done' && !a.undone ? `<div class="go"><button class="btn sm" data-do="actUndo" data-id="${a.id}">${ui['undo-2']}Undo this change</button></div>` : ''}${a.room && S.threads.has(a.room) ? `<div class="go"><button class="btn sm" data-do="open" data-id="${a.room}">${ui['door-open']}Go to the room</button></div>` : ''}${!elsewhere && a.state === 'running' ? `<div class="go"><button class="btn sm" data-do="actStop" data-id="${a.id}">Stop it</button></div>` : ''}`,
  );
}
export function refresh(a) {
  for (const el of document.querySelectorAll(`[data-act="${a.id}"]`)) {
    const next = line({ ...a, c: a.c ?? el._c, brief: el._brief }, { who: !el.closest('.did, .trace') });
    if (el.open) {
      next.open = true;
      body(next);
    }
    el.replaceWith(next);
  }
}
export function flow(id, out) {
  if (helperFlow(id, out)) return;
  flows.set(id, out);
  for (const p of document.querySelectorAll(`[data-flow="${id}"]`)) {
    p.textContent = out;
    p.scrollTop = p.scrollHeight;
  }
}

/* ---------- in the conversation: what they did among each other, where it happened. The steps of their work are in trace.js ---------- */
const FEW = 3;
const key = a => (a.went ? `${a.after}-to-${a.room}` : `${a.after}-${a.by}`);
export function group(list) {
  if (list[0].went) {
    const el = node(`<div class="did light went" data-g="${esc(key(list[0]))}"></div>`);
    el.append(...list.map(a => moved(a)));
    return el;
  }
  const by = list[0].by,
    el = node(
      `<div class="did${list.every(social) ? ' light' : ''}" data-g="${list[0].after}-${esc(by)}"><span class="who" style="--c:${colorOf(by)}">${seat(by) ? mark(seat(by)) : ''}</span><div class="grow"></div></div>`,
    ),
    box = el.lastElementChild,
    hide = list.length > FEW + 1 && !opened.has(el.dataset.g) ? list.length - FEW : 0;
  if (hide)
    box.append(
      node(
        `<button class="more" data-do="actMore" data-g="${el.dataset.g}">${hide} earlier ${hide === 1 ? 'step' : 'steps'}</button>`,
      ),
    );
  for (const a of list.slice(hide)) box.append(line(a, { who: false }));
  return el;
}
const opened = new Set();
export const groupsAfter = n => {
  const m = new Map();
  for (const a of S.cur.acts)
    if (a.after === n && a.state !== 'waiting' && social(a)) m.set(key(a), [...(m.get(key(a)) ?? []), a]);
  return [...m.values()].map(group);
};
export function showInFeed(a) {
  // returns the group to place, or null when it was updated where it stands
  if (!social(a)) {
    refresh(a);
    return null;
  }
  if (a.state === 'waiting') return null;
  const g = key(a),
    old = document.querySelector(`#list [data-g="${CSS.escape(g)}"].did`),
    one = old?.querySelector(`[data-act="${a.id}"]`);
  if (one) {
    refresh(a);
    return null;
  }
  const next = group(S.cur.acts.filter(x => key(x) === g && x.state !== 'waiting' && social(x)));
  if (old) {
    old.replaceWith(next);
    return null;
  }
  return next;
}

/* ---------- above the composer: what needs a yes or no ---------- */
let shown = null;
export function drawNeeds() {
  const l = waitingActs(),
    box = $('needs'),
    a = l.find(x => x.id === shown) ?? l[0];
  box.hidden = !a;
  if (!a) {
    shown = null;
    return setHtml(box, '');
  }
  shown = a.id;
  const s = seat(a.by),
    [icon, does, , always] = KINDS[a.kind];
  setHtml(
    box,
    `<div class="ask-head">${s ? face(s, 'tiny') : ''}<b class="grow cut">${esc(nameOf(a.by))} wants to ${a.kind === 'file' && a.fresh ? 'create a file' : does}</b>${l.length > 1 ? `<button class="pager" data-do="actNext" data-tip="See the next one">${l.indexOf(a) + 1} of ${l.length}${ui['chevron-right']}</button>` : ''}</div>${a.why ? `<p class="why">${esc(a.why)}</p>` : ''}
  <div class="ask-what"><div class="where">${ui[icon]}<span class="cut">${esc(a.kind === 'run' ? tail(a.folder) : a.kind === 'file' ? tail(a.path) : a.kind === 'tool' ? a.title : a.kind === 'person' ? `Into ${a.folder}` : a.kind === 'browser' ? a.site || 'BrowserOS neo' : a.detail.split(' ')[0].replaceAll('_', ' '))}</span></div>${what(a)}</div>${a.warn.length ? `<div class="warn">${ui['circle-alert']}<span>${esc(a.warn.join('. '))}.</span></div>` : ''}
  <div class="ends"><button class="btn main" data-do="actAllow" data-id="${a.id}">Allow</button>${a.warn.length || a.kind === 'person' ? '' : `<button class="btn" data-do="actAlways" data-id="${a.id}" data-tip="${a.kind === 'file' ? 'You can undo each change' : 'Anything risky still asks'}">${a.kind === 'file' ? `Always in ${esc(a.folder.split('/').pop() || a.folder)}` : `Always allow ${always} here`}</button>`}<span class="grow"></span><button class="btn plain" data-do="actDeny" data-id="${a.id}">No</button></div>`,
  );
}
const answer = (b, how) => {
  b.closest('#needs')
    ?.querySelectorAll('button')
    .forEach(x => {
      x.disabled = true;
    });
  act('act', { id: b.dataset.id, do: how }).then(() => {
    $('needs')._html = null;
    drawNeeds();
  });
};
export const ACTS = {
  actAllow: b => answer(b, 'allow'),
  actAlways: b => answer(b, 'always'),
  actDeny: b => answer(b, 'deny'),
  actStop: b => act('act', { id: b.dataset.id, do: 'stop' }),
  actUndo: b => {
    b.disabled = true;
    act('act', { id: b.dataset.id, do: 'undo' });
  },
  actNext: () => {
    const l = waitingActs(),
      i = l.findIndex(x => x.id === shown);
    shown = l[(i + 1) % l.length]?.id;
    drawNeeds();
  },
  actMore: b => {
    opened.add(b.dataset.g);
    const d = b.closest('.did'),
      [n] = d.dataset.g.split('-');
    d.replaceWith(...groupsAfter(+n).filter(g => g.dataset.g === d.dataset.g));
  },
  trustOff: b =>
    act('trust', { kind: b.dataset.k, on: false, folder: b.dataset.f }).then(() => note('They will ask again')),
};
