// The apps everyone can use: connected once in Settings, there for every model.
import { loader, $, esc, ui, node, api, note, menu } from './core.js';

let all = null,
  known = [],
  box = null;
const SAYS = { ready: '', starting: 'Connecting', signin: 'Needs you to sign in', failed: 'Not working', off: 'Off' },
  letter = n => `<span class="lkMark" aria-hidden="true">${esc([...n][0]?.toUpperCase() ?? '?')}</span>`;
const sub = x =>
  x.state === 'ready'
    ? `${x.tools.length} ${x.tools.length === 1 ? 'tool' : 'tools'}<i>·</i>${esc(x.where)}`
    : x.state === 'off'
      ? 'Off'
      : `${SAYS[x.state]}${x.why ? `<i>·</i>${esc(x.why)}` : ''}`;
const rowOf = x =>
  `<div class="srow lk ${x.state}" data-id="${esc(x.id)}">${letter(x.name)}<div class="grow"><b>${esc(x.name)}</b><small class="cut2" data-tip="${esc(x.why || x.where)}">${sub(x)}</small></div>${x.state === 'signin' ? '<button class="btn main sm" data-lk="signin">Sign in</button>' : x.state === 'failed' ? '<button class="btn sm" data-lk="again">Try again</button>' : x.state === 'starting' ? '<span class="spin" role="status" aria-label="Connecting"></span>' : ''}<button class="ib" data-lk="more" aria-haspopup="menu" aria-label="More for ${esc(x.name)}">${ui.ellipsis}</button><button class="switch" role="switch" aria-checked="${x.on}" aria-label="Use ${esc(x.name)}" data-lk="turn"><i class="sw"></i></button></div>`;
export function apps(el) {
  box = el;
  draw();
  if (!all) api('links').then(take, e => note(e.message));
  else api('links').then(take, () => {});
}
const take = r => {
  if (r.known) known = r.known;
  all = r.links;
  draw();
};
document.addEventListener('links', e => {
  if (all) {
    all = e.detail;
    draw();
  }
});
function draw() {
  if (!box?.isConnected) return;
  if (!all) {
    box.innerHTML = loader();
    return;
  }
  const left = known.filter(k => !all.some(x => x.where === new URL(k.url).host)),
    focus = document.activeElement?.closest?.('#apps [data-lk]'),
    at = focus && [focus.closest('.srow')?.dataset.id, focus.dataset.lk];
  box.innerHTML = `${all.length ? `<div class="card">${all.map(rowOf).join('')}</div>` : ''}${left.length ? `<h3>${all.length ? 'More to connect' : 'Connect one'}</h3><div class="lkGrid">${left.map(k => `<button class="lkNew" data-lk="known" data-k="${k.id}">${letter(k.name)}<span class="grow"><b>${esc(k.name)}</b><small>${esc(k.about)}</small></span>${ui.plus}</button>`).join('')}</div>` : ''}<div class="lkEnds"><button class="btn" data-lk="own">${ui.plus}Connect something else</button></div>`;
  if (at) box.querySelector(`.srow[data-id="${at[0]}"] [data-lk="${at[1]}"]`)?.focus();
}
const send = b =>
  api('links', b).then(
    r => {
      take(r);
      return true;
    },
    e => {
      note(e.message);
      return false;
    },
  );
