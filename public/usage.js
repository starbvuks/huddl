// How much of each plan is used: small meters in the sidebar, everything about them one click away, and the same bars on the Connections page.
import { S, $, esc, ib, ui, mark, show, placePop, setHtml, api, note } from './core.js';
export const NAMES = { claude: 'Claude', codex: 'Codex', cursor: 'Cursor', kimi: 'Kimi', opencode: 'OpenCode' },
  LOGO = {
    claude: { provider: 'claude', model: 'claude' },
    codex: { provider: 'codex', model: 'gpt' },
    cursor: { provider: 'cursor', model: '' },
    kimi: { provider: 'kimi', model: 'kimi' },
    opencode: { provider: 'opencode', model: '' },
  };
const rows = () =>
    Object.keys(NAMES)
      .filter(id => S.usage?.[id])
      .map(id => ({ id, ...S.usage[id] })),
  top = u => u.limits.reduce((a, b) => (!a || b.used > a.used ? b : a), null);
export const resets = (t, now = Date.now()) => {
  const m = Math.round((new Date(t) - now) / 60_000);
  return m <= 0
    ? 'resets now'
    : m < 60
      ? `resets in ${m} min`
      : m < 24 * 60
        ? `resets in ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`
        : `resets ${new Date(t).toLocaleString([], m < 6 * 1440 ? { weekday: 'long', hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric' }).replace(/:00(?=\s?[AP]M)/i, '')}`;
};
const hot = (l, cap) => (l.used >= (cap ?? 85) ? ' hot' : '');
const bar = (l, cap) =>
  `<span class="gauge${hot(l, cap)}${cap ? ' capped' : ''}"${cap ? ` style="--at:${cap}%"` : ''} role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${l.used}" aria-label="${esc(l.label)}"><i style="width:${Math.max(l.used, l.used ? 3 : 0)}%"></i></span>`;
// The budget is a line on the meter: past it, everybody on that AI is on ice until it starts over. Here is the knob that moves it. What runs on a key has no meter, so there it is an amount.
const said = (used, cap) => `${used}%${cap < 100 ? `<i> of ${cap}%</i>` : ''}`,
  words = cap => (cap < 100 ? `Budget: ${cap}%` : 'No budget. Drag to set one');
const knob = (l, cap, id) =>
  `<span class="lid${cap < 100 ? ' set' : ''}" style="--at:${cap}%">${bar(l, cap < 100 ? cap : undefined)}<input type="range" min="5" max="100" step="5" value="${cap}" data-cap="${id}" data-label="${esc(l.label)}" aria-label="Budget, ${esc(l.label)}" aria-valuetext="${words(cap)}" title="${words(cap)}"></span>`;
export const limits = (u, own = '') =>
  u.limits
    .map(l => {
      const cap = u.caps?.[l.label];
      return `<div class="limit"><div><span class="grow">${esc(l.label)}</span>${l.resets ? `<small>${esc(resets(l.resets))}</small>` : ''}<b>${own ? said(l.used, cap ?? 100) : `${l.used}%`}</b></div>${own ? knob(l, cap ?? 100, own) : bar(l, cap)}</div>`;
    })
    .join('') + (u.says ? `<p class="aside">${esc(u.says)}</p>` : '');
const money = n => `$${n < 100 ? n.toFixed(2) : Math.round(n).toLocaleString()}`;
export const costs = (u, id) =>
  u.limits
    .map(
      l =>
        `<div class="limit"><div><span class="grow">${esc(l.label)}</span><b>${money(l.spent)}</b></div><label class="most"><span class="grow">Budget</span><input inputmode="decimal" maxlength="9" autocomplete="off" placeholder="None" value="${u.caps?.[l.label] ? `$${u.caps[l.label]}` : ''}" data-most="${esc(id)}" data-label="${esc(l.label)}" aria-label="Budget, ${esc(l.label)}"></label></div>`,
    )
    .join('');
export const heldSays = u =>
  !u?.held
    ? ''
    : u.held.label === 'blind'
      ? 'Its meter cannot be read right now, so everyone on it is on ice'
      : `${u.held.label === 'out' ? 'Nothing left' : 'At your budget'}. Everyone on it is on ice${u.held.resets ? `, ${resets(u.held.resets)}` : ''}`;
