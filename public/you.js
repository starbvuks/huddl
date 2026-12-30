// Your own profile: what you are called, and a picture or a mark with a colour. It is kept on this computer; there is no account behind it.
import { S, $, api, askFile, esc, node, note, ui, show, shut, placePop, setHtml, manFace, youFace } from './core.js';
import { openSettings } from './settings.js';
import { tones, wireTones } from './hues.js';
const MARKS = [
    ['initials', 'Your initials'],
    ['person', 'Just a person'],
    ['sun', 'Sun'],
    ['moon', 'Moon'],
    ['star', 'Star'],
    ['zap', 'Bolt'],
    ['globe', 'Globe'],
    ['lightbulb', 'Light bulb'],
  ],
  EDGE = 256,
  VIEW = 176,
  me = () => S.settings?.me ?? {};
// Every place you are shown in changes at once.
export function drawMe() {
  for (const e of document.querySelectorAll('.face[data-me]'))
    if (!e.closest('.youbox')) e.replaceWith(node(manFace(S.guest ? 'guest' : 'user', e.dataset.me)));
  const b = $('meBtn');
  if (b) setHtml(b, `${manFace('user', 'tiny')}<span class="grow cut">${esc(me().name || 'Your profile')}</span>`);
}
const keep = async p => {
  try {
    const v = await api('me', p);
    S.settings = { ...S.settings, me: v };
    drawMe();
    return v;
  } catch (e) {
    note(e.message);
  }
};
async function send(blob) {
  const r = await fetch('/api/me/picture', {
    method: 'POST',
    headers: { 'content-type': 'application/x-room-file' },
    body: blob,
  });
  if (!r.ok) throw new Error((await r.text()) || 'That picture could not be saved.');
  S.settings = { ...S.settings, me: await r.json() };
  drawMe();
}

