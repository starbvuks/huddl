// What belongs to the project, on top of its files: where the code is, where it comes from, and everything that runs from it. Found by Huddl itself, so nobody has to be asked.
import { S, $, api, esc, ib, note, setHtml, ui } from './core.js';
const had = new Map(); // what each project had last time, so it is there at once
let on = false,
  tick = 0;
const line = (sign, name, sub, tools, how) =>
    `<div class="item made pj-line" ${how}><span class="tile">${sign}</span><div class="grow"><div class="words cut">${name}</div><div class="meta cut">${sub}</div></div><span class="quick">${tools}</span></div>`,
  finder = p => ib('folder-open', 'Show the folder', `data-do="pjFolder" data-path="${esc(p)}"`),
  copy = (t, what) => ib('copy', what, `data-do="pjCopy" data-text="${esc(t)}"`);
const html = p =>
  `<section class="group pj"><header>Project</header><div class="list">${line(
    ui['folder-open'],
    esc(p.name),
    `${p.branch ? `${esc(p.branch)} · ` : ''}${esc(p.path)}`,
    copy(p.path, 'Copy the path') + ib('terminal', 'Open a terminal there', 'data-do="shell"'),
    `data-do="pjFolder" data-path="${esc(p.path)}" role="button" tabindex="0" title="${esc(p.path)}"`,
  )}${
    p.repo
      ? line(
          ui['git-branch'],
          esc(p.repo),
          'GitHub',
          copy(`https://github.com/${p.repo}`, 'Copy the link'),
          `data-do="pjOpen" data-url="https://github.com/${esc(p.repo)}" role="button" tabindex="0"`,
        )
      : ''
  }${p.running
    .map(r =>
      line(
        `${ui.globe}<i class="pj-on"></i>`,
        esc(r.title || (r.title === null ? `Something on port ${r.port}` : `Port ${r.port}`)),
        `${esc(r.url.replace(/^http:\/\/|\/$/g, ''))}${r.path === p.path ? '' : ` · ${esc(r.branch || r.path.split('/').at(-1))}`}`,
        copy(r.url, 'Copy the address') + finder(r.path),
        `data-do="pjShow" data-port="${r.port}" role="button" tabindex="0" title="Show it in the Preview"`,
      ),
    )
    .join('')}${p.copies
    .map(c =>
      line(
        ui['git-branch'],
        esc(c.title),
        `${esc(S.cur.seats.find(s => s.id === c.by)?.name ?? 'Somebody')} works in a copy · ${esc(c.branch)}`,
        copy(c.path, 'Copy the path'),
        `data-do="pjFolder" data-path="${esc(c.path)}" role="button" tabindex="0" title="${esc(c.path)}"`,
      ),
    )
    .join('')}</div></section>`;
export function drawProject() {
  const box = $('project');
  if (!box) return;
  const p = had.get(S.cur?.id);
  box.hidden = !p;
  if (p) setHtml(box, html(p));
}
async function read() {
  const id = S.cur?.id;
  if (!id || S.guest || S.cur.dm) return;
  const p = await api(`threads/${id}/about`).catch(() => null);
  had.set(id, p);
  if (on && S.cur?.id === id) drawProject();
}
/** The Files tab is open, or not any more. Servers come and go, so it looks again while somebody does. */
export function watchProject(yes) {
  clearInterval(tick);
  on = yes;
  if (!yes) return;
  drawProject();
  read();
  tick = setInterval(() => !document.hidden && read(), 12_000);
}
export const PJDO = {
  pjFolder: b => api(`threads/${S.cur.id}/made`, { do: 'home', path: b.dataset.path }).catch(e => note(e.message)),
  pjOpen: b => window.open(b.dataset.url, '_blank', 'noopener'),
  pjShow: b => document.dispatchEvent(new CustomEvent('preview-port', { detail: { port: +b.dataset.port } })),
  pjCopy: b =>
    navigator.clipboard.writeText(b.dataset.text).then(
      () => note('Copied'),
      () => note('Could not copy'),
    ),
};