// Said once, the moment a budget is reached or there is room again.
const nameOf = id =>
  NAMES[id] ?? S.keys?.have?.find(x => x.id === id)?.name ?? S.catalog?.find?.(p => p.id === id)?.name ?? id;
export function newlyHeld(was = {}, now = {}) {
  for (const id in now)
    if (was?.[id] && !was[id].held !== !now[id].held)
      note(
        now[id].held
          ? `${nameOf(id)}: ${heldSays(now[id])}.`
          : `There is room on ${nameOf(id)} again. Everyone on it is back.`,
      );
}
// One listener for every page that shows them.
export function budget(box, redraw) {
  const send = async (id, label, at) => {
    try {
      S.usage = await api('budgets', { id, label, at });
      drawUsage();
    } catch (e) {
      note(e.message);
    }
    redraw();
  };
  box.addEventListener('input', e => {
    const i = e.target;
    if (!i.dataset?.cap) return;
    const v = +i.value,
      b = i.closest('.limit').querySelector('b');
    i.parentElement.style.setProperty('--at', `${v}%`);
    i.parentElement.classList.toggle('set', v < 100);
    b.innerHTML = said(parseInt(b.textContent, 10), v);
    i.setAttribute('aria-valuetext', words(v));
    i.title = words(v);
  });
  box.addEventListener('change', e => {
    if (e.taken) return;
    e.taken = true;
    const { cap, most, label } = e.target.dataset ?? {},
      v = e.target.value;
    if (cap) send(cap, label, +v < 100 ? +v : null);
    else if (most) send(most, label, v.replace(/[^\d.]/g, '') || null);
  });
}
const here = u =>
  `${u.here.day.toLocaleString()} ${u.here.day === 1 ? 'reply' : 'replies'} here today, ${u.here.week.toLocaleString()} in 7 days`;
export function drawUsage() {
  const l = rows().filter(u => u.limits.length); // a free model has no limit, so there is nothing to measure
  $('usage').hidden = !l.length;
  if (!l.length) return;
  setHtml(
    $('usage'),
    l
      .map(u => {
        const t = top(u),
          cap = t && u.caps?.[t.label];
        return `<span class="plan${t ? hot(t, cap) : ''}">${mark(LOGO[u.id])}<span class="nm">${NAMES[u.id]}</span>${t ? `${bar(t, cap)}<b>${t.used}%</b>` : `<span class="gauge"></span><b class="none">–</b>`}</span>`;
      })
      .join(''),
  );
  draw?.();
}
let draw = null;
export const UDO = {
  usage: b => {
    const html = () =>
      `<div class="uses"><header><b class="grow">Usage</b>${ib('gauge', 'All about usage', 'data-do="usageAll"')}<button class="ib sm" data-again aria-label="Check again">${ui['rotate-cw']}</button></header>${rows()
        .map(
          u =>
            `<section><div class="uh"><span class="face">${mark(LOGO[u.id])}</span><b class="grow">${NAMES[u.id]}</b>${u.plan ? `<small>${esc(u.plan)}</small>` : ''}</div>${limits(u) || `<p>${u.page ? `Cursor shows its limits only on its own page. <a href="${esc(u.page)}" target="_blank" rel="noopener noreferrer">Open it</a>` : u.id === 'opencode' ? 'No plan limit. Free models, or whatever you connected there.' : 'No numbers right now.'}</p>`}<small>${esc(heldSays(u)) || here(u)}</small></section>`,
        )
        .join('')}</div>`;
    const p = show(b, html(), { up: true, cls: 'wide' });
    if (!p) return;
    draw = () => {
      if (p.isConnected && p.querySelector('.uses')) {
        p.innerHTML = html();
        placePop(true);
      } else draw = null;
    };
    p.onclick = e => {
      const a = e.target.closest('[data-again]');
      if (!a) return;
      e.stopPropagation();
      a.classList.add('turning');
      api('usage', { force: true }).then(
        u => {
          S.usage = u;
          drawUsage();
        },
        x => note(x.message),
      );
    };
  },
};
