// The board itself: something endless that is pushed about with two fingers, zoomed with a pinch, and draws only what is in sight.
import { calm, esc, node, setHtml, ui, ib } from './core.js';
import { columns, fitted, large, plan, sight, toward, zoomed } from './frames.js';
const ease = t => 1 - (1 - t) ** 4;
// src(s, small): the picture. label(s): what stands above it. pins(s): the comments on it. raw(s): what to show where there is no picture. act: { open, spot, move }.
export function wall({ src, label, pins, raw, act }) {
  const el = node(
      `<div class="cv" tabindex="0" role="group" aria-label="Canvas"><div class="cv-world"></div><div class="cv-over"></div><button type="button" class="cv-news" hidden></button><div class="cv-bar" role="toolbar" aria-label="Canvas tools"></div></div>`,
    ),
    [world, over, news, bar] = el.children;
  let v = { x: 0, y: 0, z: 0.5 },
    list = [],
    map = { at: new Map(), groups: [], all: null },
    frames = new Map(),
    heads = new Map(),
    touched = false,
    tool = 'look',
    // biome-ignore lint/correctness/noUnusedVariables: `||=` below reads it
    due = 0,
    fly = 0,
    rest = 0,
    fresh = null,
    W = 0,
    H = 0,
    key = '',
    kept = new Map(),
    aim = null,
    cols = 0,
    sharp = 0;
  const dots = () => devicePixelRatio || 1,
    byId = id => list.find(s => s.id === id);

  /* ---------- drawing ---------- */
  const soon = () => {
    due ||= requestAnimationFrame(() => {
      due = 0;
      paint();
    });
  };
  // While it moves the board is one sheet the screen pushes about; when it rests, letters and pictures are drawn sharp.
  // Letters keep their size on the screen, but not at every step on the way: with sixty of them that would draw the whole sheet anew each time.
  const moving = () => {
    el.classList.add('going');
    clearTimeout(rest);
    rest = setTimeout(() => {
      el.classList.remove('going');
      paint();
    }, 140);
  };
  function look(to, by = true) {
    cancelAnimationFrame(fly);
    v = to;
    if (by) touched = true;
    moving();
    soon();
  }
  function go(to, by = false) {
    cancelAnimationFrame(fly);
    if (by) touched = true;
    if (calm() || !W) {
      v = to;
      moving();
      return soon();
    }
    const a = v,
      t0 = performance.now(),
      step = t => {
        const k = ease(Math.min(1, (t - t0) / 340)),
          z = a.z * (to.z / a.z) ** k,
          m = to.z === a.z ? k : (1 / z - 1 / a.z) / (1 / to.z - 1 / a.z);
        v = { x: a.x + (to.x - a.x) * m, y: a.y + (to.y - a.y) * m, z };
        moving();
        paint();
        if (k < 1) fly = requestAnimationFrame(step);
      };
    fly = requestAnimationFrame(step);
  }
  function paint() {
    if (!W) return;
    world.style.transform = `translate3d(${-v.x * v.z}px,${-v.y * v.z}px,0) scale(${v.z})`;
    const going = el.classList.contains('going');
    if (sharp !== v.z && !(going && Math.abs(Math.log2(v.z / sharp)) < 0.3)) {
      sharp = v.z;
      el.style.setProperty('--z', v.z);
      el.style.setProperty('--i', 1 / v.z);
    }
    if (!going) el.style.setProperty('--j', 1 / v.z);
    const step = 26 * 2 ** Math.round(Math.log2(1 / v.z) - 1) * v.z;
    el.style.backgroundSize = `${step}px ${step}px`;
    el.style.backgroundPosition = `${-v.x * v.z}px ${-v.y * v.z}px`;
    el.classList.toggle('far', v.z < 0.17);
    const on = new Set(sight(map.at, v, W, H, 240));
    if (!going)
      for (const [id, f] of frames)
        if (!on.has(id) && !f.held && !f.contains(document.activeElement)) {
          f.remove();
          frames.delete(id);
        }
    for (const id of on) if (!going || !frames.has(id)) one(byId(id));
    setHtml(
      bar,
      `${ib('mouse-pointer', 'Look around', `data-cv="look" aria-pressed="${tool === 'look'}"`)}${ib('message-square-plus', 'Comment on a spot (C)', `data-cv="spot" aria-pressed="${tool === 'spot'}"`)}<i></i>${ib('minus', 'Further away', 'data-cv="out"')}<button type="button" class="num" data-cv="own" data-tip="Show it at half size">${Math.round(v.z * 50)}%</button>${ib('plus', 'Closer', 'data-cv="in"')}${ib('maximize', 'Show everything (1)', 'data-cv="all"')}`,
    );
    const s = fresh && byId(fresh),
      p = s && map.at.get(s.id),
      away = !!p && !sight(new Map([[s.id, p]]), v, W, H, -30).length;
    news.hidden = !away;
    if (away)
      setHtml(
        news,
        `${ui[p.y + p.h / 2 > v.y + H / v.z / 2 ? 'arrow-down' : 'arrow-up']}<span class="cut">${esc(s.title)} ${s.rev > 1 ? 'changed' : 'is new'}</span>`,
      );
    if (aim) spotAt();
  }
  function one(s) {
    const p = s && map.at.get(s.id);
    if (!p) return;
    let f = frames.get(s.id);
    if (!f) {
      f = node(
        `<div class="cv-frame" data-id="${s.id}" role="button" tabindex="0"><div class="cv-name"></div><div class="cv-pic"></div><div class="cv-pins"></div></div>`,
      );
      frames.set(s.id, f);
      world.append(f);
      f._new = true;
    }
    if (!f.held && f._at !== `${p.x} ${p.y} ${p.w} ${p.h}`) {
      f._at = `${p.x} ${p.y} ${p.w} ${p.h}`;
      f.style.cssText = `left:${p.x}px;top:${p.y}px;width:${p.w}px;--w:${p.w}`;
      f.children[1].style.height = `${p.h}px`;
      f.classList.toggle('put', !!p.put);
    }
    const l = label(s);
    f.setAttribute('aria-label', `${s.title}. ${l.says}`);
    f.classList.toggle('fresh', !!l.fresh);
    f.classList.toggle('slim', p.w * v.z < 130);
    f.classList.toggle('long', (s.h * p.w) / s.w > p.h + 6);
    setHtml(f.children[0], l.html);
    const all = (s.h * p.w) / s.w;
    setHtml(f.children[2], v.z * p.w > 150 ? pins(s, all / p.h) : '');
    picture(f, s, p);
  }
  // The small picture first, the large one once it is needed. A new version comes up over the old one, so nothing blinks.
  function picture(f, s, p) {
    const box = f.children[1],
      big = large(p.w * v.z, dots()) || (box._rev === s.rev && box._big),
      want = `${s.rev}${big ? '' : ' s'}`;
    if (box._want === want || (el.classList.contains('going') && box._rev === s.rev)) return;
    if (box._raw === s.rev) return;
    box._want = want;
    const img = new Image(),
      was = box.querySelector('img:last-of-type');
    img.alt = '';
    img.draggable = false;
    img.decoding = 'async';
    img.src = src(s, !big);
    img.decode().then(
      () => {
        if (box._want !== want) return;
        const news = was && box._rev !== s.rev && !calm();
        box._rev = s.rev;
        box._big = big;
        box.querySelector('iframe')?.remove();
        box.append(img);
        if (news) {
          img
            .animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' })
            .finished.catch(() => {})
            .then(() => {
              for (const i of [...box.querySelectorAll('img')]) if (i !== img) i.remove();
            });
        } else for (const i of [...box.querySelectorAll('img')]) if (i !== img) i.remove();
      },
      () => {
        if (box._want !== want) return;
        box._raw = s.rev;
        const r = raw(s);
        if (r) {
          box.replaceChildren(node(r));
          box.firstElementChild.style.transform = `scale(${p.w / s.w})`;
        } else box.classList.add('none');
      },
    );
  }
  function draw(sheets, { newest = null, id = '' } = {}) {
    if (id !== key) {
      if (key) kept.set(key, touched ? v : null);
      key = id;
      cols = 0;
      const had = kept.get(id);
      touched = !!had;
      if (had) v = had;
      for (const f of frames.values()) f.remove();
      frames.clear();
      shut();
    }
    const first = !list.length || !cols;
    list = sheets;
    fresh = newest;
    map = plan(list, (cols = columns(list, W, H, first ? 0 : cols)));
    for (const [id, f] of frames)
      if (!map.at.has(id)) {
        f.remove();
        frames.delete(id);
      }
    titles();
    if (!touched && W) {
      const to = start();
      if (first) {
        v = to;
        paint();
      } else go(to);
    } else paint();
  }
  function titles() {
    const seen = new Set();
    for (const g of map.groups) {
      if (!g.title && map.groups.length < 2) continue;
      seen.add(g.id);
      let h = heads.get(g.id);
      if (!h) {
        h = node('<button type="button" class="cv-group"></button>');
        h.dataset.group = g.id;
        heads.set(g.id, h);
        world.prepend(h);
      }
      h.style.cssText = `left:${g.x}px;top:${g.head}px;--w:${g.w + 110}`;
      setHtml(h, `<span class="cut">${esc(g.title || 'Everything else')}</span><small>${g.n}</small>`);
    }
    for (const [id, h] of heads)
      if (!seen.has(id)) {
        h.remove();
        heads.delete(id);
      }
  }
  // A narrow panel starts at the piece of work that is new; with room, everything is in view.
  function start() {
    if (W >= 620) return fitted(map.all, W, H - 40, 44);
    const s = fresh && byId(fresh),
      g = (s && map.groups.find(g => g.id === (s.of?.id ?? ''))) || map.groups[0];
    if (!g) return v;
    const f = fitted({ ...g, w: Math.max(g.w, 640), h: 1 }, W, H, 18);
    return { ...f, y: g.head - 66 / f.z };
  }

  /* ---------- fingers, mouse, keys ---------- */
  const at = e => {
      const r = el.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    },
    middle = () => [W / 2, H / 2];
  el.addEventListener(
    'wheel',
    e => {
      if (e.target.closest('.draft')) return;
      e.preventDefault();
      const k = e.deltaMode ? 16 : 1;
      if (e.ctrlKey || e.metaKey)
        return look(zoomed(v, v.z * Math.exp(-Math.max(-50, Math.min(50, e.deltaY * k)) * 0.0105), ...at(e)));
      const [dx, dy] = e.shiftKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY];
      look({ ...v, x: v.x + (dx * k) / v.z, y: v.y + (dy * k) / v.z });
    },
    { passive: false },
  );
  let pinch = 1;
  el.addEventListener('gesturestart', e => {
    e.preventDefault();
    pinch = v.z;
  });
  el.addEventListener('gesturechange', e => {
    e.preventDefault();
    look(zoomed(v, pinch * e.scale, ...at(e)));
  });
  el.addEventListener('gestureend', e => e.preventDefault());
  let hold = null,
    space = false;
  el.addEventListener('pointerdown', e => {
    if (e.target.closest('.cv-bar,.cv-news,.draft,.cv-pin') || e.button > 1) return;
    const f = e.target.closest('.cv-frame'),
      pan = e.button === 1 || space || !f;
    hold = {
      x: e.clientX,
      y: e.clientY,
      v,
      f: pan ? null : f,
      p: f && map.at.get(f.dataset.id),
      moved: false,
      id: e.pointerId,
    };
    if (e.button === 1) e.preventDefault();
    cancelAnimationFrame(fly);
  });
  el.addEventListener('pointermove', e => {
    if (!hold || hold.id !== e.pointerId) return;
    const dx = e.clientX - hold.x,
      dy = e.clientY - hold.y;
    if (!hold.moved) {
      if (Math.hypot(dx, dy) < 4) return;
      hold.moved = true;
      el.setPointerCapture(e.pointerId);
      if (hold.f && tool === 'spot') hold.f = null;
      if (hold.f) {
        hold.f.held = true;
        hold.f.classList.add('held');
      } else el.classList.add('pan');
    }
    if (hold.f) {
      const x = hold.p.x + dx / v.z,
        y = hold.p.y + dy / v.z;
      hold.to = { x, y };
      hold.f.style.left = `${x}px`;
      hold.f.style.top = `${y}px`;
    } else look({ ...hold.v, x: hold.v.x - dx / v.z, y: hold.v.y - dy / v.z });
  });
  const done = e => {
    const h = hold;
    if (!h || h.id !== e.pointerId) return;
    hold = null;
    el.classList.remove('pan');
    if (h.f && h.moved) {
      h.f.held = false;
      h.f.classList.remove('held');
      if (e.type === 'pointerup' && h.to) {
        touched = true;
        const s = byId(h.f.dataset.id);
        map.at.set(s.id, { ...h.p, ...h.to, put: true });
        act.move(s.id, (s.x ?? 0) + h.to.x - h.p.x, (s.y ?? 0) + h.to.y - h.p.y);
      }
      h.f._at = '';
      paint();
    }
    if (h.moved) {
      const stop = e => {
        e.stopPropagation();
        e.preventDefault();
      };
      addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', stop, { capture: true }));
    }
  };
  el.addEventListener('pointerup', done);
  el.addEventListener('pointercancel', done);
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-cv]');
    if (b) return void does(b.dataset.cv);
    if (e.target.closest('.cv-news')) return near(fresh);
    const pin = e.target.closest('.cv-pin'),
      f = e.target.closest('.cv-frame'),
      g = e.target.closest('.cv-group');
    if (e.target.closest('.draft')) return;
    if (pin) return act.open(f.dataset.id, pin.dataset.c);
    if (g) {
      const x = map.groups.find(x => x.id === g.dataset.group);
      return x && go(fitted(x, W, H - 40, 44), true);
    }
    if (!f) return shut();
    if (tool !== 'spot') return act.open(f.dataset.id);
    const s = byId(f.dataset.id),
      r = f.children[1].getBoundingClientRect(),
      long = (s.h * r.width) / s.w;
    ask(s.id, (100 * (e.clientX - r.left)) / r.width, 100 * Math.min(1, (e.clientY - r.top) / long));
  });
  function does(k) {
    if (k === 'look' || k === 'spot') {
      tool = tool === k ? 'look' : k;
      el.dataset.tool = tool;
      if (tool === 'look') shut();
      return paint();
    }
    if (k === 'all') return go(fitted(map.all, W, H - 40, 44), true);
    if (k === 'own') return go(zoomed(v, 1, ...middle()), true);
    go(zoomed(v, v.z * (k === 'in' ? 1.35 : 1 / 1.35), ...middle()), true);
  }
  // Brings one into view without changing more than it has to.
  function near(id) {
    const p = map.at.get(id);
    if (!p) return;
    const z = p.w * v.z < 120 || p.w * v.z > W ? fitted(p, W, H - 60, 40).z : v.z;
    go(
      { x: p.x + p.w / 2 - W / z / 2, y: p.h * z > H - 80 ? p.y - 60 / z : p.y + p.h / 2 - (H - 40) / z / 2, z },
      true,
    );
  }
  el.addEventListener('keydown', e => {
    if (e.target.closest('textarea,input')) return;
    const f = e.target.closest('.cv-frame'),
      on = e.metaKey || e.ctrlKey,
      dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (e.altKey) return;
    let hit = true;
    if (dir && f && !on) {
      const id = toward(map.at, f.dataset.id, ...dir);
      if (id) {
        one(byId(id));
        frames.get(id).focus({ preventScroll: true });
        near(id);
      }
    } else if (dir && !on) look({ ...v, x: v.x + (dir[0] * 90) / v.z, y: v.y + (dir[1] * 90) / v.z });
    else if (['+', '='].includes(e.key)) does('in');
    else if (e.key === '-') does('out');
    else if (e.key === '0') does('own');
    else if (e.key === '1' && !on) does('all');
    else if (e.key === '2' && f && !on) go(fitted(map.at.get(f.dataset.id), W, H - 60, 40), true);
    else if (e.key.toLowerCase() === 'c' && !on) does('spot');
    else if (e.key === ' ' && !f) {
      space = true;
      el.classList.add('grab');
    } else if (['Enter', ' '].includes(e.key) && f && e.target === f) act.open(f.dataset.id);
    else if (e.key === 'Escape' && (aim || tool === 'spot')) {
      shut();
      tool = 'look';
      el.dataset.tool = tool;
      paint();
    } else hit = false;
    if (hit) {
      e.preventDefault();
      e.stopPropagation();
    }
  });
  // The keys work once the pointer is on the board, unless someone is typing elsewhere.
  el.addEventListener('pointerenter', () => {
    if (document.activeElement === document.body) el.focus({ preventScroll: true });
  });
  addEventListener('keyup', e => {
    if (e.key === ' ') {
      space = false;
      el.classList.remove('grab');
    }
  });
  // Anything focused by Tab is brought into sight, like everywhere else.
  el.addEventListener('focusin', e => {
    el.scrollTo(0, 0);
    const f = e.target.closest?.('.cv-frame');
    if (
      f?.matches(':focus-visible') &&
      !sight(new Map([[f.dataset.id, map.at.get(f.dataset.id) ?? { x: 0, y: 0, w: 0, h: 0 }]]), v, W, H, -10).length
    )
      near(f.dataset.id);
  });

  /* ---------- a comment on a spot ---------- */
  function shut() {
    aim = null;
    over.replaceChildren();
  }
  function spotAt() {
    const p = map.at.get(aim.id),
      s = byId(aim.id),
      d = over.firstElementChild;
    if (!p || !s || !d) return shut();
    const x = (p.x + (aim.x / 100) * p.w - v.x) * v.z,
      y = (p.y + ((aim.y / 100) * s.h * p.w) / s.w - v.y) * v.z;
    d.style.left = `${x}px`;
    d.style.top = `${y}px`;
    const c = d.lastElementChild,
      w = c.offsetWidth,
      l = x + 20 + w < W - 8 ? 20 : x - 20 - w > 8 ? -20 - w : Math.max(8, Math.min(W - w - 8, x - w / 2)) - x,
      h = c.offsetHeight,
      side = l === 20 || l === -20 - w;
    c.style.left = `${l}px`;
    c.style.top = `${side ? Math.max(8, Math.min(H - h - 8, y - 16)) - y : y + 22 + h < H ? 22 : -h - 22}px`;
  }
  function ask(id, x, y) {
    shut();
    const f = node(
        '<form class="draft"><i></i><div><textarea rows="2" maxlength="1200" placeholder="What should change here?" aria-label="Your comment"></textarea><div class="ends"><span class="grow"></span><button type="button" class="btn sm" data-x>Cancel</button><button class="btn main sm">Comment</button></div></div></form>',
      ),
      t = f.querySelector('textarea');
    aim = { id, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
    over.append(f);
    spotAt();
    t.focus({ preventScroll: true });
    f.querySelector('[data-x]').onclick = shut;
    f.onsubmit = async e => {
      e.preventDefault();
      const a = aim;
      if (a && (await act.spot(a.id, t.value, a))) {
        tool = 'spot';
        does('spot');
      }
    };
    t.onkeydown = e => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        shut();
        el.focus();
      } else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        f.requestSubmit();
      }
    };
  }

  new ResizeObserver(() => {
    const w = el.clientWidth,
      h = el.clientHeight;
    if (w === W && h === H) return;
    const cx = v.x + W / v.z / 2,
      cy = v.y + H / v.z / 2,
      was = W;
    W = w;
    H = h;
    if (!W) return;
    cancelAnimationFrame(fly);
    const n = columns(list, W, H, was < 700 ? 0 : cols);
    if (n !== cols) {
      map = plan(list, (cols = n));
      touched = false;
    }
    titles();
    if (touched && was) v = { ...v, x: cx - W / v.z / 2, y: cy - H / v.z / 2 };
    else if (!touched && list.length) v = start();
    paint();
  }).observe(el);
  return {
    el,
    draw,
    near,
    zoom: n => (n === 0 ? does('all') : does(n > 0 ? 'in' : 'out')),
    get tool() {
      return tool;
    },
  };
}
