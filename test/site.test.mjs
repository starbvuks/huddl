// The site for people who want to download Huddl: it has to open, carry everything it shows, and claim only what the README says.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, '..'),
  SITE = path.join(ROOT, 'site');
const page = await readFile(path.join(SITE, 'index.html'), 'utf8');
const attr = name => [...page.matchAll(new RegExp(`\\s${name}="([^"]+)"`, 'g'))].map(m => m[1]);
const freePort = () =>
  new Promise(yes => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => yes(port));
    });
  });

test('the site carries every file it points at', async () => {
  const local = [...attr('src'), ...attr('srcset'), ...attr('href'), ...attr('data-shot')].filter(
    u => !/^(https?:|mailto:|#|data:)/.test(u),
  );
  assert.ok(local.length > 8, 'the page should point at its styles, script, icon and pictures');
  for (const u of new Set(local))
    assert.ok((await stat(path.join(SITE, u.split(/[?#]/)[0]))).size > 0, `${u} is missing or empty`);
});

test('nothing on the site is loaded from somewhere else', async () => {
  const css = await readFile(path.join(SITE, 'site.css'), 'utf8'),
    js = await readFile(path.join(SITE, 'site.js'), 'utf8');
  assert.deepEqual(
    attr('src').filter(u => /^https?:/.test(u)),
    [],
    'no picture or script from another server',
  );
  assert.doesNotMatch(css, /url\(\s*['"]?https?:/);
  assert.doesNotMatch(css, /@import/);
  assert.doesNotMatch(js, /fetch\(|import\(/);
});

test('every number on the site is one the README or the list of features gives', async () => {
  const docs = (
      await Promise.all(['README.md', 'docs/FEATURES.md'].map(f => readFile(path.join(ROOT, f), 'utf8')))
    ).join('\n'),
    proofs = attr('data-proof');
  assert.ok(proofs.length >= 8, 'the numbers should say where they come from');
  for (const p of proofs) assert.ok(docs.includes(p), `neither the README nor docs/FEATURES.md says "${p}"`);
});

test('the product pictures are real captures, not placeholders', async () => {
  const shots = [
    ...new Set([...attr('src'), ...attr('srcset'), ...attr('data-shot')].filter(u => u.startsWith('shots/'))),
  ];
  assert.ok(shots.length >= 5, 'at least five pictures of the app');
  for (const s of shots) {
    // The 390px phone capture also has its dimensions and hash checked in use-pictures.
    const minimum = s === 'shots/use/phone.webp' ? 20_000 : 40_000;
    assert.ok((await stat(path.join(SITE, s))).size > minimum, `${s} is too small to be a capture of the app`);
  }
});

test('the pictures come from a room with work in it, so its map never says nobody is at work', async () => {
  // The captures are made from the made-up threads in site/tools/demo.mjs. When an older copy of that file wrote the
  // pictures, the map in them said "Nobody at work". The thread in the hero needs a finished job and one that is under way.
  const demo = await readFile(path.join(SITE, 'tools', 'demo.mjs'), 'utf8');
  const jobs = [...demo.matchAll(/\{ id: 'j\d+',[^}]*\}/g)].map(m => m[0]);
  assert.ok(
    jobs.some(j => /state: 'done'/.test(j)),
    'the demo has a job that is done',
  );
  assert.ok(
    jobs.some(j => /resumeState: 'doing'|state: 'doing'/.test(j)),
    'the demo has a job that is under way',
  );
  assert.match(demo, /t: 'job'/, 'and the jobs are written into the thread the pictures are taken from');
});

test('the four-pane capture reloads a pane that stayed empty', async () => {
  // Four iframes each boot the room. Under load one can stay empty, the deck never comes up,
  // and --shots times out waiting for four panes even though the other three have drawn.
  const demo = await readFile(path.join(SITE, 'tools', 'demo.mjs'), 'utf8');
  const at = demo.indexOf("'four panes'");
  assert.ok(at > 0, 'the capture waits for four panes');
  const around = demo.slice(Math.max(0, at - 400), at + 900);
  assert.match(around, /location\.reload\(\)|\.src\s*=\s*.*src/, 'an empty pane is loaded again');
  assert.match(around, /four panes/, 'and the wait is tried again after that');
});

test('a finished capture run ends, so the proof can go on to the site tests', async () => {
  // --shots used to print "shots done" and then sit on the open DevTools socket, so the proof never reached the tests.
  const demo = await readFile(path.join(SITE, 'tools', 'demo.mjs'), 'utf8');
  assert.match(demo, /shots done['"]\);\s*process\.exit\(0\)/, 'a successful --shots run exits');
});

test('the people-panel capture waits for the model name the room actually prints', async () => {
  // After a signed-out maker, the people panel spells gpt-6.3-astra as GPT-6.3 Astra. A redrawn tab bar can also
  // swallow the first click, so the capture re-clicks People and accepts either rendering of the name.
  const demo = await readFile(path.join(SITE, 'tools', 'demo.mjs'), 'utf8');
  assert.match(demo, /GPT-6\.3 Astra/, 'the people-panel wait looks for the spelled model name');
  assert.match(demo, /attempt >= 2/, 'and it clicks the People tab again if the first click is swallowed');
});

test('the hero thread is long like a real room, and its later messages answer the earlier ones', async () => {
  // A short, tidy thread is why the pictures looked staged next to the app in daily use. The hero thread needs a
  // real arc: later messages pointing back by number, reactions, a decision on the board, and more work finished.
  const demo = await readFile(path.join(SITE, 'tools', 'demo.mjs'), 'utf8');
  const main = demo.slice(demo.indexOf('const MAIN'), demo.indexOf('const TEAM =', demo.indexOf('const MAIN')));
  const messages = main.match(/\n {4}\['/g) ?? [];
  assert.ok(
    messages.length >= 18,
    `the hero thread has ${messages.length} messages, like a conversation that has been going`,
  );
  assert.match(main, /#4/, 'a later message answers an earlier one by its number');
  assert.match(main, /#16/, 'the thread goes on past the plan document and refers back across it');
  assert.match(main, /id: 'j004'[^}]*state: 'done'/, 'and more of its work has finished since the plan was written');
  const grokFirst = main.match(/\['grok', '([^']+)'/)?.[1] ?? '';
  assert.ok(!grokFirst.includes('week'), 'the first Grok answer cannot mention a week it has not read yet');
  assert.ok(grokFirst.includes('both think they saved'), 'and his tile carries the consequence, not just the question');
  assert.match(
    main,
    /bring it in when it is ready/,
    'a message from the user stands between the queue report and the plan document, so each is its own message',
  );
  assert.ok(!main.includes('—'), 'no long dashes in the thread the pictures show large');
  assert.match(main, /A week assumes one device/, 'and the reply to it carries the link back to Claude’s estimate');
});

test('there is a way to download it, and to skip the motion', async () => {
  assert.match(page, /data-download="mac"/);
  assert.match(page, /data-download="win"/);
  assert.match(await readFile(path.join(SITE, 'site.css'), 'utf8'), /prefers-reduced-motion/);
});

test('each download button leads straight to its file on the newest full release', async () => {
  const base = 'https://github.com/starbvuks/huddl/releases/latest/download/';
  const want = { mac: `${base}Huddl-Mac-arm64.zip`, win: `${base}Huddl-Windows.exe` };
  const buttons = [...page.matchAll(/<a\b[^>]*data-download="(mac|win)"[^>]*>/g)];
  assert.ok(buttons.length >= 4, 'a pair at the top and a pair at the end');
  for (const [tag, which] of buttons)
    assert.equal(/href="([^"]+)"/.exec(tag)?.[1], want[which], `the ${which} button, also without the script`);
  const js = await readFile(path.join(SITE, 'site.js'), 'utf8');
  for (const url of Object.values(want)) assert.ok(js.includes(`'${url}'`), `the script leads to ${url} too`);
  const pack = await readFile(path.join(ROOT, 'mac', 'package.sh'), 'utf8');
  assert.ok(pack.includes('Huddl-Mac-arm64.zip'), 'and the Mac package is built under the name the button asks for');
});

test('on a narrow screen a numbered note still has its mark in a picture, and the picture comes first', async () => {
  const css = await readFile(path.join(SITE, 'site.css'), 'utf8');
  // overflow: hidden turns a plate into the scroller its pictures' slide-in is timed against, so they stop halfway and are cut off.
  assert.doesNotMatch(
    css,
    /\.(trio|plate)[^{}]*\{[^}]*overflow: hidden/,
    'a plate cuts its pictures off with clip, never hidden',
  );
  for (const [scene] of page.matchAll(/<article class="scene[^"]*">[\s\S]*?<\/article>/g)) {
    const notes = (/<ol class="notes[\s\S]*?<\/ol>/.exec(scene)?.[0].match(/<li>/g) ?? []).length;
    if (!notes) continue;
    const shots = scene.split(/<div class="shot /).slice(1);
    for (let n = 1; n <= notes; n++) {
      const carriers = shots.filter(s => new RegExp(`<i class="pin"[^>]*>${n}</i>`).test(s));
      assert.ok(carriers.length, `note ${n} has a mark in a picture`);
      // A mark the narrow layout hides (the crop no longer reaches it) needs a second picture that still shows it.
      if (
        /class="scene flip"/.test(scene) &&
        new RegExp(`\\.pin:nth-of-type\\(${n}\\) \\{ display: none; \\}`).test(css)
      )
        assert.ok(carriers.length >= 2, `note ${n} loses its mark on a phone and nothing else shows it`);
    }
    // Notes that sit beside the picture on a wide screen must not end up above it when the columns stack.
    if (/class="scene flip"/.test(scene))
      assert.match(css, /\.scene\.flip \.copy \{ display: contents; \}/, 'stacked, the picture comes before its notes');
  }
});

test('on a phone the build scene shows the capture made for that width, with every mark inside it', async () => {
  const css = await readFile(path.join(SITE, 'site.css'), 'utf8'),
    phone = css.slice(css.indexOf('@media (max-width: 760px)')),
    scene = /<article class="scene flip">[\s\S]*?<\/article>/.exec(page)[0];
  // A crop of the wide capture cut every line of code off at the right edge; the narrow capture wraps the code instead.
  assert.match(
    scene,
    /<source media="\(max-width: 760px\)" srcset="shots\/build-narrow\.webp"/,
    'the narrow capture is swapped in at the phone width',
  );
  const n = name => Number(new RegExp(`\\.scene\\.flip \\.shot \\{[^}]*--${name}: ([\\d.]+)`).exec(phone)?.[1]);
  const [ar, x0, x1, y0, y1] = ['ar', 'x0', 'x1', 'y0', 'y1'].map(n);
  assert.ok(Math.abs(ar - 800 / 1800) < 0.01, 'the crop knows the narrow capture is 800 by 1800');
  assert.ok(x1 - x0 > 0.7, 'the crop keeps the whole width of the change, not a slice of it');
  for (const i of [1, 2, 3]) {
    const pin = new RegExp(
      `\\.scene\\.flip \\.pin:nth-of-type\\(${i}\\) \\{ --px: ([\\d.]+) !important; --py: ([\\d.]+) !important; \\}`,
    ).exec(phone);
    assert.ok(pin, `mark ${i} has a place in the narrow capture`);
    assert.ok(pin[1] > x0 && pin[1] < x1 && pin[2] > y0 && pin[2] < y1, `mark ${i} sits inside what the crop shows`);
  }
});

test('the page promises nothing the README does not, and says who or what each line is about', async () => {
  const readme = (
    await Promise.all(['README.md', 'docs/FEATURES.md'].map(f => readFile(path.join(ROOT, f), 'utf8')))
  ).join('\n');
  // Each of these read as a promise or a guess the app does not back.
  for (const gone of [
    'nowhere else',
    'You probably pay',
    'you already pay for',
    'It keeps going without you',
    'Everything else still asks',
    'argue, and build it',
  ])
    assert.ok(!page.includes(gone), `"${gone}" is back on the page`);
  // What is said in its place has to be on the page with the README words it rests on.
  const backed = [
    ['both computers need Tailscale', /Share one thread[\s\S]{0,400}Tailscale/],
    [
      'Without a set number, the room pauses after an hour in which you did nothing',
      /Unless you set a number of replies/,
    ],
    ['Main stays as it is until you press', /Bring into main/],
    ['a restart, a changed seat', /After a restart/],
  ];
  for (const [words, shown] of backed) {
    assert.ok(readme.includes(words), `the README no longer says "${words}"`);
    assert.match(page, shown, `the page should say what "${words}" means for a visitor`);
    assert.ok(page.includes(`data-proof="${words}"`), `"${words}" is on the page without its proof`);
  }
  // The opening shows the example in the pictures instead of guessing what the visitor pays for.
  assert.match(
    page,
    /<p class="big[^>]*>[\s\S]*?Claude says a week[\s\S]*?Grok[\s\S]*?<\/p>/,
    'the opening tells the exchange the pictures show',
  );
});

test('the first screen is the room itself, written out: the question, four answers at once, then the one that answers another', async () => {
  const css = await readFile(path.join(SITE, 'site.css'), 'utf8'),
    hero = /<section class="hero">[\s\S]*?<\/section>/.exec(page)?.[0] ?? '';
  assert.doesNotMatch(hero, /<img\s/, 'the top is text that stays sharp and can be selected, not a picture of text');
  assert.match(hero, /<div class="room[^"]*" id="how">/, 'the room is at the top, where "The room" in the bar leads');
  const order = ['class="asked"', 'At the same moment', 'class="firsts"', 'answers #4, by name', 'class="reply"'].map(
    w => hero.indexOf(w),
  );
  assert.ok(
    order.every((at, k) => at > 0 && (k === 0 || at > order[k - 1])),
    'question, first answers and the reply come in the order they happened',
  );
  // One connection carries colour: the reply names Grok, and that name leads to the answer it is about.
  assert.match(hero, /class="hit" id="m4"/, 'the answer the reply is about can be pointed at');
  assert.match(hero, /<a class="at" href="#m4">@Grok<\/a>/, 'and the name in the reply leads to it');
  assert.doesNotMatch(hero, /<svg viewBox[^>]*>\s*<path[^>]*stroke=/, 'no drawn lines between everybody');
  // It comes in by itself. When it waited for the script to show it, a page whose script did not run had an empty top.
  assert.match(css, /@keyframes rise/, 'the top comes in with an animation of its own');
  assert.doesNotMatch(css, /\.js \.rise \{[^}]*opacity: 0/, 'and is never hidden until a script says so');
});

test('the headline is the one the user wrote, on a line of its own, and the words under it do not say it twice', async () => {
  const css = await readFile(path.join(SITE, 'site.css'), 'utf8'),
    hero = /<section class="hero">[\s\S]*?<\/section>/.exec(page)?.[0] ?? '',
    h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(hero)?.[1] ?? '';
  // Comment 59d3 on the canvas: agents, not AIs; thread, not argument.
  assert.equal(
    h1
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim(),
    'All your agents in one thread',
  );
  assert.match(h1, /<span>All your agents<\/span> in one thread/, 'two tones, and the second half is the bright one');
  assert.match(page, /<title>Huddl: all your agents in one thread<\/title>/);
  assert.match(page, /<meta property="og:title" content="All your agents in one thread">/);
  assert.doesNotMatch(page, /One argument|All your AIs/, 'the old headline is gone everywhere');
  const lede = /<p class="lede[^"]*">([\s\S]*?)<\/p>/.exec(hero)?.[1] ?? '';
  assert.match(lede, /Claude, Codex, Cursor, Kimi and OpenCode/, 'the line under it names who is in it');
  assert.doesNotMatch(lede, /in one (chat|thread|room)/, 'and does not repeat what the headline just said');
  // It runs across the page above both columns, so it stays one line on a desktop and breaks in two halves on a phone.
  assert.match(
    hero,
    /<div class="pitch">\s*<h1/,
    'the headline is the first thing in the top, not inside the left column',
  );
  assert.match(css, /\.pitch h1 \{[^}]*grid-column: 1 \/ -1/, 'and spans both columns');
});

test('the page is made of what the app is made of: its wallpaper behind everything, quiet type, one yellow for download', async () => {
  const css = await readFile(path.join(SITE, 'site.css'), 'utf8'),
    js = await readFile(path.join(SITE, 'site.js'), 'utf8');
  // #139: Crosslight, not Undertow. One wallpaper for the whole page, named once, on the page itself.
  assert.match(
    page,
    /<html lang="en" style="--wall:url\(art\/crosslight\.webp\)">/,
    'the page names its wallpaper once',
  );
  assert.doesNotMatch(page, /--art:/, 'and no part of it wears another one');
  assert.match(
    css,
    /\.wall \{[^}]*position: fixed[^}]*var\(--wall\)/,
    'the wallpaper stays put behind the panes, as it does behind the app',
  );
  assert.match(js, /setProperty\('--wall'/, 'pressing a theme changes the wallpaper of the whole page');
  assert.match(
    page,
    /<img id="look-a" class="on" src="art\/crosslight\.webp"/,
    'the theme preview opens on the same one',
  );
  const on = [...page.matchAll(/<button role="radio" aria-checked="true" data-art="([a-z]+)"/g)].map(m => m[1]);
  assert.deepEqual(on, ['crosslight'], 'and it is the one swatch that is chosen');
  assert.match(page, /id="look-name">Crosslight, the one on this page\.</, 'the line under the swatches names it');
  // #120 and #143: no heavy, stretched display type and no glow. Size and colour make the order, not weight.
  assert.doesNotMatch(
    css,
    /font-weight: [6-9][6-9]\d|font-weight: [7-9]\d\d|font-stretch/,
    'nothing is set heavier than 650 or stretched',
  );
  assert.doesNotMatch(css, /(?<!backdrop-)filter: blur\(/, 'no blurred glow behind anything');
  // Yellow means download, and the one bar or row of dots a chart is about. Never a headline.
  for (const [rule] of css.matchAll(/[^{}]+\{[^}]*var\(--sun\)[^}]*\}/g))
    assert.match(
      rule,
      /\.btn|:focus-visible|::selection|\.hot|\.d44|:root/,
      `yellow is used for something else here: ${rule.trim().slice(0, 70)}`,
    );
});

test('no first answer in the drawn exchange answers another one', async () => {
  const firsts = /<div class="firsts">[\s\S]*?<\/div>/.exec(page)[0],
    said = [...firsts.matchAll(/<\/cite>([\s\S]*?)<\/blockquote>/g)].map(m => m[1]);
  assert.equal(said.length, 4, 'four first answers');
  // The page says they were written with none of the others in view, so only one of them may bring up the estimate.
  assert.equal(said.filter(t => /\bweek\b/i.test(t)).length, 1, 'only the one who gives the estimate mentions a week');
  for (const t of said)
    assert.doesNotMatch(t, /@\w|#\d|\bassumes\b/, 'a first answer points at nobody and at no other message');
});

test('the site opens on this computer only, and gives out nothing but its own files', async () => {
  const port = await freePort(),
    child = spawn(process.execPath, [path.join(SITE, 'serve.mjs')], {
      env: { ...process.env, HUDDL_SITE_PORT: String(port) },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
  try {
    await new Promise((yes, no) => {
      child.stdout.once('data', yes);
      child.once('exit', () => no(new Error('the site did not start')));
    });
    const home = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(home.status, 200);
    assert.match(await home.text(), /<title>Huddl/);
    assert.equal((await fetch(`http://127.0.0.1:${port}/shots/room.webp`)).headers.get('content-type'), 'image/webp');
    assert.equal((await fetch(`http://127.0.0.1:${port}/..%2Fpackage.json`)).status, 404);
    assert.equal((await fetch(`http://127.0.0.1:${port}/tools/demo.mjs`)).status, 404);
  } finally {
    child.kill();
  }
});

test('every link on the page leads to a part that is there', () => {
  const ids = new Set(attr('id')),
    inside = attr('href').filter(u => u.startsWith('#'));
  assert.ok(inside.length >= 10, 'the nav and the footer point into the page');
  for (const u of inside) assert.ok(ids.has(u.slice(1)), `nothing on the page is called ${u}`);
});

test('the pictures behind things are there, and every picture of the app says what it shows', async () => {
  const behind = [...page.matchAll(/url\(([^)#]+)\)/g)].map(m => m[1]);
  assert.ok(behind.length >= 10, "the theme swatches use the app's own artwork");
  for (const u of new Set(behind)) assert.ok((await stat(path.join(SITE, u))).size > 500, `${u} is missing`);
  const imgs = [...page.matchAll(/<img\s[^>]*>/g)].map(m => m[0]);
  for (const i of imgs) {
    assert.match(i, /\salt="/, `no alt on ${i.slice(0, 60)}`);
    assert.match(i, /\swidth="\d+"\sheight="\d+"|\sheight="\d+"/, `no size on ${i.slice(0, 60)}`);
  }
  for (const i of imgs.filter(i => /src="shots\//.test(i)))
    assert.match(
      i,
      /\salt="[^"]{30,}"/,
      `a picture of the app needs words for those who cannot see it: ${i.slice(0, 70)}`,
    );
});

test('a phone gets its own layout, and every question has an answer', async () => {
  const css = await readFile(path.join(SITE, 'site.css'), 'utf8');
  assert.match(css, /@media \(max-width: 760px\)/);
  assert.doesNotMatch(css, /transition:\s*all/);
  const qs = [...page.matchAll(/<details[^>]*>\s*<summary>([^<]+)<\/summary>\s*<p>([^<]{40,})<\/p>/g)];
  assert.ok(qs.length >= 5, 'the questions people ask before a download');
});

test('in the build scene the picture is cut to the file change, and each numbered mark sits on what its note names', async () => {
  const css = await readFile(path.join(SITE, 'site.css'), 'utf8'),
    num = (t, name) => Number(new RegExp(`${name}:\\s*([\\d.]+)`).exec(t)?.[1]),
    shot =
      /<div class="shot turn" style="([^"]*)">[\s\S]*?<img src="shots\/build\.webp"[^>]*>[\s\S]*?<\/div>\s*((?:<i class="pin"[^>]*>\d<\/i>)+)/.exec(
        page,
      );
  assert.ok(shot, 'the build scene shows the capture of the file change, with its marks');
  const wide = {
      crop: Object.fromEntries(['--x0', '--x1', '--y0', '--y1'].map(k => [k, num(shot[1], k)])),
      pins: [...shot[2].matchAll(/style="([^"]*)"/g)].map(m => [num(m[1], '--px'), num(m[1], '--py')]),
    },
    phoneShot = /\.scene\.flip \.shot \{([^}]*)\}/.exec(css)?.[1] ?? '',
    phone = {
      crop: Object.fromEntries(['--x0', '--x1', '--y0', '--y1'].map(k => [k, num(phoneShot, k)])),
      pins: [1, 2, 3].map(n => {
        const r = new RegExp(`\\.scene\\.flip \\.pin:nth-of-type\\(${n}\\) \\{([^}]*)\\}`).exec(css)?.[1] ?? '';
        return [num(r, '--px'), num(r, '--py')];
      }),
    };
  // Where the three things are in the captures, as parts of the picture: the line that names the changed file,
  // the Undo button, and the row of the test run with "14 passed" at its end. Measured in site/shots/build.webp
  // (2880 by 1800) and build-narrow.webp (800 by 1800), which site/tools/demo.mjs lays out the same way every time.
  const at = {
    wide: { box: [0.232, 0.714, 0.0933, 0.649], rows: [0.1817, 0.5856, 0.6261] },
    phone: { box: [0.15, 0.916, 0.0944, 0.724], rows: [0.181, 0.661, 0.701] },
  };
  for (const [name, v] of [
    ['wide', wide],
    ['phone', phone],
  ]) {
    const { box, rows } = at[name],
      c = v.crop;
    assert.ok(c['--x0'] <= box[0] && c['--x1'] >= box[1], `${name}: the crop is as wide as the file change`);
    assert.ok(
      c['--y0'] <= box[2] && c['--y1'] >= box[3],
      `${name}: the crop reaches from the top of the file change down past the test run`,
    );
    assert.ok(
      c['--x1'] - c['--x0'] <= box[1] - box[0] + 0.06,
      `${name}: and not much wider, so there is no empty half beside it`,
    );
    assert.equal(v.pins.length, 3, `${name}: three marks for three notes`);
    v.pins.forEach(([x, y], k) => {
      assert.ok(
        Math.abs(y - rows[k]) <= 0.012,
        `${name}: mark ${k + 1} is at ${y} down, and what it names is at ${rows[k]}`,
      );
      assert.ok(x > c['--x0'] + 0.03 && x < c['--x1'] - 0.03, `${name}: mark ${k + 1} is inside the picture`);
    });
  }
  // The mark for the test run stands just left of the words "14 passed", not in the empty part of the row.
  assert.ok(wide.pins[2][0] > 0.6 && wide.pins[2][0] < 0.65, 'on a desktop mark 3 stands right before "14 passed"');
});

test('the first feature shows the map alone, and the words beside it say what the picture shows', async () => {
  const css = await readFile(path.join(SITE, 'site.css'), 'utf8');
  const fig =
    /<figure class="pane f1" style="([^"]*)"><div class="crop" style="([^"]*)"><img src="shots\/map\.webp"/.exec(page);
  assert.ok(fig, 'the first feature shows the capture of the map');
  const num = (s, name) => Number(new RegExp(`${name}:([\\d.]+)`).exec(s)?.[1]);
  // In a capture the thread ends at .738 of the width and the map panel begins at .745.
  assert.ok(
    num(fig[2], '--x0') >= 0.74,
    'the crop starts at the map panel, with no cut-off lines of the thread beside it',
  );
  // A panel that is taller than wide: narrower than the other pictures, and moved in so that it still
  // sits inside the place a full picture takes, which test/site-stage.test.mjs proves ends inside the backdrop.
  const w = num(fig[1], '--w'),
    inn = num(fig[1], '--shift');
  assert.ok(w <= 0.55 && inn > 0 && w + inn <= 1, `the map takes ${w} of a full picture, moved in by ${inn}`);
  assert.match(
    css,
    /\.js \.feat \.pane \{[^}]*margin: 0 0 0 calc\([^;]*var\(--shift, 0\)\)/,
    'the stage moves a narrow picture in',
  );
  assert.match(
    css,
    /\.feat \.f1 \{[^}]*max-width: \d+px/,
    'between phone and desktop the tall panel is not as wide as the column',
  );
  assert.doesNotMatch(
    css,
    /\.f1 \.crop \{[^}]*--x0/,
    'a phone uses the same crop, not one that lets the thread back in',
  );
  // The map lists people under each other, joined by a line, with their bars beside the name.
  for (const [alt] of page.matchAll(/alt="[^"]*\bmap\b[^"]*"/gi))
    assert.doesNotMatch(alt, /in a row|\barc\b|under them/, `this no longer describes the map: ${alt.slice(0, 80)}`);
  assert.doesNotMatch(page, /bar underneath/, 'the bars are beside each name, not underneath');
});
