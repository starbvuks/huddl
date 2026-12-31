// The terminal under the chat. It is the user's own: nothing in it is saved, and nobody else sees it unless it is handed to them.
import { PC, S, $, esc, ui, ib, api, note, store, setHtml, groupOf, node } from './core.js';
import { pick } from './panel.js';
import { forUs } from './comfort.js';
import { look } from './core.js';
import { clipKey } from './keymap.js';
import { ANSI } from './themes.js';
const at = () => groupOf(S.cur)?.id ?? S.cur?.id,
  box = () => $('shell'),
  post = (id, b) => api(`threads/${id}/shell`, b);
let kit = null,
  terms = new Map(),
  of = '',
  on = '',
  opening = false;
const load = () =>
  (kit ??= Promise.all([
    import('/vendor/term.js'),
    new Promise(r => {
      const l = node('<link rel="stylesheet" href="/vendor/term.css">');
      l.onload = l.onerror = r;
      document.head.append(l);
    }),
  ])
    .then(([m]) => m)
    .catch(e => {
      kit = null;
      throw e;
    }));
const shade = () => {
  const c = getComputedStyle(document.documentElement),
    v = n => c.getPropertyValue(n).trim(),
    dark = document.documentElement.dataset.theme === 'dark';
  return {
    background: v('--bg'),
    foreground: v('--text'),
    cursor: v('--text'),
    cursorAccent: v('--bg'),
    selectionBackground: dark ? '#ffffff30' : '#00000022',
    ...ANSI[dark ? 'dark' : 'light'],
  };
};
// Keys go out one after the other, and what is typed meanwhile goes along with the next.
function typer(id) {
  let held = '',
    busy = false;
  const go = async () => {
    busy = true;
    while (held) {
      const data = held;
      held = '';
      await post(of, { do: 'type', id, data }).catch(e => note(e.message));
    }
    busy = false;
  };
  return d => {
    held += d;
    if (!busy) go();
  };
}
const letters = () => ({
  fontFamily: getComputedStyle(document.documentElement).getPropertyValue('--mono') || 'Menlo, monospace',
  fontSize: +look('code'),
});
async function put(s) {
  const { Terminal, FitAddon } = await load(),
    el = node('<div class="screen"></div>');
  $('screens').append(el);
  const term = new Terminal({
      ...letters(),
      lineHeight: 1.25,
      theme: shade(),
      cursorBlink: true,
      scrollback: 5000,
      macOptionIsMeta: false,
      allowProposedApi: false,
    }),
    fit = new FitAddon();
  term.loadAddon(fit);
  term.open(el);
  const t = { ...s, term, fit, el, late: [] };
  terms.set(s.id, t);
  term.onData(typer(s.id));
  term.attachCustomKeyEventHandler(e => {
    const does = clipKey(e, PC, term.hasSelection());
    // Pasting is left to the browser. After a copy the same keys stop a program again.
    if (does === 'copy' && e.type === 'keydown') {
      e.preventDefault();
      e.stopPropagation();
      navigator.clipboard.writeText(term.getSelection()).catch(() => note('That could not be copied.'));
      term.clearSelection();
    }
    return !does && !forUs(e);
  });
  let told = '';
  term.onResize(({ cols, rows }) => {
    if (told !== (told = `${cols}x${rows}`)) post(of, { do: 'size', id: s.id, cols, rows }).catch(() => {});
  });
  if (s.text) term.write(s.text);
  for (const d of early.get(s.id) ?? []) heard(d);
  early.delete(s.id);
  return t;
}
const early = new Map(),
  heard = d => {
    const t = terms.get(d.id);
    if (!t) {
      if (d.of === of && d.data) early.set(d.id, [...(early.get(d.id) ?? []), d]);
      return;
    }
    if ('over' in d) return gone(d.id);
    if (d.n <= t.n) return;
    t.term.write(d.data.slice(-(d.n - t.n)));
    t.n = d.n;
  };
