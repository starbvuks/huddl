// Shows the site on this computer: node site/serve.mjs, then http://127.0.0.1:4760. The site itself is plain files and needs no server once it is put online.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = import.meta.dirname, PORT = +(process.env.HUDDL_SITE_PORT || 4760), HOST = '127.0.0.1';
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };

http.createServer(async (req, res) => {
  const want = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(ROOT, want === '/' ? 'index.html' : want), type = TYPES[path.extname(file)];
  // Only what the page shows: no folder above this one, and none of the tools that made the pictures.
  if (!type || !file.startsWith(ROOT + path.sep) || /^\/(tools|shots\/raw)\//.test(want)) return void res.writeHead(404).end('Not here');
  try { const body = await readFile(file); res.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' }).end(body); } catch { res.writeHead(404).end('Not here'); }
}).on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is taken. Stop what is using it, or set HUDDL_SITE_PORT.` : e.message); process.exit(1); })
  .listen(PORT, HOST, () => console.log(`Huddl site: http://${HOST}:${PORT}`));
