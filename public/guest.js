// Two people in one thread. On the user's side: inviting someone, the link, and a sign that they are there. On the guest's side: the same thread, with only what a guest can do.
import { drawMe } from './you.js';
import { S, $, esc, ui, node, api, note, ago, setHtml, meIs, manFace, group } from './core.js';
/* ---------- the guest's page ---------- */
// The server answers a guest nothing else than this. The page leaves the rest out, so there is never a button that does nothing.
const MAY =
    'goto unfold digest askLook react reactWith reply copy copyCode copyArt opened zoom tab panel stop more latest softly quiz quizAll quizSkip quizTurn report reportClose reportJump reportGoto reportSave reportCopy fileOpen fileTalk filesMore sheetWide sheetOpen sheetClose sheetPin sheetDone sheetTool sheetTalk mapSpan filesView pickItem unpick unpickAll boardMore boardView plus dropFile focus fold unfold pinList pinGo rcMore rcSpan rcAsk'.split(
      ' ',
    ),
  TABS = ['board', 'canvas', 'files', 'map', 'people', 'digest'];
export const may = what => !S.guest || MAY.includes(what),
  tabFor = name => (!S.guest || TABS.includes(name) ? name : 'board'),
  keyFor = k => !S.guest || ['stop', 'panel', '1', '2', '3', '6', '7', '8'].includes(String(k));
export function enter(guest) {
  S.guest = guest;
  if (document.body.classList.contains('guest')) return;
  document.body.classList.add('guest');
  const s = document.createElement('style');
  s.textContent = `.guest button[data-do]${MAY.map(k => `:not([data-do="${k}"])`).join('')} { display: none !important; } .guest #tabs [data-v]${TABS.map(t => `:not([data-v=${t}])`).join('')} { display: none; }`;
  document.head.append(s);
}
// The link was taken back, or the thread is gone.
export function gone() {
  if (document.querySelector('#over')) return;
  document.body.append(
    node(
      `<div id="over" role="alertdialog" aria-label="Not shared any more"><div class="empty">${ui['door-open']}<b>This thread is not shared with you any more</b><p>Ask ${esc(S.guest?.me ?? 'the person who invited you')} for a new link if you want to come back.</p></div></div>`,
    ),
  );
}

/* ---------- the user's side ---------- */
let state = null,
  of = null;
export const guestHere = () => of === S.cur?.id && !!state?.here;
export async function drawGuest(again) {
  const b = $('guestBtn'),
    g = S.cur?.guest,
    id = S.cur?.id;
  b.hidden = !g || S.side || !!S.cur.room;
  if (!g) {
    if (of === id) state = null;
    return;
  }
  if (S.guest) {
    b.hidden = false;
    b.disabled = true;
    b.removeAttribute('data-do');
    return setHtml(b, `${manFace('user', 'tiny')}<span class="cut">With ${esc(g.me)}</span>`);
  }
  if (b.hidden) return;
  if (again || of !== id) {
    const v = await api(`threads/${id}/guest`).catch(() => null);
    if (S.cur?.id !== id) return;
    state = v;
    of = id;
    document.dispatchEvent(new Event('guest'));
  }
  setHtml(
    b,
    `${manFace('guest', 'tiny')}<span class="cut">${esc(g.name)}</span><i class="${state?.here ? 'on' : ''}"></i>`,
  );
  b.dataset.tip = state?.here
    ? `${g.name} is here now`
    : state?.problem || !state?.link
      ? 'The link does not work right now'
      : state?.seen
        ? `${g.name} was here ${when(state.seen)}`
        : `${g.name} has not opened the link yet`;
}
// Turning something back on while somebody else can write here is a different thing than doing it alone.
export const sureWith = what =>
  new Promise(done => {
    const g = S.cur?.guest;
    if (!g) return done(true);
    const d = node(
      `<dialog class="plate" aria-label="Are you sure?"><h2>${esc(g.name)} can write here too</h2><p class="say">If you let them ${esc(what)}, ${esc(g.name)} can ask them to do it as well, and reads what comes out of it.</p><div class="ends"><span class="grow"></span><button class="btn" data-x>Leave it off</button><button class="btn main" data-y>Allow it here</button></div></dialog>`,
    );
    let yes = false;
    document.body.append(d);
    d.querySelector('[data-x]').onclick = () => d.close();
    d.querySelector('[data-y]').onclick = () => {
      yes = true;
      d.close();
    };
    d.onclick = e => {
      if (e.target === d) d.close();
    };
    d.onclose = () => {
      d.remove();
      done(yes);
    };
    d.showModal();
    d.querySelector('[data-x]').focus();
  });
