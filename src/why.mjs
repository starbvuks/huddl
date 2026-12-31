// From a line of code back to the words it was written for.
// Nobody keeps this up: Git knows which commit a line is from, and Huddl knows for which work it brought that commit in.
const NOBODY = /^0+$/;

/**
 * @param {(args: string[]) => Promise<string>} git runs Git in the project
 * @param {string} file inside of it
 * @param {number} line from 1
 * @param {{ id: string, commit?: string, landed?: string, began?: string, made?: string, base?: string, copy?: { path: string } | null }[]} jobs
 * @returns {Promise<{ commit: string, title: string, at: string, job: string, fresh?: boolean } | null>} fresh: nobody has committed it yet
 */
export async function why(git, file, line, jobs) {
  const out = await git(['blame', '-w', '-M', '--porcelain', '-L', `${line},${line}`, '--', file]).catch(() => ''),
    commit = out.match(/^([0-9a-f]{40,64}) /)?.[1];
  if (!commit) return null;
  if (NOBODY.test(commit)) return { commit: '', title: '', at: '', job: '', fresh: true };
  const said = k => out.match(new RegExp(`^${k} (.*)$`, 'm'))?.[1] ?? '';
  return {
    commit: commit.slice(0, 10),
    title: said('summary'),
    at: said('author-time') ? new Date(+said('author-time') * 1000).toISOString() : '',
    job: await broughtBy(git, commit, jobs, +said('author-time') * 1000),
  };
}
// The work that brought a commit in: the first one after which the project had it.
async function broughtBy(git, commit, jobs, at) {
  const landed = jobs.filter(j => /^[0-9a-f]{7,64}$/.test(j.commit ?? ''));
  if (!landed.length) return '';
  const after = await git(['rev-list', '--ancestry-path', `${commit}..HEAD`]).catch(() => ''),
    have = [commit, ...after.split('\n').filter(Boolean)],
    // Short names differ in length: they are compared by what every one of them has.
    by = new Map();
  for (const c of have) by.set(c.slice(0, 7), [...(by.get(c.slice(0, 7)) ?? []), c]);
  const job = landed
    .filter(j => by.get(j.commit.slice(0, 7))?.some(c => c.startsWith(j.commit)))
    .sort((a, b) => Date.parse(a.landed ?? '') - Date.parse(b.landed ?? ''))[0];
  if (!job) return '';
  // Older code, and what came in past Huddl, was there already when this work was brought in. `base` is where the project was
  // then. Without it (work from before that was kept) it counts as this work's when it was written during it.
  if (job.base) {
    const had = await git(['merge-base', '--is-ancestor', commit, job.base]).then(
      () => true,
      () => false,
    );
    return had ? '' : job.id;
  }
  return at >= Date.parse(job.made ?? job.began ?? '') ? job.id : '';
}
/** The files one piece of work changed, with how many lines came and went in each. `before`: where the project was until then. */
export async function changed(git, { commit, base }, before = '') {
  const ok = c => /^[0-9a-f]{7,64}$/.test(c ?? '');
  if (!ok(commit)) return [];
  const from = ok(base) ? base : ok(before) ? before : `${commit}^1`,
    out = await git(['diff', '--numstat', '--no-renames', from, commit]).catch(() => '');
  return out
    .split('\n')
    .map(l => l.split('\t'))
    .filter(l => l.length === 3)
    .map(([plus, minus, path]) => ({ path, plus: +plus || 0, minus: +minus || 0 }));
}
