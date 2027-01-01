// The page itself: starts everything, opens threads, keeps the list, the header and the message box, and hears what happens
// on the server. Each part of the window has a file of its own; what they share is in core.js.
import './pics.js';
import { drawGuest, enter, gone, invite, JOINS, may, sureWith } from './guest.js';
import {
  loader,
  whileSeen,
  askFile,
  PC,
  soulOf,
  groupOf,
  cmdKey,
  ACCESS,
  accessOf,
  accessPatch,
  link,
  S,
  $,
  ui,
  mark,
  store,
  esc,
  node,
  setHtml,
  atFrame,
  api,
  act,
  note,
  native,
  menu,
  show,
  shut,
  popFor,
  fillIcons,
  face,
  look,
  nameOf,
  mine,
  byNumber,
  plain,
  ago,
  list,
  busy,
  busyState,
  MODES,
  DEPTHS,
  depthName,
  modelName,
  seat,
} from './core.js';
import {
  worked,
  stand,
  drawAll,
  drawLive,
  place,
  placeAct,
  hello,
  unfold,
  go,
  latest,
  scroll,
  onFar,
  hidePeek,
  updateExtras,
  visualAction,
  REACT,
  sites,
} from './chat.js';
import {
  stands,
  showBoard,
  PANEL,
  picked,
  pick,
  clearPicked,
  drawBoard,
  drawMap,
  drawPeople,
  drawActivity,
  drawDigest,
  drawRoom,
  resetPanel,
  tab,
  TABS,
} from './panel.js';
import { mapHears } from './map.js';
import { LATER, plan } from './later.js';
import { TRACE, onTrace } from './trace.js';
import { CARD, touch, underway } from './card.js';
import { helperDone, openHelper } from './helpers.js';
import { paint } from './tones.js';
import { showCard, touchTasks } from './tasks.js';
import { TALE } from './tale.js';
import { PINS, drawPins, pinLast, pinItems } from './pins.js';
import { YOU, drawMe } from './you.js';
import { UPDATE, startUpdates } from './update.js';
import { ICE, askBack, facesMenu, iceLeft, iceTip } from './ice.js';
import { RESULTS } from './results.js';
import { SEEN, onShown } from './shown.js';
import { EASEL, easelOpen, closeEasel, sheetChanged } from './canvas.js';
import { stageKey } from './stage.js';
import { openSettings, openUsage, closeSettings, settingsOpen } from './settings.js';
import { badge, run, startComfort, tell } from './comfort.js';
import { startThread } from './prefs.js';
import { closeFind, findIn, leaveFind } from './find.js';
import { ACTS, KINDS, drawNeeds, flow, renamed } from './acts.js';
import { QUEUE, arrived, drawQueue, echo } from './queue.js';
import { LIVE_DO, CODE_CMD, canCode, findInFile, drawStudio, canWatch, liveDot } from './live.js';
import { SIDE_DO, drawSide as list_, groupItems, startSide } from './side.js';
import { RDO, closeReport, readerOpen, renewed, reportsHere } from './reports.js';
import { redrawAsks, drawQuiz, QUIZ } from './ask.js';
import { UDO, drawUsage, newlyHeld } from './usage.js';
import { palette, startPalette } from './palette.js';
import { editSeat, leave, startPerson } from './person.js';
import { startRight } from './right.js';
import { DECK_DO, PANE_CMD, beside, paneItems, restore, startDeck } from './deck.js';
import { startPane, wire } from './pane.js';
import { takePicks } from './panel.js';
import { PJDO } from './project.js';
import { FDO, filesChanged, hang, pictureEscape, warmFiles } from './files.js';
import { marksChanged } from './onpic.js';
import { CDO, codeChanged, hasCode, warmCode } from './code.js';
import { SDO, drawShell, dressShell, shellSaid } from './shell.js';
fillIcons(document);
document.addEventListener('visit', async e => {
  await open(e.detail.id);
  go(e.detail.n);
});
let renaming = null,
  token = 0;

/* ---------- sidebar and header ---------- */
const seen = t => +(store[`seen:${t.id}`] ?? (t.dm ? 0 : t.count)),
  markSeen = () => {
    if (S.cur && !document.hidden) store[`seen:${S.cur.id}`] = S.cur.messages.length;
  };
// The people of the group you are in, each with a chat only you two can see. Unread ones from other groups come along.
function direct() {
  const top = groupOf(S.cur);
  if (!top) return null;
  const group = [top, ...[...S.threads.values()].filter(t => t.room?.from === top.id && !t.archived)],
    people = new Map();
  for (const t of group) for (const s of t.seats) people.set(soulOf(t, s), people.get(soulOf(t, s)) ?? s);
  const dms = [...S.threads.values()].filter(t => t.dm && !t.archived),
    rows = [...people].map(([soul, s]) => ({ soul, s, t: dms.find(t => t.dm === soul && t.side === top.id) }));
  for (const t of dms)
    if (
      t.count &&
      !rows.some(r => r.t === t) &&
      (t.side === top.id || (seen(t) < t.count && !S.threads.get(t.side)?.archived))
    )
      rows.push({ soul: t.dm, s: t.seats[0], t });
  return {
    n: rows.length,
    all: rows.map(r => r.t).filter(Boolean),
    html: rows
      .map(({ soul, s, t }) => {
        const on = t && t.id === S.cur?.id,
          open = t && !on && S.deck?.has(t.id),
          fresh = t && !on && !open && t.last !== 'user' ? Math.max(0, t.count - seen(t)) : 0,
          i = top.seats.findIndex(x => soulOf(top, x) === soul);
        return `<div class="row thread dm${on ? ' on' : open ? ' beside' : ''}${fresh ? ' fresh' : ''}"><button class="hit" data-do="dm" data-soul="${esc(soul)}" ${t ? `data-id="${t.id}"` : ''} ${on ? 'aria-current="page"' : ''}><span class="state"><span class="face${s.image ? ' photo' : ''}" style="--c:${paint(s.color, Math.max(0, i))}">${mark(s)}</span></span><span class="cut grow">${esc(s.name)}${t && t.side !== top.id && S.threads.get(t.side) ? `<small class="of">${esc(S.threads.get(t.side).title)}</small>` : ''}</span>${s.ice ? `<span class="cold" data-tip="${esc(iceTip(s))}">${ui.snowflake}</span>` : ''}${t?.asks ? `<span class="needs" data-tip="Waiting for you">${ui['circle-question-mark']}</span>` : t?.busy ? '<span class="spin"></span>' : fresh ? `<span class="badge">${fresh}</span>` : ''}</button>${t?.count ? `<time>${ago(t.at)}</time>` : ''}</div>`;
      })
      .join(''),
  };
}
const present = t => t.seats.filter(s => !s.muted && !s.away),
  around = t => [...present(t), ...t.seats.filter(s => s.ice)];
const drawReports = () => {
  $('reportsBtn').hidden = !S.cur || !(S.cur.messages?.length || reportsHere().length);
};
const standsMark = () => {
  const s = stands();
  return s
    ? `<button class="purpose stood${s.bad ? ' bad' : ''}" data-do="tab" data-v="board" data-tip="${esc(s.head)}${s.rest ? `. ${esc(s.rest)}` : ''}">${ui[s.bad ? 'circle-alert' : 'circle-check']}<span class="cut">${esc(s.brief)}</span></button>`
    : '';
};
export function drawHead() {
  drawReports();
  if (!S.cur) return;
  if (!S.side) drawGuest();
  if (S.guest) document.title = S.cur.title;
  if (S.guest) return setHtml($('title'), `<span class="cut">${esc(S.cur.title)}</span>`);
  if (S.side) {
    const p = around(S.cur);
    document.body.classList.toggle('solo', p.length < 2);
    return setHtml(
      $('title'),
      `<span class="faces">${p.map(s => face(s, 'tiny')).join('')}</span><span class="cut">On the side with ${esc(list(p.map(s => s.name)))}</span>`,
    );
  }
  document.body.classList.toggle('direct', !!S.cur.dm && !S.deck);
  if (S.cur.dm) {
    const up = S.threads.get(S.cur.side),
      s = S.cur.seats[0];
    setHtml(
      $('title'),
      `${up ? `<button class="up cut" data-do="open" data-id="${up.id}" data-tip="Back to the group">${ui['arrow-left']}<span class="cut">${esc(up.title)}</span></button><span class="sep">${ui['chevron-right']}</span>` : ''}${face(s, 'tiny')}<span class="cut">${esc(s.name)}</span><span class="purpose cut">${ui.lock}Only you two</span>${s.ice ? `<button class="coldline" data-do="ice" data-id="${esc(s.id)}" data-tip="${esc(iceTip(s))}">${ui.snowflake}${esc(iceLeft(s))}</button>` : ''}`,
    );
  } else if (renaming !== S.cur.id) {
    const r = S.cur.room,
      up = r && S.threads.get(r.from),
      by = r && S.cur.seats.find(s => s.soul === r.by)?.name;
    setHtml(
      $('title'),
      `${up ? `<button class="up cut" data-do="open" data-id="${up.id}" data-tip="Back to the main room">${ui['arrow-left']}<span class="cut">${esc(up.title)}</span></button><span class="sep">${ui['chevron-right']}</span>` : ''}<button class="cut" data-do="rename" data-tip="Rename">${esc(S.cur.title)}</button>${r ? `<span class="purpose cut" data-tip="${esc(r.purpose)}">${by ? `${esc(by)} runs it. ` : ''}${esc(r.purpose)}</span>` : S.cur.folder ? `<button class="purpose cut" data-do="folder" data-tip="${esc(S.cur.folder)}${S.cur.own ? `, on ${esc(S.cur.own.branch)}` : ''}">${ui['folder-open']}<span class="name">${esc(S.cur.folder.split('/').pop())}</span>${S.cur.own ? `<span class="cut">${ui['git-branch']}${esc(S.cur.own.branch)}</span>` : ''}</button>` : ''}${standsMark()}`,
    );
  }
  sign();
}
// The name of the window, which other programs show even while nobody sees the page.
const sign = () => {
  document.title = S.guest ? S.cur.title : `${busy() ? '● ' : ''}${S.cur.title}`;
};
export const drawSide = () => {
  if (S.pane) return;
  if (!renaming) list_();
  S.deck?.strip();
};
function rename(id, box) {
  const t = S.threads.get(id),
    input = node('<input class="field" maxlength="80" aria-label="Thread name">');
  input.value = t.title;
  renaming = id;
  box.replaceChildren(input);
  input.focus();
  input.select();
  let over = false;
  const end = keep => {
    if (over) return;
    over = true;
    renaming = null;
    $('threads')._html = $('title')._html = null;
    const v = input.value.trim();
    if (keep && v && v !== t.title) {
      t.title = v;
      if (S.cur?.id === id) S.cur.title = v;
      api(`threads/${id}`, { title: v }).catch(e => note(e.message));
    }
    drawSide();
    drawHead();
  };
  input.onkeydown = e => {
    if (e.key === 'Enter') end(true);
    if (e.key === 'Escape') {
      e.stopPropagation();
      end(false);
    }
  };
  input.onblur = () => end(true);
}

