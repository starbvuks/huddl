// Runs before anything is drawn, so the page never flashes in the wrong colours.
const t = localStorage.theme,
  d = document.documentElement;
d.dataset.theme =
  t === 'light' || t === 'dark' ? t : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
try {
  const w = JSON.parse(localStorage.worn ?? 'null');
  if (w) {
    d.dataset.theme = w.dark ? 'dark' : 'light';
    d.dataset.art = w.id;
    if (w.glass) d.dataset.glassy = '';
    for (const k in w.vars) d.style.setProperty(k, w.vars[k]);
  }
} catch {}
if (location.search === '?side') d.classList.add('sidechat');
if (location.search === '?pane') d.classList.add('inpane');
if (window.webkit?.messageHandlers?.room) d.classList.add('app');
if (/Windows|HuddlPC/.test(navigator.userAgent)) d.classList.add('pc');