export const shellSaid = d => {
  if (d.of === of) heard(d);
};
function gone(id) {
  const t = terms.get(id);
  if (!t) return;
  t.term.dispose();
  t.el.remove();
  terms.delete(id);
  if (on === id) on = [...terms.keys()].at(-1) ?? '';
  if (!terms.size) hide();
  else draw();
}
const size = () => {
  const t = terms.get(on);
  if (t && !box().hidden && t.el.offsetHeight > 20)
    try {
      t.fit.fit();
    } catch {}
};
function draw() {
  setHtml(
    $('shellTabs'),
    [...terms.values()]
      .map(
        (t, i) =>
          `<span class="term${t.id === on ? ' on' : ''}"><button data-do="shellGo" data-id="${t.id}">${ui.terminal}<span class="cut">${esc(t.name)}${terms.size > 1 ? ` ${i + 1}` : ''}</span></button><button class="endit" data-do="shellEnd" data-id="${t.id}" aria-label="Close this terminal">${ui.x}</button></span>`,
      )
      .join('') +
      ib('plus', 'Another terminal', 'data-do="shellNew"') +
      `<span class="grow"></span>${ib('messages-square', 'Show them what it says', 'data-do="shellAsk"')}${ib('chevron-down', 'Hide, it keeps running', 'data-do="shell"')}`,
  );
  for (const t of terms.values()) t.el.hidden = t.id !== on;
  $('shellBtn').setAttribute('aria-pressed', !box().hidden);
  requestAnimationFrame(size);
}
const tell = () => document.dispatchEvent(new Event('shell'));
const hide = () => {
  box().hidden = true;
  store.removeItem(`shell:${of}`);
  $('shellBtn').setAttribute('aria-pressed', 'false');
  tell();
  $('text').focus();
};
const clear = () => {
  for (const t of terms.values()) {
    t.term.dispose();
    t.el.remove();
  }
  terms.clear();
  early.clear();
  on = '';
};
async function another() {
  if (opening) return;
  opening = true;
  try {
    const s = await post(of, { do: 'open', cols: 90, rows: 14 });
    on = s.id;
    await put(s);
    draw();
    terms.get(on)?.term.focus();
  } catch (e) {
    note(e.message);
    if (!terms.size) hide();
  }
  opening = false;
}
async function reveal(focus) {
  box().hidden = false;
  store[`shell:${of}`] = 'on';
  tell();
  const here = of;
  try {
    await load();
    if (!terms.size)
      for (const s of await api(`threads/${of}/shells`)) if (of === here && !terms.has(s.id)) await put(s);
  } catch (e) {
    hide();
    return note(e.message || 'The terminal could not start.');
  }
  if (of !== here) return;
  if (!terms.size) return another();
  on ||= [...terms.keys()][0];
  draw();
  if (focus) terms.get(on)?.term.focus();
}
// Each thread has its own drawer, open or closed as it was left.
export function drawShell() {
  if (S.side) return;
  if (S.deck) {
    if (of) clear();
    of = '';
    box().hidden = true;
    return;
  }
  const id = at();
  $('shellBtn').hidden = !S.cur?.folder && box().hidden;
  if (id === of) return;
  clear();
  of = id;
  if (store[`shell:${of}`]) reveal(false);
  else box().hidden = true;
  draw();
}
export const dressShell = () => {
  const l = letters();
  for (const t of terms.values()) {
    t.term.options.theme = shade();
    if (t.term.options.fontSize !== l.fontSize || t.term.options.fontFamily !== l.fontFamily)
      Object.assign(t.term.options, l);
  }
  size();
};
new ResizeObserver(() => size()).observe(box());
$('shellGrip').addEventListener('pointerdown', e => {
  const y = e.clientY,
    h = box().offsetHeight,
    g = $('shellGrip');
  g.setPointerCapture(e.pointerId);
  document.body.classList.add('dragging');
  g.onpointermove = m => {
    const v = Math.max(120, Math.min(h + y - m.clientY, innerHeight * 0.7));
    box().style.height = `${v}px`;
    store.shellHeight = v;
  };
  g.onpointerup = g.onpointercancel = () => {
    g.onpointermove = g.onpointerup = g.onpointercancel = null;
    document.body.classList.remove('dragging');
  };
});
if (+store.shellHeight) box().style.height = `${Math.min(+store.shellHeight, innerHeight * 0.7)}px`;
export const SDO = {
  shell: () => (box().hidden ? reveal(true) : hide()),
  shellNew: another,
  shellGo: b => {
    on = b.dataset.id;
    draw();
    terms.get(on)?.term.focus();
  },
  shellEnd: b => post(of, { do: 'end', id: b.dataset.id }).catch(e => note(e.message)),
  shellAsk: () => {
    const t = terms.get(on)?.term;
    if (!t) return;
    let s = t.getSelection().trim();
    if (!s) {
      const b = t.buffer.active,
        l = [];
      for (let i = Math.max(0, b.length - 60); i < b.length; i++) l.push(b.getLine(i)?.translateToString(true) ?? '');
      s = l.join('\n').trim().split('\n').slice(-24).join('\n');
    }
    if (!s) return note('It is empty.');
    pick('shell', { kind: 'quote', text: `From my terminal:\n${s}`.slice(-1190), by: 'user' });
    $('text').focus();
  },
};
