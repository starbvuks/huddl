// A report as a Word file, made here from the same pieces the page draws. A .docx is a zip of a few XML files.
import { crc32, deflateRawSync } from 'node:zlib';
import { pieces, spans } from '../public/md.js';
import { COLORS, lookOf, parts } from '../public/paper.js';
const x = s =>
  String(s)
    .replace(/[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export function zip(files) {
  const parts = [],
    dir = [];
  let at = 0;
  for (const [name, text] of files) {
    const raw = Buffer.from(text),
      data = deflateRawSync(raw),
      n = Buffer.from(name),
      h = Buffer.alloc(30),
      c = Buffer.alloc(46),
      sum = crc32(raw);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(20, 4);
    h.writeUInt16LE(8, 8);
    h.writeUInt16LE(0x21, 12);
    h.writeUInt32LE(sum, 14);
    h.writeUInt32LE(data.length, 18);
    h.writeUInt32LE(raw.length, 22);
    h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    h.copy(c, 10, 8, 28);
    c.writeUInt32LE(at, 42);
    parts.push(h, n, data);
    dir.push(c, n);
    at += 30 + n.length + data.length;
  }
  const d = Buffer.concat(dir),
    end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(d.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, d, end]);
}
const NS =
    'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"',
  XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n',
  REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const style = (id, name, ppr, rpr, type = 'paragraph') =>
  `<w:style w:type="${type}" w:styleId="${id}"${id === 'Normal' ? ' w:default="1"' : ''}><w:name w:val="${name}"/>${id === 'Normal' || type !== 'paragraph' ? '' : '<w:basedOn w:val="Normal"/>'}<w:qFormat/>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}</w:style>`;
const heading = (n, size, before) =>
  style(
    `Heading${n}`,
    `heading ${n}`,
    `<w:keepNext/><w:keepLines/><w:spacing w:before="${before}" w:after="80" w:line="264" w:lineRule="auto"/><w:outlineLvl w:val="${n - 1}"/>`,
    `<w:b/><w:sz w:val="${size}"/>`,
  );
const FONT = '<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/>',
  MONO = '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>';
const STYLES = `${XML}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr>${FONT}<w:sz w:val="21"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="288" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>${style('Normal', 'Normal', '', `${FONT}<w:sz w:val="21"/>`)}${style('Title', 'Title', '<w:spacing w:after="60" w:line="252" w:lineRule="auto"/>', '<w:b/><w:sz w:val="44"/>')}${style('Subtitle', 'Subtitle', '<w:spacing w:after="280"/>', '<w:color w:val="6B6B6B"/><w:sz w:val="19"/>')}${heading(1, 30, 360)}${heading(2, 25, 280)}${heading(3, 22, 220)}${heading(4, 22, 180)}${style('Quote', 'Quote', '<w:pBdr><w:left w:val="single" w:sz="12" w:space="10" w:color="C8C8C8"/></w:pBdr><w:ind w:left="280"/>', '<w:color w:val="4A4A4A"/>')}${style('Code', 'Code', '<w:shd w:val="clear" w:color="auto" w:fill="F4F4F4"/><w:spacing w:after="0" w:line="252" w:lineRule="auto"/>', `${MONO}<w:sz w:val="18"/>`)}</w:styles>`;
const levels = (f, from = 1) =>
  Array.from(
    { length: 6 },
    (_, i) =>
      `<w:lvl w:ilvl="${i}"><w:start w:val="${i ? 1 : from}"/>${f(i)}<w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${360 * (i + 1)}" w:hanging="300"/></w:pPr></w:lvl>`,
  ).join('');
export function docx({ title, text, by, at, about, look: chosen }) {
  const links = [],
    nums = [],
    look = lookOf({ title, text, look: chosen }),
    own = look.layout !== 'report',
    ink = COLORS[look.color].slice(1).toUpperCase(),
    dress = s => {
      const t = look.font === 'serif' ? s.replaceAll('Arial', 'Georgia') : s;
      return look.color === 'black'
        ? t
        : t.replace(/(<w:style [^>]*w:styleId="(?:Title|Heading[12])".*?<w:rPr>)/g, `$1<w:color w:val="${ink}"/>`);
    };
  const run = (s, more = {}) => {
    const tone = more.color ?? (s.href ? '1F5FBF' : ''),
      size = more.size ?? (s.code ? 20 : 0),
      look = `${s.code ? MONO : ''}${more.plain ? '<w:b w:val="0"/>' : s.b ? '<w:b/>' : ''}${s.i ? '<w:i/>' : ''}${s.s ? '<w:strike/>' : ''}${tone ? `<w:color w:val="${tone}"/>` : ''}${size ? `<w:sz w:val="${size}"/>` : ''}${s.href ? '<w:u w:val="single"/>' : ''}`,
      r = `<w:r>${look ? `<w:rPr>${look}</w:rPr>` : ''}${s.text
        .split('\n')
        .map(p => `<w:t xml:space="preserve">${x(p)}</w:t>`)
        .join('<w:br/>')}</w:r>`;
    return s.href ? `<w:hyperlink r:id="l${links.push(s.href)}">${r}</w:hyperlink>` : r;
  };
  const p = (t, ppr = '', look) =>
      `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${spans(t, look)
        .map(s => run(s))
        .join('')}</w:p>`,
    st = n => `<w:pStyle w:val="${n}"/>`;
  const draw = (b, quoted) => {
    if (b.t === 'h') return p(b.text, st(`Heading${b.d}`));
    if (b.t === 'hr')
      return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="4" w:space="1" w:color="D0D0D0"/></w:pBdr></w:pPr></w:p>';
    if (b.t === 'code')
      return `${b.text
        .split('\n')
        .map(l => `<w:p><w:pPr>${st('Code')}</w:pPr><w:r><w:t xml:space="preserve">${x(l)}</w:t></w:r></w:p>`)
        .join('')}<w:p><w:pPr><w:spacing w:after="60" w:line="120" w:lineRule="exact"/></w:pPr></w:p>`;
    if (b.t === 'quote') return b.blocks.map(q => draw(q, true)).join('');
    if (b.t === 'list') {
      let own = null;
      return `${b.items
        .map(i => {
          const n = i.n !== null ? (own ??= nums.push(i.n) + 1) : 1;
          return p(
            `${i.done === undefined ? '' : i.done ? '☑ ' : '☐ '}${i.text}`,
            `<w:numPr><w:ilvl w:val="${i.d}"/><w:numId w:val="${n}"/></w:numPr><w:spacing w:after="70"/>`,
          );
        })
        .join('')}<w:p><w:pPr><w:spacing w:after="0" w:line="100" w:lineRule="exact"/></w:pPr></w:p>`;
    }
    if (b.t === 'table') {
      const w = Math.floor(9360 / b.head.length),
        cell = (t, k, head) =>
          `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${head ? '<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/>' : ''}</w:tcPr>${p(t.replace(/<br\s*\/?>/gi, '\n'), `<w:spacing w:after="0"/>${b.align[k] ? `<w:jc w:val="${b.align[k]}"/>` : ''}`, head ? { b: true } : undefined)}</w:tc>`,
        side = n => `<w:${n} w:val="single" w:sz="4" w:space="0" w:color="D6D6D6"/>`;
      return `<w:tbl><w:tblPr><w:tblW w:w="9360" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(side).join('')}</w:tblBorders><w:tblCellMar><w:top w:w="70" w:type="dxa"/><w:left w:w="110" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${b.head.map(() => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid><w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>${b.head.map((t, k) => cell(t, k, true)).join('')}</w:tr>${b.rows.map(r => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${r.map((t, k) => cell(t, k)).join('')}</w:tr>`).join('')}</w:tbl><w:p><w:pPr><w:spacing w:after="80"/></w:pPr></w:p>`;
    }
    return p(b.text, quoted ? st('Quote') : '');
  };
  // The CV and the letter use the same parts as the page: name, contact line, sections with a rule under them, and dates at the right edge.
  const edge = look.paper === 'a4' ? 11906 : 12240,
    side = look.layout === 'resume' ? 990 : 1440,
    tight = (before, after) =>
      `<w:spacing w:before="${before}" w:after="${after}" w:line="${look.layout === 'resume' ? 254 : 288}" w:lineRule="auto"/>`,
    cv = look.layout === 'resume',
    GREY = '555555',
    right = `<w:tabs><w:tab w:val="right" w:pos="${edge - 2 * side}"/></w:tabs>`;
  const lineOf = (t, ppr, more = {}) =>
    `<w:p><w:pPr>${ppr}</w:pPr>${spans(t)
      .map(s => run(s, more))
      .join('')}${
      more.right
        ? `<w:r><w:tab/></w:r>${spans(more.right)
            .map(s => run(s, { plain: true, color: GREY, size: 20 }))
            .join('')}`
        : ''
    }</w:p>`;
  const mine = b =>
    b.t === 'name'
      ? lineOf(b.text, `${st('Title')}<w:keepNext/>`)
      : b.t === 'contact'
        ? lineOf(b.text, tight(0, cv ? 60 : 420), { color: GREY })
        : b.t === 'part'
          ? lineOf(
              b.text,
              `${st('Heading1')}<w:keepNext/>${cv ? '<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="2" w:color="B9B9B9"/></w:pBdr>' : ''}${tight(cv ? 220 : 240, 90)}`,
              { size: cv ? 23 : 24 },
            )
          : b.t === 'entry'
            ? lineOf(
                b.text,
                `${b.n === 2 ? st('Heading2') : ''}<w:keepNext/>${right}${tight(b.n === 2 ? 120 : 20, 20)}`,
                {
                  right: b.right,
                  ...(b.n === 2 ? { size: 21, ...(look.color === 'black' ? {} : { color: '1C1C1C' }) } : {}),
                },
              )
            : b.t === 'under'
              ? lineOf(b.text, `<w:keepNext/>${tight(0, 40)}`, { color: GREY })
              : b.t === 'p'
                ? lineOf(b.text, tight(0, cv ? 70 : 200))
                : b.t === 'list'
                  ? b.items
                      .map(i => {
                        const at = i.n === null ? 1 : nums.push(i.n) + 1;
                        return lineOf(
                          i.text,
                          `<w:numPr><w:ilvl w:val="${i.d}"/><w:numId w:val="${at}"/></w:numPr>${i.right ? right : ''}${tight(0, cv ? 40 : 80)}`,
                          { right: i.right },
                        );
                      })
                      .join('')
                  : draw(b);
  const body = own
    ? parts({ title, text, look }).map(mine).join('')
    : `${p('', st('Title')).replace('</w:p>', `${run({ text: title })}</w:p>`)}<w:p><w:pPr>${st('Subtitle')}</w:pPr>${run({ text: [by, new Date(at).toLocaleDateString('en-US', { dateStyle: 'long' }), about].filter(Boolean).join(' · ') })}</w:p>${pieces(
        title,
        text,
      )
        .map(b => draw(b))
        .join('')}`;
  const num = `${XML}<w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${levels(i => `<w:numFmt w:val="bullet"/><w:lvlText w:val="${i % 2 ? '–' : '•'}"/>`)}</w:abstractNum>${nums.map((from, k) => `<w:abstractNum w:abstractNumId="${k + 1}"><w:multiLevelType w:val="multilevel"/>${levels(i => `<w:numFmt w:val="${i % 2 ? 'lowerLetter' : 'decimal'}"/><w:lvlText w:val="%${i + 1}."/>`, from)}</w:abstractNum>`).join('')}<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${nums.map((_, k) => `<w:num w:numId="${k + 2}"><w:abstractNumId w:val="${k + 1}"/></w:num>`).join('')}</w:numbering>`;
  const type = (part, t) =>
      `<Override PartName="${part}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${t}+xml"/>`,
    rel = (id, t, to, out) =>
      `<Relationship Id="${id}" Type="${REL}/${t}" Target="${x(to)}"${out ? ' TargetMode="External"' : ''}/>`,
    rels = r =>
      `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${r}</Relationships>`;
  return zip([
    [
      '[Content_Types].xml',
      `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${type('/word/document.xml', 'document.main')}${type('/word/styles.xml', 'styles')}${type('/word/numbering.xml', 'numbering')}</Types>`,
    ],
    ['_rels/.rels', rels(rel('r1', 'officeDocument', 'word/document.xml'))],
    [
      'word/document.xml',
      `${XML}<w:document ${NS}><w:body>${body}<w:sectPr><w:pgSz w:w="${edge}" w:h="${look.paper === 'a4' ? 16838 : 15840}"/><w:pgMar w:top="${cv ? 860 : 1300}" w:right="${side}" w:bottom="${cv ? 800 : 1300}" w:left="${side}" w:header="700" w:footer="700" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    ],
    [
      'word/_rels/document.xml.rels',
      rels(
        rel('s1', 'styles', 'styles.xml') +
          rel('s2', 'numbering', 'numbering.xml') +
          links.map((h, i) => rel(`l${i + 1}`, 'hyperlink', h, true)).join(''),
      ),
    ],
    ['word/styles.xml', dress(STYLES)],
    ['word/numbering.xml', num],
  ]);
}
