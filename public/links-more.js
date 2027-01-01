// What Settings, Apps needs only once it is open: what other tools have set up already, who may use an app, its key, what it can do,
// and connecting something of the user's own.
import { $, esc, ui, node, api, S } from './core.js';
import { NAMES } from './usage.js';

const FEW = 6,
  letter = n => `<span class="lkMark" aria-hidden="true">${esc([...n][0]?.toUpperCase() ?? '?')}</span>`,
  and = l => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : (l[0] ?? ''));
let there = null,
  open = false;

/* ---------- found on this computer ---------- */
export const look = () =>
  api('links/found').then(
    r => {
      there = r;
    },
    () => {},
  );
export const isThere = host => !!there?.list.some(x => x.where === host);
// Where it comes from, in the order a person asks: whose it is, then which tool has it, then where it goes.
const from = x => {
  const plugin = x.in.find(a => a.plugin),
    project = x.in.every(a => a.project) && x.in[0].project,
    tools = [...new Set(x.in.map(a => a.tool))];
  return [
    plugin && plugin.plugin.toLowerCase() !== x.name.toLowerCase()
      ? `${and(tools)}, plugin ${plugin.plugin}`
      : `${and(tools)}${plugin ? ', a plugin' : ''}`,
    project && `${x.shared ? 'came with' : 'for'} ${project}`,
    x.off && 'off there',
    x.lacks.length && 'needs a key',
    x.where,
  ].filter(Boolean);
};
export function found() {
  if (!there || (!there.list.length && !there.unread.length)) return '';
  const l = there.list,
    all = l.filter(x => !x.off && !x.shared),
    shown = open || l.length <= FEW + 1 ? l : l.slice(0, FEW);
  return `<div class="lkHead"><h3>Found on this computer</h3>${all.length > 1 ? `<button class="btn sm" data-lk="bringAll">Connect all ${all.length}</button>` : ''}</div>${
    l.length
      ? `<p class="lede">Set up for your other apps already. Nothing starts before you connect it. Keys are kept sealed, and some ask you to sign in once more.</p><div class="card">${shown
          .map(x => {
            const s = from(x);
            return `<div class="srow lk" data-found="${esc(x.id)}">${letter(x.name)}<div class="grow"><b class="cut1">${esc(x.name)}</b><small class="cut2" data-tip="${esc(s.join(' · '))}">${s.map(esc).join('<i>·</i>')}</small></div><button class="btn sm" data-lk="bring" aria-label="Connect ${esc(x.name)}">Connect</button></div>`;
          })
          .join(
            '',
          )}</div>${shown.length < l.length ? `<button class="btn sm lkAll" data-lk="showAll">Show all ${l.length}</button>` : ''}`
      : ''
  }${l.some(x => x.runs) ? '<p class="lkNote">Hooks and commands of a plugin stay with the app it was made for.</p>' : ''}${there.unread.length ? `<p class="lkNote">The settings of ${esc(and(there.unread))} could not be read, so something may be missing here.</p>` : ''}`;
}
export const showAll = () => {
  open = true;
};

/* ---------- small windows ---------- */
function plate(label, cls = '') {
  const d = node(`<dialog class="plate ${cls}" aria-label="${esc(label)}"></dialog>`);
  document.body.append(d);
  d.onclose = () => d.remove();
  d.addEventListener('click', e => {
    if (e.target === d || e.target.closest('[data-x]')) d.close();
  });
  return d;
}
// Sends the form, and says in the window itself what went wrong.
const sends = (d, body, done) => {
  const f = d.querySelector('form');
  f.onsubmit = async e => {
    e.preventDefault();
    const go = f.querySelector('.btn.main');
    if (go.disabled) return;
    go.disabled = true;
    try {
      const r = await api('links', body(f));
      d.close();
      done(r);
    } catch (x) {
      f.querySelector('.wrong').textContent = x.message;
      go.disabled = false;
    }
  };
};
const ends = go =>
  `<p class="wrong" role="alert"></p><div class="ends"><span class="grow"></span><button type="button" class="btn" data-x>Cancel</button><button class="btn main">${go}</button></div>`;

