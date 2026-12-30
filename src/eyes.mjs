// What one of the models is told about a page besides the picture of it: what went wrong while it loaded, and the facts about one element.
// The same helper that works in the preview (public/preview-inside.js) listens along, on a page nobody sees.
import { readFileSync } from 'node:fs';

let helper;
export const LISTEN = () =>
  `window.__huddlSees = [];\n${(helper ??= readFileSync(new URL('../public/preview-inside.js', import.meta.url), 'utf8'))}`;
/** Asked at the end, in the page itself. `on` is a selector or the words on the element. */
export const TELL = on => `const l = window.__huddlSees; if (!Array.isArray(l)) return '';
const logs = l.filter(d => d.log && /error|warn/.test(d.log.level)).map(d => [d.log.level, d.log.text, d.log.at]),
  nets = new Map(l.filter(d => d.net).map(d => [d.net.id, d.net]));
return JSON.stringify({
  logs: logs.slice(0, 40),
  nets: [...nets.values()].filter(n => n.status === 0 || n.status >= 400).slice(0, 20).map(n => [n.method, n.url, n.status, n.body]),
  el: ${on ? `l.about(${JSON.stringify(String(on).slice(0, 300))})` : 'undefined'},
});`;

const line = (s, n) =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);
/** As few words as say it. Everything in here comes out of the page. */
export function heard(json, on) {
  let d;
  try {
    d = JSON.parse(json);
  } catch {
    return '';
  }
  const count = new Map();
  for (const [level, text, at] of d.logs ?? []) {
    const k = `${level === 'warn' ? 'warning' : 'error'}: ${line(text, 300)}${at ? ` (${line(at, 120)})` : ''}`;
    count.set(k, (count.get(k) ?? 0) + 1);
  }
  const logs = [...count].map(([k, n]) => (n > 1 ? `${k} ×${n}` : k)),
    nets = (d.nets ?? []).map(
      ([how, url, status, body]) =>
        `${line(how, 8)} ${line(url, 200)} ${status ? `answered ${+status}` : 'did not come'}${body ? `: ${line(body, 160)}` : ''}`,
    ),
    list = (name, l, most) =>
      l.length ? [`${name}:`, ...l.slice(0, most), ...(l.length > most ? [`and ${l.length - most} more`] : [])] : [],
    e = d.el;
  return [
    ...list('In its console', logs, 8),
    ...list('Requests that failed', nets, 8),
    ...(on && !e ? [`Nothing on it is "${line(on, 60)}".`] : []),
    ...(e
      ? [
          `${line(e.path, 200)}${e.text ? ` "${line(e.text, 80)}"` : ''}${e.file ? `, in ${line(e.file, 200)}` : ''}`,
          `box ${e.box.x},${e.box.y} ${e.box.w}×${e.box.h}, padding ${e.padding.join(' ')}, margin ${e.margin.join(' ')}`,
          [
            e.box.w && e.box.h ? '' : 'not to be seen at this size',
            line(e.role, 30),
            e.name ? `read out as "${line(e.name, 80)}"` : e.focus ? 'without a name for a screen reader' : '',
            e.contrast ? `contrast ${e.contrast.ratio} (needs ${e.contrast.need})` : '',
          ]
            .filter(Boolean)
            .join(', '),
          Object.entries(e.style)
            .filter(([, v]) => v && !/^(none|normal|auto|0px|1|row|transparent|static|start|0px none.*)$/.test(v))
            .map(([k, v]) => `${k}: ${line(v, 120)}`)
            .join('; '),
        ]
      : []),
  ]
    .filter(Boolean)
    .join('\n');
}
