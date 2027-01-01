// The room panel: what to act on, a map, the people, what they did on this Mac, the canvas and a recap.
import { RECAP, again, drawRecap, onDraw, openRecap, write } from './recap.js';
import {
  loader,
  ib,
  group,
  segs,
  person,
  soulOf,
  ACCESS,
  accessOf,
  S,
  $,
  esc,
  ui,
  manFace,
  setHtml,
  store,
  api,
  act,
  note,
  oncePerFrame,
  menu,
  face,
  seat,
  nameOf,
  modelName,
  byNumber,
  ago,
  busyState,
  list,
  EFFORT,
  show,
  shut,
} from './core.js';
import { doing } from './chat.js';
import { patterns } from './hues.js';
import { MOST_PEOPLE, dress } from './tones.js';
import { insert, drawTools, keep } from './app.js';
import { editSeat } from './person.js';
import { line, waitingActs } from './acts.js';
import { drawPulse } from './pulse.js';
import { TASKS, addCard, drawTasks } from './tasks.js';
import { drawFiles, filesBar } from './files.js';
import { drawMap, resetMap, MAP } from './map.js';
import { drawCanvas } from './canvas.js';
import { humans, tabFor } from './guest.js';
import { drawCode, hasCode } from './code.js';
import { kept } from './board.js';
import { plansGroup } from './later.js';
import { iceLeft, iceTip } from './ice.js';
import { roleName } from './roles.js';
import { helperRows } from './helpers.js';
import { openAsks, askBlocks } from './asks.js';
import { toQuestion } from './ask.js';
export { drawMap };
export const TABS = {
  board: ['Board', 'list-checks', 1],
  map: ['Map', 'waypoints', 2],
  people: ['People', 'users', 3],
  activity: ['Activity', 'activity', 4],
  digest: ['Recap', 'notebook-text', 6],
  files: ['Files', 'folder-open', 7],
  canvas: ['Canvas', 'frame', 8],
  code: ['Code', 'git-branch', 9],
  preview: ['Preview', 'app-window', ''],
};
let current = S.pane ? '' : 'board';

/* ---------- what the user is pointing at ---------- */
export const picked = new Map();
export function pick(key, item) {
  picked.has(key) ? picked.delete(key) : picked.set(key, item);
  drawPicked();
  drawBoard();
  drawTools();
}
export function clearPicked() {
  if (picked.size) {
    picked.clear();
    drawPicked();
    drawBoard();
    drawTools();
  }
}
// With several threads open the board is beside the panes and the composer inside one of them: what is picked shows in both.
export function takePicks(l) {
  picked.clear();
  for (const [k, v] of l) picked.set(k, v);
  drawPicked(true);
  drawBoard();
  drawTools();
}
const share = () => (S.pane ? parent.room.deck.picks(window.frameElement, [...picked]) : S.deck?.give([...picked]));
export function drawPicked(quiet) {
  if (!quiet) share();
  setHtml(
    $('about'),
    [...picked]
      .map(
        ([k, a]) =>
          `<span class="pin">${ui[a.kind === 'idea' ? 'lightbulb' : a.kind === 'question' ? 'circle-question-mark' : 'quote']}<span class="cut">${esc(a.text)}</span><button type="button" data-do="unpick" data-key="${esc(k)}" aria-label="Remove">${ui.x}</button></span>`,
      )
      .join(''),
  );
  $('about').hidden = !picked.size;
}

/* ---------- board: what waits for you, who is on what, what is settled, and the few things worth coming back to ---------- */
const PAGE = 16;
// Loaded when somebody looks at it.
let askedPage = null;
const asked = async () => (askedPage ??= await import('./asked.js'));
let view = 'now',
  limit = PAGE,
  last = null;
