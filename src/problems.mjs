// Where a tool said something is wrong: file, line and its own words, read from what it printed. Each tool has its own way of saying it, and nothing is guessed.
import path from 'node:path';

const COLOR = /\x1b\[[\d;?]*[A-Za-z]/g,
  MOST = 200;
const NAME = String.raw`((?:[A-Za-z]:)?[^\s:()'"<>|*]*[^\s:()'"<>|*/\\]\.[A-Za-z]\w{0,9})`;
const level = s => (/warn/i.test(s ?? '') ? 'warning' : /note|info|hint/i.test(s ?? '') ? 'note' : 'error');
const ONE = [
  // src/a.ts(12,3): error TS2322: words        TypeScript, MSBuild
  [
    new RegExp(String.raw`^\s*${NAME}\((\d+),(\d+)\):\s*(error|warning|info)\s+(.+)$`),
    m => [m[1], m[2], m[3], m[4], m[5]],
  ],
  // src/a.ts:12:3 - error TS2322: words        TypeScript with colours
  [new RegExp(String.raw`^\s*${NAME}:(\d+):(\d+)\s+-\s+(error|warning)\s+(.+)$`), m => [m[1], m[2], m[3], m[4], m[5]]],
  // src/a.c:12:3: error: words                 clang, gcc, swiftc, and most linters
  [
    new RegExp(String.raw`^\s*${NAME}:(\d+):(\d+):\s*(?:(fatal error|error|warning|note)(?:\[[^\]]*\])?:\s*)?(.+)$`),
    m => [m[1], m[2], m[3], m[4], m[5]],
  ],
  // src/a.py:12: error: words                  mypy, pytest, grep-like checkers
  [new RegExp(String.raw`^\s*${NAME}:(\d+):\s*(?:(error|warning|note):\s*)?(\S.*)$`), m => [m[1], m[2], 0, m[3], m[4]]],
];
// Lines that name a place, while the words stand somewhere near it.
const STACK = new RegExp(String.raw`^\s*at\s+(?:.*?\()?(?:file://)?${NAME}:(\d+):(\d+)\)?\s*$`),
  PY = /^\s*File "([^"]+)", line (\d+)/,
  RUST = new RegExp(String.raw`^\s*-->\s*${NAME}:(\d+):(\d+)`);
const FAILED =
  /^\s*(?:(?:Uncaught\s+)?(?:\w+\.)*\w*(?:Error|Exception)(?:\s*\[[^\]]+\])?:\s*\S.*|not ok \d+ - .+|[●✕✖✗×]\s+\S.*|error(?:\[\w+\])?:\s+\S.*)$/;

// root: where the command ran. Only files in there count: the inside of Node or of a package is nobody's problem here.
export function problemsIn(out, root = '') {
  const lines = String(out ?? '')
      .replace(COLOR, '')
      .split(/\r?\n/),
    found = [],
    seen = new Set();
  let head = '',
    said = '',
    used = false;
  const rel = f => {
    let p = f.replace(/^file:\/\//, '');
    if (path.isAbsolute(p)) {
      p = root ? path.relative(root, p) : p;
      if (p.startsWith('..')) return '';
    }
    p = p.split(path.sep).join('/').replace(/^\.\//, '');
    return /(^|\/)node_modules\/|^node:|^\.\.\//.test(p) || !p ? '' : p;
  };
  const put = (file, line, col, lvl, text) => {
    const p = rel(file),
      words = String(text).replace(/\s+/g, ' ').trim().slice(0, 300),
      key = `${p}:${line}:${words}`;
    if (!p || !+line || !words || seen.has(key) || found.length >= MOST) return !!p;
    seen.add(key);
    found.push({ path: p, line: +line, col: +col || 0, level: level(lvl), text: words });
    return true;
  };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.length > 2000) continue;
    let m;
    if ((m = l.match(PY))) {
      const from = i;
      let last = m;
      for (let k = i + 1; k < Math.min(lines.length, i + 60); k++) {
        const n = lines[k].match(PY);
        if (n) {
          if (rel(n[1])) last = n;
          i = k;
          continue;
        }
        if (/^\S*(?:Error|Exception|Warning|Interrupt)\b/.test(lines[k])) {
          put(last[1], last[2], 0, 'error', lines[k]);
          i = k;
          break;
        }
        if (k > from + 1 && /^\S/.test(lines[k]) && !/^\s/.test(lines[k])) break;
      }
      continue;
    }
    if ((m = l.match(RUST))) {
      put(m[1], m[2], m[3], said, said || 'Problem');
      said = '';
      continue;
    }
    if ((m = l.match(STACK))) {
      if (said && !used) used = put(m[1], m[2], m[3], 'error', said.replace(/^\s*(not ok \d+ - |[●✕✖✗×]\s+)/, ''));
      continue;
    }
    if (FAILED.test(l)) {
      said = l.trim();
      used = false;
    }
    const hit = ONE.map(([re, f]) => {
      const x = l.match(re);
      return x && f(x);
    }).find(Boolean);
    if (hit) {
      if (!/^\s*\d+\s*[|│]/.test(l)) put(...hit);
      continue;
    }
    // ESLint: the file on a line of its own, what is wrong with it under it.
    if (head && (m = l.match(/^\s+(\d+):(\d+)\s+(error|warning)\s+(.+?)(?:\s{2,}\S+)?\s*$/))) {
      put(head, m[1], m[2], m[3], m[4]);
      continue;
    }
    if (/^\S.*\.[A-Za-z]\w{0,9}$/.test(l) && !/\s{2}/.test(l)) head = l.trim();
    else if (!l.trim()) head = '';
  }
  return found;
}
