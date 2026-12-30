// Every request to Huddl comes in here. First who may ask at all, then which table answers.
import http from 'node:http';
import { addFile } from './files.mjs';
import { GET, GET_THREAD, myPicture } from './get.mjs';
import { page } from './page.mjs';
import { POST, changeMyPicture } from './post.mjs';
import { POST_THREAD, edit } from './post-thread.mjs';
import { readText, replyTo } from './reply.mjs';

const RAW = 'application/x-room-file',
  LONGEST = 200_000,
  LONGEST_FILE = 5e6, // saved from the code view
  LONGEST_FROM_A_MODEL = 2e6;

/** @typedef {import('./get.mjs').Ask} Ask */

/**
 * @param {import('../app/create.mjs').App} app
 * @param {number} port
 */
export function createServer(app, port) {
  const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  return http.createServer(async (req, res) => {
    const reply = replyTo(res);
    try {
      if (!hosts.has(req.headers.host)) return reply.end(403, 'Forbidden'); // only by this name, so no other site can pose as Huddl
      const url = new URL(req.url, `http://${req.headers.host}`),
        /** @type {Ask} */
        ask = { ...reply, app, req, res, url, asked: url.searchParams };
      if (req.method === 'GET') await get(ask);
      else if (req.method === 'POST') await post(ask);
      else reply.end(404, 'Not found');
    } catch (e) {
      if (!res.headersSent) reply.end(codeFor(e), e.message);
    }
  });
}
const codeFor = e => (e instanceof SyntaxError ? 400 : [404, 409].includes(e.code) ? e.code : 500);

const partsOf = url => url.pathname.split('/').filter(Boolean);
/** The addresses come from outside, so only what is in the table itself counts: not `constructor` and the like. */
const pick = (table, name) => (Object.hasOwn(table, name) ? table[name] : null);

/** @param {Ask} ask */
async function get(ask) {
  const { app, req, res, url, json, end } = ask,
    [top, kind, id, name, ...rest] = partsOf(url);
  // Only a page asks like this. A model's own web tools do not, so they cannot read the conversations from here.
  if (['api', 'events'].includes(top) && !['same-origin', 'none'].includes(String(req.headers['sec-fetch-site'])))
    return end(403, 'Forbidden');
  if (await page(req, res, url)) return;
  const route = pick(GET, url.pathname);
  if (route) return route(ask);
  if (top !== 'api') return end(404, 'Not found');
  if (kind === 'me' && id) return myPicture(ask, id);
  const t = kind === 'threads' && app.threads.get(id);
  if (!t) return end(404, 'Not found');
  const part = pick(GET_THREAD, name);
  return part ? part({ ...ask, t, rest }) : json(t.detail());
}

/** @param {Ask} ask */
async function post(ask) {
  const { app, req, res, url, json, end } = ask,
    [top, kind, id, name] = partsOf(url),
    type = req.headers['content-type'];
  if (top === 'desk') return fromModel(ask, kind);
  if (req.headers.origin !== `http://${req.headers.host}`) return end(403, 'Forbidden');

  if (url.pathname === '/api/soon') {
    app.intake.ready();
    return end(204);
  }
  // An update is ready: whoever is at work finishes the step they are on, and the page hears how many still are.
  if (url.pathname === '/api/breathe') return json({ busy: [...app.threads.values()].filter(t => t.breathe()).length });

  const t = top === 'api' && kind === 'threads' && app.threads.get(id);
  if (type === RAW && name === 'upload') return t ? json(await addFile(app, t, req)) : end(404, 'Not found');
  if (type === RAW && url.pathname === '/api/me/picture') return changeMyPicture(ask);
  if (type !== 'application/json') return end(403, 'Forbidden');

  const text = await readText(req, name === 'ide' ? LONGEST_FILE : LONGEST);
  if (text === null) return end(413, 'That is too long.');
  const b = JSON.parse(text || '{}'),
    route = pick(POST, url.pathname) ?? (t && (name ? pick(POST_THREAD, name) : edit));
  if (!route) return end(404, 'Not found');
  await route({ ...ask, b, ...(t ? { t } : {}) });
  if (!res.headersSent) end(204);
}

/** The models' own way in. Each address is secret and carries one name; a web page can never call it. */
async function fromModel({ app, req, res, json, end }, secret) {
  if (req.headers.origin) return end(403, 'Forbidden');
  const text = await readText(req, LONGEST_FROM_A_MODEL);
  if (text === null) return end(413, 'Too long');
  let gone = false;
  res.on('close', () => {
    gone = !res.writableFinished;
  });
  const answer = await app.desk.serve(secret, JSON.parse(text), () => gone);
  return answer.body ? json(answer.body, answer.status) : end(answer.status);
}
