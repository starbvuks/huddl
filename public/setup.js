// Connecting the AI tools: the first thing a new person sees, and a page in Settings later. Everything happens here; only the maker's own sign-in page opens in the browser.
import { S, api, esc, node, ui, logo as mark, menu, note } from './core.js';
import { keyed } from './keys.js';
import { LOGO, limits, resets, drawUsage, heldSays, budget } from './usage.js';
import { signOf } from './icons.js';
import { stateOf, stepsOf, saysNow, failedSays, full } from './accounts.js';
const btn = (id, act, text, cls = '') =>
    `<button class="btn ${cls}" data-act="${act}" data-id="${id}">${text}</button>`,
  spin = '<span class="spin"></span>';
const ASKS = {
  leave: t => [
    `Sign out of ${t.name}?`,
    `This signs ${t.name} out on this whole computer, your terminal too. Everyone who runs on it stops answering until you sign in again.`,
    'Sign out',
  ],
  change: t => [
    `Use another ${t.name} account?`,
    `${t.name} signs out on this whole computer first, then opens its sign-in page. Everyone who runs on it waits until you are done.`,
    'Continue',
  ],
  how: t => [`Sign out of ${t.name}`, t.leave, ''],
  drop: t => [
    `Take ${t.name} out of Huddl?`,
    `Everyone who runs on it stops answering until you add it again. ${t.name} itself stays on this computer, signed in as it is.`,
    'Take out',
  ],
};
// One provider, one card: what it is, how it stands, and the one button that does the next thing. The rest is behind the dots.
function cardOf(t, ask) {
  const w = t.way,
    u = S.usage?.[t.id],
    s = stateOf(t, u),
    stop = full(u),
    busy = s.id === 'busy',
    name = esc(t.name);
  let says = `${esc(t.gives)}${t.ready ? '' : `. ${esc(t.sub)}`}`,
    end = '',
    more = '';
  if (busy) {
    says = saysNow(w);
    end = w.step === 'signout' ? '' : btn(t.id, 'cancel', 'Cancel', 'plain');
    const road = stepsOf(w),
      stuck =
        (w.step === 'signin' && (w.url || says.startsWith('No page'))) ||
        (w.step === 'installing' && says.startsWith('Still')),
      typed = w.byCode && w.code; // the page does not come back here by itself, so the code is what counts
    more = `${road.length ? `<ol class="acwalk">${road.map(([n, is]) => `<li data-is="${is}"${is === 'now' ? ' aria-current="step"' : ''}><i>${is === 'done' ? ui.check : is === 'now' ? spin : ''}</i>${n}</li>`).join('')}</ol>` : ''}${w.code ? `<div class="passcode"><span class="grow">${typed ? 'Your code' : 'If the page asks for a code'}</span><b>${esc(w.code)}</b></div>` : ''}${w.paste ? `<form data-id="${t.id}"><input name="code" autocomplete="off" spellcheck="false" aria-label="Code from the page" placeholder="Got a code from the page? Paste it here"><button class="btn">Send</button></form>` : ''}${stuck ? `<div class="then">${w.url ? `<a class="btn${typed ? ' main' : ''}" href="${esc(w.url)}" target="_blank" rel="noopener noreferrer"${typed ? ` data-code="${esc(w.code)}"` : ''}>${typed ? 'Copy the code and open the page' : 'Open the page again'}</a>` : ''}${w.orCode ? btn(t.id, 'code', 'Use a code instead') : ''}${btn(t.id, 'window', 'Use a window instead', 'plain')}</div>` : ''}${typed ? `<p class="quiet">If the page says codes are turned off, turn on sign-in with a code in the security settings of ${esc(t.name === 'Codex' ? 'ChatGPT' : t.name)}, then try again.</p>` : ''}`;
  } else if (s.id === 'failed') {
    says = failedSays(w);
    end = btn(t.id, w.failed === 'signout' ? (w.change ? 'change' : 'leave') : 'connect', 'Try again', 'main');
    more = `<p class="why">${esc(w.why)}</p><div class="then">${w.failed === 'signout' ? '' : btn(t.id, 'window', 'Use a window instead')}${btn(t.id, 'cancel', 'Leave it', w.failed === 'signout' ? '' : 'plain')}</div>`;
  } else if (s.id === 'mute') {
    says = `You are signed in, but ${name} does not start for Huddl yet`;
    end = btn(t.id, 'update', `Update ${name}`, 'main');
    more = `<p class="why">${esc(t.mute)}</p><div class="then">${btn(t.id, 'check', 'Try again')}</div>`;
  } else if (t.ready) {
    says = u?.held
      ? esc(heldSays(u))
      : stop
        ? `${esc(stop.label)} is used up${stop.resets ? `, ${esc(resets(stop.resets))}` : ''}`
        : esc(u?.plan ?? t.gives);
    if (u?.limits.length) more = `<div class="two">${limits(u, t.id)}</div>`;
    else if (t.note) more = `<p class="quiet">${esc(t.note)}</p>`;
  } else end = btn(t.id, 'connect', t.installed ? 'Sign in' : 'Set up', 'main');
  if (ask && !busy) {
    const [head, text, go] = ASKS[ask](t);
    more = `<div class="sure" role="group" aria-label="${esc(head)}"><b>${esc(head)}</b><p>${esc(text)}</p><div class="then">${go ? btn(t.id, `do-${ask}`, go, 'main') : ''}${btn(t.id, 'keep', go ? 'Cancel' : 'Got it', go ? 'plain' : '')}</div></div>`;
    end = '';
  }
  return `<div class="ac-top"><span class="face">${LOGO[t.id] ? mark(LOGO[t.id]) : signOf(t)}</span><div class="grow"><div class="ac-name"><b>${name}</b><span class="stand ${s.id}">${s.says}</span></div><small>${says}</small></div>${end}${busy ? '' : `<button class="ib" data-act="more" data-id="${t.id}" aria-label="Options for ${name}" aria-haspopup="menu">${ui.ellipsis}</button>`}</div>${more ? `<div class="ac-more">${more}</div>` : ''}`;
}
/** Draws a card again without losing what was half typed, or where the keyboard was. */
function redraw(row, html) {
  const at = row.contains(document.activeElement) ? document.activeElement : null,
    codeField = () => row.querySelector('[name=code]'),
    typed = codeField()?.value;
  row.innerHTML = html;
  if (typed && codeField()) codeField().value = typed;
  if (!at) return;
  const same =
    at.name === 'code'
      ? codeField()
      : (row.querySelector(`[data-act="${at.dataset.act}"]`) ??
        row.querySelector('.sure .btn, .ac-top .btn, .ac-top .ib'));
  same?.focus({ focusVisible: false });
}
/** What is behind the dots of a tool. `tell` has the server do something, `ask` asks on the card whether they are sure. */
function moreOf(t, tell, ask) {
  const inWindow = (label, icon, more = {}, rest = {}) => ({
    label,
    icon: ui[icon],
    ...more,
    run: () => tell(t.id, 'window', rest),
  });
  const drop = t.agent
    ? [{ label: 'Take it out of Huddl', icon: ui['trash-2'], bad: true, run: () => ask(t.id, 'drop') }]
    : [];
  if (!t.ready)
    return [
      ...(t.own ? [] : [inWindow('Do it in a window', 'app-window', { sub: 'Shows everything the tool says' })]),
      ...drop,
    ];
  if (t.out === 'window')
    return [
      inWindow('Add a provider', 'plus'),
      inWindow('Sign out of a provider', 'log-out', { sub: 'You choose which in a window' }, { out: true }),
    ];
  const again = {
      label: 'Sign in again',
      sub: 'When it stopped answering',
      icon: ui['rotate-cw'],
      run: () => tell(t.id, 'again'),
    },
    change = { label: 'Use another account', icon: ui['arrow-left-right'], run: () => ask(t.id, 'change') },
    leave = { label: 'Sign out', icon: ui['log-out'], bad: true, run: () => ask(t.id, t.out ? 'leave' : 'how') };
  const update = {
    label: 'Get the newest version',
    icon: ui.download ?? ui['rotate-cw'],
    run: () => tell(t.id, 'update'),
  };
  return [
    again,
    ...(t.agent && !t.renewable ? [] : [update]),
    ...(t.out ? [change] : []),
    '-',
    ...(t.own && !t.leave ? [] : [leave]),
    ...drop,
  ];
}
/** How long until the next look: soon while somebody is signing in, and rarely once everything is in place. */
const pause = (list, ready) => (list.some(t => t.way && t.way.step !== 'failed') ? 1200 : ready ? 6000 : 2500);

