// Settings: a full page with sections, like the rest of the app.
import { loader, S, $, esc, ui, setHtml, api, note, menu, ago } from './core.js';
import { SECTIONS, startPrefs, results, point } from './prefs.js';
import { alone } from './comfort.js';
import { profile } from './you.js';
import { apps } from './links.js';
// A page without a drawing of its own yet, like 'you', is left out until SECTIONS has it.
const NAV = [
  ['you', 'You', 'user', 'profile name picture face'],
  ['look', 'Appearance', 'palette'],
  ['layout', 'Layout', 'panel-left'],
  ['talk', 'Messages', 'messages-square'],
  ['write', 'Writing', 'pencil'],
  ['ide', 'Code view', 'code-xml', 'editor ide'],
  '-',
  ['here', 'This thread', 'message-circle'],
  ['fresh', 'New threads', 'square-pen'],
  ['memory', 'Memory', 'brain', 'notes learned facts'],
  ['skills', 'Skills', 'zap', 'know-how'],
  ['apps', 'Apps', 'plug', 'connect mcp'],
  ['link', 'AI accounts', 'link', 'sign in provider claude codex'],
  ['use', 'Usage', 'gauge', 'tokens cost limits turns spend'],
  '-',
  ['alerts', 'Notifications', 'bell'],
  ['keys', 'Shortcuts', 'keyboard'],
  ['tidy', 'Tidying up', 'archive', 'archived threads'],
  ['backup', 'Backup', 'download', 'export import reset file'],
  ['version', 'Updates', 'circle-arrow-up', 'version new update'],
];
let page = 'look',
  asked = '',
  aim; // the thread the Usage page is opened for
const nav = () => NAV.filter(n => n === '-' || (n[0] in PAGES && (n[0] !== 'here' || alone())));
export const sections = () => nav().filter(n => n !== '-');
const card = (...rows) => `<div class="card">${rows.filter(Boolean).join('')}</div>`,
  row = (title, sub, control, cls = '') =>
    `<div class="srow ${cls}"><div class="grow"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div>${control}</div>`;
const PAGES = Object.assign(SECTIONS, {
  you: () =>
    `<h2>You</h2><p class="lede">How you look in every thread. It is kept on this computer: Huddl has no account of its own, and what you sign in to are the AI tools under AI accounts.</p><div class="card"><div id="you"></div></div>`,
  use: () => '<div id="spend"></div>',
  memory: () =>
    `<h2>Memory</h2><p class="lede">A short list that every new thread starts with. They add what is worth knowing next time, and you can change or remove any of it. Everything else stays with its thread or project, below.</p><form id="memAdd" class="addline"><input class="field" maxlength="400" placeholder="Something they should always know" autocomplete="off" aria-label="Something they should always know"><button class="btn main">Add</button></form><div id="memList">${memories()}</div><h3>What they noted</h3><p class="lede">Small notes taken as a thread grows, so nothing important is lost when it gets long. Each turn brings only the ones that matter. Threads about the same project share them, other threads never see them.</p><div id="noteList">${noted()}</div><h3>What they learned by doing</h3><p class="lede">Picked up from what really happened in each project: what works, what went wrong and who is good at what. They start every new job there with it.</p><div id="learnList">${learned()}</div>`,
  skills: () =>
    `<h2>Skills</h2><p class="lede">Know-how found on this computer for Claude, Codex, Cursor and others, also in their plugins. Everyone in a thread can use the ones that are on, whichever model they are. They open one by themselves when it fits.</p><label class="find skillfind">${ui.search}<input id="skillFind" placeholder="Find a skill" autocomplete="off" spellcheck="false" value="${esc(want)}" aria-label="Find a skill"></label><div id="skillList">${skillRows()}</div>`,
  apps: () =>
    `<h2>Apps</h2><p class="lede">Connect an app once and everyone can use it, whichever model they are. Its sign-in stays encrypted on this computer.</p><div id="apps"></div>`,
  link: () =>
    `<h2>AI accounts</h2><p class="lede">The AI tools Huddl can talk to, each with your own account. You sign in with the maker directly: Huddl never sees a password, and has no account of its own.</p><p class="lede">Drag the knob on a meter to set a budget. Once that much is used, everyone on that AI goes on ice in every thread, and comes back when the meter starts over or you move the knob.</p><div id="links"></div>`,
});
let books = null,
  facts = null,
  know = null,
  want = '';