/* ---------- composer ---------- */
// As tall as what is in it. Sizes come out as fractions when the page is zoomed, so it gets the pixel above, and a scrollbar only once it really is full.
const text = $('text'),
  grow = () => {
    text.style.height = 'auto';
    const h = text.scrollHeight,
      most = parseFloat(getComputedStyle(text).maxHeight) || 1e6;
    text.style.height = `${h + 1}px`;
    text.style.overflowY = h > most ? 'auto' : 'hidden';
  },
  soft = e => (look('busy') === 'soft' && busy()) !== !!e?.altKey,
  // What Enter does while they work is a choice; with ⌥ it is the other way, and ⌘ always lines it up (⇧⌘ where ⌘ and Enter is what sends).
  how = e =>
    (e && cmdKey(e) && (look('send') !== 'mod' || e.shiftKey)) || (look('busy') === 'queue' && !e?.altKey)
      ? 'queue'
      : look('busy') === 'queue'
        ? undefined
        : soft(e)
          ? 'soft'
          : undefined;
let wideNow = 0;
new ResizeObserver(([e]) => {
  const w = Math.round(e.contentRect.width);
  if (w !== wideNow) {
    wideNow = w;
    grow();
  }
}).observe(text);
document.addEventListener('dress', () => {
  grow();
  drawTools();
});
export const insert = s => {
  if (S.deck) return S.deck.insert(s);
  text.focus();
  text.setRangeText(s, text.selectionStart, text.selectionEnd, 'end');
  grow();
  drawTools();
};
// Why it went quiet, so a stop never looks like a fault.
const REST = {
  built: 'The work is done. Say what is next',
  wrap: 'Most of them felt it was covered',
  limit: 'They used all their replies',
  card: 'Paused for your answer',
  away: 'Paused after an hour without you',
  quiet: 'Nobody had more to add',
  alone: 'The others are in another room',
  error: 'Stopped by a problem',
};
export function drawTools() {
  const c = S.cur;
  if (!c) return;
  const on = busy() || c.busy,
    typed = !!text.value.trim() || !!picked.size || !!added().length,
    who = c.live.filter(busyState).map(v => nameOf(v.id)),
    going = on && who.length ? underway() : null;
  setHtml(
    $('mode'),
    `${ui[MODES[c.mode][2]]}<span class="long">${MODES[c.mode][0]}</span>${c.depth ? `<span class="also">${depthName(c.depth)}</span>` : ''}${ui['chevron-down']}`,
  );
  const may = accessOf(c);
  $('access').dataset.is = may;
  setHtml($('access'), `${ui[ACCESS[may][2]]}<span class="long">${ACCESS[may][0]}</span>${ui['chevron-down']}`);
  const here = around(c),
    fits = here.length > 8 ? 7 : 8;
  setHtml(
    $('faces'),
    here
      .slice(0, fits)
      .map(s => face(s, 'tiny'))
      .join('') + (here.length > fits ? `<small>+${here.length - fits}</small>` : ''),
  );
  $('stop').hidden = !on;
  $('send').hidden = on && !typed;
  $('send').disabled = !typed || added().some(f => f.busy);
  text.placeholder = picked.size
    ? 'Say something about it, or just send'
    : c.dm
      ? c.seats[0].ice
        ? `${c.seats[0].name} is on ice. Write anyway, or bring them back`
        : `Message ${c.seats[0].name}, only the two of you`
      : S.side
        ? `Talk with ${present(c).length === 1 ? present(c)[0].name : 'them'}, or @ someone`
        : c.messages.length
          ? S.guest || c.guest
            ? 'Say something to everyone, or @ one of them'
            : 'Say something, @ one of them, or / for a skill'
          : 'What are you thinking about?';
  drawQuiz();
  setHtml(
    $('chips'),
    (on && typed && !c.dm
      ? `<button class="chip" data-do="softly" data-tip="${look('busy') === 'soft' ? 'They drop what they are saying and answer this' : 'They finish what they are saying and hear this next'}">${look('busy') === 'soft' ? `${ui['arrow-up']}Stop them and answer now` : `${ui.plus}Add without stopping them`}<kbd>${PC ? 'Alt ↩' : '⌥↩'}</kbd></button><button class="chip" data-do="queueIt" data-tip="Goes out by itself when they are through with this">${ui.clock}Queue<kbd>${PC ? 'Ctrl ↩' : '⌘↩'}</kbd></button>`
      : '') +
      (on && going
        ? `<button class="chip" data-do="goto" data-n="${going.n}" data-tip="${esc(list(who))} ${who.length === 1 ? 'is' : 'are'} on it"><span class="spin"></span><span class="cut">${esc(going.head)}</span></button>`
        : on
          ? `<span class="chip"><span class="spin"></span><span class="cut">${!who.length ? 'Someone is about to speak' : who.length > 2 && who.length === c.seats.length ? 'Everyone is on it' : `${esc(list(who))} ${who.length === 1 ? 'is' : 'are'} on it`}</span></span>`
          : c.dm || (S.side && present(c).length < 2)
            ? ''
            : c.messages.length && !typed
              ? (look('chips') === 'off'
                  ? ''
                  : `<button class="chip" data-do="more">${ui['repeat-2']}Keep talking</button>${S.side ? '' : `<button class="chip" data-do="digest">${ui['notebook-text']}Catch me up</button><button class="chip" data-do="writeReport">${ui['file-text']}Write a report</button>`}`) +
                `${c.stopped || (REST[c.rest] && ![...S.threads.values()].some(t => t.room?.work && t.room.from === c.id && t.busy)) ? `<span class="rest">${c.stopped ? 'Stopped until you start it again' : REST[c.rest]}</span>` : ''}`
              : '') +
      (scroll.stick ? '' : `<button class="chip end" data-do="latest">${ui['arrow-down']}Latest</button>`),
  );
}
onFar(drawTools);
// Pictures and files waiting to be sent, kept per thread
const waitingFiles = new Map(),
  added = (id = S.cur?.id) => {
    if (!waitingFiles.has(id)) {
      let l = [];
      try {
        l = JSON.parse(store.getItem(`files:${id}`)) ?? [];
      } catch {}
      waitingFiles.set(id, l);
    }
    return waitingFiles.get(id);
  };
const setAdded = (id, l) => {
  waitingFiles.set(id, l);
  const done = l.filter(f => !f.busy);
  done.length ? store.setItem(`files:${id}`, JSON.stringify(done)) : store.removeItem(`files:${id}`);
  if (S.cur?.id === id) {
    drawAdded();
    drawTools();
  }
};
function drawAdded() {
  const l = added(),
    id = S.cur?.id;
  $('added').hidden = !l.length;
  setHtml(
    $('added'),
    l
      .map(
        (f, i) =>
          `<div class="add${f.busy ? ' busy' : ''}" data-tip="${esc(f.name)}">${f.type?.startsWith('image/') ? (f.busy ? '<span class="spin"></span>' : `<img src="/api/threads/${id}/files/${f.id}" alt="${esc(f.name)}">`) : `${f.busy ? '<span class="spin"></span>' : ui['file-text']}<span class="cut">${esc(f.name)}</span>`}<button type="button" data-do="dropFile" data-i="${i}" aria-label="Remove ${esc(f.name)}">${ui.x}</button></div>`,
      )
      .join(''),
  );
}
async function attach(name, type, get) {
  const id = S.cur.id;
  if (added(id).length >= 10) return note('Ten at a time is the most.');
  const f = { busy: true, name, type };
  setAdded(id, [...added(id), f]);
  try {
    const r = await get(id);
    setAdded(
      id,
      added(id).map(x => (x === f ? r : x)),
    );
    return r;
  } catch (e) {
    setAdded(
      id,
      added(id).filter(x => x !== f),
    );
    note(e.message || 'That could not be added.');
  }
}
const upload = file =>
  attach(file.name || 'Pasted picture.png', file.type, async id => {
    const r = await fetch(`/api/threads/${id}/upload`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-room-file',
        'x-name': encodeURIComponent(file.name || 'Pasted picture.png'),
      },
      body: file,
    });
    if (!r.ok) throw new Error(await r.text());
    return r.json();
  });
export const uploadAll = l => {
  if (S.deck) return S.deck.upload(l);
  for (const f of [...l].slice(0, 10)) upload(f);
  text.focus();
};
document.addEventListener('paste', e => {
  const d = e.clipboardData,
    l = d?.files;
  if (!l?.length || !S.cur || settingsOpen() || (e.target !== text && e.target.closest?.('input, textarea'))) return;
  if (d.types.includes('text/html') && d.getData('text/plain').trim()) return;
  e.preventDefault();
  uploadAll(l);
}); // copied text that carries a picture of itself stays text
let over = 0;
const dropping = on => document.body.classList.toggle('dropping', on),
  hasFiles = e => e.dataTransfer?.types.includes('Files');
document.addEventListener('dragenter', e => {
  if (hasFiles(e)) {
    over++;
    dropping(true);
  }
});
document.addEventListener('dragleave', e => {
  if (hasFiles(e) && --over <= 0) {
    over = 0;
    dropping(false);
  }
});
document.addEventListener('dragover', e => {
  if (hasFiles(e)) e.preventDefault();
});
document.addEventListener('drop', e => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  over = 0;
  dropping(false);
  if (S.cur) bring(e.dataTransfer.files);
});
const byPath = p =>
  attach(p.split(/[\\/]/).pop(), /\.(png|jpe?g|gif|webp|heic|tiff?|bmp)$/i.test(p) ? 'image/' : '', id =>
    api(`threads/${id}/attach`, { path: p }),
  );
function addPaths(paths) {
  if (S.deck) return S.deck.paths(paths);
  const word = [];
  for (const p of paths)
    /\.(png|jpe?g|gif|webp|heic|tiff?|bmp)$/i.test(p) || (!S.cur.files && /\.\w+$/.test(p)) ? byPath(p) : word.push(p);
  if (word.length) insert(`${text.value && !/\s$/.test(text.value) ? ' ' : ''}${word.join('\n')} `);
}
// The Windows app knows where a file lies that was picked or dropped, as the Mac app does. A folder can only come along that way.
function bring(l) {
  const from = (window.huddl ?? parent.huddl)?.path;
  let paths = [];
  try {
    paths = from ? [...l].slice(0, 10).map(f => from(f)) : [];
  } catch {}
  if (S.guest || !paths.length || !paths.every(Boolean)) return uploadAll(l);
  addPaths(paths);
}
export const zoom = (src, name) => hang(src, name || 'Picture');

