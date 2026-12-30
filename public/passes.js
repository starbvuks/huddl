// A job that went from one person to another, found by comparing the job with how it was. The words on it are the note it went back with.
// had: who had each job last, and what was said when it went back on the list. The same person taking it up again is no change of hands.
export function passed(had, j, at) {
  if (j.look) return null;
  const was = had.get(j.id);
  if (!j.by) {
    if (was && j.note && was.by) was.note = j.note;
    return null;
  }
  if (was?.by === j.by) {
    was.note = '';
    return null;
  }
  had.set(j.id, { by: j.by, note: '' });
  return was?.by
    ? {
        id: j.id,
        from: was.by,
        to: j.by,
        at: j.at ?? at,
        note: ((!j.whyTo || j.whyTo === j.by) && j.why) || was.note || '',
        title: j.title,
        room: j.room ?? null,
      }
    : null;
}
