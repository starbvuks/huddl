// Providers that take a key instead of a sign-in: DeepSeek, OpenAI, OpenRouter and the rest, and any address that speaks the same language. Each is its own provider.
import { S, api, esc, node, ui, menu, note } from './core.js';
import { providerMark } from './icons.js';
import { costs, heldSays, budget } from './usage.js';
const face = x =>
  `<span class="face">${providerMark(x.id) ?? `<b class="kletter">${esc(x.name[0].toUpperCase())}</b>`}</span>`;
const OWN = { id: '', name: 'Another address', page: '' };
export function keyed(box) {
  const el = node('<section class="keyed"></section>');
  box.append(el);
  let state = null,
    step = null,
    find = '',
    wrong = '',
    busy = false,
    sure = '';
  const go = async b => {
    busy = true;
    wrong = '';
    draw();
    try {
      state = S.keys = await api('keys', b);
      S.usage = await api('usage');
      step = null;
      sure = '';
      note(b.do === 'add' ? 'Connected. Its models are in the list now.' : 'Removed.');
    } catch (e) {
      wrong = e.message;
    }
    busy = false;
    draw();
  };
  const form =
    x => `<form class="kform" autocomplete="off"><div class="ac-top">${face(x)}<div class="grow"><div class="ac-name"><b>${esc(x.name)}</b></div><small>${x.page ? `<a href="${esc(x.page)}" target="_blank" rel="noopener noreferrer">Get a key from ${esc(x.name)}</a>` : 'Anything that works like OpenAI, also on this computer'}</small></div></div>
    <div class="kfields">${x.page ? '' : `<input name="name" placeholder="Name" aria-label="Name" maxlength="40" value="${esc(x.id ? x.name : '')}"><input name="url" placeholder="https://api.example.com/v1" aria-label="Address" spellcheck="false" value="${esc(x.url ?? '')}">`}<input name="key" type="password" placeholder="${x.page ? 'Paste your key' : 'Key, if it needs one'}" aria-label="Key" autocomplete="new-password" spellcheck="false"></div>
    ${wrong ? `<p class="kwrong" role="alert">${esc(wrong)}</p>` : ''}<div class="kends"><small class="grow">The key stays on this computer, sealed, and goes only to ${esc(x.page ? x.name : 'that address')}.</small><button type="button" class="btn plain" data-k="back"${busy ? ' disabled' : ''}>Cancel</button><button class="btn main"${busy ? ' disabled' : ''}>${busy ? 'Trying it' : 'Connect'}</button></div></form>`;
  const paid = x => {
    const l = S.usage?.[x.id]?.limits;
    return l?.length && (!x.url || l.some(l => l.spent));
  }; // an address of their own rarely says what it costs
  const card = x =>
    sure === x.id
      ? `<div class="acct"><div class="ac-top">${face(x)}<div class="grow"><div class="ac-name"><b>Remove ${esc(x.name)}?</b></div><small>Its key is deleted here. Everyone who runs on it stops answering.</small></div><button class="btn plain" data-k="keep">Keep</button><button class="btn main" data-k="remove" data-id="${esc(x.id)}"${busy ? ' disabled' : ''}>Remove</button></div></div>`
      : `<div class="acct"><div class="ac-top">${face(x)}<div class="grow"><div class="ac-name"><b>${esc(x.name)}</b><span class="stand ${x.trouble ? 'failed' : 'ready'}">${x.trouble ? 'Needs a look' : 'Ready'}</span></div><small>${esc(x.trouble || heldSays(S.usage?.[x.id]) || (x.url ? x.url.replace(/^https?:\/\//, '') : 'Runs on your own key'))}</small></div><button class="ib" data-k="more" data-id="${esc(x.id)}" aria-label="Options for ${esc(x.name)}" aria-haspopup="menu">${ui.ellipsis}</button></div>${paid(x) ? `<div class="ac-more"><div class="two">${costs(S.usage[x.id], x.id)}</div></div>` : ''}</div>`;
  const choices = () => {
    const q = find.trim().toLowerCase(),
      l = state.known.filter(k => !state.have.some(h => h.id === k.id) && k.name.toLowerCase().includes(q));
    return `${l.map(k => `<button class="kpick" data-k="pick" data-id="${esc(k.id)}">${face(k)}<span class="cut">${esc(k.name)}</span></button>`).join('')}<button class="kpick" data-k="own"><span class="face">${ui.link}</span><span class="cut">Another address</span></button>`;
  };
  const draw = () => {
    if (!state) return;
    const had = el.contains(document.activeElement) ? document.activeElement.name : '',
      kept = Object.fromEntries([...el.querySelectorAll('.kform input')].map(i => [i.name, i.value]));
    el.innerHTML = `<header><div class="grow"><b>With your own key</b><small>Each one stands by itself in the list of models</small></div>${step ? '' : `<button class="btn" data-k="add">${ui.plus}Add a provider</button>`}</header>${state.have
      .filter(x => step?.id !== x.id || !step.id)
      .map(card)
      .join(
        '',
      )}${step === 'pick' ? `<div class="kbox"><div class="kfind"><input name="find" placeholder="Find a provider" aria-label="Find a provider" value="${esc(find)}" spellcheck="false"><button class="btn plain" data-k="back">Cancel</button></div><div class="kgrid">${choices()}</div></div>` : step ? `<div class="kbox">${form(step)}</div>` : ''}`;
    for (const i of el.querySelectorAll('.kform input')) {
      if (kept[i.name]) i.value = kept[i.name];
      i.disabled = busy;
    }
    if (had) el.querySelector(`[name="${had}"]`)?.focus();
  };
  const to = (s, at) => {
    step = s;
    wrong = '';
    el.querySelectorAll('.kform input').forEach(i => {
      i.remove();
    });
    draw();
    el.querySelector(at)?.focus({ preventScroll: true });
    (s ? el.querySelector('.kbox') : el).scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  el.oninput = e => {
    if (e.target.name === 'find') {
      find = e.target.value;
      el.querySelector('.kgrid').innerHTML = choices();
    }
  };
  el.onsubmit = e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    go({ do: 'add', id: step.id || undefined, ...f });
  };
  budget(el, () => draw());
  el.onclick = e => {
    const b = e.target.closest('[data-k]');
    if (!b) return;
    const { k, id } = b.dataset,
      x = state.have.find(h => h.id === id);
    if (k === 'add') {
      find = '';
      to('pick', '[name=find]');
    } else if (k === 'back') to(null, '[data-k=add]');
    else if (k === 'pick')
      to(
        state.known.find(p => p.id === id),
        '[name=key]',
      );
    else if (k === 'own') to(OWN, '[name=name]');
    else if (k === 'keep') {
      sure = '';
      draw();
    } else if (k === 'remove') go({ do: 'remove', id });
    else if (k === 'more')
      menu(
        b,
        [
          { label: 'Change the key', icon: ui.pencil, run: () => to(x, '[name=key]') },
          {
            label: 'Look for new models',
            icon: ui['rotate-cw'],
            run: () =>
              api('setup', { do: 'check' }).then(
                c => {
                  S.catalog = c;
                  note('The list of models is up to date.');
                },
                x => note(x.message),
              ),
          },
          '-',
          {
            label: 'Remove',
            icon: ui['trash-2'],
            bad: true,
            run: () => {
              sure = id;
              draw();
            },
          },
        ],
        { end: true },
      );
  };
  api('keys').then(
    s => {
      state = S.keys = s;
      draw();
    },
    () => el.remove(),
  );
  return el;
}
