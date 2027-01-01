import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { closesAll, commands } from '../src/closes.mjs';

const asked = [];
// Stands in for pgrep: one letter, a dot or nothing fits every app.
const look = async args => {
  asked.push(args);
  const wide = args.some(a => a.length < 2 || a === '.*' || a === 'Applications');
  return {
    own: args.includes('huddl-engine'),
    apps: wide ? ['Finder', 'Dock', 'Mail', 'Notes'] : [],
    names: wide ? 300 : 1,
  };
};
const why = (c, o) => closesAll(c, { win: false, look, ...o });

test('what would close everything is found', async () => {
  for (const c of [
    'pkill -f "node server.mjs" -u me -n -x s',
    'pkill -f .',
    'sleep 1; sudo pkill -9 -f ".*"',
    'pkill -u $USER',
    'X=; pkill -f "$X"',
    'pkill -f $(cat name)',
    'killall -u me',
    'killall -m .',
    'pkill huddl-engine',
    'kill -9 -1',
    'kill -- -1',
    'ps ax -o pid= | xargs kill -9',
    'kill $(ps -A -o pid=)',
    'cd /tmp && bash -c "pkill -f Applications"',
    `osascript -e 'tell application "System Events" to set l to name of every process whose background only is false' -e 'repeat with a in l' -e 'quit application a' -e 'end repeat'`,
    `osascript -e 'tell application "System Events" to log out'`,
    'launchctl bootout gui/501',
    'sudo shutdown -h now',
    'bash <<EOF\npkill -f .\nEOF',
  ])
    assert.ok(await why(c), c);
  for (const c of [
    'Get-Process | Stop-Process -Force',
    'Stop-Process -Name *',
    'taskkill /F /FI "USERNAME eq me"',
    'taskkill /F /IM *',
    'Restart-Computer',
    'powershell -Command "Get-Process | Stop-Process"',
    'shutdown.exe /r',
  ])
    assert.ok(await why(c, { win: true }), c);
});
test('stopping one thing goes ahead', async () => {
  for (const c of [
    'kill 4711',
    'kill -9 4711 4712',
    'kill -1 4711',
    'kill $(lsof -tiTCP:5173 -sTCP:LISTEN)',
    'pkill -f "vite --port 5173"',
    'pkill -9 -f vite 2>/dev/null; npm run dev',
    'killall Dock',
    "ps aux | grep vite | awk '{print $2}' | xargs kill",
    'launchctl bootout gui/501 ~/Library/LaunchAgents/me.plist',
    'launchctl bootout gui/501/me.server',
    `osascript -e 'tell application "Notes" to quit'`,
    'grep -rn "pkill -f ." src',
    'echo "do not reboot"; git commit -m "Never kill -9 -1"',
    'cat > notes.md <<EOF\npkill -f .\nreboot\nEOF',
    'ssh box reboot',
    'systemctl --user restart thing',
    'npm run halt-check',
  ])
    assert.equal(await why(c), '', c);
  for (const c of [
    'Stop-Process -Id 4711',
    'Get-Process node | Stop-Process',
    'taskkill /PID 4711 /F',
    'taskkill /IM node.exe /F',
  ])
    assert.equal(await why(c, { win: true }), '', c);
});
test('a script is read before it runs', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'closes-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(path.join(dir, 'stop.sh'), '#!/bin/sh\n# clean up\npkill -f . || true\n');
  await writeFile(path.join(dir, 'fine.sh'), 'kill "$(cat pid)"\n');
  assert.ok(await why('./stop.sh', { cwd: dir }));
  assert.ok(await why('zsh stop.sh', { cwd: dir }));
  assert.equal(await why('sh fine.sh', { cwd: dir }), '');
});
test('a line is read as its commands', () => {
  assert.deepEqual(
    commands('a "b c" && d $(e f) | g', false).map(c => c.words),
    [['a', 'b c'], ['e', 'f'], ['d', '$()'], ['g']],
  );
});