export const resetPanel = () => {
  limit = PAGE;
  view = 'now';
  last = null;
  picked.clear();
  resetMap();
  drawPicked(true);
};
const shown = () => {
  const all = [...S.cur.board].reverse();
  if (view === 'done') return all.filter(i => i.done);
  const k = kept(S.cur.board, S.cur.reactions);
  return [...(view === 'aside' ? k.aside : k.open)].reverse();
};
function boardRow(i) {
  const on = picked.has(i.id),
    s = seat(i.by),
    src = byNumber(i.n),
    settled = i.kind === 'decided';
  return `<div class="item${on ? ' on' : ''}${i.done ? ' done' : ''}" ${i.n ? `data-do="goto" data-n="${i.n}"` : `data-do="pickItem" data-id="${esc(i.id)}"`} role="button" tabindex="0">${settled ? `<span class="lead">${ui.check}</span>` : `<button class="lead" data-do="pickItem" data-id="${esc(i.id)}" role="checkbox" aria-checked="${on}" aria-label="Select" data-tip="Select it to answer or discuss">${s ? face(s, 'small') : ['user', 'guest'].includes(i.by) ? manFace(i.by) : `<span class="who">${ui['sticky-note']}</span>`}<span class="tickbox">${on ? ui.check : ''}</span></button>`}<div class="grow"><div class="words">${esc(i.text)}</div><div class="meta">${i.kind === 'question' ? '<span>Question</span>' : ''}<span class="cut">${esc(nameOf(i.by))}</span>${i.at || src ? `<span>${ago(i.at ?? src.at)}</span>` : ''}</div></div><div class="quick">${i.done ? ib('undo-2', 'Put back', `data-do="reopen" data-id="${esc(i.id)}"`) : `${settled ? ib('messages-square', 'Bring it up again', `data-do="pickItem" data-id="${esc(i.id)}"`) : ib('messages-square', i.kind === 'question' ? 'Get answers' : 'Discuss', `data-do="one" data-id="${esc(i.id)}"`)}${ib('circle-check', 'Done with it', `data-do="finish" data-id="${esc(i.id)}"`)}`}</div></div>`;
}
// How the project stands, in one line: what was shown to work, what is being changed, what broke. It answers "how far are they" without asking anyone.
export function stands(c = S.cur) {
  const b = c?.build,
    jobs = c?.jobs ?? [];
  if (!b || S.guest || c.dm) return null;
  const off = b.broken.length,
    n = b.works.length,
    on = jobs.filter(j => ['doing', 'check'].includes(j.state)).length,
    wait = jobs.filter(j => j.state === 'open').length;
  return {
    bad: off > 0 || !!b.stuck,
    busy: b.trying || on > 0,
    head: off
      ? off === 1
        ? `Broken: ${b.broken[0].title}`
        : `${off} things are broken`
      : b.stuck
        ? 'Your open version could not be updated'
        : n
          ? `${n} ${n === 1 ? 'thing works' : 'things work'}`
          : 'Nothing finished yet',
    brief: [
      off ? `${off} broken` : b.stuck ? 'Not updated' : `${n} ${n === 1 ? 'works' : 'work'}`,
      on && `${on} in progress`,
    ]
      .filter(Boolean)
      .join(', '),
    rest: [
      off && n && `${n} still work`,
      on && `${on} in progress`,
      wait && `${wait} waiting`,
      b.trying
        ? 'being tried now'
        : b.shown && `updated ${ago(b.shown.at) === 'now' ? 'just now' : `${ago(b.shown.at)} ago`}`,
    ]
      .filter(Boolean)
      .join(', '),
  };
}
function standsRow() {
  const s = stands();
  if (!s) return '';
  const b = S.cur.build,
    who = p => person(p.who),
    one = (p, bad) =>
      `<div class="proof${bad ? ' bad' : ''}"><span class="lamp">${ui[bad ? 'circle-alert' : 'check']}</span><span class="grow"><span>${esc(p.title)}</span>${bad && p.since ? `<small>Since ${esc(p.since)}</small>` : ''}</span>${who(p) ? face(who(p), 'small') : ''}</div>`,
    rows =
      b.broken.map(p => one(p, true)).join('') +
      b.works
        .toReversed()
        .map(p => one(p))
        .join('');
  return `<section class="group"><div class="list"><details class="job stands ${s.bad ? 'broken' : 'done'}" data-job="stands"${rows || b.stuck ? '' : ' data-flat'}><summary><span class="lamp">${s.bad ? ui['circle-alert'] : b.trying ? '<i></i>' : ui['circle-check']}</span><span class="grow"><b>${esc(s.head)}</b><small class="cut">${esc(s.rest || 'Every change is tried before it comes in')}</small></span>${b.url ? `<a class="btn" href="${esc(b.url)}" target="_blank" rel="noopener noreferrer">Open</a>` : ''}</summary>${rows || b.stuck ? `<div class="in">${b.stuck ? `<h4>What went wrong</h4><p>${esc(b.stuck)}</p>` : ''}${rows}</div>` : ''}</details></div></section>`;
}
// How the work goes sits on top of Activity. Many things can change in one moment; it is drawn once for all of them.
const drawPace = oncePerFrame(() =>
  drawPulse(!document.body.classList.contains('noroom') && current === 'activity' ? $('actPulse') : null),
);
export function drawBoard() {
  drawPace();
  drawDigest();
  if (!S.cur || current !== 'board') {
    $('doing').hidden = true;
    return;
  }
  const c = S.cur,
    k = kept(c.board, c.reactions),
    work = drawTasks(view === 'now'),
    finished = c.board.filter(i => i.done),
    l = shown();
  const views = [
    ['now', 'Now'],
    ...(((c.jobs?.length || c.messages.some(m => m.brought)) && !c.dm && !S.guest) || view === 'asked'
      ? [['asked', 'Asked for']]
      : []),
    ...(k.aside.length || view === 'aside' ? [['aside', 'Set aside', k.aside.length]] : []),
    ...(finished.length || view === 'done' ? [['done', 'Settled', finished.length]] : []),
  ];
  setHtml(
    $('paneBar'),
    `${views.length > 1 ? segs('boardView', view, views) : `<span class="label">${work ? "Everyone's work" : ''}</span>`}<span class="grow"></span>${ib('plus', 'Add to the board', 'data-do="boardAdd" aria-haspopup="menu"')}`,
  );
  const box = $('board'),
    top = box.scrollTop,
    opened = new Set([...box.querySelectorAll('details[open]')].map(d => d.dataset.job)),
    asks = c.dm ? [] : openAsks(c.messages, c.skipped).toReversed(),
    wait = waitingActs(),
    rows = a => a.slice(0, limit).map(boardRow).join(''),
    more =
      l.length > limit
        ? `<button class="morebtn" data-do="boardMore">Show ${Math.min(PAGE, l.length - limit)} more</button>`
        : '';
  let h,
    first = '';
  if (view === 'asked') {
    $('doing').hidden = true;
    setHtml($('boardTop'), '');
    if (askedPage) askedPage.drawAsked($('boardList'));
    else {
      setHtml($('boardList'), loader('Going through what you asked for'));
      asked().then(drawBoard, e => note(e.message));
    }
    return;
  }
  if (view === 'done') h = group('', rows(l)) + more;
  else if (view === 'aside')
    h =
      (l.length ? '<p class="hint left">Nobody picked these up. They are kept here in case you want one.</p>' : '') +
      group('', rows(l)) +
      more;
  else {
    first =
      standsRow() +
      group(
        'Waiting for you',
        wait
          .map(
            a =>
              `<button class="ask-row" data-do="needsLook">${seat(a.by) ? face(seat(a.by), 'small') : ''}<span class="grow"><b>${esc(a.why || a.title)}</b><small>${esc(nameOf(a.by))} needs your yes or no</small></span></button>`,
          )
          .join('') +
          asks
            .slice(0, 4)
            .map(
              m =>
                `<button class="ask-row" data-do="askLook" data-n="${m.n}">${face(m, 'small')}<span class="grow"><b>${esc(askBlocks(m.text)[0]?.[0]?.q ?? 'A question')}</b><small>${esc(nameOf(m.from))}</small></span></button>`,
            )
            .join('') +
          (asks.length > 4
            ? `<button class="ask-row more" data-do="askLook" data-n="${asks[4].n}">${asks.length - 4} more</button>`
            : ''),
        { n: wait.length + asks.length },
      );
    h =
      plansGroup() +
      group('Decided', k.decided.toReversed().slice(0, 8).map(boardRow).join(''), { n: k.decided.length }) +
      group('Worth coming back to', rows(l), { n: l.length }) +
      more;
  }
  setHtml($('boardTop'), first);
  setHtml(
    $('boardList'),
    h ||
      ((first || work) && ' ') ||
      `<div class="empty">${ui[view === 'done' ? 'circle-check' : 'list-checks']}<b>${view === 'done' ? 'Nothing finished yet' : view === 'aside' ? 'Nothing set aside' : 'Nothing to act on'}</b><p>${view === 'now' ? 'Work, decisions and the ideas someone else picked up show up here. Select words in any message to keep them.' : 'What you finish waits here in case you want it back.'}</p></div>`,
  );
  for (const d of box.querySelectorAll('details')) if (opened.has(d.dataset.job)) d.open = true;
  box.scrollTop = top;
  const ids = [...picked.keys()].filter(k => c.board.some(i => i.id === k)),
    ask = ids.length && ids.every(k => picked.get(k).kind === 'question');
  $('doing').hidden = !ids.length;
  if (ids.length)
    setHtml(
      $('doing'),
      `<span class="count">${ids.length}</span><button class="btn main" data-do="quick" data-q="${ask ? 'answer' : 'think'}">${ask ? 'Get answers' : 'Discuss'}</button>${ib('hammer', 'Build on', 'data-do="quick" data-q="build"')}${ib('swords', 'Push back', 'data-do="quick" data-q="push"')}${ib('circle-check', 'Done', 'data-do="finishPicked"')}<span class="split"></span>${ib('x', 'Clear selection', 'data-do="unpickAll"')}`,
    );
}
export const showBoard = () => {
  view = 'now';
  drawBoard();
};
const QUICK = {
  answer: ['Answer this.', 'Answer these.'],
  think: ['What do you all make of this?', 'What do you all make of these, together?'],
  build: ['Take this further. What would make it real?', 'Take these further, and connect them if you can.'],
  push: ['Push back on this. Where does it break?', 'Push back on these. Which one breaks first, and why?'],
};
const about = i => ({ kind: i.kind === 'decided' ? 'idea' : i.kind, text: i.text, by: i.by, n: i.n, id: i.id }),
  item = id => S.cur.board.find(i => i.id === id);
