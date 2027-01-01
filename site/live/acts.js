// What is said and done in the app, and when.
(() => {
  const F = window.FILM, T = window.CUT, { MAIN, R, at, need, during, write, push, seatIs, act, trace, job, thread, world, B } = F, $ = s => document.querySelector(s);
  const room = (side, w) => { document.body.classList.toggle('noside', !side); if (w) document.documentElement.style.setProperty('--panel', `${w}px`); }, open = id => import('./app.js').then(m => m.open(id)), kind = k => { localStorage['look:map'] = k; import('./map.js').then(m => (m.drawMap ?? m.default)?.()); };
  const type = (a, b, words) => during(a, b, k => { const x = $('#text'); x.value = words.slice(0, Math.round(words.length * k)); x.dispatchEvent(new Event('input', { bubbles: true })); });
  const glide = () => { const f = $('#feed'); if (f) { window.__glide(f); window.__jump(f); } };
  at(-3, () => thread(MAIN, { stopped: false })); at(-2, glide);

  /* a conversation from another app joins the room (the app's own list, public/bring.js) */
  const ago = m => Date.now() - m * 60e3, OLD = () => [
    ['codex', 'gpt-6.3-astra', 'T3 Code', 'GPT-6.3 Astra', 'Sunset times without a network', 'work out sunset for any place, no api', 41, 74],
    ['claude', 'claude-opus-5-6', 'Claude Code', 'Opus 5.6', 'The sky goes grey after sunset', 'why does it turn grey the minute the sun is down?', 190, 26],
    ['codex', 'gpt-6.3-astra', 'Codex', 'GPT-6.3 Astra', 'Check against the almanac', 'compare our times with the almanac for 40 cities', 300, 38],
    ['claude', 'claude-sonnet-5-6', 'Claude Code', 'Sonnet 5.6', 'Words for the first screen', 'the first screen says too much. one line.', 1500, 19],
    ['claude', 'claude-haiku-5-5', 'T3 Code', 'Haiku 5.5', 'Widget that wakes on time', 'the lock screen widget is always an hour late', 2900, 52],
    ['codex', 'gpt-6.3-astra', 'Codex', 'GPT-6.3 Astra', 'Midsummer in the far north', 'what do we show when the sun never sets?', 3100, 33],
    ['claude', 'claude-opus-5-6', 'Claude Code', 'Opus 5.6', 'One number, one sky', 'help me cut this app down to one screen', 4500, 61],
    ['codex', 'gpt-6.3-astra', 'T3 Code', 'GPT-6.3 Astra', 'Half-hour time zones', 'kathmandu is 15 minutes off. why?', 5900, 22],
    ['claude', 'claude-sonnet-5-6', 'Claude Code', 'Sonnet 5.6', 'Read the reviews', 'sort 214 reviews by what people wanted', 7300, 47],
    ['codex', 'gpt-6.3-astra', 'Codex', 'GPT-6.3 Astra', 'Set up the project', 'new app. swift widget, react for the rest', 8800, 35]].map(([provider, model, app, name, title, first, was, long], i) => ({ key: `o${i}`, provider, model, app, name, title, first, cwd: '/lowsun', branch: 'main', at: ago(was), began: ago(was + long), busy: false }));
  window.__old = { list: () => OLD(), bring: () => { const o = OLD()[0]; return push(MAIN, { from: 'user', text: `Brought in from ${o.app}: ${o.title}`, x: { brought: { id: 'b1', key: o.key, app: o.app, provider: o.provider, model: o.model, title: o.title, asks: 0, files: 4, state: 'in', says: 'Codex remembers all of it and goes on here. 4 files changed' } } }); } };
  at(T.old - .6, () => import('./bring.js')); at(T.old + .02, () => import('./bring.js').then(m => m.pickOld($('#text'), { open: async () => {}, go: () => {}, workIn: async () => {} }))); let ghost; at(T.old + 1.78, () => { const p = $('#pop'); ghost = p.cloneNode(true); document.querySelector('.oldRow')?.click(); }); at(T.old + 1.785, () => { if (!$('#pop')) { ghost.style.animation = 'none'; ghost.style.pointerEvents = 'none'; document.body.append(ghost); } });
  during(T.old + 1.79, T.old + 2.04, k => { if (ghost) { ghost.style.opacity = (1 - k) ** 1.5; ghost.style.transform = `scale(${1 - .03 * k})`; if (k === 1) ghost.remove(); } });

  /* one question, four answers, and then they are at it */
  const ASK = 'add a golden hour timer. it has to work anywhere.', s = T.send, one = { round: 'first' };
  type(T.ask + 1.15, s - .35, ASK);
  at(s, () => { $('#text').value = ''; $('#text').dispatchEvent(new Event('input', { bubbles: true })); push(MAIN, { from: 'user', text: ASK }); thread(MAIN, { busy: true }); for (const x of ['claude', 'codex', 'gemini', 'kimi']) seatIs(MAIN, x, { state: 'thinking', round: 'first' }); });
  const first = (who, text, a, b) => write(MAIN, who, text, s + a, s + b, one);
  first('claude', 'One number, as big as the phone allows. Everything else can wait.', .6, 1.7);
  first('codex', 'Golden hour is the sun between **6°** and sunset. One `acos`. No network.', .75, 2.0);
  first('gemini', 'Then the sky behind the number is the real sky. Right place, right minute.', .7, 1.9);
  first('kimi', 'Carry the time zone, not the offset. Nepal is 5 h 45 ahead.', .65, 1.8);
  write(MAIN, 'grok', '@Codex `acos` breaks in Tromsø. The sun doesn’t set there in June.', s + 2.6, s + 3.6, { to: ['codex'] });
  write(MAIN, 'codex', '@Grok That’s one town.', s + 4.1, s + 4.6, { to: ['grok'] });
  write(MAIN, 'grok', '@Codex The brief says **anywhere**.', s + 5.1, s + 5.8, { to: ['codex'] });
  at(s + 6.6, () => thread(MAIN, { busy: false }));

  /* later: twelve of them, four rooms */
  const SWAP = T.split - .1, LATE = structuredClone(B.full.detail[MAIN].jobs.filter(j => !['j1', 'j2', 'j3'].includes(j.id)));
  const TALK = DB => { for (const x of DB.values()) { x.stopped = false; if (x.id === MAIN || x.room) x.busy = true; } };
  // what each of them has in hand, as their rooms tell it
  const HAND = { 'sun': [['codex', 'file', 'src/sun/hour.ts'], ['mistral', 'run', 'npm test sun'], ['grok', 'read', 'src/sun/hour.ts'], ['deepseek', 'read', 'test/sun.test.ts']], places: [['kimi', 'run', 'npm test places'], ['qwen', 'file', 'test/forty.test.ts']], screen: [['gemini', 'file', 'src/home/Timer.tsx'], ['muse', 'file', 'src/home/Arc.tsx'], ['sonnet', 'file', 'src/home/copy.ts']], widget: [['glm', 'file', 'widget/Lock.swift'], ['haiku', 'file', 'widget/wake.ts']] };
  window.__world = (DB, had) => { TALK(DB); { const x = DB.get(R.sun), n = x.messages.at(-1).n; x.trace = x.trace.filter(g => !g.open); x.acts = x.acts.filter(a => a.after < n && x.trace.some(g => g.m || g.id)); } for (const [k, l] of Object.entries(HAND)) { const x = DB.get(R[k]); x.did = { plus: 0, minus: 0, ...(x.did ?? {}), last: l.map(([by, kind, t], i) => ({ id: k + i, by, k: kind, t, s: 'running', at: new Date().toISOString() })) }; } const t = DB.get(MAIN); t.messages = had.messages; t.jobs = t.jobs.filter(j => ['j1', 'j2', 'j3'].includes(j.id)); F.dressed(DB); for (const x of DB.values()) if (x.room) x.jobs = x.id === R.sun ? [] : t.jobs; for (const [r, w, st] of [[R.sun, 'codex', 'writing'], [R.sun, 'deepseek', 'reading'], [R.sun, 'mistral', 'writing'], [R.places, 'kimi', 'reading'], [R.places, 'qwen', 'writing'], [R.screen, 'gemini', 'writing'], [R.screen, 'sonnet', 'reading'], [R.screen, 'muse', 'writing'], [R.widget, 'glm', 'reading'], [R.widget, 'haiku', 'writing'], [R.sun, 'grok', 'reading'], [MAIN, 'claude', 'thinking']]) { const x = DB.get(r), i = x.live.findIndex(v => v.id === w), v = { id: w, state: st, live: null, opened: [], round: null, since: Date.now() - 40000 }; i < 0 ? x.live.push(v) : x.live[i] = v; } };
  at(SWAP, () => { localStorage['look:map'] = 'engine'; room(false, 992); world('full'); }); at(SWAP + .12, () => import('./map.js').then(m => { m.resetMap(); m.drawMap(); })); at(SWAP + .15, glide);
  // the parts are handed out one after another, and they climb
  const O = ['j5', 'j6', 'j7', 'j8', 'j9', 'j10', 'j11', 'j12', 'j4'];
  O.forEach((id, i) => { const j = LATE.find(x => x.id === id), a = T.split + .7 + i * .13; at(SWAP + .02, () => job({ ...j, state: 'open', by: null, checker: null, landed: undefined })); at(a + .2, () => job({ ...j, state: 'doing', checker: null, landed: undefined })); });
  at(T.split + 3.0, () => job({ id: 'j10', state: 'check', checker: 's-deepseek' })); at(T.split + 3.35, () => job({ id: 'j4', state: 'done', landed: new Date().toISOString() })); at(T.split + 3.7, () => job({ id: 'j5', state: 'check', checker: 's-grok' })); at(T.split + 4.1, () => job({ id: 'j9', state: 'check', checker: 's-haiku' }));

  /* the code, as it is written */
  const c = T.code, W6 = Object.keys(window.FILMCODE), H = 'src/sun/hour.ts', tap = (sel, i = 0) => { const l = [...document.querySelectorAll(sel)]; (i < 0 ? l.at(i) : l[i])?.click(); }, STORE = k => `studio:${k}`;
  const idle = () => { for (const [r, l] of [[R.sun, ['codex', 'mistral', 'deepseek', 'grok']], [R.places, ['kimi', 'qwen']], [R.screen, ['gemini', 'sonnet', 'muse']], [R.widget, ['glm', 'haiku']]]) for (const x of l) seatIs(r, x, { state: 'writing' }); };
  at(c - .1, () => { localStorage['ide:dirs:' + MAIN] = JSON.stringify(['src', 'src/sun', 'src/home', 'test', 'ios']); localStorage['studio:' + MAIN] = '1'; document.body.classList.add('noroom'); room(false); import('./live.js').then(m => m.drawStudio()); });
  const pace = { 'src/sun/hour.ts': [.10, .74], 'src/home/Timer.tsx': [.06, 1], 'src/home/Arc.tsx': [.14, 1], 'test/polar.test.ts': [.0, 1], 'ios/Lock.swift': [.12, 1], 'src/zone.ts': [.08, 1] };
  need(c + .04, () => document.querySelectorAll('#studio .cm-content').length > 3);
  W6.forEach((p, i) => { const [a, b] = pace[p]; let k0 = a; for (let t = c + .05, n = 0; t < T.hand + 1.4; t += 1 / 15, n++) { const k = a + (b - a) * Math.min(1, (t - c) / (T.hand + 1.2 - c) + .02 * Math.sin(n * .7 + i * 2)); if (k > k0) { k0 = k; const v = k; at(t, () => F.typed(p, v)); } } });

  /* and you in the same file */
  const y = T.hand, view = () => window.__sheet?.view;
  at(y + .55, () => import('./ide-hub.js').then(m => { window.__hub = m.hub; m.hub.open(H, { place: '' }); }));
  const LINE = 'const BLUE = -4; // the blue hour counts too';
  const cm = () => { const e = [...document.querySelectorAll('#studio .cm-content')].find(e => e.offsetParent && !e.closest('.stGrid')); return e?.cmTile?.view ?? e?.cmView?.view ?? e?.cmView?.rootView?.view; };
  need(y + .98, cm); let from = 0; at(y + 1.0, () => { const v = cm(); if (!v) return console.error('no editor'); const l = v.state.doc.toString().split('\n'), n = l.findIndex(x => x.startsWith('const GOLD')); from = l.slice(0, n + 1).join('\n').length; v.focus(); v.dispatch({ changes: { from, insert: '\n' }, selection: { anchor: from + 1 }, userEvent: 'input' }); from++; });
  let put = 0; during(y + 1.1, y + 2.35, k => { const v = cm(), n = Math.round(LINE.length * k); if (v && n > put) { v.dispatch({ changes: { from: from + put, insert: LINE.slice(put, n) }, selection: { anchor: from + n }, userEvent: 'input.type' }); put = n; } });
  // meanwhile the other one goes on, further down
  at(y + 2.0, () => F.saved(H, window.FILMCODE[H].text));

  /* every line knows why */
  const w = T.why; F.whys.push({ p: H, from: 1, to: 60, say: { ask: { n: 8, text: ASK, at: '', state: 'doing' }, made: { title: 'Golden hour from the sun’s height', by: 's-codex', at: '' }, job: 'j5' } });
  at(w - .35, () => { const x = F.whys[0].say; x.ask.at = new Date(Date.now() - 140000).toISOString(); x.made.at = new Date(Date.now() - 20000).toISOString(); const v = cm(); v?.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 's', metaKey: true, bubbles: true })); });
  at(w + .15, () => { const v = cm(), i = v?.state.doc.toString().indexOf('return Math.acos'); if (i > 0) v.dispatch({ selection: { anchor: i + 7, head: i + 16 } }); });
  need(w + 1.1, () => [...document.querySelectorAll('.ideFoot button, .ideFoot .fBit')].some(x => /golden hour/.test(x.textContent)));
  for (let i = 0; i < 14; i++) at(w + 1.15 + i * .13, () => { if (document.querySelector('#pop')?.offsetWidth) return; const b = [...document.querySelectorAll('.ideFoot button, .ideFoot .fBit')].find(x => /golden hour/.test(x.textContent)); b?.click(); });

  /* the canvas: you point */
  const v = T.canvas; at(v - .1, () => { document.querySelector('#pop')?.dispatchEvent(new Event('x')); import('./core.js').then(m => m.shut?.()); delete localStorage['studio:' + MAIN]; import('./live.js').then(m => m.drawStudio()); document.body.classList.remove('noroom'); room(false, 1180); import('./panel.js').then(m => m.tab('canvas')); });
  const EASEL = '#easel ';
  at(v + 1.2, () => import('./canvas.js').then(m => m.EASEL.sheetOpen({ dataset: { id: 'timer' } })));
  const withNotes = () => import('./canvas.js').then(m => { if (!document.querySelector('#easel .withnotes')) m.EASEL.sheetNotes(); }); at(v + 1.25, withNotes);
  const NOTE = 'I read this squinting into the sun. Bigger.';
  need(v + 1.95, () => document.querySelector('#easel .glass')); need(v + 2.15, () => document.querySelector('#easel .glass textarea, #easel .marking textarea'));
  at(v + 2.0, () => { const g = document.querySelector('#easel .glass'), r = g?.getBoundingClientRect(); if (!g) return; const o = { bubbles: true, clientX: r.x + r.width * .2, clientY: r.y + r.height * .12, button: 0, pointerId: 1 }; for (const k of ['pointerdown', 'pointerup', 'click']) g.dispatchEvent(new (k === 'click' ? MouseEvent : PointerEvent)(k, o)); });
  let nn = 0; during(v + 2.2, v + 3.35, k => { const t = document.querySelector('#easel .glass textarea, #easel .marking textarea'); const n = Math.round(NOTE.length * k); if (t && n > nn) { nn = n; t.value = NOTE.slice(0, n); t.dispatchEvent(new Event('input', { bubbles: true })); } });
  at(v + 3.5, () => { const t = document.querySelector('#easel .glass textarea, #easel .marking textarea'); t?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); seatIs(R.screen, 'gemini', { state: 'writing' }); F.note('timer', { id: 'c1', by: 'user', name: 'You', text: NOTE, x: 20, y: 12, to: 's-gemini' }); });
  at(v + 4.2, () => { const s = F.DB.get(MAIN).sheets.find(x => x.id === 'timer'); F.sheet('timer', { rev: 2, at: F.iso(), vers: [...s.vers, { rev: 2, w: 390, h: 844, at: F.iso(), by: 's-gemini', name: 'Gemini' }], notes: s.notes.map(n => ({ ...n, then: true, said: 'Done. It takes the whole width now.' })) }); });

  /* and so do they */
  const z = T.back; at(z - .05, () => import('./canvas.js').then(m => m.EASEL.sheetOpen({ dataset: { id: 'far' } })));
