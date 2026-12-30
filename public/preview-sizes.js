// The screens a page can be shown on in the preview, by the names people know them by, in the pixels their browsers count in.
export const SIZES = [
  ['iPhone SE', 375, 667],
  ['iPhone 17', 402, 874],
  ['iPhone 17 Pro Max', 440, 956],
  ['Pixel 9', 412, 923],
  ['Galaxy S25', 360, 780],
  ['iPad mini', 744, 1133],
  ['iPad Air', 820, 1180],
  ['iPad Pro 13', 1032, 1376],
  ['Laptop', 1280, 800],
  ['Desktop', 1440, 900],
  ['Large screen', 1920, 1080],
].map(([name, w, h]) => ({ name, w, h, kind: w < 600 ? 'phone' : w < 1100 ? 'tablet' : 'screen' }));
export const ICON = {
  phone: 'smartphone',
  tablet: 'tablet',
  screen: 'monitor',
  free: 'app-window',
  full: 'app-window',
};
export const LEAST = 240,
  MOST = 2600;
export const held = n => Math.min(MOST, Math.max(LEAST, Math.round(n)));
export const sizeBy = name => SIZES.find(s => s.name === name);
/** What a page is shown in: `full` fits the panel, `free` is whatever it was pulled to. */
export function sizeNow({ size = 'full', w, h, turned } = {}) {
  if (size === 'full') return { name: 'Fit the panel', kind: 'full' };
  const s = size === 'free' && w && h ? { name: 'Own size', kind: 'free', w: held(w), h: held(h) } : sizeBy(size);
  if (!s) return { name: 'Fit the panel', kind: 'full' };
  return turned ? { ...s, w: s.h, h: s.w } : s;
}
/** How large several of them can be so that all fit next to each other, and no smaller than can be read. */
export const fitAll = (l, W, H, gap = 24, least = 0.2) => {
  const wide = l.reduce((n, s) => n + s.w, 0),
    tall = Math.max(...l.map(s => s.h ?? 0)),
    z = Math.min(1, (W - gap * (l.length + 1)) / wide, tall ? (H - gap * 2 - 26) / tall : 1);
  return Math.max(least, z);
};
/** What somebody typed into the address bar: a place in the app, or somewhere else. */
export function whereTo(text, now) {
  const s = text.trim();
  if (!s) return null;
  try {
    const base = new URL(now);
    if (/^[a-z][\w+.-]*:\/\//i.test(s) || /^(localhost|127\.0\.0\.1)(:|\/|$)/i.test(s)) {
      const u = new URL(/:\/\//.test(s) ? s : `http://${s}`);
      if (!/^https?:$/.test(u.protocol)) return null;
      const local = /^(localhost|127\.0\.0\.1)$/.test(u.hostname);
      return local ? { port: +u.port || 80, path: u.pathname + u.search + u.hash } : { out: u.href };
    }
    if (/^[\w-]+(\.[\w-]+)+(\/|$)/.test(s) && !/\.html?$/i.test(s.split(/[?#]/)[0])) return { out: `https://${s}` };
    const u = new URL(s.startsWith('/') || s.startsWith('?') || s.startsWith('#') ? s : `/${s}`, base);
    return { path: u.pathname + u.search + u.hash };
  } catch {
    return null;
  }
}