// Goes to the thread you picked, also when that one is still on its way in: never to the one you just left.
async function send(way) {
  if (way === 'other') way = how({ altKey: true });
  const about = [...picked.values()],
    v = text.value.trim() || (about.length ? 'What do you all make of this?' : '');
  if (!S.cur || (!v && !added().length) || added().some(f => f.busy)) return;
  if (opening && S.cur.id !== heading) {
    const to = heading;
    text.value = '';
    grow();
    await opening;
    if (S.cur?.id !== to) {
      store.setItem(`draft:${to}`, v);
      return note('That thread did not open. What you wrote waits there.');
    }
    text.value = v;
  }
  if (S.cur.seats.some(s => s.ice)) {
    const at = S.cur.id;
    if (!(await askBack(v)) || S.cur?.id !== at) return S.cur?.id === at && text.focus();
  }
  const id = S.cur.id,
    files = added(id),
    line_ = way === 'queue' && (busy() || S.cur.busy || S.cur.queue?.length);
  setAdded(id, []);
  text.value = '';
  grow();
  store.removeItem(`draft:${id}`);
  shut();
  clearPicked();
  drawTools();
  const e = line_ ? null : echo(id, { text: v, files, about });
  try {
    await api(`threads/${id}/${line_ ? 'queue' : 'say'}`, {
      text: v,
      about,
      files,
      ...(way === 'soft' ? { soft: true } : {}),
    });
    if (e) setTimeout(e.done, 1500);
  } catch (x) {
    e?.done();
    note(x.message);
    setAdded(id, [...files, ...added(id)]);
    if (S.cur?.id === id && !text.value) {
      text.value = v;
      grow();
      drawTools();
    } else store.setItem(`draft:${id}`, v);
  }
}
// "/" at the start of a word calls one of the user's skills. The ones used lately come first.
let asked = 0,
  known = null;
