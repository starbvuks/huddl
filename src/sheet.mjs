// One sheet on the canvas: whether two are the same drawing, where it comes from, and what a new version answers.

export const MOST = 24; // put up by hand at the same time

// Two pages that share little of what they say and how they are built are two drawings, not two versions of one.
export const unlike = (a, b) => {
  const parts = x =>
      new Set(
        String(x)
          .split(/[<>{};\n]+/)
          .map(s => s.trim())
          .filter(s => s.length > 3),
      ),
    A = parts(a),
    B = parts(b);
  if (!A.size || !B.size) return false;
  let same = 0;
  for (const x of A) if (B.has(x)) same++;
  return same / Math.min(A.size, B.size) < 0.4;
};
// What was drawn over stays, as a drawing of its own among the earlier ones.
export const EARLIER = 40,
  earlier = (was, next) =>
    was?.html && next.html && !was.gone && unlike(was.html, next.html)
      ? { ...was, id: `${was.id}-${was.rev}`, gone: true, over: was.id, notes: [] }
      : null;

// Where the thing itself is, for whoever has to change it.
export const from = s =>
  s.page
    ? ` It is the page ${s.page.route}${s.page.file ? ` (${s.page.file})` : ''}, ${s.w} wide.`
    : s.key?.startsWith('file ')
      ? ` It is the file ${s.key.slice(5)}.`
      : '';

// A new version by whoever was asked is what became of the comment, whether they say so or not.
export const changed = (notes, by, rev) =>
  // biome-ignore lint/suspicious/noThenProperty: `then` is the revision that answered a note, never a function, and is kept in saved threads
  notes.map(n => (!n.done && !n.then && n.to === by ? { ...n, then: rev } : n));