export function key(x, done) {
  const d = plate(`Key for ${x.name}`),
    // What it asked for, else the one it had, else the usual name for it.
    names = x.lacks.length ? x.lacks : x.keys.length ? x.keys : x.here ? [] : ['Authorization'],
    word = n => (/^authorization$/i.test(n) ? 'Key or token' : n);
  d.innerHTML = `<h2>${esc(x.name)} needs a key</h2><p class="say">You get it on its website. Huddl keeps it sealed on this computer and does not show it again.</p><form>${
    names.length
      ? names
          .map(
            (n, i) =>
              `<label for="lkK${i}">${esc(word(n))}</label><input class="field" id="lkK${i}" data-name="${esc(n)}" type="password" autocomplete="off" ${x.lacks.length ? 'required' : ''}>`,
          )
          .join('')
      : '<label for="lkN">Name of the key</label><input class="field code" id="lkN" required placeholder="API_KEY" autocomplete="off" spellcheck="false"><label for="lkV">Key</label><input class="field" id="lkV" type="password" required autocomplete="off">'
  }${ends('Save')}</form>`;
  sends(
    d,
    f => ({
      do: 'key',
      id: x.id,
      keys: names.length
        ? Object.fromEntries([...f.querySelectorAll('[data-name]')].map(i => [i.dataset.name, i.value.trim()]))
        : { [$('lkN').value.trim()]: $('lkV').value.trim() },
    }),
    done,
  );
  d.showModal();
  d.querySelector('input').focus();
}
const agents = who => {
  const all = S.catalog ?? [],
    up = all.filter(p => !p.error),
    l = (up.length ? up : all).map(p => [p.id, NAMES[p.id] ?? p.name ?? p.id]);
  // Someone chosen earlier who is signed out now stays on the list.
  for (const id of who) if (!l.some(([x]) => x === id)) l.push([id, NAMES[id] ?? id]);
  return l;
};
export const whose = who => and(who.map(id => agents(who).find(([x]) => x === id)[1]));
export function who(x, done) {
  const d = plate(`Who can use ${x.name}`),
    some = x.who.length > 0;
  d.innerHTML = `<h2>Who can use ${esc(x.name)}</h2><p class="say">The others do not see it.</p><form><div class="lkWho"><label><input type="radio" name="all" value="1" ${some ? '' : 'checked'}>Everyone</label><label><input type="radio" name="all" value="" ${some ? 'checked' : ''}>Only these</label><div class="lkThese" ${some ? '' : 'inert'}>${agents(
    x.who,
  )
    .map(
      ([id, n]) =>
        `<label><input type="checkbox" value="${esc(id)}" ${!some || x.who.includes(id) ? 'checked' : ''}>${esc(n)}</label>`,
    )
    .join('')}</div></div>${ends('Save')}</form>`;
  const these = d.querySelector('.lkThese'),
    picked = () => [...these.querySelectorAll('input:checked')].map(i => i.value);
  d.addEventListener('change', () => {
    const only = !d.querySelector('[name=all]:checked').value;
    these.inert = !only;
    d.querySelector('.btn.main').disabled = only && !picked().length;
  });
  sends(d, () => ({ do: 'who', id: x.id, who: d.querySelector('[name=all]:checked').value ? [] : picked() }), done);
  d.showModal();
}
export function tools(x) {
  const d = plate('What it can do', 'lkTools');
  d.innerHTML = `<h2>${esc(x.name)}</h2><p class="say">Anything that only reads goes ahead. The rest follows the mode of the thread.</p><div class="scroll">${x.tools.map(t => `<div class="lkTool"><b>${esc(t.name.replace(/[_-]+/g, ' '))}</b>${t.reads ? '<em>Only reads</em>' : ''}<small>${esc(t.about)}</small></div>`).join('')}</div><div class="ends"><span class="grow"></span><button class="btn main" data-x>Close</button></div>`;
  d.showModal();
}
// Something of the user's own: an address, a command, or the settings another app shows for it.
export function own(done) {
  const d = plate('Connect something else');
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
    .join('')}</div><form><div class="lkBody"></div>${ends('Connect')}</form>`;
  const body = d.querySelector('.lkBody'),
    pair = () =>
      `<div class="lkKey"><input class="field" name="k" placeholder="${how === 'url' ? 'Authorization' : 'API_KEY'}" autocomplete="off" spellcheck="false" aria-label="Name of the key"><input class="field" name="v" type="password" placeholder="Value" autocomplete="off" aria-label="Value of the key"></div>`;
  const show = () => {
    body.innerHTML =
      how === 'paste'
        ? `<label for="lkText">Settings</label><textarea class="field code" id="lkText" rows="9" required spellcheck="false" placeholder='{ "mcpServers": { … } }'></textarea>`
        : `<label for="lkWhere">${HOW[how][1]}</label><input class="field code" id="lkWhere" required spellcheck="false" autocomplete="off" placeholder="${HOW[how][2]}"><label for="lkName">Name</label><input class="field" id="lkName" maxlength="40" autocomplete="off" placeholder="Optional"><label>Key, if it needs one</label><div class="lkKeys">${pair()}</div><button type="button" class="btn sm" data-key>${ui.plus}Another key</button>`;
    body.querySelector('input, textarea').focus();
  };
  d.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b?.dataset.how) {
      how = b.dataset.how;
      for (const x of d.querySelectorAll('[data-how]')) x.setAttribute('aria-selected', x === b);
      d.querySelector('.wrong').textContent = '';
      show();
    } else if (b && 'key' in b.dataset) {
      body.querySelector('.lkKeys').insertAdjacentHTML('beforeend', pair());
      body.querySelector('.lkKeys').lastElementChild.querySelector('input').focus();
    }
  });
  sends(
    d,
    f => ({
      do: 'add',
      ...(how === 'paste'
        ? { paste: $('lkText').value }
        : {
            [how]: $('lkWhere').value.trim(),
            name: $('lkName').value.trim(),
            keys: Object.fromEntries(
              [...f.querySelectorAll('.lkKey')]
                .map(r => [
                  r.children[0].value.trim() || (r.children[1].value ? r.children[0].placeholder : ''),
                  r.children[1].value.trim(),
                ])
                .filter(([k, v]) => k && v),
            ),
          }),
    }),
    done,
  );
  d.showModal();
  show();
}

const l = document.createElement('link');
Object.assign(l, { rel: 'stylesheet', href: '/links-more.css' });
document.head.append(l);
