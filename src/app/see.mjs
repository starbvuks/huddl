// One picture of a page of the project, as big and as dark as somebody wants to see it. Taken out of sight and signed in nowhere, like those on the canvas.
import path from 'node:path';

const no = text => Object.assign(new Error(text), { code: 409 }),
  within = (n, low, high, or) => (Number.isFinite(+n) && +n > 0 ? Math.min(high, Math.max(low, Math.round(+n))) : or);
/** Only pages the preview could show as well: a server of this project, or a page out of its folder. */
async function allowed(app, t, url) {
  const u = new URL(app.mirrors.behind(url)),
    port = +u.port,
    dirs = [app.places.of(t), ...app.places.copiesOf(t).map(j => j.copy.path)],
    inside = at => !!at && dirs.some(d => at === d || at.startsWith(d + path.sep));
  if (u.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(u.hostname)) return '';
  if (port === app.showing.port) return inside(app.showing.folder(u.href)) ? u.href : '';
  if (app.places.ports.includes(port)) return '';
  const at = await app.places.servers(t);
  return inside(at.get(port)) ? u.href : '';
}
/** `el`: the element somebody pointed at, whose place on the picture comes along. */
export async function see(app, t, { url, w, h, dark, el }) {
  const at = await allowed(app, t, url);
  if (!at) throw no('This page is not part of the project.');
  if (!app.pdf.sees) throw no('Pictures of pages cannot be taken on this computer.');
  const wide = within(w, 240, 2600, 1280),
    look = el
      ? `const e = document.querySelector(${JSON.stringify(String(el).slice(0, 600))}); if (!e) return ''; const r = e.getBoundingClientRect(); return JSON.stringify([r.x + scrollX, r.y + scrollY, r.width, r.height]);`
      : undefined;
  const got = await app.pdf.page({ url: at, w: wide, h: within(h, 240, 2000, 800), look, dark }).catch(e => {
    throw no(`No picture: ${e.message}`);
  });
  return { jpg: got.jpg, w: got.w, h: got.h, title: got.title, box: el && got.said ? JSON.parse(got.said) : null };
}
