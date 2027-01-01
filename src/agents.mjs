// The agents that speak ACP, the Agent Client Protocol, in one plain table: what each is called, how it is put on a computer, how somebody signs in, and what has to be set so that it asks first.
// All of them run through one provider (acp.mjs). Nothing here is started, looked at or offered as a model before the person adds it.
// Every line was read in the maker's own pages or in what the tool itself answered. What could not be found there is left out.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOME, LINUX, WIN, has } from './platform.mjs';

const web = url => `powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "irm '${url}' | iex"`;
const NODE =
  "if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) { Say 'First, Node.js. Say yes if Windows asks.'; winget install --id OpenJS.NodeJS.LTS -e --source winget --accept-source-agreements --accept-package-agreements; Renew }";
/** With npm, which is not on every computer, and on some may not write where it wants to. Then the person's own folder does. */
const npm = (cmd, ...what) => {
  const all = what.map(w => (w.lastIndexOf('@') > 0 ? w : `${w}@latest`)).join(' ');
  return {
    mac: `command -v npm >/dev/null || { command -v brew >/dev/null && brew install node; } || { echo "It needs Node.js. Get that from nodejs.org, then try again." >&2; exit 1; }; { npm install -g ${all} && hash -r && command -v ${cmd} >/dev/null; } || npm install -g --prefix "$HOME/.local" ${all}`,
    win: `${NODE}\nnpm.cmd install -g ${all}`,
  };
};

/**
 * How one agent is started, set up and signed in to.
 * @typedef {object} Agent
 * @property {string} name
 * @property {string} sub What somebody needs to use it.
 * @property {string} gives
 * @property {string} cmd The program that speaks ACP.
 * @property {string[]} args
 * @property {string} [also] A second program it cannot do without.
 * @property {Record<string, string>} [env]
 * @property {string} mac How it is installed on a Mac, and on Linux where nothing else is said.
 * @property {string} [linux]
 * @property {string} win
 * @property {string} [login] A sign-in that needs no typing.
 * @property {string} [byCode]
 * @property {string} [tty] A sign-in that has to be done in a window.
 * @property {string} [hint] What to do in that window.
 * @property {string} [via] The sign-in it offers over ACP itself.
 * @property {string} [out]
 * @property {string} [leave]
 * @property {string} [silent] A sign-in it has kept, to be taken up again each time it starts.
 * @property {boolean} [empty] Signed out, it opens a conversation all the same, and names no models.
 * @property {boolean} [sure] What it says about being signed in can be relied on. The others are asked for one word.
 * @property {Record<string, string>} [ask] The settings with which it asks before it does something.
 * @property {Record<string, string>} [look] And those with which it only looks.
 * @property {string} [note] What it cannot do, in one line.
 * @property {boolean} [ours] It is reached through a small adapter of ours.
 */