const say = (q, items) => {
  act('say', { text: QUICK[q][items.length > 1 ? 1 : 0], about: items });
};

/* ---------- people ---------- */
const STATE = { thinking: 'Thinking', reading: 'Reading', writing: 'Writing', error: 'Problem' };
const big = n => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.0', '')}M` : `${Math.round(n / 1000)}K`);
const loadOf = v => {
  if (!v?.load) return '';
  const p = Math.min(100, Math.round((v.load.used / v.load.size) * 100));
  return `<span class="load${p > 80 ? ' full' : ''}" data-tip="${big(v.load.used)} of ${big(v.load.size)} in mind. When it fills up, they sum it up themselves"><i><i style="width:${Math.max(2, p)}%"></i></i>${p}% of their memory</span>`;
};
export function drawPeople() {
  if (current !== 'people' || !S.cur) return;
  const same =
    JSON.stringify(S.cur.seats.map(({ muted, away, ice, about, notes, known, soul, mark, image, ...s }) => s)) ===
    JSON.stringify(S.settings.lineup);
  setHtml(
    $('paneBar'),
    `<span class="label">${S.cur.seats.length} in the room</span><span class="grow"></span>${same ? '' : ib('star', 'Use these people for new threads', 'data-do="saveLineup"')}${S.cur.seats.filter(s => !s.muted).length > 1 ? ib('snowflake', 'Put people on ice', 'data-do="chill"') : ''}${S.cur.seats.length > 1 ? ib('palette', 'Colours for everyone', 'data-do="dress"') : ''}${ib('user-plus', 'Add someone', 'data-do="addSeat"')}`,
  );
  const row = s => {
    const v = S.cur.live.find(x => x.id === s.id),
      doing = S.cur.acts?.find(a => a.by === s.id && (a.state === 'waiting' || a.state === 'running'));
    return `<div class="person${s.ice ? ' cold' : s.muted ? ' muted' : ''}" data-do="editSeat" data-id="${esc(s.id)}" role="button" tabindex="0">${face(s, busyState(v) ? 'live' : '')}<div class="grow"><b class="cut">${esc(s.name)}</b><small class="cut">${esc([modelName(s.provider, s.model), EFFORT[s.effort], s.fast && 'Fast'].filter(Boolean).join(', '))}</small>${loadOf(v)}${s.role || s.part ? `<small class="cut role" data-tip="${esc(s.role || `${s.part} (their own choice)`)}">${esc(roleName(s.role || s.part))}</small>` : ''}${s.about ? `<p class="about">${esc(s.about)}</p>` : ''}${s.known?.length ? `<small class="cut role">Was ${esc(s.known.join(', '))}</small>` : ''}</div><span class="st"${s.ice ? ` data-tip="${esc(iceTip(s))}"` : ''}>${s.ice ? (busyState(v) ? 'Finishing the step' : esc(iceLeft(s))) : doing?.state === 'waiting' ? 'Waiting for you' : doing ? 'Working' : s.muted ? 'Muted' : (STATE[v?.state] ?? '')}</span><div class="quick">${S.cur.dm ? '' : ib('message-circle', 'Message privately', `data-do="dm" data-soul="${esc(soulOf(S.cur, s))}"`)}${ib('at-sign', 'Ask', `data-do="askSeat" data-id="${esc(s.id)}"`)}${s.ice ? ib('clock', 'Change until when', `data-do="ice" data-id="${esc(s.id)}"`) + ib('sun', 'Bring back', `data-do="thaw" data-id="${esc(s.id)}"`) : ib(s.muted ? 'volume-2' : 'volume-x', s.muted ? 'Unmute' : 'Mute', `data-do="mute" data-id="${esc(s.id)}"`) + (s.muted ? '' : ib('snowflake', 'Put on ice', `data-do="ice" data-id="${esc(s.id)}"`))}${ib('sliders-horizontal', 'Change model', `data-do="editSeat" data-id="${esc(s.id)}"`)}</div></div>${helperRows(s.id)}`;
  };
  // The same picture from every room: all the rooms with the main one first, who is in this one, and where everyone else is.
  const here = S.cur.seats.filter(s => !s.muted && !s.away),
    quiet = S.cur.seats.filter(s => s.muted),
    iced = quiet.filter(s => s.ice),
    top = S.cur.room ? S.threads.get(S.cur.room.from) : S.cur,
    soul = (t, s) => s.soul ?? `${t.id.slice(0, 8)}-${s.id}`,
    all = top
      ? [top, ...[...S.threads.values()].filter(t => t.room?.from === top.id && !t.archived && !t.room.pair)].map(t =>
          t.id === S.cur.id ? S.cur : t,
        )
      : [S.cur],
    many = all.length > 1;
  const rooms = all
    .map(t => {
      const on = t.id === S.cur.id,
        by = t.room && t.seats.find(s => s.soul === t.room.by),
        inside = t.seats.filter(s => !s.away && !s.muted);
      return `<div class="person place${on ? ' on' : ''}" ${on ? 'aria-current="true"' : `data-do="open" data-id="${t.id}" role="button" tabindex="0"`}><span class="door">${ui[t.room ? 'door-open' : 'message-circle']}</span><div class="grow"><b class="cut">${esc(t.title)}</b><small class="cut">${t.room ? `${by ? `${esc(by.name)} runs it. ` : ''}${esc(t.room.purpose)}` : 'The main room'}</small><span class="inside">${inside.map(s => face(s, 'small')).join('')}</span></div><span class="st">${on ? 'You are here' : t.asks ? 'Waiting for you' : t.busy ? 'Talking' : ''}</span></div>`;
    })
    .join('');
  const listening = new Set(here.map(s => soul(S.cur, s))),
    others = new Map(),
    pairs = [...S.threads.values()]
      .filter(t => top && t.room?.pair && t.room.from === top.id && !t.archived && t.count)
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 5);
  for (const t of all)
    for (const s of t.seats) {
      const id = soul(t, s);
      if (listening.has(id) || quiet.some(q => soul(S.cur, q) === id)) continue;
      const o = others.get(id) ?? { s, in: [] };
      if (!s.away && !s.muted) o.in.push(t);
      others.set(id, o);
    }
  const far = [...others]
    .map(([id, { s, in: at }]) => {
      const mine = S.cur.seats.find(x => soul(S.cur, x) === id),
        to = at[0];
      return `<div class="person" ${to ? `data-do="open" data-id="${to.id}" role="button" tabindex="0"` : ''}>${face(s)}<div class="grow"><b class="cut">${esc(s.name)}</b><small class="cut">${esc(modelName(s.provider, s.model))}</small>${s.about ? `<p class="about">${esc(s.about)}</p>` : ''}</div><span class="st cut">${at.length ? `In ${esc(list(at.map(t => t.title)))}` : 'Not listening'}</span>${mine?.away ? `<div class="quick">${ib('undo-2', 'Bring back here', `data-do="bringBack" data-id="${esc(mine.id)}"`)}</div>` : ''}</div>`;
    })
    .join('');
  setHtml(
    $('people'),
    (many ? group('Rooms', rooms, { n: all.length }) : '') +
      humans() +
      group(many ? 'In this room' : 'Listening', here.map(row).join(''), { n: here.length }) +
      group('On ice', iced.map(row).join(''), { n: iced.length }) +
      group('Elsewhere', far, { n: others.size }) +
      group(
        'Just the two of them',
        pairs
          .map(
            t =>
              `<div class="nook" data-do="open" data-id="${t.id}" role="button" tabindex="0"><div class="grow"><b class="cut">${esc(list(t.seats.map(s => s.name)))}</b><small class="cut">${t.count} ${t.count === 1 ? 'message' : 'messages'}, ${ago(t.at)}</small></div>${t.busy ? '<span class="spin"></span>' : ''}<span class="pairfaces">${t.seats.map(s => face(s, 'small')).join('')}</span></div>`,
          )
          .join(''),
      ) +
      group(
        'Muted',
        quiet
          .filter(s => !s.ice)
          .map(row)
          .join(''),
        { n: quiet.filter(s => !s.ice).length },
      ),
  );
}

