// The drawer of the preview: what the page says and asks for, what is wrong with it, and the element somebody pointed at. Everything in here comes out of the page, so it is only ever written, never run.
import { PC, esc, ib, setHtml, segs, ui } from './core.js';
import { WHAT, bytes, fails, kindsOf, time } from './preview-news.js';

/* ---------- drawing ---------- */
const send = (what, id, tip) =>
  ib('arrow-up', tip, `data-do="pvSend" data-what="${what}" data-id="${esc(id)}"`, 'pv-send');
const empty = (icon, head, text = '') =>
  `<div class="pv-none">${ui[icon]}<b>${head}</b>${text ? `<p>${text}</p>` : ''}</div>`;
const SIGN = { error: 'circle-alert', warn: 'circle-alert', info: 'chevron-right', debug: 'chevron-right' };
function consoleOf(n) {
  const l = n.only === 'bad' ? n.logs.filter(x => ['error', 'warn'].includes(x.level)) : n.logs;
  if (!l.length)
    return empty(
      'terminal',
      n.logs.length ? 'No errors' : 'Quiet so far',
      n.logs.length ? '' : 'What the page says and what goes wrong in it shows up here.',
    );
  return l
    .map(
      x =>
        `<div class="pv-line pv-${x.level}${n.open.has(x.id) ? ' open' : ''}" data-id="${x.id}"><button class="pv-say" data-do="pvOpen" data-id="${x.id}" aria-expanded="${n.open.has(x.id)}">${ui[SIGN[x.level]]}<span>${esc(x.text)}</span>${x.n > 1 ? `<em>${x.n}</em>` : ''}</button>${x.at ? `<small class="cut" data-tip="${esc(x.at)}">${esc(x.at.replace(/^.*\/(?=[^/]+$)/, '').replace(/\?[^:]*/, ''))}</small>` : ''}${x.level === 'error' ? send('log', x.id, 'Have them fix it') : ''}</div>`,
    )
    .join('');
}
function networkOf(n) {
  const all = [...n.nets.values()],
    l = n.only === 'bad' ? all.filter(fails) : all;
  if (!l.length) return empty('globe', all.length ? 'Nothing failed' : 'No requests yet');
  return l
    .map(x => {
      const bad = fails(x),
        on = n.open.has(x.id),
        state = x.status === undefined ? '' : x.status === 0 ? 'failed' : (x.status ?? 'ok');
      return `<div class="pv-line pv-net${bad ? ' pv-error' : ''}${on ? ' open' : ''}" data-id="${esc(x.id)}"><button class="pv-say" data-do="pvOpen" data-id="${esc(x.id)}" aria-expanded="${on}"><i>${esc(x.kind === 'fetch' || x.kind === 'xhr' ? x.method : x.kind)}</i><span>${esc(x.url)}</span></button><b>${state}</b><small>${x.ms === undefined ? '…' : time(x.ms)}${x.size ? `, ${bytes(x.size)}` : ''}</small>${bad ? send('net', x.id, 'Have them fix it') : ''}${on && (x.body || x.type) ? `<pre>${esc(x.body || x.type)}</pre>` : ''}</div>`;
    })
    .join('');
}
function checksOf(n) {
  if (!n.found) return empty('list-checks', 'Looking at the page');
  const l = kindsOf(n.found);
  if (!l.length)
    return empty('check', 'Nothing found', 'Contrast, names, labels, sizes and headings are fine on this page.');
  return `${l
    .map(
      ([k, all]) =>
        `<section class="pv-kind"><header><b>${WHAT[k][0]}</b>${all.length > 1 || all[0].path ? `<em>${all.length}</em>` : ''}${WHAT[k][1] ? `<small>${WHAT[k][1]}</small>` : ''}</header>${[
          ...Map.groupBy(
            all.filter(x => x.path),
            x => `${x.text}|${x.more}`,
          ).values(),
        ]
          .map(
            ([x, ...same]) =>
              `<button class="pv-hit" data-do="pvChoose" data-path="${esc(x.path)}"><span class="cut">${esc(x.text || x.path)}${same.length ? `<em>${same.length + 1} times</em>` : ''}</span>${x.more ? `<small>${esc(x.more)}</small>` : ''}</button>`,
          )
          .join('')}</section>`,
    )
    .join('')}`;
}
// What can be tried out on an element. The rest of its styles is for reading.
const TRY = [
  ['color', 'Text'],
  ['background-color', 'Behind it'],
  ['font-size', 'Size'],
  ['font-weight', 'Weight'],
  ['line-height', 'Line height'],
  ['padding', 'Inside'],
  ['margin', 'Around it'],
  ['border-radius', 'Corners'],
  ['gap', 'Between'],
  ['opacity', 'Opacity'],
];
const solid = v => (/^#[0-9a-f]{6}/i.test(v) ? v.slice(0, 7) : '#ffffff');
function elementOf(n, picking) {
  const e = n.el;
  if (!e)
    return empty(
      'mouse-pointer',
      picking ? 'Point at something' : 'Nothing picked yet',
      picking
        ? 'Click it to see what it is and to say what should change.'
        : 'Press the arrow in the bar, then something on the page.',
    );
  const c = e.contrast,
    row = (k, v, cls = '') => (v ? `<div class="${cls}"><dt>${k}</dt><dd>${v}</dd></div>` : ''),
    four = l => (l.every(x => x === l[0]) ? l[0] : l.join(' ')),
    changed = n.tried.size;
  return `<div class="pv-el"><nav class="pv-up">${e.up
    .map((x, i) => `<button data-do="pvOuter" data-i="${i}">${esc(x)}</button>`)
    .toReversed()
    .slice(-3)
    .join(
      ui['chevron-right'],
    )}${e.up.length ? ui['chevron-right'] : ''}<b class="cut" data-tip="${esc(e.path)}">${esc(e.tag + (e.id ? `#${e.id}` : e.classes[0] ? `.${e.classes[0]}` : ''))}</b></nav>${e.file ? `<p class="pv-file cut" data-tip="${esc(e.file)}">${ui['file-text']}${esc(e.file)}</p>` : ''}
<form class="pv-ask"><textarea class="field" rows="1" maxlength="2000" placeholder="Say what should change here">${esc(n.words ?? '')}</textarea><div>${changed ? `<small>${changed} tried out</small><button type="button" class="btn" data-do="pvUndo">Undo</button>` : ''}<button class="btn main" type="submit" data-tip="${PC ? 'Ctrl ' : '⌘'}↩">Send</button></div></form>
<div class="pv-two"><section><h4>Try it out</h4>${e.plain ? `<label class="wide"><span>Words</span><input class="field" data-try="text" value="${esc(e.text)}" maxlength="400"></label>` : ''}${TRY.filter(
    ([k]) => k !== 'gap' || /flex|grid/.test(e.style.display),
  )
    .map(
      ([k, name]) =>
        `<label${n.tried.has(k) ? ' class="on"' : ''}><span>${name}</span>${/color/.test(k) ? `<input type="color" data-try="${k}" value="${solid(e.style[k])}" aria-label="${name}, pick a colour">` : ''}<input class="field" data-try="${k}" value="${esc(e.style[k])}" spellcheck="false"></label>`,
    )
    .join(
      '',
    )}</section><section><h4>What it is</h4><dl>${row('Size', `${e.box.w} × ${e.box.h}`)}${row('Inside', four(e.padding))}${row('Border', e.border.some(Boolean) ? four(e.border) : '')}${row('Around it', e.margin.some(Boolean) ? four(e.margin) : '')}${row('Contrast', c ? `${c.ratio}${c.ratio < c.need ? `, needs ${c.need}` : ''}` : '', c && c.ratio < c.need ? 'bad' : '')}${row('Read out as', esc([e.name && `“${e.name}”`, e.role].filter(Boolean).join(', ') || (e.focus ? 'nothing' : '')), e.focus && !e.name ? 'bad' : '')}${row('Part of', esc(e.names.join(' in ')))}${row('Letters', esc(e.style['font-family']))}</dl><details${n.all ? ' open' : ''}><summary>All its styles</summary><dl>${Object.entries(
    e.style,
  )
    .filter(([, v]) => v && !['none', 'normal', 'auto', '0px'].includes(v))
    .map(([k, v]) => row(k, `${esc(v)}${e.vars[k] ? ` <i>${esc(e.vars[k])}</i>` : ''}`))
    .join('')}</dl></details></section></div></div>`;
}
/** `tab` is console, network, checks or element. */
export function drawDrawer(box, n, tab, picking) {
  const [, head, body] = box.children,
    errors = n.logs.filter(x => x.level === 'error').length,
    failed = [...n.nets.values()].filter(fails).length,
    red = k => (k ? `<em class="bad">${k}</em>` : '');
  setHtml(
    head,
    `${segs('pvTab', tab, [
      ['console', `Console${red(errors)}`],
      ['network', `Network${red(failed)}`],
      ['checks', 'Checks'],
      ['element', 'Element'],
    ])}<span class="grow"></span>${['console', 'network'].includes(tab) ? `${ib('circle-alert', 'Only errors', `data-do="pvOnly" aria-pressed="${n.only === 'bad'}"`)}${ib('trash-2', 'Clear', 'data-do="pvClear"')}` : ''}${tab === 'checks' && n.found?.length ? '<button class="btn" data-do="pvSend" data-what="found">Have them fixed</button>' : ''}${tab === 'checks' ? ib('rotate-cw', 'Look again', 'data-do="pvCheck"') : ''}${tab === 'element' && n.el ? ib('image', 'Picture of it into your message', 'data-do="pvShotEl"') : ''}${ib('x', 'Close', 'data-do="pvDrawer"')}`,
  );
  // Somebody writes or tries something in there: only what came from the page is new.
  if (
    body.contains(document.activeElement) &&
    document.activeElement.matches('input, textarea') &&
    tab === 'element' &&
    body.dataset.for === (n.el?.path ?? '')
  )
    return;
  const low = body.scrollHeight - body.scrollTop - body.clientHeight < 40,
    y = body.dataset.tab === tab ? body.scrollTop : 0;
  body.dataset.for = n.el?.path ?? '';
  setHtml(
    body,
    { console: consoleOf, network: networkOf, checks: checksOf, element: () => elementOf(n, picking) }[tab](n),
  );
  body.scrollTop = ['console', 'network'].includes(tab) && (low || body.dataset.tab !== tab) ? body.scrollHeight : y;
  body.dataset.tab = tab;
}
