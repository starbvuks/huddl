// The room's tools for an agent that only takes tools it can start itself. It passes each line on to the room's address and the answer back, and does nothing else.
// Started by the agent: node bridge.mjs http://127.0.0.1:PORT/desk/…
import http from 'node:http';

const door = process.argv[2] ?? '';
if (!/^http:\/\/127\.0\.0\.1:\d+\/desk\/[\w-]+$/.test(door)) process.exit(2);
let open = 0,
  over = false,
  rest = '';
const say = m => process.stdout.write(`${JSON.stringify(m)}\n`),
  done = () => {
    open--;
    if (over && !open) process.exit(0);
  };
process.stdout.on('error', () => process.exit(0));
// No time limit: a tool can wait for the person at the computer.
function pass(line) {
  let m;
  try {
    m = JSON.parse(line);
  } catch {
    return;
  }
  if (!m || typeof m !== 'object') return;
  open++;
  let told = false; // a line that breaks can say so twice
  const fail = () => {
    if (told) return;
    told = true;
    if (m.id !== undefined)
      say({ jsonrpc: '2.0', id: m.id, error: { code: -32000, message: 'Huddl does not answer right now.' } });
    done();
  };
  const body = Buffer.from(JSON.stringify(m));
  const ask = http.request(
    door,
    { method: 'POST', headers: { 'content-type': 'application/json', 'content-length': body.length } },
    r => {
      const parts = [];
      r.on('data', d => parts.push(d));
      r.on('error', fail);
      r.on('end', () => {
        if (told) return;
        let answer = null;
        if (m.id !== undefined)
          try {
            answer = JSON.parse(Buffer.concat(parts).toString('utf8'));
          } catch {
            return fail();
          }
        told = true;
        if (answer) say(answer);
        done();
      });
    },
  );
  ask.on('error', fail);
  ask.end(body);
}
process.stdin.setEncoding('utf8');
process.stdin.on('data', d => {
  const l = (rest + d).split('\n');
  rest = l.pop() ?? '';
  for (const x of l) if (x.trim()) pass(x);
});
process.stdin.on('end', () => {
  over = true;
  if (!open) process.exit(0);
});