const lately = () => {
  try {
    return JSON.parse(store.skills ?? '[]');
  } catch {
    return [];
  }
};
async function slashMenu(q) {
  const mine = ++asked;
  if (S.guest || S.cur.guest) return popFor(text) && shut();
  if (!known || Date.now() - known.at > 60_000) {
    const l = await api('skills').catch(() => []);
    known = { at: Date.now(), l: l.filter(s => s.on) };
    if (mine !== asked) return;
  }
  q = q.toLowerCase();
  const near = lately(),
    rank = s => {
      const id = s.id.toLowerCase();
      return id.startsWith(q) ? 0 : id.includes(q) ? 1 : q.length > 2 && s.about.toLowerCase().includes(q) ? 2 : 9;
    },
    last = s => {
      const i = near.indexOf(s.id);
      return i < 0 ? 99 : i;
    },
    hits = known.l
      .map(s => [rank(s), s])
      .filter(([r]) => r < 9)
      .sort((a, b) => a[0] - b[0] || last(a[1]) - last(b[1]) || a[1].id.localeCompare(b[1].id))
      .slice(0, 60);
  if (popFor(text)) shut();
  if (!hits.length) return;
  const p = show(
    text,
    `<div class="skpick scroll">${hits.map(([, s], i) => `<button class="opt two${i ? '' : ' on'}" data-at="${esc(s.id)}" data-skill>${ui.zap}<span class="grow cut">${esc(s.id)}<small class="cut">${esc(s.about)}</small></span></button>`).join('')}</div>`,
    { up: true, cls: 'atpop' },
  );
  p.onmousedown = e => {
    const b = e.target.closest('[data-at]');
    if (b) {
      e.preventDefault();
      pickAt(b);
    }
  };
}
async function atMenu() {
  const slash = S.cur && text.value.slice(0, text.selectionStart).match(/(?:^|\s)\/([\w.:-]{0,60})$/);
  if (slash) return slashMenu(slash[1]);
  const mine = ++asked,
    m = text.value.slice(0, text.selectionStart).match(/(?:^|\s)@([\w./ -]{0,60})$/),
    q = m?.[1].toLowerCase() ?? '',
    begins = n => n.toLowerCase().startsWith(q),
    hits = m
      ? [...S.cur.seats.map(s => s.name), 'everyone']
          .filter(
            n =>
              begins(n) ||
              (q &&
                n
                  .toLowerCase()
                  .split(/[\s-]+/)
                  .some(w => w.startsWith(q))),
          )
          .sort((a, b) => begins(b) - begins(a))
      : [];
  let paths = [];
  if (!m && popFor(text)) return shut();
  // Names narrow down with every letter, at once. Files only when nobody is called that, and never while an old list still stands there.
  if (m && !hits.length && hasCode() && q && !/\s/.test(q)) {
    if (popFor(text)?.querySelector?.('[data-at]:not([data-file])')) shut();
    paths = await api(`threads/${S.cur.id}/paths?q=${encodeURIComponent(m[1])}`).catch(() => []);
    if (mine !== asked) return;
  }
  if (popFor(text)) shut();
  if (!m || (!hits.length && !paths.length)) return;
  const p = show(
    text,
    hits
      .map(
        (n, i) =>
          `<button class="opt${i ? '' : ' on'}" data-at="${esc(n)}">${n === 'everyone' ? ui.users : mark(S.cur.seats.find(s => s.name === n))}<span>${esc(n)}</span></button>`,
      )
      .join('') +
      (paths.length
        ? `${hits.length ? '<hr>' : ''}${paths
            .slice(0, 8)
            .map(
              (p, i) =>
                `<button class="opt two${i || hits.length ? '' : ' on'}" data-at="${esc(p)}" data-file>${ui['file-text']}<span class="grow cut">${esc(p.split('/').pop())}<small class="cut">${esc(p.split('/').slice(0, -1).join('/') || S.cur.folder.split('/').pop())}</small></span></button>`,
            )
            .join('')}`
        : ''),
    { up: true, cls: 'atpop' },
  );
  p.onmousedown = e => {
    const b = e.target.closest('[data-at]');
    if (b) {
      e.preventDefault();
      pickAt(b);
    }
  };
}
// A file goes in as a path, so it is never taken for somebody's name.
function pickAt(b) {
  asked++;
  const name = b.dataset.at,
    p = text.selectionStart,
    skill = 'skill' in b.dataset,
    before = text.value
      .slice(0, p)
      .replace(skill ? /\/[\w.:-]{0,60}$/ : /@[\w./ -]{0,60}$/, () =>
        skill ? `/${name} ` : 'file' in b.dataset ? `\`${name}\` ` : `@${name} `,
      );
  if (skill) store.skills = JSON.stringify([name, ...lately().filter(x => x !== name)].slice(0, 12));
  text.value = before + text.value.slice(p);
  text.setSelectionRange(before.length, before.length);
  shut();
  grow();
  drawTools();
}
let soon = 0; // the user is typing: whoever reads it first gets ready
text.addEventListener('input', () => {
  if (!S.cur?.folder && !S.cur?.messages.length) picker().then(p => p.tellNear(text.value));
  if (S.cur && text.value.length > 2 && Date.now() - soon > 120_000) {
    soon = Date.now();
    api('soon', {}).catch(() => {});
  }
  grow();
  drawTools();
  atMenu();
  if (S.cur) store.setItem(`draft:${opening ? heading : S.cur.id}`, text.value);
});
text.addEventListener('blur', () => {
  if (popFor(text)) shut();
});
text.addEventListener('keydown', e => {
  if (e.isComposing) return;
  const pop = popFor(text),
    on = pop?.querySelector('.on');
  if (on && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
    e.preventDefault();
    const all = [...pop.querySelectorAll('.opt')];
    on.classList.remove('on');
    const to = all[(all.indexOf(on) + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length];
    to.classList.add('on');
    return to.scrollIntoView({ block: 'nearest' });
  }
  if (on && ['Enter', 'Tab'].includes(e.key)) {
    e.preventDefault();
    if (
      e.key === 'Enter' &&
      'skill' in on.dataset &&
      text.value.slice(0, text.selectionStart).endsWith(`/${on.dataset.at}`)
    ) {
      shut();
      return send(how(e));
    }
    return pickAt(on);
  }
  if (e.key === 'Enter' && (look('send') === 'mod' ? cmdKey(e) : !e.shiftKey)) {
    e.preventDefault();
    send(how(e));
  }
});
// A press on Send that comes from no pointer and no key, while the user is typing, is another program's. Half a message never goes out for it.
let typedAt = 0,
  pointed = 0;
text.addEventListener('keydown', () => {
  typedAt = Date.now();
});
$('send').addEventListener('pointerdown', () => {
  pointed = Date.now();
});
$('box').addEventListener('submit', e => {
  e.preventDefault();
  if (document.activeElement === text && Date.now() - typedAt < 1500 && Date.now() - pointed > 5000)
    return note('Another program pressed Send while you were typing, so nothing was sent.');
  send(how());
});
$('box').addEventListener('click', e => {
  if (!e.target.closest('button')) text.focus();
});
visualAction((e, el) => {
  if (e.type === 'open_url') {
    const u = String(e.params?.url ?? '');
    if (/^https?:\/\//.test(u)) window.open(u, '_blank', 'noopener');
  } else {
    const w = [e.humanFriendlyMessage, ...fields(e.formState)].filter(Boolean).join('\n');
    if (w) answerWith(el, w);
  }
});
const fields = (o, name) =>
  o === null || o === undefined || o === ''
    ? []
    : Array.isArray(o)
      ? [`${name}: ${o.map(x => (typeof x === 'object' ? JSON.stringify(x) : x)).join(', ')}`]
      : typeof o !== 'object'
        ? [`${name}: ${o === true ? 'yes' : o === false ? 'no' : o}`]
        : 'value' in o
          ? fields(o.value, name)
          : Object.entries(o).flatMap(([k, v]) =>
              fields(v, k.replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2')),
            );
const answerWith = (el, words) => {
  const from = el.closest('.inuse');
  if (from)
    return api(`threads/${from.dataset.t}/say`, { text: words, reply: { n: +from.dataset.n } }).then(
      () => note('Sent to the room'),
      e => note(e.message),
    );
  scroll.stick = true;
  return act('say', { text: words, reply: { n: +el.closest('.msg').dataset.n } });
};

/* ---------- the folder a thread works in ---------- */
// Fetched once the page stands: nobody needs it to see their thread.
const picker = () => import('./pickfolder.js');
const folder = (at, begin = false) =>
  picker().then(p => p.pickFolder(at, { now: S.cur.folder, begin, choose: workIn }));
async function workIn(p, began = false) {
  const id = S.cur.id;
  try {
    const { folder: is } = (await api(`threads/${id}`, { folder: p, ...(began ? { began } : {}) })) ?? {},
      at = is ?? p;
    const row = S.threads.get(id);
    if (row) row.folder = at;
    if (S.cur.id !== id) return;
    S.cur.folder = at;
    drawHead();
    drawRoom();
    drawShell();
    drawStudio();
    drawSide();
    hello();
    note(at ? `${began ? 'New project' : 'They work'} in ${at}` : 'No folder');
  } catch (e) {
    note(e.message);
  }
}
// A conversation from Claude Code, Codex or T3 Code, brought in here. The same: only when it is asked for.
const old = () => import('./bring.js');
const bringIn = at => old().then(p => p.pickOld(at, { workIn, open, go }));
document.addEventListener('bringin', e => bringIn(e.detail));
setTimeout(() => picker().then(p => p.atHand(workIn)), 400);
export function keep(at, m) {
  const box = show(
    at,
    `<input id="kText" class="field" maxlength="600" autocomplete="off" aria-label="Text" placeholder="What should stay on the board?"><div class="ends"><div class="seg"><button data-k="idea" aria-pressed="true">Idea</button><button data-k="question" aria-pressed="false">Question</button></div><span class="grow"></span><button class="btn main" data-k="save">Keep</button></div>`,
    { cls: 'keepbox', end: true },
  );
  if (!box) return;
  let kind = 'idea';
  const input = box.querySelector('input');
  input.value = m
    ? plain(m.text)
        .split(/(?<=[.!?])\s/)[0]
        .slice(0, 200)
    : '';
  input.focus();
  input.select();
  const save = () => {
    if (!input.value.trim()) return;
    act('pin', { kind, text: input.value, ...(m ? { n: m.n } : {}) }).then(() => note('On the board'));
    shut();
  };
  input.onkeydown = e => {
    if (e.key === 'Enter') save();
  };
  box.addEventListener('click', e => {
    const k = e.target.closest('[data-k]')?.dataset.k;
    if (k === 'save') save();
    else if (k) {
      kind = k;
      box.querySelectorAll('.seg button').forEach(b => {
        b.setAttribute('aria-pressed', b.dataset.k === k);
      });
    }
  });
}

/* ---------- opening threads, search ---------- */
let heading = null; // where the user is going: a refresh of what is open must not take them back
// In a narrow window the buttons at the top that do not fit are in the menu next to the title.
const noRoom = b => {
  const doc = b.dataset.pane ? S.deck?.page(b.dataset.id) : b.dataset.id ? null : document,
    $ = id => doc.getElementById(id);
  if (!doc) return [];
  const l = [
    ['reportsBtn', 'files', 'Files'],
    ['liveBtn', 'studio', 'Watch them write'],
    ['shellBtn', 'shell', 'Terminal'],
    ['sideBtn', 'aside', 'Side chat'],
  ].filter(([id, k]) => !$(id).hidden && look(`btn.${k}`) !== 'off' && !$(id).offsetParent);
  return l.length
    ? [
        ...l.map(([id, , label]) => ({ label, icon: $(id).querySelector('svg')?.outerHTML, run: () => $(id).click() })),
        '-',
      ]
    : [];
};
// The threads looked at last stay at hand, so going back to one shows it at once. What happened there since comes right after.
const kept = new Map();
let opening = null,
  ahead = null,
  warm = 0;
const hold = d => {
  kept.delete(d.id);
  kept.set(d.id, d);
  if (kept.size > 12) kept.delete(kept.keys().next().value);
};
// The finger is still down on the row: that is time enough to ask for it.
$('threads').addEventListener('pointerdown', e => {
  const id = e.target.closest('.hit')?.dataset.id;
  if (!id || e.button || id === S.cur?.id || S.deck) return;
  const got = api(`threads/${id}`);
  got.catch(() => {});
  ahead = { id, got, at: Date.now() };
});
export async function open(id) {
  const mine = ++token,
    was = S.cur?.id;
  heading = id;
  shut();
  S.deck?.show(id);
  for (const r of $('threads').querySelectorAll('.thread'))
    r.classList.toggle('on', r.dataset.id === id || r.querySelector('.hit')?.dataset.id === id);
  $('threads')._html = null;
  if (was !== id) {
    closeReport();
    closeEasel(true);
  }
  if (was !== id && was && !S.deck) {
    hold(S.cur);
    if (kept.has(id)) turnTo(kept.get(id));
    else ghost(id);
  }
  let through;
  const here_ =
    was === id
      ? null
      : new Promise(ok => {
          through = ok;
        });
  opening = here_;
  const got = ahead?.id === id && Date.now() - ahead.at < 3000 ? ahead.got : api(`threads/${id}`);
  ahead = null;
  try {
    const d = await got;
    if (mine !== token) return;
    turnTo(d);
  } catch (e) {
    if (mine !== token) return;
    if (S.guest) return gone();
    if (S.cur && S.cur.id !== id && was === S.cur.id) {
      heading = was;
      turnTo(S.cur, true);
      drawSide();
    }
    return note(e.message);
  } finally {
    if (opening === here_) opening = null;
    through?.();
  }
}
// Until it is here: its name on top, and the shape of a conversation instead of the last thread.
function ghost(id) {
  if (S.cur) store.setItem(`draft:${S.cur.id}`, text.value);
  text.value = store.getItem(`draft:${id}`) ?? '';
  grow();
  const t = S.threads.get(id) ?? S.sides.get(id);
  if (t && $('title')) $('title').textContent = t.title;
  document.body.classList.add('coming-in');
  $('live').replaceChildren();
  $('list').innerHTML = loader('Opening the thread');
  $('needs').hidden = $('queue').hidden = true;
  $('chips').replaceChildren();
}
function turnTo(d, again) {
  document.body.classList.remove('coming-in');
  clearTimeout(warm);
  warm = setTimeout(() => {
    warmFiles().then(warmCode);
  }, 700);
  const id = d.id,
    same = S.cur?.id === id && !again,
    ghosted = !!$('list').querySelector('.loader'),
    had = seen(S.threads.get(id) ?? d);
  if (S.cur && !same && !again && !S.deck && !ghosted) store.setItem(`draft:${S.cur.id}`, text.value);
  S.cur = d;
  S.threads.set(id, d);
  history.replaceState(null, '', `#${id}`);
  if (!S.side && !S.pane) store.last = id;
  if (!same) {
    if (!ghosted || again) {
      text.value = store.getItem(`draft:${id}`) ?? '';
      grow();
    }
    scroll.stick = true;
    resetPanel();
    drawDigest(false);
  }
  drawAll();
  drawPins();
  drawNeeds();
  drawHead();
  drawShell();
  drawStudio();
  drawAdded();
  drawTools();
  drawRoom();
  drawQueue();
  markSeen();
  drawSide();
  if (S.side) pickedUp(id);
  else if (!S.pane) showAside();
  leaveFind();
  S.deck?.sync();
  if (scroll.stick) $('feed').scrollTop = $('feed').scrollHeight;
  if (!same) land(d, had);
  document.body.classList.remove('peekside');
}
// Where a thread opens: at its end, at the first message the user has not seen, or at the last thing they said.
function land(d, had) {
  const how = look('land');
  if (how === 'end' || S.side) return;
  const l = d.messages,
    m = how === 'mine' ? l.findLast(mine) : had < l.length && had > 0 ? l[had] : null;
  if (m && m !== l.at(-1)) stand(m.n);
}
/* ---------- side chats: a small room of their own in the panel, so the main one never notices ---------- */
const asideFrame = () => $('aside').firstElementChild,
  inAside = () => {
    const f = asideFrame();
    return f && document.activeElement === f ? f.contentWindow.room : null;
  };
const drawAsides = () => {
  const l = [...S.sides.values()].filter(t => t.side === S.cur?.id);
  $('sideBtn').classList.toggle(
    'live',
    l.some(t => t.busy),
  );
  $('sideBtn').classList.toggle('has', !!l.length);
};
function showAside() {
  const id = store[`aside:${S.cur.id}`];
  drawAsides();
  if (!S.sides.has(id)) {
    $('aside').hidden = true;
    return $('aside').replaceChildren();
  }
  if ($('aside')._id === id && asideFrame()) return;
  const f = node('<iframe title="Side chat"></iframe>');
  f.src = `/?side#${id}`;
  $('aside')._id = id;
  $('aside').replaceChildren(f);
  $('aside').hidden = false;
}
function openAside(id) {
  closeIf();
  store[`aside:${S.cur.id}`] = id;
  panel(true);
  showAside();
  asideFrame()?.focus();
}
function closeAside() {
  store.removeItem(`aside:${S.cur.id}`);
  showAside();
}
async function startAside(seat, m) {
  try {
    const d = await api(`threads/${S.cur.id}/aside`, { seat });
    S.sides.set(d.id, d);
    if (m) store[`pick:${d.id}`] = JSON.stringify({ kind: 'quote', text: plain(m.text).slice(0, 1200), by: m.from });
    if ($('aside')._id === d.id) $('aside').replaceChildren();
    openAside(d.id);
  } catch (e) {
    note(e.message);
  }
}
function asides(b) {
  const l = [...S.sides.values()]
    .filter(t => t.side === S.cur.id && t.count)
    .sort((x, y) => y.at.localeCompare(x.at))
    .slice(0, 8);
  menu(
    b,
    [
      { head: 'Talk on the side with' },
      ...S.cur.seats.map(s => ({ label: s.name, icon: mark(s), run: () => startAside(s.id) })),
      ...(l.length
        ? [
            { head: 'Your side chats' },
            ...l.map(t => ({
              label: t.title,
              sub: list(present(t).map(s => s.name)),
              key: ago(t.at),
              icon: ui['message-circle'],
              on: store[`aside:${S.cur.id}`] === t.id,
              run: () => openAside(t.id),
            })),
          ]
        : []),
    ],
    { end: true },
  );
}
function pickedUp(id) {
  const q = store.getItem(`pick:${id}`);
  if (!q) return;
  store.removeItem(`pick:${id}`);
  pick('aside', JSON.parse(q));
}

/* ---------- actions ---------- */
const panel = on => {
    if (S.side || S.pane) return;
    document.body.classList.toggle('noroom', !on);
    store.panel = on ? 'on' : 'off';
    if (on) drawRoom();
  },
  openTab = t => {
    closeIf();
    closeAside();
    if (document.body.classList.contains('noroom')) panel(true);
    tab(t);
  },
  closeIf = () => {
    if (settingsOpen()) closeSettings();
  };
const patch = p => {
  Object.assign(S.cur, p);
  drawTools();
  act('', p);
};
const side = () => {
    if (innerWidth <= 820) document.body.classList.toggle('peekside');
    else {
      document.body.classList.toggle('noside');
      store.side = document.body.classList.contains('noside') ? 'off' : 'on';
    }
  },
  copied = () => note('Copied'),
  clip = t => navigator.clipboard.writeText(t).then(copied, () => note('Could not copy'));
const undid = r =>
  note(
    `${r.done ? `${r.done} file ${r.done === 1 ? 'change' : 'changes'} undone` : 'Nothing was undone'}${r.left.length ? `. ${list(r.left.slice(0, 2).map(f => f.split('/').pop()))}${r.left.length > 2 ? ` and ${r.left.length - 2} more` : ''} changed again since, so ${r.left.length === 1 ? 'it was' : 'they were'} left alone` : ''}`,
  );
// Changing something you said: it opens where it stands. What was said after it goes, and they answer the new words.
async function again(n) {
  const el = document.querySelector(`#list [data-n="${n}"]`),
    m = byNumber(n),
    id = S.cur.id;
  if (!el || !m || el.querySelector('.redo')) return;
  const after = S.cur.messages.filter(x => x.n > n).length,
    files = (await api(`threads/${id}/since`, { n }).catch(() => null))?.files ?? [];
  if (!el.isConnected) return;
  const f = node(
      `<form class="redo"><textarea aria-label="Your message">${esc(m.text)}</textarea>${files.length ? `<label class="tick-line"><input type="checkbox"><span>Also undo the ${files.length === 1 ? 'file change' : `${files.length} file changes`} made since</span></label>` : ''}<div class="ends"><small>${after ? `${after === 1 ? 'The message' : `The ${after} messages`} after it ${after === 1 ? 'goes' : 'go'} away` : ''}</small><span class="grow"></span><button type="button" class="btn">Cancel</button><button class="btn main">Send again</button></div></form>`,
    ),
    t = f.querySelector('textarea'),
    fit = () => {
      t.style.height = 'auto';
      t.style.height = `${Math.min(t.scrollHeight + 2, innerHeight * 0.45)}px`;
    },
    close = () => {
      f.remove();
      el.classList.remove('redoing');
    };
  el.classList.add('redoing');
  el.querySelector('.body').after(f);
  fit();
  t.oninput = fit;
  t.focus();
  t.setSelectionRange(t.value.length, t.value.length);
  f.querySelector('[type=button]').onclick = close;
  t.onkeydown = e => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      f.requestSubmit();
    }
  };
  f.onsubmit = async e => {
    e.preventDefault();
    const v = t.value.trim();
    if (!v && !m.files?.length) return;
    const b = f.querySelector('.main');
    b.disabled = true;
    try {
      const r = await api(`threads/${id}/again`, { n, text: v, undo: !!f.querySelector('input')?.checked });
      scroll.stick = true;
      if (r.done || r.left.length) undid(r);
    } catch (x) {
      note(x.message);
      b.disabled = false;
    }
  };
}
const makeDm = async soul => {
  const d = await api(`threads/${groupOf(S.cur).id}/dm`, { soul });
  S.threads.set(d.id, d);
  return d.id;
};
export const DO = {
  bringIn,
  brought: b => old().then(p => p.openOld(b.closest('.brought'))),
  ...PANEL,
  ...ICE,
  ...YOU,
  ...UPDATE,
  ...LATER,
  ...TRACE,
  ...CARD,
  ...TALE,
  ...RESULTS,
  ...PINS,
  ...SIDE_DO,
  ...LIVE_DO,
  ...ACTS,
  ...RDO,
  ...UDO,
  ...FDO,
  ...PJDO,
  ...QUIZ,
  ...EASEL,
  ...SEEN,
  ...CDO,
  ...SDO,
  ...DECK_DO,
  ...JOINS,
  invite,
  folder: b => folder(b),
  // A new project begins in a thread of its own, unless this one has nothing in it yet.
  newProject: async () => {
    const c = S.cur;
    if (!c || c.messages.length || c.folder || c.room || c.dm || S.side) await DO.new();
    folder($('list').querySelector('[data-do="newProject"]') ?? text, true);
  },
  softly: () => send('other'),
  queueIt: () => send('queue'),
  ...QUEUE,
  react: b => {
    const m = byNumber(+b.dataset.n),
      p = show(
        b,
        `<div class="signs">${REACT.map(([k, s]) => `<button data-k="${k}" aria-label="${s}">${s}</button>`).join('')}</div>`,
        { up: true, end: true },
      );
    if (p)
      p.onclick = e => {
        const k = e.target.closest('[data-k]')?.dataset.k;
        if (k) {
          shut();
          act('react', { n: m.n, kind: k });
        }
      };
  },
  reactWith: b => act('react', { n: +b.dataset.n, kind: b.dataset.k }),
  reports: () => openTab('files'),
  palette,
  side,
  settings: () => openSettings(),
  closeSettings,
  usageAll: () => {
    shut();
    openUsage();
  },
  usageHere: () => openUsage(groupOf(S.cur)),
  turnAt: async b => {
    closeSettings();
    await open(b.dataset.id);
    go(+b.dataset.n);
  },
  open: (b, e) =>
    e && cmdKey(e) && !S.guest && !S.side && b.closest('#side') ? beside(b.dataset.id) : open(b.dataset.id),
  panel: () => panel(document.body.classList.contains('noroom')),
  rename: () => rename(S.cur.id, $('title')),

  new: async b => {
    closeIf();
    const empty = [...S.threads.values()].find(
      t =>
        !t.count &&
        !t.archived &&
        !t.pinned &&
        !t.room &&
        !t.dm &&
        t.title === 'New thread' &&
        (t.folder ?? '') === (b?.dataset?.folder ?? ''),
    );
    if (empty) await open(empty.id);
    else {
      try {
        const d = await api('threads', b?.dataset?.folder ? { folder: b.dataset.folder } : {});
        S.threads.set(d.id, d);
        await open(d.id);
      } catch (e) {
        note(e.message);
      }
    }
    text.focus();
  },
  dm: async (b, e) => {
    const to = e && cmdKey(e) ? beside : open;
    if (b.dataset.id && S.threads.has(b.dataset.id)) return to(b.dataset.id);
    try {
      const id = await makeDm(b.dataset.soul);
      await to(id);
      text.focus();
    } catch (e) {
      note(e.message);
    }
  },
  renameRow: r => rename(r.dataset.id, r),
  threadMenu: b => {
    const id = b.dataset.id ?? S.cur.id,
      t = S.threads.get(id),
      save = p => {
        Object.assign(t, p);
        drawSide();
        api(`threads/${id}`, p).catch(e => note(e.message));
      };
    menu(b, [
      ...noRoom(b),
      {
        label: 'Rename',
        icon: ui.pencil,
        run: () => {
          const r = b.dataset.id && !b.dataset.pane && $('threads').querySelector(`.thread[data-id="${id}"]`);
          if (!r && S.deck?.has(id)) S.deck.rename(id);
          else rename(id, r || $('title'));
        },
      },
      ...(t.archived ? [] : paneItems(b, id)),
      {
        label: t.pinned ? 'Unpin' : 'Pin to top',
        icon: ui[t.pinned ? 'pin-off' : 'pin'],
        run: () => save({ pinned: !t.pinned }),
      },
      ...groupItems(b, id),
      ...(t.room || t.dm
        ? []
        : [
            {
              label: 'Settings of this thread',
              icon: ui['sliders-horizontal'],
              run: async () => {
                if (S.cur.id !== id) await open(id);
                openSettings('here');
              },
            },
          ]),
      ...(t.dm || S.guest ? [] : [{ label: 'Usage', icon: ui.gauge, run: () => openUsage(groupOf(t)) }]),
      {
        label: 'Save as a document',
        icon: ui.download,
        run: () => {
          const a = document.createElement('a');
          a.href = `/api/threads/${id}/export`;
          a.download = '';
          a.click();
        },
      },
      ...(PC || t.room
        ? []
        : [
            {
              label: t.guest ? `Shared with ${t.guest.name}` : 'Share with someone',
              icon: ui.users,
              run: async () => {
                if (S.cur.id !== id) await open(id);
                invite();
              },
            },
          ]),
      '-',
      {
        label: t.archived ? 'Bring back' : 'Archive',
        icon: ui[t.archived ? 'archive-restore' : 'archive'],
        run: () => {
          save({ archived: !t.archived });
          note(
            t.archived ? 'Archived' : 'Back in your threads',
            t.archived && !t.room
              ? {
                  label: 'Undo',
                  run: () => {
                    save({ archived: false });
                    open(id);
                  },
                }
              : undefined,
          );
          if (t.archived && S.deck?.leave(id)) return;
          if (t.archived && S.cur.id === id) {
            const n =
              S.threads.get(t.room?.from) ??
              [...S.threads.values()].filter(x => !x.archived && !x.room).sort((x, y) => y.at.localeCompare(x.at))[0];
            n ? open(n.id) : DO.new();
          }
        },
      },
    ]);
  },
  asides,
  asideOn: b => {
    const m = byNumber(+b.dataset.n);
    startAside(m.from, m);
  },
  closeSide: () => parent.room.closeAside(),
  share: b =>
    api(`threads/${S.cur.id}/share`, { n: +b.dataset.n }).then(
      () => note('Sent to the room'),
      e => note(e.message),
    ),
  asideMenu: b =>
    menu(
      b,
      [
        {
          label: 'Save as a document',
          icon: ui.download,
          run: () => {
            const a = document.createElement('a');
            a.href = `/api/threads/${S.cur.id}/export`;
            a.download = '';
            a.click();
          },
        },
        {
          label: 'Put away for good',
          sub: 'Stops it and takes it off the list',
          icon: ui.archive,
          run: async () => {
            await act('stop');
            await act('', { archived: true });
            parent.room.closeAside();
          },
        },
      ],
      { end: true },
    ),
  // How they talk, for how long, and who answers first: one place.
  mode: b =>
    menu(
      b,
      [
        ...(S.side
          ? []
          : [
              { head: 'How they talk' },
              ...Object.entries(MODES).map(([k, [label, sub, icon]]) => ({
                label,
                sub,
                icon: ui[icon],
                on: S.cur.mode === k,
                run: () => patch({ mode: k }),
              })),
              '-',
            ]),
        { head: 'For how long' },
        {
          seg: DEPTHS.map(n => ({
            label: n < 0 ? 'No end' : n ? String(n) : 'Auto',
            says:
              n < 0
                ? 'Until you stop them, or an hour without you'
                : n
                  ? `${depthName(n)}, then they wait for you`
                  : 'Until most of them say it is covered',
            on: S.cur.depth === n,
            run: () => patch({ depth: n }),
          })),
        },
        ...(S.side
          ? []
          : [
              { head: 'Who answers you first' },
              {
                seg: [
                  [0, 'Everyone', 'All of them, at once'],
                  [2, 'Best two', 'The two who know most about it'],
                  [1, 'Best one', 'Whoever knows most about it'],
                ].map(([n, label, says]) => ({
                  label,
                  says,
                  on: (S.cur.voices ?? 0) === n,
                  run: () => patch({ voices: n }),
                })),
              },
            ]),
      ],
      { up: true, cls: 'ways' },
    ),
  access: b =>
    menu(
      b,
      [
        { head: 'What they may do' },
        ...Object.entries(ACCESS).map(([k, [label, sub, icon]]) => ({
          label,
          sub,
          icon: ui[icon],
          on: accessOf(S.cur) === k,
          bad: k === 'yolo',
          run: async () => {
            if (k !== 'look' && accessOf(S.cur) === 'look' && !(await sureWith('run things on this Mac'))) return;
            patch(accessPatch(k));
            drawPeople();
          },
        })),
      ],
      { up: b.id === 'access', end: b.id !== 'access', cls: 'ways' },
    ),
  plus: b =>
    menu(
      b,
      [
        {
          label: 'Add pictures or files',
          sub: 'Or paste them, or drop them here',
          icon: ui['file-text'],
          run: () => {
            if (S.inApp) return native('files');
            askFile(bring, { multiple: true });
          },
        },
        ...(S.guest
          ? []
          : [
              {
                label: 'Do this later',
                sub: 'Once at a time you pick, or again and again',
                icon: ui['calendar-clock'],
                run: () =>
                  plan(b, text.value.trim(), () => {
                    text.value = '';
                    store.setItem(`draft:${S.cur.id}`, '');
                    grow();
                    drawTools();
                  }),
              },
              ...(S.side || S.cur.dm
                ? []
                : [
                    {
                      label: S.cur.folder ? S.cur.folder.split(/[\\/]/).pop() : 'Pick a project',
                      sub: S.cur.folder || 'Commands and files start there',
                      icon: ui['folder-open'],
                      run: () => folder(b),
                    },
                  ]),
              '-',
              {
                label: 'Read my files',
                sub: 'Open and search on this Mac',
                icon: ui['folder-open'],
                toggle: S.cur.files,
                run: async files => {
                  if (!files || (await sureWith('read files on this Mac'))) patch({ files });
                },
              },
              {
                label: 'Open rooms of their own',
                sub: 'And choose their names. You can read every room',
                icon: ui['door-open'],
                toggle: S.cur.rooms,
                run: rooms => patch({ rooms }),
              },
              {
                label: 'Use helpers',
                sub: 'One of them becomes up to four on a big job, each with all it knows',
                icon: ui.users ?? ui['door-open'],
                toggle: S.cur.split !== false,
                run: split => patch({ split }),
              },
              {
                label: 'Everybody busy',
                sub: 'Whoever is free gets a piece of what you asked for and nobody has made yet',
                icon: ui.users,
                toggle: S.cur.full !== false,
                run: full => patch({ full }),
              },
              {
                label: 'One step further',
                sub: 'When they are done, one of them builds something daring in a copy. You take it or leave it',
                icon: ui.sparkles ?? ui.brain,
                toggle: S.cur.further !== false,
                run: further => patch({ further }),
              },
              {
                label: 'What you know carries over',
                sub: 'They read and add to the short list in Settings',
                icon: ui.brain,
                toggle: S.cur.memory,
                run: memory => patch({ memory }),
              },
              {
                label: 'Search the web',
                sub: 'And open pages, links and your Karakeep',
                icon: ui.globe,
                toggle: S.cur.web,
                run: web => patch({ web }),
              },
              {
                label: 'Visual answers',
                sub: 'Charts, sketches and toys, in every thread',
                icon: ui.sparkles,
                toggle: S.settings.visuals,
                run: visuals =>
                  api('settings', { visuals }).then(v => {
                    S.settings = v;
                  }),
              },
            ]),
      ],
      { up: true },
    ),
  helper: b => openHelper(b, b.dataset.id),
  faces: b =>
    facesMenu(b, (s, on) =>
      act('', { seats: (S.cur.seats = S.cur.seats.map(q => (q.id === s.id ? { ...q, muted: !on } : q))) }),
    ),
  again: b => again(+b.dataset.n),
  msgMore: async b => {
    const n = +b.dataset.n,
      id = S.cur.id,
      m = byNumber(n),
      files = (await api(`threads/${id}/since`, { n }).catch(() => null))?.files ?? [];
    if (!b.isConnected) return;
    menu(
      b,
      [
        ...pinItems({ kind: 'message', n }),
        {
          label: 'Carry on in a new thread',
          sub: 'Everything up to here comes along. This one stays as it is',
          icon: ui['git-branch'],
          run: async () => {
            try {
              const { id: to } = await api(`threads/${id}/branch`, { n });
              await open(to);
              text.focus();
            } catch (e) {
              note(e.message);
            }
          },
        },
        ...(files.length
          ? [
              {
                label: `Undo ${files.length} file ${files.length === 1 ? 'change' : 'changes'} since here`,
                sub: list([...new Set(files.map(f => f.split('/').pop()))].slice(0, 3)),
                icon: ui['undo-2'],
                run: async () => {
                  try {
                    undid(await api(`threads/${id}/since`, { n, undo: true }));
                  } catch (e) {
                    note(e.message);
                  }
                },
              },
            ]
          : []),
        { label: 'Copy', icon: ui.copy, run: () => clip(m.text) },
      ],
      { end: true },
    );
  },
  dropFile: b =>
    setAdded(
      S.cur.id,
      added().filter((_, i) => i !== +b.dataset.i),
    ),
  zoom: b => {
    const i = b.querySelector('img');
    zoom(i.src, i.alt);
  },
  dropOffer: b => b.closest('.offer').remove(),
  sendOffer: b => {
    const o = b.closest('.offer');
    answerWith(o, o._words);
    o.remove();
  },
  unfold: b => unfold(b.closest('.msg')),
  more: () => {
    scroll.stick = true;
    act('more');
  },
  stop: () => act('stop'),
  latest,
  retry: b => act('retry', { seat: b.dataset.seat }),
  accounts: () => openSettings('link'),
  goto: b => {
    hidePeek();
    if (innerWidth <= 1000) panel(false);
    go(+b.dataset.n);
  },
  reply: b => insert(`#${b.dataset.n} `),
  copy: b => clip(byNumber(+b.dataset.n).text),
  keep: b => keep(b, byNumber(+b.dataset.n)),
  addItem: b => keep(b),
  copyCode: b => clip(b.closest('.part')._src),
  copyArt: b => clip(b.closest('.part')._src),
  opened: b => {
    const f = b.nextElementSibling;
    f.hidden = !f.hidden;
    b.setAttribute('aria-expanded', !f.hidden);
  },
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-do]');
  if (b && !b.disabled && may(b.dataset.do) && !(e.detail > 1 && b.matches('.person'))) {
    if (b.closest('dialog,#main,#side,#room,#settings,body')) DO[b.dataset.do]?.(b, e);
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !e.defaultPrevented) {
    if (closeFind()) return;
    if (pictureEscape()) return;
    if (readerOpen()) closeReport();
    else if (easelOpen()) closeEasel();
    else if (settingsOpen()) closeSettings();
    else if (picked.size) clearPicked();
    document.body.classList.remove('peekside');
  }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('div[role=checkbox],.item,.person,.madepic')) {
    e.preventDefault();
    e.target.click();
  }
});

