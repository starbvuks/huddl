// Reports: the card in the conversation, the list, and the page you read one on.
import { S, $, esc, ui, mark, menu, note, colorOf, seat, ago, byNumber, setHtml, api } from './core.js';
import { pieces, spans, plainText } from './md.js';
import { CSS, COLORS, FONTS, LAYOUTS, PAPERS, lay, lookOf, paper } from './paper.js';
import { show as popup } from './core.js';
import { bar, beneath, leave, reading } from './reading.js';
const mins = r =>
    r.look?.layout === 'resume'
      ? 'CV'
      : r.look?.layout === 'letter'
        ? 'Letter'
        : `${Math.max(1, Math.round(r.words / 220))} min read`,
  by = r => `<span class="who" style="--c:${colorOf(r.by)}">${mark(r)}</span>`;
export const reportsHere = () => {
  const c = S.cur;
  if (!c) return [];
  const rooms = c.side
    ? []
    : [...S.threads.values(), ...S.sides.values()].filter(t => t.side === c.id && t.room && t.reports?.length);
  return [
    ...(c.reports ?? []).map(r => ({ ...r, thread: c.id })),
    ...rooms.flatMap(t => t.reports.map(r => ({ ...r, thread: t.id, room: t.title }))),
  ].sort((a, b) => (b.at < a.at ? -1 : 1));
};
export const cards = m =>
  (m.reports ?? [])
    .map(id => S.cur.reports?.find(r => r.id === id))
    .filter(Boolean)
    .map(r =>
      S.cur.messages.at(-1)?.n > m.n && S.cur.messages.findLast(x => x.reports?.includes(r.id)).n > m.n
        ? `<button class="looked" data-do="report" data-id="${r.id}" data-t="${S.cur.id}">${ui['file-text']}<span class="cut">An earlier version of <em>${esc(r.title)}</em></span>${ui['chevron-right']}</button>`
        : `<div class="report"><button class="face" data-do="report" data-id="${r.id}" data-t="${S.cur.id}"><span class="sheet">${ui['file-text']}</span><span class="grow"><b>${esc(r.title)}</b>${m.text.trim() === r.summary ? '' : `<span class="sum">${esc(r.summary)}</span>`}<small>${mins(r)}${r.rev > 1 ? `, updated ${ago(r.at)}` : ''}</small></span></button><button class="btn sm" data-do="reportSave" data-id="${r.id}" data-t="${S.cur.id}">${ui.download}Save</button></div>`,
    )
    .join('');

/* ---------- reading one ---------- */
let open = null;
const inline = t =>
  spans(t)
    .map(s => {
      let h = esc(s.text).replaceAll('\n', '<br>');
      if (!s.code && !s.href && open.thread === S.cur?.id)
        h = h.replace(/(^|[^\w&])#(\d{1,6})\b/g, (all, pre, n) =>
          byNumber(+n) ? `${pre}<button class="ref" data-do="reportGoto" data-n="${n}">#${n}</button>` : all,
        );
      if (s.code) h = `<code>${h}</code>`;
      if (s.b) h = `<strong>${h}</strong>`;
      if (s.i) h = `<em>${h}</em>`;
      if (s.s) h = `<s>${h}</s>`;
      return s.href ? `<a href="${esc(s.href)}" target="_blank" rel="noopener noreferrer">${h}</a>` : h;
    })
    .join('');