/** @type {Record<string, Agent>} */
export const AGENTS = {
  antigravity: {
    name: 'Antigravity',
    sub: 'Works with a Google account',
    gives: 'Gemini and more, from Google',
    cmd: 'agy',
    args: ['acp', '--process-per-session'],
    mac: 'curl -fsSL https://antigravity.google/cli/install.sh | bash',
    win: web('https://antigravity.google/cli/install.ps1'),
    login: 'agy login',
    out: 'agy logout',
    sure: true,
    ask: { mode: 'default' },
    look: { mode: 'default' }, // plan leaves out the room's tools
  },
  copilot: {
    name: 'GitHub Copilot',
    sub: 'Works with a Copilot subscription',
    gives: 'Claude, GPT and Gemini, through GitHub',
    cmd: 'copilot',
    args: ['--acp', '--allow-tool', 'room'], // the room's tools ask the person themselves
    ...npm('copilot', '@github/copilot'),
    login: 'copilot login',
    leave: 'Copilot signs out only in its own app: open a terminal, type copilot, then /logout.',
    sure: true,
  },
  gemini: {
    name: 'Gemini CLI',
    sub: 'Works with a Google account',
    gives: 'The Gemini models, from Google',
    cmd: 'gemini',
    args: ['--acp'],
    env: { GEMINI_CLI_TRUST_WORKSPACE: 'true' }, // without it, it leaves out every tool it is given
    ...npm('gemini', '@google/gemini-cli'),
    via: 'oauth-personal',
    tty: 'gemini',
    hint: 'Choose how you sign in and follow it. Then close this window.',
    leave: 'Gemini signs out only in its own app: open a terminal, type gemini, then /auth.',
    sure: true,
    ask: { mode: 'default' },
    look: { mode: 'default' }, // plan leaves out the room's tools
  },
  grok: {
    name: 'Grok',
    sub: 'Works with a Grok subscription',
    gives: 'The Grok models, from xAI',
    cmd: 'grok',
    args: ['--no-auto-update', '--permission-mode', 'default', 'agent', '--no-leader', 'stdio'],
    mac: 'curl -fsSL https://x.ai/cli/unified/install.sh | bash',
    win: web('https://x.ai/cli/unified/install.ps1'),
    login: 'grok login',
    byCode: 'grok login --device-auth',
    leave: 'Huddl cannot sign Grok out. Its own app does that.',
    silent: 'cached_token',
    sure: true,
  },
  droid: {
    name: 'Droid',
    sub: 'Works with a Factory account',
    gives: 'Models of several makers, through Factory',
    cmd: 'droid',
    args: ['exec', '--output-format', 'acp'],
    mac: 'curl -fsSL https://app.factory.ai/cli | sh',
    win: web('https://app.factory.ai/cli/windows'),
    tty: 'droid',
    hint: 'Sign in here, then close this window.',
    leave: 'Droid signs out only in its own app: open a terminal, type droid, then /logout.',
    sure: true,
    ask: { mode: 'normal', autonomy_level: 'normal' },
    look: { mode: 'spec', autonomy_level: 'normal' },
  },
  devin: {
    name: 'Devin',
    sub: 'Works with a Devin account',
    gives: 'Devin, from Cognition',
    cmd: 'devin',
    args: ['acp'],
    mac: 'curl -fsSL https://cli.devin.ai/install.sh | bash',
    win: web('https://static.devin.ai/cli/setup.ps1'),
    login: 'devin auth login',
    out: 'devin auth logout',
    empty: true,
    sure: true,
    ask: { mode: 'accept-edits' },
    look: { mode: 'plan' },
    note: 'It changes files in the project without asking first.',
  },
  amp: {
    name: 'Amp',
    sub: 'Works with an Amp account',
    gives: 'Amp, which picks the model itself',
    cmd: 'amp-acp',
    args: [],
    also: 'amp',
    ...(({ mac, win }) => ({
      mac: `curl -fsSL https://ampcode.com/install.sh | bash; ${mac}`,
      win: `${web('https://ampcode.com/install.ps1')}\nRenew\n${win}`,
    }))(npm('amp-acp', 'amp-acp')),
    login: 'amp login',
    leave: 'Huddl cannot sign Amp out. Its own app does that.',
    ask: { permission: 'default', 'execution-environment': 'local' },
  },
  goose: {
    name: 'Goose',
    sub: 'Works with a key or an account you have',
    gives: 'Whatever model you set it up with',
    cmd: 'goose',
    args: ['acp'],
    mac: 'curl -fsSL https://github.com/aaif-goose/goose/releases/download/stable/download_cli.sh | CONFIGURE=false bash',
    win: `$env:CONFIGURE = 'false'; ${web('https://raw.githubusercontent.com/aaif-goose/goose/main/download_cli.ps1')}`,
    tty: 'goose configure',
    hint: 'Choose Configure Providers and follow it. Then close this window.',
    leave: 'Goose keeps no account. Its provider is set in a terminal with goose configure.',
    sure: true,
    ask: { mode: 'approve' },
    look: { mode: 'approve' },
  },
  kilo: {
    name: 'Kilo',
    sub: 'Works with a Kilo account',
    gives: 'Models of many makers, through Kilo',
    cmd: 'kilo',
    args: ['acp'],
    // It allows everything by itself: this goes over its own settings, so that Huddl is asked.
    env: { KILO_PERMISSION: JSON.stringify({ bash: 'ask', edit: 'ask', webfetch: 'ask', external_directory: 'ask' }) },
    ...npm('kilo', '@kilocode/cli'),
    tty: 'kilo auth login',
    hint: 'Choose Kilo Gateway, or a provider you have a key for.',
    leave: 'To sign out, open a terminal and type kilo auth logout.',
    look: { mode: 'code' }, // plan leaves out the room's tools
  },
  auggie: {
    name: 'Auggie',
    sub: 'Works with an Augment account',
    gives: 'The coding agent of Augment Code',
    cmd: 'auggie',
    args: ['--acp'],
    ...npm('auggie', '@augmentcode/auggie'),
    login: 'auggie auth login',
    leave: 'Huddl cannot sign Auggie out. Its own app does that.',
    sure: true,
  },
  qwen: {
    name: 'Qwen Code',
    sub: 'Works with a Qwen plan or a key',
    gives: 'The Qwen models, from Alibaba',
    cmd: 'qwen',
    args: ['--acp', '--allowed-tools', 'mcp__room'],
    ...npm('qwen', '@qwen-code/qwen-code'),
    tty: 'qwen',
    hint: 'Type /auth, choose how you sign in, then close this window.',
    leave: 'Qwen Code changes its account only in its own app: open a terminal, type qwen, then /auth.',
    sure: true,
    ask: { mode: 'default' },
    look: { mode: 'plan' },
  },
  cline: {
    name: 'Cline',
    sub: 'Works with a Cline or ChatGPT account, or a key',
    gives: 'Models of many makers, through Cline',
    cmd: 'cline',
    args: ['--acp'],
    ...npm('cline', 'cline'),
    tty: 'cline auth',
    hint: 'Choose how you sign in and follow it.',
    leave: 'Cline changes its account in a terminal, with cline auth.',
    sure: true,
  },
  pi: {
    name: 'Pi',
    sub: 'Works with a subscription or a key you have',
    gives: 'Whatever models you set it up with',
    cmd: 'pi',
    args: [],
    ...npm('pi', '@earendil-works/pi-coding-agent'),
    tty: 'pi',
    hint: 'Type /login, choose your provider, then close this window.',
    leave: 'Pi signs out only in its own app: open a terminal, type pi, then /logout.',
    empty: true,
    sure: true,
    ours: true,
  },
  omp: {
    name: 'Oh My Pi',
    sub: 'Works with a subscription or a key you have',
    gives: 'Whatever models you set it up with',
    cmd: 'omp',
    args: ['acp', '--config', fileURLToPath(new URL('./omp.yml', import.meta.url))],
    mac: 'curl -fsSL https://omp.sh/install | sh',
    win: web('https://omp.sh/install.ps1'),
    tty: 'omp',
    hint: 'Type /login, choose your provider, then close this window.',
    leave: 'Oh My Pi signs out only in its own app: open a terminal, type omp, then /logout.',
    ask: { mode: 'default' },
    look: { mode: 'default' },
  },
  vibe: {
    name: 'Mistral Vibe',
    sub: 'Works with a Mistral account or a key',
    gives: 'The Mistral models',
    cmd: 'vibe-acp',
    args: [],
    mac: 'curl -LsSf https://mistral.ai/vibe/install.sh | bash',
    win: `if (-not (Get-Command uv -ErrorAction SilentlyContinue)) { ${web('https://astral.sh/uv/install.ps1')}; $env:Path = "$env:USERPROFILE\\.local\\bin;$env:Path" }\nuv tool install --python 3.14 mistral-vibe`,
    via: 'browser-auth',
    tty: 'vibe',
    hint: 'Sign in here, then close this window.',
    leave: 'Vibe changes its account only in its own app: open a terminal and type vibe.',
    sure: true,
    ask: { mode: 'default' },
    look: { mode: 'plan' },
  },
  kiro: {
    name: 'Kiro',
    sub: 'Works with a Kiro or AWS account',
    gives: 'The coding agent of AWS',
    cmd: 'kiro-cli',
    args: ['acp'],
    mac: 'curl -fsSL https://cli.kiro.dev/install | bash',
    win: web('https://cli.kiro.dev/install.ps1'),
    tty: 'kiro-cli login',
    hint: 'Choose how you sign in and follow it.',
    out: 'kiro-cli logout',
    sure: true,
  },
  qoder: {
    name: 'Qoder',
    sub: 'Works with a Qoder account',
    gives: 'The coding agent of Qoder',
    cmd: 'qodercli',
    args: ['--acp'],
    ...npm('qodercli', '@qoder-ai/qodercli'),
    tty: 'qodercli login',
    hint: 'Choose how you sign in and follow it.',
    leave: 'Huddl cannot sign Qoder out. Its own app does that.',
    sure: true,
  },
  junie: {
    name: 'Junie',
    sub: 'Works with a JetBrains account or a key',
    gives: 'The coding agent of JetBrains',
    cmd: 'junie',
    args: ['--acp=true'],
    mac: 'curl -fsSL https://junie.jetbrains.com/install.sh | bash',
    win: web('https://junie.jetbrains.com/install.ps1'),
    via: 'jetbrains-account',
    tty: 'junie',
    hint: 'Type /account, sign in, then close this window.',
    leave: 'Junie signs out only in its own app: open a terminal, type junie, then /account.',
    sure: true,
  },
};
/** Two programs, one name each would like: whoever looks for them has to find both. */
export const here = (a, look = has) => look(a.cmd) && (!a.also || look(a.also));

