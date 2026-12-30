// The page works without this: everything is there and readable. This adds the moving parts.
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.documentElement.classList.add('js');

// Where the buttons lead: the file itself, on whichever full release is newest. The names carry no version, so a new
// release needs no change here. The page has the same addresses, for when this script does not run.
const DOWNLOADS = { mac: 'https://github.com/starbvuks/huddl/releases/latest/download/Huddl-Mac-arm64.zip', win: 'https://github.com/starbvuks/huddl/releases/latest/download/Huddl-Windows.exe' };
for (const a of $$('[data-download]')) a.href = DOWNLOADS[a.dataset.download];
// On a PC the Windows button leads.
if (/Win/.test(navigator.userAgentData?.platform ?? navigator.platform ?? '')) for (const row of $$('.cta')) {
  const mac = $('[data-download=mac]', row), win = $('[data-download=win]', row); if (!mac || !win) continue;
  row.prepend(win); win.classList.remove('glass'); mac.classList.add('glass');
}

// Things come in once, as they are reached. Siblings follow each other closely.
const seen = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); } }, { rootMargin: '0px 0px -8% 0px', threshold: .08 });
for (const group of $$('.more, .counts, .facts, .rest, ul.small')) $$('.reveal', group).forEach((el, i) => el.style.setProperty('--i', i % 3));
for (const el of $$('.reveal')) seen.observe(el);

// The bar gets a back once the page moves.
const nav = $('.nav'); let due = false;
const moved = () => { due = false; nav.classList.toggle('stuck', scrollY > 8); };
addEventListener('scroll', () => { if (!due) { due = true; requestAnimationFrame(moved); } }, { passive: true }); moved();

// The app at the top leans a little towards the pointer, so its lifted panes move against the window under them.
const rig = $('.rig');
if (rig && !calm && matchMedia('(hover: hover) and (min-width: 981px)').matches) {
  let want = [0, 0], at = [0, 0], going = false;
  const lean = () => { at = at.map((v, i) => v + (want[i] - v) * .08); rig.style.setProperty('--mx', `${at[0].toFixed(2)}deg`); rig.style.setProperty('--my', `${at[1].toFixed(2)}deg`); going = Math.abs(want[0] - at[0]) + Math.abs(want[1] - at[1]) > .01; if (going) requestAnimationFrame(lean); };
  addEventListener('pointermove', e => { if (scrollY > innerHeight) return; want = [(e.clientX / innerWidth - .5) * 5, (.5 - e.clientY / innerHeight) * 3.5]; if (!going) { going = true; requestAnimationFrame(lean); } }, { passive: true });
}

// Only here: the line you are on shows its picture. Pointing at one is enough; keys and taps work the same.
const feats = $$('#show .feat');
const pick = f => { for (const o of feats) { const on = o === f; o.classList.toggle('on', on); $('button', o).setAttribute('aria-expanded', on); } };
for (const f of feats) { const b = $('button', f); b.addEventListener('click', () => pick(f)); b.addEventListener('focus', () => pick(f)); f.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') pick(f); }); }

// A note and the spot it is about light up together.
for (const scene of $$('.scene')) {
  const notes = $$('.notes li', scene), pins = $$('.pin', scene);
  const mark = (i, on) => pins.filter(p => +p.textContent === i + 1).forEach(p => p.classList.toggle('hot', on));
  notes.forEach((n, i) => { n.addEventListener('pointerenter', () => mark(i, true)); n.addEventListener('pointerleave', () => mark(i, false)); });
}

// How far they may go: the same five steps the app has.
const modes = $$('.modes [role=radio]'), modeSay = $('#mode-say');
for (const m of modes) m.addEventListener('click', () => { for (const o of modes) o.setAttribute('aria-checked', o === m); modeSay.textContent = m.dataset.say; });

// Themes: the picture behind the glass is the one you press. Two layers, so one fades into the next.
const looks = $('#looks');
if (looks) {
  const swatches = $$('.swatches [role=radio]', looks), name = $('#look-name'); let top = $('#look-a'), under = $('#look-b');
  for (const s of swatches) s.addEventListener('click', () => {
    for (const o of swatches) o.setAttribute('aria-checked', o === s);
    name.textContent = `${s.textContent.trim()}, now on this page.`;
    document.documentElement.style.setProperty('--wall', `url(art/${s.dataset.art}.webp)`);
    const src = `art/${s.dataset.art}.webp`; if (top.getAttribute('src') === src) return;
    under.loading = 'eager'; under.src = src;
    const swap = () => { under.classList.add('on'); top.classList.remove('on'); [top, under] = [under, top]; };
    under.decode ? under.decode().then(swap, swap) : swap();
  });
}

// One question open at a time.
const qs = $$('.qa details');
for (const d of qs) d.addEventListener('toggle', () => { if (d.open) for (const o of qs) if (o !== d) o.open = false; });

// The two in the icon look at the pointer, and blink now and then.
const mascot = $('#mascot');
if (mascot && !calm) {
  const eyes = $$('.eyes', mascot);
  addEventListener('pointermove', e => { const r = mascot.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2), d = Math.hypot(dx, dy) || 1, reach = Math.min(1, d / 320) * 20; for (const g of eyes) g.style.transform = `translate(${dx / d * reach}px, ${dy / d * reach * .8}px)`; }, { passive: true });
  const blink = () => { mascot.classList.add('blink'); setTimeout(() => mascot.classList.remove('blink'), 130); setTimeout(blink, 2600 + Math.random() * 3800); };
  setTimeout(blink, 1800);
}
