// A document as real pages: the reader, the PDF and the page count all come from here, so what you see is what you save.
import { blocks, pieces, spans } from './md.js';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const LAYOUTS = { report: 'Report', resume: 'CV or resume', letter: 'Letter' },
  FONTS = { sans: 'Modern', serif: 'Classic' },
  PAPERS = { letter: 'US Letter', a4: 'A4' },
  COLORS = { black: '#111111', blue: '#1f4e8c', green: '#1f6b4a', wine: '#8a2c3b', slate: '#44546a' };
const SIZE = { letter: [816, 1056], a4: [794, 1123] };
const home = () => {
  try {
    return /^America\//.test(Intl.DateTimeFormat().resolvedOptions().timeZone) ? 'letter' : 'a4';
  } catch {
    return 'letter';
  }
};
const PARTS =
  /^\W*(?:(?:professional|work|relevant|selected|technical|core|key|additional)\s+)*(experience|employment|education|skills|projects|summary|profile|certifications?|competencies|work history|awards|volunteering|languages|publications)\b/i;
// Older documents, and ones written without saying what they are, are recognised by what is in them.
function guess(d) {
  const b = blocks(d.text);
  if (
    b.filter(x =>
      PARTS.test(plain(x.t === 'h' ? x.text : x.t === 'p' && /^\*\*[^*]+\*\*:?$/.test(x.text) ? x.text : '')),
    ).length >= 2 &&
    !/\b(review|feedback|notes|audit|comparison|plan|versions|changes)\b/i.test(d.title)
  )
    return 'resume';
  return b.some(x => x.t === 'p' && /^(dear|to whom)\b.{0,80}$|^(hello|hi)\b.{0,60},$/im.test(x.text)) &&
    !b.some(x => x.t === 'table')
    ? 'letter'
    : 'report';
}
export const plain = t =>
  spans(t)
    .map(s => s.text)
    .join('');
export function lookOf(d) {
  const l = d.look ?? {},
    layout = LAYOUTS[l.layout] ? l.layout : guess(d);
  return {
    layout,
    font: FONTS[l.font] ? l.font : 'sans',
    color: COLORS[l.color] ? l.color : 'black',
    paper: PAPERS[l.paper] ? l.paper : home(),
    pages: Math.min(9, Math.max(0, Math.round(+l.pages) || 0)),
  };
}
const MON =
    '(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?\\s+|(?:spring|summer|fall|autumn|winter)\\s+|\\d{1,2}/)?',
  WHEN = `${MON}(?:19|20)\\d\\d(?:\\s*(?:-|–|—|to|until)\\s*(?:${MON}(?:19|20)\\d\\d|present|now|today|current))?`,
  TAIL = new RegExp(`^(.*?\\S)\\s*(?:[,|·•–—-]|\\(|\\s)\\s*(\\*{0,2}_?${WHEN}_?\\*{0,2})\\)?\\s*$`, 'i');
