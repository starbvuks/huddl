// Where a comment stands. It belongs to the version it was made on; on a newer one it is only drawn where its spot was found again.
export function placeOf(note, sheet, rev = sheet.rev) {
  if (note.x === null || note.x === undefined) return null;
  const made = madeOn(note, sheet);
  if (made === rev) return { x: note.x, y: note.y };
  return note.now?.rev === rev && !note.now.lost ? { x: note.now.x, y: note.now.y } : null;
}
// Older comments did not write down their version: it is the last one that was there before them.
export const madeOn = (note, sheet) =>
  note.rev ?? (note.at >= sheet.at ? sheet.rev : (sheet.vers?.findLast(v => v.at <= note.at)?.rev ?? null));
// It is about a spot that is not on this version any more.
export const strayed = (note, sheet) => note.x !== null && note.x !== undefined && !placeOf(note, sheet);
