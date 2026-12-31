// What deserves a second look: a step with one of these risks asks every time, whatever was allowed before.
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { inside } from './native.mjs';
import { HOME, WIN, placeOf, words } from './platform.mjs';
import { SECRET } from './redact.mjs';

const SENDS = words('Sends something out of this Mac'),
  // On Windows a program is often called by its whole name: npm.cmd, pip.exe.
  EXE = '(?:\\.(?:cmd|exe|bat|ps1))?';
const RISKS = [
  [
    /(^|[\s;&|(/])(rm|rmdir|unlink|shred|trash|srm|truncate)\s|\s-delete\b|\bgit\s+(clean|checkout\s+--|restore|stash\s+drop|branch\s+-D)|--hard\b|\bdrop\s+(table|database)|\bdiskutil\b|\bdd\s+if|(unlink|rmtree|rmSync|removedirs)\b/i,
    'Can delete things',
  ],
  [/(^|[\s;&|(])(sudo|doas)\b|with administrator privileges/i, 'Asks for admin rights'],
  [
    new RegExp(
      `\\|\\s*(ba|z)?sh\\b|\\b(npm|pnpm|yarn|bun)${EXE}\\s+(i|install|add|ci)\\b|\\b(npx|bunx|uvx)\\b|\\bpip3?${EXE}\\s+install|\\bbrew\\s+(install|upgrade|uninstall)|\\b(cargo|gem|go)${EXE}\\s+install`,
      'i',
    ),
    'Installs or runs something from the internet',
  ],
  [
    /\bgit\s+push|\bgh\s+(pr|issue|release|repo|api|gist)|\b(npm|cargo)\s+publish|\b(vercel|netlify|wrangler|fly)\b|\b(scp|rsync|ssh|rclone)\b/i,
    SENDS,
  ],
  [
    /\b(kill|killall|pkill|launchctl|shutdown|reboot|osascript|defaults\s+write|crontab|csrutil|tccutil)\b/i,
    'Can stop or change apps and settings',
  ],
  // The same on Windows: PowerShell with its short names, cmd, and the programs that come with it.
  [
    /(^|[\s;&|({'"])((Remove-Item|ri|del|erase|rd|Clear-Content|Clear-Item|Clear-RecycleBin|Format-Volume|Clear-Disk|Initialize-Disk)(?=[\s/]|$)|Remove-(?!Variable|Module|Job|Event|TypeData|PSBreakpoint|PSSession)\w+|format(\.com)?\s+[a-z]:|(diskpart|cipher)(\.exe)?(\s|$))|(\.|::)Delete\w*\(|\brobocopy\b[^\n;|]*\/(mir|purge|mov|move)\b|\b(vssadmin|wbadmin|wmic)\b[^\n;|]*\bdelete\b/i,
    'Can delete things',
  ],
  [/-Verb[\s:]+['"]?RunAs|\brunas\b|\bgsudo\b/i, 'Asks for admin rights'],
  [
    /\b(iex|Invoke-Expression)\b|\|\s*(powershell|pwsh|cmd)\b|\b(winget|choco|scoop)(\.exe)?\s+(install|upgrade|update|uninstall|add|import)|\b(Install|Update)-(Module|Package|Script|PSResource)|\bAdd-AppxPackage|\bmsiexec\b|Download(File|String|Data)|Start-BitsTransfer|\bbitsadmin\b|\bcertutil\b[^\n;|]*[-/]urlcache|\b(mshta|regsvr32)\b|\bwsl(\.exe)?\s+--install|\bdotnet\s+tool\s+install/i,
    'Installs or runs something from the internet',
  ],
  [/Send-MailMessage|\.(Upload(File|String|Data|Values)|PostAsync|PutAsync)\(/i, SENDS],
  [
    /\b(Stop-Process|spps|taskkill|(Stop|Restart|Suspend|Set|New)-Service|Stop-Computer|Restart-Computer|Rename-Computer|logoff|Set-ExecutionPolicy|(Set|New|Rename)-ItemProperty|schtasks|(Register|Set|Unregister|Disable|Enable)-ScheduledTask|bcdedit|netsh|setx|sc\.exe|Set-Acl|icacls|takeown|powercfg|dism|(Set|Add)-MpPreference|(New|Set|Enable|Disable)-NetFirewall\w+|(New|Set|Enable|Disable)-LocalUser|Add-LocalGroupMember|SetEnvironmentVariable)\b|\bsc\s+(stop|start|delete|config|create)\b|\bnet(\.exe)?\s+(user|localgroup|stop|start|share|accounts)\b|\breg(\.exe)?\s+(add|delete|import|load|unload|restore|copy)|\b(New|Set|Copy|Move|Rename)-Item\b[^\n;|]*\bHK(CU|LM|CR|U)\b|\bwmic\b[^\n;|]*\b(call|set|create)\b|\battrib\b[^\n;|]*\s[+-][rahs]\b|\b(powershell|pwsh)(\.exe)?\b[^\n;|]*\s[-/]e(c|nc\w*)?\s|-EncodedCommand|\s-enc\s/i,
    'Can stop or change apps and settings',
  ],
  [SECRET, 'Touches passwords or keys'],
];
export const ITSELF = 'Touches this room itself';

const HUDDL = port =>
  new RegExp(
    `(127\\.0\\.0\\.1|localhost|0\\.0\\.0\\.0|\\[::1\\]):${port}|idea-room/workspace(?!/empty(?![\\w.-])(?![^\\s"']*\\.\\.))|AppData[%}]?[\\\\/]+((Roaming|(Local[\\\\/]+)?Programs)[\\\\/]+)?Huddl|Huddl\\.exe|Idea Room\\.app|\\bHuddl\\.app\\b|(-a|application|process(\\s+-(Process)?Name)?|(spps|gps|ps)(\\s+-(Process)?Name)?|p?kill(all)?(\\s+-\\S+)*)\\s+["'\\\\]*(Huddl|Idea Room)\\b`,
    'i',
  );
/** Whether a text points at Huddl itself: its address, its records or its own program. */
export const aimsHere = (text, port) => HUDDL(port).test(text);

// Curl only counts when it carries something along, and to somewhere else than this computer.
const NEARBY = /^(https?:\/\/)?(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(:\d+)?([/?#]|$)/i,
  // PowerShell's own way to do the same, over several lines when they end in `.
  posts = text =>
    text
      .replace(/`\r?\n/g, ' ')
      .split(/[;\n]|&&/)
      .some(c => {
        if (
          !/\b(Invoke-WebRequest|Invoke-RestMethod|iwr|irm|curl|wget)\b/i.test(c) ||
          !/\s-(Me\w*[\s:]+['"]?(Post|Put|Patch|Delete)\b|(Bo\w*|InF\w*|Form)\b)/i.test(c)
        )
          return false;
        const to = c.match(/https?:\/\/[^\s'"]*/gi) ?? [];
        return !to.length || !to.every(u => NEARBY.test(u));
      }),
  sends = text =>
    text.split(/[;|\n]|&&/).some(c => {
      if (
        !/\bcurl(\.exe)?\b/.test(c) ||
        !/\s(-[a-zA-Z]*[dFT]|--(data|json|form|upload-file)|(-X|--request)[\s=]*(POST|PUT|PATCH|DELETE))/.test(c)
      )
        return false;
      const to = c.match(/\b(https?:\/\/|localhost\b|127\.0\.0\.1|[\w-]+(\.[\w-]+)+(?=[:/]))[^\s'"]*/g) ?? [];
      return !to.length || /\$/.test(c) || !to.every(u => NEARBY.test(u));
    });
/** What a command or another text could do. `near` is where to look for Huddl itself, when that is not the text as it is. */
export const risks = (text, port, near = text) => [
  ...new Set([...RISKS.filter(([r]) => r.test(text)).map(r => r[1]), ...(sends(text) || posts(text) ? [SENDS] : [])]),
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
// A folder can be reached by two names: a link, a drive of Windows that stands for another folder, other capitals there.
const within = (file, dir) => {
  if (!dir) return false;
  let real = dir;
  try {
    real = realpathSync.native(dir);
  } catch {}
  const as = p => (WIN ? p.toLowerCase() : p);
  return [dir, real].some(d => inside(as(file), as(d)));
};
/** The risks of changing a file. */
export function fileRisks(desk, t, file) {
  return [
    ...(aimsHere(file, desk.port) ? [ITSELF] : []),
    ...(SECRET.test(file) ? ['Touches passwords or keys'] : []),
    ...(within(file, t.meta.folder && placeOf(t.meta.folder)) ||
    (file.startsWith(HOME + path.sep) &&
      !['Library', 'AppData'].some(d => file.startsWith(path.join(HOME, d) + path.sep)))
      ? []
      : ['Outside your own folders']),
    ...(/\/(\.zshrc|\.zshenv|\.zprofile|\.gitconfig|LaunchAgents\/.*|\.git\/.*|CLAUDE\.md|AGENTS\.md|[\w.]*profile\.ps1|Startup\/.*|System32\/drivers\/etc\/.*)$/i.test(
      file.replaceAll('\\', '/'),
    )
      ? [words('Changes how this Mac or your AI tools behave')]
      : []),
  ];
}
