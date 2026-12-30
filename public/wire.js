// What goes over the line between a device and the page: the pieces of its picture, and keys by their number. Nothing here knows about a window, so a test can ask it.
// Keys by where they are on the keyboard, as a simulator wants them.
const CODES = {
  Enter: 40,
  Escape: 41,
  Backspace: 42,
  Tab: 43,
  Space: 44,
  Minus: 45,
  Equal: 46,
  BracketLeft: 47,
  BracketRight: 48,
  Backslash: 49,
  Semicolon: 51,
  Quote: 52,
  Backquote: 53,
  Comma: 54,
  Period: 55,
  Slash: 56,
  CapsLock: 57,
  Delete: 76,
  ArrowRight: 79,
  ArrowLeft: 80,
  ArrowDown: 81,
  ArrowUp: 82,
  ControlLeft: 224,
  ShiftLeft: 225,
  AltLeft: 226,
  MetaLeft: 227,
  ControlRight: 228,
  ShiftRight: 229,
  AltRight: 230,
};
export const usageOf = code =>
  CODES[code] ??
  (/^Key[A-Z]$/.test(code) ? 4 + code.charCodeAt(3) - 65 : /^Digit\d$/.test(code) ? 30 + ((+code[5] + 9) % 10) : null);
/** The pieces of a stream: [length][kind][bytes], however they were cut on the way. */
export function cutter(take) {
  let rest = new Uint8Array(0);
  return chunk => {
    const all = rest.length ? new Uint8Array(rest.length + chunk.length) : chunk;
    if (rest.length) {
      all.set(rest);
      all.set(chunk, rest.length);
    }
    let at = 0;
    const view = new DataView(all.buffer, all.byteOffset, all.length);
    while (all.length - at >= 5) {
      const n = view.getUint32(at);
      if (all.length - at < 4 + n) break;
      take(all[at + 4], all.subarray(at + 5, at + 4 + n));
      at += 4 + n;
    }
    rest = all.slice(at);
  };
}
