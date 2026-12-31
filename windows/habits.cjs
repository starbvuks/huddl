// What people expect of any window on Windows and Electron does not do by itself. No line in here needs Electron, so all of it can be tried out anywhere.

/** What a right click offers there. */
exports.menuOf = (p, wc, { copy, home }) => {
  const more = (when, ...l) => (when ? l : []),
    groups = [
      [
        ...(p.dictionarySuggestions ?? []).slice(0, 4).map(w => ({ label: w, click: () => wc.replaceMisspelling(w) })),
        ...more(p.isEditable && p.misspelledWord, {
          label: 'Add to dictionary',
          click: () => wc.session.addWordToSpellCheckerDictionary(p.misspelledWord),
        }),
      ],
      more(/^(https?|mailto):/.test(p.linkURL ?? '') && !p.linkURL.startsWith(home), {
        label: 'Copy link',
        click: () => copy(p.linkURL.replace(/^mailto:/, '')),
      }),
      more(
        p.mediaType === 'image' && p.hasImageContents,
        { label: 'Copy picture', click: () => wc.copyImageAt(p.x, p.y) },
        { label: 'Save picture as…', click: () => wc.downloadURL(p.srcURL) },
      ),
      p.isEditable
        ? [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }]
        : more(p.selectionText, { role: 'copy' }),
    ];
  return groups.filter(g => g.length).flatMap((g, i) => (i ? [{ type: 'separator' }, ...g] : g));
};

/** The place a window had, unless the screen it was on is gone. Then only its size counts. `areas`: what each screen has room for. */
exports.placed = (at, areas) => {
  if (!at || !(at.width > 0) || !(at.height > 0)) return {};
  const { x, y, width, height } = at,
    // Enough of its upper edge has to be there to take hold of it.
    seen = areas.some(
      a => Math.min(x + width, a.x + a.width) - Math.max(x, a.x) >= 120 && y >= a.y - 8 && y + 34 <= a.y + a.height,
    );
  return seen ? { x, y, width, height } : { width, height };
};

/** The keys every window has. Answers what is to be done: full, reload, tools, in, out, normal, or nothing. */
exports.keyOf = i => {
  if (i.type !== 'keyDown' || i.alt || i.meta) return '';
  const k = i.key.toLowerCase();
  if (!i.control) return k === 'f11' ? 'full' : k === 'f5' ? 'reload' : '';
  if (k === '=' || k === '+') return 'in';
  if (k === '-') return 'out';
  if (k === '0' && !i.shift) return 'normal';
  return k === 'i' && i.shift ? 'tools' : '';
};
exports.scaled = (level, how) =>
  how === 'normal' ? 0 : Math.max(-3, Math.min(4, level + (how === 'in' ? 0.5 : -0.5)));

/** Whether a window that broke down may be loaded again: not when it does so over and over. */
exports.again = (most = 3, within = 60_000) => {
  let at = [];
  return (now = Date.now()) => {
    at = [...at.filter(t => now - t < within), now];
    return at.length <= most;
  };
};
/** How many wait, in words for the corner of the screen. */
exports.waiting = n => (n > 0 ? `${n} ${n === 1 ? 'thread waits' : 'threads wait'} for you` : '');
