// The apps everyone can use: connected once in Settings, there for every model.
import { loader, esc, ui, api, note, menu } from './core.js';

let all = null,
  rev = -1, // which news it is from: an answer can come after something newer
  known = [],
  box = null,
  more = null; // links-more.js, once the page was opened
const letter = n => `<span class="lkMark" aria-hidden="true">${esc([...n][0]?.toUpperCase() ?? '?')}</span>`,
  count = n => `${n} ${n === 1 ? 'tool' : 'tools'}`,
  // How it stands, in words, and the button that mends it.
  STANDS = {
    ready: x => ['Works', count(x.tools.length), x.where],
    starting: () => ['Connecting'],
    signin: x => ['Needs you to sign in', x.why],
    key: x => [
      x.lacks.length
        ? `Needs a key${x.lacks.some(k => !/^authorization$/i.test(k)) ? `: ${x.lacks.join(', ')}` : ''}`
        : 'Needs a key',
      x.why,
    ],
    failed: x => ['Does not answer', x.why.replace(/^It did not answer\. /, '')],
    off: () => ['Off'],
  },
  MENDS = {
    signin: '<button class="btn main sm" data-lk="signin">Sign in</button>',
    key: '<button class="btn main sm" data-lk="key">Add key</button>',
    failed: '<button class="btn sm" data-lk="again">Try again</button>',
    starting: '<span class="spin" role="status" aria-label="Connecting"></span>',
  };
const rowOf = x => {
  const s = [
    ...STANDS[x.state](x),
    x.who.length && more ? `only for ${more.whose(x.who)}` : '',
    x.plugin && x.plugin.toLowerCase() !== x.name.toLowerCase() ? `plugin ${x.plugin}` : '',
  ].filter(Boolean);
  return `<div class="srow lk ${x.state}" data-id="${esc(x.id)}">${letter(x.name)}<div class="grow"><b class="cut1">${esc(x.name)}</b><small class="cut2" data-tip="${esc(s.join(' · '))}">${s.map(esc).join('<i>·</i>')}</small></div>${MENDS[x.state] ?? ''}<button class="ib" data-lk="more" aria-haspopup="menu" aria-label="More for ${esc(x.name)}">${ui.ellipsis}</button><button class="switch" role="switch" aria-checked="${x.on}" aria-label="Use ${esc(x.name)}" data-lk="turn"><i class="sw"></i></button></div>`;
};
export async function apps(el) {
  box = el;
  draw();
  // Opened again, Huddl itself may have started anew and count from the beginning.
  rev = -1;
  api('links').then(take, e => note(e.message));
  more ??= await import('./links-more.js').catch(() => null);
  await more?.look();
  draw();
}
const take = r => {
  if (r.known) known = r.known;
  if (r.rev >= rev) {
    all = r.links;
    rev = r.rev;
  }
  draw();
};
document.addEventListener('links', e => {
  if (all) take(e.detail);
});
function draw() {
  if (!box?.isConnected) return;
  if (!all) {
    box.innerHTML = loader();
    return;
  }
  const host = k => new URL(k.url).host,
    left = known.filter(k => !all.some(x => x.where === host(k)) && !more?.isThere(host(k))),
    focus = document.activeElement?.closest?.('#apps [data-lk]'),
    at = focus && [focus.closest('.srow')?.dataset.id, focus.dataset.lk];
  box.innerHTML = `${all.length ? `<div class="card">${all.map(rowOf).join('')}</div>` : ''}${more?.found() ?? ''}${left.length ? `<h3>${all.length ? 'More to connect' : 'Connect one'}</h3><div class="lkGrid">${left.map(k => `<button class="lkNew" data-lk="known" data-k="${k.id}">${letter(k.name)}<span class="grow"><b>${esc(k.name)}</b><small>${esc(k.about)}</small></span>${ui.plus}</button>`).join('')}</div>` : ''}<div class="lkEnds"><button class="btn" data-lk="own">${ui.plus}Connect something else</button></div>`;
  if (at?.[0]) box.querySelector(`.srow[data-id="${at[0]}"] [data-lk="${at[1]}"]`)?.focus();
}
// What was found changes with what is connected. The answer is taken at once: news that comes while looking is newer than it.
const both = async r => {
  take(r);
  await more?.look();
  draw();
};
const send = (b, then = take) =>
  api('links', b).then(
    r => {
      then(r);
      return true;
    },
    e => {
      note(e.message);
      return false;
    },
  );
document.addEventListener('click', e => {
  const b = e.target.closest('#apps [data-lk]');
  if (!b) return;
  const id = b.closest('.srow')?.dataset.id,
    x = all?.find(x => x.id === id),
    what = b.dataset.lk;
  if (what === 'own') return more?.own(both);
  if (what === 'showAll') {
    more.showAll();
    return draw();
  }
  if (what === 'known') {
    const k = known.find(k => k.id === b.dataset.k);
    b.disabled = true;
    return send({ do: 'add', name: k.name, url: k.url });
  }
  if (what === 'bring' || what === 'bringAll') {
    b.disabled = true;
    return send({ do: 'bring', ids: what === 'bring' ? [b.closest('.srow').dataset.found] : 'all' }, both).then(
      ok => ok || draw(),
    );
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
  if (what === 'key') return more?.key(x, take);
  if (what === 'again') {
    b.disabled = true;
    return send({ do: 'again', id });
  }
  if (what === 'more')
    menu(
      b,
      [
        ...(x.tools.length ? [{ label: 'What it can do', icon: ui['list-checks'], run: () => more?.tools(x) }] : []),
        {
          label: 'Who can use it',
          sub: x.who.length ? `Only ${more?.whose(x.who) ?? ''}` : 'Everyone',
          icon: ui.users,
          run: () => more?.who(x, take),
        },
        ...(x.keys.length || x.lacks.length
          ? [{ label: 'Change its key', icon: ui.lock, run: () => more?.key(x, take) }]
          : []),
        { label: 'Connect again', icon: ui['rotate-cw'], run: () => send({ do: 'again', id }) },
        '-',
        {
          label: 'Remove',
          sub: 'Forgets its sign-in and keys',
          icon: ui['trash-2'],
          danger: true,
          run: () => send({ do: 'drop', id }, both),
        },
      ],
      { end: true },
    );
});
