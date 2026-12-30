// A finished document as a PDF. The pages are laid out by public/paper.js, the same code the reader uses, and drawn by the system's own web engine: a small helper on the Mac (mac/pdf.swift), Huddl's own window on a PC. Nothing is written to disk on the way.
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { CSS, lay, paper } from '../public/paper.js';
const MAKER = process.env.HUDDL_PDF || fileURLToPath(new URL('../bin/huddl-pdf', import.meta.url));
let face;
const inter = () =>
  (face ??= readFile(new URL('../public/vendor/inter.woff2', import.meta.url)).then(
    b =>
      `@font-face { font-family: InterDoc; src: url(data:font/woff2;base64,${b.toString('base64')}) format('woff2'); font-weight: 100 900; }`,
    () => '',
  ));
const RUN = `await Promise.all([...document.fonts].map(f => f.load().catch(() => {}))); await document.fonts.ready; const said = (${lay.toString()})(document.querySelector('.paper')); document.body.style.cssText = 'margin:0;transform:scale(.75);transform-origin:0 0'; return said;`;
const onMac = job =>
  new Promise((ok, no) => {
    const c = spawn(MAKER, [], { stdio: 'pipe' }),
      out = [];
    let err = '';
    c.stdout.on('data', d => out.push(d));
    c.stderr.on('data', d => {
      err += d;
    });
    c.on('error', no);
    c.stdin.on('error', () => {});
    c.on('close', code => {
      try {
        if (code) throw new Error(err || 'it stopped');
        ok(JSON.parse(Buffer.concat(out)));
      } catch (e) {
        no(e);
      }
    });
    c.stdin.end(JSON.stringify(job));
  });
const waiting = new Map();
if (process.send)
  process.on('message', m => {
    const w = waiting.get(m?.pdf);
    if (!w) return;
    waiting.delete(m.pdf);
    clearTimeout(w.t);
    m.said ? w.ok(m.said) : w.no(new Error(m.error || 'it stopped'));
  });
const onPC = job =>
  new Promise((ok, no) => {
    const id = randomUUID();
    waiting.set(id, {
      ok,
      no,
      t: setTimeout(() => {
        waiting.delete(id);
        no(new Error('it took too long'));
      }, 30_000),
    });
    process.send({ pdf: id, job });
  });
export class Pdf {
  constructor(make) {
    this.kept = new Map();
    this.make = make ?? (existsSync(MAKER) ? onMac : process.send ? onPC : null);
  }
  // A picture of a page someone put on the canvas.
  shot(job) {
    return this.make
      ? this.make({ js: '', title: '', ...job, shot: true })
      : Promise.reject(new Error('No pictures of pages here.'));
  }
  // A picture of a page of a project, at its own address on this computer. Both of Huddl's own ways can do that.
  get sees() {
    return this.make === onMac || this.make === onPC;
  }
  async page({ url, w, h, most = 4000, look, dark, first, last }) {
    if (!this.sees) throw new Error('No pictures of pages here.');
    const got = await this.make({ html: '', js: '', title: '', shot: true, url, w, h, most, look, dark, first, last });
    if (!got.jpg) throw new Error('This helper is an older one.');
    return got;
  }
  // How the first sheet of a document looks.
  async cover(d) {
    const p = paper(d);
    return {
      html: `<!doctype html><meta charset="utf-8"><style>${await inter()}${CSS} body { margin: 0; background: #fff; }</style>${p.html}<script>(${lay.toString()})(document.querySelector('.paper'))</script>`,
      w: p.w,
      h: p.h,
    };
  }
  // The same document in the same look is made once.
  async of(d) {
    if (!this.make) throw new Error('A PDF cannot be made here. Save it as a Word document instead.');
    const p = paper(d),
      html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:"><title></title><style>${await inter()}${CSS} body { margin: 0; background: #fff; }</style></head><body>${p.html}</body></html>`;
    const key = createHash('sha256').update(html).digest('hex'),
      had = this.kept.get(key);
    if (had) return had;
    const job = this.make({ html, js: RUN, title: d.title, w: p.w * 0.75, h: p.h * 0.75 }).then(
      ({ pdf, ...said }) => ({ ...said, want: p.look.pages, layout: p.look.layout, bytes: Buffer.from(pdf, 'base64') }),
      e => {
        throw new Error(`The PDF could not be made: ${e.message}`);
      },
    );
    this.kept.set(key, job);
    job.catch(() => this.kept.delete(key));
    while (this.kept.size > 12) this.kept.delete(this.kept.keys().next().value);
    return job;
  }
}
