// Every shortcut there is: what it does, the keys it starts with, and how keys are read, checked and shown.
// Written as 'mod+k': mod is Command on a Mac and Ctrl elsewhere. No page in here, so the tests use the same.
export const COMMANDS = [
  ['find', 'Search threads, messages and actions', 'Everywhere', 'mod+k'],
  ['new', 'New thread', 'Everywhere', 'mod+n'],
  ['settings', 'Settings', 'Everywhere', 'mod+,'],
  ['sheet', 'Show all shortcuts', 'Everywhere', 'mod+/'],
  ['side', 'Show or hide threads', 'Everywhere', 'mod+b'],
  ['panel', 'Show or hide the room panel', 'Everywhere', 'mod+j'],
  ['only', 'Only the conversation', 'Everywhere', 'mod+shift+e'],
  ['theme', 'Switch light or dark', 'Everywhere', ''],
  ['next', 'Next thread', 'Threads', 'mod+shift+]'],
  ['prev', 'Previous thread', 'Threads', 'mod+shift+['],
  ['needs', 'Next one that waits for you', 'Threads', 'mod+shift+u'],
  ['pin', 'Pin or unpin this thread', 'Threads', ''],
  ['rename', 'Rename this thread', 'Threads', ''],
  ['archive', 'Archive this thread', 'Threads', ''],
  ['stop', 'Stop everyone', 'Conversation', 'mod+.'],
  ['write', 'Go to the message box', 'Conversation', 'mod+l'],
  ['within', 'Find in this thread', 'Conversation', 'mod+f'],
  ['top', 'Go to the first message', 'Conversation', 'mod+alt+home'],
  ['latest', 'Go to the newest message', 'Conversation', 'mod+alt+end'],
  ['copylast', 'Copy the last answer', 'Conversation', 'mod+shift+c'],
  ['pinlast', 'Pin the message under the pointer, or the last answer', 'Conversation', 'mod+shift+p'],
  ['more', 'Keep talking', 'Conversation', ''],
  ['digest', 'Catch me up', 'Conversation', ''],
  ['newproject', 'Start a new project', 'Threads', ''],
  ['folder', 'Work in a folder', 'Conversation', ''],
  ['beside', 'Open a thread beside this one', 'Side by side', 'mod+\\'],
  ['fill', 'Fill the window with one pane, and back', 'Side by side', 'mod+shift+enter'],
  ['even', 'Make the panes even', 'Side by side', 'mod+shift+\\'],
  ['leave', 'Close the pane', 'Side by side', 'mod+alt+\\'],
  ...['left', 'right', 'up', 'down'].flatMap((k, i) => [
    [
      `go${k}`,
      `Go to the pane ${['on the left', 'on the right', 'above', 'below'][i]}`,
      'Side by side',
      `mod+alt+${k}`,
    ],
    [
      `move${k}`,
      `Move the pane ${['to the left', 'to the right', 'up', 'down'][i]}`,
      'Side by side',
      `mod+alt+shift+${k}`,
    ],
  ]),
  ['board', 'Board', 'Room panel', 'mod+1'],
  ['map', 'Map', 'Room panel', 'mod+2'],
  ['people', 'People', 'Room panel', 'mod+3'],
  ['activity', 'Activity', 'Room panel', 'mod+4'],
  ['asides', 'Side chat', 'Room panel', 'mod+5'],
  ['recap', 'Recap', 'Room panel', 'mod+6'],
  ['files', 'Files', 'Room panel', 'mod+7'],
  ['canvas', 'Canvas', 'Room panel', 'mod+8'],
  ['code', 'Code', 'Room panel', 'mod+9'],
  ['preview', 'Preview', 'Room panel', ''],
  ['terminal', 'Terminal', 'Projects', 'ctrl+`'],
  ['studio', 'Watch them write code', 'Projects', 'mod+e'],
  ['open', 'Open a file of the project', 'Projects', 'mod+p'],
  ...[
    ['codefiles', 'Files of the project', 'mod+shift+b'],
    ['codefind', 'Search in all files', 'mod+shift+f'],
    ['codechanges', 'What changed', 'mod+shift+g'],
    ['codechecks', 'Checks and problems', 'mod+shift+m'],
    ['codecompare', 'Compare with how it was', 'mod+shift+d'],
    ['codenext', 'Next change', 'f7'],
    ['codeprev', 'Previous change', 'shift+f7'],
    ['hitnext', 'Next thing found', 'f4'],
    ['hitprev', 'Previous thing found', 'shift+f4'],
    ['codesplit', 'Split the editor', 'mod+alt+e'],
    ['tabnext', 'Next tab', 'mod+alt+.'],
    ['tabprev', 'Previous tab', 'mod+alt+,'],
    ['tabshut', 'Close the tab', 'mod+alt+w'],
    ['tabback', 'Open the last closed tab', 'mod+shift+t'],
  ].map(([id, name, key]) => [id, name, 'Code view', key]),
].map(([id, name, group, key]) => ({ id, name, group, key }));
// The same everywhere, or part of writing itself.
export const FIXED = [
  ['Pin the message under the pointer, or the last answer', 'mod+shift+p'],
  ['Open a thread beside this one', 'mod+\\'],
  ['Fill the window with one pane, and back', 'mod+shift+enter'],
  ['Make the panes even', 'mod+shift+\\'],
  ['Close the pane', 'mod+alt+\\'],
  ['Save the file you are in', 'mod+s'],
  ['Larger, smaller, normal size', 'mod+= mod+- mod+0'],
  ['Point at a person or a file', '@'],
  ['Call a skill', '/'],
];
const known = new Map(COMMANDS.map(c => [c.id, c])),
  ORDER = ['mod', 'ctrl', 'alt', 'shift'],
  NAMES = {
    arrowup: 'up',
    arrowdown: 'down',
    arrowleft: 'left',
    arrowright: 'right',
    escape: 'esc',
    ' ': 'space',
    spacebar: 'space',
  };