/* ---------- pointing at words in a message ---------- */
let sel;
const hideSel = () => {
  sel?.remove();
  sel = null;
};
document.addEventListener('selectionchange', () => {
  if (sel && getSelection().isCollapsed) hideSel();
});
$('feed').addEventListener('scroll', hideSel, { passive: true });
document.addEventListener('pointerup', e => {
  if (e.target.closest?.('#sel')) return;
  setTimeout(() => {
    hideSel();
    const g = getSelection(),
      words = g.toString().trim(),
      at = n => (n?.nodeType === 1 ? n : n?.parentElement)?.closest('#list .msg .body')?.closest('.msg'),
      el = at(g.anchorNode);
    if (!words || !el || el !== at(g.focusNode)) return;
    const m = byNumber(+el.dataset.n);
    if (!m) return;
    const r = g.getRangeAt(0).getBoundingClientRect();
    sel = node(
      `<div id="sel"><button data-t="ask">${ui['messages-square']}Ask about this</button>${S.guest ? '' : `<span class="split"></span><button data-t="idea">${ui.lightbulb}Idea</button><button data-t="question">${ui['circle-question-mark']}Question</button>`}</div>`,
    );
    document.body.append(sel);
    Object.assign(sel.style, {
      left: `${Math.max(8, Math.min(r.left + r.width / 2 - sel.offsetWidth / 2, innerWidth - sel.offsetWidth - 8))}px`,
      top: `${r.top > 100 ? r.top - 42 : r.bottom + 8}px`,
    });
    sel.onpointerdown = x => x.preventDefault();
    sel.onclick = x => {
      const t = x.target.closest('[data-t]')?.dataset.t;
      if (!t) return;
      if (t === 'ask') {
        pick(`q${m.n}:${words.slice(0, 40)}`, { kind: 'quote', text: words.slice(0, 1200), by: m.from, n: m.n });
        text.focus();
      } else act('pin', { kind: t, text: words.slice(0, 600), n: m.n }).then(() => note('On the board'));
      g.removeAllRanges();
      hideSel();
    };
  });
});

