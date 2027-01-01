// The window of the site: the real app, running in a frame on an invented project, and the camera that follows the page.
import { flat, toPlane } from './halo.js';

const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k;
const fly = x => x < .5 ? 8 * x ** 4 : 1 - (-2 * x + 2) ** 4 / 2, out = x => 1 - (1 - clamp(x)) ** 4;
const W = 1600, H = 1000, DEEP = 1700;

/* What each step shows. till: how far the story in the app goes. at: the spot of the window (px) that stands at the edge of the
   words, or in the middle. wide: how many of its px fit beside them. yaw and pitch: from, to. lean: where the light reaches furthest. */
const STEPS = [
  { till: 10.4, yaw: [0, 0], pitch: [7, 3], lean: [.2, 1.1] },
  { till: 12.2, at: [0, 400], wide: 1240, yaw: [9, 4], pitch: [3, 1], lean: [-1.2, .5] },
  { till: 19.1, at: [1600, 640], wide: 1345, yaw: [-9, -4], pitch: [4, 2], lean: [1.2, .2] },
  { till: 23.6, at: [0, 700], wide: 1180, yaw: [8, 3], pitch: [-3, -1], lean: [-1.2, -.4] },
  { till: 28.3, at: [1600, 400], wide: 1080, yaw: [-11, -5], pitch: [2, 1], lean: [1.3, .4] },
  { till: 32.7, at: [0, 400], wide: 1120, yaw: [10, 4], pitch: [3, 2], lean: [-1.2, .5] },
  { till: 35.6, at: [1010, 420], wide: 900, yaw: [-7, -3], pitch: [3, 2], lean: [0, .5] },
  { till: 38.8, at: [282, 535], wide: 1345, yaw: [6, 2], pitch: [-3, -1], lean: [.6, .5] },
  { till: 43.6, at: [1292, 440], wide: 1030, yaw: [-7, -3], pitch: [2, 1], lean: [0, .8] },
  { till: 50.4, at: [395, 330], wide: 920, yaw: [6, 2], pitch: [2, 1], lean: [0, .8] },
  { till: 53.4, at: [0, 400], wide: 1180, yaw: [9, 4], pitch: [1, 1], lean: [-1.2, .5] },
  { till: 59.6, at: [1600, 400], wide: 1110, yaw: [-9, -4], pitch: [3, 2], lean: [1.2, .4] },
  { till: 63.9, at: [1275, 350], wide: 770, yaw: [-8, -3], pitch: [3, 1], lean: [.6, .3] },
  { till: 69.6, at: [520, 330], wide: 1080, yaw: [7, 3], pitch: [3, 1], lean: [.9, .5], cold: 1 },
  { till: 76.4, fit: 'top', yaw: [-5, 2], pitch: [-2, 0], lean: [.4, .9] },
  { till: 76.4, fit: 'bottom', yaw: [0, 0], pitch: [0, 0], lean: [.4, .9] },
];
const START = [-4, 10.4, 13.2, ...STEPS.slice(2, -1).map(s => s.till)];

/* the small windows of the first moment */
const MINIS = [
  ['claude', 'Claude', '#ff7a45', [1, .15, .04], 'codex says you’re wrong', 'I can’t see what Codex said.'],
  ['codex', 'Codex', '#4c9dff', [.04, .34, 1], 'golden hour timer. it has to work anywhere.', 'One acos. No network.'],
  ['grok', 'Grok', '#9a7bff', [.33, .2, 1], 'claude says no. who’s right?', 'Who’s Claude?'],
  ['gemini', 'Gemini', '#f2a93b', [.8, .36, .01], 'wait, wrong window', 'No problem! What are you building?'],
  ['kimi', 'Kimi', '#2ecb7c', [0, .54, .16], 'same question as before', 'I don’t have a before.'],
  ['deepseek', 'DeepSeek', '#ff5f8f', [1, .1, .34], 'can you fix hour.ts', 'Sure. Can you paste hour.ts?'],
  ['mistral', 'Mistral', '#a6c83a', [.27, .48, 0], 'here’s the file again', 'Is this the new one or the old one?'],
  ['qwen', 'Qwen', '#22b8d6', [0, .48, .63], 'ok, from the top.', 'Ready when you are.'],
  ['glm', 'GLM', '#6f8bff', [.14, .26, 1], 'you said the opposite an hour ago', 'That was another chat.'],
  ['muse', 'Muse', '#c77dff', [.62, .19, .84], 'sum up what the others said', 'What others?'],
];

