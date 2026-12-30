// One live screen: reads the moving picture of a device from Huddl, draws it, and sends back what the hand and the keys do on it. What stands around it is in device.js. It costs nothing once it is closed, and it closes itself while the window is hidden.
import { api, note } from './core.js';
import { cutter, usageOf } from './wire.js';

const JPEG = 4,
  WORDS = 9;
const hex = n => n.toString(16).padStart(2, '0'),
  codec = (a, b, c) => `avc1.${hex(a)}${hex(b)}${hex(c)}`;

export class Screen {
  /** on(what): everything Huddl says in between the pictures. */
  constructor({ id, android = false, canvas, on }) {
    Object.assign(this, { id, android, canvas, on });
    this.key = crypto.randomUUID();
    this.pen = canvas.getContext('2d', { alpha: false });
    this.turn = 'portrait';
    this.size = null;
    this.frames = 0;
    this.queue = [];
    this.seen = () => (document.hidden ? this.rest() : this.open());
    document.addEventListener('visibilitychange', this.seen);
  }
  open() {
    if (this.line || this.closed || document.hidden) return;
    const line = new AbortController(),
      jpeg = typeof VideoDecoder === 'undefined' ? '&jpeg=1' : '';
    this.line = line;
    (async () => {
      const r = await fetch(`/api/devices/live?id=${encodeURIComponent(this.id)}&view=${this.key}${jpeg}`, {
        signal: line.signal,
      });
      if (!r.ok) throw new Error(await r.text());
      const read = r.body.getReader(),
        eat = cutter((kind, b) => this.piece(kind, b));
      for (;;) {
        const { done, value } = await read.read();
        if (done) break;
        eat(value);
      }
      throw new Error('');
    })().catch(e => {
      if (line.signal.aborted) return;
      this.line = null;
      this.on({ cut: e.message });
    });
  }
  rest() {
    this.line?.abort();
    this.line = null;
    this.drop();
  }
  close() {
    this.closed = true;
    document.removeEventListener('visibilitychange', this.seen);
    this.rest();
  }

  /* ---------- the picture ---------- */
  piece(kind, b) {
    if (kind === WORDS) return this.said(JSON.parse(new TextDecoder().decode(b)));
    if (kind === JPEG) {
      if (this.decoder?.state === 'configured' && this.frames) return;
      return void createImageBitmap(new Blob([b], { type: 'image/jpeg' })).then(
        i => this.draw(i),
        () => {},
      );
    }
    if (kind === 1) return this.begin({ codec: codec(b[1], b[2], b[3]), description: b.slice() });
    if (kind === 5) {
      // It carries what it needs to be read in itself.
      const at = b[2] === 1 ? 4 : 5,
        is = codec(b[at], b[at + 1], b[at + 2]);
      if (this.is !== is) this.begin({ codec: is });
      this.is = is;
    }
    const whole = kind === 2 || kind === 5;
    if (this.decoder?.state !== 'configured' || (!this.going && !whole)) return;
    this.going = true;
    this.decoder.decode(
      new EncodedVideoChunk({
        type: whole ? 'key' : 'delta',
        timestamp: Math.round(performance.now() * 1000),
        data: b,
      }),
    );
  }
  begin(how) {
    this.drop();
    this.decoder = new VideoDecoder({
      output: f => this.draw(f),
      error: () => {
        // It cannot be read on from here. It starts again with a whole picture.
        this.rest();
        setTimeout(() => this.open(), 500);
      },
    });
    this.decoder.configure({ ...how, optimizeForLatency: true });
  }
  drop() {
    if (this.decoder && this.decoder.state !== 'closed') this.decoder.close();
    this.decoder = null;
    this.going = false;
    this.is = '';
  }
  get flat() {
    return this.turn.startsWith('landscape');
  }
  /** As somebody holding it sees it, whichever way it is held. */
  draw(f) {
    const c = this.canvas,
      g = this.pen,
      w = f.displayWidth ?? f.width,
      h = f.displayHeight ?? f.height,
      side = this.flat && w < h,
      [W, H] = side ? [h, w] : [w, h];
    if (this.w !== W || this.h !== H) {
      Object.assign(this, { w: W, h: H });
      this.on({ shape: { w: W, h: H } });
    }
    const wide = Math.min(W, Math.max(1, Math.round(c.clientWidth * devicePixelRatio) || W)),
      tall = Math.round((wide * H) / W);
    if (c.width !== wide || c.height !== tall) Object.assign(c, { width: wide, height: tall });
    g.setTransform(wide / W, 0, 0, tall / H, 0, 0);
    if (side || this.turn === 'portrait_upside_down') {
      g.translate(W / 2, H / 2);
      g.rotate({ landscape_left: Math.PI / 2, landscape_right: -Math.PI / 2 }[this.turn] ?? Math.PI);
      g.translate(-w / 2, -h / 2);
    }
    g.imageSmoothingQuality = 'high';
    g.drawImage(f, 0, 0, w, h);
    f.close?.();
    if (!this.frames++) this.on({ first: true });
  }
  said(d) {
    if (d.screen?.turn) this.turn = d.screen.turn;
    this.on(d);
  }