// "Role, Company | 2021 to 2024": what stands after the bar goes to the right edge.
export function sides(t) {
  const m = t.match(/^(.*\S)\s+\|\s+([^|]{1,60})$/) ?? (t.length < 200 ? t.match(TAIL) : null);
  if (!m || t.includes('\n')) return null;
  const bold = (m[1].match(/\*\*/g) ?? []).length % 2;
  return bold ? [`${m[1]}**`, m[2].replace(/\*\*$/, '')] : [m[1], m[2]];
}
// The same parts for the page and for Word: what each line of a CV or letter is.
export function parts(d) {
  const look = lookOf(d);
  if (look.layout === 'report')
    return [
      { t: 'title', text: d.title },
      {
        t: 'by',
        text: [d.name ?? d.by, new Date(d.at).toLocaleDateString('en-US', { dateStyle: 'long' })]
          .filter(Boolean)
          .join(' · '),
      },
      ...pieces(d.title, d.text),
    ];
  let b = blocks(d.text, true).filter(x => x.t !== 'hr');
  const heads = b.filter(x => x.t === 'h'),
    out = [];
  const own =
    (b[0]?.t === 'h' && !heads.slice(1).some(h => h.d <= b[0].d)) ||
    (b[0]?.t === 'h' && heads.length > 1 && !PARTS.test(plain(b[0].text)) && b[0].d === 1);
  if (own) {
    out.push({ t: 'name', text: plain(b[0].text) });
    b = b.slice(1);
  } else if (look.layout === 'resume') {
    if (b[0]?.t === 'p' && b[0].text.length < 60 && !/[.@:|]$|@/.test(b[0].text)) {
      out.push({ t: 'name', text: plain(b[0].text) });
      b = b.slice(1);
    } else out.push({ t: 'name', text: d.title });
  }
  const top = Math.min(9, ...b.filter(x => x.t === 'h').map(x => x.d));
  let before = true,
    entry = false;
  for (const x of b) {
    if (x.t === 'h') {
      before = false;
      const n = Math.min(3, x.d - top + 1);
      entry = n > 1;
      const s = n > 1 && sides(x.text);
      out.push(
        n === 1
          ? { t: 'part', text: x.text }
          : { t: 'entry', n, text: s ? s[0] : x.text, ...(s ? { right: s[1] } : {}) },
      );
    } else if (
      x.t === 'p' &&
      before &&
      out[0]?.t === 'name' &&
      (/[@|·•]|\(?\d{3}\)?[ .-]\d{3}|linkedin|github/i.test(x.text) ||
        (look.layout === 'letter' && x.text.length < 160 && out.length === 1))
    )
      out.push({ t: 'contact', text: x.text.replace(/\s*[|•]\s*/g, '  ·  ') });
    else if (x.t === 'p' && look.layout === 'resume') {
      if (/^\*\*[^*]+\*\*:?$/.test(x.text) && PARTS.test(plain(x.text))) {
        before = false;
        out.push({ t: 'part', text: plain(x.text).replace(/:$/, '') });
        continue;
      }
      for (const l of !before && x.text.includes('\n') ? x.text.split('\n') : [x.text]) {
        const s = !before && sides(l);
        out.push(
          s
            ? { t: 'entry', n: /^\*\*/.test(s[0]) ? 2 : 3, text: s[0], right: s[1] }
            : { t: entry && out.at(-1)?.t === 'entry' && l.length < 110 ? 'under' : 'p', text: l },
        );
      }
    } else if (x.t === 'list' && look.layout === 'resume')
      out.push({
        ...x,
        items: x.items.map(i => {
          const s = /\s\|\s/.test(i.text) && sides(i.text);
          return s ? { ...i, text: s[0], right: s[1] } : i;
        }),
      });
    else out.push(x);
  }
  return out;
}
const inline = t =>
  spans(t)
    .map(s => {
      let h = esc(s.text).replaceAll('\n', '<br>');
      if (s.code) h = `<code>${h}</code>`;
      if (s.b) h = `<b>${h}</b>`;
      if (s.i) h = `<i>${h}</i>`;
      if (s.s) h = `<s>${h}</s>`;
      return s.href ? `<a href="${esc(s.href)}" target="_blank" rel="noopener noreferrer">${h}</a>` : h;
    })
    .join('');