const memories = () =>
  !facts
    ? loader()
    : facts.length
      ? card(
          ...facts
            .toReversed()
            .map(
              f =>
                `<div class="srow fact" data-id="${f.id}"><div class="grow"><span contenteditable="plaintext-only" spellcheck="false" role="textbox" aria-label="Edit">${esc(f.text)}</span><small>${f.by === 'user' ? 'You' : esc(f.name || 'One of them')}${f.thread && S.threads.get(f.thread) ? `, in ${esc(S.threads.get(f.thread).title)}` : ''}, ${ago(f.at)}</small></div><button class="ib sm" data-forget="${f.id}" data-tip="Forget it" aria-label="Forget it">${ui.x}</button></div>`,
            ),
        )
      : `<div class="empty">${ui.brain}<b>Nothing yet</b><p>Add something, or let them learn it as you talk.</p></div>`;
const noted = () => {
    if (!books) return loader();
    if (!books.length)
      return `<div class="empty small">${ui['notebook-text']}<b>No notes yet</b><p>They start once a thread has something worth keeping.</p></div>`;
    const by = new Map();
    for (const b of books) by.set(b.folder, [...(by.get(b.folder) ?? []), b]);
    return [...by]
      .sort((a, b) => !!b[0] - !!a[0])
      .map(
        ([folder, l]) =>
          `${by.size > 1 || folder ? `<h4 class="shelf">${folder ? `${ui['folder-open']}${esc(folder.split(/[\\/]/).pop())}` : 'Without a project'}</h4>` : ''}${card(
            ...l.map(
              b =>
                `<details class="book" data-thread="${b.thread}"><summary class="srow"><div class="grow"><b>${esc(b.title)}</b><small>${b.items.length} ${b.items.length === 1 ? 'note' : 'notes'}${b.asked ? `, tested with ${b.asked} questions${b.missed ? `, ${b.missed} gaps filled` : ''}` : ''}</small></div><span class="twist">${ui['chevron-right']}</span></summary><div class="leaves">${KIND.map(
                  ([k, name]) => {
                    const x = b.items.filter(n => n.kind === k).toReversed();
                    return x.length
                      ? `<h5>${name}</h5>${x.map(n => `<div class="jotting"><span class="grow">${esc(n.text)}</span><button class="ib sm" data-unnote="${n.id}" data-tip="Forget it" aria-label="Forget it">${ui.x}</button></div>`).join('')}`
                      : '';
                  },
                ).join('')}<button class="btn sm" data-unnote="all">Forget all of these</button></div></details>`,
            ),
          )}`,
      )
      .join('');
  },
  KIND = [
    ['wish', 'What you want'],
    ['decided', 'Decided'],
    ['fact', 'Known'],
    ['made', 'Made'],
    ['tried', 'Tried and dropped'],
    ['open', 'Still open'],
  ];