  /* ---------- the hand ---------- */
  /** Several in a row go together, one parcel after the other: a finger that moves fast never waits in a line. */
  put(e) {
    const last = this.queue.at(-1);
    if (e.type === 'move' && last?.type === 'move') this.queue[this.queue.length - 1] = e;
    else if (e.type === 'scroll' && last?.type === 'scroll')
      Object.assign(last, { dx: last.dx + e.dx, dy: last.dy + e.dy });
    else this.queue.push(e);
    this.flush();
  }
  async flush() {
    if (this.sending) return;
    this.sending = true;
    try {
      while (this.queue.length) await api('devices', { id: this.id, do: 'input', list: this.queue.splice(0, 100) });
    } catch (e) {
      this.queue.length = 0;
      note(e.message);
    } finally {
      this.sending = false;
    }
  }
  /** Fingers and wheel on `el`, which lies exactly over the picture, and keys in `keys`, a field nobody sees: only a field is given what is pasted. ready(): whether they are meant for the device. */
  listen(el, keys, ready) {
    const at = e => {
      const r = el.getBoundingClientRect(),
        k = (v, from, size) => Math.min(1, Math.max(0, (v - from) / size));
      return { x: k(e.clientX, r.left, r.width), y: k(e.clientY, r.top, r.height) };
    };
    let down = null;
    el.addEventListener('mousedown', e => ready() && e.preventDefault()); // the field keeps the keys
    // With Option held there are two fingers, one across from the other, as in Apple's own simulator.
    const two = (p, e) =>
      down.two ? { ...p, x2: 1 - p.x, y2: 1 - p.y } : { ...p, ...(e.edge ? { edge: e.edge } : {}) };
    el.addEventListener('pointerdown', e => {
      if (!ready() || e.button) return;
      keys.focus({ preventScroll: true });
      el.setPointerCapture(e.pointerId);
      const p = at(e);
      down = { two: e.altKey, edge: p.y > 0.95 && !this.android ? 3 : 0 };
      this.put({ type: 'begin', ...two(p, down) });
    });
    el.addEventListener('pointermove', e => {
      if (down) this.put({ type: 'move', ...two(at(e), down) });
    });
    const up = e => {
      if (!down) return;
      this.put({ type: 'end', ...two(at(e), down) });
      down = null;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener(
      'wheel',
      e => {
        if (!ready()) return;
        e.preventDefault();
        const r = el.getBoundingClientRect(),
          line = e.deltaMode ? 16 : 1;
        this.put({ type: 'scroll', ...at(e), dx: (e.deltaX * line) / r.width, dy: (e.deltaY * line) / r.height });
      },
      { passive: false },
    );
    const held = new Set(),
      key = e => {
        if (!ready() || e.isComposing) return;
        if ((e.metaKey || e.ctrlKey) && !/^(Shift|Alt)/.test(e.code)) return; // those are for Huddl, and for pasting
        const down = e.type === 'keydown';
        if (this.android && e.key.length === 1) {
          e.preventDefault();
          e.stopPropagation();
          if (down) this.put({ text: e.key });
          return;
        }
        const usage = usageOf(e.code);
        if (!usage || (e.repeat && usage >= 224)) return;
        e.preventDefault();
        e.stopPropagation();
        if (down) held.add(usage);
        else held.delete(usage);
        this.put({ type: down ? 'down' : 'up', usage });
      };
    keys.addEventListener('keydown', key);
    keys.addEventListener('keyup', key);
    // What is put together out of several keys, like an accent, arrives as text.
    keys.addEventListener('input', e => {
      if (e.isComposing) return;
      if (keys.value) this.put({ text: keys.value });
      keys.value = '';
    });
    keys.addEventListener('blur', () => {
      for (const usage of held) this.put({ type: 'up', usage });
      held.clear();
    });
    keys.addEventListener('paste', e => {
      const text = e.clipboardData?.getData('text/plain');
      if (!ready() || !text) return;
      e.preventDefault();
      this.put({ text: text.slice(0, 2000) });
    });
  }
}
