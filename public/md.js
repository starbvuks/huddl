// Markdown as the models write it, read once into plain pieces: the page draws them, and the Word file is made from the same ones.
const TOKEN =
  /(`+)(.+?)\1|\[([^\]]+)\]\(\s*<?((?:https?:\/\/|mailto:)[^\s)>]+)>?(?:\s+"[^"]*")?\s*\)|<?(https?:\/\/[^\s<>)\]]*[^\s<>)\].,;:!?'"])>?|(\*\*|__)(?=\S)(.+?\S|\S)\6(?!\*)|(?<![\w*])\*(?=[^\s*])(.+?[^\s*]|[^\s*])\*(?![\w*])|(?<!\w)_(?=[^\s_])(.+?[^\s_]|[^\s_])_(?!\w)|~~(?=\S)(.+?\S|\S)~~|\\([\\`*_{}[\]()#+\-.!|~>])/;
export function spans(text, look = {}) {
  const out = [];
  let s = text;
  for (let m; s && (m = TOKEN.exec(s)); ) {
    if (m.index) out.push({ ...look, text: s.slice(0, m.index) });
    s = s.slice(m.index + m[0].length);
    if (m[1]) out.push({ ...look, code: true, text: m[2].trim() || m[2] });
    else if (m[3]) out.push(...spans(m[3], { ...look, href: m[4] }));
    else if (m[5]) out.push({ ...look, href: look.href ?? m[5], text: m[5] });
    else if (m[6]) out.push(...spans(m[7], { ...look, b: true }));
    else if (m[8] ?? m[9]) out.push(...spans(m[8] ?? m[9], { ...look, i: true }));
    else if (m[10]) out.push(...spans(m[10], { ...look, s: true }));
    else out.push({ ...look, text: m[11] });
  }
  if (s) out.push({ ...look, text: s });
  return out;
}
const HEAD = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/,
  ITEM = /^(\s*)(?:([-*+•])|(\d{1,4})[.)])\s+(.*)$/,
  RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/,
  FENCE = /^\s*(```+|~~~+)\s*([\w-]*)/,
  QUOTE = /^ {0,3}>\s?/;
const cells = l =>
    l
      .trim()
      .replace(/^\|/, '')
      .replace(/(?<!\\)\|$/, '')
      .split(/(?<!\\)\|/)
      .map(c => c.trim().replaceAll('\\|', '|')),
  isSplit = l => /-/.test(l ?? '') && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(l),
  isTable = (l, next) => l.includes('|') && isSplit(next) && cells(l).length === cells(next).length;
export function blocks(text, breaks = false) {
  // breaks: a new line stays a new line, as in an address or a CV
  const L = String(text).replace(/\r\n?/g, '\n').replaceAll('\t', '    ').split('\n'),
    out = [];
  let i = 0;
  while (i < L.length) {
    const l = L[i];
    let m;
    if (!l.trim()) {
      i++;
      continue;
    }
    if ((m = l.match(FENCE))) {
      const body = [];
      i++;
      while (i < L.length && !(L[i].trim().startsWith(m[1]) && !L[i].trim().slice(m[1].length).trim()))
        body.push(L[i++]);
      i++;
      out.push({ t: 'code', lang: m[2], text: body.join('\n') });
      continue;
    }
    if ((m = l.match(HEAD))) {
      out.push({ t: 'h', d: m[1].length, text: m[2] });
      i++;
      continue;
    }
    if (RULE.test(l)) {
      out.push({ t: 'hr' });
      i++;
      continue;
    }
    if (isTable(l, L[i + 1])) {
      const head = cells(l),
        align = cells(L[i + 1]).map(c => (/^:.*:$/.test(c) ? 'center' : /:$/.test(c) ? 'right' : '')),
        rows = [];
      i += 2;
      while (i < L.length && L[i].trim() && L[i].includes('|')) {
        const r = cells(L[i++]);
        rows.push(head.map((_, k) => r[k] ?? ''));
      }
      out.push({ t: 'table', head, align, rows });
      continue;
    }
    if (QUOTE.test(l)) {
      const body = [];
      while (
        i < L.length &&
        L[i].trim() &&
        (QUOTE.test(L[i]) || !(HEAD.test(L[i]) || ITEM.test(L[i]) || FENCE.test(L[i])))
      )
        body.push(L[i++].replace(QUOTE, ''));
      out.push({ t: 'quote', blocks: blocks(body.join('\n')) });
      continue;
    }
    if (ITEM.test(l)) {
      const items = [],
        deep = [];
      while (i < L.length) {
        if ((m = !RULE.test(L[i]) && L[i].match(ITEM))) {
          const w = m[1].length;
          while (deep.length && w < deep.at(-1)) deep.pop();
          if (!deep.length || w > deep.at(-1) + 1) deep.push(w);
          const box = m[4].match(/^\[([ xX])\]\s+(.*)$/);
          items.push({
            d: Math.min(deep.length - 1, 5),
            n: m[3] ? +m[3] : null,
            text: box ? box[2] : m[4],
            ...(box ? { done: box[1] !== ' ' } : {}),
          });
          i++;
        } else if (!L[i].trim()) {
          const next = L.slice(i).findIndex(x => x.trim());
          if (next < 0 || !(ITEM.test(L[i + next]) || /^\s{2,}\S/.test(L[i + next])) || RULE.test(L[i + next])) break;
          i += next;
        } else if (
          (/^\s{2,}\S/.test(L[i]) && !FENCE.test(L[i])) ||
          (!(HEAD.test(L[i]) || RULE.test(L[i]) || FENCE.test(L[i]) || QUOTE.test(L[i]) || isTable(L[i], L[i + 1])) &&
            L[i - 1]?.trim())
        )
          items.at(-1).text += ` ${L[i++].trim()}`;
        else break;
      }
      out.push({ t: 'list', items });
      continue;
    }
    const body = [l];
    i++;
    while (
      i < L.length &&
      L[i].trim() &&
      !(
        HEAD.test(L[i]) ||
        RULE.test(L[i]) ||
        FENCE.test(L[i]) ||
        QUOTE.test(L[i]) ||
        ITEM.test(L[i]) ||
        isTable(L[i], L[i + 1])
      )
    )
      body.push(L[i++]);
    out.push({
      t: 'p',
      text: body
        .map((x, k) =>
          k < body.length - 1
            ? breaks || / {2,}$|\\$/.test(x)
              ? `${x.replace(/\s+$|\\$/g, '')}\n`
              : `${x.trim()} `
            : x.trim(),
        )
        .join(''),
    });
  }
  return out;
}
// A report that opens by repeating its own title says it once.
export function pieces(title, text) {
  const b = blocks(text),
    same = s =>
      spans(s)
        .map(x => x.text)
        .join('')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
  if (b[0]?.t === 'h' && same(b[0].text) === same(title)) b.shift();
  const top = Math.min(...b.filter(x => x.t === 'h').map(x => x.d));
  return b.map(x => (x.t === 'h' ? { ...x, d: Math.min(x.d - top + 1, 4) } : x));
}
export const plainText = text =>
  blocks(text)
    .flatMap(function f(b) {
      return b.t === 'list'
        ? b.items.map(i => i.text)
        : b.t === 'table'
          ? [...b.head, ...b.rows.flat()]
          : b.t === 'quote'
            ? b.blocks.flatMap(f)
            : [b.text ?? ''];
    })
    .map(t =>
      spans(t)
        .map(s => s.text)
        .join(''),
    )
    .join('\n');