// Something of the user's own: an address, a command, or the settings another app shows for it.
function own() {
  const d = node('<dialog id="lkOwn" class="plate" aria-label="Connect something else"></dialog>');
  document.body.append(d);
  d.onclose = () => d.remove();
  d.onclick = e => {
    if (e.target === d) d.close();
  };
  let how = 'url';
  const HOW = {
    url: ['Address', 'Address', 'https://'],
    command: ['Command', 'Command', 'npx -y name-of-it'],
    paste: ['Paste settings', 'Settings', ''],
  };
  d.innerHTML = `<h2>Connect something else</h2><p class="say">Anything that speaks MCP. Its website shows one of these.</p><div class="lkHow" role="tablist">${Object.entries(
    HOW,
  )
    .map(([k, [n]]) => `<button type="button" role="tab" data-how="${k}" aria-selected="${k === how}">${n}</button>`)
    .join(
      '',
    )}</div><form><div class="lkBody"></div><p class="wrong" role="alert"></p><div class="ends"><span class="grow"></span><button type="button" class="btn" data-x>Cancel</button><button class="btn main">Connect</button></div></form>`;
  const f = d.querySelector('form'),
    body = f.querySelector('.lkBody'),
    key = () =>
      `<div class="lkKey"><input class="field" name="k" placeholder="${how === 'url' ? 'Authorization' : 'API_KEY'}" autocomplete="off" spellcheck="false" aria-label="Name of the key"><input class="field" name="v" type="password" placeholder="Value" autocomplete="off" aria-label="Value of the key"></div>`;
  const show = () => {
    body.innerHTML =
      how === 'paste'
        ? `<label for="lkText">Settings</label><textarea class="field code" id="lkText" rows="9" required spellcheck="false" placeholder='{ "mcpServers": { … } }'></textarea>`
        : `<label for="lkWhere">${HOW[how][1]}</label><input class="field code" id="lkWhere" required spellcheck="false" autocomplete="off" placeholder="${HOW[how][2]}"><label for="lkName">Name</label><input class="field" id="lkName" maxlength="40" autocomplete="off" placeholder="Optional"><label>Key, if it needs one</label><div class="lkKeys">${key()}</div><button type="button" class="btn sm" data-key>${ui.plus}Another key</button>`;
    body.querySelector('input, textarea').focus();
  };
  d.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.how) {
      how = b.dataset.how;
      for (const x of d.querySelectorAll('[data-how]')) x.setAttribute('aria-selected', x === b);
      f.querySelector('.wrong').textContent = '';
      show();
    } else if ('key' in b.dataset) {
      body.querySelector('.lkKeys').insertAdjacentHTML('beforeend', key());
      body.querySelector('.lkKeys').lastElementChild.querySelector('input').focus();
    } else if ('x' in b.dataset) d.close();
  });
  f.onsubmit = async e => {
    e.preventDefault();
    const go = f.querySelector('.btn.main');
    if (go.disabled) return;
    go.disabled = true;
    const keys = Object.fromEntries(
      [...f.querySelectorAll('.lkKey')]
        .map(r => [
          r.children[0].value.trim() || (r.children[1].value ? r.children[0].placeholder : ''),
          r.children[1].value.trim(),
        ])
        .filter(([k, v]) => k && v),
    );
    try {
      take(
        await api('links', {
          do: 'add',
          ...(how === 'paste'
            ? { paste: $('lkText').value }
            : { [how]: $('lkWhere').value.trim(), name: $('lkName').value.trim(), keys }),
        }),
      );
      d.close();
    } catch (x) {
      f.querySelector('.wrong').textContent = x.message;
      go.disabled = false;
    }
  };
  d.showModal();
  show();
}
function tools(x) {
  const d = node('<dialog class="plate lkTools" aria-label="What it can do"></dialog>');
  document.body.append(d);
  d.onclose = () => d.remove();
  d.onclick = e => {
    if (e.target === d || e.target.closest('[data-x]')) d.close();
  };
  d.innerHTML = `<h2>${esc(x.name)}</h2><p class="say">What everyone can do with it. Anything that only reads goes ahead. The rest follows the mode of the thread.</p><div class="scroll">${x.tools.map(t => `<div class="lkTool"><b>${esc(t.name.replace(/[_-]+/g, ' '))}</b>${t.reads ? '<em>Only reads</em>' : ''}<small>${esc(t.about)}</small></div>`).join('')}</div><div class="ends"><span class="grow"></span><button class="btn main" data-x>Close</button></div>`;
  d.showModal();
}
document.addEventListener('click', e => {
  const b = e.target.closest('#apps [data-lk]');
  if (!b) return;
  const id = b.closest('.srow')?.dataset.id,
    x = all?.find(x => x.id === id),
    what = b.dataset.lk;
  if (what === 'own') return own();
  if (what === 'known') {
    const k = known.find(k => k.id === b.dataset.k);
    b.disabled = true;
    return send({ do: 'add', name: k.name, url: k.url });
  }
  if (!x) return;
  if (what === 'turn') {
    const on = b.getAttribute('aria-checked') !== 'true';
    b.setAttribute('aria-checked', on);
    return setTimeout(() => send({ do: 'turn', id, on }), 160);
  }
  if (what === 'signin') {
    b.disabled = true;
    return send({ do: 'signin', id }).then(ok => {
      if (ok) note('Your browser opened. Sign in there, then come back.');
      else draw();
    });
  }
  if (what === 'again') {
    b.disabled = true;
    return send({ do: 'again', id });
  }
  if (what === 'more')
    menu(
      b,
      [
        ...(x.tools.length ? [{ label: 'What it can do', icon: ui['list-checks'], run: () => tools(x) }] : []),
        { label: 'Connect again', icon: ui['rotate-cw'], run: () => send({ do: 'again', id }) },
        '-',
        {
          label: 'Remove',
          sub: 'Forgets its sign-in and keys',
          icon: ui['trash-2'],
          danger: true,
          run: () => send({ do: 'drop', id }),
        },
      ],
      { end: true },
    );
});
