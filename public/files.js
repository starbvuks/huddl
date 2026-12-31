// The Files tab: everything this thread and its rooms made, newest first, so nothing gets lost in the talk.
import { shaped, stage } from './stage.js';
import { ib, loader, S, $, esc, ui, note, ago, api, setHtml, store } from './core.js';
import { plain } from './paper.js';
import { closeReport, openReport } from './reports.js';
import { bar as top, reading } from './reading.js';
import { drawProject, watchProject } from './project.js';
import { commentable } from './onpic.js';
import { blocks } from './md.js';
import { go, render, sealed } from './chat.js';
let all = [],
  of = null,
  view = 'all',
  find = '',
  more = {},
  due = 0,
  turn = 0,
  on = false,
  state = 'none';
const FIRST = { doc: 8, live: 6, media: 9, other: 6 },
  KIND = { doc: 'Documents', live: 'Interactive', media: 'Pictures and media', other: 'Other files' };
const PIC = /^(png|jpe?g|gif|webp|avif|heic|svg|bmp)$/,
  CLIP = /^(mp4|m4v|mov|webm)$/,
  SOUND = /^(mp3|wav|m4a|aac|flac|ogg)$/,
  TEXT = /^(md|txt|csv)$/,
  SHEET = /^(xlsx?|csv|numbers|ods)$/;
const src = f => `/api/threads/${S.cur.id}/made/${f.id}`,
  size = n =>
    n < 1000 ? `${n} B` : n < 1e6 ? `${Math.round(n / 1000)} KB` : `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`;
const icon = f =>
  ui[
    f.type === 'drawing'
      ? 'sparkles'
      : f.type === 'report'
        ? 'file-text'
        : PIC.test(f.ext)
          ? 'image'
          : CLIP.test(f.ext)
            ? 'play'
            : SOUND.test(f.ext)
              ? 'audio-lines'
              : SHEET.test(f.ext)
                ? 'table'
                : f.cat === 'other'
                  ? 'folder-open'
                  : 'file-text'
  ];
const group = () => {
  let id = S.cur?.id;
  for (let i = 0; i < 5; i++) {
    const t = S.cur?.id === id ? S.cur : (S.threads.get(id) ?? S.sides.get(id));
    const up = t?.side || t?.room?.from;
    if (!up) break;
    id = up;
  }
  return id;
};
const key = () => `made:${group()}`,
  fresh = f => f.at > (store[key()] ?? '');
let since = '';
const had = new Map(); // what each thread had last time: there at once, brought up to date right after
export async function warmFiles() {
  const id = S.cur?.id,
    g = S.cur && group();
  if (!id || S.side || S.pane || had.has(g) || (of === g && state === 'here')) return;
  const got = await api(`threads/${id}/made`).catch(() => null);
  if (got && !had.has(g)) {
    had.set(g, got);
    if (of === g && state === 'none') {
      all = got;
      state = 'here';
      draw();
    }
  }
}
async function load() {
  const id = S.cur?.id,
    g = S.cur && group(),
    mine = ++turn;
  if (!id) return;
  try {
    const got = await api(`threads/${id}/made`);
    had.set(g, got);
    if (mine !== turn || S.cur?.id !== id) return;
    all = got;
    state = 'here';
  } catch {
    if (mine === turn && state !== 'here') state = 'failed';
  }
  store[key()] ??= new Date().toISOString();
  draw();
}
// Several things can finish in the same second; the list is read once for all of them.
export function filesChanged() {
  if (due || S.pane) return;
  due = setTimeout(() => {
    due = 0;
    load();
  }, 1500);
}
export function drawFiles(shown) {
  const first = shown && !on;
  on = shown;
  watchProject(shown);
  if (!S.cur || S.side) return;
  const g = group();
  if (g !== of) {
    of = g;
    const h = had.get(g);
    all = h ?? [];
    state = h ? 'here' : 'none';
    more = {};
    find = '';
    view = 'all';
    load();
  } else if (first) load();
  if (first) since = store[key()] ?? new Date().toISOString();
  draw();
}
const hit = f =>
  (view === 'all' || f.cat === view) &&
  (!find || `${f.title} ${f.name ?? ''} ${f.place} ${f.folder ?? ''}`.toLowerCase().includes(find.toLowerCase()));
const meta = f =>
  [
    f.type === 'report'
      ? { resume: 'CV', letter: 'Letter', report: 'Report' }[f.layout]
      : f.type === 'drawing'
        ? f.cat === 'live'
          ? 'Interactive'
          : 'Drawing'
        : `${f.ext.toUpperCase()}, ${size(f.size)}`,
    f.name,
    ago(f.at) === 'now' ? 'just now' : ago(f.at),
    f.place && `${f.private ? '' : 'in '}${f.place}`,
  ]
    .filter(Boolean)
    .map(esc)
    .join('<i>·</i>');