/* ---------- activity: what they are doing, what they did, and what you let them do ---------- */
let days = 30,
  drawnFor = null,
  lines = new WeakMap(); // a line that did not change stays the same element, so it also stays open
const lineOf = a => {
  if (drawnFor !== S.cur.seats) {
    drawnFor = S.cur.seats;
    lines = new WeakMap();
  }
  let el = lines.get(a);
  if (!el) {
    el = line(a);
    lines.set(a, el);
  }
  return el;
};
export function drawActivity() {
  drawPace();
  drawDigest();
  const wait = waitingActs().length;
  setHtml($('tabs').querySelector('[data-v=activity] .badge'), wait ? String(wait) : '');
  if (current !== 'activity' || !S.cur) return;
  const c = S.cur,
    pane = $('activity'),
    box = $('actList'),
    top = pane.scrollTop,
    v = c.trust ?? {},
    may = [
      ...['run', 'browser', 'mac', 'device']
        .filter(k => v[k])
        .map(k => [
          k,
          '',
          {
            run: 'Run commands',
            browser: 'Use your browser',
            mac: 'Use your Mac apps',
            device: 'Use your simulators and phones',
          }[k],
        ]),
      ...(v.file ?? []).map(f => ['file', f, `Change files in ${f}`]),
      ...(v.tool ?? []).map(f => [
        'tool',
        f,
        `Use ${f
          .split('/')
          .map(x =>
            x
              .replace(/^(claude[_.]ai[_ ]|plugin[_:])/i, '')
              .replace(/[_-]+/g, ' ')
              .trim(),
          )
          .join(': ')}`,
      ]),
    ];
  setHtml(
    $('paneBar'),
    `<span class="label">${ACCESS[accessOf(c)][1]}</span><span class="grow"></span><button class="pick" data-is="${accessOf(c)}" data-do="access">${ui[ACCESS[accessOf(c)][2]]}${ACCESS[accessOf(c)][0]}${ui['chevron-down']}</button>${S.guest || c.dm ? '' : ib('gauge', 'Usage of this thread', 'data-do="usageHere"')}`,
  );
  const put = (title, list, n) => {
      const g = document.createElement('div');
      g.innerHTML = group(title, ' ', { n });
      const l = g.querySelector('.list');
      l.replaceChildren(...list.map(lineOf));
      return g.firstElementChild;
    },
    open = new Set([...box.querySelectorAll('details[open]')].map(d => d.dataset.act));
  const acts = c.acts.toReversed(),
    live = acts.filter(a => a.state === 'waiting'),
    old = acts.filter(a => a.state !== 'waiting'),
    looks = c.messages
      .slice(-400)
      .filter(m => m.opened?.length)
      .reverse()
      .slice(0, 12);
  const key = JSON.stringify([
    may,
    live,
    old.slice(0, days).map(a => [a.id, a.state, a.undone, a.queued, a.began]),
    looks.map(m => m.n),
  ]);
  if (box._key === key) return;
  box._key = key;
  box._html = null;
  const kids = [],
    add = h => {
      const t = document.createElement('div');
      t.innerHTML = h;
      kids.push(...t.children);
    };
  if (live.length) kids.push(put('Needs your answer', live, live.length));
  add(
    group(
      'Allowed without asking',
      may
        .map(
          ([k, f, l]) =>
            `<div class="may"><span class="cut grow">${esc(l)}</span><button class="btn sm" data-do="trustOff" data-k="${k}" data-f="${esc(f)}">Ask again</button></div>`,
        )
        .join(''),
    ),
  );
  if (old.length) kids.push(put('What they did', old.slice(0, days), old.length));
  if (old.length > days) add(`<button class="morebtn" data-do="actsMore">Show more</button>`);
  add(
    group(
      'What they opened',
      looks
        .map(
          m =>
            `<button class="look" data-do="goto" data-n="${m.n}">${face(m, 'small')}<span class="cut grow">${esc(m.opened.map(o => doing(o).did).join(', '))}</span><span class="num">#${m.n}</span></button>`,
        )
        .join(''),
    ),
  );
  if (!kids.length)
    add(
      `<div class="empty">${ui.activity}<b>Nothing yet</b><p>When someone wants to run a command, change a file or use your browser or apps, it asks you first. Everything they do is kept here.</p></div>`,
    );
  box.replaceChildren(...kids);
  for (const d of box.querySelectorAll('details')) if (open.has(d.dataset.act)) d.open = true;
  pane.scrollTop = top;
}

