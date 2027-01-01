// Runs inside the window on the site, before the app does. The app is the real one; what it talks to is not: no server,
// no models, an invented project. Everything it asks for is answered here, from world.json and the scripts beside it.
(() => {
  // the invented day: the clock runs at its normal pace, from the moment the story is set in
  const Real = Date, began = Real.now(), day = window.BASE.NOW;
  class Day extends Real { constructor(...a) { a.length ? super(...a) : super(Day.now()); } static now() { return day + Real.now() - began; } }
  window.Date = Day;

  // what the app remembers stays in this window and is gone with it
  const memory = () => { const m = new Map(), o = { getItem: k => m.get(String(k)) ?? null, setItem: (k, v) => void m.set(String(k), String(v)), removeItem: k => void m.delete(String(k)), clear: () => m.clear(), key: i => [...m.keys()][i] ?? null };
    return new Proxy(o, { get: (t, k) => k === 'length' ? m.size : t[k] ?? m.get(k), set: (t, k, v) => (m.set(k, String(v)), true), deleteProperty: (t, k) => (m.delete(k), true), has: (t, k) => k in t || m.has(k), ownKeys: () => [...m.keys()], getOwnPropertyDescriptor: (t, k) => m.has(k) ? { value: m.get(k), enumerable: true, configurable: true, writable: true } : undefined }); };
  for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(window, k, { configurable: true, value: memory() });
  Object.assign(localStorage, { theme: 'dark', last: window.BASE.MAIN, tab: 'map', 'look:art': 'eclipse', 'look:strength': '100', 'look:talk': 'full', 'look:clock': '24', 'studio:tree': '0', ...window.LOOK });

  // the page can hold everything still while nobody looks
  const raf = window.requestAnimationFrame.bind(window); let held = false, waiting = [];
  window.requestAnimationFrame = f => { if (held) { waiting.push(f); return 0; } return raf(f); };
  window.__hold = on => { held = on; document.documentElement.classList.toggle('held', on); if (!on) { for (const f of waiting) raf(f); waiting = []; } };

  // the conversation glides to its end instead of jumping there
  const st = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop'), glides = new Map();
  window.__glide = el => { if (glides.has(el)) return; const g = { want: st.get.call(el), at: st.get.call(el) }; glides.set(el, g);
    Object.defineProperty(el, 'scrollTop', { configurable: true, get: () => g.want, set: v => { g.want = Math.max(0, Math.min(v, el.scrollHeight - el.clientHeight)); } }); el.scrollTo = (a, b) => { el.scrollTop = typeof a === 'object' ? a.top : b; }; };
  window.__jump = el => { const g = glides.get(el); if (g) { g.want = g.at = Math.max(0, el.scrollHeight - el.clientHeight); st.set.call(el, g.at); } };
  window.__glideAt = el => glides.get(el)?.at ?? st.get.call(el);
  window.__free = () => { for (const el of glides.keys()) { delete el.scrollTop; delete el.scrollTo; } glides.clear(); };
  const glide = dt => { for (const [el, g] of glides) { if (!el.isConnected) { glides.delete(el); continue; } const top = Math.max(0, el.scrollHeight - el.clientHeight); if (g.want > top) g.want = top; const d = g.want - g.at; if (!d) continue; g.at = Math.abs(d) < .4 ? g.want : g.at + d * (1 - Math.exp(-dt / 120)); st.set.call(el, g.at); } };

  // the story moves only when the page says so
  window.__tell = (t, dt) => { const held = window.__story?.(t); glide(dt); return held ?? t; }; // it waits where something in the app is still opening

  const sources = new Set();
  window.EventSource = class { constructor(u) { this.u = new URL(u, 'http://x/').pathname; this.l = {}; this.readyState = 1; sources.add(this); setTimeout(() => window.__opened?.(this), 1); } addEventListener(t, f) { (this.l[t] ??= []).push(f); } removeEventListener() {} close() { this.readyState = 2; sources.delete(this); } say(t, d) { for (const f of this.l[t] ?? []) f({ type: t, data: JSON.stringify(d) }); } };
  window.__emit = (t, d, live) => { for (const s of [...sources]) if (live ? s.u === `/api/threads/${live}/live` : s.u.startsWith('/events')) s.say(t, d); };
  window.fetch = async (u, o = {}) => { const a = new URL(u, 'http://x/'); return new Response(JSON.stringify(window.__api?.(a.pathname, o, a.searchParams) ?? []), { status: 200, headers: { 'content-type': 'application/json' } }); };
  window.open = () => null; navigator.sendBeacon = () => true;

  document.addEventListener('DOMContentLoaded', () => { document.documentElement.classList.add('app'); });
})();

/* what the page asks of the window */
window.__wear = id => import('./skin.js').then(m => m.tryOn(id));
// somebody clicks around: what they write gets an honest answer
window.__mine = () => { if (window.__mine.on) return; window.__mine.on = true; const F = window.FILM, was = window.__said;
  window.__said = (id, sub, o) => { was?.(id, sub, o); if (sub !== 'say') return; setTimeout(() => F.write2(id, 'claude', 'I’m only acting in here: this page has no model behind it. Download Huddl, and I’ll answer for real.'), 1700); }; };
if (window.parent !== window) { const focus = HTMLElement.prototype.focus; HTMLElement.prototype.focus = function (o) { focus.call(this, { ...o, preventScroll: true }); }; } // the page around it must not move
const into = Element.prototype.scrollIntoView;
Element.prototype.scrollIntoView = function (o) { if (window.parent === window) return into.call(this, o); for (let e = this.parentElement; e; e = e.parentElement) { if (e.scrollHeight <= e.clientHeight + 1 || !/auto|scroll/.test(getComputedStyle(e).overflowY)) continue; const r = this.getBoundingClientRect(), b = e.getBoundingClientRect(), to = typeof o === 'object' ? o.block : o === false ? 'end' : 'start'; if (to === 'center') e.scrollTop += r.top - b.top - (b.height - r.height) / 2; else if (to === 'start' || to === undefined) e.scrollTop += r.top - b.top; else if (r.top < b.top) e.scrollTop += r.top - b.top; else if (r.bottom > b.bottom) e.scrollTop += r.bottom - b.bottom; break; } };