/* ---------- an agent of their own ---------- */
/** A command line as people write it, in its words. Quotes hold a path with spaces together; nothing else means anything here, because no shell ever sees it. */
export function words(line, win = WIN) {
  const out = [];
  let now = null,
    quote = '';
  const s = String(line ?? '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === quote) quote = '';
      else if (c === '\\' && quote === '"' && !win && /["\\]/.test(s[i + 1] ?? '')) now += s[++i];
      else now += c;
    } else if (c === '"' || c === "'") {
      quote = c;
      now ??= '';
    } else if (/\s/.test(c)) {
      if (now !== null) out.push(now);
      now = null;
    } else if (c === '\\' && !win && i + 1 < s.length) now = (now ?? '') + s[++i];
    else now = (now ?? '') + c;
  }
  if (quote) throw new Error('A quotation mark in that command is not closed.');
  if (now !== null) out.push(now);
  return out;
}
/** What somebody typed, as a program with its first words and what belongs in its environment: KEY=value in front, as in a terminal. */
export function command(line) {
  const all = words(line),
    env = {};
  while (/^[A-Za-z_]\w*=/.test(all[0] ?? '')) {
    const w = all.shift(),
      at = w.indexOf('=');
    env[w.slice(0, at)] = w.slice(at + 1);
  }
  if (!all.length) throw new Error('Type the command that starts it, like myagent acp.');
  if (all.some(w => /^(\||\|\||&&|;|>|<|&)$/.test(w)))
    throw new Error('Only one command, without anything of a shell in it.');
  const [cmd, ...args] = all;
  return { cmd: cmd.replace(/^~(?=[\\/])/, HOME), args, env };
}
const idOf = name =>
  `agent-${
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 30) || 'own'
  }`;

/** Which of them this person has added, kept in a file of its own: ids, and for one of their own the command. Never an account, a key or a name of a person. */
export class Agents {
  /**
   * @param {{ data: string, put: (id: string, agent: Agent) => void, drop: (id: string) => void, table?: Record<string, Agent>, look?: (cmd: string) => boolean }} o
   * `put` makes it something that can sit in a room, `drop` ends it, `look` says whether a program is here.
   */
  constructor({ data, put, drop, table = AGENTS, look = has }) {
    this.file = path.join(data, 'agents.json');
    Object.assign(this, { put, drop, table, look });
    /** @type {{ id: string, name?: string, line?: string, ok?: boolean, models?: any[] }[]} */
    this.list = [];
  }
  load() {
    try {
      const l = JSON.parse(readFileSync(this.file, 'utf8'));
      if (Array.isArray(l))
        this.list = l.filter(x => typeof x?.id === 'string' && (Object.hasOwn(this.table, x.id) || x.line));
    } catch {} // nobody has added one yet
    for (const x of [...this.list])
      try {
        this.put(x.id, this.of(x.id));
      } catch {
        this.list = this.list.filter(o => o !== x);
      }
    return this;
  }
  save() {
    mkdirSync(path.dirname(this.file), { recursive: true });
    writeFileSync(`${this.file}.new`, JSON.stringify(this.list, null, 1), { mode: 0o600 });
    renameSync(`${this.file}.new`, this.file);
  }
  has(id) {
    return this.list.some(x => x.id === id);
  }
  /** @returns {Agent & { own?: boolean }} */
  of(id) {
    if (Object.hasOwn(this.table, id)) return this.table[id];
    const x = this.list.find(x => x.id === id);
    if (!x?.line) throw new Error('There is no agent with that name.');
    return {
      ...command(x.line),
      name: x.name ?? id,
      sub: 'Runs on a command of yours',
      gives: 'An agent of your own',
      mac: '',
      win: '',
      own: true,
    };
  }
  /** Those that can be added, for the list behind "Add an agent": what is on this computer comes first. */
  view() {
    return Object.entries(this.table).map(([id, a]) => ({
      id,
      name: a.name,
      sub: a.sub,
      gives: a.gives,
      ...(a.note ? { note: a.note } : {}),
      here: here(a, this.look),
      added: this.has(id),
    }));
  }
  add(id) {
    if (!Object.hasOwn(this.table, id)) throw new Error('There is no agent with that name.');
    if (this.has(id)) return id;
    this.list.push({ id });
    this.put(id, this.of(id));
    this.save();
    return id;
  }
  /** One that is not in the table. `trying` says one word through it, and nothing is kept unless that worked or it only wants a sign-in. */
  async own({ name, line }, trying) {
    line = String(line ?? '').trim();
    if (line.length > 1000 || /[\r\n]/.test(line)) throw new Error('That command is too long.');
    const { cmd } = command(line);
    if (!this.look(cmd)) throw new Error(`There is no program called ${path.basename(cmd)} on this computer.`);
    name =
      String(name ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 40) || path.basename(cmd).replace(/\.\w+$/, '');
    let id = idOf(name);
    for (let n = 2; this.has(id); n++) id = `${idOf(name)}-${n}`;
    this.list.push({ id, name, line });
    try {
      this.put(id, this.of(id));
      await trying(id);
    } catch (e) {
      this.list = this.list.filter(x => x.id !== id);
      this.drop(id);
      throw e;
    }
    this.save();
    return id;
  }
  remove(id) {
    if (!this.has(id)) return;
    this.list = this.list.filter(x => x.id !== id);
    this.drop(id);
    this.save();
  }
  /** Whether it was signed in when it last said so. A slow start is then not taken for a sign-out. */
  was(id) {
    return !!this.list.find(x => x.id === id)?.ok;
  }
  keep(id, { ok, models }) {
    const x = this.list.find(x => x.id === id);
    if (!x) return;
    const before = JSON.stringify(x);
    if (ok) x.ok = true;
    else delete x.ok;
    if (models) x.models = models.slice(0, 1000);
    if (JSON.stringify(x) !== before) this.save();
  }
  /** What it offered last time, so that the list is there before a slow agent is. */
  models(id) {
    const l = this.list.find(x => x.id === id)?.models;
    return Array.isArray(l) && l.length && l.every(m => typeof m?.id === 'string' && typeof m.name === 'string')
      ? l
      : null;
  }
}
/** @param {string[]} l */
const typed = (l, win) =>
  win
    ? `& ${l.map(w => `'${w.replaceAll("'", "''")}'`).join(' ')}`
    : l.map(w => (/^[\w@%+=:,./-]+$/.test(w) ? w : `'${w.replaceAll("'", `'\\''`)}'`)).join(' ');
/**
 * One of them as Setup knows its tools: found or not, how it is installed, how somebody signs in, and whether they are.
 * An agent of a person's own says over the protocol how one signs in.
 */
export function toolOf(id, a, providers, win = WIN) {
  const ways = () => providers.rpc[id]?.ways ?? [],
    needsWindow = m => m.type === 'terminal' || !!m._meta?.['terminal-auth'],
    inPage = () =>
      a.via ??
      (a.own
        ? ways().find(m => !needsWindow(m) && !/key|vertex|gateway|cloud/i.test(`${m.id} ${m.name ?? ''}`))?.id
        : undefined);
  return {
    name: a.name,
    sub: a.sub,
    gives: a.gives,
    note: a.note,
    cmd: a.cmd,
    mac: installs(a, { win: false }),
    win: a.win,
    login: a.login,
    byCode: a.byCode,
    hint: a.hint,
    out: a.out,
    leave: a.leave ?? `Huddl cannot sign ${a.name} out. Its own app does that.`,
    agent: true,
    own: !!a.own,
    optional: true,
    here: () => here(a),
    get tty() {
      if (a.tty || !a.own) return a.tty;
      const m = ways().find(needsWindow),
        env = Object.entries(a.env ?? {});
      if (!m) return undefined;
      const line = typed([a.cmd, ...a.args, ...(Array.isArray(m.args) ? m.args.map(String) : [])], win);
      return win
        ? [...env.map(([k, v]) => `$env:${k} = '${v.replaceAll("'", "''")}'`), line].join('; ')
        : [...env.map(([k, v]) => `${k}=${typed([v], false)}`), line].join(' ');
    },
    get signIn() {
      const way = inPage();
      return way ? hear => providers.rpc[id].signIn(way, hear) : undefined;
    },
    signed: hurry => providers.standing(id, hurry),
    fresh: () => providers.anew(id),
  };
}
/** How it is put on this computer. */
export const installs = (a, { win = WIN, linux = LINUX } = {}) => (win ? a.win : linux ? (a.linux ?? a.mac) : a.mac);