// Counted from what happened, so it is shown as counts and words, never as a mark for anybody.
let lore = null;
const times = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`,
  leaf = (id, text, sub) =>
    `<div class="jotting"><span class="grow">${text}${sub ? `<small>${sub}</small>` : ''}</span><button class="ib sm" data-unlearn="${esc(id)}" data-tip="Forget it" aria-label="Forget it">${ui.x}</button></div>`;
const person = w => {
  const [name, , ...m] = String(w).split(' ');
  return `${name[0]?.toUpperCase() ?? ''}${name.slice(1)}${m.length ? ` (${m.join(' ').split('/').pop()})` : ''}`;
};
const learned = () => {
  if (!lore) return loader();
  const l = lore
    .map(p => ({ ...p, commands: p.commands.filter(c => c.ok || c.bad) }))
    .filter(p => p.commands.length + p.instead.length + p.mistakes.length + p.people.length);
  if (!l.length)
    return `<div class="empty small">${ui.sparkles ?? ui.brain}<b>Nothing yet</b><p>It starts with the first job they finish in a project.</p></div>`;
  const part = (name, x) => (x.length ? `<h5>${name}</h5>${x.slice(0, 40).join('')}` : '');
  return card(
    ...l.map(
      p =>
        `<details class="book" data-lore="${esc(p.key)}"><summary class="srow"><div class="grow"><b>${esc(p.name || 'A project')}</b><small>${[p.commands.length && times(p.commands.length, 'command'), p.mistakes.length && times(p.mistakes.length, 'mistake'), p.people.length && `${times(new Set(p.people.map(x => x.who)).size, 'agent')} known`].filter(Boolean).join(', ')}</small></div><span class="twist">${ui['chevron-right']}</span></summary><div class="leaves">${part(
          'Goes wrong here',
          p.mistakes.map(m =>
            leaf(
              m.id,
              esc(m.text),
              [m.n > 1 && `${m.n} times`, m.files?.slice(0, 2).map(esc).join(', ')].filter(Boolean).join(', '),
            ),
          ),
        )}${part(
          'Use this instead',
          p.instead.map(x => leaf(x.id, `<code>${esc(x.yes)}</code>`, `not ${esc(x.no)}`)),
        )}${part(
          'Who knows what',
          p.people.map(x =>
            leaf(
              x.id,
              `${esc(person(x.who))} in ${x.area === '.' ? 'the top folder' : esc(x.area)}`,
              [
                x.ok && `${x.ok} right the first time`,
                x.bad && `${x.bad} sent back`,
                x.right && `${times(x.right, 'hunch')} right`,
              ]
                .filter(Boolean)
                .join(', '),
            ),
          ),
        )}${part(
          'Commands',
          p.commands.map(c =>
            leaf(
              c.id,
              `<code>${esc(c.c)}</code>`,
              [
                c.ok && `worked ${times(c.ok, 'time')}`,
                c.bad && `failed ${times(c.bad, 'time')}`,
                c.usual > 1000 &&
                  `takes ${c.usual < 90000 ? `${Math.round(c.usual / 1000)} s` : `${Math.round(c.usual / 60000)} min`}`,
              ]
                .filter(Boolean)
                .join(', '),
            ),
          ),
        )}<button class="btn sm" data-unlearn="all">Forget all of this</button></div></details>`,
    ),
  );
};
const showLearned = () => {
    const el = $('learnList');
    if (!el) return;
    const open = new Set([...el.querySelectorAll('details[open]')].map(d => d.dataset.lore));
    el.innerHTML = learned();
    for (const d of el.querySelectorAll('details')) d.open = open.has(d.dataset.lore);
  },
  loadLearned = () =>
    api('learned').then(
      l => {
        lore = l;
        showLearned();
      },
      () => {},
    );
$('settings').addEventListener('click', e => {
  const b = e.target.closest('[data-unlearn]');
  if (!b) return;
  const id = b.dataset.unlearn,
    key = b.closest('.book').dataset.lore;
  if (id === 'all' && !b.dataset.sure) {
    b.dataset.sure = '1';
    b.textContent = 'Sure? Forget all of it';
    return;
  }
  api('learned', { key, id }).then(loadLearned, x => note(x.message));
});
const showNotes = () => {
    const el = $('noteList');
    if (!el) return;
    const open = new Set([...el.querySelectorAll('details[open]')].map(d => d.dataset.thread));
    el.innerHTML = noted();
    for (const d of el.querySelectorAll('details')) d.open = open.has(d.dataset.thread);
  },
  loadNotes = () =>
    api('notes').then(
      l => {
        books = l;
        showNotes();
      },
      () => {},
    );
const unnote = b => {
  const thread = b.closest('.book').dataset.thread,
    id = b.dataset.unnote;
  if (id === 'all' && !b.dataset.sure) {
    b.dataset.sure = '1';
    b.textContent = 'Sure? Forget them all';
    return;
  }
  api('notes', { thread, id }).then(loadNotes, e => note(e.message));
};
const skillRows = () => {
  if (!know) return '<p class="quiet pad">Looking for skills</p>';
  const l = know.filter(k => `${k.name} ${k.about}`.toLowerCase().includes(want.toLowerCase())),
    on = know.filter(k => k.on).length,
    all = l.length && l.every(k => k.on);
  return know.length
    ? `<div class="skillbar"><span class="grow">${on} of ${know.length} on</span>${l.length ? `<button class="btn sm" data-all="${!all}">${all ? 'Turn off' : 'Turn on'} ${want ? `these ${l.length}` : 'all'}</button>` : ''}</div>${l.length ? card(...l.slice(0, 200).map(k => row(esc(k.name), `<span class="clip">${k.plugin ? `From the plugin ${esc(k.plugin)}. ` : ''}${esc(k.about)}</span>`, `<button class="switch" role="switch" aria-checked="${k.on}" aria-label="${esc(k.name)}" data-skill="${esc(k.id)}"><i class="sw"></i></button>`))) : '<p class="quiet pad">Nothing by that name.</p>'}${know.some(k => k.runs) ? '<p class="quiet pad">Hooks and commands of a plugin stay with the app it was made for.</p>' : ''}`
    : `<div class="empty">${ui.zap}<b>No skills on this Mac</b><p>Skills you add for Claude Code or Codex show up here by themselves.</p></div>`;
};
const showFacts = () => {
    const el = $('memList');
    if (el && !el.contains(document.activeElement)) el.innerHTML = memories();
  },
  showSkills = () => {
    if ($('skillList')) $('skillList').innerHTML = skillRows();
  };
document.addEventListener('memory', e => {
  facts = e.detail;
  showFacts();
});
const remember = b =>
    api('memory', b).then(
      l => {
        facts = l;
        showFacts();
      },
      e => note(e.message),
    ),
  setSkills = (ids, on) =>
    api('skills', { ids, on }).then(
      l => {
        know = l;
        showSkills();
      },
      e => note(e.message),
    );
$('settings').addEventListener('submit', e => {
  if (e.target.id !== 'memAdd') return;
  e.preventDefault();
  const i = e.target.querySelector('input');
  if (i.value.trim()) remember({ do: 'add', text: i.value.trim() });
  i.value = '';
});
$('settings').addEventListener('input', e => {
  if (e.target.id === 'skillFind') {
    want = e.target.value;
    showSkills();
  }
});
$('settings').addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.isContentEditable) {
    e.preventDefault();
    e.target.blur();
  }
});
$('settings').addEventListener('focusout', e => {
  if (!e.target.isContentEditable) return;
  const id = e.target.closest('.fact').dataset.id,
    f = facts.find(x => x.id === id),
    v = e.target.textContent.trim();
  if (f && v !== f.text) setTimeout(() => remember(v ? { do: 'edit', id, text: v } : { do: 'drop', id }));
});
// The list on the left is drawn once. What is on the right is drawn again after a change, and stays where it was scrolled to.
function draw() {
  const el = $('settings'),
    at = sections().find(n => n[0] === page) ?? sections()[0];
  page = at[0];
  if (!el.firstChild)
    el.innerHTML = `<nav><div class="top drag"><span class="lights"></span></div><button class="row" data-do="closeSettings">${ui['arrow-left']}Back to the room</button><label class="find setfind">${ui.search}<input id="setFind" placeholder="Find a setting" autocomplete="off" spellcheck="false" aria-label="Find a setting"></label><button class="select spick" data-pages></button><div class="snav scroll"></div></nav><div class="scroll page"><div class="top drag"></div><div class="in-col"></div></div>`;
  const list = nav()
    .map(n => (n === '-' ? '<hr>' : `<button class="row" data-page="${n[0]}">${ui[n[2]]}${n[1]}</button>`))
    .join('');
  setHtml(el.querySelector('.snav'), list);
  for (const b of el.querySelectorAll('.snav [data-page]')) {
    const on = !asked && b.dataset.page === page;
    b.classList.toggle('on', on);
    on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  }
  el.querySelector('.spick').innerHTML = `${ui[at[2]]}<span class="cut grow">${at[1]}</span>${ui['chevron-down']}`;
  const body = el.querySelector('.in-col'),
    box = body.parentNode,
    now = asked ? '?' : page,
    y = body._page === now ? box.scrollTop : 0,
    f = body.contains(document.activeElement) && document.activeElement,
    key =
      f &&
      ['pick', 'flick', 'step', 'record', 'showTab', 'themeIs', 'tint', 'model', 'effort']
        .map(
          k =>
            f.dataset[k] &&
            `[data-${k.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)}="${CSS.escape(f.dataset[k])}"]${f.dataset.by ? `[data-by="${f.dataset.by}"]` : ''}`,
        )
        .find(Boolean);
  body.innerHTML = asked ? results(asked, sections()) : PAGES[page]();
  body._page = now;
  body.classList.toggle('broad', now === 'use');
  box.scrollTop = y;
  if (key) body.querySelector(key)?.focus({ focusVisible: false, preventScroll: true });
  if (asked) return;
  if (page === 'you') profile($('you'));
  if (page === 'use') {
    $('spend').innerHTML = `<h2>Usage</h2>${loader()}`;
    import('./spend.js').then(
      m => {
        if (!$('spend')) return;
        m.usage($('spend'), aim);
        aim = undefined;
      },
      e => note(e.message),
    );
  }
  if (page === 'link') import('./setup.js').then(m => $('links')?.isConnected && m.connections($('links')));
  if (page === 'apps') apps($('apps'));
  if (page === 'memory') {
    loadNotes();
    loadLearned();
  }
  if (page === 'memory')
    api('memory').then(
      l => {
        facts = l;
        showFacts();
      },
      () => {},
    );
  if (page === 'skills')
    api('skills').then(
      l => {
        know = l;
        showSkills();
      },
      () => {},
    );
}
startPrefs({ redraw: () => settingsOpen() && draw(), save: p => save(p) });
export const settingsOpen = () => !$('settings').hidden;
export function openSettings(p, to) {
  if (typeof p === 'string') page = p;
  asked = '';
  if ($('setFind')) $('setFind').value = '';
  draw();
  $('settings').hidden = false;
  if (to) point(to);
}
const keepRules = () => {
  const r = $('rules');
  if (r && r.value.trim() !== S.settings.rules) {
    S.settings.rules = r.value.trim();
    save({ rules: r.value }, true);
  }
};
$('settings').addEventListener('focusout', e => {
  if (e.target.id === 'rules') keepRules();
});
// The Usage page, of everything or of one thread.
export function openUsage(t = null) {
  aim = t;
  openSettings('use');
}
export function closeSettings() {
  keepRules();
  $('settings').hidden = true;
  $('text').focus();
}
const save = (p, quiet) =>
  api('settings', p).then(
    v => {
      S.settings = v;
      if (!quiet && settingsOpen()) draw();
    },
    e => {
      note(e.message);
      if (settingsOpen()) draw();
    },
  );
$('settings').addEventListener('input', e => {
  if (e.target.id !== 'setFind') return;
  keepRules();
  asked = e.target.value.trim();
  draw();
});
$('settings').addEventListener('keydown', e => {
  if (e.target.id !== 'setFind') return;
  if (e.key === 'Escape' && asked) {
    e.stopPropagation();
    asked = e.target.value = '';
    draw();
  }
  if (e.key === 'ArrowDown' || e.key === 'Enter') {
    e.preventDefault();
    $('settings').querySelector('.in-col :is(button, input, textarea):not(:disabled)')?.focus();
  }
});
$('settings').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if ('pages' in d)
    return menu(
      b,
      nav().map(n =>
        n === '-'
          ? '-'
          : {
              label: n[1],
              icon: ui[n[2]],
              on: n[0] === page,
              run: () => {
                keepRules();
                page = n[0];
                asked = $('setFind').value = '';
                draw();
              },
            },
      ),
    );
  if (d.page) {
    keepRules();
    page = d.page;
    asked = $('setFind').value = '';
    draw();
    if (d.to) point(d.to);
  }
  if (d.unnote) return unnote(b);
  if (d.forget) remember({ do: 'drop', id: d.forget });
  if (d.skill) {
    const on = b.getAttribute('aria-checked') !== 'true';
    b.setAttribute('aria-checked', on);
    setTimeout(() => setSkills([d.skill], on), 160);
  }
  if (d.all)
    setSkills(
      know.filter(k => `${k.name} ${k.about}`.toLowerCase().includes(want.toLowerCase())).map(k => k.id),
      d.all === 'true',
    );
  if (d.back)
    api(`threads/${d.back}`, { archived: false }).then(
      () => {
        S.threads.get(d.back).archived = false;
        draw();
      },
      x => note(x.message),
    );
});
