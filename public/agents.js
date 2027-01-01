// The agents Huddl knows beside the ones that are always in the list, and one of the person's own. Only what somebody adds gets a card. Comes when Connections is open.
import { api, esc, ui } from './core.js';
import { signOf } from './icons.js';
const face = x => `<span class="face">${signOf(x)}</span>`;
/** `added` hears the id of an agent that has just been given a card. Gives back a way to have it look again. */
export function others(el, added) {
  let list = null,
    step = '',
    find = '',
    wrong = '',
    busy = '';
  const pick = a =>
    `<button class="kpick" data-a="add" data-id="${esc(a.id)}" title="${esc(a.gives)}"${busy ? ' disabled' : ''}>${face(a)}<span class="cut">${esc(a.name)}</span></button>`;
  const choices = () => {
    const q = find.trim().toLowerCase(),
      l = list.filter(a => !a.added && `${a.name} ${a.gives}`.toLowerCase().includes(q));
    return `${[...l.filter(a => a.here), ...l.filter(a => !a.here)].map(pick).join('')}<button class="kpick" data-a="own"><span class="face">${ui.terminal ?? ui.plug}</span><span class="cut">Another ACP agent</span></button>`;
  };
  const own = () =>
    `<form class="kform" autocomplete="off"><div class="ac-top"><span class="face">${ui.terminal ?? ui.plug}</span><div class="grow"><div class="ac-name"><b>Another ACP agent</b></div><small>Any program that speaks the Agent Client Protocol</small></div></div>
    <div class="kfields"><input name="name" placeholder="Name" aria-label="Name" maxlength="40"><input name="line" placeholder="Command that starts it, like my-agent acp" aria-label="Command" spellcheck="false" autocapitalize="off" maxlength="1000"></div>
    ${wrong ? `<p class="kwrong" role="alert">${esc(wrong)}</p>` : ''}<div class="kends"><small class="grow">It runs on this computer as you, so add only what you trust.</small><button type="button" class="btn plain" data-a="back"${busy ? ' disabled' : ''}>Cancel</button><button class="btn main"${busy ? ' disabled' : ''}>${busy ? 'Trying it' : 'Add'}</button></div></form>`;
  const draw = () => {
    if (!list) return;
    const found = list.filter(a => a.here && !a.added),
      had = el.contains(document.activeElement) ? document.activeElement.name : '',
      kept = Object.fromEntries([...el.querySelectorAll('.kform input')].map(i => [i.name, i.value]));
    el.innerHTML = `<header><div class="grow"><b>More agents</b><small>${step === 'pick' ? 'Huddl installs the one you click if it is missing, then opens its sign-in' : found.length && !step ? 'These are on this computer already. Click one to add it' : 'Copilot, Gemini, Goose and others, or one of your own'}</small></div>${step ? '' : `<button class="btn" data-a="pick">${ui.plus}Add an agent</button>`}</header>${
      step === 'pick'
        ? `<div class="kbox"><div class="kfind"><input name="find" placeholder="Find an agent" aria-label="Find an agent" value="${esc(find)}" spellcheck="false"><button class="btn plain" data-a="back">Cancel</button></div><div class="kgrid">${choices()}</div></div>`
        : step === 'own'
          ? `<div class="kbox">${own()}</div>`
          : found.length
            ? `<div class="kgrid">${found.map(pick).join('')}</div>`
            : ''
    }${wrong && step !== 'own' ? `<p class="kwrong" role="alert">${esc(wrong)}</p>` : ''}`;
    for (const i of el.querySelectorAll('.kform input')) {
      if (kept[i.name]) i.value = kept[i.name];
      i.disabled = !!busy;
    }
    if (had) el.querySelector(`[name="${had}"]`)?.focus();
  };
  const to = (s, at) => {
    step = s;
    wrong = '';
    draw();
    el.querySelector(at)?.focus({ preventScroll: true });
    (s ? el.querySelector('.kbox') : el).scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const go = async b => {
    if (busy) return;
    busy = b.do;
    wrong = '';
    draw();
    try {
      const r = await api('agents', b);
      list = r.list;
      step = find = '';
      busy = '';
      draw();
      await added(r.id);
      return;
    } catch (e) {
      wrong = e.message;
    }
    busy = '';
    draw();
  };
  el.oninput = e => {
    if (e.target.name !== 'find') return;
    find = e.target.value;
    el.querySelector('.kgrid').innerHTML = choices();
  };
  el.onsubmit = e => {
    e.preventDefault();
    const { name, line } = Object.fromEntries(new FormData(e.target));
    go({ do: 'own', name, line });
  };
  el.onclick = e => {
    const { a, id } = e.target.closest('[data-a]')?.dataset ?? {};
    if (a === 'pick') {
      find = '';
      to('pick', '[name=find]');
    } else if (a === 'own') to('own', '[name=name]');
    else if (a === 'back') to('', '[data-a=pick]');
    else if (a === 'add') go({ do: 'add', id });
  };
  const look = () =>
    api('agents').then(
      l => {
        list = l;
        draw();
      },
      () => {},
    );
  look();
  return look;
}