const when = t => {
  const a = ago(t);
  return a === 'now' ? 'just now' : /^\d+[mhd]$/.test(a) ? `${a} ago` : a;
};
export const humans = () =>
  S.cur?.guest
    ? group(
        'People',
        ['user', 'guest']
          .map(
            by =>
              `<div class="person">${manFace(by, '')}<div class="grow"><b class="cut">${esc(meIs(by) ? 'You' : by === 'user' ? S.cur.guest.me : S.cur.guest.name)}</b><small class="cut">${by === 'user' ? (S.guest ? 'Runs this thread' : 'This is your thread') : S.guest ? 'Invited to this thread' : state?.here ? 'Here now' : state?.seen ? `Last here ${when(state.seen)}` : 'Has not opened the link yet'}</small></div>${by === 'guest' ? `<div class="quick"><button class="btn sm" data-do="invite">Manage</button></div>` : ''}</div>`,
          )
          .join(''),
      )
    : '';
export async function invite() {
  if (document.querySelector('#invite')) return;
  const id = S.cur.id,
    title = S.cur.title;
  let v;
  try {
    v = await api(`threads/${id}/guest`);
  } catch (e) {
    return note(e.message);
  }
  const d = node('<dialog id="invite" class="plate" aria-label="Share this thread"></dialog>');
  document.body.append(d);
  d.onclose = () => d.remove();
  d.onclick = e => {
    if (e.target === d) d.close();
  };
  const ask = async (b, p) => {
    if (b) b.disabled = true;
    try {
      v = await api(`threads/${id}/guest`, p);
      draw();
      drawGuest(true);
    } catch (e) {
      d.querySelector('.wrong').textContent = e.message;
      if (b) b.disabled = false;
    }
  };
  function draw() {
    const g = v.on,
      off = !v.reach ? 'Tailscale is off on this Mac. The link works again as soon as it is on.' : v.problem;
    d.innerHTML = g
      ? `<h2>${esc(v.name)} is in this thread</h2><p class="say">${v.here ? `<i class="on"></i>${esc(v.name)} is here now.` : v.seen ? `<i></i>Last here ${esc(when(v.seen))}.` : `<i></i>${esc(v.name)} has not opened the link yet.`}</p>
      ${v.link ? `<label>Private link</label><div class="copyline"><input class="field" readonly value="${esc(v.link)}" aria-label="Private link"><button class="btn main" data-x="copy">Copy</button></div><p class="fine">Whoever has this link can get in. ${esc(v.name)}'s computer has to be on your Tailscale, or have this Mac shared with it.</p>` : `<p class="bad">${esc(off || 'The link is not ready yet.')}</p>`}
      <p class="wrong" role="alert"></p><div class="ends"><button class="btn" data-x="renew">New link</button><button class="btn danger" data-x="end">Stop sharing</button><span class="grow"></span><button class="btn" data-x="close">Done</button></div>`
      : `<h2>Share this thread</h2><p class="say">Someone else opens "${esc(title)}" on their own computer and talks in it with you, live.</p>
      <form><label for="gname">Their name</label><input class="field" id="gname" maxlength="40" placeholder="Dad" autocomplete="off" required><label for="gme">What they see you as</label><input class="field" id="gme" maxlength="40" placeholder="Your name" autocomplete="off" required>
      <ul><li>${ui.eye}<span>They see everything in this thread, also what was said before today. Your other threads, rooms and private chats stay closed.</span></li><li>${ui['shield-check']}<span>While it is shared, reading your files and running things on this Mac are switched off here.</span></li><li>${ui.x}<span>You can stop it at any time, and the link stops working right away.</span></li></ul>
      ${v.reach ? '' : '<p class="bad">Tailscale is off on this Mac. Turn it on first: the link goes through it.</p>'}<p class="wrong" role="alert"></p><div class="ends"><span class="grow"></span><button type="button" class="btn" data-x="close">Cancel</button><button class="btn main"${v.reach ? '' : ' disabled'}>Make the link</button></div></form>`;
    const f = d.querySelector('form');
    if (f) {
      f.elements.gme.value = S.settings?.me?.name || (localStorage.myname ?? '');
      f.onsubmit = e => {
        e.preventDefault();
        const me = f.elements.gme.value.trim(),
          name = f.elements.gname.value.trim();
        if (!me || !name) return;
        if (!S.settings?.me?.name)
          api('me', { name: me }).then(
            v => {
              S.settings = { ...S.settings, me: v };
              drawMe();
            },
            () => {},
          );
        ask(f.querySelector('.main'), { do: 'invite', name, me });
      };
    }
    let sure = 0;
    for (const b of d.querySelectorAll('[data-x]'))
      b.onclick = () => {
        const x = b.dataset.x;
        if (x === 'close') return d.close();
        if (x === 'copy') {
          const i = d.querySelector('input');
          i.select();
          return navigator.clipboard.writeText(v.link).then(
            () => {
              b.textContent = 'Copied';
              setTimeout(() => {
                b.textContent = 'Copy';
              }, 1400);
            },
            () => {
              d.querySelector('.wrong').textContent = 'Could not copy. The link is selected, press ⌘C.';
            },
          );
        }
        if (sure !== x) {
          sure = x;
          b.textContent = x === 'end' ? `Yes, close it for ${v.name}` : 'Yes, stop the old link';
          return;
        }
        ask(b, { do: x });
      };
  }
  draw();
  d.showModal();
  (d.querySelector('#gname') ?? d.querySelector('.copyline .btn') ?? d.querySelector('[data-x=close]')).focus();
}

/* ---------- the other way round, in the Windows app: threads somebody shared with this person ---------- */
const door = globalThis.huddl?.shared;
let theirs = [];
const drawTheirs = () =>
  setHtml(
    $('shared'),
    `<button class="row" data-do="join">${ui.link}<span class="grow">Join a shared thread</span></button>${theirs.map(x => `<div class="row thread"><button class="hit" data-do="openShared" data-id="${esc(x.id)}">${ui.users}<span class="cut grow">${esc(x.title)}</span></button><button class="ib sm act" data-do="leaveShared" data-id="${esc(x.id)}" data-tip="Remove" aria-label="Remove ${esc(x.title)}">${ui.x}</button></div>`).join('')}`,
  );
const lookTheirs = async () => {
  theirs = await door.list();
  drawTheirs();
};
export const JOINS = door
  ? {
      openShared: b => door.open(b.dataset.id),
      leaveShared: async b => {
        theirs = await door.leave(b.dataset.id);
        drawTheirs();
        note('Removed. The link lets you back in.');
      },
      join: () => {
        const d = node('<dialog class="plate" aria-label="Join a shared thread"></dialog>');
        document.body.append(d);
        d.onclose = () => d.remove();
        d.onclick = e => {
          if (e.target === d) d.close();
        };
        d.innerHTML = `<h2>Join a shared thread</h2><p class="say">Paste the private link you were sent. The thread opens in a window of its own.</p><form><label for="jlink">Link</label><input class="field" id="jlink" autocomplete="off" spellcheck="false" placeholder="http://100.…/join/…" required><p class="fine">Tailscale has to be on here, and on the computer of whoever invited you.</p><p class="wrong" role="alert"></p><div class="ends"><span class="grow"></span><button type="button" class="btn" data-x="close">Cancel</button><button class="btn main">Join</button></div></form>`;
        const f = d.querySelector('form');
        d.querySelector('[data-x]').onclick = () => d.close();
        d.showModal();
        f.onsubmit = async e => {
          e.preventDefault();
          const got = await door.join(f.elements.jlink.value).catch(x => ({ error: x.message }));
          if (got.error) {
            d.querySelector('.wrong').textContent = got.error;
            return;
          }
          theirs = got.list;
          drawTheirs();
          d.close();
        };
      },
    }
  : {};
if (door) {
  lookTheirs();
  door.changed(lookTheirs);
}
