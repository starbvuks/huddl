// Comments on a picture, wherever that picture is shown. The layer they lie on is exactly as large as the picture, so a comment is on the same spot in every window and at every size.
import { colorOf, esc, node, person, setHtml } from './core.js';
import { placeOf } from './place.js';

const OWN = ['user', 'guest'];
export const tint = n => (OWN.includes(n.by) ? 'var(--solid)' : colorOf(person(n.by)?.id));

// on: the element around the picture and nothing else. sheet, rev: what is shown there. send(text, at): true once it is kept. pick(note, pin): somebody wants to read one. ready(): false while a click means something else. within: what the box to write in has to stay inside of.
export function marks({ on, sheet, rev, send, pick, ready = () => true, within = on }) {
  const el = node('<div class="glass"><div class="mk-pins"></div></div>');
  let draft = null;
  on.append(el);
  const me = { el, draw, drop, place, writing: () => !!draft };

  function draw() {
    const s = sheet();
    setHtml(
      el.firstElementChild,
      (s?.notes ?? [])
        .filter(n => !n.done)
        .map((n, i) => {
          const at = placeOf(n, s, rev());
          return at
            ? `<button class="pinned${n.then ? ' met' : ''}" data-c="${n.id}" style="left:${at.x}%;top:${at.y}%;--c:${tint(n)}" aria-label="Comment ${i + 1}" data-tip="${esc(n.text.slice(0, 160))}">${i + 1}</button>`
            : '';
        })
        .join(''),
    );
  }
  // Puts away what is being written. False when there was nothing.
  function drop() {
    if (!draft) return false;
    draft.remove();
    draft = null;
    return true;
  }
  // The box stands beside the spot, on the side with room for it, and never outside what can be seen.
  function place() {
    if (!draft) return;
    const box = draft.lastElementChild,
      b = within.getBoundingClientRect(),
      p = draft.getBoundingClientRect(),
      [w, h] = [box.offsetWidth, box.offsetHeight],
      [right, left] = [p.left + 32, p.left - 12 - w],
      x = right + w < b.right - 8 ? right : left > b.left + 8 ? left : b.left + (b.width - w) / 2,
      beside = x === right || x === left,
      y = beside ? p.top - 26 : p.top + 14 + h < b.bottom - 8 ? p.top + 14 : p.top - 38 - h;
    box.style.left = `${Math.max(b.left + 8, x) - p.left}px`;
    box.style.top = `${Math.max(b.top + 8, Math.min(b.bottom - h - 8, y)) - p.top}px`;
  }
  function write(at) {
    drop();
    draft = node(
      `<form class="draft" style="left:${at.x}%;top:${at.y}%"><i></i><div><textarea rows="2" maxlength="1200" placeholder="What should change here?" aria-label="Your comment"></textarea><div class="ends"><span class="grow"></span><button type="button" class="btn sm" data-x>Cancel</button><button class="btn main sm">Comment</button></div></div></form>`,
    );
    const f = draft,
      t = f.querySelector('textarea');
    el.append(f);
    place();
    t.focus({ preventScroll: true });
    f.querySelector('[data-x]').onclick = drop;
    f.onsubmit = async e => {
      e.preventDefault();
      if (f.inert || t.value.trim().length < 2) return;
      f.inert = true;
      const ok = await send(t.value.trim(), at);
      f.inert = false;
      if (!ok) return t.focus({ preventScroll: true });
      if (draft === f) drop();
      draw();
    };
    t.onkeydown = e => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        f.requestSubmit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        drop();
      }
    };
  }
  el.addEventListener('click', e => {
    const pin = e.target.closest('.pinned');
    if (pin) {
      e.stopPropagation();
      return pick?.(
        sheet()?.notes.find(n => n.id === pin.dataset.c),
        pin,
      );
    }
    if (e.target !== el || !ready()) return;
    if (draft?.querySelector('textarea').value.trim())
      return draft.querySelector('textarea').focus({ preventScroll: true });
    const r = el.getBoundingClientRect(),
      share = (v, from, size) => Math.round((1000 * Math.min(size, Math.max(0, v - from))) / size) / 10;
    write({ x: share(e.clientX, r.left, r.width), y: share(e.clientY, r.top, r.height) });
  });
  new ResizeObserver(place).observe(el);
  draw();
  return me;
}

// The same marks drawn into a copy of the picture, for a chat that has no canvas.
export async function marked(img, notes) {
  const k = Math.min(1, 1600 / img.naturalWidth),
    c = document.createElement('canvas'),
    g = c.getContext('2d');
  c.width = Math.round(img.naturalWidth * k);
  c.height = Math.round(img.naturalHeight * k);
  g.drawImage(img, 0, 0, c.width, c.height);
  const r = Math.max(12, c.width / 70);
  g.font = `600 ${r * 1.1}px system-ui`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  notes.forEach((n, i) => {
    const [x, y] = [(n.x / 100) * c.width, (n.y / 100) * c.height];
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fillStyle = '#ff2d78';
    g.fill();
    g.lineWidth = r / 6;
    g.strokeStyle = '#fff';
    g.stroke();
    g.fillStyle = '#fff';
    g.fillText(i + 1, x, y);
  });
  return new Promise(ok => c.toBlob(ok, 'image/png'));
}
