// The page works without this: everything is there and readable. This adds the light, the running app and the small tools.
import { light, flat } from './halo.js';
import { stage } from './stage.js';
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, root = document.documentElement;

/* Where the buttons lead: the file on whichever full release is newest. On a PC the Windows one leads. */
const GET = { mac: 'https://github.com/starbvuks/huddl/releases/latest/download/Huddl-Mac-arm64.zip', win: 'https://github.com/starbvuks/huddl/releases/latest/download/Huddl-Windows.exe' }, pc = /Win/.test(navigator.userAgentData?.platform ?? navigator.platform ?? '');
if (pc) { $('.nav [data-download]').href = GET.win; for (const row of $$('.row')) { const mac = $('[data-download=mac]', row), win = $('[data-download=win]', row); if (!mac) continue; row.prepend(win); win.classList.remove('dim'); mac.classList.add('dim'); win.textContent = 'Download for Windows'; mac.textContent = 'Mac'; } }

/* the running app, where there is room for it */
const wide = innerWidth >= 1000 && innerHeight >= 560 && !matchMedia('(pointer: coarse)').matches && !calm && !new URLSearchParams(location.search).has('still');
const glow = light($('#light'));
if (wide && glow) root.classList.add('live');
const button = $('#use'), theatre = root.classList.contains('live') ? stage($('#stage'), { say: on => { button.textContent = on ? 'Done' : 'Click around'; } }) : null;
button.addEventListener('click', () => theatre?.ready && theatre.use(!theatre.using));

/* looks: the app wears them, and so does the light */
const LOOKS = [
  ['eclipse', 'Eclipse'],
  ['crosslight', 'Crosslight', ['#ffffff', '#e6f1ff', '#b4d6ff', '#7ab8ff', '#4a8cf5', '#2f5fd0', '#243c96', '#131d4a', '#000000']],
  ['ember', 'Ember', ['#ffffff', '#fff0d2', '#ffd898', '#ffb45c', '#f78a3a', '#de5526', '#a42c1c', '#47110f', '#000000']],
  ['undertow', 'Undertow', ['#ffffff', '#ffe6ea', '#ffc0cb', '#ff8ba0', '#e8577c', '#a63a86', '#5a2c80', '#26164a', '#000000']],
  ['glasshouse', 'Glasshouse', ['#ffffff', '#e4fbee', '#b6f1d1', '#86dfb1', '#4fc48c', '#2a9467', '#1b6046', '#0c2d22', '#000000']],
  ['lagoon', 'Lagoon', ['#ffffff', '#dcfbfb', '#a4eef0', '#69d8e2', '#35aecb', '#2179a8', '#1c4a7c', '#0e2140', '#000000']],
];
const wear = (id, b) => { theatre?.wear(id); glow?.ramp(LOOKS.find(l => l[0] === id)[2]); for (const x of $$('.looks button')) x.setAttribute('aria-pressed', x === b); };
$('.looks').append(...LOOKS.map(([id, name]) => { const b = Object.assign(document.createElement('button'), { type: 'button', title: name }); b.setAttribute('aria-label', name); b.setAttribute('aria-pressed', id === 'eclipse'); b.style.backgroundImage = `url(art/s-${id}.webp)`; b.addEventListener('click', () => wear(id, b)); return b; }));

/* how much goes ahead by itself: what each mode does with the same five wishes */
const DOES = { look: 'goes no no no no', ask: 'goes asks asks asks asks', edits: 'goes goes asks asks asks', auto: 'goes goes goes asks asks', yolo: 'goes goes goes goes goes' }, WORD = { goes: 'goes ahead', asks: 'asks you', no: 'not allowed' }, TINT = { look: [.14, .3, 1], ask: [.8, .52, .05], edits: [.3, .55, .06], auto: [.02, .5, .24], yolo: [1, .1, .08] };
let mode = 'ask'; const tabs = $$('.tabs button'), pick = b => { mode = b.dataset.mode; const d = DOES[mode].split(' '); for (const x of tabs) { x.setAttribute('aria-checked', x === b); x.tabIndex = x === b ? 0 : -1; } $$('.wants li').forEach((li, i) => { li.dataset.is = d[i]; $('em', li).textContent = WORD[d[i]]; }); };
for (const [i, b] of tabs.entries()) { b.addEventListener('click', () => pick(b)); b.addEventListener('keydown', e => { const to = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!to) return; e.preventDefault(); const n = tabs.at((i + to) % tabs.length); pick(n); n.focus(); }); } pick(tabs[1]);

/* find a feature */
const find = $('.find input'), none = $('.none'), look = () => { const q = find.value.trim().toLowerCase(); let any = false; for (const s of $$('.set')) { let some = false; for (const d of $$('dl > div', s)) { const hit = !q || d.textContent.toLowerCase().includes(q); d.hidden = !hit; some ||= hit; } s.hidden = !some; any ||= some; } none.hidden = any; };
find.addEventListener('input', look); addEventListener('keydown', e => { if (e.key === '/' && !e.metaKey && !e.ctrlKey && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) { e.preventDefault(); find.focus(); } if (e.key === 'Escape' && document.activeElement === find) { find.value = ''; look(); find.blur(); } });

