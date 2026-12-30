/** What somebody wrote, on one line and at most `most` letters long. */
export const clean = (text, most) =>
  String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, most);
/** The same with its lines kept. */
export const whole = (text, most) =>
  String(text ?? '')
    .trim()
    .slice(0, most);
