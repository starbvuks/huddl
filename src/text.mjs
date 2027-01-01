/** What somebody wrote, on one line and at most `most` letters long. */
export const clean = (text, most) =>
  String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, most);
/** The same for a name: it ends at a word, and shows that it was cut. */
export const short = (text, most) => {
  const all = clean(text);
  return all.length <= most ? all : `${all.slice(0, most).replace(/[\s,.;:]+\S*$/, '')}…`;
};
/** The same with its lines kept. */
export const whole = (text, most) =>
  String(text ?? '')
    .trim()
    .slice(0, most);