const attrs = f => `data-do="fileOpen" data-id="${esc(f.id)}" data-t="${f.thread}"`,
  quick = f =>
    `<div class="quick">${f.type === 'file' ? `<button class="ib sm" data-do="fileShow" data-id="${f.id}" data-tip="Show in Finder" aria-label="Show in Finder">${ui['folder-open']}</button>` : ''}${f.type === 'report' ? `<button class="ib sm" data-do="reportSave" data-id="${f.id}" data-t="${f.thread}" data-tip="Save" aria-label="Save">${ui.download}</button>` : ''}${f.n ? `<button class="ib sm" data-do="fileTalk" data-n="${f.n}" data-t="${f.thread}" data-tip="Go to the message" aria-label="Go to the message">${ui['message-circle']}</button>` : ''}</div>`;
const row = f =>
  `<div class="item made" ${attrs(f)} role="button" tabindex="0" title="${esc(f.folder ? `${f.folder}/${f.title}` : f.title)}"><span class="tile">${icon(f)}</span><div class="grow"><div class="words cut">${esc(f.title)}</div><div class="meta cut">${f.at > since && on ? '<b class="new">New</b>' : ''}${meta(f)}</div></div>${quick(f)}</div>`;
const tile = f =>
  `<div class="madepic" ${attrs(f)} role="button" tabindex="0" title="${esc(f.title)}">${f.svg || (f.type === 'file' && PIC.test(f.ext)) ? `<img ${f.svg ? 'class="whole"' : ''} src="${f.svg ? `data:image/svg+xml,${encodeURIComponent(f.svg)}` : `${src(f)}?${+new Date(f.at)}`}" alt="" decoding="async">` : `<span class="ph">${icon(f)}</span>`}<span class="cap cut">${esc(f.title)}</span>${quick(f)}</div>`;
let bar = null;
export function filesBar(ib, segs) {
  bar = [ib, segs];
}
function draw() {
  const news = all.filter(fresh).length;
  setHtml($('tabs').querySelector('[data-v=files] .badge'), !on && news ? String(Math.min(99, news)) : '');
  if (!on || !S.cur) return;
  if (!document.hidden) store[key()] = all[0]?.at > (store[key()] ?? '') ? all[0].at : (store[key()] ?? '');
  const n = c => all.filter(f => f.cat === c).length,
    typed = document.activeElement?.id === 'findFile';
  if (bar)
    setHtml(
      $('paneBar'),
      `${bar[1]('filesView', view, [['all', 'All', all.length], ['doc', n('live') && n('other') ? 'Docs' : 'Documents', n('doc')], ...(n('live') ? [['live', n('media') && n('other') ? 'Live' : 'Interactive', n('live')]] : []), ...(n('media') || view === 'media' || !n('live') ? [['media', 'Media', n('media')]] : []), ...(n('other') ? [['other', 'Other', n('other')]] : [])])}<span class="grow"></span>${bar[0]('plus', 'New document', 'data-do="newDoc"')}`,
    );
  const l = all.filter(hit),
    part = cat => {
      const x = l.filter(f => f.cat === cat);
      if (!x.length) return '';
      const cap = view === cat || find ? 60 : FIRST[cat],
        k = cap + (more[cat] ?? 0),
        some = x.slice(0, k),
        rest = x.length - some.length;
      return `<section class="group"><header>${KIND[cat]}<span class="n">${x.length}</span></header><div class="${cat === 'media' ? 'madepics' : 'list'}">${some.map(cat === 'media' ? tile : row).join('')}</div>${rest ? `<button class="btn plain moreFiles" data-do="filesMore" data-v="${cat}">Show ${Math.min(rest, 60)} more</button>` : ''}</section>`;
    };
  if (!$('findFile')) {
    $('files').innerHTML =
      `<label class="find">${ui.search}<input id="findFile" type="search" placeholder="Find by name, person or room" autocomplete="off" spellcheck="false"></label><div id="project" hidden></div><div id="fileList"></div>`;
    drawProject();
  }
  const box = $('findFile');
  if (!typed && box.value !== find) box.value = find;
  box.parentElement.hidden = all.length < 6;
  box.oninput = () => {
    find = box.value.trim();
    more = {};
    draw();
  };
  setHtml(
    $('fileList'),
    l.length
      ? ['doc', 'live', 'media', 'other'].map(part).join('')
      : state === 'none'
        ? loader()
        : `<div class="empty">${ui['folder-open']}<b>${state === 'failed' ? 'The list could not be read' : find || view !== 'all' ? 'Nothing like that here' : 'Nothing made yet'}</b><span>${state === 'here' && !find && view === 'all' ? `Documents, pictures, drawings and files they make land here${S.guest ? '' : ', from this thread and all of its rooms'}.` : ''}</span>${state === 'here' && !all.length ? '<button class="btn" data-do="newDoc">Ask for a document</button>' : ''}</div>`,
  );
}
/* ---------- looking at one ---------- */
const get = b =>
    all.find(f => f.id === b.dataset.id && (!b.dataset.t || f.thread === b.dataset.t || f.type === 'file')),
  when = f => (ago(f.at) === 'now' ? 'just now' : ago(f.at)),
  // The name in the bar, and what can be done with it.
  head = f =>
    top(
      `<b class="cut">${esc(f.title)}</b><small class="cut">${when(f)}</small><span class="grow"></span>${f.type === 'drawing' ? `<button class="btn" data-do="fileTalk" data-n="${f.n}" data-t="${f.thread}">See it in the chat</button>` : `${ib('folder-open', 'Show in Finder', `data-do="fileShow" data-id="${f.id}"`)}<button class="btn" data-do="fileApp" data-id="${f.id}">Open in its app</button>`}`,
    );
