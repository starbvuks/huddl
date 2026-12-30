// For tests that look something up in the source itself: the same text however a formatter lays it out.
import { page } from '../src/http/page.mjs';

/** Styles on one line, with single spaces and no quotes around attribute values: `[data-hide~=pins] .pin { ... }`. */
export const flatCss = css =>
  css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/=\s*(["'])([\w-]+)\1\s*\]/g, '=$2]')
    .replace(/\s+/g, ' ');

/** The braces that follow `start` and everything in them. Throws when they are gone, so a renamed list is noticed. */
export function braces(source, start) {
  const from = source.indexOf(start);
  if (from < 0) throw new Error(`"${start}" is not in the source any more`);
  const open = source.indexOf('{', from + start.length);
  let depth = 0;
  for (let i = open; i >= 0 && i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}' && !--depth) return source.slice(open, i + 1);
  }
  throw new Error(`The braces after "${start}" never close`);
}
/** What the page gets when it asks for `/name`: `{ code, type, text }`, or null when Huddl has no such file. */
export async function given(name) {
  const got = { code: 0, type: '', text: '' },
    res = {
      writeHead(code, headers) {
        Object.assign(got, { code, type: headers['content-type'] });
        return res;
      },
      end(body) {
        got.text = String(body);
      },
    };
  return (await page({}, res, new URL(name, 'http://127.0.0.1/'))) ? got : null;
}
