// Goes through what a new person does on a real Windows PC, with the real installer: node windows/check.mjs path/to/Huddl-Setup.exe app|tools
// app: install, open, documents, close, install again, remove. tools: connect the five tools and talk to a real model.
// Made for a throwaway computer (see .github/workflows/windows.yml). It installs and removes Huddl and the AI tools, so do not run it on a PC someone uses.
import { execFile, spawn } from 'node:child_process';
import { appendFile, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { homedir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

if (process.platform !== 'win32' || !process.env.CI) throw new Error('Only for a throwaway Windows computer.');
const part = process.argv[3],
  setup = path.resolve(process.argv[2]),
  out = path.resolve('check'),
  URL_ = 'http://127.0.0.1:4749/',
  data = path.join(process.env.APPDATA, 'Huddl'),
  wait = ms => new Promise(r => setTimeout(r, ms)),
  results = [];
await mkdir(out, { recursive: true });
const ps = (code, timeout = 60_000) =>
  new Promise(r =>
    execFile('powershell.exe', ['-NoProfile', '-Command', code], { timeout, maxBuffer: 2e7 }, (e, so, se) =>
      r(`${so}${e ? se : ''}`.trim()),
    ),
  );
const say = (ok, what, more = '') => {
  results.push({ ok, what, more });
  console.log(
    `${ok === null ? '  --' : ok ? '  ok' : 'FAIL'}  ${what}${more ? `: ${String(more).replace(/\s+/g, ' ').slice(0, 600)}` : ''}`,
  );
};
async function step(what, f) {
  const at = Date.now();
  try {
    const more = await f();
    say(true, what, `${more ?? ''} (${((Date.now() - at) / 1000).toFixed(1)} s)`);
    return true;
  } catch (e) {
    say(false, what, e.message);
    return false;
  }
}
const until = async (f, ms, why) => {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    try {
      last = await f();
      if (last) return last;
    } catch (e) {
      last = e.message;
    }
    await wait(300);
  }
  throw new Error(`${typeof why === 'function' ? await why() : why} after ${ms / 1000} s${last ? ` (${last})` : ''}`);
};
// The room answers only its own page, so the check says it is that.
const PAGE = { headers: { 'sec-fetch-site': 'same-origin' } };
const up = () =>
    fetch(URL_).then(
      r => r.status === 200,
      () => false,
    ),
  api = async (p, b) => {
    const r = await fetch(
      `${URL_}api/${p}`,
      b
        ? {
            method: 'POST',
            headers: { 'content-type': 'application/json', origin: URL_.slice(0, -1) },
            body: JSON.stringify(b),
          }
        : PAGE,
    );
    if (!r.ok) throw new Error(`${p} answered ${r.status}: ${await r.text()}`);
    return r.status === 204 ? null : r.json();
  };
const need = (yes, why) => {
  if (!yes) throw new Error(why);
};
const running = async () =>
  (await ps('(Get-Process Huddl -ErrorAction SilentlyContinue | Measure-Object).Count')).trim();
let shots = 0;
const desktop = name =>
  ps(
    `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.SystemInformation]::VirtualScreen; $i=New-Object System.Drawing.Bitmap $b.Width,$b.Height; $g=[System.Drawing.Graphics]::FromImage($i); $g.CopyFromScreen($b.Left,$b.Top,0,0,$i.Size); $i.Save('${path.join(out, `${String(++shots).padStart(2, '0')}-${name}.png`)}')`,
  );
let exe = '',
  browser,
  page;
const shot = async name => {
  const file = path.join(out, `${String(++shots).padStart(2, '0')}-${name}.png`);
  await page
    .screenshot({ path: file })
    .catch(e => console.log(`      no picture of ${name}: ${e.message.split('\n')[0]}`));
};
async function open() {
  spawn(exe, ['--remote-debugging-port=9333'], { detached: true, stdio: 'ignore' }).unref();
  await until(up, 30_000, 'the room did not answer');
  browser = await until(
    () => chromium.connectOverCDP('http://127.0.0.1:9333'),
    20_000,
    'no window to connect to',
  ).catch(async e => {
    await desktop('no-window');
    const who = await ps(
      '(Get-NetTCPConnection -LocalPort 9333,4749 -ErrorAction SilentlyContinue | ForEach-Object { "$($_.LocalPort) $($_.State) $((Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue).Name)" }) -join \'; \'; (Get-Process Huddl,codex,node,powershell,cmd -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Name) $($_.Id) $($_.MainWindowTitle)" }) -join \'; \'',
    );
    throw new Error(`${e.message}. Ports and programs: ${who}`);
  });
  const at = () =>
      browser
        .contexts()[0]
        ?.pages()
        .find(p => p.url().startsWith(URL_)),
    seen = async () =>
      JSON.stringify(
        (
          await fetch('http://127.0.0.1:9333/json').then(
            r => r.json(),
            () => [],
          )
        ).map(x => [x.type, x.url]),
      );
  page = await until(at, 20_000, '').catch(async () => {
    const was = await seen();
    if (!was.includes(URL_)) {
      await desktop('not-loaded');
      throw new Error(`the window did not load the room after 20 s, it shows ${was}`);
    }
    browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
    return until(at, 10_000, `the window has the room, but it cannot be reached: ${was}`);
  });
  page.setDefaultTimeout(8000);
  page.on('pageerror', e => say(false, 'an error in the page', e.message));
  await page.waitForLoadState();
}
async function quit() {
  const s = await browser.newBrowserCDPSession();
  await s.send('Browser.close').catch(() => {});
  await until(async () => (await running()) === '0', 15_000, 'Huddl was still running');
}

console.log(await ps("(Get-CimInstance Win32_OperatingSystem).Caption + ' ' + [Environment]::OSVersion.Version"));
await step('the installer runs with one double click and opens Huddl', async () => {
  spawn(setup, [], { detached: true, stdio: 'ignore' }).unref();
  await wait(4000);
  await desktop('installing');
  await until(up, 180_000, 'Huddl did not open');
  await wait(4000);
  await desktop('first-open');
});
await step('it is installed for this person only, with shortcuts and a way to remove it', async () => {
  const found = JSON.parse(
    await ps(
      `$k = Get-ItemProperty HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\* | Where-Object DisplayName -like 'Huddl*' | Select-Object -First 1; $p = Get-Process Huddl | Select-Object -First 1; @{ exe = $p.Path; name = $k.DisplayName; version = $k.DisplayVersion; remove = $k.QuietUninstallString; desk = Test-Path "$([Environment]::GetFolderPath('Desktop'))\\Huddl.lnk"; menu = Test-Path "$([Environment]::GetFolderPath('Programs'))\\Huddl.lnk"; what = $p.MainModule.FileVersionInfo.FileDescription } | ConvertTo-Json`,
    ),
  );
  exe = found.exe;
  need(found.exe && found.remove && found.desk && found.menu, JSON.stringify(found));
  return JSON.stringify(found);
});
await step('when the window is ended by force, nothing is left running', async () => {
  await ps('Get-Process Huddl | Sort-Object StartTime | Select-Object -First 1 | Stop-Process -Force');
  await until(async () => !(await up()) && (await running()) === '0', 15_000, 'something was still running');
});
need(exe, 'Huddl was not installed, so the rest cannot be tried');
// Timed by what the window itself shows, not by how fast the check gets a hold of it.
if (part === 'app')
  await step('it opens quickly every time, also after being ended by force', async () => {
    const took = [];
    for (let i = 0; i < 8; i++) {
      const t = Date.now();
      spawn(exe, ['--remote-debugging-port=9333'], { detached: true, stdio: 'ignore' }).unref();
      let server = 0;
      await until(
        async () => {
          if (!server && (await up())) server = Date.now() - t;
          return (
            await fetch('http://127.0.0.1:9333/json').then(
              r => r.json(),
              () => [],
            )
          ).some(x => x.type === 'page' && x.url.startsWith(URL_));
        },
        60_000,
        'no window with the room',
      );
      took.push([server, Date.now() - t]);
      await wait(1500);
      await ps(
        i % 2
          ? 'Get-Process Huddl | Stop-Process -Force'
          : 'Get-Process Huddl | Sort-Object StartTime | Select-Object -First 1 | Stop-Process -Force',
      );
      await until(async () => !(await up()) && (await running()) === '0', 15_000, 'something was still running');
    }
    need(Math.max(...took.map(x => x[1])) < 15_000, `too slow: ${JSON.stringify(took)}`);
    return `room / window in ms: ${took.map(x => x.join('/')).join(', ')}`;
  });
await step('it opens again', open);
await wait(2500);
await shot('welcome');
await step('the first screen offers the five tools', async () => {
  await until(async () => (await page.locator('#welcome .acct').count()) === 5, 30_000, 'not five rows');
  return (await page.locator('#welcome .acct').allInnerTexts()).join(' / ');
});

let id = '';
// Updating, the way somebody does it: with the button, to a good version, to one whose room will not start, and to one that
// does not start at all. The installers and their signed lists are made by windows/trial.sh, in the folder given last.
if (part === 'update') {
  const from = path.resolve(process.argv[4]),
    home = path.join(data, 'room/threads'),
    version = () => ps(`(Get-Item '${exe}').VersionInfo.ProductVersion`),
    state = async () => JSON.parse(await readFile(path.join(data, 'updates/state.json'), 'utf8')),
    is = async v => (await version()).startsWith(v);
  let offered = '1.4.1';
  const feed = http
    .createServer(async (q, r) => {
      const f = path.join(from, q.url === '/huddl.json' ? `${offered}.json` : path.basename(q.url)),
        all = await readFile(f).catch(() => null);
      if (!all) return r.writeHead(404).end();
      const at = +(/bytes=(\d+)-/.exec(q.headers.range ?? '')?.[1] ?? 0);
      r.writeHead(at ? 206 : 200).end(all.subarray(at));
    })
    .listen(48791, '127.0.0.1');
  // The first screen covers everything until a tool is connected, which is not what is tried here.
  const past = () => page.evaluate(() => document.getElementById('welcome')?.remove());
  await past();
  let words;
  await step('there is something to lose', async () => {
    id = (await api('threads', {})).id;
    await api(`threads/${id}`, { title: 'Kept through every update' });
    await api('me', { name: 'Ann' });
    await api(`threads/${id}/say`, { text: 'Every word of this has to be there afterwards.' }).catch(() => {});
    await wait(1000);
    words = (await readFile(path.join(home, `${id}.jsonl`), 'utf8')).split('\n').filter(Boolean);
    return `${words.length} lines`;
  });
  const kept = async () => {
    const now = await readFile(path.join(home, `${id}.jsonl`), 'utf8'),
      s = await api('state');
    need(
      words.every(w => now.includes(w)),
      'words are missing',
    );
    need(s.threads.find(t => t.id === id)?.title === 'Kept through every update', 'the thread is gone or renamed');
    need(s.settings.me?.name === 'Ann', 'the settings are gone');
  };
  const button = async v => {
    const b = page.locator('#update:not([hidden])', { hasText: v });
    await b.waitFor({ timeout: 90_000 });
    await b.click();
    await wait(600);
  };
  await step('a new version is found and downloaded by itself, and a button offers it', async () => {
    await button('1.4.1');
    await shot('update-offered');
    need(await is('1.4.0'), 'it did not wait for the click');
  });
  await step('one click puts it in, and everything is still there', async () => {
    await page.locator('[data-up="now"]').click();
    await shot('updating');
    await until(async () => (await state()).last?.to === '1.4.1', 180_000, 'the new version did not come up');
    await until(up, 30_000, 'the room did not answer');
    need(await is('1.4.1'), `the version is ${await version()}`);
    await kept();
    const copies = await readdir(path.join(data, 'before-updates'));
    need(
      copies.length === 1 && existsSync(path.join(data, 'before-updates', copies[0], 'threads', `${id}.jsonl`)),
      'there is no copy from before the update',
    );
    await wait(4000);
    await desktop('updated');
  });
  await step('the script that did it is gone', async () => {
    await until(
      async () =>
        (await ps(
          "@(Get-CimInstance Win32_Process -Filter \"Name='cmd.exe'\" | Where-Object CommandLine -like '*update.cmd*').Count",
        )) === '0',
      30_000,
      'it was still running',
    );
  });
  // The rest needs a window the check can reach, so Huddl is opened again by hand.
  const again = async v => {
    offered = v;
    const anew = async () => {
      await ps('Get-Process Huddl | Stop-Process -Force');
      await until(async () => (await running()) === '0', 15_000, 'Huddl was still running');
      await open();
    };
    // What brings the old version back opens Huddl itself, maybe at this very moment. Then that one is there, which the
    // check cannot reach, and it is ended and opened once more.
    await anew().catch(async e => {
      if (!(await up())) throw e;
      console.log('      Huddl had opened itself meanwhile, so it is opened once more');
      await anew();
    });
    await wait(1500);
    await past();
    await button(v);
    await page.locator('[data-up="now"]').click();
  };
  await step('a version whose room does not start offers the way back, and takes it', async () => {
    await again('1.4.2');
    await until(() => is('1.4.2'), 120_000, 'it was not put in');
    await until(
      async () =>
        (await ps("(Get-Process Huddl | Where-Object MainWindowTitle -eq 'Huddl').MainWindowTitle")).includes('Huddl'),
      60_000,
      'nothing was said',
    );
    await wait(20_000);
    await desktop('will-not-start');
    await ps(
      "$w = New-Object -ComObject WScript.Shell; $p = (Get-Process Huddl | Where-Object MainWindowTitle -eq 'Huddl' | Select-Object -First 1).Id; $w.AppActivate($p); Start-Sleep 1; $w.SendKeys('{ENTER}')",
    );
    await until(async () => (await is('1.4.1')) && (await up()), 180_000, 'it did not go back');
    await kept();
    need((await state()).bad?.includes('1.4.2'), 'it would offer the same one again');
  });
  await step('a version that does not start at all is undone without anybody doing anything', async () => {
    await again('1.4.3');
    await until(() => is('1.4.3'), 120_000, 'it was not put in');
    await until(async () => (await is('1.4.1')) && (await up()), 330_000, 'it did not go back');
    await kept();
  });
  await step('the newest version still goes in after all that', async () => {
    await again('1.4.4');
    await until(
      async () => (await state()).last?.to === '1.4.4' && (await up()),
      180_000,
      'the new version did not come up',
    );
    await kept();
  });
  feed.close();
  // What follows is tried on the updated copy, in a window the check can reach.
  await ps('Get-Process Huddl | Stop-Process -Force');
  await until(async () => (await running()) === '0', 15_000, 'Huddl was still running');
  await open();
  await wait(1500);
}

// On many computers Codex's two ports are taken, by Windows itself for Hyper-V or WSL or by another program, and the
// sign-in page cannot come back to it. A port kept with netsh can still be opened by name, so here they are really taken.
if (part === 'codex') {
  const wayOf = async () => (await api('setup')).find(t => t.id === 'codex'),
    card = page.locator('#welcome [data-t="codex"]'),
    hold = port =>
      new Promise((ok, no) => {
        const s = net.createServer(c => c.destroy());
        s.once('error', no);
        s.listen(port, '127.0.0.1', () => ok(s));
      }),
    code = (ms = 60_000) => {
      let last;
      return until(
        async () => {
          last = (await wayOf()).way;
          if (last?.step === 'failed') throw new Error(`it gave up: ${last.why}`);
          return last?.code && last;
        },
        ms,
        'no code came',
      ).catch(e => {
        throw new Error(`${e.message} ${JSON.stringify({ ...last, url: last?.url?.split('?')[0] })}`);
      });
    },
    shown = async way => {
      const from = Date.now();
      await card
        .locator('a[data-code]')
        .waitFor({ timeout: 20_000 })
        .catch(async () => {
          const text = (await card.innerText()).replace(/\s+/g, ' ');
          throw new Error(`the page does not show the code. By code: ${way.byCode}. It says: ${text}`);
        });
      await card.scrollIntoViewIfNeeded();
      return `${new URL(way.url).host}, on the page after ${Date.now() - from} ms`;
    };
  await step('Codex installs and opens its sign-in page', async () => {
    await card.locator('[data-act="connect"]').click();
    const way = await until(async () => (await wayOf()).way?.url && (await wayOf()).way, 150_000, 'no page came');
    await wait(1500);
    await shot('codex-page');
    return way.url.split('?')[0];
  });
  await step('Use a code instead gives a code', async () => {
    await card.locator('[data-act="code"]').click();
    const host = await shown(await code());
    await shot('codex-code');
    return host;
  });
  await api('setup', { do: 'cancel', id: 'codex' }).catch(() => {});
  await wait(1500);
  await step('with its ports taken, Codex goes on with a code by itself', async () => {
    const held = [];
    try {
      for (const p of [1455, 1457]) held.push(await until(() => hold(p), 20_000, `port ${p} was never free`));
      await api('setup', { do: 'connect', id: 'codex' });
      return await shown(await code());
    } finally {
      await shot('codex-ports-taken');
      for (const s of held) s.close();
      await api('setup', { do: 'cancel', id: 'codex' }).catch(() => {});
    }
  });

  // Signed in is not the same as working. A made-up key signs it in without asking OpenAI, and the list of models needs none either.
  const exe = path.join(process.env.LOCALAPPDATA, 'Programs/OpenAI/Codex/bin/codex.exe'),
    home = path.join(process.env.USERPROFILE, '.codex'),
    settings = path.join(home, 'config.toml'),
    told = (...args) =>
      new Promise(ok => {
        execFile(exe, args, { windowsHide: true, timeout: 60_000 }, (_e, out, err) =>
          ok(`${out}${err}`.trim()),
        ).stdin?.end('sk-test-not-a-real-key');
      }),
    names = async () => {
      const l = await api('setup', { do: 'check' }),
        c = l.find(p => p.id === 'codex');
      if (!c?.models.length) throw new Error(c ? `no models: ${c.error}` : 'Codex is not in the list');
      return `${c.models.length} models, ${c.models[0].name} first`;
    };
  await step('signed in, Codex names its models', async () => {
    const version = await told('--version');
    await told('login', '--with-api-key');
    await until(async () => (await wayOf()).ready, 60_000, 'it never counted as signed in');
    return `${version}: ${await names()}`;
  });
  await shot('codex-ready');
  await step('tools with odd names do not keep Codex from starting', async () => {
    await mkdir(home, { recursive: true });
    await writeFile(
      settings,
      ['a.b', 'my tool', 'plain'].map(n => `[mcp_servers."${n}"]\ncommand = "cmd"\nargs = ["/c", "exit"]\n`).join('\n'),
    );
    return names();
  });
  await step('when Codex cannot start, the page says why', async () => {
    await writeFile(settings, 'this is = = not toml');
    const why = await names().then(
      () => 'it started all the same',
      e => e.message,
    );
    await writeFile(settings, '');
    if (!/toml|config|parse/i.test(why)) throw new Error(why);
    return why;
  });
  // The one many people already have: an old one, from npm.
  await step('an old Codex says so or works, and Update puts the newest in its place', async () => {
    await ps(
      `Remove-Item -Recurse -Force "$env:LOCALAPPDATA\\Programs\\OpenAI\\Codex"; npm install -g @openai/codex@0.110.0`,
      180_000,
    );
    const old = await names().catch(e => e.message);
    await shot('codex-old');
    await api('setup', { do: 'update', id: 'codex' });
    await until(async () => !(await wayOf()).way && existsSync(exe), 150_000, 'the newest never came');
    return `old: ${old}. Now ${await told('--version')}: ${await names()}`;
  });
}

if (part === 'tools') {
  // Every tool is really installed by its Connect button. Signing in needs a person, so it stops at the sign-in page.
  await step('all five Connect buttons can be pressed', async () => {
    for (const id of ['claude', 'codex', 'cursor', 'kimi', 'opencode']) {
      const b = page.locator(`#welcome [data-t="${id}"] [data-act="connect"]`);
      if (await b.count()) await b.click();
    }
  });
  await wait(1500);
  await shot('installing-tools');
  const from = Date.now(),
    seen = {};
  while (Date.now() - from < 240_000) {
    const l = await api('setup').catch(() => []);
    for (const t of l)
      if (!seen[t.id] && (t.ready || t.way?.step === 'failed' || t.way?.url))
        seen[t.id] = {
          s: Math.round((Date.now() - from) / 1000),
          installed: t.installed,
          ready: t.ready,
          step: t.way?.step,
          failed: t.way?.failed,
          why: t.way?.why,
          page: t.way?.url && new URL(t.way.url).host,
          code: !!t.way?.code,
          paste: !!t.way?.paste,
        };
    if (Object.keys(seen).length === 5) break;
    await wait(1500);
  }
  await shot('tools-installed');
  await desktop('tools-installed');
  const last = await api('setup');
  for (const t of last) {
    const s = seen[t.id];
    say(
      !!s && s.installed && (s.ready || !!s.page),
      `${t.name} installs and gets to its sign-in`,
      JSON.stringify(s ?? { installed: t.installed, way: { ...t.way, url: undefined } }),
    );
  }
  for (const t of last) if (t.way) await api('setup', { do: 'cancel', id: t.id }).catch(() => {});

  // OpenCode has models that need no account, so a real conversation can be had.
  await step('Start opens a conversation', async () => {
    const go = page.locator('#welcome .ends .main');
    await until(() => go.isEnabled(), 40_000, 'Start stayed grey');
    await go.click();
    await until(async () => !(await page.locator('#welcome').count()), 120_000, 'the first screen stayed');
    id = new URL(page.url()).hash.slice(1);
    const t = await api(`threads/${id}`);
    return t.seats.map(s => `${s.name} (${s.provider} ${s.model})`).join(', ');
  });
  await wait(1500);
  await shot('empty-thread');
  // Five tools are installed by now, and one is connected. Nobody may be offered what they cannot use.
  await step('only what is connected shows up', async () => {
    const s = await api('state'),
      got = (s.catalog ?? []).map(p => p.id).join();
    if (got !== 'opencode') throw new Error(`the list of models has ${got || 'nothing'}`);
    const meters = Object.keys(s.usage ?? {}).filter(k => k !== 'opencode');
    if (meters.length) throw new Error(`there are meters for ${meters.join()}`);
    await page.evaluate(async () => {
      const m = await import('/person.js');
      m.editSeat(document.querySelector('#send'), null);
    });
    await wait(1200);
    await shot('add-someone');
    const rail = await page.locator('.edit .rail [data-p]').count();
    await page.keyboard.press('Escape');
    if (rail !== 1) throw new Error(`${rail} providers to choose from`);
  });
  if (id)
    await step('a real model answers', async () => {
      await page.locator('#text').fill('Say hello in one short sentence and tell me one thing you like about Windows.');
      await page.locator('#send').click();
      await wait(3000);
      await shot('answering');
      const t = await until(
        async () => {
          const t = await api(`threads/${id}`);
          return t.messages.some(m => m.from !== 'user') && t;
        },
        150_000,
        'nobody answered',
      ).catch(async e => {
        await shot('no-answer');
        throw new Error(
          `${e.message}. ${(
            await page
              .locator('#live')
              .innerText()
              .catch(() => '')
          ).slice(0, 300)}`,
        );
      });
      await wait(1500);
      await shot('answered');
      return t.messages.find(m => m.from !== 'user').text;
    });
  if (id)
    await step('a model runs a command after a yes, and hands over a document', async () => {
      await api(`threads/${id}/stop`, {}).catch(() => {});
      await page
        .locator('#text')
        .fill(
          'Two jobs. First, run a command on this computer that writes the word hello into a file called huddl-check.txt on the Desktop. Then hand me a short report titled Windows check, as a document with your report tool, saying what you ran.',
        );
      await page.locator('#send').click();
      const end = Date.now() + 240_000;
      let t,
        docs = [],
        asked = 0;
      while (Date.now() < end) {
        t = await api(`threads/${id}`);
        docs = t.messages.flatMap(m => m.reports ?? []);
        for (const a of t.acts ?? [])
          if (a.state === 'waiting') {
            if (!asked++) {
              await wait(800);
              await shot('asks-first');
            }
            await api(`threads/${id}/act`, { id: a.id, do: 'allow' }).catch(e => console.log(`      ${e.message}`));
          }
        if ((t.acts ?? []).some(a => a.kind === 'run' && a.state === 'done') && docs.length) break;
        await wait(1500);
      }
      await wait(1500);
      await shot('after-command');
      const acts = (t.acts ?? []).map(a => `${a.kind} ${a.state} ${a.title ?? ''} ${a.command ?? ''}`).join(' / ');
      need(
        (t.acts ?? []).some(a => a.kind === 'run' && a.state === 'done'),
        `no command finished: ${acts || 'nothing was tried'}. Last words: ${t.messages.at(-1)?.text?.slice(0, 200)}`,
      );
      need(docs.length, `no document. ${acts}`);
      return acts;
    });
} else if (part === 'update') {
  // Threads from before, and no account: the first screen does not come, so the thread itself has to say what is missing.
  await step('a copy with threads and no account says so, and takes you to connecting one', async () => {
    const t = await api('threads', {});
    await page.evaluate(id => (location.hash = id), t.id);
    await page.reload();
    await page.locator('.hello [data-do="accounts"]').click({ timeout: 40_000 });
    await page.locator('#settings').getByText('Codex', { exact: true }).first().waitFor({ timeout: 10_000 });
    await shot('nobody-connected');
    await page.keyboard.press('Escape');
  });
} else {
  // A provider with the person's own key, by its address. The one here is made up and answers the same words every time.
  await step('with nothing but an own key: it is tried, kept sealed, Start works and it answers', async () => {
    const key = 'check-key-0123456789',
      heard = new Set(),
      fake = http.createServer((q, r) => {
        heard.add(q.headers.authorization);
        if (q.url.endsWith('/models'))
          return r.setHeader('content-type', 'application/json').end(JSON.stringify({ data: [{ id: 'echo-1' }] }));
        q.resume();
        q.on('end', () => {
          const part = (delta, finish_reason = null) =>
            `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 1, model: 'echo-1', choices: [{ index: 0, delta, finish_reason }] })}\n\n`;
          r.setHeader('content-type', 'text/event-stream');
          r.end(`${part({ role: 'assistant', content: 'Ready.' })}${part({}, 'stop')}data: [DONE]\n\n`);
        });
      });
    await new Promise(ok => fake.listen(4801, '127.0.0.1', ok));
    try {
      const v = await api('keys', { do: 'add', name: 'Checker', url: 'http://127.0.0.1:4801/v1', key }),
        mine = v.have.find(x => x.name === 'Checker');
      need(mine && !mine.trouble, JSON.stringify(v.have));
      need(
        [...heard].every(h => h === `Bearer ${key}`),
        'the key did not reach it',
      );
      for (const f of await readdir(path.join(data, 'room'), { recursive: true })) {
        const at = path.join(data, 'room', f),
          i = await stat(at).catch(() => null);
        if (i?.isFile() && i.size < 3e6)
          need(!(await readFile(at).catch(() => Buffer.alloc(0))).includes(key), `the key can be read in ${f}`);
      }
      await api('budgets', { id: mine.id, label: 'This month', at: 5 });
      const kept = path.join(data, 'room/budgets.json');
      need(
        (await until(() => readFile(kept, 'utf8'), 5000, 'no budget was written')).includes('This month'),
        'the budget is not there',
      );
      await page.reload();
      const go = page.locator('#welcome .ends .main');
      await until(() => go.isEnabled(), 40_000, 'Start stayed grey');
      await go.click();
      await until(async () => !(await page.locator('#welcome').count()), 60_000, 'the first screen stayed');
      await wait(1000);
      await page.locator('#text').fill('Are you there?');
      await page.locator('#send').click();
      const talk = new URL(page.url()).hash.slice(1);
      await until(
        async () => (await api(`threads/${talk}`)).messages.some(m => m.from !== 'user' && /Ready/.test(m.text)),
        60_000,
        'no answer in the thread',
      );
      await shot('own-key');
      await page.keyboard.press('Control+,');
      await wait(1000);
      await page.locator('#settings').getByText('AI accounts', { exact: true }).first().click();
      await wait(1500);
      await page.locator('.keyed').first().scrollIntoViewIfNeeded();
      await shot('settings-keys');
      await page.keyboard.press('Escape');
      await api('keys', { do: 'remove', id: mine.id });
      need(!(await api('keys')).have.length, 'it could not be taken away');
      return `${v.known.length} to pick from`;
    } finally {
      fake.closeAllConnections();
      fake.close();
    }
  });
  id = (await api('threads', {})).id;

  // A document that is always the same, so the pages can be compared with the Mac's.
  await step('a project is found wherever it lies, and its folder can be walked to', async () => {
    const drive = (await stat('D:\\').catch(() => null)) ? 'D:\\' : 'C:\\',
      far = path.join(drive, 'huddl-work', 'clients', 'Shop Floor'),
      near = path.join(homedir(), 'Desktop', 'InvoiceTool'),
      docs = path.join(homedir(), 'OneDrive', 'Documents', 'Weather Bot');
    for (const d of [far, near, docs]) await mkdir(d, { recursive: true });
    await writeFile(path.join(far, 'package.json'), '{"description":"Orders and stock","dependencies":{"next":"1"}}');
    await writeFile(path.join(near, 'InvoiceTool.sln'), '');
    await writeFile(path.join(docs, 'requirements.txt'), '');
    const t = await api('threads', {});
    await page.locator(`.hit[data-id="${t.id}"]`).click();
    // Nobody is connected here any more, so it is reached from the message box.
    await page.locator('.tools [data-do="plus"]').first().click();
    await page.locator('#pop .opt', { hasText: 'Pick a project' }).click();
    const input = page.locator('#pop.folders .find input'),
      top = page.locator('#pop.folders .frow').first(),
      took = [];
    for (const [typed, name] of [
      ['shop flor', 'Shop Floor'],
      ['invoicetool', 'InvoiceTool'],
      ['wether', 'Weather Bot'],
      [`${far.slice(0, -3)}`, 'Shop Floor'],
    ]) {
      const from = Date.now();
      await input.fill(typed);
      await until(
        async () => (await top.innerText().catch(() => '')).startsWith(name),
        45_000,
        async () => {
          const all = await api('projects?q='),
            same = await api(`projects?q=${encodeURIComponent(typed)}`),
            kept = JSON.parse(await readFile(path.join(data, 'room/places.json'), 'utf8').catch(() => '{}'));
          return `${typed} does not find ${name}: ${JSON.stringify({ looking: all.looking, all: all.rows.map(r => r.path).slice(0, 12), same: same.rows.length, kept: kept.at && new Date(kept.at), projects: kept.projects?.length, folders: kept.folders?.length, has: (kept.projects ?? []).filter(p => p.path.includes('huddl-work')).map(p => p.path) })}`;
        },
      );
      took.push(Date.now() - from);
    }
    await shot('picker');
    await page.locator(`#pop.folders .fplaces button[data-at="${drive.replace('\\', '\\\\')}"]`).click();
    for (const n of ['huddl-work', 'clients', 'Shop Floor'])
      await page.locator('#pop.folders .frow b', { hasText: new RegExp(`^${n}$`) }).click();
    await until(
      async () => (await page.locator('#pop.folders .ffoot').innerText()).includes('Work in Shop Floor'),
      10_000,
      'it did not get there',
    );
    await shot('picker-inside');
    const strip = await page.evaluate(() => Number.parseFloat(getComputedStyle(document.body).paddingTop)),
      box = await page.locator('#pop.folders').boundingBox();
    need(box.y >= strip, `it lies under the window buttons: ${box.y} of ${strip}`);
    await page.locator('#pop.folders .ffoot .btn.main').click();
    await until(async () => (await api(`threads/${t.id}`)).folder === far, 10_000, 'the thread does not work there');
    return `found in ms: ${took.join(', ')}, places: ${(await api('folders')).places.map(x => x.name).join(', ')}`;
  });
  await step('it quits cleanly', quit);
  const doc = {
    t: 'report',
    id: 'abcdef01',
    title: 'Resume, Ann Example',
    by: 'opencode',
    at: new Date().toISOString(),
    text: `# Ann Example\nSpringfield | (555) 555-0143 | ann@example.com\n\n## Experience\n### Lead, Example Cafe | Mar 2021 to Present\n*Springfield*\n- Ran a team of six and kept the numbers straight\n- Cut waste by planning orders a week ahead\n\n### Cook, Example Diner | 2016 to 2018\n- Cooked for eighty people a night\n\n## Skills\n**Tools:** tills, rotas, spreadsheets\n\n## Certificates\n- Food safety | 2024`,
  };
  if (id) {
    const f = path.join(data, 'room/threads', `${id}.jsonl`);
    if (existsSync(f)) await appendFile(f, `${JSON.stringify(doc)}\n`);
  }
  await step('it opens with the conversation still there', async () => {
    await open();
    need(
      (await api('state')).threads.some(t => t.id === id),
      'the conversation is gone',
    );
  });
  if (id) {
    await page.goto(`${URL_}#${id}`);
    await page.reload();
    await wait(2500);
    await step('a document becomes a PDF', async () => {
      const r = await fetch(`${URL_}api/threads/${id}/reports/abcdef01.pdf`, PAGE),
        b = Buffer.from(await r.arrayBuffer());
      need(r.ok && b.subarray(0, 4).toString() === '%PDF', `${r.status} ${b.toString().slice(0, 200)}`);
      await writeFile(path.join(out, 'resume.pdf'), b);
      return `${b.length} bytes`;
    });
    await step('a document becomes a Word file', async () => {
      const r = await fetch(`${URL_}api/threads/${id}/reports/abcdef01.docx`, PAGE),
        b = Buffer.from(await r.arrayBuffer());
      need(r.ok && b.subarray(0, 2).toString() === 'PK', `${r.status}`);
      await writeFile(path.join(out, 'resume.docx'), b);
    });
    await step('the Files tab lists what was made', async () => {
      const l = await api(`threads/${id}/made`);
      await page.keyboard.press('Control+7');
      await wait(2500);
      await shot('files');
      return JSON.stringify(l).slice(0, 400);
    });
  }
  // Windows draws minimise, maximise and close over the page. Nothing people press may lie there, or be cut off at the side.
  const clear = async where => {
    const r = await page.evaluate(() => {
      const high = Math.round(navigator.windowControlsOverlay?.getTitlebarAreaRect().height ?? 0),
        seen = [...document.querySelectorAll('button, a, input, textarea, h1, [role="tab"]')].filter(e => {
          const b = e.getBoundingClientRect(),
            on = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
          return b.width > 1 && on && (on === e || e.contains(on));
        }),
        name = e => (e.id || e.getAttribute('aria-label') || e.textContent).trim().slice(0, 30);
      return {
        high,
        under: seen.filter(e => e.getBoundingClientRect().top < high - 1).map(name),
        cut: seen.filter(e => e.getBoundingClientRect().right > innerWidth + 1).map(name),
      };
    });
    need(r.high > 20, `the window's buttons have no strip in ${where}`);
    need(!r.under.length, `under the window's buttons in ${where}: ${r.under.join(', ')}`);
    need(!r.cut.length, `cut off in ${where}: ${r.cut.join(', ')}`);
  };
  // The parts of the page people use most, one after the other. A script error in any of them counts, through 'pageerror' above.
  if (id)
    for (const tab of await page.locator('[data-do="tab"]:visible').evaluateAll(l => l.map(x => x.dataset.v)))
      await step(`the ${tab} panel opens`, async () => {
        await page.locator(`[data-do="tab"][data-v="${tab}"]`).first().click();
        await wait(1200);
        await shot(`panel-${tab}`);
        await clear(tab);
      });
  await step('Settings opens', async () => {
    await page.keyboard.press('Control+,');
    await wait(1500);
    await shot('settings');
    need(await page.locator('#settings').isVisible(), 'no Settings');
    await clear('Settings');
    await page.keyboard.press('Escape');
  });
  await step('closing the window keeps the room going, and opening Huddl again shows it', async () => {
    await ps('(Get-Process Huddl | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1).CloseMainWindow()');
    await wait(1500);
    need(await up(), 'the room ended');
    const hidden = await ps('(Get-Process Huddl | Where-Object MainWindowHandle -ne 0 | Measure-Object).Count');
    spawn(exe, [], { detached: true, stdio: 'ignore' }).unref();
    await wait(2500);
    const shown = await ps('(Get-Process Huddl | Where-Object MainWindowHandle -ne 0 | Measure-Object).Count');
    await desktop('reopened');
    need(hidden === '0' && shown === '1', `windows after closing ${hidden}, after opening ${shown}`);
  });

  await step('installing over a running copy keeps everything', async () => {
    await browser.close().catch(() => {});
    const before = (await stat(path.join(data, 'room/threads', `${id}.jsonl`))).size;
    await new Promise((ok, no) =>
      spawn(setup, ['/S', '--force-run'], { stdio: 'ignore' })
        .on('error', no)
        .on('close', c => (c ? no(new Error(`the installer ended with ${c}`)) : ok())),
    );
    await until(up, 60_000, 'Huddl did not come back');
    need(
      (await api('state')).threads.some(t => t.id === id),
      'the conversation is gone',
    );
    need((await stat(path.join(data, 'room/threads', `${id}.jsonl`))).size >= before, 'the conversation got shorter');
  });
  await step('removing it takes the app and leaves the conversations', async () => {
    await ps('Get-Process Huddl | Stop-Process -Force');
    await wait(1500);
    const dir = path.dirname(exe);
    spawn(path.join(dir, 'Uninstall Huddl.exe'), ['/S'], { stdio: 'ignore' });
    await until(() => !existsSync(exe), 60_000, 'the app was still there');
    need(existsSync(path.join(data, 'room/threads', `${id}.jsonl`)), 'the conversations went too');
  });
}

const log = await readFile(path.join(data, 'room.log'), 'utf8').catch(() => 'no log');
await writeFile(path.join(out, 'room.log'), log);
console.log(`\nThe room's own log:\n${log.slice(-3000)}`);
const bad = results.filter(r => r.ok === false);
await writeFile(path.join(out, 'results.json'), JSON.stringify(results, null, 2));
console.log(
  `\n${results.length - bad.length} fine, ${bad.length} not. Pictures: ${(await readdir(out)).filter(f => f.endsWith('.png')).length}`,
);
process.exit(bad.length ? 1 : 0);