const copy = $('.copy'); copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText($('.term pre').textContent); copy.textContent = 'Copied'; } catch { copy.textContent = 'Press ⌘C'; getSelection().selectAllChildren($('.term pre')); } setTimeout(() => { copy.textContent = 'Copy'; }, 1600); });

/* the two from the icon look at you, and blink */
const hand = { x: innerWidth / 2, y: innerHeight / 3, k: 0, on: 0 }, ghosts = $$('.ghost'), figures = $$('.figure'), numbers = $('#numbers'), up = [0, 0], foot = $('footer'), cards = $$('[data-halo]');
addEventListener('pointermove', e => { if (e.pointerType !== 'touch') { hand.x = e.clientX; hand.y = e.clientY; hand.on = 1; } }, { passive: true }); root.addEventListener('pointerleave', () => { hand.on = 0; });
if (!calm) for (const g of ghosts) { const blink = () => { g.classList.add('blink'); setTimeout(() => g.classList.remove('blink'), 130); setTimeout(blink, 2200 + Math.random() * 4200); }; setTimeout(blink, 1200 + Math.random() * 3000); }

/* one frame: everything that glows, where it stands now */
let was = performance.now(), seen = '';
const HUES = cards.map(c => c.dataset.halo ? c.dataset.halo.split(',').map(Number) : null);
const near = r => r.bottom > -260 && r.top < innerHeight + 260 && r.width;
const draw = now => {
  const dt = Math.min(100, now - was); was = now; let { list, hush } = theatre?.frameOf(now, dt) ?? { list: [], hush: null }; const k = Math.min(1.1, innerWidth / 1500 + .25);
  if (!theatre) { const r = $('#window').getBoundingClientRect(); if (near(r)) list.push({ H: flat(r.left, r.top), w: r.width, h: r.height, r: 14, seed: 3, reach: 62 * k, lean: [.3, .6] }); const u = $('.under').getBoundingClientRect(); hush = [u.left, u.top, u.width, u.height]; }
  cards.forEach((c, i) => { const r = c.getBoundingClientRect(); if (near(r)) list.push({ H: flat(r.left, r.top), w: r.width, h: r.height, r: 20, seed: 20 + i * 9, hue: c.classList.contains('modes') ? TINT[mode] : HUES[i], reach: (HUES[i] ? 56 : 78) * k, lean: HUES[i] ? [.2, 1.1] : [.5, .4] }); });
  // where the two stand: beside the numbers, one more for each of them, and under the last words
  const vw = root.clientWidth, vh = innerHeight, n = numbers.getBoundingClientRect(), f = foot.getBoundingClientRect(), small = vw < 860; let to = [0, 0], w = Math.min(520, vw * .3), x = vw - w - Math.max(70, vw * .1);
  if (f.top < vh * .9) { const k = Math.min(1, (vh - f.top) / f.height * 1.25); w = Math.min(560, vw * (small ? .7 : vw < 1100 ? .25 : .3)); x = (vw - w) / 2; to = small ? [.34 * k, .27 * k] : [.44 * k, .33 * k]; const e = $('#download').getBoundingClientRect(); hush = [e.left + e.width * .3, e.top, e.width * .4, e.height]; }
  else if (n.top < vh * .55 && n.bottom > vh * 1.02) { const at = figures.findLastIndex(x => x.getBoundingClientRect().top < vh * .62); to = [[.3, 0], [.46, 0], [.66, .34], [.4, .62]][at + 1]; if (small) to = [0, 0]; }
  const ease = calm ? 1 : 1 - Math.exp(-dt / 190), parts = [[0, .565], [.55, .45]];
  ghosts.forEach((g, i) => {
    up[i] += (to[i] - up[i]) * ease; if (up[i] < .004) { g.style.visibility = 'hidden'; return; }
    const gw = w * parts[i][1], gx = x + w * parts[i][0], gy = vh - up[i] * vh, dx = hand.x - gx - gw / 2, dy = hand.y - gy - gw * .5, l = Math.hypot(dx, dy) || 1, m = Math.min(1, l / 300) * gw * .05;
    g.style.visibility = 'visible'; g.style.width = `${gw}px`; g.style.transform = `translate(${gx}px,${gy}px)`; g.style.setProperty('--lx', `${dx / l * m}px`); g.style.setProperty('--ly', `${dy / l * m}px`);
    list.push({ H: flat(gx, gy), w: gw, h: vh * 1.2, r: gw / 2, seed: 41, reach: w * .24 * Math.min(1, up[i] * 5), lean: [0, .5] });
  });
  hand.k += (hand.on - hand.k) * .08;
  const what = list.length ? 'on' : 'off'; if (glow && (what === 'on' || seen !== what)) glow.draw(calm ? 4 : now / 1000, list, hush, [hand.x, hand.y, hand.k]); seen = what;
  if (!calm) requestAnimationFrame(draw);
};
requestAnimationFrame(draw); if (calm) { addEventListener('scroll', () => requestAnimationFrame(draw), { passive: true }); addEventListener('resize', () => requestAnimationFrame(draw)); }
window.__site = { theatre, glow };
