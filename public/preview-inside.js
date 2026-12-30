// Runs inside a page that is shown in the preview (put there by src/mirror.mjs and src/project.mjs), never in Huddl itself.
// It tells the preview what happens in the page and does what the preview asks: point at an element, try a style, look for problems. It knows nothing about Huddl and can reach nothing of it; whatever it says is only ever shown.
(() => {
  // On a page of its own it writes into a list instead, for a picture that one of the models asked for (src/eyes.mjs).
  const alone = parent === window ? window.__huddlSees : null;
  if ((parent === window && !Array.isArray(alone)) || window.__huddl) return;
  Object.defineProperty(window, '__huddl', { value: true });
  const doc = document,
    root = doc.documentElement,
    to = location.ancestorOrigins?.[0] ?? '*',
    say = d => (alone ? alone.length < 2000 && alone.push(d) : parent.postMessage({ huddl: d }, to)),
    css = e => getComputedStyle(e),
    round = n => Math.round(n * 10) / 10,
    short = (s, n = 200) => (String(s).length > n ? `${String(s).slice(0, n)}…` : String(s));

  /* ---------- how big it is, and what it does not use itself ---------- */
  const hides = (e, y) => !!e && /hidden|clip/.test(css(e)[y ? 'overflowY' : 'overflowX']);
  const size = () => {
    const b = doc.body;
    say({
      w: Math.max(root.scrollWidth, b?.scrollWidth ?? 0, b?.offsetWidth ?? 0),
      h: Math.max(root.scrollHeight, b?.scrollHeight ?? 0, b?.offsetHeight ?? 0),
      body: b?.offsetHeight ?? 0,
      stuck: hides(root, 1) || hides(b, 1),
    });
  };
  const moves = (e, dx, dy) => {
    for (; e && e !== root && e !== doc.body; e = e.parentElement) {
      const s = css(e);
      if (
        (dy &&
          /auto|scroll/.test(s.overflowY) &&
          (dy > 0 ? e.scrollTop + e.clientHeight < e.scrollHeight - 1 : e.scrollTop > 0)) ||
        (dx &&
          /auto|scroll/.test(s.overflowX) &&
          (dx > 0 ? e.scrollLeft + e.clientWidth < e.scrollWidth - 1 : e.scrollLeft > 0))
      )
        return true;
    }
    return false;
  };
  addEventListener(
    'wheel',
    e => {
      if (e.defaultPrevented) return;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        return say({ zoom: Math.exp(-e.deltaY / 120), x: e.clientX, y: e.clientY });
      }
      if ((hides(root, 1) || hides(doc.body, 1)) && !moves(e.target, e.deltaX, e.deltaY)) {
        e.preventDefault();
        const k = e.deltaMode ? 16 : 1;
        say({ dx: e.deltaX * k, dy: e.deltaY * k });
      }
    },
    { passive: false },
  );
  let was = 1;
  addEventListener('gesturestart', e => {
    e.preventDefault();
    was = 1;
  });
  addEventListener('gesturechange', e => {
    e.preventDefault();
    say({ zoom: e.scale / was, x: e.clientX, y: e.clientY });
    was = e.scale;
  });
  addEventListener('resize', size);
  addEventListener('load', size);
  setTimeout(size, 60);
  setTimeout(size, 1200);

  /* ---------- what it says and what goes wrong ---------- */
  const seenIn = new WeakSet();
  const words = (x, deep = 0) => {
    try {
      if (typeof x === 'string') return deep ? JSON.stringify(short(x, 200)) : short(x, 2000);
      if (x instanceof Error)
        return short(x.stack?.includes(x.message) ? x.stack : `${x.name}: ${x.message}\n${x.stack ?? ''}`, 2000);
      if (x instanceof Element) return `<${x.localName}${x.id ? `#${x.id}` : ''}>`;
      if (typeof x === 'function') return `function ${x.name || ''}()`;
      if (x === null || typeof x !== 'object') return String(x);
      if (seenIn.has(x) || deep > 2) return Array.isArray(x) ? `[… ${x.length}]` : '{…}';
      seenIn.add(x);
      const list = Array.isArray(x),
        keys = Object.keys(x).slice(0, 20),
        all = keys.map(k => (list ? '' : `${k}: `) + words(x[k], deep + 1)).join(', ');
      seenIn.delete(x);
      return short(list ? `[${all}]` : `{ ${all} }`, 2000);
    } catch {
      return '?';
    }
  };
  const drop = l => {
    l.shift();
    return '';
  };
  // %s, %c and the like, as browsers have them.
  const line = a => {
    if (typeof a[0] === 'string' && /%[sdifoOc]/.test(a[0])) {
      const rest = a.slice(1),
        s = a[0].replace(/%([sdifoOc])/g, (m, k) => (rest.length ? (k === 'c' ? drop(rest) : words(rest.shift())) : m));
      return [s, ...rest.map(x => words(x))].join(' ');
    }
    return a.map(x => words(x)).join(' ');
  };
  // Files are named by where they are in the project, not by the address they are shown under.
  const home = s => String(s).replaceAll(location.origin, '');
  const own = s => String(s ?? '').replace(/^.*\/\.huddl\/inside\.js.*\n?/gm, '');
  const whence = () => {
    const l = own(new Error().stack)
      .split('\n')
      .find(x => /https?:/.test(x));
    return l?.match(/(https?:[^\s)]+)/)?.[1] ?? '';
  };
  const log = (level, text, at = '') =>
    say({ log: { level, text: short(home(own(text)), 4000), at: home(at), when: Date.now() } });
  for (const k of ['log', 'info', 'warn', 'error', 'debug']) {
    const real = console[k];
    console[k] = function (...a) {
      try {
        log(k === 'log' ? 'info' : k, line(a), whence());
      } catch {}
      return real.apply(this, a);
    };
  }
  addEventListener(
    'error',
    e => {
      const t = e.target;
      if (t && t !== window && (t.src || t.href)) {
        lost(String(t.src || t.href));
        return log('error', `Could not load ${t.src || t.href}`);
      }
      log('error', e.error ? words(e.error) : e.message, e.filename ? `${e.filename}:${e.lineno}:${e.colno}` : '');
    },
    true,
  );
  addEventListener('unhandledrejection', e => log('error', `Nobody caught: ${words(e.reason)}`));
  addEventListener('securitypolicyviolation', e =>
    log('warn', `Its own rules block ${e.blockedURI || 'something'} (${e.effectiveDirective})`),
  );

  /* ---------- what it asks for ---------- */
  // The other servers of the project know the page under its real address. They are asked through the way in, which has it.
  const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/,
    shown = !!doc.currentScript?.src?.includes('/.huddl/') && !/^\/[a-f0-9]{24}\//.test(location.pathname);
  const via = url => {
    try {
      const u = new URL(url, doc.baseURI);
      if (!shown || !LOCAL.test(u.hostname) || !/^(http|ws):$/.test(u.protocol) || u.host === location.host || !u.port)
        return url;
      return `${u.protocol}//${location.host}/.huddl/to/${u.port}${u.pathname}${u.search}`;
    } catch {
      return url;
    }
  };
  const real = url =>
    String(url)
      .replace(/^https?:\/\/[^/]+\/\.huddl\/to\/(\d+)/, 'http://localhost:$1')
      .replace(location.origin, '');
  let asks = 0;
  const told = new Set();
  const net = d => {
    told.add(d.url);
    say({ net: { ...d, url: short(real(d.url), 500) } });
  };
  const fetched = window.fetch;
  if (fetched)
    window.fetch = async function (what, how) {
      const old = what instanceof Request,
        from = old ? what.url : String(what),
        url = new URL(via(from), doc.baseURI).href,
        id = `f${++asks}`,
        method = (how?.method ?? (old ? what.method : 'GET')).toUpperCase(),
        t = performance.now(),
        about = { id, url, method, when: Date.now(), kind: 'fetch' };
      net(about);
      try {
        const r = await fetched.call(
            this,
            url === new URL(from, doc.baseURI).href ? what : old ? new Request(url, what) : url,
            how,
          ),
          type = r.headers.get('content-type') ?? '';
        net({
          ...about,
          status: r.status,
          ms: performance.now() - t,
          type,
          size: +r.headers.get('content-length') || null,
        });
        if (!r.ok && /json|text/.test(type))
          r.clone()
            .text()
            .then(
              s => net({ ...about, status: r.status, ms: performance.now() - t, type, body: short(s, 2000) }),
              () => {},
            );
        return r;
      } catch (e) {
        net({
          ...about,
          status: 0,
          ms: performance.now() - t,
          body: e?.name === 'AbortError' ? 'Stopped by the page' : words(e?.message ?? e),
        });
        throw e;
      }
    };
  const XO = XMLHttpRequest.prototype.open,
    XS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url, ...more) {
    this._h = {
      id: `x${++asks}`,
      method: String(method).toUpperCase(),
      url: new URL(via(url), doc.baseURI).href,
      kind: 'xhr',
    };
    return XO.call(this, method, this._h.url, ...more);
  };
  XMLHttpRequest.prototype.send = function (...a) {
    const d = this._h,
      t = performance.now();
    if (d) {
      d.when = Date.now();
      net(d);
      this.addEventListener('loadend', () => {
        let body;
        try {
          if (!(this.status >= 200 && this.status < 400) && typeof this.response === 'string')
            body = short(this.response, 2000);
        } catch {}
        net({
          ...d,
          status: this.status,
          ms: performance.now() - t,
          type: this.getResponseHeader('content-type') ?? '',
          body,
        });
      });
    }
    return XS.apply(this, a);
  };
  for (const name of ['WebSocket', 'EventSource']) {
    const Real = window[name];
    if (!Real) continue;
    window[name] = new Proxy(Real, {
      construct: (R, [url, ...more], N) => Reflect.construct(R, [via(String(url)), ...more], N),
    });
  }
  // Pictures, scripts and styles, which nobody asked for by hand. That one did not come is only known from the element that wanted it.
  const got = new Map();
  function lost(url) {
    const d = got.get(url);
    got.set(url, { status: 0 });
    if (d?.id) net({ ...d, status: 0, heard: true });
  }
  try {
    new PerformanceObserver(l => {
      for (const e of l.getEntries()) {
        if (/^(fetch|xmlhttprequest|beacon)$/.test(e.initiatorType) || told.has(e.name) || e.name.includes('/.huddl/'))
          continue;
        const gone = got.get(e.name)?.status === 0,
          d = {
            id: `r${++asks}`,
            url: e.name,
            method: 'GET',
            kind: e.initiatorType,
            status: e.responseStatus || (gone ? 0 : null),
            ms: e.duration,
            size: e.decodedBodySize || null,
            when: performance.timeOrigin + e.startTime,
            ...(gone ? { heard: true } : {}),
          };
        if (!gone && got.size < 500) got.set(e.name, d);
        net(d);
      }
    }).observe({ type: 'resource', buffered: true });
  } catch {}

  /* ---------- where it is ---------- */
  let depth = 0,
    ahead = 0;
  const at = (how = '') => say({ at: { url: location.href, title: doc.title, how } });
  for (const k of ['pushState', 'replaceState']) {
    const f = history[k];
    history[k] = function (...a) {
      const r = f.apply(this, a);
      if (k === 'pushState') {
        depth++;
        ahead = 0;
      }
      at(k === 'pushState' ? 'push' : 'swap');
      return r;
    };
  }
  let by = '';
  addEventListener('popstate', () => {
    at(by || 'pop');
    by = '';
  });
  addEventListener('hashchange', () => at('swap'));
  addEventListener('load', () => at('load'));
  addEventListener('DOMContentLoaded', () => at('load'));
  const go = (url, how) => {
    if (how === 'back' && depth > 0) {
      depth--;
      ahead++;
      by = 'step';
      return history.back();
    }
    if (how === 'on' && ahead > 0) {
      depth++;
      ahead--;
      by = 'step';
      return history.forward();
    }
    location.replace(url);
  };

  /* ---------- light, dark and calm ---------- */
  const asked = { scheme: '', calm: false },
    first = new WeakMap(),
    YES = '(min-width: 0px)',
    NO = '(max-width: 0px)',
    ABOUT = /\(\s*prefers-(color-scheme|reduced-motion)\s*(?::\s*([\w-]+)\s*)?\)/gi;
  const pretend = text =>
    text.replace(ABOUT, (m, what, value = '') => {
      if (/scheme/i.test(what)) return asked.scheme ? (value === asked.scheme ? YES : NO) : m;
      return asked.calm ? (value === 'no-preference' ? NO : YES) : m;
    });
  const bend = l => {
    for (const r of l) {
      try {
        if (r.media) {
          const t = first.get(r) ?? r.media.mediaText;
          if (t.search(ABOUT) >= 0) {
            first.set(r, t);
            const n = pretend(t);
            if (r.media.mediaText !== n) r.media.mediaText = n;
          }
        }
        if (r.cssRules?.length) bend(r.cssRules);
        if (r.styleSheet?.cssRules) bend(r.styleSheet.cssRules);
      } catch {}
    }
  };
  const sheets = () => {
    for (const s of [...doc.styleSheets, ...(doc.adoptedStyleSheets ?? [])])
      try {
        bend([s]);
        bend(s.cssRules);
      } catch {} // from another site: it stays as it is
  };
  const heard = new Set(),
    mm = window.matchMedia.bind(window);
  window.matchMedia = q => {
    if (String(q).search(ABOUT) < 0) return mm(q);
    const m = mm(q),
      fake = new EventTarget(),
      now = () => mm(pretend(String(q))).matches;
    let last = now();
    Object.defineProperties(fake, {
      matches: { get: now },
      media: { value: m.media },
      onchange: { value: null, writable: true },
      addListener: { value: f => fake.addEventListener('change', f) },
      removeListener: { value: f => fake.removeEventListener('change', f) },
    });
    const check = () => {
      if (now() === last) return;
      last = now();
      const e = Object.assign(new Event('change'), { matches: last, media: m.media });
      fake.dispatchEvent(e);
      fake.onchange?.(e);
    };
    heard.add(check);
    m.addEventListener?.('change', check);
    return fake;
  };
  const scheme = new CSSStyleSheet();
  let watching = null;
  const wear = d => {
    asked.scheme = d.scheme ?? '';
    asked.calm = !!d.calm;
    sheets();
    // Phones and tablets draw their bars over the page and only while it moves.
    const bars = d.touch
      ? '* { scrollbar-width: none !important } ::-webkit-scrollbar { display: none !important }'
      : '';
    scheme.replaceSync(bars);
    // The parts the browser draws itself follow, if the page is made for that.
    if (asked.scheme && css(root).colorScheme.includes(asked.scheme))
      scheme.replaceSync(`${bars} :root { color-scheme: ${asked.scheme} !important }`);
    for (const f of heard) f();
    if ((asked.scheme || asked.calm) && !watching) {
      let soon = 0;
      watching = new MutationObserver(() => {
        clearTimeout(soon);
        soon = setTimeout(sheets, 30);
      });
      watching.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['href', 'media', 'rel'],
      });
      addEventListener('load', sheets, true);
    }
  };

  /* ---------- elements ---------- */
  const esc = s => CSS.escape(s);
  // The shortest way to name an element that names only this one.
  const pathOf = e => {
    if (e === doc.body) return 'body';
    const one = s => {
      try {
        return doc.querySelectorAll(s).length === 1;
      } catch {
        return false;
      }
    };
    if (e.id && one(`#${esc(e.id)}`)) return `#${esc(e.id)}`;
    for (const a of ['data-testid', 'data-test', 'name', 'aria-label'])
      if (e.getAttribute(a) && one(`${e.localName}[${a}="${esc(e.getAttribute(a))}"]`))
        return `${e.localName}[${a}="${esc(e.getAttribute(a))}"]`;
    const parts = [];
    for (let x = e; x && x !== root; x = x.parentElement) {
      const cls = [...x.classList].filter(c => /^[a-z][\w-]{1,30}$/i.test(c)).slice(0, 2);
      let s = x.localName + cls.map(c => `.${esc(c)}`).join('');
      const like = x.parentElement ? [...x.parentElement.children].filter(y => y.localName === x.localName) : [];
      if (like.length > 1 && !one([s, ...parts].join(' > '))) s += `:nth-of-type(${like.indexOf(x) + 1})`;
      parts.unshift(s);
      const all = parts.join(' > ');
      if (one(all)) return all;
      if (x.id && one(`#${esc(x.id)} > ${parts.slice(1).join(' > ') || '*'}`))
        return `#${esc(x.id)} > ${parts.slice(1).join(' > ')}`;
    }
    return parts.join(' > ');
  };
  // Where it comes from, as the tools the app is built with leave it behind while it is being developed.
  const sourceOf = e => {
    const names = [];
    let file = '';
    const clean = s =>
      String(s ?? '')
        .replace(/^webpack-internal:\/\/\/(\([^)]*\)\/)?/, '')
        .replace(/^https?:\/\/[^/]+\/(@fs\/)?/, '')
        .replace(/\?[^:]*/, '')
        .replace(/^\.\//, '');
    for (let x = e; x && !file; x = x.parentElement) {
      const a =
        x.getAttribute('data-astro-source-file') ??
        x.getAttribute('data-inspector-relative-path') ??
        x.getAttribute('data-source');
      if (a)
        file = `${clean(a)}${x.getAttribute('data-astro-source-loc') || x.getAttribute('data-inspector-line') ? `:${x.getAttribute('data-astro-source-loc') ?? x.getAttribute('data-inspector-line')}` : ''}`;
      const s = x.__svelte_meta?.loc;
      if (!file && s) file = `${clean(s.file)}:${s.line}`;
      if (!file && x.__vueParentComponent)
        for (let c = x.__vueParentComponent; c; c = c.parent) {
          if (c.type?.__file && !file) file = clean(c.type.__file);
          if (c.type?.name || c.type?.__name) names.push(c.type.name ?? c.type.__name);
        }
      const k = !file && Object.keys(x).find(k => k.startsWith('__reactFiber$'));
      if (k)
        for (let f = x[k]; f; f = f.return) {
          const n = typeof f.type === 'function' ? f.type.displayName || f.type.name : (f.type?.render?.name ?? '');
          if (n && /^[A-Z]/.test(n)) names.push(n);
          if (file) continue;
          if (f._debugSource) file = `${clean(f._debugSource.fileName)}:${f._debugSource.lineNumber}`;
          else if (f._debugStack) {
            const l = String(f._debugStack.stack ?? '')
              .split('\n')
              .find(
                l =>
                  /https?:|webpack-internal|file:/.test(l) &&
                  !/node_modules|react-dom|jsx-(dev-)?runtime|react_stack/.test(l),
              );
            const m = l?.match(/((?:https?:|webpack-internal:|file:)[^\s)]+?):(\d+):\d+\)?$/);
            if (m) file = clean(m[1]); // the line is one of the built file, so only the file is said
          }
        }
    }
    return { file, names: [...new Set(names)].slice(0, 5) };
  };
  const ROLE = {
    a: 'link',
    button: 'button',
    nav: 'navigation',
    main: 'main',
    header: 'banner',
    footer: 'contentinfo',
    img: 'image',
    ul: 'list',
    ol: 'list',
    li: 'list item',
    table: 'table',
    form: 'form',
    select: 'combo box',
    textarea: 'text field',
    dialog: 'dialog',
    article: 'article',
    section: 'section',
    aside: 'complementary',
  };
  const roleOf = e => {
    const r = e.getAttribute('role');
    if (r) return r;
    if (/^h[1-6]$/.test(e.localName)) return `heading ${e.localName[1]}`;
    if (e.localName === 'input')
      return (
        { checkbox: 'checkbox', radio: 'radio button', range: 'slider', submit: 'button', button: 'button' }[e.type] ??
        'text field'
      );
    if (e.localName === 'a' && !e.hasAttribute('href')) return '';
    return ROLE[e.localName] ?? '';
  };
  // biome-ignore lint/performance/useDomNodeTextContent: what is hidden is not part of what somebody reads
  const textOf = e => (e.innerText ?? e.textContent ?? '').replace(/\s+/g, ' ').trim();
  // What a screen reader calls it.
  const nameOf = e => {
    const by = e.getAttribute('aria-labelledby');
    if (by) {
      const t = by
        .split(/\s+/)
        .map(i => textOf(doc.getElementById(i) ?? doc.createElement('i')))
        .join(' ')
        .trim();
      if (t) return t;
    }
    if (e.getAttribute('aria-label')?.trim()) return e.getAttribute('aria-label').trim();
    if (e.labels?.length) return [...e.labels].map(textOf).join(' ');
    if (e.localName === 'img') return e.alt;
    if (e.localName === 'input' && /submit|button|reset/.test(e.type)) return e.value;
    const inner =
      /^(a|button|h[1-6]|label|summary|option|li|td|th|legend)$/.test(e.localName) || e.hasAttribute('role');
    const t = inner
      ? textOf(e) ||
        [...e.querySelectorAll('img[alt], [aria-label], svg title')]
          .map(x => x.getAttribute('alt') ?? x.getAttribute('aria-label') ?? x.textContent)
          .join(' ')
          .trim()
      : '';
    return t || e.title || e.placeholder || '';
  };
  /* Colours, as they are seen: what lies on top of each other is mixed. */
  const pen = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  const rgba = c => {
    const m = String(c).match(/^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/);
    if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
    pen.clearRect(0, 0, 1, 1);
    pen.fillStyle = '#000';
    pen.fillStyle = c;
    pen.fillRect(0, 0, 1, 1);
    const d = pen.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  const mix = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const behind = e => {
    const l = [];
    for (let x = e; x; x = x.parentElement) {
      const s = css(x);
      if (s.backgroundImage !== 'none') return null; // a picture: nobody can say from here
      const c = rgba(s.backgroundColor);
      if (c[3] > 0) l.push(c);
      if (c[3] === 1) break;
    }
    const dark =
      /dark/.test(css(root).colorScheme) &&
      (asked.scheme === 'dark' || (!asked.scheme && mm('(prefers-color-scheme: dark)').matches));
    return l.reduceRight((under, c) => mix(c, under), dark ? [18, 18, 18, 1] : [255, 255, 255, 1]);
  };
  const light = c => {
    const [r, g, b] = c.map(v => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = e => {
    const bg = behind(e);
    if (!bg) return null;
    const s = css(e),
      a = light(mix(rgba(s.color), bg)),
      b = light(bg),
      big = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && +s.fontWeight >= 700);
    return { ratio: Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100, need: big ? 3 : 4.5 };
  };
  const hasText = e => [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim());
  const sides = (s, k, end = '') =>
    ['Top', 'Right', 'Bottom', 'Left'].map(d => round(parseFloat(s[`${k}${d}${end}`]) || 0));
  const hex = c => {
    const [r, g, b, a] = rgba(c),
      h = n => Math.round(n).toString(16).padStart(2, '0');
    return a === 0 ? 'transparent' : `#${h(r)}${h(g)}${h(b)}${a < 1 ? h(a * 255) : ''}`;
  };
  // 27.200001px is nobody's number.
  const tidy = o =>
    Object.fromEntries(
      Object.entries(o).map(([k, v]) => [k, String(v).replace(/\d+\.\d{3,}/g, n => String(+(+n).toFixed(2)))]),
    );
  const facts = e => {
    const s = css(e),
      r = e.getBoundingClientRect(),
      { file, names } = sourceOf(e),
      copy = e.cloneNode(false);
    copy.removeAttribute('style');
    return {
      tag: e.localName,
      path: pathOf(e),
      id: e.id,
      classes: [...e.classList].slice(0, 12),
      text: short(textOf(e), 160),
      plain: e.children.length === 0 && hasText(e),
      html: short(copy.outerHTML, 400),
      box: { x: round(r.x + scrollX), y: round(r.y + scrollY), w: round(r.width), h: round(r.height) },
      margin: sides(s, 'margin'),
      border: sides(s, 'border', 'Width'),
      padding: sides(s, 'padding'),
      role: roleOf(e),
      name: short(nameOf(e), 160),
      focus: e.tabIndex >= 0,
      contrast: hasText(e) ? contrast(e) : null,
      style: tidy({
        color: hex(s.color),
        'background-color': hex(s.backgroundColor),
        'font-family': short(s.fontFamily, 120),
        'font-size': s.fontSize,
        'font-weight': s.fontWeight,
        'line-height': s.lineHeight,
        'letter-spacing': s.letterSpacing,
        'text-align': s.textAlign,
        padding: s.padding,
        margin: s.margin,
        'border-radius': s.borderRadius,
        border: s.border,
        gap: s.gap,
        display: s.display,
        position: s.position,
        'flex-direction': s.flexDirection,
        'align-items': s.alignItems,
        'justify-content': s.justifyContent,
        'grid-template-columns': short(s.gridTemplateColumns, 160),
        opacity: s.opacity,
        'box-shadow': short(s.boxShadow, 160),
      }),
      vars: varsOf(e),
      up: up(e).map(x => x.localName + (x.id ? `#${x.id}` : x.classList[0] ? `.${x.classList[0]}` : '')),
      file,
      names,
    };
  };
  const up = e => {
    const l = [];
    for (let x = e.parentElement; x && x !== root && l.length < 8; x = x.parentElement) l.push(x);
    return l;
  };
  // The names behind the values: which of the page's own variables this element is styled with.
  const varsOf = e => {
    const out = {};
    const look = l => {
      for (const r of l) {
        try {
          if (r.selectorText && e.matches(r.selectorText))
            for (const p of r.style) {
              const v = r.style.getPropertyValue(p).match(/^var\((--[\w-]+)/)?.[1];
              if (v) out[p] = v;
            }
          if (r.cssRules?.length && (!r.media || mm(r.media.mediaText).matches)) look(r.cssRules);
        } catch {}
      }
    };
    for (const s of doc.styleSheets)
      try {
        look(s.cssRules);
      } catch {}
    return Object.fromEntries(Object.entries(out).slice(0, 12));
  };

  /* ---------- drawn over the page ---------- */
  let layer = null,
    boxes = null,
    mode = '',
    under = null,
    picked = null;
  const cover = () => {
    if (layer?.isConnected) return;
    layer = doc.createElement('huddl-layer');
    layer.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none';
    boxes = layer.attachShadow({ mode: 'closed' });
    boxes.innerHTML = `<style>div{position:absolute;box-sizing:border-box}.m{border:0 solid #f59e0b55}.p{border:0 solid #22c55e55}.b{border:1.5px solid #3b82f6;background:#3b82f61a}.b.on{background:none;border-width:2px}.t{font:500 11px/18px -apple-system,system-ui,sans-serif;background:#1d4ed8;color:#fff;border-radius:4px;padding:0 6px;white-space:nowrap}</style><i class="h"></i><i class="s"></i>`;
    root.append(layer);
  };
  const box = (cls, l, t, w, h, more = '') =>
    `<div class="${cls}" style="left:${l}px;top:${t}px;width:${Math.max(0, w)}px;height:${Math.max(0, h)}px;${more}"></div>`;
  const draw = () => {
    if (!layer) return;
    const put = (host, e, on) => {
      const el = boxes.querySelector(host);
      if (!e?.isConnected) return void (el.innerHTML = '');
      const r = e.getBoundingClientRect(),
        s = css(e),
        m = sides(s, 'margin').map(n => Math.max(0, n)),
        b = sides(s, 'border', 'Width'),
        p = sides(s, 'padding'),
        name = `${e.localName}${e.id ? `#${e.id}` : e.classList[0] ? `.${e.classList[0]}` : ''} ${Math.round(r.width)} × ${Math.round(r.height)}`,
        t = r.top > 24 ? r.top - 22 : Math.min(r.bottom + 4, innerHeight - 22);
      el.innerHTML =
        box(
          'm',
          r.left - m[3],
          r.top - m[0],
          r.width + m[1] + m[3],
          r.height + m[0] + m[2],
          `border-width:${m.map(n => `${n}px`).join(' ')}`,
        ) +
        box(
          'p',
          r.left + b[3],
          r.top + b[0],
          r.width - b[1] - b[3],
          r.height - b[0] - b[2],
          `border-width:${p.map(n => `${n}px`).join(' ')}`,
        ) +
        box(`b${on ? ' on' : ''}`, r.left, r.top, r.width, r.height) +
        (on
          ? ''
          : `<div class="t" style="left:${Math.max(2, Math.min(r.left, innerWidth - 160))}px;top:${Math.max(2, t)}px"></div>`);
      const label = el.querySelector('.t');
      if (label) label.textContent = short(name, 60);
    };
    put('.h', under, false);
    put('.s', picked, true);
  };
  let frame = 0;
  const redraw = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(draw);
  };
  const clear = () => {
    under = picked = null;
    layer?.remove();
    layer = null;
  };
  const find = (x, y) => {
    let e = doc.elementFromPoint(x, y);
    while (e?.shadowRoot) {
      const i = e.shadowRoot.elementFromPoint(x, y);
      if (!i || i === e) break;
      e = i;
    }
    return e && e !== root ? e : null;
  };
  const choose = e => {
    picked = e;
    under = null;
    cover();
    draw();
    say({ picked: facts(e) });
  };
  for (const k of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchend'])
    addEventListener(
      k,
      e => {
        if (mode !== 'pick' || !e.isTrusted) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (k !== 'click') return;
        const x = find(e.clientX, e.clientY);
        if (x) choose(x);
      },
      { capture: true, passive: false },
    );
  addEventListener(
    'pointermove',
    e => {
      if (mode !== 'pick') return;
      const x = find(e.clientX, e.clientY);
      if (x === under) return;
      under = x;
      cover();
      redraw();
    },
    true,
  );
  doc.addEventListener('pointerleave', () => {
    if (mode !== 'pick') return;
    under = null;
    redraw();
  });
  addEventListener(
    'keydown',
    e => {
      if (mode === 'pick' && e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        say({ quit: true });
      } else if ((e.metaKey || e.ctrlKey) && !e.altKey && ['r', 'l', '[', ']'].includes(e.key.toLowerCase())) {
        // The keys everybody has in their fingers for a page.
        e.preventDefault();
        say({ key: e.key.toLowerCase() });
      }
    },
    true,
  );
  addEventListener('scroll', redraw, true);
  addEventListener('resize', redraw);
  const lines = new CSSStyleSheet();
  const wearSheets = () => {
    const l = doc.adoptedStyleSheets;
    for (const s of [scheme, lines]) if (!l.includes(s)) doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, s];
  };

  /* ---------- trying something out ---------- */
  const before = new Map(); // element: { what: value before }
  const set = (e, what, value) => {
    const had = before.get(e) ?? {};
    if (what === 'text') {
      if (!('text' in had)) had.text = e.textContent;
      e.textContent = value;
    } else {
      if (!(what in had)) had[what] = [e.style.getPropertyValue(what), e.style.getPropertyPriority(what)];
      value === null ? e.style.removeProperty(what) : e.style.setProperty(what, value, 'important');
    }
    before.set(e, had);
    redraw();
    size();
  };
  const reset = () => {
    for (const [e, had] of before)
      for (const [k, v] of Object.entries(had))
        k === 'text' ? (e.textContent = v) : v[0] ? e.style.setProperty(k, ...v) : e.style.removeProperty(k);
    before.clear();
    redraw();
  };

  /* ---------- what is hard to use ---------- */
  const visible = e => {
    const r = e.getBoundingClientRect();
    return (
      r.width > 0 && r.height > 0 && css(e).visibility !== 'hidden' && !e.closest('[aria-hidden="true"], huddl-layer')
    );
  };
  function check() {
    const out = [],
      put = (what, e, more = '') => {
        if (out.filter(x => x.what === what).length < 30)
          out.push({
            what,
            more,
            path: e ? pathOf(e) : '',
            text: e ? short(textOf(e) || nameOf(e) || e.localName, 60) : '',
          });
      },
      all = s => [...doc.querySelectorAll(s)].filter(visible);
    if (!root.lang) put('lang', null);
    if (!doc.title.trim()) put('title', null);
    if (!doc.querySelector('meta[name=viewport]')) put('viewport', null);
    if (root.scrollWidth > innerWidth + 1) {
      const wide = all('body *').find(
        e => e.getBoundingClientRect().right > innerWidth + 1 && css(e).position !== 'fixed',
      );
      put('wide', wide ?? doc.body, `${root.scrollWidth - innerWidth} px`);
    }
    for (const e of all('body *')) {
      if (!hasText(e) || e.closest('[disabled]')) continue;
      const c = contrast(e);
      if (c && c.ratio < c.need) put('contrast', e, `${c.ratio}, needs ${c.need}`);
    }
    for (const e of all('img')) if (!e.hasAttribute('alt')) put('alt', e);
    for (const e of all('button, a[href], [role=button], [role=link]')) if (!nameOf(e)) put('name', e);
    for (const e of all('input:not([type=hidden], [type=submit], [type=button]), select, textarea'))
      if (!(e.labels?.length || e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.title))
        put('label', e);
    for (const e of all('button, a[href], input:not([type=hidden]), select, [role=button]')) {
      const r = e.getBoundingClientRect();
      if ((r.width < 24 || r.height < 24) && css(e).display !== 'inline')
        put('small', e, `${Math.round(r.width)} × ${Math.round(r.height)}`);
    }
    let level = 0;
    for (const e of all('h1, h2, h3, h4, h5, h6')) {
      const n = +e.localName[1];
      if (level && n > level + 1) put('order', e, `${n} after ${level}`);
      level = n;
    }
    for (const e of doc.querySelectorAll('[tabindex]')) if (e.tabIndex > 0) put('tab', e, e.getAttribute('tabindex'));
    const ids = Map.groupBy([...doc.querySelectorAll('[id]')], e => e.id);
    for (const [id, l] of ids) if (id && l.length > 1) put('twice', l[1], `#${id}`);
    return out;
  }

  /* ---------- several sizes in step ---------- */
  let step = false,
    quiet = 0;
  const did = d => {
    if (step && Date.now() > quiet) say({ did: d });
  };
  addEventListener(
    'scroll',
    e => {
      const t = e.target === doc ? null : e.target,
        x = t ?? doc.scrollingElement;
      if (!x) return;
      did({ scroll: x.scrollTop / Math.max(1, x.scrollHeight - x.clientHeight), on: t ? pathOf(t) : '' });
    },
    { capture: true, passive: true },
  );
  addEventListener('click', e => e.isTrusted && mode !== 'pick' && did({ click: pathOf(e.target) }), true);
  addEventListener(
    'input',
    e =>
      e.isTrusted &&
      did({ input: pathOf(e.target), value: e.target.type === 'checkbox' ? e.target.checked : e.target.value }),
    true,
  );
  const follow = d => {
    quiet = Date.now() + 250;
    const one = s => {
      try {
        return doc.querySelector(s);
      } catch {
        return null;
      }
    };
    if ('scroll' in d) {
      const x = d.on ? one(d.on) : doc.scrollingElement;
      x?.scrollTo({ top: d.scroll * (x.scrollHeight - x.clientHeight), behavior: 'instant' });
    } else if (d.click) one(d.click)?.click();
    else if (d.input) {
      const e = one(d.input);
      if (!e) return;
      if (e.type === 'checkbox') return void (e.checked !== d.value && e.click());
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value')?.set?.call(e, d.value); // the way frameworks notice
      e.dispatchEvent(new Event('input', { bubbles: true }));
      e.dispatchEvent(new Event('change', { bubbles: true }));
    }
  };

  /* ---------- what the preview asks ---------- */
  addEventListener('message', e => {
    const d = e.data?.preview;
    if (e.source !== parent || !d) return;
    e.stopImmediatePropagation();
    const one = s => {
      try {
        return doc.querySelector(s);
      } catch {
        return null;
      }
    };
    if (d.go) go(d.go, d.how);
    if (d.wear) wear(d.wear);
    if ('pick' in d) {
      mode = d.pick ? 'pick' : '';
      under = null;
      if (d.pick) window.focus();
      if (mode) cover();
      root.style.cursor = mode ? 'crosshair' : '';
      redraw();
    }
    if (d.point !== undefined) {
      under = d.point ? one(d.point) : null;
      if (under) {
        cover();
        under.scrollIntoView({ block: 'nearest' });
      }
      redraw();
    }
    if (d.choose) {
      const x = one(d.choose);
      if (x) {
        x.scrollIntoView({ block: 'nearest' });
        choose(x);
      }
    }
    if (d.outer !== undefined && picked) {
      const x = up(picked)[d.outer];
      if (x) choose(x);
    }
    if (d.drop) clear();
    if (d.set && picked) {
      set(picked, d.set.what, d.set.value);
      say({ picked: facts(picked), tried: true });
    }
    if (d.reset) {
      reset();
      if (picked?.isConnected) say({ picked: facts(picked), tried: true });
    }
    if ('lines' in d) {
      wearSheets();
      lines.replaceSync(
        d.lines
          ? '*:not(huddl-layer) { outline: 1px solid color-mix(in srgb, #3b82f6 55%, transparent) !important; outline-offset: -1px !important }'
          : '',
      );
    }
    if (d.check) say({ found: check() });
    if ('step' in d) step = !!d.step;
    if (d.follow) follow(d.follow);
  });
  // The one that was asked about: what a selector finds, or else the smallest one with these words in it.
  if (alone)
    alone.about = on => {
      let e = null;
      try {
        e = doc.querySelector(on);
      } catch {}
      const words = String(on).replace(/\s+/g, ' ').trim().toLowerCase();
      if (!e)
        for (const x of doc.body?.querySelectorAll('*:not(script, style)') ?? [])
          if ((!e || e.contains(x)) && `${textOf(x)} ${nameOf(x)}`.toLowerCase().includes(words)) e = x;
      return e && facts(e);
    };
  const ready = () => {
    try {
      wearSheets();
    } catch {}
  };
  ready();
  addEventListener('DOMContentLoaded', ready);
  say({ hello: location.href });
})();
