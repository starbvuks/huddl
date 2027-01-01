// Connecting the AI tools someone already pays for: is it installed, is it signed in, and one button that opens a window doing both.
// Every command here is fixed and comes from the maker of the tool. Signing in happens with them; Huddl never sees a password, and never says or keeps whose account it is.
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { nextTone } from '../public/tones.js';
import { HOME, LINUX, WIN, end, has, refresh, run, start } from './platform.mjs';

const GIT =
  "if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Say 'First, Git for Windows. Say yes if Windows asks.'; winget install --id Git.Git -e --source winget --accept-source-agreements --accept-package-agreements; Renew }";
const web = url => `powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "irm '${url}' | iex"`;
// OpenAI's own script asks Windows which processor it has in a way that some computers cannot answer, and ends there.
// The same script runs with the answer already in it; everything else in it stays as it is.
const codexWin = `powershell.exe -NoProfile -ExecutionPolicy Bypass -OutputFormat Text -EncodedCommand ${Buffer.from(
  `$ProgressPreference = 'SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol = 'Tls12'
$kind = if ("$env:PROCESSOR_ARCHITEW6432$env:PROCESSOR_ARCHITECTURE" -match 'ARM64') { 'Arm64' } else { 'X64' }
$get = [string](Invoke-RestMethod 'https://chatgpt.com/codex/install.ps1' -UseBasicParsing)
Invoke-Expression $get.Replace('[System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture', "'$kind'")`,
  'utf16le',
).toString('base64')}`;
const TOOLS = {
  claude: {
    name: 'Claude',
    sub: 'Works with a Claude subscription',
    gives: 'The Claude models, from Anthropic',
    out: 'claude auth logout',
    cmd: 'claude',
    win: `${GIT}\n${web('https://claude.ai/install.ps1')}`,
    mac: 'curl -fsSL https://claude.ai/install.sh | bash',
    login: 'claude auth login',
    async signed() {
      return (
        JSON.parse((await run('claude', ['auth', 'status'], { timeout: 20_000 }).catch(e => e)).stdout).loggedIn ===
        true
      );
    },
  },
  codex: {
    name: 'Codex',
    sub: 'Works with a ChatGPT subscription',
    gives: 'The GPT models, from OpenAI',
    out: 'codex logout',
    cmd: 'codex',
    win: codexWin,
    mac: 'curl -fsSL https://chatgpt.com/codex/install.sh | sh',
    login: 'codex login',
    // Its page answers to this computer, which some computers do not let through. This way the person types a code instead.
    byCode: 'codex login --device-auth',
    async signed() {
      await run('codex', ['login', 'status'], { timeout: 20_000 });
      return true;
    },
  },
  cursor: {
    name: 'Cursor',
    sub: 'Works with a Cursor account',
    gives: 'Grok, Gemini and more, in one place',
    out: 'cursor-agent logout',
    cmd: 'cursor-agent',
    win: web('https://cursor.com/install?win32=true'),
    mac: 'curl https://cursor.com/install -fsS | bash',
    login: 'cursor-agent login',
    async signed() {
      const t = (await run('cursor-agent', ['status'], { timeout: 20_000 })).stdout;
      return /logged in/i.test(t) && !/not logged in/i.test(t);
    },
  },
  kimi: {
    name: 'Kimi',
    sub: 'Works with a Kimi account',
    gives: 'The Kimi models, from Moonshot',
    leave: 'Kimi signs out only in its own app: open a terminal, type kimi, then /logout.',
    cmd: 'kimi',
    win: `${GIT}\n${web('https://code.kimi.com/kimi-code/install.ps1')}`,
    mac: 'curl -fsSL https://code.kimi.com/kimi-code/install.sh | bash',
    login: 'kimi login',
    signed: async () => (await readdir(path.join(HOME, '.kimi-code/credentials')).catch(() => [])).length > 0,
  },
  opencode: {
    name: 'OpenCode',
    sub: 'The free ones need no account',
    gives: 'Many other models, some of them free',
    pick: 'opencode auth logout',
    cmd: 'opencode',
    optional: true,
    win: `$to = "$env:LOCALAPPDATA\\Huddl\\tools\\opencode"; New-Item -ItemType Directory -Force $to | Out-Null; $zip = "$env:TEMP\\huddl-opencode.zip"\nInvoke-WebRequest 'https://github.com/anomalyco/opencode/releases/latest/download/opencode-windows-x64.zip' -OutFile $zip -UseBasicParsing; Expand-Archive $zip "$to.new" -Force; Move-Item "$to.new\\*" $to -Force; Remove-Item $zip`,
    mac: 'curl -fsSL https://opencode.ai/install | bash',
    login: 'opencode auth login',
    free: true,
    signed: async () => true,
  },
};
const DIRS =
  '"$env:USERPROFILE\\.local\\bin", "$env:LOCALAPPDATA\\Programs\\OpenAI\\Codex\\bin", "$env:LOCALAPPDATA\\cursor-agent", "$env:USERPROFILE\\.kimi-code\\bin", "$env:LOCALAPPDATA\\Huddl\\tools\\opencode"';
