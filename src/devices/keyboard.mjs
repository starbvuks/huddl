// Text as the keys of a US keyboard, which is how a simulator gets it. The numbers are those every USB keyboard sends.
const SHIFT = 0xe1,
  CMD = 0xe3,
  PLAIN = new Map([
    ...[...'abcdefghijklmnopqrstuvwxyz'].map((c, i) => [c, 4 + i]),
    ...[...'1234567890'].map((c, i) => [c, 30 + i]),
    ...[...'\n'].map(c => [c, 40]),
    ['\t', 43],
    [' ', 44],
    ...[...'-=[]\\'].map((c, i) => [c, 45 + i]),
    ...[...";'`,./"].map((c, i) => [c, 51 + i]),
  ]),
  SHIFTED = new Map([...'!@#$%^&*()_+{}|:"~<>?'].map((c, i) => [c, "1234567890-=[]\\;'`,./"[i]])),
  NAMED = { enter: 40, escape: 41, delete: 42 };
const tap = usage => [
    { type: 'down', usage },
    { type: 'up', usage },
  ],
  held = (mod, usage) => [{ type: 'down', usage: mod }, ...tap(usage), { type: 'up', usage: mod }];

/** Null when there is a letter no key has. */
export function keysFor(what, text = '') {
  if (what === 'paste') return held(CMD, PLAIN.get('v'));
  if (what !== 'text') return tap(NAMED[what]);
  const out = [];
  for (const c of text) {
    const low = c.toLowerCase();
    if (PLAIN.has(c)) out.push(...tap(PLAIN.get(c)));
    else if (/[A-Z]/.test(c)) out.push(...held(SHIFT, PLAIN.get(low)));
    else if (SHIFTED.has(c)) out.push(...held(SHIFT, PLAIN.get(SHIFTED.get(c))));
    else return null;
  }
  return out;
}