/* ---------- live updates ---------- */
let catalogNews = 0; // how often it was said who is connected
async function start(first) {
  const at = catalogNews,
    s = await api('state');
  if (at !== catalogNews) s.catalog = S.catalog; // said while this was on its way, so it is newer
  if (S.pane) {
    Object.assign(S, { settings: s.settings, usage: s.usage, catalog: s.catalog ?? S.catalog });
    S.threads.clear();
    for (const t of s.threads) S.threads.set(t.id, t);
    await open(heading ?? location.hash.slice(1), !first);
    return parent.room.deck.ready(window.frameElement);
  }
  if (s.guest) enter(s.guest);
  if (s.setup && !S.side) {
    S.settings = s.settings;
    S.catalog = s.catalog;
    return (await import('./setup.js')).welcome(t => {
      location.hash = t.id;
      start(true);
    });
  }
  S.settings = s.settings;
  S.usage = s.usage;
  drawUsage();
  drawMe();
  S.catalog = s.catalog ?? S.catalog;
  S.threads.clear();
  S.sides.clear();
  for (const t of s.sides) S.sides.set(t.id, t);
  if (S.side) {
    await open(location.hash.slice(1), !first);
    if (first) text.focus();
    return;
  }
  for (const t of s.threads) S.threads.set(t.id, t);
  const want =
    [restore(first), heading, S.cur?.id, location.hash.slice(1), store.last].find(id => S.threads.has(id)) ??
    [...S.threads.values()].filter(t => !t.archived && !t.room && !t.dm).sort((a, b) => b.at.localeCompare(a.at))[0]
      ?.id;
  if (want) await open(want, !first);
  else if (first) await DO.new();
  badge();
  drawSide();
}
const events = wire(),
  on = (t, f) => events.addEventListener(t, e => f(e.data)),
  here = (t, f) =>
    on(t, d => {
      if (S.cur && d.thread === S.cur.id) f(d);
    }),
  group = (t, f) =>
    on(t, d => {
      if (S.cur && d.thread === groupOf(S.cur).id) f(d);
    }),
  into = (l, x) => {
    const i = l.findIndex(y => y.id === x.id);
    if (i < 0) l.push(x);
    else l[i] = { ...l[i], ...x };
  };