// Leaving goes the same way: only the maker's own command. Where it asks which account, it does so in a window.
const leaving = (t, win) =>
  win
    ? `$Host.UI.RawUI.WindowTitle = 'Huddl: ${t.name}'
${t.pick}
Start-Sleep 3
`
    : `#!/bin/zsh -l
export PATH="$HOME/.local/bin:$HOME/.opencode/bin:$PATH"
${t.pick} && echo "Done. Go back to Huddl."
`;
/** The folders the makers' installers use, for a window that was opened before they were on its path. */
const PLACES =
  '$HOME/.local/bin:$HOME/.kimi-code/bin:$HOME/.opencode/bin:$HOME/.grok/bin:$HOME/.kilo/bin:$HOME/.amp/bin';
const NOW = 'Now sign in. Your browser opens, or this window tells you what to do.';
export const script = (id, win = WIN, out = false, t = TOOLS[id]) => {
  if (out) return leaving(t, win);
  return win
    ? `$ProgressPreference = 'SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol = 'Tls12'
$Host.UI.RawUI.WindowTitle = 'Huddl: ${t.name}'
function Say($t) { Write-Host ''; Write-Host "  $t" -ForegroundColor Yellow; Write-Host '' }
function Renew { $env:Path = (@(${DIRS}) + @([Environment]::GetEnvironmentVariable('Path', 'User'), [Environment]::GetEnvironmentVariable('Path', 'Machine'))) -join ';' }
Renew
if (-not (Get-Command ${t.cmd} -ErrorAction SilentlyContinue)) {
Say 'Installing ${t.name}. This can take a minute or two.'
${t.win}
Renew
}
if (-not (Get-Command ${t.cmd} -ErrorAction SilentlyContinue)) { Say '${t.name} did not install. What went wrong is above. Close this window and try again in Huddl.'; Read-Host '  Press Enter to close'; exit 1 }
Say '${t.hint ?? NOW}'
${t.tty ?? t.login}
if ($LASTEXITCODE) { Say 'That did not finish. Close this window and try again in Huddl.'; Read-Host '  Press Enter to close'; exit 1 }
Say 'Done. Go back to Huddl.'
Start-Sleep 4
`
    : `#!/bin/zsh -l
command -v ${t.cmd} >/dev/null || { echo "Installing ${t.name}…"; ${t.mac}; export PATH="${PLACES}:$PATH"; }
echo "${t.hint ?? NOW}"
${t.tty ?? t.login} && echo "Done. Go back to Huddl."
`;
};

// Why something stopped, in the one line that says it. PowerShell wraps its reason in lines about where it happened, and breaks it off at the window's edge.
export const reason = out => {
  const l = out.split(/\r?\n/),
    at = l.findIndex(x => /^At (line:|[A-Z]:\\)/.test(x.trim()));
  const said = l.slice(0, Math.max(0, at));
  while (said.length && !said.at(-1).trim()) said.pop();
  let s = said.length
    ? said
        .slice(said.findLastIndex(x => !x.trim()) + 1)
        .join('')
        .replace(/^.{0,300}? : (?=\S)/, '')
    : '';
  s ||=
    l
      .map(x => x.trim())
      .filter(x => x && !/https?:|\bpaste\b|\bcode\b/i.test(x) && !/^(\+|At line:)/.test(x))
      .at(-1) ?? '';
  return (
    s
      .replace(/\S+@\S+/g, 'your account')
      .replace(/[\w.~+/=-]{24,}/g, x => (/\d/.test(x) && !x.includes('/') ? '…' : x))
      .trim()
      .slice(0, 200) || 'It stopped before it was done'
  );
};
const WINSET =
  "$ProgressPreference = 'SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol = 'Tls12'; function Say($t) { Write-Host $t }; function Renew { $env:Path = (@([Environment]::GetEnvironmentVariable('Path', 'User'), [Environment]::GetEnvironmentVariable('Path', 'Machine')) -join ';') }; $env:Path = \"$env:SystemRoot\\System32;$env:Path\"; "; // Windows' own tar first: the one that comes with Git takes C: for another computer, and Codex cannot be unpacked
