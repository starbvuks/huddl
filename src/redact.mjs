// Old transcripts, commands and tool results can hold keys and passwords. They never travel on.

/** Keys the user gave Huddl. They are known word for word, whatever they look like. */
export const HUSH = new Set();
/** The text with everything that looks like a key or a password taken out. */
export const redact = s =>
  [...HUSH]
    .reduce((s, k) => s.split(k).join('[key removed]'), s)
    .replace(
      /\b(sk|pk|rk|ghp|gho|ghs|github_pat|xox[abps]|glpat|AKIA|AIza|ya29|hf|npm)[-_A-Za-z0-9.]{14,}/g,
      '[key removed]',
    )
    .replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(-----END [^-]*-----|$)/g, '[key removed]')
    .replace(
      /\b((?:pass(?:word|wd)?|secret|token|api[_-]?key|authorization|bearer)["']?\s*[:=]\s*["']?)(?:bearer\s+)?[^\s"',;]{8,}/gi,
      '$1[removed]',
    )
    .replace(
      /\b([A-Z][A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|PASSWD|API_?KEY|ACCESS_KEY|CREDENTIALS?)=["']?)[^\s"']{8,}/g,
      '$1[removed]',
    )
    .replace(
      /((?:^|\s)--?[a-z-]*(?:token|secret|password|passwd|api-?key|credential|auth)(?:=|\s+)["']?)[^\s"'-][^\s"']{7,}/gi,
      '$1[removed]',
    );

/** Where passwords and keys are kept, in a path or a command. */
export const SECRET =
  /(Microsoft[\\/](Credentials|Protect)|Google[\\/]Chrome[\\/]User Data|\.ssh|\.aws|\.gnupg|\.netrc|Keychains|\.config\/gh|\.env)(?![\w-])|\bsecurity\s+(find|dump|export)|\b(cmdkey|vaultcmd)\b|\bGet-(StoredCredential|Secret)\b|ConvertFrom-SecureString|(Microsoft[\\/]Edge|BraveSoftware[\\/]Brave-Browser)[\\/]User Data|Mozilla[\\/]Firefox[\\/]Profiles|credentials?\.json/i;
