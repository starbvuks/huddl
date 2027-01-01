// A server Huddl started itself, so the user sees the version that is there now. Its command never ends by itself: it counts as well as soon as the address answers, and it makes room for the next one.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
const WIN = process.platform === 'win32',
  wait = ms => new Promise(r => setTimeout(r, ms)),
  ask = (cmd, args) =>
    new Promise(r =>
      execFile(cmd, args, { timeout: 5000, windowsHide: true }, (_, out) => r(String(out ?? '').trim())),
    );

/** Whether anything at all answers there. What it says does not matter. */
export const answers = url =>
  new Promise(yes => {
    let u;
    try {
      u = new URL(url);
    } catch {
      return yes(false);
    }
    const q = (u.protocol === 'https:' ? https : http).get(u, { timeout: 1500, agent: false }, r => {
      r.destroy();
      yes(true);
    });
    q.on('timeout', () => q.destroy(new Error('late')));
    q.on('error', () => yes(false));
  });

// Whether the one that answers there was started by this command, and is not somebody else's who had the address before.
async function from(url, pid) {
  if (WIN) return true;
  const { port, protocol } = new URL(url),
    pids = await ask(existsSync('/usr/sbin/lsof') ? '/usr/sbin/lsof' : 'lsof', [
      '-nP',
      '-t',
      `-iTCP:${port || (protocol === 'https:' ? 443 : 80)}`,
      '-sTCP:LISTEN',
    ]);
  if (!pids) return false;
  return (await ask('ps', ['-o', 'pgid=', '-p', pids.split('\n').join(',')])).split('\n').some(g => +g === pid);
}

/** Resolves once what `pid` started answers there. `over` says that nobody waits any more. */
export async function up(url, pid, over = () => false) {
  while (!over()) {
    if ((await answers(url)) && (await from(url, pid))) return !over();
    await wait(300);
  }
  return false;
}

// A number can belong to another program by now, also after a restart of Huddl. Only the very command Huddl started is ever stopped.
async function ours({ pid, command }) {
  if (!(pid > 1) || !command) return false;
  if (WIN)
    return (
      await ask('powershell', [
        '-NoProfile',
        '-Command',
        `(Get-CimInstance Win32_Process -Filter "ProcessId=${+pid}").CommandLine`,
      ])
    ).includes(command);
  const m = /^\s*(\d+)\s+([\s\S]*)$/.exec(await ask('ps', ['-ww', '-o', 'pgid=,command=', '-p', String(+pid)]));
  return !!m && +m[1] === pid && m[2].includes(command);
}

/** Stops what Huddl started, with everything that belongs to it. True when it was there. */
export async function down(it) {
  if (!it || !(await ours(it))) return false;
  if (WIN) {
    await ask('taskkill', ['/pid', String(it.pid), '/T', '/F']);
    return true;
  }
  const say = s => {
    try {
      process.kill(-it.pid, s);
      return true;
    } catch {
      return false;
    }
  };
  say('SIGTERM');
  for (let i = 0; i < 30 && say(0); i++) await wait(100);
  if (say(0)) {
    say('SIGKILL');
    await wait(200);
  }
  return true;
}