const clean = t => t.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, '').replace(/\r/g, '\n');
// What someone needs from a sign-in: the page, and the code to type there.
export function askedIn(out) {
  const url = out.match(/https:\/\/[^\s"'<>]+/g)?.at(-1),
    code = out.match(/\bcode\b:?(?:\s*\([^)]*\))?\s+([A-Z0-9]{4}-[A-Z0-9]{4,5})\b/)?.[1];
  return {
    ...(url ? { url } : {}),
    ...(code ? { code } : {}),
    ...(/paste (the )?code/i.test(out) ? { paste: true } : {}),
  };
}
// A bare Windows does not have Microsoft's C++ files yet, and a tool that needs them ends at once with this number.
const NO_FILES = 0xc0000135,
  FILES = `winget install --id Microsoft.VCRedist.2015+.${process.arch === 'arm64' ? 'arm64' : 'x64'} -e --source winget --silent --accept-source-agreements --accept-package-agreements`;
/** Did a tool say no, or did it not answer at all? Only the first means that nobody is signed in. */
const saidNo = e => !e?.killed && typeof e?.code === 'number' && e.code !== NO_FILES;
// What to call the second one of the same maker: the word that sets its model apart. GPT-6.3 Sol is Sol, Sonnet 5.6 is Sonnet.
const PLAIN = /\d|^(pro|max|fast|high|highspeed|preview|free|latest|the)$/i;
export const callName = (model, taken) => {
  const words = model.split(' / ').pop().split(' '),
    own = w => !PLAIN.test(w) && w !== taken,
    at = words.findIndex(own);
  if (at < 0) return words[0] === taken ? `${words[0]} 2` : words[0];
  return words.slice(at, at + 1 + +!!(words[at + 1] && own(words[at + 1]))).join(' ');
};
/** The terminals of Linux, and what each wants in front of a command. */
const TERMINALS = [
  ['x-terminal-emulator', '-e'],
  ['gnome-terminal', '--'],
  ['konsole', '-e'],
  ['xterm', '-e'],
];
export class Setup {
  constructor(data, catalog, tools = TOOLS) {
    this.dir = path.join(data, 'setup');
    this.catalog = catalog;
    this.tools = { ...tools }; // and the agents this person has added (agents.mjs)
    this.way = {};
    this.good = {};
    this.was = {}; // how each stood when it last answered
    this.out = {}; // who is certainly not there: not installed, or signed out by its own word. Too busy to answer is not that
  }
  async status() {
    if (WIN) await refresh();
    return Promise.all(
      Object.entries(this.tools).map(async ([id, t]) => {
        const installed = this.here(t) && !this.lent(id),
          named = this.catalog()?.find(p => p.id === id),
          models = named?.models.length ?? 0;
        let ready = false,
          sure = true;
        const w = this.way[id],
          at = w?.step;
        if (installed && !w && Date.now() - (this.good[id] ?? 0) < 30_000) ready = true;
        else {
          if (installed)
            try {
              ready = this.was[id] = await t.signed(!!w && w.step !== 'failed');
            } catch (e) {
              sure = saidNo(e);
              ready = sure ? (this.was[id] = false) : !!this.was[id];
            }
          if (ready && w === this.way[id] && at !== 'signout') this.good[id] = Date.now();
          else delete this.good[id];
        }
        this.out[id] = !ready && sure;
        if (ready && w === this.way[id] && (w?.step === 'done' || at === 'window' || (at === 'signin' && !w.again)))
          this.cancel(id); // signed in, whichever way it happened
        return {
          id,
          name: t.name,
          sub: t.sub,
          gives: t.gives ?? '',
          out: t.out ? 'here' : t.pick ? 'window' : '',
          leave: t.leave ?? '',
          ...(this.way[id] && w && w.step !== 'done'
            ? {
                way: {
                  step: w.step,
                  since: w.since,
                  installs: !!w.installs,
                  renews: !!w.renews,
                  change: !!w.change,
                  url: w.url,
                  code: w.code,
                  paste: w.paste,
                  byCode: !!w.byCode,
                  orCode: w.step === 'signin' && !!t.byCode && !w.byCode,
                  why: w.why,
                  failed: w.failed,
                },
              }
            : {}),
          optional: !!t.optional,
          ...(t.agent ? { agent: true, own: !!t.own, note: t.note ?? '', renewable: !t.own } : {}),
          installed,
          ready,
          models,
          // Signed in, and still nobody can use it: the page says so, and why.
          ...(ready && named?.error ? { mute: named.error } : {}),
        };
      }),
    );
  }
  /** @param {any} t */
  here(t) {
    return t.here ? t.here() : has(t.cmd);
  }
  /** An agent somebody added stands among the others from now on, and one they took out does not. */
  add(id, tool, was = false) {
    this.tools[id] = tool;
    this.was[id] = was;
  }
  drop(id) {
    this.cancel(id);
    for (const l of [this.tools, this.good, this.was, this.out]) delete l[id];
  }
  // The whole way inside Huddl: install if it is missing, then the maker's own sign-in, which opens the browser by itself. Nothing it prints is kept, and only the page and the code to type are shown.
  // Something else needs this tool: it is put on this computer without a sign-in of its own.
  async need(id) {
    const t = this.tools[id];
    if (has(t.cmd)) return;
    await mkdir(this.dir, { recursive: true }).then(
      () => writeFileSync(this.loan(id), ''),
      () => {},
    );
    this.connect(id, false, true);
    for (let i = 0; i < 480 && !has(t.cmd); i++) {
      if (this.way[id]?.step === 'failed') break;
      await new Promise(r => setTimeout(r, 500));
    }
    if (!has(t.cmd)) throw new Error('The engine it runs on could not be installed. Try OpenCode above first.');
    // Just put there, Windows still looks it over and will not start it yet.
    for (let i = 0; i < 40; i++) {
      if (await this.runs(t.cmd)) return;
      await new Promise(r => setTimeout(r, 1500));
    }
    throw new Error('The engine it runs on is there, but does not start yet. Try again in a minute.');
  }
  // Put here only because something else runs on it. The person never asked for it, so it does not count as theirs until they do.
  loan(id) {
    return path.join(this.dir, `${id}.lent`);
  }
  lent(id) {
    return existsSync(this.loan(id));
  }
  /** The ones this person can really use: signed in, or free and wanted. */
  async connected() {
    return (await this.status()).filter(t => t.ready).map(t => t.id);
  }
  runs(cmd) {
    return run(cmd, ['--version'], { timeout: 20_000 }).then(
      () => true,
      () => false,
    );
  }
  connect(id, leave = false, lend = false, anew = false) {
    if (!Object.hasOwn(this.tools, id)) throw new Error('There is no tool with that name.');
    this.cancel(id);
    if (!lend) rmSync(this.loan(id), { force: true });
    delete this.good[id];
    const t = this.tools[id],
      w = {
        step: (anew || !this.here(t)) && !t.own ? 'installing' : leave ? 'signout' : 'signin',
        since: Date.now(),
      };
    this.way[id] = w;
    w.installs = w.step === 'installing';
    w.again = w.change = leave === 'change';
    const step = (cmd, args, how) =>
      new Promise((ok, no) => {
        let out = '';
        const c = start(cmd, args, {
          cwd: HOME,
          stdio: [how.type ? 'pipe' : 'ignore', 'pipe', 'pipe'],
          env: { ...process.env, NO_COLOR: '1', CODEX_NON_INTERACTIVE: '1' },
        });
        w.child = c;
        const hear = d => {
          out = (out + d).slice(-20_000);
          how.hear?.(clean(out));
        };
        c.stdout.on('data', hear);
        c.stderr.on('data', hear);
        c.stdin?.on('error', () => {});
        c.on('error', no);
        c.on('close', code => (code === 0 ? ok() : no(Object.assign(new Error(reason(clean(out))), { code }))));
      });
    w.over = (async () => {
      if (w.step === 'installing') {
        await (WIN
          ? step('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', `${WINSET}${t.win}`], {})
          : step('/bin/bash', ['-c', `set -o pipefail; ${t.mac}`], {}));
        await refresh();
        if (!this.here(t)) throw new Error(`${t.name} did not install`);
        if (this.way[id] !== w) return;
        if (w.renews) t.fresh?.();
      }
      if (w.step === 'signout') {
        const [cmd, ...args] = t.out.split(' ');
        await step(cmd, args, {});
        if (this.way[id] !== w || leave === 'only') return;
        w.step = 'signin';
        w.since = Date.now();
      }
      if (WIN && !t.agent && (await run(t.cmd, ['--version'], { timeout: 20_000 }).catch(e => e)).code === NO_FILES) {
        w.step = 'installing';
        await step('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', FILES], {}).catch(() => {
          throw new Error(
            `Windows is missing files ${t.name} needs. Install Microsoft Visual C++ Redistributable, then try again`,
          );
        });
        if (this.way[id] !== w) return;
      }
      if (t.free || ((await t.signed().catch(() => false)) && !w.again)) return;
      if (this.way[id] !== w) return;
      w.step = 'signin';
      w.since = Date.now();
      if (t.signIn) return void (await t.signIn(out => Object.assign(w, askedIn(clean(out)))));
      // Some ask things that need a window to answer in.
      if (!t.login) return void (await this.inWindow(id));
      const signIn = line => {
        const [cmd, ...args] = line.split(' ');
        return step(cmd, args, { type: true, hear: out => Object.assign(w, askedIn(out)) });
      };
      let first = '';
      if (!w.byCode) {
        // A sign-in whose ports are taken can also just sit there and say nothing. Then a code it is.
        const quiet = t.byCode && setTimeout(() => !w.url && w.child && end(w.child), this.patience ?? 12_000);
        try {
          return await signIn(t.login);
        } catch (e) {
          // The person said no, or there is no other way.
          if (!t.byCode || this.way[id] !== w || w.step === 'stopped' || /denied|cancel/i.test(e.message)) throw e;
          first = e.message;
          Object.assign(w, { byCode: true, url: undefined, code: undefined, since: Date.now() });
        } finally {
          clearTimeout(quiet);
        }
      }
      await signIn(t.byCode).catch(e => {
        throw first ? new Error(`${first}. A code did not work either: ${e.message}`) : e;
      });
    })()
      .then(async () => {
        // An agent is started again to see whether that worked. A sign-in that ended well and changed nothing is told as what it is.
        t.fresh?.();
        if (!t.agent || w.step !== 'signin' || this.way[id] !== w) return;
        for (let i = 0; i < 8; i++) {
          const is = await t.signed(true).catch(() => null);
          if (is || this.way[id] !== w) return;
          if (is === false && i > 1) break;
        }
        throw new Error(`${t.name} still says that nobody is signed in`);
      })
      .then(
        () => {
          w.step = 'done';
          delete this.good[id];
          if (leave === 'only' && this.way[id] === w) delete this.way[id];
        },
        e => {
          if (this.way[id] === w && w.step !== 'stopped')
            Object.assign(w, { failed: w.step, step: 'failed', why: e.message });
        },
      )
      .finally(() => {
        w.child = null;
      });
    return w;
  }
  // The newest version, from the maker, over the one that is here. The sign-in stays as it is.
  update(id) {
    this.known(id);
    const w = this.connect(id, false, false, true);
    w.renews = true;
  }
  again(id) {
    const w = this.connect(id);
    w.again = true;
  }
  // Without the way back from the page to this computer: a code to type there.
  byCode(id) {
    if (!this.known(id).byCode) throw new Error('That one has no code to type.');
    this.connect(id).byCode = true;
  }
  // Out, or out and straight in with somebody else's account. Both by the maker's own command, and only where it has one that asks nothing.
  known(id) {
    const t = Object.hasOwn(this.tools, id) ? this.tools[id] : null;
    if (!t) throw new Error('There is no tool with that name.');
    return t;
  }
  leave(id) {
    const t = this.known(id);
    if (!t.out) throw Object.assign(new Error(t.leave || `${t.name} has no command for that.`), { code: 409 });
    return this.connect(id, 'only');
  }
  change(id) {
    const t = this.known(id);
    if (!t.out) return this.again(id);
    this.connect(id, 'change');
  }
  type(id, code) {
    const c = this.way[id]?.child;
    if (!c?.stdin?.writable) throw new Error('It is not waiting for a code any more.');
    c.stdin.write(`${String(code).trim().slice(0, 2000)}\n`);
  }
  cancel(id) {
    const w = this.way[id];
    if (!w) return;
    w.step = 'stopped';
    if (w.child) end(w.child);
    delete this.way[id];
  }
  // The same in a window of its own, for when someone wants to see it or something is in the way.
  async inWindow(id, out = false) {
    const t = this.known(id);
    if (out && !t.pick) throw new Error('That does not need a window.');
    this.cancel(id);
    if (!t.tty && !t.login && !out)
      throw new Error(`${t.name} has no sign-in that Huddl knows of. Sign in to it yourself, then try again.`);
    const known = t.free || out || (await t.signed().catch(() => false));
    if (!known) this.way[id] = { step: 'window', since: Date.now() };
    await mkdir(this.dir, { recursive: true });
    const file = path.join(this.dir, `${id}.${WIN ? 'ps1' : 'command'}`);
    await writeFile(file, `${WIN ? '\ufeff' : ''}${script(id, WIN, out, t)}`, { mode: 0o700 });
    if (WIN)
      spawn(`start "Huddl" powershell.exe -NoProfile -ExecutionPolicy Bypass -File "${file}"`, {
        shell: true,
        windowsHide: true,
        stdio: 'ignore',
      }).on('error', () => {});
    else if (LINUX) {
      const [cmd, ...args] = TERMINALS.find(([c]) => has(c)) ?? [];
      if (!cmd) throw new Error(`Open a terminal and type: ${t.tty ?? t.login}`);
      spawn(cmd, [...args, '/bin/bash', file], { stdio: 'ignore', windowsHide: true }).on('error', () => {});
    } else spawn('open', [file], { stdio: 'ignore' }).on('error', () => {});
  }
  // Who is in the first room: the usual four where they are connected. Alone would be no conversation, so one provider brings two of its models.
  // own: the providers with a key of the person's own, who bring the model their key was tried with.
  lineup(catalog, usual, status, own = []) {
    const ready = new Set(status.filter(s => s.ready).map(s => s.id)),
      models = id => catalog.find(p => p.id === id)?.models ?? [],
      effort = m => m.effort ?? '';
    const seats = usual
      .filter(s => ready.has(s.provider) && models(s.provider).length)
      .map(s => {
        const l = models(s.provider),
          m = l.find(m => m.id === s.model);
        return m
          ? { ...s }
          : {
              id: s.id,
              name: s.name === 'Grok' ? l[0].name.split(' ')[0] : s.name,
              provider: s.provider,
              model: l[0].id,
              effort: effort(l[0]),
              fast: false,
            };
      });
    for (const k of own.slice(0, 4)) {
      const m = models(k.id)[0];
      if (m) seats.push({ id: k.id, name: k.name, provider: k.id, model: m.id, effort: effort(m), fast: false });
    }
    if (!seats.length && ready.has('opencode') && models('opencode').length) {
      const m = models('opencode')[0];
      seats.push({
        id: 'opencode',
        name: callName(m.name),
        provider: 'opencode',
        model: m.id,
        effort: effort(m),
        fast: false,
      });
    }
    // An agent somebody added sits down too.
    for (const { id, name } of catalog)
      if (seats.length < 6 && ready.has(id) && !Object.hasOwn(TOOLS, id) && !seats.some(s => s.provider === id)) {
        const m = models(id)[0];
        if (m && !own.some(k => k.id === id))
          seats.push({ id, name: name ?? id, provider: id, model: m.id, effort: effort(m), fast: false });
      }
    if (seats.length === 1) {
      const [a] = seats,
        m = models(a.provider).find(m => m.id !== a.model);
      if (m)
        seats.push({
          id: `${a.id}2`,
          name: callName(m.name, a.name),
          provider: a.provider,
          model: m.id,
          effort: effort(m),
          fast: false,
        });
    }
    // Everybody wears the colour of their maker, also when they are the only one here.
    const worn = [];
    for (const s of seats) worn.push({ color: (s.color ??= nextTone(worn, s.provider)) });
    return seats;
  }
}