let started = false;
let slow;
events.addEventListener('hello', () => {
  clearInterval(slow);
  slow = 0;
  link.up();
  start(!started).catch(e => note(e.message));
  started = true;
});
events.onerror = async () => {
  if (S.guest && events.readyState === 2) return gone();
  link.down = true;
  if (S.pane) return;
  if (started) slow ||= setInterval(() => note('Huddl is restarting. What you click waits a moment.'), 1500);
};
const waiting = new Map(),
  stateOf = new Map();
let frame = 0;
const flush = () => {
    frame = 0;
    let changed = false;
    for (const v of waiting.values()) {
      if (v.thread !== S.cur?.id) continue;
      const i = S.cur.live.findIndex(x => x.id === v.id);
      if (i < 0) S.cur.live.push(v);
      else S.cur.live[i] = v;
      const k = `${S.cur.id} ${v.state} ${v.opened?.length} ${v.error ?? ''}`;
      if (stateOf.get(v.id) !== k) {
        stateOf.set(v.id, k);
        changed = true;
      }
      drawLive(v);
    }
    waiting.clear();
    if (changed) atFrame(drawPeople, drawActivity, drawTools, drawHead);
  },
  now = () => {
    if (waiting.size) {
      cancelAnimationFrame(frame);
      flush();
    }
  };
here('seat', v => {
  waiting.set(v.id, v);
  frame ||= requestAnimationFrame(flush);
});
here('message', ({ message: m }) => {
  if (byNumber(m.n)) return;
  now();
  S.cur.messages.push(m);
  if (mine(m)) {
    scroll.stick = true;
    arrived(S.cur.id, m);
  }
  hello();
  place(m, true);
  if (mine(m) && look('follow') === 'off') $('feed').scrollTop = $('feed').scrollHeight;
  if (m.reports)
    for (const x of S.cur.messages) if (x !== m && x.reports?.some(id => m.reports.includes(id))) updateExtras(x.n);
  if (m.reply) redrawAsks();
  atFrame(drawBoard, drawTools, drawDigest);
  markSeen();
});
here('brought', d => old().then(p => p.changed(d)));
here('act', ({ act: a }) => {
  const i = S.cur.acts.findIndex(x => x.id === a.id);
  if (i < 0) S.cur.acts.push(a);
  else S.cur.acts[i] = a;
  placeAct(a);
  helperDone(a);
  const v = S.cur.live.find(v => v.id === a.by);
  if (busyState(v)) drawLive(v);
  atFrame(drawNeeds, drawActivity, drawPeople, drawTools);
});
here('flow', d => flow(d.id, d.out));
here('handing', d => {
  const s = seat(d.id);
  if (s)
    note(
      d.on
        ? `${s.name}: ${modelName(d.from, d.was)} is handing over to ${modelName(s.provider, s.model)}`
        : `${s.name} is now ${modelName(s.provider, s.model)}`,
    );
});
const told = new Set();
on('act', ({ thread, act: a }) => {
  if (a.state !== 'waiting' || S.side || S.pane || told.has(a.id)) return;
  told.add(a.id);
  const who = (S.threads.get(thread) ?? S.sides.get(thread))?.seats.find(s => s.id === a.by)?.name ?? 'Someone',
    title = `${who} wants to ${KINDS[a.kind][1]}`,
    body = a.why || a.title;
  tell('ask', { title, body, thread: S.sides.get(thread)?.side ?? thread });
});
on('act', ({ act: a }) => {
  if (['done', 'failed', 'stopped'].includes(a.state) && a.kind !== 'past' && a.kind !== 'room') {
    filesChanged();
    codeChanged();
  }
});
on('shell', shellSaid);
on('message', ({ thread, message: m }) => {
  /* the other person in a shared thread wrote */ if (
    m.from === 'user' &&
    !S.pane &&
    (S.guest ? !m.who : m.who) &&
    !S.side
  )
    tell('guest', { title: S.guest ? S.guest.me : m.who, body: (m.text || 'Sent a file').slice(0, 160), thread });
  if (m.reports?.length || m.text?.includes('```')) filesChanged();
});
on('report', ({ thread, look: own, report: r }) => {
  filesChanged();
  const l = (S.cur?.id === thread ? S.cur : (S.threads.get(thread) ?? S.sides.get(thread)))?.reports;
  if (l) {
    const i = l.findIndex(x => x.id === r.id);
    if (i < 0) l.push(r);
    else l[i] = r;
  }
  if (S.cur?.id === thread) for (const m of S.cur.messages) if (m.reports?.includes(r.id)) updateExtras(m.n);
  drawReports();
  renewed(thread, r.id, own);
});
here('board', d => {
  const b = S.cur.board;
  if (d.op === 'add') {
    if (!b.some(i => i.id === d.item.id)) b.push(d.item);
  } else if (d.op === 'remove') S.cur.board = b.filter(i => i.id !== d.id);
  else for (const i of b) if (d.ids.includes(i.id)) i.done = d.done;
  drawBoard();
});
here('digest', d => {
  S.cur.digest = d.digest;
  drawDigest(false);
});
here('reaction', ({ n, by, kind }) => {
  S.cur.reactions = [...S.cur.reactions.filter(r => !(r.n === n && r.by === by)), { n, by, kind }];
  updateExtras(n);
});
const wasBusy = new Set(),
  ring = d => {
    if (S.pane) return;
    if (d.summary.busy) return wasBusy.add(d.thread);
    if (!wasBusy.delete(d.thread)) return;
    const s = d.summary,
      kind = s.dm ? 'dm' : s.cards ? 'question' : 'done';
    if (s.asks) return;
    tell(kind, {
      title: s.title,
      body: s.dm
        ? 'Sent you a private message.'
        : s.cards
          ? 'Has a question for you.'
          : s.side
            ? 'Answered you on the side.'
            : 'Everyone has finished talking.',
      thread: s.side && !s.dm ? s.side : d.thread,
    });
  };
on('thread', d => {
  if (S.side ? d.thread !== S.cur?.id : d.summary.side && !d.summary.dm) {
    if (!S.side && !S.pane) {
      d.summary.archived ? S.sides.delete(d.thread) : S.sides.set(d.thread, d.summary);
      drawAsides();
      ring(d);
    }
    return;
  }
  S.threads.set(d.thread, { ...S.threads.get(d.thread), ...d.summary });
  if (d.summary.title) renamed(d.thread, d.summary.title);
  if (d.summary.archived && S.deck?.has(d.thread)) S.deck.leave(d.thread);
  if (d.summary.room?.work && d.summary.room.from === S.cur?.id) sites(d.thread);
  if (S.cur?.id === d.thread) {
    Object.assign(S.cur, d.summary, {
      mode: d.mode,
      depth: d.depth,
      files: d.files,
      web: d.web,
      hands: d.hands,
      rooms: d.rooms,
      split: d.split,
      pair: d.pair,
      builder: d.builder,
      designer: d.designer,
      further: d.further,
      full: d.full,
      trust: d.trust,
      access: d.access,
      memory: d.memory,
      voices: d.voices,
      folder: d.folder,
      own: d.own,
    });
    atFrame(drawActivity, drawHead, drawTools, drawPeople, drawMap);
  } else if (S.cur && !S.side && (d.summary.room?.from ?? d.thread) === (S.cur.room?.from ?? S.cur.id))
    atFrame(drawPeople);
  if (!S.side && !d.summary.room) {
    const had = S.threads.get(d.thread)?.rung ?? -1;
    if (d.summary.dm && !d.summary.busy && d.summary.last !== 'user' && d.summary.count > had) wasBusy.add(d.thread);
    if (d.summary.dm) S.threads.get(d.thread).rung = d.summary.count;
    ring(d);
  }
  if (document.hidden && S.cur && !S.side) sign();
  badge();
  atFrame(drawSide);
});
here('trace', ({ group }) => {
  now();
  onTrace(group);
  touch();
  touchTasks();
});
on('trace', d => {
  const t = d.did && d.thread !== S.cur?.id && S.threads.get(d.thread);
  if (t) {
    t.did = d.did;
    if (t.room?.from === S.cur?.id) touch();
  }
});
here('queue', ({ queue }) => {
  S.cur.queue = queue;
  drawQueue();
  drawTools();
});
here('pins', ({ pins }) => {
  S.cur.pins = pins;
  drawPins(true);
});
document.addEventListener('tojob', e => {
  openTab('board');
  if (e.detail) {
    showBoard();
    showCard(e.detail);
  }
});
// Something they said before, put above the message box: what they write next is about that.
document.addEventListener('about', e => {
  if (!picked.has(e.detail.key)) pick(e.detail.key, e.detail.item);
  text.focus();
});
document.addEventListener('tomessage', e => DO.goto({ dataset: { n: e.detail } }));
document.addEventListener('toroom', e => DO.open({ dataset: { id: e.detail } }));
document.addEventListener('tasks', () => drawBoard());
here('later', ({ later }) => {
  S.cur.later = later;
  drawBoard();
});
group('build', ({ build }) => {
  S.cur.build = build;
  drawBoard();
  drawHead();
});
group('job', ({ job, pass }) => {
  into((S.cur.jobs ??= []), job);
  if (pass) (S.cur.passes ??= []).push(pass);
  worked(job, pass);
  drawHead();
  liveDot();
  drawBoard();
  drawTools();
  drawPeople();
  drawDigest();
});
group('sheet', ({ sheet }) => {
  const was = S.cur.sheets?.find(x => x.id === sheet.id);
  into((S.cur.sheets ??= []), sheet);
  sheetChanged(sheet, was);
  marksChanged();
});
here('shown', ({ shown }) => {
  now();
  into((S.cur.shown ??= []), shown);
  onShown(shown, id => {
    const v = S.cur.live.find(v => v.id === id);
    if (v && busyState(v)) drawLive(v);
  });
});
here('skip', ({ ns }) => {
  S.cur.skipped = [...new Set([...(S.cur.skipped ?? []), ...ns])];
  drawTools();
  drawBoard();
});
here('asked', ({ n, ...d }) => {
  const m = byNumber(n);
  if (m) {
    Object.assign(m, d);
    redrawAsks();
    drawTools();
  }
});
here('takes', ({ n, takes, room }) => {
  const m = byNumber(n);
  if (m) {
    m.takes = takes;
    if (room) m.room = room;
    updateExtras(n);
    worked({}, null, n);
  }
});
on('links', d => document.dispatchEvent(new CustomEvent('links', { detail: d })));
on('memory', d => document.dispatchEvent(new CustomEvent('memory', { detail: d.items })));
on('usage', d => {
  newlyHeld(S.usage, d.usage);
  S.usage = d.usage;
  drawUsage();
});
on('catalog', d => {
  catalogNews++;
  S.catalog = d.catalog;
  drawPeople();
  if (S.cur && !S.cur.messages.length) hello();
});
on('guests', () => drawGuest(true));
document.addEventListener('guest', () => drawPeople());
on('settings', d => {
  const was = JSON.stringify(S.settings?.me);
  S.settings = d.settings;
  drawPeople();
  if (JSON.stringify(S.settings.me) !== was) drawMe();
});
on('problem', d => S.pane || note(d.text));
here('reload', () => heading === S.cur.id && open(S.cur.id, true));
whileSeen(30_000, () => {
  drawSide();
  badge();
  if (S.cur?.seats.some(s => s.ice)) {
    drawHead();
    drawPeople();
    drawMap();
  }
});
document.addEventListener('visibilitychange', markSeen);

