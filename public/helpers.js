// The helpers someone has at work: under their name in People, as steps in the chat, and each one open to read, to speak to and to stop.
import { S, api, esc, mark, modelName, node, note, seat, show, shut } from './core.js';
import { time } from './steps.js';

const KIND = { send: 'finds something out', split: 'builds a part', own: 'started by its own app' };
export const helpersOf = id =>
  (S.cur.acts ?? []).filter(a => a.kind === 'helper' && a.by === id && a.state === 'running');
const logs = new Map(),
  lines = id => (logs.get(id) ?? '').split('\n').filter(Boolean),
  short = l =>
    l.startsWith('? ')
      ? `Searches “${l.slice(2)}”`
      : /^https?:/.test(l)
        ? l.replace(/^https?:\/\/(www\.)?/, '')
        : /[\\/]/.test(l) && !/\s/.test(l)
          ? l.split(/[\\/]/).slice(-2).join('/')
          : l,
  on = a => (a.helper ? modelName(a.helper.provider, a.helper.model) : ''),
  since = a => time(a.took ?? Date.now() - +new Date(a.at)) || 'just now';

export const helperRows = id => {
  const l = helpersOf(id);
  return l.length
    ? `<div class="helpers">${l
        .map(
          a =>
            `<button data-do="helper" data-id="${esc(a.id)}" aria-label="Open the helper ${esc(a.title)}"><span class="hm">${mark(a.helper ?? {})}</span><span class="grow"><b class="cut">${esc(a.title)}</b><small class="cut" data-last="${esc(a.id)}">${esc(short(lines(a.id).at(-1) ?? 'Starting'))}</small></span><time>${esc(since(a))}</time></button>`,
        )
        .join('')}</div>`
    : '';
};
// The same inside, whether it is opened from People or from a step in the chat.
export const helperBody = (a, thread = S.cur.id) => {
  const mine = thread === S.cur.id && a.state === 'running' && a.helper?.kind !== 'own';
  return `<div class="hcap">${esc([on(a), KIND[a.helper?.kind], since(a)].filter(Boolean).join(', '))}</div>${a.detail ? `<p class="hw">${esc(a.detail)}</p>` : ''}${
    a.state === 'running'
      ? `<ol class="hlog" data-hlog="${esc(a.id)}">${steps(a.id)}</ol>`
      : a.out
        ? `<div class="hsaid">${esc(a.out)}</div>`
        : `<p>${a.state === 'stopped' ? 'It was stopped.' : a.state === 'lost' ? 'It ended when Huddl restarted.' : 'It came back without words.'}</p>`
  }${mine ? `<form class="hgo" data-helper="${esc(a.id)}"><input class="field" maxlength="4000" autocomplete="off" placeholder="Tell it something" aria-label="Tell it something"><button class="btn sm">Send</button><button type="button" class="btn sm" data-stop>Stop</button></form>` : ''}`;
};
const steps = id =>
  lines(id)
    .slice(-12)
    .map(l => `<li>${esc(short(l))}</li>`)
    .join('') || '<li>Starting</li>';
export function openHelper(at, id) {
  const a = S.cur.acts.find(x => x.id === id);
  if (!a) return;
  show(
    at,
    `<div class="hhead"><span class="hm">${mark(a.helper ?? {})}</span><b>${esc(a.title)}</b></div>${helperBody(a)}`,
    { cls: 'helper' },
  );
}
export function helperFlow(id, out) {
  if (!id.startsWith('help-')) return false;
  logs.set(id, out);
  if (logs.size > 200) logs.delete(logs.keys().next().value);
  const last = short(lines(id).at(-1) ?? '');
  for (const e of document.querySelectorAll(`[data-last="${id}"]`)) e.textContent = last;
  for (const e of document.querySelectorAll(`[data-hlog="${id}"]`)) e.innerHTML = steps(id);
  return true;
}
// It is over: whoever has it open sees what it came back with.
export function helperDone(a) {
  if (a.kind !== 'helper' || a.state === 'running') return;
  const box = document.querySelector(`.helper [data-hlog="${a.id}"]`)?.closest('.helper');
  if (!box) return;
  const head = box.querySelector('.hhead');
  box.replaceChildren(head, ...node(`<div>${helperBody(a)}</div>`).childNodes);
}
const send = (id, o) => api(`threads/${S.cur.id}/helper`, { act: id, ...o });
document.addEventListener('submit', async e => {
  const f = e.target.closest?.('.hgo');
  if (!f) return;
  e.preventDefault();
  const field = f.querySelector('input'),
    text = field.value.trim();
  if (!text) return;
  try {
    await send(f.dataset.helper, { text });
    field.value = '';
    note('It hears you after the step it is at');
  } catch (err) {
    note(err.message);
  }
});
document.addEventListener('click', async e => {
  const b = e.target.closest?.('.hgo [data-stop]');
  if (!b) return;
  b.disabled = true;
  try {
    const f = b.closest('.hgo');
    await send(f.dataset.helper, { stop: true });
    note(`Stopped. ${seat(S.cur.acts.find(x => x.id === f.dataset.helper)?.by)?.name ?? 'Its owner'} is told`);
    if (f.closest('#pop.helper')) shut();
  } catch (err) {
    note(err.message);
    b.disabled = false;
  }
});
