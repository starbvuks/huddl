// How a message is laid out: headings, lists, tables and quotes as such, and what can be opened as something to press: a link on a line of its own, a picture, a file.
import { S, esc, node, ui, api } from './core.js';
import { blocks } from './md.js';
import { plan, whenNear } from './results.js';
const PIC = /\.(png|jpe?g|gif|webp|avif|svg|bmp|heic)$/i,
  HERE = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?=[:/]|$)/i;
const LINK = /^(?:\[([^\]]+)\]\(<?((?:https?:\/\/)[^\s)>]+)>?\)|<?(https?:\/\/[^\s<>]+?)>?)[.:]?$/,
  FILE = /^\[([^\]]+)\]\(<?(?:file:\/\/)?((?:~?\/|[A-Za-z]:[\\/])[^)\n>]+)>?\)$/,
  SHOT = /^!\[([^\]\n]*)\]\(<?(?:file:\/\/)?([^)\n>]+)>?\)$/;
const bare = s => s.replace(/^(?:\*\*|__)(.+)(?:\*\*|__)$/, '$1').trim(),
  words = s => esc(s.replace(/[`*]/g, ''));
const name = p =>
  p
    .replace(/[?#].*$/, '')
    .split(/[\\/]/)
    .filter(Boolean)
    .pop() ?? p;
// One line that is nothing but a link, a file or a picture.
function alone(l) {
  let m;
  const s = bare(l.trim());
  if ((m = s.match(SHOT))) {
    const [, alt, at] = m;
    if (/^https?:/i.test(at)) return go(at, alt || name(at));
    return PIC.test(at) && !S.guest
      ? {
          pic: `<button class="pic picture" data-do="zoom" data-path="${esc(at)}" aria-label="Open the picture"><img alt="${words(alt || name(at))}"><span class="ph">${ui.image}</span></button>`,
        }
      : null;
  }
  if ((m = s.match(FILE)))
    return S.guest
      ? null
      : {
          go: `<button class="go file" data-do="fileAt" data-path="${esc(m[2])}">${ui[PIC.test(m[2].replace(/(:\d+){1,2}$/, '')) ? 'image' : 'file-text']}<b class="cut">${words(m[1])}</b><small class="cut">${esc(m[2].split(/[\\/]/).slice(-3, -1).join('/'))}</small></button>`,
        };
  if ((m = s.match(LINK))) return go(m[2] ?? m[3], m[1]);
  return null;
}
function go(url, label) {
  const here = HERE.test(url),
    at = url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''),
    says = label && label !== url ? label : here ? 'Open it' : '';
  return {
    go: `<a class="go${here ? ' here' : ''}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${ui[here ? 'app-window' : 'globe']}${says ? `<b class="cut">${words(says)}</b><small class="cut">${esc(at)}</small>` : `<b class="cut">${esc(at)}</b>`}${ui['external-link']}</a>`,
  };
}
function nested(items, inline, d = 0) {
  // a flat list with depths, as real lists inside lists
  let out = '',
    i = 0;
  while (i < items.length) {
    const ol = items[i].n !== null,
      from = items[i].n;
    let rows = '';
    while (i < items.length && (items[i].d > d || (items[i].n !== null) === ol)) {
      const it = items[i++],
        kids = [];
      while (i < items.length && items[i].d > d) kids.push(items[i++]);
      rows += `<li${it.done === undefined ? '' : ` class="tick${it.done ? ' on' : ''}"`}>${it.done === undefined ? '' : ui[it.done ? 'circle-check' : 'circle']}${inline(it.text)}${kids.length ? nested(kids, inline, d + 1) : ''}</li>`;
    }
    out += ol ? `<ol${from === 1 ? '' : ` start="${from}"`}>${rows}</ol>` : `<ul>${rows}</ul>`;
  }
  return out;
}
const lines = (s, inline) => inline(s).replaceAll('\n', '<br>');
function draw(b, inline, own) {
  if (b.t === 'h') return [`<h4 class="h${Math.min(3, b.d)}">${inline(b.text)}</h4>`];
  if (b.t === 'hr') return ['<hr>'];
  if (b.t === 'list') {
    const l = nested(b.items, inline);
    return /<\/[ou]l><[ou]l/.test(l) ? [`<div class="lists">${l}</div>`] : [l];
  }
  if (b.t === 'quote') return [`<blockquote>${b.blocks.flatMap(x => draw(x, inline, true)).join('')}</blockquote>`];
  if (b.t === 'code') return [`<pre>${esc(b.text)}</pre>`];
  if (b.t === 'table') {
    const at = k => (b.align[k] ? ` class="${b.align[k]}"` : '');
    return [
      `<div class="wide scroll" tabindex="0"><table><thead><tr>${b.head.map((c, k) => `<th${at(k)}>${inline(c)}</th>`).join('')}</tr></thead><tbody>${b.rows.map(r => `<tr>${r.map((c, k) => `<td${at(k)}>${lines(c.replace(/<br\s*\/?>/gi, '\n'), inline)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`,
    ];
  }
  if (own) return [`<p>${lines(b.text, inline)}</p>`];
  const out = [];
  let said = [],
    row = null;
  const end = () => {
      if (said.length) out.push(`<p>${lines(said.join('\n'), inline)}</p>`);
      said = [];
    },
    shut = () => {
      if (row) out.push(row.pic ? shots(row.all) : `<div class="gos">${row.all.join('')}</div>`);
      row = null;
    };
  for (const l of b.text.split('\n')) {
    const x = alone(l);
    if (!x) {
      shut();
      said.push(l);
      continue;
    }
    end();
    const pic = !!x.pic;
    if (row && row.pic !== pic) shut();
    (row ??= { pic, all: [] }).all.push(x.pic ?? x.go);
  }
  end();
  shut();
  return out;
}
// A sentence right under a list is a sentence, not more of the last point.
const apart = t => t.replace(/^(\s*(?:[-*+•]|\d{1,4}[.)])\s+[^\n]*)\n(?=\S)(?!(?:[-*+•]|\d{1,4}[.)])\s)/gm, '$1\n\n');
export const answer = (text, inline, own = false) => blocks(apart(text), true).flatMap(b => draw(b, inline, own));

// A picture that lies on this Mac is found by its path, the same way a linked file is. One that cannot be shown stays a link.
const found = new Map();
export function whereIs(path) {
  const id = S.cur.id,
    key = `${id} ${path}`;
  if (!found.has(key))
    found.set(
      key,
      api(`threads/${id}/made`, { do: 'find', path, quiet: true }).then(
        r => r?.id ?? null,
        () => null,
      ),
    );
  return found.get(key).then(at => {
    if (!at) found.delete(key);
    return at && `/api/threads/${id}/made/${at}`;
  });
}
export function hydrate(root) {
  for (const b of root.querySelectorAll('.picture[data-path]:not([data-on])')) {
    b.dataset.on = '';
    if (b.isConnected && !b.closest('#feed')) bring(b);
    else whenNear(b, () => bring(b));
  }
}
function bring(b) {
  const img = b.querySelector('img'),
    box = b.closest('.shots');
  whereIs(b.dataset.path).then(at => {
    if (at) {
      img.onerror = () => miss(b, box);
      img.onload = () => {
        ratio.set(b.dataset.path, img.naturalWidth / img.naturalHeight || 1.6);
        b.querySelector('.ph')?.remove();
        b.dataset.on = 'in';
        lay(box);
      };
      img.src = at;
    } else miss(b, box);
  });
}
function miss(b, box) {
  if (!b.isConnected) return;
  b.replaceWith(
    node(
      `<button class="ref" data-do="fileAt" data-path="${b.dataset.path.replaceAll('"', '&#34;')}">${esc(b.querySelector('img').alt)}</button>`,
    ),
  );
  lay(box);
}
// Pictures in the text share rows like the ones that are attached. Until they are there each counts as a usual screen, and once all are in, their rows are set one time.
const ratio = new Map(),
  like = p => Math.min(6, Math.max(0.42, ratio.get(p) ?? 1.6));
const shots = l => {
  const r = l.map(h =>
      like(
        h
          .match(/data-path="([^"]*)"/)?.[1]
          .replaceAll('&#34;', '"')
          .replaceAll('&amp;', '&'),
      ),
    ),
    { parts, wide } = plan(r);
  let i = 0;
  return `<div class="shots" style="max-width:${wide}px">${parts
    .map(
      k =>
        `<div class="hd-line">${l
          .slice(i, (i += k))
          .map((h, x) =>
            h.replace(
              '<button ',
              `<button style="--r:${r[i - k + x].toFixed(3)};flex-grow:${Math.round(r[i - k + x] * 100)}" `,
            ),
          )
          .join('')}</div>`,
    )
    .join('')}</div>`;
};
function lay(box) {
  const all = [...(box?.querySelectorAll('.picture') ?? [])],
    lost = [...(box?.querySelectorAll('.ref') ?? [])];
  if (!box?.isConnected || all.some(b => b.dataset.on !== 'in')) return;
  const feed = box.closest('#feed'),
    above = feed && box.getBoundingClientRect().bottom < feed.getBoundingClientRect().top,
    was = box.offsetHeight,
    r = all.map(b => like(b.dataset.path)),
    line = (c, l) => {
      const el = node(`<div class="${c}"></div>`);
      el.append(...l);
      return el;
    };
  let i = 0;
  for (const [k, b] of all.entries()) {
    b.style.setProperty('--r', r[k].toFixed(3));
    b.style.flexGrow = Math.round(r[k] * 100);
  }
  const { parts, wide } = all.length ? plan(r) : { parts: [], wide: 0 };
  box.style.maxWidth = all.length ? `${wide}px` : '';
  box.replaceChildren(
    ...parts.map(k => line('hd-line', all.slice(i, (i += k)))),
    ...(lost.length ? [line('lost', lost)] : []),
  );
  if (above) feed.scrollTop += box.offsetHeight - was; // what is read below stays where it is
}