/* ---------- the window ---------- */
const TAB = { recap: 'digest' },
  ICON = {
    new: 'square-pen',
    settings: 'settings',
    sheet: 'keyboard',
    side: 'panel-left',
    panel: 'panel-right',
    only: 'maximize',
    theme: 'moon',
    next: 'arrow-down',
    prev: 'arrow-up',
    needs: 'circle-question-mark',
    pin: 'pin',
    rename: 'pencil',
    archive: 'archive',
    stop: 'square',
    write: 'pencil',
    within: 'search',
    copylast: 'copy',
    more: 'repeat-2',
    digest: 'notebook-text',
    folder: 'folder-open',
    newproject: 'folder-plus',
    asides: 'message-circle',
    terminal: 'terminal',
    studio: 'code-xml',
    open: 'file-text',
  };
const can = id =>
    id in CODE_CMD
      ? canCode(id)
      : id === 'studio'
        ? canWatch()
        : ['code', 'preview'].includes(id)
          ? hasCode()
          : id === 'open'
            ? !!S.cur?.folder
            : true,
  both = f => {
    closeIf();
    return f();
  };
const own = () => S.threads.get(S.cur?.id),
  keep_ = p => {
    const t = own();
    if (!t || S.cur.dm) return;
    Object.assign(t, p);
    drawSide();
    api(`threads/${t.id}`, p).catch(e => note(e.message));
  };
const CMD = {
  new: () => DO.new(),
  newproject: () => S.guest || both(DO.newProject),
  find: palette,
  settings: () => (settingsOpen() ? closeSettings() : openSettings()),
  sheet: () => openSettings('keys'),
  stop: () => S.cur && (inAside() ? inAside().command('stop') : act('stop')),
  side: () => both(side),
  panel: () => both(() => DO.panel()),
  asides: () => both(() => asides($('sideBtn').offsetParent ? $('sideBtn') : $('text'))),
  ...Object.fromEntries(
    Object.keys(TABS).map(t => [
      t === 'digest' ? 'recap' : t,
      () => (can(t) ? openTab(t) : note('That opens in a thread with a folder.')),
    ]),
  ),
  pin: () => {
    const t = own();
    if (!t || S.cur.dm) return;
    keep_({ pinned: !t.pinned });
    note(t.pinned ? 'Pinned to the top' : 'Unpinned');
  },
  rename: () => {
    if (!S.cur?.dm) both(() => (S.deck ? S.deck.rename(S.cur.id) : rename(S.cur.id, $('title'))));
  },
  archive: () => {
    if (S.cur && !S.cur.dm && !S.cur.room) both(() => putAway([S.cur.id]));
  },
  write: () => both(() => text.focus()),
  within: () => both(() => findInFile() || findIn()),
  top: () => both(() => S.cur?.messages.length && go(S.cur.messages[0].n)),
  latest: () => both(latest),
  more: () => {
    if (S.cur?.messages.length) both(() => DO.more());
  },
  digest: () =>
    both(() => {
      if (S.cur?.messages.length) {
        panel(true);
        PANEL.digest();
      }
    }),
  folder: () =>
    both(() => {
      if (!S.side && !S.cur.dm) DO.folder(text);
    }),
  terminal: () =>
    both(() => {
      if (!S.side && !S.guest) DO.shell();
    }),
  studio: () => both(() => (canWatch() ? DO.studio() : note('That opens in a thread with a folder.'))),
  open: () => both(() => DO.openFile()),
  pinlast: () => both(() => pinLast()),
  ...PANE_CMD,
  ...CODE_CMD,
};
for (const [t, [, , n]] of Object.entries(TABS)) if (n) CMD[n] = CMD[t === 'digest' ? 'recap' : t];
CMD[5] = CMD.asides;
const NUMBER = Object.fromEntries([
  ...Object.entries(TABS)
    .filter(([, v]) => v[2])
    .map(([t, v]) => [v[2], t === 'digest' ? 'recap' : t]),
  [5, 'asides'],
]);
window.huddlZoom = stageKey;
document.addEventListener('show-canvas', () => openTab('canvas'));
document.addEventListener('preview-port', () => openTab('preview'));
window.room = {
  native,
  oddEnter: name => note(`${name} pressed Enter while you were typing, so nothing was sent.`),
  command: c => run(NUMBER[c] ?? c),
  open: id => S.threads.has(id) && both(() => open(id)),
  files: p => S.cur && (inAside() ? inAside().files(p) : addPaths(p)),
  closeAside,
};
startComfort({ commands: CMD, open: id => both(() => open(id)) });
if (S.inApp)
  document.addEventListener('mousedown', e => {
    if (e.button === 0 && e.target.closest(S.pane ? '.when-hidden' : '.drag') && !e.target.closest('button,input,a'))
      native(e.detail === 2 ? 'zoom' : 'drag');
  });
const widen = w => {
  const v = Math.round(Math.max(290, Math.min(w, innerWidth * 0.62, 1100)));
  document.documentElement.style.setProperty('--panel', `${v}px`);
  return v;
};
widen(+store.panelWidth || 360);
$('grip').addEventListener('pointerdown', e => {
  const x = e.clientX,
    w = $('room').offsetWidth;
  $('grip').setPointerCapture(e.pointerId);
  document.body.classList.add('dragging');
  let to = w,
    due = 0;
  $('grip').onpointermove = m => {
    to = w + (x - m.clientX) * (look('flip') === 'on' ? -1 : 1);
    due ||= requestAnimationFrame(() => {
      due = 0;
      widen(to);
    });
  };
  $('grip').onpointerup = $('grip').onpointercancel = () => {
    cancelAnimationFrame(due);
    $('grip').onpointermove = $('grip').onpointerup = $('grip').onpointercancel = null;
    store.panelWidth = widen(to);
    document.body.classList.remove('dragging');
    drawRoom();
    drawMap();
  };
});
document.addEventListener('dress', dressShell);
document.addEventListener('widths', () => {
  drawRoom();
  drawMap();
});
// What only one thread has. Letting them do more in a thread shared with someone else is asked about first, the same as in the thread itself.
startThread({
  change: async (k, v) => {
    if (
      (k === 'access' && v !== 'look' && accessOf(S.cur) === 'look' && !(await sureWith('run things on this Mac'))) ||
      (k === 'files' && v && !(await sureWith('read files on this Mac')))
    )
      return false;
    patch(k === 'access' ? accessPatch(v) : { [k]: v });
    if (k === 'access') drawPeople();
  },
});
document.addEventListener('keydown', e => {
  if (e.key.toLowerCase() === 'p' && cmdKey(e) && e.shiftKey && !e.altKey) {
    e.preventDefault();
    pinLast();
  }
});
startPerson({ open, accounts: () => openSettings('link') });
startPalette({ DO, ICON, TAB, can, open, openAside, patch, startAside });
startRight({ DO, may, editSeat, leave, clip });
// Several threads side by side. After one pane is left again, its draft and files are read back from where it kept them.
const back = async id => {
  waitingFiles.clear();
  text.value = S.cur ? (store.getItem(`draft:${S.cur.id}`) ?? '') : '';
  grow();
  scroll.stick = true;
  await open(id, true);
};
if (S.pane) {
  window.room.pane = startPane({ DO, open, insert, upload: uploadAll, paths: addPaths, studio: drawStudio });
  addEventListener('storage', e => {
    if (S.cur && e.key === `files:${S.cur.id}`) {
      waitingFiles.delete(S.cur.id);
      drawAdded();
      drawTools();
    }
  });
} else if (!S.side)
  window.room.deck = startDeck({
    DO,
    open,
    events,
    seen,
    zoom,
    back,
    picks: () => [...picked],
    takePicks,
    pick: () => palette(true),
    arrived: () => {
      drawStudio();
      drawShell();
      drawSide();
    },
  });
const putAway = ids => {
  const was = S.cur?.id,
    kept = S.deck?.leave(...ids);
  for (const id of ids) {
    const t = S.threads.get(id);
    if (!t) continue;
    t.archived = true;
    api(`threads/${id}`, { archived: true }).catch(e => note(e.message));
  }
  drawSide();
  note(ids.length > 1 ? `${ids.length} threads archived` : 'Archived', {
    label: 'Undo',
    run: () => {
      for (const id of ids) {
        const t = S.threads.get(id);
        if (!t) continue;
        t.archived = false;
        api(`threads/${id}`, { archived: false }).catch(e => note(e.message));
      }
      drawSide();
      if (ids.includes(was)) open(was);
    },
  });
  if (!kept && (ids.includes(S.cur?.id) || ids.includes(S.cur?.room?.from))) {
    const n = [...S.threads.values()]
      .filter(x => !x.archived && !x.room && !x.dm)
      .sort((x, y) => y.at.localeCompare(x.at))[0];
    n ? open(n.id) : DO.new();
  }
};
startSide({
  direct,
  seen,
  go: { dm: makeDm, new: folder => DO.new({ dataset: folder ? { folder } : {} }), archive: putAway },
});
if (store.side === 'off') document.body.classList.add('noside');
if (store.panel === 'off' || innerWidth <= 1000) document.body.classList.add('noroom');
if (!S.pane) tab(TABS[store.tab] ? store.tab : 'board');
// The map is told last, once everything above knows.
for (const type of ['trace', 'act', 'message', 'seat', 'job', 'thread']) on(type, d => mapHears(type, d));
startUpdates(window.huddl?.update);