const line = t => esc(plain(t)),
  body = b =>
    b.t === 'h'
      ? `<h${Math.min(4, b.d + 1)}>${line(b.text)}</h${Math.min(4, b.d + 1)}>`
      : b.t === 'list'
        ? `<ul>${b.items.map(i => `<li style="margin-left:${i.d * 20}px">${line(i.text)}</li>`).join('')}</ul>`
        : b.t === 'code'
          ? `<pre><code>${esc(b.text)}</code></pre>`
          : b.t === 'quote'
            ? `<blockquote>${b.blocks.map(body).join('')}</blockquote>`
            : b.t === 'hr'
              ? '<hr>'
              : b.t === 'table'
                ? `<div class="wide"><table><thead><tr>${b.head.map(c => `<th>${line(c)}</th>`).join('')}</tr></thead><tbody>${b.rows.map(r => `<tr>${r.map(c => `<td>${line(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
                : `<p>${line(b.text)}</p>`;
// The real thing, working, in the large view. What it sends goes to the room it came from, as an answer to the message it was in.
async function use(f) {
  const wanted = reading(f.title),
    r = await fetch(src({ ...f, thread: f.thread }).replace(S.cur.id, f.thread)).catch(() => null),
    text = r?.ok && (await r.text());
  if (!wanted()) return;
  if (!r?.ok) return FDO.fileTalk({ dataset: { n: f.n, t: f.thread } });
  setHtml(
    $('reader'),
    `${head(f)}<div class="scroll stagey"><article tabindex="-1"><div class="inuse" data-n="${f.n}" data-t="${f.thread}"></div></article></div>`,
  );
  $('reader').hidden = false;
  render($('reader').querySelector('.inuse'), text);
  $('reader').querySelector('article').focus({ preventScroll: true });
}
const picture = (f, at) => hang(at, f.title, head(f));
/** A picture, as large as there is room, to look at and to talk about. */
export function hang(at, name, top_ = top(`<b class="cut">${esc(name)}</b><span class="grow"></span>`)) {
  reading()();
  talk?.close();
  setHtml(
    $('reader'),
    `${top_}<div class="wallbox"><div class="wall"><div class="sheetframe"><img src="${esc(at)}" alt="${esc(name)}" draggable="false"></div></div></div>`,
  );
  $('reader').hidden = false;
  $('reader').classList.add('shaped', 'coming');
  const box = $('reader').querySelector('.wall'),
    img = box.querySelector('img'),
    bar = document.createElement('div'),
    s = stage({
      box,
      inner: img.parentElement,
      bar,
      dims: () => ({ w: img.naturalWidth, h: img.naturalHeight, most: 1 }),
      whole: true,
    });
  bar.className = 'zoomer';
  $('reader').querySelector('.top .grow').after(bar);
  s.drags = true;
  const here = () => {
    shaped($('reader'), { w: img.naturalWidth, h: img.naturalHeight });
    $('reader').classList.remove('coming');
    s.fit();
  };
  img.onload = here;
  if (img.complete) here();
  else setTimeout(() => img.isConnected && $('reader').classList.remove('coming'), 250);
  talk = commentable({ img, frame: img.parentElement, stage: s, within: box.parentElement, leave: closeReport });
}
// Escape puts away a comment first, then the picture.
let talk = null;
export const pictureEscape = () => !!talk?.escape();
document.addEventListener('reader-closed', () => {
  talk?.close();
  talk = null;
});
async function look(f) {
  const wanted = reading(f.title);
  let inside;
  if (PIC.test(f.ext)) return picture(f, `${src(f)}?${+new Date(f.at)}`);
  else if (CLIP.test(f.ext)) inside = `<video src="${src(f)}" controls autoplay></video>`;
  else if (SOUND.test(f.ext)) inside = `<audio src="${src(f)}" controls autoplay></audio>`;
  else {
    const r = await fetch(src(f)).catch(() => null);
    const t = r?.ok && (await r.text());
    if (!wanted()) return;
    if (!r?.ok) {
      closeReport();
      return app(f);
    }
    inside = f.ext === 'md' ? blocks(t).map(body).join('') : `<pre class="raw">${esc(t)}</pre>`;
  }
  if (!wanted()) return;
  const text = TEXT.test(f.ext);
  setHtml(
    $('reader'),
    `${head(f)}<div class="scroll ${text ? 'pages' : 'stagey'}">${text ? '<nav></nav>' : ''}<article tabindex="-1">${text ? `<h1>${esc(f.title)}</h1>` : ''}<div class="by"><span>${esc(f.folder || f.name)}</span></div>${inside}</article></div>`,
  );
  $('reader').hidden = false;
  $('reader').querySelector('article').focus({ preventScroll: true });
}
// Something attached to a message, read here: a page as the page it is, notes as notes, the rest as it is written. It is sealed off like every drawing.
async function attached({ id, t, name }) {
  const wanted = reading(name),
    at = `/api/threads/${t}/files/${id}`,
    r = await fetch(at).catch(() => null),
    text = r?.ok && (await r.text());
  if (!wanted()) return;
  if (!r?.ok) {
    closeReport();
    return note('That file could not be opened');
  }
  const page = /\.html?$/i.test(name),
    notes = /\.(md|markdown)$/i.test(name);
  setHtml(
    $('reader'),
    `${top(`<b class="cut">${esc(name)}</b><span class="grow"></span><a class="btn main" href="${at}" download="${esc(name)}">${ui.download}Save</a>`)}${page ? '<div class="paged"></div>' : `<div class="scroll ${notes ? 'pages' : 'stagey'}">${notes ? '<nav></nav>' : ''}<article tabindex="-1">${notes ? blocks(text).map(body).join('') : `<pre class="raw">${esc(text)}</pre>`}</article></div>`}`,
  );
  if (page)
    $('reader')
      .querySelector('.paged')
      .replaceChildren(sealed(text, name, true));
  $('reader').hidden = false;
  $('reader').querySelector('article, .btn')?.focus({ preventScroll: true });
}
const app = (f, how = 'open') => api(`threads/${S.cur.id}/made`, { id: f.id, do: how }).catch(e => note(e.message));
export const FDO = {
  filesView: b => {
    view = b.dataset.v;
    more = {};
    draw();
    $('files').scrollTop = 0;
  },
  filesMore: b => {
    more[b.dataset.v] = (more[b.dataset.v] ?? 0) + 60;
    draw();
  },
  fileOpen: b => {
    const f = get(b);
    if (!f) return;
    if (f.type === 'report') return openReport(f.thread, f.id);
    if (f.cat === 'live') return use(f);
    if (f.type === 'drawing') return FDO.fileTalk({ dataset: { n: f.n, t: f.thread } });
    if (PIC.test(f.ext) || CLIP.test(f.ext) || SOUND.test(f.ext) || TEXT.test(f.ext)) return look(f);
    closeReport();
    return app(f);
  },
  fileAt: async b => {
    const wanted = reading(b.dataset.path.split('/').at(-1));
    try {
      const r = await api(`threads/${S.cur.id}/made`, { do: 'find', path: b.dataset.path });
      if (!wanted()) return;
      if (!r?.id) return closeReport();
      if (!all.some(f => f.id === r.id)) all = r.item ? [...all, r.item] : await api(`threads/${S.cur.id}/made`);
      FDO.fileOpen({ dataset: { id: r.id } });
    } catch (e) {
      if (wanted()) closeReport();
      note(e.message);
    }
  },
  sharedOpen: b => attached(b.dataset),
  fileShow: b => {
    const f = get(b);
    if (f) app(f, 'show');
  },
  fileApp: b => {
    const f = get(b);
    if (f) app(f);
  },
  fileTalk: async b => {
    const n = +b.dataset.n;
    closeReport();
    if (b.dataset.t !== S.cur.id) {
      document.dispatchEvent(new CustomEvent('visit', { detail: { id: b.dataset.t, n } }));
      return;
    }
    go(n);
  },
};
