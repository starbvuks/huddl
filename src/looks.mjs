// Does a command only look? Then it needs no yes. Anything this cannot read for certain counts as doing something.
const PLAIN = new Set(
  'pwd ls cat head tail wc grep egrep fgrep stat du df echo printf which basename dirname realpath readlink uname whoami cut tr nl diff cmp comm jq true false test [ cd sw_vers md5 shasum sha256sum Get-ChildItem Get-Content Select-String Get-Location Test-Path Resolve-Path'.split(
    ' ',
  ),
);
const GIT = new Set(
  'status log diff show rev-parse ls-files ls-tree blame describe shortlog cat-file merge-base'.split(' '),
);
const flag = (args, r) => args.some(a => r.test(a));
const ONLY = {
  sort: a => !flag(a, /^(-[a-zA-Z]*[oST]|--(o|c|t|files0))/),
  uniq: a => a.every(x => /^-[cdui]+$/.test(x)),
  date: a => a.every(x => x.startsWith('+') || x === '-u'),
  hostname: a => !a.length,
  tree: a => !flag(a, /^(-[a-zA-Z]*[oR]|--output)/),
  rg: a => !flag(a, /^(--pre|--hostname-bin|--search-zip|-[a-zA-Z]*z)/),
  command: a => /^-[vV]$/.test(a[0]),
  type: () => true,
  sed: a => a[0] === '-n' && /^[\d,$p; ]+$/.test(a[1] ?? '') && !flag(a.slice(2), /^-/),
  find: a => !flag(a, /^-(exec|ok|delete|fprint|fls|files0)/),
  // Asking a page on this machine, which is how anyone checks what they are building. Never Huddl itself, never sending anything.
  curl: a => {
    let n = 0;
    for (let i = 0; i < a.length; i++) {
      const x = a[i];
      if (/^(-[sSfiIvk]+|--(silent|show-error|fail|include|head|verbose|compressed))$/.test(x)) continue;
      if (/^(-m|--max-time|--connect-timeout|--noproxy)$/.test(x)) {
        i++;
        continue;
      }
      if (/^(-o|--output)$/.test(x)) {
        if (a[++i] !== '/dev/null') return false;
        continue;
      }
      if (/^(-w|--write-out)$/.test(x)) {
        if (/output|^@/.test(a[++i] ?? '')) return false;
        continue;
      }
      const p = x.match(/^http:\/\/(?:127\.0\.0\.1|localhost)(?::(\d+))?(?:\/[\w./?&=%~+-]*)?$/);
      if (!p || [4749, +process.env.IDEA_ROOM_PORT].includes(+(p[1] ?? 80))) return false;
      n++;
    }
    return n > 0;
  },
  git: a => {
    while (a[0] === '-C' || a[0] === '--no-pager') a = a.slice(a[0] === '-C' ? 2 : 1);
    const [sub, ...r] = a;
    if (flag(r, /^(--output|--ext-diff|--textconv|--filters|-O|--open)/)) return false;
    return (
      GIT.has(sub) ||
      (sub === 'branch' && r.every(x => /^(--show-current|--list|-a|-r|-v|-vv|--all)$/.test(x))) ||
      (sub === 'remote' && (!r.length || (r.length === 1 && r[0] === '-v'))) ||
      (sub === 'worktree' && r[0] === 'list')
    );
  },
};
export function looks(command) {
  const s = String(command).replace(/\s(?:[12&]?>{1,2}\s*\/dev\/null|2>&1)(?=\s|$|[;|&])/g, ' '),
    parts = [[]];
  let word = null;
  if (/\\['"\n\r]|\$['"({]|`|\r/.test(s)) return false;
  const end = () => {
    if (word !== null) parts.at(-1).push(word);
    word = null;
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "'" || c === '"') {
      const to = s.indexOf(c, i + 1);
      if (to < 0) return false;
      word = (word ?? '') + s.slice(i + 1, to);
      i = to;
    } else if (c === '\\') {
      word = (word ?? '') + (s[++i] ?? '');
    } else if (c === '\n' || c === ';' || c === '|') {
      end();
      if (s[i + 1] === '|' && c === '|') i++;
      else if (c === '|' && s[i + 1] === '&') return false;
      parts.push([]);
    } else if (c === '&') {
      if (s[i + 1] !== '&') return false;
      end();
      i++;
      parts.push([]);
    } else if (/\s/.test(c)) end();
    else if ('<>()'.includes(c) || ((c === '#' || c === '=') && word === null)) return false;
    else word = (word ?? '') + c;
  }
  end();
  const said = parts.filter(p => p.length);
  return (
    !!said.length && said.every(([name, ...args]) => PLAIN.has(name) || (Object.hasOwn(ONLY, name) && ONLY[name](args)))
  );
}
