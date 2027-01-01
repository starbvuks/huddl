// Goes through the folders of this computer once and says what lies in them. Runs as a program of its own: a drive that
// does not answer holds up only this, and it is ended when it takes too long.
import { open, readdir, readFile, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const WIN = process.platform === 'win32',
  MAC = process.platform === 'darwin';
const DEEP = 6, // folders below where it starts
  INSIDE = 4, // folders below a project with Git: its parts, and the projects of somebody who keeps the folder above them in Git too
  MOST = 60_000, // folders looked into
  AT_ONCE = 24;

// Never looked into: what programs keep for themselves, and what was made by a build.
const NEVER = new Set(
  `node_modules bower_components site-packages __pycache__ venv virtualenv Pods DerivedData Carthage vendor target
   Library Applications AppData $Recycle.Bin Windows Windows.old PerfLogs Recovery ProgramData Intel AMD NVIDIA Drivers MSOCache OneDriveTemp XboxGames
   Movies Music Pictures Videos Photos Public Fonts miniconda3 anaconda3 miniforge3 google-cloud-sdk SteamLibrary Steam vcpkg`
    .split(/\s+/)
    .map(s => s.toLowerCase()),
);
const BUILT = /^(build|dist|out|bin|obj|tmp|temp|cache|coverage|logs?)$/i;
const BUNDLE =
  /\.(app|photoslibrary|musiclibrary|tvlibrary|imovielibrary|fcpbundle|logicx|band|framework|xcframework|bundle|xcassets|xcodeproj|xcworkspace|xcarchive|lproj|playground|rtfd|pages|numbers|key|noindex|sparsebundle|asar)$/i;
// The other accounts of a PC, and what Go downloaded.
const NOT_HERE = /([\\/]go[\\/]pkg|:[\\/]Users[\\/](Default|Default User|All Users))$/i;
// Where a PC keeps its tools, right on a drive. Only what has a Git of its own is somebody's project there.
const TOOLS =
  /^(tools?|chocolatey|julia|python|ruby|perl|strawberry|msys|mingw|cygwin|php|go|sdks?|android|java|jdk|node(js)?|npm|selenium|hostedtoolcache|actions|games?|dell|hp|lenovo|xampp|wamp|mysql|postgres(ql)?|texlive|miktex|inetpub)[\d.\-_]*$/i;
const CONDA = /^(mini|ana|micro)?(conda|forge|mamba)\d*$/i;
const skip = (name, inside) =>
  /^[.$~]/.test(name) ||
  NEVER.has(name.toLowerCase()) ||
  /^program files/i.test(name) ||
  /^system volume/i.test(name) ||
  BUNDLE.test(name) ||
  CONDA.test(name) ||
  (inside && BUILT.test(name));

/* ---------- what a folder is ---------- */
// The first one that fits says it. Those from `also` on count only when nothing better is there.
const KINDS = [
  [/\.uproject$/i, 'Unreal'],
  [/^project\.godot$/, 'Godot'],
  [/^ProjectSettings$/, 'Unity'],
  [/^pubspec\.yaml$/, 'Flutter'],
  [/^src-tauri$/, 'Tauri'],
  [/\.(xcworkspace|xcodeproj)$/, 'Xcode'],
  [/\.(sln|slnx)$/i, '.NET'],
  [/\.(cs|fs|vb)proj$/i, '.NET'],
  [/\.vcxproj$/i, 'C++'],
  [/^(settings|build)\.gradle(\.kts)?$/, 'Gradle'],
  [/^pom\.xml$/, 'Java'],
  [/^Cargo\.toml$/, 'Rust'],
  [/^go\.mod$/, 'Go'],
  [/^Package\.swift$/, 'Swift'],
  [/^(pyproject\.toml|requirements\.txt|setup\.py|Pipfile|environment\.ya?ml|manage\.py)$/, 'Python'],
  [/^Gemfile$/, 'Ruby'],
  [/^composer\.json$/, 'PHP'],
  [/^mix\.exs$/, 'Elixir'],
  [/^platformio\.ini$/, 'PlatformIO'],
  [/\.ino$/, 'Arduino'],
  [/^CMakeLists\.txt$/, 'C++'],
  [/^(deno|bun)\.(json|jsonc|lock)$/, 'JavaScript'],
];
const LOOSE = [
  [/^wp-(content|config\.php)$/, 'WordPress'],
  [/^docker-compose\.ya?ml$|^compose\.ya?ml$|^Dockerfile$/, 'Docker'],
  [/^(CLAUDE|AGENTS)\.md$/, ''],
  [/^index\.html$/i, 'Website'],
  [/\.ipynb$/, 'Notebooks'],
  [/^Makefile$/, ''],
];
const BY_PACKAGE = [
  ['next', 'Next.js'],
  ['expo', 'Expo'],
  ['react-native', 'React Native'],
  ['electron', 'Electron'],
  ['@tauri-apps/api', 'Tauri'],
  ['nuxt', 'Nuxt'],
  ['@sveltejs/kit', 'SvelteKit'],
  ['svelte', 'Svelte'],
  ['astro', 'Astro'],
  ['@angular/core', 'Angular'],
  ['@remix-run/react', 'Remix'],
  ['vue', 'Vue'],
  ['react', 'React'],
  ['three', 'three.js'],
  ['@nestjs/core', 'NestJS'],
  ['discord.js', 'Discord bot'],
  ['express', 'Node'],
];
const head = async (file, bytes) => {
  const f = await open(file).catch(() => null);
  if (!f) return '';
  try {
    const { buffer, bytesRead } = await f.read(Buffer.alloc(bytes), 0, bytes, 0);
    return buffer.toString('utf8', 0, bytesRead);
  } catch {
    return '';
  } finally {
    await f.close().catch(() => {});
  }
};
const parsed = text => {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
};
const line = s =>
  String(s ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`#]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
/** The first thing a README says about the project, without badges and the name of the folder. */
export function readme(text, name) {
  const same = s => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  for (const raw of text.slice(0, 3000).split(/\r?\n/)) {
    if (/^\s*(```|\||---|===|\[!|!\[|>?\s*\[!\[)/.test(raw)) continue;
    const l = line(raw);
    if (l.length > 3 && /\p{L}{3}/u.test(l) && same(l) !== same(name)) return l;
  }
  return '';
}
/** Where Git keeps things for this folder: a copy made with `git worktree` says so in a file. */
async function gitOf(dir) {
  const at = path.join(dir, '.git'),
    s = await stat(at).catch(() => null);
  if (!s) return null;
  if (s.isDirectory()) return { at, main: at };
  const to = (await head(at, 1000)).match(/gitdir:\s*(.+)/)?.[1]?.trim();
  if (!to) return null;
  const real = path.resolve(dir, to),
    tree = real.match(/^(.*)[\\/]worktrees[\\/][^\\/]+$/);
  return { at: real, main: tree ? tree[1] : real, of: tree ? path.dirname(tree[1]) : '' };
}
/** What this folder is, from the names in it: null when it is only a folder. */
export async function what(dir, names) {
  const has = r => names.some(n => r.test(n)),
    git = names.includes('.git') ? await gitOf(dir) : null,
    pack = names.includes('package.json') ? parsed(await head(path.join(dir, 'package.json'), 60_000)) : null,
    strong = KINDS.find(([r]) => has(r)),
    loose = LOOSE.find(([r]) => has(r));
  if (!git && !pack && !strong && !loose) return null;
  let kind = strong?.[1] ?? '';
  if (pack) {
    const uses = { ...pack.dependencies, ...pack.devDependencies },
      found = BY_PACKAGE.find(([n]) => n in uses)?.[1];
    if (!kind || found === 'React Native' || found === 'Expo')
      kind = found ?? (names.includes('tsconfig.json') ? 'TypeScript' : 'JavaScript');
  }
  kind ||= loose?.[1] ?? '';
  const said = names.find(n => /^readme(\.(md|txt|rst|markdown))?$/i.test(n));
  let about = line(typeof pack?.description === 'string' ? pack.description : '');
  if (!about && said) about = readme(await head(path.join(dir, said), 3000), path.basename(dir));
  let when = 0,
    repo = '',
    origin = '';
  if (git) {
    const times = await Promise.all(
      [path.join(git.at, 'index'), path.join(git.at, 'logs', 'HEAD'), path.join(git.at, 'HEAD')].map(f =>
        stat(f).then(
          x => x.mtimeMs,
          () => 0,
        ),
      ),
    );
    when = Math.max(...times);
    // Only the owner and the name of the repository: an address can hold a password.
    const parts = (
      (await readFile(path.join(git.main, 'config'), 'utf8').catch(() => '')).match(/^\s*url\s*=\s*(\S+)/m)?.[1] ?? ''
    )
      .replace(/([\\/]|\.git)+$/, '')
      .split(/[\\/:]/);
    repo = parts.at(-1) ?? '';
    origin = repo && parts.length > 1 ? `${parts.at(-2)?.split('@').pop()}/${repo}`.toLowerCase() : '';
  }
  when ||= (await stat(dir).catch(() => null))?.mtimeMs ?? 0;
  const titled = typeof pack?.name === 'string' ? pack.name.replace(/^@[^/]+\//, '') : '';
  return {
    kind,
    ...(about ? { about } : {}),
    ...(repo && repo !== path.basename(dir) ? { repo } : {}),
    ...(origin ? { origin } : {}),
    ...(titled && titled !== path.basename(dir) && titled !== repo ? { titled } : {}),
    ...(git?.of ? { of: git.of } : {}),
    when: Math.round(when),
    // One stray index.html does not make a folder of folders a project.
    sure: !!(git || pack || strong),
    git: !!git,
  };
}

/* ---------- where to look ---------- */
const isDir = p =>
  stat(p).then(
    s => s.isDirectory(),
    () => false,
  );
/** The drives of a PC. Those of a network are named, never touched: they may take minutes to answer. */
export async function drives() {
  if (!WIN) return { own: [], net: [] };
  const { execFile } = await import('node:child_process'),
    mapped = await new Promise(r =>
      execFile('reg.exe', ['query', 'HKCU\\Network'], { windowsHide: true, timeout: 3000 }, (_, out) =>
        r([...String(out ?? '').matchAll(/\\Network\\([A-Z])\s*$/gim)].map(m => m[1].toUpperCase())),
      ),
    ),
    letters = [...'CDEFGHIJKLMNOPQRSTUVWXYZ'].filter(l => !mapped.includes(l)),
    there = await Promise.all(letters.map(l => isDir(`${l}:\\`)));
  return { own: letters.filter((_, i) => there[i]).map(l => `${l}:\\`), net: mapped.map(l => `${l}:\\`) };
}
export const clouds = (env = process.env) => [
  ...new Set([env.OneDrive, env.OneDriveConsumer, env.OneDriveCommercial].filter(Boolean)),
];
const EDITORS = ['Code', 'Cursor', 'Windsurf', 'VSCodium', 'Code - Insiders', 'Antigravity', 'Trae', 'Kiro'];
/** The folders opened last in an editor, wherever they are, and in Claude Code. */
export async function opened(home = homedir(), env = process.env) {
  const base = WIN
      ? env.APPDATA || path.join(home, 'AppData/Roaming')
      : MAC
        ? path.join(home, 'Library/Application Support')
        : env.XDG_CONFIG_HOME || path.join(home, '.config'),
    used = {};
  await Promise.all(
    EDITORS.map(async e => {
      const at = path.join(base, e, 'User/workspaceStorage');
      await Promise.all(
        (await readdir(at).catch(() => [])).slice(0, 600).map(async id => {
          const file = path.join(at, id, 'workspace.json'),
            uri = parsed(await head(file, 4000))?.folder;
          if (typeof uri !== 'string' || !uri.startsWith('file:///')) return;
          try {
            const p = drive(fileURLToPath(uri)),
              when = (await stat(path.join(at, id, 'state.vscdb')).catch(() => stat(file))).mtimeMs;
            used[p] = Math.max(used[p] ?? 0, Math.round(when));
          } catch {} // an address of another system
        }),
      );
    }),
  );
  const claude = {},
    at = path.join(home, '.claude/projects');
  for (const n of await readdir(at).catch(() => []))
    claude[n] = Math.round((await stat(path.join(at, n)).catch(() => null))?.mtimeMs ?? 0);
  return { used, claude };
}
const drive = p => (WIN ? p.replace(/^[a-z]:/, l => l.toUpperCase()) : p);
/** How Claude Code names the folder it keeps for a project. */
export const asClaude = p => p.replace(/[^a-zA-Z0-9]/g, '-');

/* ---------- the walk ---------- */
/**
 * Looks through `from`, the nearest folders first, and hands over what it finds as it goes: `{ projects, folders }`.
 * `drives`: the ones of these that are whole drives. A web page or a Makefile there is not yet a project: programs lie there too.
 * @param {{ from: string[], drives?: string[], tell: (found: { projects: any[], folders: string[] }) => void, until?: number, deep?: number, most?: number }} o
 */
export async function walk({ from, drives: whole = [], tell, until = Infinity, deep = DEEP, most = MOST }) {
  const seen = new Set(),
    roots = new Set(from.map(p => path.resolve(p))),
    wide = new Set(whole.map(p => path.resolve(p))),
    levels = [];
  let left = 0,
    looked = 0,
    found = { projects: [], folders: [] };
  // `inside`: how many folders further down a project goes, `of`: which project that is, `strict`: what must be there to call it one
  const put = (dir, level, inside, of = null, strict = '') => {
    const k = WIN || MAC ? dir.toLowerCase() : dir;
    if (level > deep + 2 || seen.has(k) || NOT_HERE.test(dir)) return;
    seen.add(k);
    (levels[level] ??= []).push({ dir, level, inside, of, strict });
    left++;
  };
  const next = () => {
    for (const l of levels) if (l?.length) return l.shift();
    return null;
  };
  // A folder kept elsewhere: a link on a Mac, a junction or a folder in the cloud on Windows.
  const linked = async p => {
    const to = await realpath(p).catch(() => '');
    if (!to || !(await isDir(to))) return '';
    // Every home folder of a PC has hidden links into AppData, from the days of Windows XP.
    if (/[\\/](AppData|ProgramData)([\\/]|$)/i.test(to)) return '';
    return [...roots].some(r => to === r || r.startsWith(to + path.sep)) ? '' : to;
  };
  const one = async ({ dir, level, inside, of, strict }) => {
    const root = roots.has(dir),
      all = await readdir(dir, { withFileTypes: true }).catch(() => []),
      names = all.map(e => e.name),
      is = root ? null : await what(dir, names),
      it = is && (is.git || !strict || (strict === 'sure' && is.sure)) ? is : null,
      part = of && !it?.git; // with a Git of its own it is a project of its own
    const { git, ...rest } = it ?? {};
    if (it)
      found.projects.push({
        path: dir,
        ...(part ? { in: of.path, ...(of.copy ? { of: of.copy } : {}) } : {}),
        ...rest,
      });
    else if (!root && !of) found.folders.push(dir);
    const room = git ? INSIDE : inside === null ? null : inside - 1;
    if ((room !== null && room < 0) || level >= deep) return;
    const whose = git ? { path: dir, copy: it.of } : of;
    for (const e of all) {
      if (skip(e.name, room !== null)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory())
        put(
          p,
          level + 1 + (room !== null ? 2 : 0),
          room,
          whose,
          strict || (wide.has(dir) ? (TOOLS.test(e.name) ? 'git' : 'sure') : ''),
        );
      else if (e.isSymbolicLink() && level < 3 && room === null) {
        const to = await linked(p);
        if (to) put(to === p ? p : to, level + 1, null, null, strict);
      }
    }
  };
  for (const p of roots) put(p, 0, null);
  let told = Date.now();
  const flush = () => {
    if (found.projects.length || found.folders.length) tell(found);
    found = { projects: [], folders: [] };
    told = Date.now();
  };
  let busy = 0;
  await new Promise(done => {
    const go = () => {
      while (busy < AT_ONCE && looked < most && Date.now() < until) {
        const n = next();
        if (!n) break;
        busy++;
        looked++;
        one(n)
          .catch(() => {})
          .finally(() => {
            busy--;
            left--;
            if (Date.now() - told > 400) flush();
            go();
          });
      }
      if (!busy) done(undefined);
    };
    go();
  });
  flush();
  return { looked, whole: left <= 0 };
}

async function main() {
  const o = JSON.parse(process.argv[2] ?? '{}'),
    say = x => process.stdout.write(`${JSON.stringify(x)}\n`),
    home = homedir(),
    got = await opened(home);
  say({ opened: got });
  const { own, net } = await drives();
  say({ drives: own, net });
  const extra = [...new Set([...Object.keys(got.used), ...(o.known ?? [])])];
  // Folders the user has worked in are looked at themselves, wherever they are.
  const lone = await Promise.all(
    extra.slice(0, 300).map(async p => {
      if (WIN && net.some(d => p.toUpperCase().startsWith(d))) return null;
      const names = await readdir(p).catch(() => null);
      const { git, ...rest } = (names && (await what(p, names))) ?? {};
      return names && { path: p, sure: true, when: 0, kind: '', ...rest };
    }),
  );
  say({ projects: lone.filter(Boolean), folders: [] });
  const end = await walk({
    from: [home, ...clouds(), ...own],
    drives: own,
    tell: say,
    until: Date.now() + (o.ms ?? 40_000),
  });
  say({ end });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main().catch(e => process.stdout.write(`${JSON.stringify({ error: String(e?.message ?? e) })}\n`));
  // A long answer goes out in pieces, and whoever leaves before the last one is gone takes it along: hundreds of projects were lost like that.
  await new Promise(done => process.stdout.write('', done));
  process.exit(0);
}
