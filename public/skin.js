// Puts the chosen theme on the page, and tries one on for as long as the pointer rests on it.
import { look, store } from './core.js';
import { fitted } from './options.js';
import { NAMES, sideOf, themeOf, wear } from './themes.js';
const root = document.documentElement,
  clear = matchMedia('(prefers-reduced-transparency: reduce)'),
  sharp = matchMedia('(prefers-contrast: more)');
let trying = null,
  asked = [false, () => ''],
  turn = 0;
export const worn = () => themeOf(trying ?? look('art'));
const accentFor = (t, night, of) => (look('accent') === 'theme' ? '' : fitted(of(night), t, night));
export function skin(night, of) {
  asked = [night, of];
  const t = worn(),
    dark = t ? sideOf(t, night) : night,
    high = look('contrast') === 'high' || sharp.matches,
    glass = !!t && look('panes') === 'on' && !high && !clear.matches && !store['look:solid'];
  const vars = t
      ? wear(t, dark, {
          strength: +look('strength'),
          glass,
          blue: look('diff') === 'blue',
          grain: look('grain') === 'on',
          high,
          accent: accentFor(t, dark, of),
        })
      : {},
    accent = vars['--solid'] ?? of(dark);
  root.dataset.theme = dark ? 'dark' : 'light';
  for (const n of NAMES) n in vars ? root.style.setProperty(n, vars[n]) : root.style.removeProperty(n);
  root.style.setProperty('--accent', accent);
  for (const [k, on] of [
    ['art', t?.id],
    ['glassy', glass],
  ]) {
    if (on) root.dataset[k] = on === true ? '' : on;
    else delete root.dataset[k];
  }
  // Kept for boot.js, so the window opens in these colours and not in the plain ones first.
  if (trying === null) {
    if (t) store.worn = JSON.stringify({ id: t.id, dark, glass, vars: { ...vars, '--accent': accent } });
    else store.removeItem('worn');
  }
  return dark;
}
// The picture is there before the colours change, so nothing flashes on the way.
export async function tryOn(id) {
  const mine = ++turn;
  if (id === trying) return;
  const t = themeOf(id),
    side = t && (sideOf(t, asked[0]) ? 'dark' : 'light');
  if (t)
    await Promise.all(
      ['', '-far'].map(k => {
        const i = new Image();
        i.src = wear(t, side === 'dark')[k ? '--far' : '--near'].slice(4, -1);
        return i.decode().catch(() => {});
      }),
    );
  if (mine !== turn) return;
  trying = id;
  skin(...asked);
}
// The Mac's own "Reduce transparency" is not told to pages in its web view, so the app says it here.
export const again = f => {
  for (const m of [clear, sharp]) m.addEventListener('change', f);
  window.huddlSolid = on => {
    if (!!on === !!store['look:solid']) return;
    if (on) store['look:solid'] = '1';
    else store.removeItem('look:solid');
    f();
  };
};
