// The settings files of other tools: TOML as Codex writes it, and JSON with comments and trailing commas. Only read, never written.

/** JSON that people have put comments and trailing commas into. */
export function jsonc(text) {
  const s = String(text).replace(/^\uFEFF/, '');
  try {
    return JSON.parse(s);
  } catch {}
  // Strings are kept whole, so that an address in one is not taken for a comment.
  const bare = s.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, q) => q ?? '');
  return JSON.parse(bare.replace(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, (_, q) => q ?? ''));
}

const ESC = { b: '\b', t: '\t', n: '\n', f: '\f', r: '\r', e: '\x1b', '"': '"', '\\': '\\' };
/** @param {string} text */
export function toml(text) {
  const s = String(text)
      .replace(/^\uFEFF/, '')
      .replace(/\r\n/g, '\n'),
    root = Object.create(null);
  let i = 0,
    at = root;
  const wrong = what => {
    throw new Error(`${what} in line ${s.slice(0, i).split('\n').length}`);
  };
  const blank = lines => {
    for (;;) {
      if (s[i] === '#') while (i < s.length && s[i] !== '\n') i++;
      else if (s[i] === ' ' || s[i] === '\t' || (lines && s[i] === '\n')) i++;
      else return;
    }
  };
  const plainText = raw =>
    raw.replace(/\\(?:u([\da-fA-F]{4})|U([\da-fA-F]{8})|x([\da-fA-F]{2})|([\s\S]))/g, (all, u, U, x, c) =>
      u || U || x ? String.fromCodePoint(Number.parseInt(u || U || x, 16)) : (ESC[c] ?? all),
    );
  const string = () => {
    const q = s[i];
    if (s.startsWith(q.repeat(3), i)) {
      i += 3;
      if (s[i] === '\n') i++;
      const from = i;
      while (i < s.length && !s.startsWith(q.repeat(3), i)) i += q === '"' && s[i] === '\\' ? 2 : 1;
      if (i >= s.length) wrong('A text is not closed');
      while (s[i + 3] === q) i++; // quotes right before the end belong to the text
      const raw = s.slice(from, i);
      i += 3;
      return q === "'" ? raw : plainText(raw.replace(/\\[ \t]*\n\s*/g, ''));
    }
    const from = ++i;
    while (i < s.length && s[i] !== q && s[i] !== '\n') i += q === '"' && s[i] === '\\' ? 2 : 1;
    if (s[i] !== q) wrong('A text is not closed');
    const raw = s.slice(from, i++);
    return q === "'" ? raw : plainText(raw);
  };
  const key = () => {
    const parts = [];
    for (;;) {
      blank();
      if (s[i] === '"' || s[i] === "'") parts.push(string());
      else {
        const m = /^[\w-]+/.exec(s.slice(i, i + 200));
        if (!m) wrong('A name is missing');
        parts.push(m[0]);
        i += m[0].length;
      }
      blank();
      if (s[i] !== '.') return parts;
      i++;
    }
  };
  const into = (o, parts) => {
    for (const p of parts) {
      let next = o[p];
      if (next === undefined) next = o[p] = Object.create(null);
      if (Array.isArray(next)) next = next.at(-1);
      if (!next || typeof next !== 'object') wrong(`"${p}" is there twice`);
      o = next;
    }
    return o;
  };
  const pair = o => {
    const parts = key();
    if (s[i] !== '=') wrong('A value is missing');
    i++;
    blank();
    into(o, parts.slice(0, -1))[parts.at(-1)] = value();
  };
  const value = () => {
    const c = s[i];
    if (c === '"' || c === "'") return string();
    if (c === '[') {
      const l = [];
      for (i++; ; ) {
        blank(true);
        if (s[i] === ']') {
          i++;
          return l;
        }
        if (i >= s.length) wrong('A list is not closed');
        l.push(value());
        blank(true);
        if (s[i] === ',') i++;
        else if (s[i] !== ']') wrong('A list is not closed');
      }
    }
    if (c === '{') {
      const o = Object.create(null);
      for (i++; ; ) {
        blank(true);
        if (s[i] === '}') {
          i++;
          return o;
        }
        if (i >= s.length) wrong('A table is not closed');
        pair(o);
        blank(true);
        if (s[i] === ',') i++;
        else if (s[i] !== '}') wrong('A table is not closed');
      }
    }
    const m = /^[^\s,\]}#]+(?: \d\d:[^\s,\]}#]+)?/.exec(s.slice(i, i + 200));
    if (!m) wrong('A value is missing');
    i += m[0].length;
    if (m[0] === 'true' || m[0] === 'false') return m[0] === 'true';
    const n = Number(m[0].replaceAll('_', ''));
    return Number.isNaN(n) ? m[0] : n; // dates stay text
  };
  for (;;) {
    blank(true);
    if (i >= s.length) return root;
    if (s[i] === '[') {
      const list = s[i + 1] === '[';
      i += list ? 2 : 1;
      const parts = key();
      if (!s.startsWith(list ? ']]' : ']', i)) wrong('A heading is not closed');
      i += list ? 2 : 1;
      if (list) {
        const o = into(root, parts.slice(0, -1)),
          k = parts.at(-1);
        o[k] ??= [];
        if (!Array.isArray(o[k])) wrong(`"${k}" is there twice`);
        o[k].push((at = Object.create(null)));
      } else at = into(root, parts);
    } else pair(at);
    blank();
    if (i < s.length && s[i] !== '\n') wrong('Something is left over');
  }
}
