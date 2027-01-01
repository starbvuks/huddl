// Reading what a tool writes, message by message.
import { StringDecoder } from 'node:string_decoder';

// One message to a line, and a line ends only at \n: Node's own reader also breaks at two rare signs that may stand inside a text.
// Whatever else a tool prints there, a greeting, half a line, a bare number, is passed over. So is a line longer than any message.
const LONGEST = 64e6;
export const readJson = (stream, fn, longest = LONGEST) => {
  const text = new StringDecoder('utf8');
  let parts = [],
    size = 0;
  const line = () => {
    const l = size > longest ? '' : parts.join('').trim();
    parts = [];
    size = 0;
    if (l[0] !== '{') return;
    let m;
    try {
      m = JSON.parse(l);
    } catch {
      return;
    }
    fn(m);
  };
  stream.on('data', d => {
    const l = (typeof d === 'string' ? d : text.write(d)).split('\n');
    for (let i = 0; i < l.length; i++) {
      if (i) line();
      size += l[i].length;
      if (size > longest) parts = [];
      else if (l[i]) parts.push(l[i]);
    }
  });
  stream.on('end', line);
};