function draw(b) {
  const two = (tag, cls) =>
    `<${tag} class="${cls}" data-keep><span>${inline(b.text)}</span>${b.right ? `<em>${inline(b.right)}</em>` : ''}</${tag}>`;
  switch (b.t) {
    case 'title':
    case 'name':
      return `<h1 data-keep>${esc(b.text)}</h1>`;
    case 'by':
      return `<p class="by">${esc(b.text)}</p>`;
    case 'contact':
      return `<p class="contact">${inline(b.text)}</p>`;
    case 'part':
      return `<h2 data-keep>${inline(b.text)}</h2>`;
    case 'entry':
      return two(b.n === 2 ? 'h3' : 'h4', 'entry');
    case 'under':
      return `<p class="under" data-keep>${inline(b.text)}</p>`;
    case 'h':
      return `<h${b.d + 1} data-keep>${inline(b.text)}</h${b.d + 1}>`;
    case 'hr':
      return '<hr>';
    case 'quote':
      return `<blockquote>${b.blocks.map(draw).join('')}</blockquote>`;
    case 'code': {
      const l = b.text.split('\n'),
        out = [];
      for (let i = 0; i < l.length; i += 30) out.push(`<pre>${esc(l.slice(i, i + 30).join('\n'))}</pre>`);
      return out.join('');
    }
    case 'list': {
      const n = [];
      return b.items
        .map(i => {
          n.length = i.d + 1;
          const at = i.n === null ? null : (n[i.d] = (n[i.d] ?? i.n - 1) + 1);
          return `<${at ? `ol start="${at}"` : 'ul'} style="--d:${i.d}"><li>${i.done === undefined ? '' : i.done ? '☑ ' : '☐ '}${i.right ? `<span class="entry"><span>${inline(i.text)}</span><em>${inline(i.right)}</em></span>` : inline(i.text)}</li></${at ? 'ol' : 'ul'}>`;
        })
        .join('');
    }
    case 'table': {
      const c = (t, k, tag) =>
        `<${tag}${b.align[k] ? ` style="text-align:${b.align[k]}"` : ''}>${inline(t.replace(/<br\s*\/?>/gi, '\n'))}</${tag}>`;
      return `<table><thead><tr>${b.head.map((t, k) => c(t, k, 'th')).join('')}</tr></thead><tbody>${b.rows.map(r => `<tr>${r.map((t, k) => c(t, k, 'td')).join('')}</tr>`).join('')}</tbody></table>`;
    }
    default:
      return `<p>${inline(b.text ?? '')}</p>`;
  }
}
export const CSS = `
.paper { --k: 1; color: #1c1c1c; font: 10.4pt/1.42 InterDoc, InterV, 'Helvetica Neue', Arial, sans-serif; -webkit-font-smoothing: antialiased; text-align: left; font-feature-settings: 'calt' 0, 'liga' 0, 'clig' 0; } /* plain letter shapes: software that reads CVs gets the exact characters */ .paper.serif { font-family: Charter, Georgia, Cambria, 'Times New Roman', serif; }
.paper * { box-sizing: border-box; margin: 0; padding: 0; } .paper .sheet { position: relative; background: #fff; overflow: hidden; width: var(--w); height: var(--h); padding: var(--pad); } .paper .in { height: 100%; font-size: calc(var(--k) * 1em); } .paper .in > :first-child { margin-top: 0 !important; }
.paper h1 { font-size: 2.1em; line-height: 1.15; font-weight: 650; letter-spacing: -.018em; color: var(--ink); } .paper h2 { font-size: 1.42em; line-height: 1.25; font-weight: 650; margin: 1.35em 0 .4em; color: var(--ink); } .paper h3 { font-size: 1.12em; font-weight: 620; margin: 1.2em 0 .3em; } .paper :is(h4, h5) { font-size: 1em; font-weight: 620; margin: 1em 0 .2em; }
.paper.serif :is(h1, h2, h3, h4, h5, b, th) { font-weight: 700; } .paper b { font-weight: 620; } .paper p { margin: 0 0 .75em; overflow-wrap: anywhere; } .paper a { color: inherit; text-decoration: underline; text-decoration-color: #b9b9b9; text-underline-offset: .16em; } .paper code { font: .9em ui-monospace, Menlo, Consolas, monospace; }
.paper :is(ul, ol) { padding-left: calc(1.3em + var(--d, 0) * 1.3em); margin: 0 0 .32em; } .paper ul { list-style: disc; } .paper li::marker { color: #6d6d6d; } .paper li { padding-left: .15em; overflow-wrap: anywhere; } .paper :is(ul, ol) + :not(ul, ol, h2, h3, h4, h5) { margin-top: .75em; }
.paper .by { color: #6d6d6d; font-size: .92em; margin: .5em 0 1.9em; } .paper blockquote { border-left: 2px solid #d4d4d4; padding-left: 1em; color: #4b4b4b; margin: 0 0 .75em; } .paper hr { border: 0; border-top: 1px solid #dcdcdc; margin: 1.3em 0; } .paper pre { font: .82em/1.5 ui-monospace, Menlo, Consolas, monospace; background: #f5f5f5; padding: .7em .9em; white-space: pre-wrap; overflow-wrap: anywhere; margin-bottom: .75em; }
.paper table { width: 100%; border-collapse: collapse; font-size: .92em; margin: .3em 0 1em; } .paper :is(th, td) { text-align: left; vertical-align: top; padding: .45em .7em .45em 0; border-bottom: 1px solid #e2e2e2; overflow-wrap: anywhere; } .paper th { font-weight: 620; border-bottom-color: #a9a9a9; } .paper .pn { position: absolute; right: 0; left: 0; bottom: 32px; text-align: center; font-size: 8.5pt; color: #8a8a8a; }
.paper.resume { font-size: 9.9pt; line-height: 1.4; } .paper.resume h1 { font-size: 2.35em; } .paper .contact { color: #4b4b4b; font-size: .95em; margin: .35em 0 0; } .paper.resume h2 { font-size: 1.1em; font-weight: 680; margin: 1.35em 0 .5em; padding-bottom: .22em; border-bottom: 1px solid color-mix(in srgb, var(--ink) 34%, #fff); }
.paper .entry { display: flex; align-items: baseline; gap: 1.5em; justify-content: space-between; } .paper .entry span { min-width: 0; } .paper .entry em { font-style: normal; font-weight: 400; color: #555; white-space: nowrap; font-size: .95em; } .paper.resume h3 { font-size: 1.04em; margin: .85em 0 .1em; } .paper.resume h4 { font-weight: 400; color: #333; margin: .1em 0 .1em; } .paper.resume h2 + :is(h3, h4) { margin-top: 0; } .paper.resume .under { color: #4b4b4b; margin: 0 0 .25em; } .paper.resume :is(ul, ol) { margin-bottom: .2em; } .paper.resume :is(.entry, .under) + ul { margin-top: .25em; } .paper.resume p { margin-bottom: .35em; } .paper.resume .contact + p { margin-top: 1em; }
.paper.letter { font-size: 10.8pt; line-height: 1.55; } .paper.letter h1 { font-size: 1.75em; } .paper.letter .contact { margin-bottom: 2.4em; } .paper.letter p { margin-bottom: 1em; } .paper.letter .contact + .contact { margin-top: -2.2em; } .paper.letter h2 { font-size: 1.05em; margin: 1.2em 0 .4em; }`;
const PAD = { report: '84px 88px 80px', resume: '58px 66px 54px', letter: '90px 96px 84px' };
export function paper(d) {
  const look = lookOf(d),
    [w, h] = SIZE[look.paper];
  return {
    look,
    w,
    h,
    html: `<div class="paper ${look.layout} ${look.font}" style="--w:${w}px;--h:${h}px;--pad:${PAD[look.layout]};--ink:${COLORS[look.color]}" data-want="${look.pages}"><div class="flow">${parts(d).map(draw).join('')}</div></div>`,
  };
}
// Fills one page after another. It runs in the reader and, word for word the same, where the PDF is made, so it may use nothing from outside itself.
export function lay(root) {
  const want = +root.dataset.want || 0,
    all = [...root.querySelector('.flow').children],
    make = tag => root.ownerDocument.createElement(tag);
  const fill = () => {
    root.replaceChildren();
    let box;
    const next = () => {
        const s = make('div');
        s.className = 'sheet';
        box = make('div');
        box.className = 'in';
        s.append(box);
        root.append(s);
      },
      over = () => box.scrollHeight > box.clientHeight + 1;
    next();
    const put = el => {
      box.append(el);
      if (!over()) return;
      if (el.tagName === 'TABLE' && el.tBodies[0].rows.length > 1) {
        const rest = el.cloneNode(true),
          a = el.tBodies[0],
          b = rest.tBodies[0];
        b.replaceChildren();
        while (a.rows.length > 1 && over()) b.prepend(a.rows[a.rows.length - 1]);
        if (b.rows.length && !over()) {
          next();
          return put(rest);
        }
        a.append(...b.rows);
        if (box.children.length === 1) return;
      }
      if (box.children.length === 1) return;
      el.remove();
      const along = [];
      while (box.children.length > 1 && box.lastElementChild.hasAttribute('data-keep')) {
        along.unshift(box.lastElementChild);
        box.lastElementChild.remove();
      }
      next();
      for (const x of along) box.append(x);
      box.append(el);
      if (over() && el.tagName === 'TABLE') {
        el.remove();
        put(el);
      }
    };
    for (const el of all) put(el.cloneNode(true));
    return root.children.length;
  };
  let k = 1,
    n = 0;
  for (const s of want ? [1, 0.97, 0.94, 0.91, 0.88, 0.85] : [1]) {
    k = s;
    root.style.setProperty('--k', s);
    n = fill();
    if (!want || n <= want) break;
  }
  if (want && n > want) {
    k = 1;
    root.style.setProperty('--k', 1);
    n = fill();
  }
  if (n > 1 && !root.classList.contains('letter'))
    [...root.children].forEach((s, i) => {
      const p = make('div');
      p.className = 'pn';
      p.textContent = `${i + 1} of ${n}`;
      s.append(p);
    });
  const last = root.lastElementChild.firstElementChild,
    end = last.lastElementChild;
  return {
    pages: n,
    scale: k,
    full: end
      ? Math.round(
          (100 * (end.getBoundingClientRect().bottom - last.getBoundingClientRect().top)) /
            last.getBoundingClientRect().height,
        )
      : 0,
  };
}