const css = p => `translate3d(${p.sx}px,${p.sy}px,0) perspective(${DEEP}px) rotateX(${p.pitch}deg) rotateY(${p.yaw}deg) rotateZ(${p.roll ?? 0}deg) scale(${p.s}) translate(${-p.x}px,${-p.y}px)`;

export function stage(el, { say }) {
  const win = $('#window', el), poster = $('.poster', win), box = $('.minis', el), shades = $$('.shade', el), parts = [$('.hero'), ...$$('#story .step')], words = parts.map(p => $('.say', p));
  let app = null, frame = null, past = null, T = -4, far = 0, active = 0, shown = -1, using = false, vw = 0, vh = 0, mids = [], ys = scrollY, still = 0, moved = '', born = 0, ready = false, intro = null;
  const kept = [];

  const measure = () => { vw = document.documentElement.clientWidth; vh = el.clientHeight; mids = parts.map((p, i) => i ? p.getBoundingClientRect().top + scrollY + p.offsetHeight / 2 - vh / 2 : 0); };
  /* the camera for one step, as a point of the window in the middle of the screen */
  const pose = (i, k) => {
    const s = STEPS[i], pad = Math.max(20, Math.min(72, vw * .042)), o = { yaw: mix(...s.yaw, k), pitch: mix(...s.pitch, k) };
    if (!i) { const top = $('.under').getBoundingClientRect().bottom + scrollY + Math.max(64, vh * .09); const z = Math.min((vw - pad * 2 - 60) / W, 1.06); return { ...o, s: z, x: W / 2, y: (vh / 2 - top) / z }; }
    if (s.fit || using) { const room = using ? [84, 84] : s.fit === 'top' ? [words[i].offsetHeight + 150, 60] : [104, 300], z = Math.min((vw - pad * 2 - 110) / W, (vh - room[0] - room[1]) / H); return { ...o, s: z, x: W / 2, y: H / 2 + (vh / 2 - (room[0] + (vh - room[0] - room[1]) / 2)) / z }; }
    const left = parts[i].dataset.side === 'left', edge = pad + Math.min(vw * .31, 560) + Math.max(46, vw * .05), z = (vw - edge) / s.wide, sx = left ? edge : vw - edge;
    return { ...o, s: z, x: s.at[0] + (vw / 2 - sx) / z, y: s.at[1] };
  };
  const shadeOf = (i, left) => parts[i].hasAttribute('data-over') && (parts[i].dataset.side === 'left') === left ? 1 : 0;
  const between = (p, f) => { const i = Math.min(STEPS.length - 1, Math.floor(p)), k = p - i, j = Math.min(STEPS.length - 1, i + 1), u = fly(clamp((k - .26) / .48)); return f(i, j, k, u); };
  const camera = p => between(p, (i, j, k, u) => { const a = pose(i, clamp(.5 + k)), b = pose(j, clamp(k - .5)), m = {}; for (const n of ['x', 'y', 'yaw', 'pitch']) m[n] = mix(a[n], b[n], u); m.s = Math.exp(mix(Math.log(a.s), Math.log(b.s), u) - (i && j !== i ? .1 : 0) * Math.sin(Math.PI * u) ** 2); return m; });

  /* a picture of the app as it stands, kept as plain HTML: that is what you see when you scroll back */
  const keep = i => {
    if (kept[i] || !app) return; const d = app.document, root = d.documentElement.cloneNode(true), a = [d.documentElement, ...d.documentElement.getElementsByTagName('*')], b = [root, ...root.getElementsByTagName('*')], gone = [];
    a.forEach((x, n) => { const y = b[n]; if (!y) return; if (x.tagName === 'SCRIPT') return void gone.push(y);
      const st = app.__glideAt?.(x) ?? 0; if (st > 0) y.setAttribute('data-k-y', st); if (x.scrollLeft > 0) y.setAttribute('data-k-x', x.scrollLeft);
      if (x.tagName === 'TEXTAREA') y.textContent = x.value; else if (x.tagName === 'INPUT') { y.setAttribute('value', x.value); y.toggleAttribute('checked', x.checked); }
      if (x.tagName === 'DIALOG' && x.open && x.matches(':modal')) { y.removeAttribute('open'); y.setAttribute('data-k-modal', ''); } else if (x.popover && x.matches(':popover-open')) y.setAttribute('data-k-pop', '');
      if (x.tagName === 'IFRAME' && x.contentWindow?.st) { const s = x.contentWindow.st; y.setAttribute('data-k-st', JSON.stringify(s)); }
      if (x.tagName === 'STYLE' && x.sheet) y.textContent = [...x.sheet.cssRules].map(r => r.cssText).join('\n'); });
    for (const y of gone) y.remove(); const extra = [...d.adoptedStyleSheets].flatMap(s => [...s.cssRules].map(r => r.cssText)).join('\n');
    kept[i] = `<!doctype html>${root.outerHTML.replace('<head>', `<head><base href="${new URL('app/', location.href)}">`).replace('</head>', `<style>${extra}\n*,*::before,*::after{animation-duration:1ms!important;animation-delay:0s!important;animation-iteration-count:1!important;transition:none!important}</style></head>`)}`;
  };
  const show = i => { // i: a kept step, or -1 for the app as it runs
    if (shown === i) return; shown = i; if (i < 0) { past?.classList.remove('on'); return; }
    const f = Object.assign(document.createElement('iframe'), { inert: true, tabIndex: -1, title: '' }); f.setAttribute('aria-hidden', 'true'); f.srcdoc = kept[i];
    f.onload = () => { const d = f.contentDocument, now = app.document.documentElement; d.documentElement.style.cssText = now.style.cssText; d.documentElement.dataset.theme = now.dataset.theme; // in the look it wears by now
      for (const x of $$('[data-k-modal]', d)) x.showModal(); for (const x of $$('[data-k-pop]', d)) x.showPopover(); for (const x of $$('[data-k-y],[data-k-x]', d)) { x.scrollTop = +(x.dataset.kY ?? 0); x.scrollLeft = +(x.dataset.kX ?? 0); }
      for (const x of $$('[data-k-st]', d)) { const put = () => { const w = x.contentWindow; if (w?.st) { Object.assign(w.st, JSON.parse(x.dataset.kSt)); w.paint(); } }; x.addEventListener('load', put); setTimeout(put, 400); }
      requestAnimationFrame(() => { if (shown !== i) return f.remove(); f.style.transition = 'none'; f.classList.add('on'); const old = past; past = f; setTimeout(() => old?.remove(), 60); }); };
    win.append(f); };

  const load = () => { frame = Object.assign(document.createElement('iframe'), { src: 'app/index.html', inert: true, tabIndex: -1, title: 'Huddl, running on an invented project' }); frame.onload = async () => { const w = frame.contentWindow; if (!w.__tell) return location.replace('?still'); // site/app is not built: show the pictures
    await w.document.fonts.ready; for (let i = 0; i < 90 && !$('#feed .msg, #feed article, #feed [data-n]', w.document); i++) await new Promise(r => setTimeout(r, 50));
    app = w; ready = true; setTimeout(() => frame.classList.add('on'), 250); }; win.append(frame); };

  /* ten windows, then one */
  const open = () => { box.innerHTML = MINIS.map(([m, n, c,, u, a]) => `<div class="mini" style="--c:${c}"><b>${n}</b><div class="u">${u}</div><div class="a"><svg><use href="marks.svg#${m}"/></svg><span>${a}</span></div><div class="box">Message ${n}</div></div>`).join(''); intro = [...box.children]; born = performance.now(); };
  const minis = (now, list, off) => {
    const t = (now - born) / 1000, top = pose(0, .5), y0 = vh / 2 - top.y * top.s, cols = vw > 1250 ? 5 : 4, s = clamp(vw / 1750, .62, 1.05), rows = Math.ceil(intro.length / cols), space = Math.max(y0 + 30, vh - 2 * 262 * s);
    intro.forEach((m, i) => { const c = i % cols, r = i / cols | 0, k = clamp((t - .95 - (Math.abs(c - (cols - 1) / 2) * .05 + r * .06)) / .8), u = k * k * (3 - 2 * k), x = (c + .5 + (r % 2 ? .22 : -.22)) * vw / cols, y = space + (r + .25) * 262 * s, e = out((t - i * .03) / .6), p = { sx: mix(x, vw / 2 + (x - vw / 2) * .3, u), sy: mix(y + (1 - e) * 40, y0 + 230, u) + off, x: 150, y: 108, s: s * mix(1, .7, u), yaw: (c - (cols - 1) / 2) * -5 * (1 - u), pitch: 3, roll: (i * 37 % 7 - 3) * .5 * (1 - u) }, a = e * (1 - clamp((u - .62) / .38)), tr = css(p);
      m.style.transform = tr; m.style.opacity = a; if (a > .01) list.push({ H: toPlane(new DOMMatrix(tr)), w: 300, h: 216, r: 14, seed: i * 7, hue: MINIS[i][3], reach: 62, power: a }); });
    if (t > 2.4) { box.replaceChildren(); intro = null; }
    return out((t - 1.45) / .9);
  };

  const frameOf = (now, dt) => {
    const on = el.getBoundingClientRect(), list = []; if (on.bottom < -200 || on.top > innerHeight + 200) { app?.__hold(true); return { list, hush: null }; } app?.__hold(false);
    ys += (scrollY - ys) * (1 - Math.exp(-dt / 70)); if (Math.abs(scrollY - ys) < .3) ys = scrollY;
    let i = 0; while (i < mids.length - 1 && ys >= mids[i + 1]) i++; const p = i >= mids.length - 1 ? i : i + clamp((ys - mids[i]) / (mids[i + 1] - mids[i]));
    const next = Math.round(p); if (next !== active) { active = next; parts.forEach((x, n) => x.classList.toggle('on', n === active)); if (using && active !== STEPS.length - 1) use(false); }
    words.forEach((w, n) => { if (w) w.style.opacity = clamp((.47 - Math.abs(p - n)) / .14); });
    // the story: it plays at its own pace when you get there, and hurries when you are ahead of it
    if (app && !using) { if (active > far && T >= STEPS[far].till) { keep(far); far++; } const goal = STEPS[far].till, late = far < active || T < START[far]; if (T < goal) { T = Math.min(goal, T + Math.min(dt, 50) / 1000 * (T < 0 ? 60 : late ? 7 : 1)); still = now; } else if (now - still > 500 && far < STEPS.length - 1) { keep(far); still = Infinity; }
      T = Math.min(T, app.__tell(T, dt) ?? T); if (!far && T >= STEPS[0].till - 1e-3) { frame.classList.add('on'); } if (active < far && kept[active]) show(active); else show(-1); } else app?.__tell(T, dt);

    const c = camera(p); let show_ = 1; if (intro) { show_ = p > .15 ? 1 : minis(now, list, on.top); if (p > .15 && intro) { box.replaceChildren(); intro = null; } }
    c.sx = vw / 2; c.sy = vh / 2; c.y -= (1 - show_) * 60; c.s *= mix(.94, 1, show_); c.yaw += .5 * Math.sin(now / 2900); c.pitch += .35 * Math.sin(now / 3700 + 1);
    if (using) { c.yaw = c.pitch = 0; }
    const tr = css(c); if (tr !== moved) { moved = tr; win.style.transform = tr; } win.style.visibility = show_ > .01 ? 'visible' : 'hidden'; win.style.opacity = show_;
    shades.forEach((x, n) => { x.style.opacity = using ? 0 : between(p, (a, b, k, u) => mix(shadeOf(a, !n), shadeOf(b, !n), u)); });
    const lean = between(p, (a, b, k, u) => [0, 1].map(n => mix(STEPS[a].lean[n], STEPS[b].lean[n], u))), reach = clamp(vw * .062, 54, 118) * (p < .5 ? 1.25 : 1) / c.s;
    list.unshift({ H: toPlane(new DOMMatrix(css({ ...c, sy: c.sy + on.top }))), w: W, h: H, r: 18, seed: 3, reach, power: show_, lean, cold: between(p, (a, b, k, u) => mix(STEPS[a].cold ?? 0, STEPS[b].cold ?? 0, u)) });
    const w = words[active], r = w && +w.style.opacity > .05 ? w.getBoundingClientRect() : active ? null : $('.under').getBoundingClientRect(), up = active ? 0 : r.top - $('h1').getBoundingClientRect().top;
    return { list, hush: r && [r.left, r.top - up, r.width, r.height + up] };
  };

  const use = on => { using = on; el.closest('.top').classList.toggle('using', on); frame.inert = !on; if (on) { show(-1); app.__free(); app.__mine?.(); } else { frame.blur(); } say?.(on); };
  addEventListener('resize', measure); new ResizeObserver(measure).observe(el.parentElement); measure(); document.fonts.ready.then(measure);
  if (scrollY < 40) open(); window.requestIdleCallback ? requestIdleCallback(load, { timeout: 900 }) : setTimeout(load, 300);
  return { frameOf, use, get using() { return using; }, get ready() { return ready; }, wear: id => app?.__wear(id), poster, get state() { return { T, active, far, shown, kept: kept.map(k => k?.length) }; } };
}
