// What deserves a second look: a step with one of these risks asks every time, whatever was allowed before.
import path from 'node:path';
import { inside } from './native.mjs';
import { HOME, placeOf } from './platform.mjs';
import { SECRET } from './redact.mjs';

const RISKS = [
  [
    /(^|[\s;&|(/])(rm|rmdir|unlink|shred|trash|srm|truncate)\s|\s-delete\b|\bgit\s+(clean|checkout\s+--|restore|stash\s+drop|branch\s+-D)|--hard\b|\bdrop\s+(table|database)|\bdiskutil\b|\bdd\s+if|(unlink|rmtree|rmSync|removedirs)\b/i,
    'Can delete things',
  ],
  [/(^|[\s;&|(])(sudo|doas)\b|with administrator privileges/i, 'Asks for admin rights'],
  [
    /\|\s*(ba|z)?sh\b|\b(npm|pnpm|yarn|bun)\s+(i|install|add|ci)\b|\b(npx|bunx|uvx)\b|\bpip3?\s+install|\bbrew\s+(install|upgrade|uninstall)|\b(cargo|gem|go)\s+install/i,
    'Installs or runs something from the internet',
  ],
  [
    /\bgit\s+push|\bgh\s+(pr|issue|release|repo|api|gist)|\b(npm|cargo)\s+publish|\b(vercel|netlify|wrangler|fly)\b|\b(scp|rsync|ssh|rclone)\b/i,
    'Sends something out of this Mac',
  ],
  [
    /\b(kill|killall|pkill|launchctl|shutdown|reboot|osascript|defaults\s+write|crontab|csrutil|tccutil)\b/i,
    'Can stop or change apps and settings',
  ],
  [
    /(^|[\s;&|({'"])(Remove-Item|ri|del|erase|rd|Clear-Content|Clear-RecycleBin|Format-Volume|Clear-Disk|Remove-ItemProperty)(\s|$)|\.Delete\(/i,
    'Can delete things',
  ],
  [/-Verb\s+RunAs|\brunas\b|\bgsudo\b/i, 'Asks for admin rights'],
  [
    /\b(iex|Invoke-Expression)\b|\b(winget|choco|scoop)\s+(install|upgrade|uninstall)|\bInstall-(Module|Package|Script)|\bmsiexec\b|DownloadFile|DownloadString|Start-BitsTransfer/i,
    'Installs or runs something from the internet',
  ],
  [
    /\b(Invoke-WebRequest|Invoke-RestMethod|iwr|irm)\b.*(-Method\s+(Post|Put|Patch|Delete)|-Body|-InFile)|Send-MailMessage/i,
    'Sends something out of this Mac',
  ],
  [
    /\b(Stop-Process|spps|taskkill|Stop-Service|Set-Service|Stop-Computer|Restart-Computer|Set-ExecutionPolicy|Set-ItemProperty|New-ItemProperty|schtasks|Register-ScheduledTask|bcdedit|netsh|setx|sc\.exe)\b|\breg(\.exe)?\s+(add|delete|import)|-EncodedCommand|\s-enc\s/i,
    'Can stop or change apps and settings',
  ],
  [SECRET, 'Touches passwords or keys'],
];
export const ITSELF = 'Touches this room itself';

const HUDDL = port =>
  new RegExp(
    `(127\\.0\\.0\\.1|localhost|0\\.0\\.0\\.0|\\[::1\\]):${port}|idea-room/workspace(?!/empty(?![\\w.-])(?![^\\s"']*\\.\\.))|AppData[%}]?[\\\\/]+((Roaming|(Local[\\\\/]+)?Programs)[\\\\/]+)?Huddl|Huddl\\.exe|Idea Room\\.app|\\bHuddl\\.app\\b|(-a|application|process|p?kill(all)?(\\s+-\\S+)*)\\s+["'\\\\]*(Huddl|Idea Room)\\b`,
    'i',
  );
/** Whether a text points at Huddl itself: its address, its records or its own program. */
export const aimsHere = (text, port) => HUDDL(port).test(text);

// Curl only counts when it carries something along, and to somewhere else than this computer.
const NEARBY = /^(https?:\/\/)?(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(:\d+)?([/?#]|$)/i,
  sends = text =>
    text.split(/[;|\n]|&&/).some(c => {
      if (
        !/\bcurl\b/.test(c) ||
        !/\s(-[a-zA-Z]*[dFT]|--(data|json|form|upload-file)|(-X|--request)[\s=]*(POST|PUT|PATCH|DELETE))/.test(c)
      )
        return false;
      const to = c.match(/\b(https?:\/\/|localhost\b|127\.0\.0\.1|[\w-]+(\.[\w-]+)+(?=[:/]))[^\s'"]*/g) ?? [];
      return !to.length || /\$/.test(c) || !to.every(u => NEARBY.test(u));
    });
/** What a command or another text could do. `near` is where to look for Huddl itself, when that is not the text as it is. */
export const risks = (text, port, near = text) => [
  ...new Set([
    ...RISKS.filter(([r]) => r.test(text)).map(r => r[1]),
    ...(sends(text) ? ['Sends something out of this Mac'] : []),
  ]),
  ...(aimsHere(near, port) ? [ITSELF] : []),
];

const slashes = s => s.replace(/\\+/g, '/');
/**
 * The risks of a command in a folder.
 *
 * A thread without a folder works in an empty place next to the saved chats, and the pictures sent in it lie there too:
 * neither counts as touching the room, as long as nothing climbs out.
 *
 * Its own folder has another name and other slashes on Windows. Both are read as the Mac name, so one rule holds for both.
 */
export function reach(desk, t, command, dir) {
  const own = `attachments/${t.id.slice(0, 8)}`,
    WS = 'idea-room/workspace',
    data = slashes(desk.data).toLowerCase(),
    plain = s => {
      if (!desk.win) return s.replaceAll('\\ ', ' ');
      let r = slashes(s),
        i;
      while ((i = r.toLowerCase().indexOf(data)) >= 0) r = r.slice(0, i) + WS + r.slice(i + data.length);
      return r;
    };
  const c = plain(command),
    d = plain(String(dir ?? '')),
    near = c.includes(own) || inside(dir, desk.data) || d.includes(WS),
    up = near && /(^|[\s"'=/])\.\.([/\s"']|$)/.test(c);
  return risks(`${command} ${dir}`, desk.port, `${c.replaceAll(`${WS}/${own}`, 'own')} ${up ? WS : d}`);
}
/** The risks of changing a file. */
export function fileRisks(desk, t, file) {
  return [
    ...(aimsHere(file, desk.port) ? [ITSELF] : []),
    ...(SECRET.test(file) ? ['Touches passwords or keys'] : []),
    ...(inside(file, t.meta.folder && placeOf(t.meta.folder)) ||
    (file.startsWith(HOME + path.sep) &&
      !['Library', 'AppData'].some(d => file.startsWith(path.join(HOME, d) + path.sep)))
      ? []
      : ['Outside your own folders']),
    ...(/\/(\.zshrc|\.zshenv|\.zprofile|\.gitconfig|LaunchAgents\/.*|\.git\/.*|CLAUDE\.md|AGENTS\.md|profile\.ps1|Startup\/.*)$/i.test(
      file.replaceAll('\\', '/'),
    )
      ? ['Changes how this Mac or your AI tools behave']
      : []),
  ];
}