function nested(items, d = 0) {
  // a flat list with depths, as real lists inside lists
  let out = '',
    i = 0;
  while (i < items.length) {
    const tag = items[i].n !== null ? 'ol' : 'ul',
      from = items[i].n;
    let rows = '';
    while (i < items.length && (items[i].d > d || (items[i].n !== null) === (tag === 'ol'))) {
      const it = items[i++],
        kids = [];
      while (i < items.length && items[i].d > d) kids.push(items[i++]);
      rows += `<li${it.done === undefined ? '' : ` class="tick${it.done ? ' on' : ''}"`}>${it.done === undefined ? '' : ui[it.done ? 'circle-check' : 'circle']}<div>${inline(it.text)}${kids.length ? nested(kids, d + 1) : ''}</div></li>`;
    }
    out += tag === 'ol' ? `<ol start="${from}">${rows}</ol>` : `<ul>${rows}</ul>`;
  }
  return out;
}
const draw = (b, i) =>
  b.t === 'h'
    ? `<h${b.d + 1} id="s${i}">${inline(b.text)}</h${b.d + 1}>`
    : b.t === 'hr'
      ? '<hr>'
      : b.t === 'code'
        ? `<pre><code>${esc(b.text)}</code></pre>`
        : b.t === 'quote'
          ? `<blockquote>${b.blocks.map(draw).join('')}</blockquote>`
          : b.t === 'list'
            ? nested(b.items)
            : b.t === 'table'
              ? `<div class="wide"><table><thead><tr>${b.head.map((c, k) => `<th${b.align[k] ? ` class="${b.align[k]}"` : ''}>${inline(c)}</th>`).join('')}</tr></thead><tbody>${b.rows.map(r => `<tr>${r.map((c, k) => `<td${b.align[k] ? ` class="${b.align[k]}"` : ''}>${inline(c.replace(/<br\s*\/?>/gi, '\n'))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
              : `<p>${inline(b.text)}</p>`;
const lookBtn = `<button class="btn" data-do="reportLook">${ui.palette}Layout</button>`;
// A CV or a letter is read on the pages it will be saved as.
function pages(r) {
  setHtml(
    $('reader'),
    `${bar(`<span class="grow"></span><button class="btn" data-do="reportAsk">${ui.reply}Ask for changes</button>${lookBtn}<button class="ib" data-do="reportCopy" data-tip="Copy as text" aria-label="Copy as text">${ui.copy}</button><button class="btn main" data-do="reportSave" data-id="${r.id}" data-t="${r.thread}">${ui.download}Save</button>`)}
<div class="scroll pages desk"><article tabindex="-1" aria-label="${esc(r.title)}"><div class="by">${by(r)}<b>${esc(r.name)}</b><span>${ago(r.at) === 'now' ? 'just now' : esc(new Date(r.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))}</span>${r.rev > 1 ? `<span>version ${r.rev}</span>` : ''}<span class="count"></span></div><div class="sheets"></div></article></div>`,
  );
  const host = $('reader').querySelector('.sheets'),
    key = JSON.stringify([r.text, r.look]);
  if (host._key === key) return;
  host._key = key;
  const p = paper(r),
    box = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
  box.innerHTML = `<style>${CSS} .paper { width: ${p.w}px; } .sheet { border-radius: 3px; box-shadow: 0 0 0 1px rgb(0 0 0 / .08), 0 10px 34px rgb(0 0 0 / .14); } .sheet + .sheet { margin-top: 26px !important; }</style>${p.html}`;
  const fit = () => {
    if (host.isConnected)
      box.querySelector('.paper').style.zoom = Math.min(1, (host.parentElement.clientWidth || p.w) / p.w);
  };
  document.fonts
    .load('16px InterV')
    .catch(() => {})
    .then(() => {
      if (!host.isConnected || host._key !== key) return;
      $('reader').hidden = false;
      const said = lay(box.querySelector('.paper'));
      fit();
      $('reader').querySelector('.count').textContent =
        `${said.pages} page${said.pages > 1 ? 's' : ''}${p.look.pages && said.pages > p.look.pages ? `, does not fit on ${p.look.pages}` : ''}`;
    });
  if (!host._watch) (host._watch = new ResizeObserver(fit)).observe(host.parentElement);
}
function show() {
  if (lookOf(open).layout !== 'report') return pages(open);
  const r = open,
    b = pieces(r.title, r.text),
    heads = b.map((x, i) => ({ ...x, i })).filter(x => x.t === 'h' && x.d === 1);
  setHtml(
    $('reader'),
    `${bar(`<span class="grow"></span><button class="btn" data-do="reportAsk">${ui.reply}Ask for changes</button>${lookBtn}<button class="ib" data-do="reportCopy" data-tip="Copy as text" aria-label="Copy as text">${ui.copy}</button><button class="btn main" data-do="reportSave" data-id="${r.id}" data-t="${r.thread}">${ui.download}Save</button>`)}
<div class="scroll pages"><nav>${
      heads.length > 2
        ? heads
            .map(
              h =>
                `<button data-do="reportJump" data-n="${h.i}">${esc(
                  spans(h.text)
                    .map(s => s.text)
                    .join(''),
                )}</button>`,
            )
            .join('')
        : ''
    }</nav><article tabindex="-1"><h1>${esc(r.title)}</h1><div class="by">${by(r)}<b>${esc(r.name)}</b><span>${ago(r.at) === 'now' ? 'just now' : esc(new Date(r.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))}</span><span>${mins(r)}</span>${r.rev > 1 ? `<span>version ${r.rev}</span>` : ''}</div>${b.map(draw).join('')}</article></div>`,
  );
}
async function load(thread, id) {
  const got = await api(`threads/${thread}/reports/${id}`);
  return { ...got, thread };
}
export const readerOpen = () => !$('reader').hidden;
export async function openReport(thread, id) {
  const wanted = reading(S.threads.get(thread)?.reports?.find(r => r.id === id)?.title);
  let got;
  try {
    got = await load(thread, id);
  } catch (e) {
    if (wanted()) closeReport();
    return note(e.message);
  }
  if (!wanted()) return;
  open = got;
  show();
  $('reader').hidden = false;
  $('reader').querySelector('.pages').scrollTop = 0;
  $('reader').querySelector('article').focus({ preventScroll: true });
}
$('reader').parentElement.addEventListener('beside', () => closeReport());
export function closeReport() {
  leave();
  if ($('reader').hidden) return;
  $('reader').hidden = true;
  beneath();
  $('reader')._html = null;
  $('reader').replaceChildren();
  open = null;
  document.dispatchEvent(new Event('reader-closed'));
  $('text').focus();
}
export async function renewed(thread, id, own) {
  if (open?.id !== id || open.thread !== thread) return;
  const at = $('reader').querySelector('.pages').scrollTop,
    got = await load(thread, id).catch(() => null);
  if (!got || open?.id !== id) return;
  open = got;
  show();
  $('reader').querySelector('.pages').scrollTop = at;
  if (!own) note('This document was just updated');
}

/* ---------- asking for one ---------- */
const people = () => S.cur.seats.filter(s => !s.muted && !s.away),
  KINDS = {
    report: [
      'Report',
      'file-text',
      'Write this up as a report: where we ended up, what to do next, and what is still open.',
    ],
    resume: [
      'CV or resume',
      'users',
      'Make my CV as a document, laid out as a resume, from what you know about me here. Ask me for anything that is missing instead of guessing.',
    ],
    letter: [
      'Cover letter',
      'pencil',
      'Write my cover letter as a document, laid out as a letter, from what you know about me and the job here. Ask me for anything that is missing instead of guessing.',
    ],
  },
  ask = (s, kind = 'report') =>
    api(`threads/${S.cur.id}/say`, { text: `${S.cur.seats.length > 1 ? `@${s.name} ` : ''}${KINDS[kind][2]}` }).catch(
      e => note(e.message),
    );
export const askNew = at =>
  menu(at, [
    { head: 'What should they make?' },
    ...Object.entries(KINDS).map(([k, [label, icon]]) => ({ label, icon: ui[icon], run: () => askReport(at, k) })),
  ]);
export function askReport(at, kind = 'report') {
  const p = people();
  if (!p.length) return note('Nobody here can write right now');
  if (p.length === 1) return ask(p[0], kind);
  menu(at, [
    { head: 'Who writes it?' },
    ...p.map(s => ({
      label: s.name,
      icon: `<span class="who" style="--c:${colorOf(s.id)}">${mark(s)}</span>`,
      run: () => ask(s, kind),
    })),
  ]);
}
export const RDO = {
  report: b => openReport(b.dataset.t, b.dataset.id),
  reportClose: closeReport,
  writeReport: b => askReport(b),
  newDoc: b => askNew(b),
  reportLook: b => {
    const seg = (key, all, now) =>
        `<div class="tabsy" role="group">${Object.entries(all)
          .map(([k, l]) => `<button data-k="${key}" data-v="${k}" aria-pressed="${String(now) === k}">${l}</button>`)
          .join('')}</div>`,
      html = () => {
        const l = lookOf(open);
        return `<div class="looks"><div><span>Kind</span>${seg('layout', LAYOUTS, l.layout)}</div><div><span>Style</span>${seg('font', FONTS, l.font)}</div><div><span>Colour</span><div class="dots">${Object.entries(
          COLORS,
        )
          .map(
            ([k, c]) =>
              `<button data-k="color" data-v="${k}" aria-label="${k}" aria-pressed="${l.color === k}" style="--c:${c}"></button>`,
          )
          .join(
            '',
          )}</div></div><div><span>Paper</span>${seg('paper', PAPERS, l.paper)}</div><div><span>Length</span>${seg('pages', { 0: 'As needed', 1: 'Fit 1 page', 2: 'Fit 2 pages' }, l.pages)}</div></div>`;
      };
    const p = popup(b, html(), { end: true, cls: 'wide' });
    if (!p) return;
    p.onclick = async e => {
      const x = e.target.closest('[data-k]');
      if (!x || !open) return;
      e.stopPropagation();
      const { id, thread } = open;
      try {
        const d = await api(`threads/${thread}/look`, {
          id,
          [x.dataset.k]: x.dataset.k === 'pages' ? +x.dataset.v : x.dataset.v,
        });
        if (open?.id !== id) return;
        open = { ...open, look: d.look };
        show();
        p.innerHTML = html();
      } catch (err) {
        note(err.message);
      }
    };
  },
  reportSave: b => {
    const go = kind => {
      const a = document.createElement('a');
      a.href = `/api/threads/${b.dataset.t}/reports/${b.dataset.id}.${kind}/export`;
      a.download = '';
      a.click();
    };
    menu(b, [
      {
        label: 'PDF',
        sub: 'Ready to send or print',
        icon: ui['file-text'],
        run: async () => {
          note('Making the PDF');
          const r = await fetch(`/api/threads/${b.dataset.t}/reports/${b.dataset.id}.pdf/export`).catch(() => null);
          if (!r?.ok) return note(r ? await r.text() : 'The PDF could not be made');
          go('pdf');
          note('Saved to your downloads');
        },
      },
      {
        label: 'Word document',
        sub: '.docx, opens in Word, Pages and Google Docs',
        icon: ui['file-text'],
        run: () => go('docx'),
      },
      { label: 'Markdown', sub: '.md, plain text with headings', icon: ui['notebook-text'], run: () => go('md') },
    ]);
  },
  reportCopy: () =>
    navigator.clipboard.writeText(`${open.title}\n\n${plainText(open.text)}`).then(
      () => note('Copied'),
      () => note('That could not be copied'),
    ),
  reportJump: b =>
    $(`s${b.dataset.n}`).scrollIntoView({
      block: 'start',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    }),
  reportAsk: () => {
    const r = open,
      here = r.thread === S.cur?.id;
    closeReport();
    if (!here) return note('Open that room to ask for changes');
    const t = $('text'),
      who = seat(r.by);
    if (S.deck) return S.deck.insert(`${who && S.cur.seats.length > 1 ? `@${who.name} ` : ''}In "${r.title}": `);
    t.value = `${who && S.cur.seats.length > 1 ? `@${who.name} ` : ''}In "${r.title}": ${t.value}`;
    t.dispatchEvent(new Event('input', { bubbles: true }));
    t.focus();
    t.setSelectionRange(t.value.length, t.value.length);
  },
};
