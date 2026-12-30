// What a project's own past says about a change: what usually changes together, what broke here before, where such things were done. It is counted from Git, so it costs no model a turn.
import { execFile } from 'node:child_process';
const git = (dir, ...args) =>
  new Promise(ok =>
    execFile('git', ['-C', dir, ...args], { timeout: 20_000, maxBuffer: 3e7, windowsHide: true }, (e, out) =>
      ok(e ? '' : out),
    ),
  );
const MANY = 25,
  NOISE =
    /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|Package\.resolved|Cargo\.lock|CHANGELOG[^/]*|[^/]*\.(png|jpe?g|gif|svg|ico|snap|map))$/i,
  MEND = /^\W*(?:fix(?:e[sd])?|repair|revert|correct|stop|prevent)\b|\b(?:bugs?|regress\w*|crash\w*|leaks?)\b/i;
const FILLER = new Set(
  'the and for with that this from into when then also make makes made add adds added show shows use uses used all any new its their them they what which where only more less while after before every each other user users work works page pages screen screens feature features should could would have has not are was were job part parts test tests file files'.split(
    ' ',
  ),
);
export const words = s =>
  new Set(
    (
      String(s)
        .toLowerCase()
        .match(/[\p{L}\p{N}]{3,}/gu) ?? []
    )
      .filter(w => !FILLER.has(w))
      .map(w => w.replace(/(?:ing|ed|es|s)$/, ''))
      .filter(w => w.length > 2),
  );
export const read = out =>
  out
    .split('\x01')
    .filter(Boolean)
    .map(x => {
      const [head, ...files] = x.split('\n').map(s => s.trim()),
        [id, at, said = ''] = head.split('\x02');
      return { id, at: +at * 1000, said, files: files.filter(f => f && !NOISE.test(f)) };
    })
    .filter(c => c.files.length);
export class Sense {
  constructor() {
    this.kept = new Map();
  }
  // The last thousand changes, read once for each state of the project.
  async past(root) {
    const head = (await git(root, 'rev-parse', 'HEAD')).trim(),
      k = this.kept.get(root);
    if (!head) return [];
    if (k?.head === head) return k.log;
    const log = read(
      await git(root, 'log', '-n', '1000', '--no-merges', '--name-only', '--format=%x01%h%x02%ct%x02%s'),
    );
    this.kept.set(root, { head, log });
    return log;
  }
  // Files that nearly always change with these, and did not this time.
  async missing(root, files) {
    const log = (await this.past(root)).filter(c => c.files.length <= MANY),
      mine = new Set(files),
      out = new Map();
    for (const f of mine) {
      const with_ = log.filter(c => c.files.includes(f));
      if (with_.length < 4) continue;
      const n = new Map();
      for (const c of with_) for (const g of c.files) if (!mine.has(g)) n.set(g, (n.get(g) ?? 0) + 1);
      for (const [g, k] of n)
        if (k >= 3 && k / with_.length >= 0.6 && k / with_.length > (out.get(g)?.share ?? 0))
          out.set(g, { file: g, of: f, times: k, all: with_.length, share: k / with_.length });
    }
    return [...out.values()].sort((a, b) => b.share - a.share || b.times - a.times).slice(0, 4);
  }
  // Where these files had to be mended before.
  async sore(root, files) {
    const mine = new Set(files);
    return (await this.past(root))
      .filter(c => MEND.test(c.said) && c.files.length <= MANY && c.files.some(f => mine.has(f)))
      .slice(0, 5)
      .map(c => ({ ...c, files: c.files.filter(f => mine.has(f)) }));
  }
  // Where something like this was done before, by the words of what is asked: rare words weigh most.
  async like(root, text) {
    const log = (await this.past(root)).filter(c => c.files.length <= MANY),
      ask = [...words(text)],
      seen = log.map(c => words(`${c.said} ${c.files.join(' ').replace(/[/_.-]/g, ' ')}`));
    if (!log.length || !ask.length) return [];
    const rare = new Map(
      ask.map(w => {
        const n = seen.filter(s => s.has(w)).length;
        return [w, n ? Math.log(1 + log.length / n) : 0];
      }),
    );
    return log
      .map((c, i) => {
        const hit = ask.filter(w => seen[i].has(w));
        return { ...c, hit: hit.length, s: hit.reduce((s, w) => s + rare.get(w), 0) };
      })
      .filter(c => c.hit >= Math.min(2, ask.length))
      .sort((a, b) => b.s - a.s || b.at - a.at)
      .slice(0, 4);
  }
  // Said to whoever starts on something, in a few lines.
  async before(root, text) {
    const like = await this.like(root, text);
    if (!like.length) return '';
    const files = [
        ...like.reduce((m, c) => {
          for (const f of c.files) m.set(f, (m.get(f) ?? 0) + 1);
          return m;
        }, new Map()),
      ]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(x => x[0]),
      sore = (await this.sore(root, files)).filter(c => !like.some(l => l.id === c.id)).slice(0, 3);
    return `\nFrom this project's own past (counted, not certain; git show opens each):\n- Closest to this: ${like.map(c => `${c.id} "${c.said.slice(0, 90)}"`).join('; ')}\n- Where that lives: ${files.join(', ')}${sore.length ? `\n- What had to be mended there: ${sore.map(c => `${c.id} "${c.said.slice(0, 90)}"`).join('; ')}` : ''}`;
  }
}
