// A picture that did not arrive is asked for twice more. If it is really gone, its place says so instead of staying empty.
const again = new WeakMap();
document.addEventListener(
  'error',
  e => {
    const i = e.target;
    if (i?.tagName !== 'IMG' || !i.src || i.src.startsWith('data:')) return;
    const n = again.get(i) ?? 0,
      own = new URL(i.src).origin === location.origin;
    if (!own || n > 1) return i.classList.add('lost');
    again.set(i, n + 1);
    setTimeout(
      () => {
        if (!i.isConnected) return;
        const u = new URL(i.src);
        u.searchParams.set('again', n + 1);
        i.src = u.href;
      },
      n ? 3000 : 600,
    );
  },
  true,
);
document.addEventListener('load', e => e.target?.tagName === 'IMG' && e.target.classList.remove('lost'), true);