/* ---------- recap ---------- */
// Everything that can change it draws it again, and the page is only touched once per frame.
onDraw(() => {
  if (current === 'digest' && S.cur && !S.pane) drawRecap(ib);
});
export const drawDigest = () => {
  if (current === 'digest' && S.cur) again();
};
export function tab(name) {
  name = tabFor(name);
  if (S.cur && !hasCode() && ['code', 'preview'].includes(name)) name = 'board';
  else store.tab = name;
  current = name;
  for (const t of Object.keys(TABS)) {
    $(t).hidden = t !== name;
    $('tabs')
      .querySelector(`[data-v="${t}"]`)
      .setAttribute('aria-selected', t === name);
  }
  drawRoom();
  if (name === 'digest' && S.cur && !S.side) openRecap();
}
export const drawRoom = () => {
  if (S.pane) return;
  const code = hasCode();
  $('tabs').classList.toggle('many', code);
  for (const t of ['code', 'preview']) $('tabs').querySelector(`[data-v="${t}"]`).hidden = !code;
  if (S.cur && !S.side) {
    const want = store.tab;
    if (!code && ['code', 'preview'].includes(current)) return tab('board');
    if (code && current !== want && ['code', 'preview'].includes(want)) return tab(want);
  }
  drawCode(current);
  drawBoard();
  if (S.cur && current === 'files') filesBar(ib, segs);
  drawFiles(current === 'files');
  drawMap();
  drawPeople();
  drawActivity();
  drawCanvas();
  drawDigest();
};
const patchSeat = (id, p) => act('', { seats: S.cur.seats.map(s => (s.id === id ? { ...s, ...p } : s)) }),
  nudgeUp = () => {
    const n = $('needs');
    if (n.hidden) return;
    n.animate?.([{ transform: 'none' }, { transform: 'translateY(-4px)' }, { transform: 'none' }], {
      duration: 260,
      easing: 'ease-out',
    });
    n.querySelector('.btn.main')?.focus();
  };