for (const [w, id, by, name, text, x, y, to] of [[0.75, 'c2', 's-grok', 'Grok', 'NaN. The sun never sets here in June.', 50, 17, 's-codex'], [1.5, 'c3', 's-sonnet', 'Sonnet', 'Nothing to count, so cut this line.', 42, 30.5, 's-kimi'], [2.25, 'c4', 's-muse', 'Muse', 'In June it never touches the water. Raise it.', 38, 57, 's-gemini'], [3.8, 'c5', 's-haiku', 'Haiku', 'Too faint to read outdoors.', 72, 4.2, 's-kimi'], [4.6, 'c6', 's-deepseek', 'DeepSeek', 'Too dark for midnight up there. Use the gold sky.', 74, 40, 's-muse']]) at(z + .25 + w, () => F.note('far', { id, by, name, text, x, y, to }));
  at(z, withNotes);

  /* the one thing that is yours */
  const l0 = () => T.live - .2;
  const k = T.call, CARD = 'The sun doesn’t set in Tromsø in June, so there is nothing to count down to.\n\n```ask\n? What should we show when the sun never sets?\n- No sunset tonight\n- Count to 02:57, when it climbs again\n- Hide the timer\n```';
  at(k - .05, () => { import('./canvas.js').then(m => m.EASEL.sheetClose()); room(false, 360); import('./panel.js').then(m => m.tab('map')); localStorage['look:map'] = 'floor'; }); at(k + .1, glide);
  at(k + .3, () => push(MAIN, { from: 'claude', text: CARD }));
  during(k + .4, l0(), () => { const f = $('#feed'), e = document.querySelector('.part.ask')?.closest('.msg, article') ?? document.querySelector('.part.ask'); if (f && e) { const r = e.getBoundingClientRect(), b = f.getBoundingClientRect(); f.scrollTop = window.__glideAt(f) + r.top - b.top - 150; } });
  need(k + 2.55, () => document.querySelector('.part.ask .choice')); at(k + 2.6, () => tap('.part.ask .choice'));
  { // the question closes over its answer instead of snapping shut
    const Q = '.part.ask .question, .part.ask:not(:has(.question))', box = () => [...document.querySelectorAll(Q)].filter(e => !e.closest('[data-gone]')).at(-1), st = document.createElement('style'); let h0 = 0;
    const hold = h => { st.textContent = h ? `${Q}{box-sizing:border-box!important;min-height:${h}px!important}` : ''; };
    // what was not picked goes first, then the card closes
    during(k + 2.9, k + 3.24, q => { const b = box(); if (!b) return; const l = [...b.querySelectorAll('.choice')], own = [...b.querySelectorAll('*')].filter(e => /Something else/.test(e.textContent + (e.placeholder ?? '')) && !e.querySelector('.choice')); for (const e of new Set([...l.slice(1), ...own.filter(e => !own.some(o => o !== e && o.contains(e)))])) { e.style.transition = 'none'; e.style.opacity = (1 - q) ** 1.5; } });
    at(k + 3.1, () => { document.head.append(st); h0 = box()?.getBoundingClientRect().height ?? 0; hold(h0); });
    during(k + 3.4, k + 3.9, q => { hold(0); const h = box()?.getBoundingClientRect().height ?? 0, e = 1 - (1 - q) ** 3; if (q < 1) hold(h + (h0 - h) * (1 - q * q * (3 - 2 * q))); }); }
  window.__said = (id, sub, o) => { try { const b = JSON.parse(o.body); if (b.text) setTimeout(() => push(id, { from: 'user', text: b.text, x: { reply: b.reply } }), 700); } catch {} };

  /* it runs already, on everything */
  const l = T.live, shows = f => { for (const i of document.querySelectorAll('#preview iframe')) { const x = i.contentWindow; if (x?.st) { f(x.st); x.paint(); } } };
  at(k + 3, () => { localStorage.previewLook = JSON.stringify({ many: ['iPhone 17', 'iPad Air', 'Laptop'], size: 'full' }); });
  at(l - .1, () => { room(false, 1180); import('./panel.js').then(m => m.tab('preview')); });
  during(l, l + 7.5, q => shows(s => { s.t = q * 7.5; }));

  /* and you change it while it runs */
  const m = T.touch, ASK2 = 'pinker. like the last five minutes.';
  at(m - .1, () => shows(s => { s.sky = 'gold'; s.to = null; }));
  need(m + .45, () => document.querySelector('#preview iframe')); need(m + 1.25, () => document.querySelector('.pv-ask textarea')); at(m + .5, () => import('./preview.js').then(x => { document.querySelector('[data-do="pvPick"]')?.click(); })); at(m + .75, () => { const f = document.querySelector('#preview iframe'); f?.contentWindow.postMessage({ preview: { choose: '#sky' } }, '*'); });
  let pp = 0; during(m + 1.3, m + 2.3, q => { const t = document.querySelector('.pv-ask textarea'), n = Math.round(ASK2.length * q); if (t && n > pp) { pp = n; t.value = ASK2.slice(0, n); t.dispatchEvent(new Event('input', { bubbles: true })); } });
  at(m + 2.45, () => document.querySelector('.pv-ask')?.requestSubmit()); at(m + 2.75, () => shows(s => { s.to = 'rose'; s.k = 0; })); during(m + 2.75, m + 3.65, q => shows(s => { s.k = q; }));

  /* a line on the meter */
  const g = T.cap, cx = () => F.usage.codex.limits[0];
  at(g - .1, () => { document.querySelector('[data-do="pvPick"][aria-pressed="true"]')?.click(); import('./settings.js').then(m => m.openSettings('link')); });
  // the card is drawn anew with every step of the number: its fade-in must not start over each time
  need(g + .98, () => knob()); at(g + 1.0, () => document.head.append(Object.assign(document.createElement('style'), { textContent: '*:has([data-cap]), *:has(> [data-cap]) *, .limit, .limit * { animation: none !important; transition: none !important }' })));
  window.__cap = 100; const knob = () => document.querySelector('[data-cap="codex"][data-label="5 hours"]');
  during(g + 1.2, g + 2.3, q => { const e = q < .5 ? 4 * q ** 3 : 1 - (-2 * q + 2) ** 3 / 2, n = Math.round((100 - 40 * e) / 5) * 5, i = knob(); if (i && +i.value !== n) { i.value = n; i.dispatchEvent(new Event('input', { bubbles: true })); } });
  at(g + 2.4, () => knob()?.dispatchEvent(new Event('change', { bubbles: true })));
  [53, 54, 55, 56, 57, 58, 59].forEach((n, i) => at(g + 2.65 + i * .11, () => { cx().used = n; F.meter(); knob()?.dispatchEvent(new Event('change', { bubbles: true })); }));
  at(g + 3.45, () => { cx().used = 60; F.usage.codex.held = { label: '5 hours', resets: cx().resets }; F.meter(); knob()?.dispatchEvent(new Event('change', { bubbles: true })); });

  /* on ice */
  const i = T.ice; at(i - .1, () => { import('./settings.js').then(m => m.closeSettings()); localStorage['look:map'] = 'floor'; room(false, 992); import('./panel.js').then(m => m.tab('map')); }); at(i + .05, glide);
  at(i + .7, () => { const ice = { until: F.usage.codex.limits[0].resets, budget: 'Codex' }; seatIs(R.sun, 'codex', { state: 'idle' }); for (const id of [MAIN, R.sun]) thread(id, { seats: F.DB.get(id).seats.map(x => x.id === 'codex' ? { ...x, ice, muted: true } : x) }); emit(); });
  write(MAIN, 'claude', 'Codex is on ice until 23:04. Its file is still open.', i + 1.5, i + 2.4);
  write(MAIN, 'deepseek', '@Claude Mine. `hour.ts` has one line left to fix.', i + 3.0, i + 3.9, { to: ['claude'] });
  at(i + 4.1, () => job({ id: 'j5', state: 'doing', by: 's-deepseek', checker: null, landed: undefined }));

  /* everybody at once */
  const o = T.map; function emit() { return import('./map.js').then(m => m.drawMap?.()); }
  at(o - .05, () => { localStorage['look:map'] = 'weave'; idle(); emit(); });
  const said = (r, who, text, to, t) => at(t, () => push(r, { from: who, text, x: { to: [to] } }));
  said(R.sun, 'deepseek', '@Grok fixed. Try the poles again.', 'grok', o + .9); said(R.screen, 'gemini', '@Muse the sky can stay gold now.', 'muse', o + 1.5); said(R.places, 'qwen', '@Kimi Tromsø passes. So does Svalbard.', 'kimi', o + 2.1); said(R.widget, 'haiku', '@GLM no sunset, so no second wake.', 'glm', o + 2.7); said(R.sun, 'grok', '@DeepSeek both poles pass.', 'deepseek', o + 3.3); said(R.places, 'kimi', '@Qwen Kathmandu is right to the minute.', 'qwen', o + 3.9); said(R.screen, 'sonnet', '@Gemini shorter. “No sunset” says it.', 'gemini', o + 4.5);
  const land = (t, ...l) => l.forEach((id, i) => at(t + i * .5, () => job({ id, state: 'done', landed: F.iso() }))); land(o + 1.2, 'j9', 'j10', 'j11', 'j8', 'j5', 'j12', 'j7', 'j6');
})();