/** The cards of the AI accounts. They follow what happens in the tools themselves for as long as `box` is on the page. */
export function connections(box, onChange = () => {}) {
  let list = [],
    wasReady = null,
    timer = 0,
    turn = 0,
    again = () => {}; // has the agents that can be added looked for again
  const drawn = new Map(),
    asks = {}, // the question a card is asking
    told = {}, // the last state that was read out
    going = new Set(), // who is signing in
    el = id => box.querySelector(`[data-t="${id}"]`);

  const check = () =>
    api('setup', { do: 'check' }).then(
      catalog => {
        S.catalog = catalog;
      },
      () => {},
    );
  // What is on this computer stands first, as it was when the page opened: a card never moves while somebody looks at it.
  const seat = () => {
    const all = box.querySelector('.accts');
    for (const c of [...all.children])
      if (!list.some(t => t.id === c.dataset.t)) {
        drawn.delete(c.dataset.t);
        c.remove();
      }
    for (const t of all.children.length ? list : [...list].sort((a, b) => b.installed - a.installed))
      if (!el(t.id))
        all.append(node(`<section class="acct" data-t="${esc(t.id)}" aria-label="${esc(t.name)}"></section>`));
  };
  const draw = () => {
    for (const t of list) {
      const html = cardOf(t, asks[t.id]);
      if (drawn.get(t.id) === html || el(t.id).querySelector('[data-cap]:active')) continue;
      drawn.set(t.id, html);
      redraw(el(t.id), html);
    }
  };
  /** Reads out what changed. Gives back whether somebody finished signing in. */
  const follow = () => {
    let done = false;
    for (const t of list) {
      const s = stateOf(t, S.usage?.[t.id]);
      if (told[t.id] && told[t.id] !== s.says) box.querySelector('.only-said').textContent = `${t.name}: ${s.says}`;
      told[t.id] = s.says;
      if (s.id === 'busy') going.add(t.id);
      else if (going.delete(t.id)) done = true;
      if (!t.ready && S.usage?.[t.id]) {
        delete S.usage[t.id];
        drawUsage();
      }
    }
    return done;
  };
  const look = async () => {
    clearTimeout(timer);
    if (!box.isConnected) return;
    const mine = ++turn,
      found = await api('setup').catch(() => null);
    if (!found) {
      timer = setTimeout(look, 4000);
      return;
    }
    if (mine !== turn) return;
    list = found;
    if (!drawn.size) {
      box.innerHTML = '<div class="accts"></div><span class="only-said" role="status"></span>';
      const more = node('<section class="keyed" aria-label="More agents"></section>');
      box.append(more);
      keyed(box);
      import('./agents.js').then(
        m => {
          again = m.others(more, async id => {
            await look();
            const card = el(id);
            card?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            card?.querySelector('.btn, .ib')?.focus({ focusVisible: false });
          });
        },
        () => more.remove(),
      );
    }
    seat();
    const done = follow();
    draw();
    const ready = list
      .filter(t => t.ready)
      .map(t => t.id)
      .join();
    // The list of models may be another one now. While nobody is ready it is asked for again every time.
    if (wasReady !== null && (done || !ready || ready !== wasReady)) check();
    wasReady = ready;
    onChange(list);
    timer = setTimeout(look, pause(list, ready));
  };
  const tell = async (id, what, more = {}) => {
    try {
      await api('setup', { do: what, id, ...more });
    } catch (e) {
      note(e.message);
    }
    look();
  };
  const ask = (id, what) => {
    asks[id] = what;
    draw();
    el(id).querySelector('.sure .btn')?.focus({ focusVisible: false });
  };

  box.innerHTML = `<div class="accts"><section class="acct"><div class="ac-top">${spin}<small>Looking at what is already here</small></div></section></div>`;
  box.onclick = e => {
    const page = e.target.closest('[data-code]');
    if (page) return void navigator.clipboard.writeText(page.dataset.code).catch(() => {}); // the link opens by itself
    const button = e.target.closest('[data-act]');
    if (!button) return;
    const { id, act } = button.dataset;
    if (!act) return;
    if (act === 'more')
      return menu(
        button,
        moreOf(
          list.find(t => t.id === id),
          tell,
          ask,
        ),
        { end: true },
      );
    if (act === 'keep') {
      delete asks[id];
      draw();
      return el(id).querySelector('[data-act=more]')?.focus({ focusVisible: false });
    }
    button.disabled = true;
    if (act.startsWith('do-')) {
      delete asks[id];
      if (act === 'do-drop')
        return void api('agents', { do: 'remove', id })
          .catch(e => note(e.message))
          .then(look)
          .then(() => again());
      return tell(id, act.slice(3));
    }
    if (act === 'check') return void check().then(look);
    tell(id, act).finally(() => {
      button.disabled = false;
    });
  };
  box.onsubmit = e => {
    e.preventDefault();
    const form = e.target;
    if (!form.code) return; // the forms further down are their own
    const code = form.code.value.trim();
    if (!code) return form.code.focus();
    form.code.value = '';
    tell(form.dataset.id, 'type', { code });
  };
  budget(box, draw);
  look();
  if (!S.usage)
    api('usage').then(
      usage => {
        S.usage = usage;
        drawUsage();
        draw();
      },
      () => {},
    );
}
export function welcome(done) {
  const el = node(
      `<div id="welcome"><div class="top drag"></div><div class="in-col"><span class="logo"></span><h1>Welcome to Huddl</h1><p>One room where several AIs hear you at the same moment, answer in their own words, and talk to each other. Connect the ones you have. One is enough to start.</p><div class="links"></div><div class="ends"><span class="grow"></span><button class="btn main" disabled>Start</button></div><small>You sign in with each maker directly. Huddl never sees a password, and everything you write is kept on this computer.</small></div></div>`,
    ),
    go = el.querySelector('.main');
  const icon = document.querySelector('link[rel=icon]').href;
  el.querySelector('.logo').innerHTML = `<img src="${icon}" alt="">`;
  document.body.append(el);
  connections(el.querySelector('.links'), list => {
    const n = list.filter(t => t.ready).length + (S.keys?.have.length ?? 0);
    if (!go.classList.contains('busy')) {
      go.disabled = !n;
      go.textContent = n > 1 ? `Start with ${n}` : 'Start';
    }
  });
  go.onclick = async () => {
    go.disabled = true;
    go.classList.add('busy');
    go.textContent = 'Getting everyone in';
    try {
      const t = await api('setup', { do: 'ready' });
      el.remove();
      done(t);
    } catch (x) {
      go.classList.remove('busy');
      go.disabled = false;
      go.textContent = 'Start';
      let p = el.querySelector('.wrong');
      if (!p) go.closest('.ends').before((p = node('<p class="wrong"></p>')));
      p.textContent = x.message;
    }
  };
}