export const PANEL = {
  ...MAP,
  tab: b => tab(b.dataset.v),
  boardMore: () => {
    limit += PAGE;
    drawBoard();
  },
  unpick: b => pick(b.dataset.key),
  unpickAll: clearPicked,
  needsLook: nudgeUp,
  askLook: b => toQuestion(+b.dataset.n),
  ...Object.fromEntries(
    ['askedOnly', 'askedMore', 'askedChange', 'askedBack', 'askedMake'].map(k => [k, b => askedPage?.ASKED[k](b)]),
  ),
  boardView: b => {
    view = b.dataset.v;
    limit = PAGE;
    drawBoard();
    $('board').scrollTop = 0;
  },
  actsMore: () => {
    days += 40;
    drawActivity();
  },
  pickItem: (b, e) => {
    const l = shown(),
      i = item(b.dataset.id);
    if (!i) return;
    if (e?.shiftKey && last) {
      const [x, y] = [l.findIndex(q => q.id === last), l.findIndex(q => q.id === i.id)].sort((p, q) => p - q);
      if (x >= 0) for (const q of l.slice(x, y + 1)) picked.set(q.id, about(q));
      getSelection().removeAllRanges();
      drawPicked();
      drawBoard();
      drawTools();
    } else pick(i.id, about(i));
    last = i.id;
  },
  one: b => {
    const i = item(b.dataset.id);
    say(i.kind === 'question' ? 'answer' : 'think', [about(i)]);
  },
  quick: b => {
    const l = [...picked.values()];
    clearPicked();
    say(b.dataset.q, l);
  },
  boardAdd: b =>
    S.guest || S.cur.dm
      ? keep(b)
      : menu(
          b,
          [
            {
              label: 'Work for somebody',
              sub: 'A card they pick up by themselves',
              icon: ui['list-checks'],
              run: () => {
                view = 'now';
                drawBoard();
                addCard();
              },
            },
            { label: 'An idea or a question', sub: 'Kept here for later', icon: ui.lightbulb, run: () => keep(b) },
          ],
          { end: true },
        ),
  finish: b => {
    picked.delete(b.dataset.id);
    drawPicked();
    act('done', { ids: [b.dataset.id] });
  },
  reopen: b => act('done', { ids: [b.dataset.id], done: false }),
  finishPicked: () => {
    const ids = [...picked.keys()];
    clearPicked();
    act('done', { ids });
  },
  bringBack: b => act('back', { seat: b.dataset.id }),
  askSeat: b => insert(`@${nameOf(b.dataset.id)} `),
  mute: b => {
    const s = seat(b.dataset.id);
    patchSeat(s.id, { muted: !s.muted });
    note(s.muted ? `${s.name} is listening again` : `${s.name} stays quiet unless you @ them`);
  },
  ...TASKS,
  ...RECAP,
  digest: () => {
    document.body.classList.remove('noroom');
    if (current !== 'digest') tab('digest');
    return write();
  },
  rcNext: b => insert(b.dataset.text),
  rcCode: () => tab(hasCode() ? 'code' : 'activity'),
  saveLineup: () =>
    api('settings', { seats: S.cur.seats }).then(
      () => note('New threads will start with these people'),
      e => note(e.message),
    ),
  addSeat: b =>
    S.cur.seats.length >= MOST_PEOPLE ? note(`${MOST_PEOPLE} is the most that fit in a room.`) : editSeat(b),
  dress: b => {
    const pop = show(b, `<h4>Colours for everyone</h4>${patterns(S.cur.seats)}`, {
      cls: 'dresser',
      end: true,
    });
    pop?.addEventListener('click', async e => {
      const name = e.target.closest('[data-pattern]')?.dataset.pattern,
        id = S.cur.id;
      if (!name) return;
      shut();
      try {
        await api(`threads/${id}`, { seats: dress(S.cur.seats, name) });
        await open(id, true);
      } catch (err) {
        note(err.message);
      }
    });
  },
  editSeat: b => editSeat(b.closest('.person') ?? b, b.dataset.id),
};