export const command = id => known.get(id);

// The keys of an event. With Option or Shift held the letter changes, so then the key itself counts, not what it types.
export function comboOf(e, pc) {
  let k = String(e.key ?? '').toLowerCase();
  if (
    ['meta', 'control', 'alt', 'shift', 'dead', 'altgraph', 'capslock', 'fn', 'process', 'unidentified', ''].includes(
      k,
    ) &&
    !(k === 'dead' && e.code)
  )
    return '';
  if (e.altKey || e.shiftKey || k === 'dead') {
    const c = String(e.code ?? ''),
      m = c.match(/^(?:Key([A-Z])|Digit(\d))$/),
      sign = {
        Comma: ',',
        Period: '.',
        Slash: '/',
        Semicolon: ';',
        Quote: "'",
        BracketLeft: '[',
        BracketRight: ']',
        Backslash: '\\',
        Backquote: '`',
        Minus: '-',
        Equal: '=',
      }[c];
    k = m ? (m[1] ?? m[2]).toLowerCase() : (sign ?? k);
  }
  k = NAMES[k] ?? k;
  const held = [pc ? e.ctrlKey : e.metaKey, !pc && e.ctrlKey, e.altKey, e.shiftKey];
  if (pc && e.metaKey) return '';
  return [...ORDER.filter((_, i) => held[i]), k].join('+');
}
const KEY =
  /^(?:[a-z0-9`,./;'[\]\\=-]|f\d{1,2}|up|down|left|right|home|end|pageup|pagedown|enter|space|tab|backspace|delete)$/;
// On a PC there is one Ctrl, so 'ctrl' and 'mod' are the same there.
export const norm = (s, pc) => {
  if (typeof s !== 'string' || s.length > 40) return '';
  const l = s.split('+'),
    k = l.pop(),
    held = new Set(l.map(x => (pc && x === 'ctrl' ? 'mod' : x)));
  return KEY.test(k) && [...held].every(x => ORDER.includes(x)) ? [...ORDER.filter(x => held.has(x)), k].join('+') : '';
};
// Keys that belong to typing, to the system or to every app.
const TAKEN = {
  'mod+c': 'Copy',
  'mod+x': 'Cut',
  'mod+v': 'Paste',
  'mod+a': 'Select all',
  'mod+z': 'Undo',
  'mod+shift+z': 'Redo',
  'mod+q': 'Quit',
  'mod+w': 'Close the window',
  'mod+h': 'Hide the app',
  'mod+m': 'Minimise',
  'mod+s': 'Save a file',
  'mod+r': 'Reload',
  'mod+=': 'Zoom in',
  'mod+shift+=': 'Zoom in',
  'mod+-': 'Zoom out',
  'mod+0': 'Normal size',
  'mod+enter': 'Sending',
  'alt+enter': 'Sending',
  'mod+space': 'the system',
  'mod+tab': 'the system',
  'ctrl+alt+i': 'opening Huddl from anywhere',
};
// And those of the window of the Windows app.
const TAKEN_PC = {
  f5: 'Reload',
  f11: 'Full screen',
  'mod+y': 'Redo',
  'mod+shift+v': 'Paste',
  'mod+shift+i': 'the tools for developers',
  'mod+alt+h': 'opening Huddl from anywhere',
};
/** What a key does in the terminal on a PC: Ctrl+C copies while something is selected, and stops a program otherwise. */
export const clipKey = (e, pc, selected) => {
  if (!pc || !e.ctrlKey || e.altKey || e.metaKey) return '';
  const k = e.key.toLowerCase();
  return k === 'v' ? 'paste' : k === 'c' && selected ? 'copy' : '';
};
export function refuse(s, pc) {
  const k = norm(s, pc);
  if (!k) return 'That key cannot be used.';
  const taken = TAKEN[k] ?? (pc && TAKEN_PC[k]);
  if (taken) return `That is for ${taken}.`;
  const l = k.split('+'),
    last = l.at(-1);
  if (!/^f\d/.test(last) && !l.includes('mod') && !l.includes('ctrl') && !(l.includes('alt') && !pc && last.length > 1))
    return pc
      ? 'Add Ctrl, so it does not get in the way of typing.'
      : 'Add Command or Control, so it does not get in the way of typing.';
  return '';
}
// What the user changed, checked: { id: keys, or '' for none }. Only what differs from the start is kept.
export function clean(v, pc) {
  const out = {};
  for (const c of COMMANDS) {
    const s = v?.[c.id];
    if (typeof s !== 'string') continue;
    if (s === '') {
      if (c.key) out[c.id] = '';
      continue;
    }
    const k = norm(s, pc);
    if (k && !refuse(k, pc) && k !== norm(c.key, pc)) out[c.id] = k;
  }
  return out;
}
// Everything as it is now. Two on the same keys: the one the user chose wins, and the other has none until they choose again.
export function keysNow(mine, pc) {
  const own = clean(mine, pc),
    out = {},
    used = new Set();
  for (const c of COMMANDS) if (own[c.id] && !used.has(own[c.id])) used.add((out[c.id] = own[c.id]));
  for (const c of COMMANDS) {
    if (c.id in out) continue;
    const k = c.id in own ? '' : norm(c.key, pc);
    if (k && !used.has(k)) used.add((out[c.id] = k));
    else out[c.id] = '';
  }
  return out;
}
export const usedBy = (keys, s, but) => COMMANDS.find(c => c.id !== but && keys[c.id] && keys[c.id] === s) ?? null;
// As people read it. The signs are spelled out in numbers, so the Windows copy of this file does not turn them into words.
const SIGN = {
    mod: '\u2318',
    ctrl: '\u2303',
    alt: '\u2325',
    shift: '\u21e7',
    enter: '\u21a9',
    up: '\u2191',
    down: '\u2193',
    left: '\u2190',
    right: '\u2192',
    backspace: '\u232b',
    esc: 'esc',
    space: 'Space',
    tab: '\u21e5',
    home: 'Home',
    end: 'End',
    pageup: 'Page Up',
    pagedown: 'Page Down',
    delete: '\u2326',
  },
  WORD = {
    mod: 'Ctrl',
    ctrl: 'Ctrl',
    alt: 'Alt',
    shift: 'Shift',
    enter: 'Enter',
    backspace: 'Backspace',
    tab: 'Tab',
    delete: 'Delete',
    up: '\u2191',
    down: '\u2193',
    left: '\u2190',
    right: '\u2192',
  };
export const show = (s, pc) => {
  if (!s) return '';
  const l = s.split('+').map(x => x || '+');
  return pc
    ? l.map(x => WORD[x] ?? SIGN[x] ?? x.toUpperCase()).join('+')
    : [...['ctrl', 'alt', 'shift', 'mod'].filter(x => l.slice(0, -1).includes(x)), l.at(-1)]
        .map(x => SIGN[x] ?? x.toUpperCase())
        .join('');
};
