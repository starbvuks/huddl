// What an AI account is doing right now, in plain words. No page in here, so it can be tested by itself.
const whole = l => !l.label.includes(',') && !['Cursor’s own pool', 'Named models'].includes(l.label); // a limit on one model only leaves the others free
// The limit that stops everything, the one that takes longest to open again.
export const full = u =>
  (u?.limits ?? [])
    .filter(l => l.used >= 100 && whole(l))
    .sort((a, b) => new Date(b.resets ?? 0) - new Date(a.resets ?? 0))[0] ?? null;
export function stateOf(t, u) {
  const w = t.way;
  if (w && w.step !== 'failed')
    return {
      id: 'busy',
      says: w.step === 'installing' ? 'Installing' : w.step === 'signout' ? 'Signing out' : 'Signing in',
    };
  if (w) return { id: 'failed', says: 'Did not finish' };
  if (!t.installed) return { id: 'missing', says: 'Not installed' };
  if (!t.ready) return { id: 'out', says: 'Needs sign-in' };
  if (t.mute) return { id: 'mute', says: 'Does not start' };
  return full(u) ? { id: 'full', says: 'At its limit' } : { id: 'ready', says: 'Ready' };
}
// The road from here to ready: [what, 'done' | 'now' | 'next'].
export function stepsOf(w) {
  if (!w || w.step === 'failed' || (w.step === 'signout' && !w.change)) return [];
  const names = [w.installs ? 'Install' : w.change ? 'Sign out' : '', 'Sign in', 'Ready'].filter(Boolean),
    at = ['installing', 'signout'].includes(w.step) ? 0 : names.length - 2;
  return names.map((n, i) => [n, i < at ? 'done' : i === at ? 'now' : 'next']);
}
// The one line under the name while something is going on. After a while it says that it takes long, instead of the same words for ever.
export function saysNow(w, now = Date.now()) {
  const long = now - (w.since ?? now);
  if (w.step === 'installing' && w.renews && long <= 150_000)
    return 'Getting the newest version. This can take a minute or two';
  if (w.step === 'installing')
    return long > 150_000
      ? 'Still installing. On slow internet this can take several minutes'
      : 'Installing. This can take a minute or two';
  if (w.step === 'signout') return 'One moment';
  if (w.step === 'window') return 'Follow the window that opened. This page notices when you are done';
  if (w.byCode) return w.code ? 'Open the page, sign in, and type this code there' : 'Getting you a code';
  if (w.url) return 'Sign in on the page that opened in your browser';
  return long > 12_000 ? 'No page yet? A window shows what is in the way' : 'Opening the sign-in page';
}
export const failedSays = w =>
  ({ installing: 'The install did not finish', signout: 'The sign-out did not finish' })[w.failed] ??
  'The sign-in did not finish';
/** A model nobody can look up right now, because its maker is signed out: gpt-6.3-sol reads GPT-6.3 Sol. */
export const spelled = id =>
  String(id ?? '')
    .split('/')
    .pop()
    .replace(/^claude-/, '')
    .replace(/-(\d)-(\d)(?=-|$)/, '-$1.$2')
    .replace(/^gpt-/, 'GPT~')
    .split('-')
    .map(w => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ')
    .replace('~', '-');
const OUT =
    /\b401\b|unauthori[sz]ed|not (signed|logged) in|(sign|log)(ed|ged)?[ -]?(in|out)\b|authenticat|refresh token|token[^.]{0,30}(expired|revoked|invalid)/i,
  GONE = /ENOENT|not installed|command not found/i;
// Why somebody could not answer, for the person reading it: what is the matter, and where it is put right if that is with the account.
export function troubleOf(error, maker, own = false) {
  const raw = String(error ?? '').trim();
  if (GONE.test(raw)) return { says: `${maker} is not installed on this computer.`, fix: 'Set it up' };
  if (OUT.test(raw))
    return own
      ? { says: `${maker} did not accept your key.`, fix: 'Check the key' }
      : { says: `${maker} is signed out.`, fix: 'Sign in' };
  // The maker's own rules stopped it. Sending the same again changes nothing.
  if (/safeguards? flagged/i.test(raw))
    return {
      says: `The safety check of ${maker} stopped this message. Nothing is broken, and Huddl has no say in it.`,
    };
  // Some answer with what their server sent. Only the sentence in it is for people.
  const inside = /"(?:message|detail)"\s*:\s*"((?:[^"\\]|\\.)+)"/.exec(raw)?.[1];
  return { says: (inside ? inside.replace(/\\"/g, '"').replace(/\\n/g, ' ') : raw).slice(0, 300) };
}
