// The difference between two texts, line by line, with three lines around each change. Works the same on every computer.
export function diffOf(was, next, around = 3) {
  const lines = s => {
      if (s === '') return [];
      const l = s.split('\n');
      if (l.at(-1) === '') l.pop();
      return l;
    },
    a = lines(was),
    b = lines(next);
  let top = 0,
    end = 0;
  while (top < a.length && top < b.length && a[top] === b[top]) top++;
  while (end < a.length - top && end < b.length - top && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const x = a.slice(top, a.length - end),
    y = b.slice(top, b.length - end),
    n = x.length,
    m = y.length,
    ops = a.slice(0, top).map(l => [' ', l]);
  if (n * m > 4e6)
    ops.push(...x.map(l => ['-', l]), ...y.map(l => ['+', l])); // too much to compare closely: all of the old, then all of the new
  else {
    const w = m + 1,
      best = new Uint32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--)
        best[i * w + j] =
          x[i] === y[j] ? best[(i + 1) * w + j + 1] + 1 : Math.max(best[(i + 1) * w + j], best[i * w + j + 1]);
    let i = 0,
      j = 0;
    while (i < n || j < m)
      if (i < n && j < m && x[i] === y[j]) {
        ops.push([' ', x[i]]);
        i++;
        j++;
      } else if (i < n && (j >= m || best[(i + 1) * w + j] >= best[i * w + j + 1])) ops.push(['-', x[i++]]);
      else ops.push(['+', y[j++]]);
  }
  ops.push(...a.slice(a.length - end).map(l => [' ', l]));
  const keep = new Uint8Array(ops.length);
  ops.forEach(([k], i) => {
    if (k !== ' ') keep.fill(1, Math.max(0, i - around), i + around + 1);
  });
  const out = [];
  let o = 1,
    c = 1;
  for (let i = 0; i < ops.length; ) {
    if (!keep[i]) {
      o++;
      c++;
      i++;
      continue;
    }
    let e = i;
    while (e < ops.length && keep[e]) e++;
    const part = ops.slice(i, e),
      l = part.filter(([k]) => k !== '+').length,
      r = part.filter(([k]) => k !== '-').length;
    out.push(`@@ -${l ? o : o - 1},${l} +${r ? c : c - 1},${r} @@`, ...part.map(([k, t]) => k + t));
    o += l;
    c += r;
    i = e;
  }
  return out.join('\n');
}
