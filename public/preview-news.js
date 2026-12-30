// What a page in the preview said, asked for and got, and how it is put to somebody who should fix it. Without a page of its own, so that it can be tested.
const MOST = 400;
export const news = () => ({
  logs: [],
  nets: new Map(),
  bad: 0,
  found: null,
  el: null,
  tried: new Map(),
  only: '',
  open: new Set(),
});
/** Something the page said. The same thing again is counted. */
export function heard(n, d) {
  const text = String(d.text ?? ''),
    level = ['info', 'warn', 'error', 'debug'].includes(d.level) ? d.level : 'info',
    last = n.logs.at(-1);
  if (level === 'error') n.bad++;
  if (last && last.text === text && last.level === level) return void last.n++;
  n.logs.push({ id: `l${++count}`, level, text, at: String(d.at ?? '').slice(0, 300), n: 1 });
  if (n.logs.length > MOST) n.logs.splice(0, n.logs.length - MOST);
}
let count = 0;
export function asked(n, d) {
  const old = n.nets.get(String(d.id)) ?? {},
    x = {
      ...old,
      id: String(d.id),
      url: String(d.url ?? ''),
      method: String(d.method ?? 'GET').slice(0, 10),
      kind: String(d.kind ?? '').slice(0, 20),
      status: d.status === undefined ? old.status : d.status === null ? null : +d.status,
      ms: Number.isFinite(d.ms) ? d.ms : old.ms,
      size: Number.isFinite(d.size) ? d.size : old.size,
      body: d.body ? String(d.body) : old.body,
      type: d.type ? String(d.type) : old.type,
    };
  // A picture that did not come was already counted when the page complained.
  if (fails(x) && !fails(old) && !d.heard) n.bad++;
  n.nets.set(x.id, x);
  if (n.nets.size > MOST) n.nets.delete(n.nets.keys().next().value);
}
export const fails = x => x.status === 0 || x.status >= 400;

/* ---------- words ---------- */
export const WHAT = {
  contrast: ['Hard to read', 'Text and what is behind it are too close in colour'],
  alt: ['Pictures without words', 'Nobody who cannot see them knows what they show'],
  name: ['Buttons without a name', 'A screen reader only says "button"'],
  label: ['Fields without a label', 'It is not said what goes in there'],
  small: ['Too small to hit', 'Under 24 by 24 pixels'],
  wide: ['Wider than the screen', 'The page can be pushed sideways'],
  order: ['Headings out of order', 'A level is left out'],
  tab: ['Its own order for the Tab key', 'It jumps around the page'],
  twice: ['The same id more than once', ''],
  lang: ['The language of the page is not said', ''],
  title: ['The page has no title', ''],
  viewport: ['Not made for phones', 'The viewport tag is missing'],
};
const RANK = Object.keys(WHAT);
export const bytes = n => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : n >= 1e3 ? `${Math.round(n / 1e3)} KB` : `${n} B`),
  time = ms => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`);
export const kindsOf = l =>
  [...Map.groupBy(l, x => x.what)].filter(([k]) => WHAT[k]).sort((a, b) => RANK.indexOf(a[0]) - RANK.indexOf(b[0]));

/* ---------- what goes to somebody ---------- */
export const sayLog = (n, id, where) => {
  const x = n.logs.find(x => x.id === id);
  return (
    x && {
      text: 'Find out why the page says this, and fix it.',
      about: `On ${where}:\n${x.text}${x.at ? `\nat ${x.at}` : ''}`.slice(0, 1200),
    }
  );
};
export const sayNet = (n, id, where) => {
  const x = n.nets.get(id);
  return (
    x && {
      text: 'This request fails. Find out why, and fix it.',
      about:
        `On ${where}:\n${x.method} ${x.url}\n${x.status ? `answered ${x.status}` : 'got no answer'}${x.body ? `\n${x.body}` : ''}`.slice(
          0,
          1200,
        ),
    }
  );
};
export const sayFound = (n, where) => ({
  text: 'These make the page hard to use for some people. Fix them.',
  about: `On ${where}:\n${kindsOf(n.found ?? [])
    .map(
      ([k, l]) =>
        `${WHAT[k][0]}: ${l
          .slice(0, 8)
          .map(x => [x.path, x.more].filter(Boolean).join(' '))
          .join('; ')}${l.length > 8 ? ` and ${l.length - 8} more` : ''}`,
    )
    .join('\n')}`.slice(0, 1200),
});
export function sayEl(n, words, where) {
  const e = n.el,
    tried = [...n.tried].map(([k, [a, b]]) => `${k}: ${a} → ${b}`);
  if (!e || (!words.trim() && !tried.length)) return null;
  return {
    text: words.trim() || 'I tried this out in the preview. Make it so.',
    about: [
      `${e.text || e.name ? `“${(e.text || e.name).slice(0, 80)}”` : `A ${e.tag}`} on ${where}`,
      e.file || e.names.length ? `In ${[e.file, e.names.join(' in ')].filter(Boolean).join(', ')}` : '',
      ...(tried.length ? ['Tried out:', ...tried] : []),
      e.path,
      e.html,
    ]
      .filter(Boolean)
      .join('\n')
      .slice(0, 1200),
  };
}
