// A new version of the app, where the app can put it in itself. For now that is Huddl for Windows: windows/update.cjs does the work, and this shows it.
import { $, ago, esc, loader, node, placePop, setHtml, show, shut, ui } from './core.js';
import { SECTIONS } from './prefs.js';
import { openSettings } from './settings.js';

let to = null, // the way to the app
  s = null;
const percent = () => `${Math.floor(s.got * 100)}%`;
const threads = n => (n === 1 ? 'One thread is' : `${n} threads are`);

/** What the button in the sidebar says, or nothing. */
export function labelOf(s) {
  if (s.at === 'waiting') return `Updates when they finish`;
  if (s.at === 'ready') return `Update to ${s.next.version}`;
  if (s.news?.version) return `Updated to ${s.news.version}`;
  if (s.news?.failed) return 'The update did not work';
  return '';
}
const said = t => (/^\d/.test(t) ? `${t} ago` : t === 'now' ? 'just now' : t);
/** One line on where things stand, for Settings. */
export function standing(s, when = ago) {
  if (s.at === 'looking') return 'Looking for a new version';
  if (s.at === 'loading') return `Getting ${s.next.version}, ${Math.floor(s.got * 100)}%`;
  if (s.at === 'waiting') return `${s.next.version} goes in as soon as nobody is at work`;
  if (s.at === 'ready') return s.trouble || `${s.next.version} is ready`;
  if (s.trouble) return s.trouble;
  return s.checked ? `The newest version. Checked ${said(when(s.checked))}` : 'New versions are found by themselves';
}
const list = notes =>
  notes.length ? `<ul class="newin scroll">${notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : '';
const card = () => {
  if (s.news && !['ready', 'waiting'].includes(s.at))
    return s.news.version
      ? `<b>Huddl is now ${esc(s.news.version)}</b>${list(s.news.notes)}<p>Threads and settings are as you left them.</p>`
      : `<b>Still on ${esc(s.version)}</b><p>${esc(s.news.failed)} would not start, so Huddl went back. Threads and settings are as you left them.</p>`;
  if (!s.next) return '';
  const { version, notes } = s.next;
  if (s.at === 'waiting')
    return `<b>Huddl ${esc(version)} is ready</b>${list(notes)}<p>It goes in as soon as nobody is at work.</p>
      <div class="newin-do"><button class="btn" data-up="stay">Not yet</button><button class="btn main" data-up="now">Update now</button></div>`;
  return `<b>Huddl ${esc(version)} is ready</b>${list(notes)}
    <p>${s.trouble ? esc(s.trouble) : s.busy ? `${threads(s.busy)} at work. They pause and carry on by themselves.` : 'Huddl closes for about a minute and opens again. Threads and settings stay as they are.'}</p>
    <div class="newin-do">${s.busy ? '<button class="btn" data-up="wait">When they finish</button>' : ''}<button class="btn main" data-up="now">Update now</button></div>`;
};

function tap(e) {
  const what = e.target.closest('[data-up]')?.dataset.up;
  if (!what) return;
  if (what === 'now') to.now();
  if (what === 'wait') to.later(true);
  if (what === 'stay') to.later(false);
  if (what === 'check') to.check();
  shut();
}
const settingsPage = () => {
  const can = s.at === 'ready' || s.at === 'waiting';
  return `<h2>Updates</h2><p class="lede">New versions come by themselves and wait until you want them. Threads and settings are never part of an update, and are copied before each one.</p>
    <div class="card" id="upCard"><div class="srow"><div class="grow"><b>Huddl ${esc(s.version)}</b><small>${esc(standing(s))}</small></div>${
      can
        ? '<button class="btn main" data-up="now">Update now</button>'
        : `<button class="btn" data-up="check" ${s.at === 'idle' ? '' : 'disabled'}>Check now</button>`
    }</div>${s.at === 'loading' ? `<i class="newin-bar"><i style="width:${percent()}"></i></i>` : ''}</div>
    ${s.next?.notes.length ? `<h4 class="newin-title">New in ${esc(s.next.version)}</h4><div class="card newin-card">${list(s.next.notes)}</div>` : ''}`;
};

function draw() {
  const b = $('update'),
    label = labelOf(s);
  b.hidden = !label;
  b.classList.toggle('done', s.at !== 'ready' && s.at !== 'waiting');
  setHtml(
    b,
    label &&
      `${ui[s.news?.version && !s.next ? 'circle-check' : 'circle-arrow-up']}<span class="grow cut">${esc(label)}</span>`,
  );
  // One picture for the whole time the room is away, instead of a page that says it lost the connection.
  let over = $('updating');
  if (s.at === 'installing' && !over) {
    shut();
    over = node(
      `<div id="updating" class="drag" role="status">${loader(`Updating to ${s.next.version}`)}<b>Updating to ${esc(s.next.version)}</b><p>Huddl closes and opens again by itself.</p></div>`,
    );
    document.body.append(over);
  } else if (s.at !== 'installing') over?.remove();
  if ($('upCard')?.checkVisibility()) openSettings('version');
}

export const UPDATE = {
  update: b => {
    const p = show(b, `<div class="newin-pop">${card()}</div>`, { up: true, cls: 'newpop' });
    if (!p) return;
    placePop(true);
    p.addEventListener('click', tap);
    if (s.news && !s.next) {
      s.news = null;
      to.read();
      const look = setInterval(() => {
        if (p.isConnected) return;
        clearInterval(look);
        draw();
      }, 300);
    }
  },
};
/** @param {any} way what the app offers: windows/preload.cjs */
export async function startUpdates(way) {
  if (!way) return;
  to = way;
  const first = await way.state();
  if (!first?.on) return;
  s = first;
  SECTIONS.version = settingsPage;
  $('settings').addEventListener('click', e => e.target.closest('[data-up]') && tap(e));
  way.changed(x => {
    // Read here already, though the app may not have heard yet.
    s = { ...x, news: s.news && x.news };
    draw();
  });
  way.open(() => openSettings('version'));
  draw();
}