export function profile(box, { grown = () => {} } = {}) {
  box.classList.add('youbox');
  let typing = 0;
  const draw = () => {
    const m = me(),
      now = m.mark ?? (m.name ? 'initials' : 'person'),
      at = document.activeElement,
      key = box.contains(at)
        ? ['mark', 'tone', 'x'].map(k => at.dataset[k] !== undefined && `[data-${k}="${at.dataset[k]}"]`).find(Boolean)
        : null;
    box.innerHTML = `<div class="yo-top"><button class="yo-pic" data-x="choose" aria-label="Choose a picture">${youFace(m, 'huge')}<i>${ui.image}</i></button><div class="grow"><input class="field" maxlength="40" placeholder="Your name" autocomplete="off" spellcheck="false" aria-label="Your name" value="${esc(m.name ?? '')}"><small>The AIs call you this too.</small></div></div>
      <div class="yo-row"><button class="btn sm" data-x="choose">${m.image ? 'Another picture' : 'Choose a picture'}</button>${m.image ? '<button class="btn sm plain" data-x="none">Remove</button>' : '<small>or drop or paste one here</small>'}</div>
      <div class="yo-marks" role="group" aria-label="Mark">${MARKS.filter(([k]) => k !== 'initials' || m.name)
        .map(
          ([k, l]) =>
            `<button data-mark="${k}" aria-pressed="${!m.image && now === k}" aria-label="${l}" data-tip="${l}">${youFace({ ...m, image: undefined, mark: k }, '')}</button>`,
        )
        .join('')}</div>
      ${tones(m.color, { plain: true })}`;
    if (key) box.querySelector(key)?.focus({ focusVisible: false });
    grown();
  };
  const use = async file => {
    if (!file) return;
    let img;
    try {
      img = await createImageBitmap(file);
    } catch {
      return note('That picture could not be opened. Try a PNG or JPEG.');
    }
    crop(img);
  };
  // Drag it into place and zoom. What leaves this step is a small square, and the original stays where it was.
  function crop(img) {
    const base = VIEW / Math.min(img.width, img.height),
      p = { z: 1, x: 0, y: 0 };
    box.innerHTML = `<div class="yo-crop"><canvas width="${VIEW * 2}" height="${VIEW * 2}" tabindex="0" role="img" aria-label="Your picture. Arrow keys move it"></canvas><label>${ui.minus}<input type="range" min="1" max="4" step="0.01" value="1" aria-label="Zoom">${ui.plus}</label><small>Drag it into place</small></div><div class="ends"><button class="btn" data-x="back">Cancel</button><button class="btn main" data-x="use">Use it</button></div>`;
    const c = box.querySelector('canvas'),
      range = box.querySelector('input'),
      paint = (to, size) => {
        const g = to.getContext('2d'),
          k = size / VIEW,
          w = img.width * base * p.z,
          h = img.height * base * p.z,
          mx = (w - VIEW) / 2,
          my = (h - VIEW) / 2;
        p.x = Math.max(-mx, Math.min(mx, p.x));
        p.y = Math.max(-my, Math.min(my, p.y));
        g.imageSmoothingQuality = 'high';
        g.clearRect(0, 0, size, size);
        g.drawImage(img, ((VIEW - w) / 2 + p.x) * k, ((VIEW - h) / 2 + p.y) * k, w * k, h * k);
      },
      again = () => paint(c, VIEW * 2);
    const zoom = z => {
      const n = Math.max(1, Math.min(4, z));
      p.x *= n / p.z;
      p.y *= n / p.z;
      p.z = n;
      range.value = n;
      range.style.setProperty('--p', `${((n - 1) / 3) * 100}%`);
      again();
    };
    zoom(1);
    grown();
    c.focus({ focusVisible: false });
    range.oninput = () => zoom(+range.value);
    c.onwheel = e => {
      e.preventDefault();
      zoom(p.z * Math.exp(-e.deltaY / 300));
    };
    c.onpointerdown = e => {
      c.setPointerCapture(e.pointerId);
      let [x, y] = [e.clientX, e.clientY];
      c.onpointermove = m => {
        p.x += m.clientX - x;
        p.y += m.clientY - y;
        [x, y] = [m.clientX, m.clientY];
        again();
      };
      c.onpointerup = c.onpointercancel = () => {
        c.onpointermove = null;
      };
    };
    c.onkeydown = e => {
      const by = { ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, -6], ArrowDown: [0, 6] }[e.key];
      if (by) {
        e.preventDefault();
        p.x += by[0];
        p.y += by[1];
        again();
      }
    };
    box._use = async b => {
      b.disabled = true;
      const out = document.createElement('canvas');
      out.width = out.height = EDGE;
      paint(out, EDGE);
      try {
        await send(
          await new Promise((ok, bad) =>
            out.toBlob(x => (x ? ok(x) : bad(new Error('That picture could not be saved.'))), 'image/webp', 0.88),
          ),
        );
        draw();
      } catch (e) {
        note(e.message);
        b.disabled = false;
      }
    };
  }
  box.oninput = e => {
    if (e.target.type !== 'text' && e.target.type !== undefined && e.target.type === 'range') return;
    clearTimeout(typing);
    const name = e.target.value;
    typing = setTimeout(async () => {
      await keep({ name });
      if (box.isConnected && box.querySelector('.yo-top')) {
        const big = box.querySelector('.yo-pic .face'),
          marks = box.querySelector('.yo-marks');
        big?.replaceWith(node(youFace(me(), 'huge')));
        if (marks) {
          const i = box.querySelector('.yo-top input'),
            at = i.selectionStart,
            focused = document.activeElement === i;
          draw();
          const j = box.querySelector('.yo-top input');
          if (focused) {
            j.value = name;
            j.focus();
            j.setSelectionRange(at, at);
          }
        }
      }
    }, 350);
  };
  box.onkeydown = e => {
    if (e.key === 'Enter' && e.target.matches('.yo-top input')) e.target.blur();
  };
  box.onclick = async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const { x, mark } = b.dataset;
    if (x === 'choose') {
      return askFile(use, { accept: 'image/*' });
    }
    if (x === 'back') return draw();
    if (x === 'use') return box._use(b);
    if (x === 'none') await keep({ image: null });
    else if (mark) await keep({ mark, image: null });
    else return;
    draw();
  };
  wireTones(box, {
    seen: c => {
      for (const f of box.querySelectorAll('.face.you')) {
        f.style.setProperty('--c', c);
        f.classList.add('tint');
      }
    },
    chosen: async c => {
      await keep({ color: c ?? null });
      draw();
    },
  });
  box._file = use;
  draw();
}
// While your profile is open, a picture that is dropped or pasted is for it and not for the thread behind it.
const open = () => [...document.querySelectorAll('.youbox')].findLast(b => b.offsetParent),
  files = e => e.dataTransfer?.types.includes('Files');
for (const k of ['dragenter', 'dragover', 'dragleave', 'drop'])
  document.addEventListener(
    k,
    e => {
      const b = files(e) && open();
      if (!b) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      b.classList.toggle('dropon', k === 'dragenter' || k === 'dragover');
      if (k === 'drop')
        b._file([...e.dataTransfer.files].find(f => f.type.startsWith('image/')) ?? e.dataTransfer.files[0]);
    },
    true,
  );
document.addEventListener(
  'paste',
  e => {
    const b = open(),
      f = [...(e.clipboardData?.files ?? [])].find(f => f.type.startsWith('image/'));
    if (!b || !f) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    b._file(f);
  },
  true,
);

const ways = l => {
  const n = l.filter(t => t.ready).length;
  return n ? `${n} connected` : 'None connected';
};
export const YOU = {
  profile: b => {
    const p = show(
      b,
      `<div class="yo"><div></div><button class="row" data-go="link">${ui.link}<span class="grow">AI accounts</span><small></small>${ui['chevron-right']}</button></div>`,
      { up: b.closest('.foot') !== null, cls: 'youpop' },
    );
    if (!p) return;
    profile(p.querySelector('.yo > div'), { grown: () => p.isConnected && placePop(b.closest('.foot') !== null) });
    p.querySelector('[data-go]').onclick = () => {
      shut();
      openSettings('link');
    };
    api('setup').then(
      l => {
        const s = p.querySelector('.yo > .row small');
        if (s) s.textContent = ways(l);
      },
      () => {},
    );
  },
};
