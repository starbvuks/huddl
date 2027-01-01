// Every setting there is, in one list: what it is called, what it does, what it may be and what it starts as.
// Only words and checks, no page. The settings screen, the search, the backup, the server and the tests all go by it.
import { THEMES } from './themes.js';
const yes = (k, name, sub, more = {}) => ({ k, kind: 'switch', name, sub, def: 'on', ...more }),
  no = (k, name, sub, more = {}) => yes(k, name, sub, { def: 'off', ...more });
const pick = (k, name, sub, def, of, more = {}) => ({ k, kind: 'pick', name, sub, def, of, ...more }),
  step = (k, name, sub, def, min, max, more = {}) => ({
    k,
    kind: 'step',
    name,
    sub,
    def: String(def),
    min,
    max,
    by: 1,
    unit: 'px',
    ...more,
  });
// hide: the part of the page that goes when this is off. app: only the Mac or Windows app can do it, 'mac': only the Mac app. at 'server': it belongs to Huddl itself, not to this window.
// needs: another setting that has to be on. check: a test of its own for a kind that is not in clean(). An empty group is a place kept for something that is still being built, and is not drawn.
const own = { at: 'server' },
  plain = { ...own, plain: true }; // plain: checked and kept by the server without a line of its own there

// What a thread starts with, and what each thread can have for itself.
// Sub-agents, the same for every thread.
const HELP = [
  pick(
    'helpers',
    'Helpers at once',
    'How many sub-agents each of them may have at work',
    3,
    [
      [0, 'None'],
      [1, '1'],
      [2, '2'],
      [3, '3'],
      [5, '5'],
    ],
    { ...plain, words: 'sub-agents subagents helpers parallel' },
  ),
  pick(
    'helpersOn',
    'Helpers run on',
    'Automatic: the same model, until its usage runs low. Then whoever in the room has the most left',
    'auto',
    [
      ['auto', 'Automatic'],
      ['same', 'The same model'],
      ['spare', 'Most usage left'],
    ],
    { ...plain, words: 'sub-agents subagents usage save model provider' },
  ),
];
const TALK = [
    pick('mode', 'How they talk', '', 'open', [], own),
    pick('depth', 'How long they talk', 'On Auto they go until most of them say it is covered', 0, [], own),
    pick(
      'voices',
      'Who answers you first',
      'The rest join in after',
      0,
      [
        [0, 'Everyone'],
        [2, 'The two best placed'],
        [1, 'Whoever is best placed'],
      ],
      own,
    ),
  ],
  WORK = [
    {
      k: 'pair',
      kind: 'switch',
      name: 'A room for big work',
      sub: 'The best builder makes it there with two partners. Off, one of them builds it in the main chat',
      def: true,
      ...plain,
      keep: true,
      words: 'pair crew team',
    },
    {
      k: 'builder',
      kind: 'pick',
      name: 'Who leads big work',
      sub: '',
      def: '',
      of: [],
      ...plain,
      keep: true,
      check: v => typeof v === 'string' && /^[\w-]{0,60}$/.test(v),
      words: 'builder lead owner agent',
    },
    {
      k: 'designer',
      kind: 'pick',
      name: 'Who designs',
      sub: 'One person owns how everything looks. The others build what is behind it',
      def: '',
      of: [],
      ...plain,
      keep: true,
      check: v => typeof v === 'string' && /^[\w-]{0,60}$/.test(v),
      words: 'designer look ui ux style owner agent',
    },
    {
      k: 'split',
      kind: 'switch',
      name: 'Use helpers',
      sub: 'They can send sub-agents to find things out, or split up on a big job',
      def: true,
      ...plain,
      keep: true,
      words: 'copies parallel sub-agents subagents split',
    },
    {
      k: 'full',
      kind: 'switch',
      name: 'Everybody busy',
      sub: 'Whoever is free gets a piece of what you asked for and nobody has made yet',
      def: true,
      ...plain,
      keep: true,
      words: 'idle free parallel speed plan',
    },
    {
      k: 'further',
      kind: 'switch',
      name: 'One step further',
      sub: 'When they are done, one of them builds something daring in a copy. You take it or leave it',
      def: true,
      ...plain,
      keep: true,
    },
    {
      k: 'rooms',
      kind: 'switch',
      name: 'Open rooms of their own',
      sub: 'And choose their names. You can read every room',
      def: true,
      ...own,
      keep: true,
    },
  ],
  MAY = [
    {
      k: 'access',
      kind: 'pick',
      name: 'Permission',
      sub: '',
      def: 'ask',
      of: [],
      ...own,
      keep: true,
      words: 'approve yolo auto look hands',
    },
    {
      k: 'files',
      kind: 'switch',
      name: 'Read my files',
      sub: 'They can open and search files, never change them',
      def: true,
      ...own,
      keep: true,
    },
    {
      k: 'web',
      kind: 'switch',
      name: 'Search the web',
      sub: 'Pages, links and your Karakeep',
      def: true,
      ...own,
      keep: true,
    },
    {
      k: 'memory',
      kind: 'switch',
      name: 'Shared memory',
      sub: 'They read and add to the list in Memory',
      def: true,
      ...own,
      keep: true,
    },
  ],
  here = l => l.map(({ plain, ...o }) => ({ ...o, k: `t.${o.k}`, at: 'thread', keep: true }));

const themed = { art: true }; // only with a theme on; bare: only without one
export const PAGES = [
  [
    'look',
    'Appearance',
    'palette',
    [
      [
        '',
        [
          {
            k: 'theme',
            kind: 'theme',
            name: 'Light or dark',
            def: 'system',
            of: [
              ['system', 'Match Mac'],
              ['light', 'Light'],
              ['dark', 'Dark'],
            ],
            words: 'theme mode night',
          },
        ],
      ],
      [
        'Theme',
        [
          {
            k: 'art',
            kind: 'art',
            name: 'Theme',
            def: 'plain',
            of: [['plain', 'Plain'], ...THEMES.map(t => [t.id, t.name])],
            words: 'colour gradient background wallpaper artwork look glass',
          },
          {
            k: 'strength',
            kind: 'slide',
            name: 'Strength',
            sub: 'How much of the artwork comes through',
            def: '70',
            ...themed,
            words: 'subtle strong opacity intensity',
          },
          yes('panes', 'Glass', 'Off, every pane is one solid colour', {
            ...themed,
            words: 'transparency see-through blur reduce',
          }),
          yes('grain', 'Grain', '', { ...themed, words: 'noise texture film' }),
        ],
      ],
      [
        'Colours',
        [
          {
            k: 'accent',
            kind: 'accent',
            name: 'Accent',
            sub: 'Links, selections and switches',
            def: 'theme',
            words: 'colour color',
          },
          pick(
            'tone',
            'Background',
            'How warm, cool or deep the plain parts are',
            'plain',
            [
              ['plain', 'Neutral'],
              ['warm', 'Warm'],
              ['cool', 'Cool'],
              ['deep', 'Pure white or black'],
            ],
            { bare: true, words: 'theme colour tint black oled' },
          ),
          pick(
            'contrast',
            'Contrast',
            'Stronger lines and darker small print',
            'normal',
            [
              ['normal', 'Normal'],
              ['high', 'High'],
            ],
            { words: 'accessibility readable grey' },
          ),
          pick(
            'faces',
            'Agent icons',
            'How strongly an agent wears its colour',
            'soft',
            [
              ['soft', 'Normal'],
              ['solid', 'Filled'],
              ['line', 'Outline'],
            ],
            { words: 'colour color avatar tile people pop contrast' },
          ),
          yes('glass', 'See-through sidebar', 'Lets your desktop show through a little', {
            app: 'mac',
            words: 'glass transparent blur',
          }),
        ],
      ],
      [
        'Conversation text',
        [
          step('size', 'Text size', 'In messages and in the box you write in', 14, 12, 20, {
            words: 'font bigger smaller',
          }),
          pick(
            'font',
            'Text style',
            'The letters messages are set in',
            'plain',
            [
              ['plain', 'System'],
              ['round', 'Rounded'],
              ['serif', 'Serif'],
              ['mono', 'Same as code'],
            ],
            { words: 'font family typeface' },
          ),
          pick(
            'lead',
            'Line spacing',
            'The room between lines of a message',
            'normal',
            [
              ['tight', 'Tight'],
              ['normal', 'Normal'],
              ['loose', 'Loose'],
            ],
            { words: 'leading height' },
          ),
          pick(
            'width',
            'Conversation width',
            'How far messages and the box may spread',
            '1120',
            [
              ['640', 'Narrow'],
              ['760', 'Medium'],
              ['1120', 'Wide'],
              ['4000', 'Full'],
            ],
            { words: 'chat column' },
          ),
          pick(
            'measure',
            'Line length',
            'Shorter lines make the whole chat narrower and keep it in the middle',
            'full',
            [
              ['full', 'As wide as the chat'],
              ['90', 'Long lines'],
              ['83', 'Comfortable'],
              ['70', 'Book lines'],
            ],
            { words: 'reading width measure' },
          ),
        ],
      ],
      [
        'Code and changes',
        [
          {
            k: 'mono',
            kind: 'mono',
            name: 'Code font',
            sub: 'In code, changes and the terminal',
            def: '',
            words: 'monospace typeface terminal',
          },
          step('code', 'Code size', 'In code, changes and the terminal', 12, 10, 18, {
            words: 'monospace terminal font',
          }),
          no('wrap', 'Wrap long code lines', 'Otherwise you scroll sideways', { words: 'word wrap' }),
          pick(
            'diff',
            'Colours for changes',
            'What was added and what was taken out',
            'green',
            [
              ['green', 'Green and red'],
              ['blue', 'Blue and orange'],
            ],
            { words: 'diff colour blind added removed' },
          ),
        ],
      ],
      [
        'The window',
        [
          pick(
            'density',
            'Spacing',
            'How close rows and messages sit',
            'cozy',
            [
              ['compact', 'Compact'],
              ['cozy', 'Comfortable'],
              ['roomy', 'Roomy'],
            ],
            { words: 'density rows' },
          ),
          pick(
            'motion',
            'Movement',
            'Things that slide, fade and pulse',
            'system',
            [
              ['system', 'Match Mac'],
              ['less', 'Keep it still'],
            ],
            { words: 'animation reduce' },
          ),
          no('top', 'Keep window on top', 'Huddl stays above your other windows', { app: true, words: 'float always' }),
        ],
      ],
    ],
  ],
  [
    'layout',
    'Layout',
    'panel-left',
    [
      [
        'The window',
        [
          no('flip', 'Swap the sides', 'Threads go to the right, the room panel to the left', {
            words: 'sidebar position left right mirror',
          }),
          {
            k: 'sides',
            kind: 'widths',
            name: 'Column widths',
            sub: 'Drag the edge of the threads or the panel to change them',
            words: 'sidebar panel size resize',
          },
        ],
      ],
      [
        'Threads side by side',
        [
          pick(
            'split.side',
            'A thread opened beside goes',
            'If it does not fit there, it goes where it does',
            'auto',
            [
              ['auto', 'Where there is most room'],
              ['right', 'To the right'],
              ['bottom', 'Below'],
            ],
            { words: 'split view pane columns tile' },
          ),
          yes(
            'split.back',
            'Open them again after a restart',
            'The same threads in the same places. Off, Huddl starts with one',
            { words: 'split view pane restore reopen' },
          ),
        ],
      ],
      [
        'Room panel',
        [
          pick(
            'map',
            'Map',
            'How the map draws who is where and who does what',
            'floor',
            [
              ['floor', 'Floor'],
              ['weave', 'Weave'],
              ['engine', 'Engine'],
            ],
            { words: 'rooms ribbons time pistons progress jobs chart' },
          ),
          pick(
            'canvas.open',
            'Turn to the canvas',
            'When the first page or picture of a new piece of work is there. Never while you use the panel',
            'open',
            [
              ['open', 'If the panel is open'],
              ['always', 'Open the panel too'],
              ['never', 'Never'],
            ],
            { words: 'visual board figma show by itself automatic' },
          ),
          {
            k: 'tabs',
            kind: 'tabs',
            name: 'Tabs',
            sub: 'Choose which ones show. Drag them into your own order',
            def: '',
            words: 'board canvas files code preview map people activity recap order hide',
          },
        ],
      ],
      [
        'Top of the conversation',
        [
          yes('btn.files', 'Files button', 'Everything made or shared in the thread', { hide: 'files' }),
          yes('btn.studio', 'Writing button', 'Watch them write code while they work', { hide: 'studio' }),
          yes('btn.shell', 'Terminal button', 'Shows in threads with a folder', { hide: 'shell' }),
          yes('btn.aside', 'Side chat button', 'Talk with one of them apart from the rest', { hide: 'aside' }),
          yes('btn.stands', 'How the build stands', 'The short line next to the title in projects', {
            hide: 'stands',
            words: 'status passing failing',
          }),
        ],
      ],
      [
        'Thread list',
        [
          {
            k: 'side.by',
            kind: 'pick',
            name: 'Group threads by',
            sub: '',
            def: 'project',
            of: [
              ['project', 'Project'],
              ['date', 'Date'],
              ['none', 'Nothing'],
            ],
            ...own,
            words: 'sidebar sections',
          },
          {
            k: 'side.sort',
            kind: 'pick',
            name: 'Sort threads by',
            sub: 'A new choice replaces an order you made by dragging',
            def: 'recent',
            of: [
              ['recent', 'Last used'],
              ['made', 'Newest first'],
              ['name', 'Name'],
            ],
            ...own,
            words: 'sidebar order',
          },
          pick(
            'side.show',
            'Threads per project',
            'The rest are one click away',
            5,
            [
              [3, '3'],
              [5, '5'],
              [10, '10'],
              [0, 'All of them'],
            ],
            { ...own, words: 'sidebar more' },
          ),
          {
            k: 'side.first',
            kind: 'switch',
            name: 'Put what needs you first',
            sub: 'Threads that wait for your answer go to the top of their group',
            def: false,
            ...own,
            words: 'sidebar attention waiting sort',
          },
          {
            k: 'side.dms',
            kind: 'switch',
            name: 'Direct messages',
            sub: 'The people of the thread you are in, each with a private chat',
            def: true,
            ...own,
            words: 'sidebar dm private',
          },
          yes('ages', 'When a thread was last used', 'The small time at the end of each row', {
            hide: 'ages',
            words: 'sidebar time',
          }),
          yes('meter', 'Plan usage', 'How much of each AI plan is used, at the bottom', {
            hide: 'meter',
            words: 'sidebar limits quota',
          }),
        ],
      ],
    ],
  ],
  [
    'ide',
    'Code view',
    'code-xml',
    [
      [
        'The editor',
        [
          step('ide.size', 'Text size', 'In the code view. The font is the one under Appearance', 12, 10, 22, {
            words: 'editor ide font bigger smaller code',
          }),
          pick(
            'ide.lead',
            'Line spacing',
            '',
            'normal',
            [
              ['tight', 'Tight'],
              ['normal', 'Normal'],
              ['loose', 'Loose'],
            ],
            { words: 'editor ide leading height' },
          ),
          pick(
            'ide.tab',
            'Indent with',
            'Tabs stay tabs in files that use them',
            'auto',
            [
              ['auto', 'What the file uses'],
              ['2', '2 spaces'],
              ['4', '4 spaces'],
              ['8', '8 spaces'],
            ],
            { words: 'editor ide tab size width indentation' },
          ),
          yes('ide.wrap', 'Wrap long lines', 'Off, you scroll sideways', { words: 'editor ide word wrap' }),
          no('ide.liga', 'Ligatures', 'Joins signs like => in fonts that have them', { words: 'editor ide font' }),
        ],
      ],
      [
        'Beside the code',
        [
          no('ide.map', 'Minimap', 'The whole file, small, on the right', { words: 'editor ide overview' }),
          yes('ide.lines', 'Line numbers', '', { words: 'editor ide gutter' }),
          yes('ide.fold', 'Folding', 'Arrows that close a block', { words: 'editor ide collapse' }),
          yes('ide.guides', 'Indent lines', '', { words: 'editor ide guides' }),
        ],
      ],
      [
        'While you type',
        [
          yes('ide.brackets', 'Close brackets and quotes', '', { words: 'editor ide pairs auto' }),
          yes('ide.hints', 'Suggest words', 'From the file you are in', {
            words: 'editor ide autocomplete completion',
          }),
          pick(
            'ide.save',
            'Save by itself',
            'Files that hold secrets are only saved by you',
            'off',
            [
              ['off', 'Never'],
              ['pause', 'When you stop typing'],
              ['leave', 'When you leave the file'],
            ],
            { words: 'editor ide autosave' },
          ),
          no('ide.trim', 'Tidy up when saving', 'Takes out spaces at the ends of lines, not in Markdown', {
            words: 'editor ide whitespace trailing newline',
          }),
        ],
      ],
      [
        'Changes',
        [
          pick(
            'ide.compare',
            'Compare',
            '',
            'in',
            [
              ['in', 'In the text'],
              ['side', 'Side by side'],
            ],
            { words: 'editor ide diff inline split' },
          ),
          yes('ide.looked', 'What changed since you looked', 'Remembers what you have seen in each folder', {
            words: 'editor ide diff review unread',
          }),
        ],
      ],
      [
        'Around it',
        [
          pick(
            'ide.side',
            'Files are on the',
            'Any tool can be dragged to another side',
            'left',
            [
              ['left', 'Left'],
              ['right', 'Right'],
            ],
            { words: 'editor ide tree explorer sidebar position' },
          ),
          yes('ide.peek', 'One click only previews', 'The tab is used again for the next file until you type in it', {
            words: 'editor ide preview tab',
          }),
          yes('ide.icons', 'File icons', '', { words: 'editor ide tree' }),
          yes('ide.path', 'Path above the file', '', { words: 'editor ide breadcrumb' }),
          yes('ide.status', 'Line at the bottom', 'Branch, problems and where you are in the file', {
            words: 'editor ide status bar',
          }),
        ],
      ],
    ],
  ],
  [
    'talk',
    'Messages',
    'messages-square',
    [
      [
        'What they send',
        [
          pick(
            'length',
            'Answer length',
            'From your next message on, in every thread',
            'medium',
            [
              ['short', 'Short'],
              ['medium', 'Medium'],
              ['long', 'Long'],
            ],
            own,
          ),
          {
            k: 'visuals',
            kind: 'switch',
            name: 'Visual answers',
            sub: 'They can draw charts, tables, sketches and small toys in their messages',
            def: true,
            ...own,
            words: 'charts drawings',
          },
          {
            k: 'rules',
            kind: 'words',
            name: 'Wishes for the room',
            sub: 'Anything they should always keep in mind, like how blunt to be',
            def: '',
            ...own,
            words: 'instructions prompt system tone',
          },
        ],
      ],
      [
        'How it reads',
        [
          pick(
            'takes',
            'Several answers',
            'When more than one of them answers you',
            'grid',
            [
              ['grid', 'Side by side'],
              ['list', 'One after another'],
            ],
            { words: 'grid layout group replies columns list' },
          ),
          pick('talk', 'Talk between them', 'In projects, what they say to each other', 'fold', [
            ['fold', 'One line each'],
            ['full', 'In full'],
          ]),
          pick(
            'mine',
            'Your own messages',
            '',
            'bubble',
            [
              ['bubble', 'In a bubble, on the right'],
              ['plain', 'Plain, on the left'],
            ],
            { words: 'bubble align' },
          ),
          pick(
            'tall',
            'Long code',
            'Code of more than about 20 lines',
            'full',
            [
              ['full', 'In full'],
              ['cut', 'In a box that scrolls'],
            ],
            { words: 'height collapse' },
          ),
          pick(
            'land',
            'A thread opens at',
            '',
            'end',
            [
              ['end', 'The newest message'],
              ['new', 'The first one you have not seen'],
              ['mine', 'Your last message'],
            ],
            { words: 'scroll position start unread' },
          ),
          yes(
            'follow',
            'Follow along while they write',
            'Off, your message stays in sight and the answers grow below it',
            { words: 'scroll stick auto' },
          ),
        ],
      ],
      [
        'Work in the chat',
        [
          pick(
            'steps',
            'What they did',
            'What they opened, ran and changed on the way to an answer',
            'fold',
            [
              ['fold', 'One line that opens'],
              ['last', 'The newest one is open'],
              ['off', 'Not shown'],
            ],
            { words: 'trace steps tools thinking commands' },
          ),
          yes('steps.live', 'Steps while they work', 'The last few, while it happens', {
            words: 'trace progress tools',
          }),
        ],
      ],
      [
        'Pins',
        [
          yes(
            'pins',
            'Names of what is pinned',
            'At the top of the thread. Off, you see how many there are and open the list',
            { hide: 'pins', words: 'pin bar' },
          ),
          pick(
            'pins.for',
            'What you pin stays',
            'You can change it for each one',
            'good',
            [
              ['good', 'For good'],
              ['2h', 'For two hours'],
              ['tonight', 'Until tonight'],
              ['tomorrow', 'Until tomorrow'],
              ['7d', 'For a week'],
            ],
            { words: 'pin time expire' },
          ),
        ],
      ],
      [
        'On ice',
        [
          pick(
            'ice',
            'A break lasts',
            'What is chosen when you put someone on ice. They read nothing and use nothing meanwhile',
            '60',
            [
              ['30', '30 minutes'],
              ['60', 'One hour'],
              ['morning', 'Until the morning'],
              ['open', 'Until you bring them back'],
            ],
            { words: 'pause freeze rest mute agent' },
          ),
        ],
      ],
      [
        'What shows',
        [
          yes('models', 'Model names', 'Which model is behind each name', { hide: 'models' }),
          yes('numbers', 'Message numbers', 'The #12 at the end, to point at a message', { hide: 'numbers' }),
          pick(
            'times',
            'Times',
            'When a message was sent',
            'hover',
            [
              ['hover', 'When you point at it'],
              ['always', 'Always'],
              ['never', 'Never'],
            ],
            { words: 'timestamp clock' },
          ),
          pick(
            'clock',
            'Clock',
            '',
            'system',
            [
              ['system', 'Match Mac'],
              ['12', '1:30 PM'],
              ['24', '13:30'],
            ],
            { words: '12 24 hour timestamp format' },
          ),
          yes('opened', 'What they looked at', 'The line with files, pages and searches under an answer', {
            hide: 'opened',
            words: 'sources reading',
          }),
          yes('links', 'Pictures of links', 'A card for each link, with its title and picture', {
            words: 'preview cards',
          }),
          yes('reacts', 'Reactions', 'The small signs they and you leave under a message', {
            hide: 'reacts',
            words: 'emoji',
          }),
        ],
      ],
    ],
  ],
  [
    'write',
    'Writing',
    'pencil',
    [
      [
        'Sending',
        [
          pick(
            'send',
            'Send with',
            '',
            'enter',
            [
              ['enter', 'Enter'],
              ['mod', '{mod+enter}, Enter starts a new line'],
            ],
            { words: 'enter return newline key' },
          ),
          pick(
            'busy',
            'Sending while they work',
            'With {alt+enter} you get the other one',
            'stop',
            [
              ['stop', 'They stop and answer you'],
              ['soft', 'They finish, then hear it'],
              ['queue', 'It waits until they are through'],
            ],
            { words: 'queue steer interrupt follow up' },
          ),
          yes('spell', 'Check spelling', 'The red line under words, as you write', { words: 'spellcheck' }),
          pick(
            'box',
            'The box you write in',
            '',
            'small',
            [
              ['small', 'Grows as you write'],
              ['big', 'Starts with room for a few lines'],
            ],
            { words: 'composer height tall' },
          ),
        ],
      ],
      [
        'Buttons in the box',
        [
          yes('bar.mode', 'How they talk', '', { hide: 'mode' }),
          yes('bar.depth', 'How long they talk', 'Beside how they talk, when it is not Auto', { hide: 'depth' }),
          yes('bar.access', 'What they may do', 'On YOLO it always shows', { hide: 'access', words: 'permission' }),
          yes('bar.faces', 'Who is listening', '', { hide: 'faces' }),
          yes('chips', 'Suggestions above the box', 'Keep talking, Catch me up and Write a report', { words: 'chips' }),
        ],
      ],
    ],
  ],
  [
    'here',
    'This thread',
    'message-circle',
    [
      ['The conversation', here(TALK)],
      ['Big work', here(WORK)],
      ['What they may do', here(MAY)],
    ],
  ],
  [
    'fresh',
    'New threads',
    'square-pen',
    [
      ['The conversation', TALK],
      [
        'Big work',
        [
          ...WORK,
          ...HELP,
          {
            k: 'own',
            kind: 'switch',
            name: 'Build on a new branch',
            sub: 'In shared projects your main branch stays as it is until you bring the work in',
            def: true,
            ...own,
            keep: true,
            words: 'git worktree',
          },
        ],
      ],
      [
        'New projects',
        [
          {
            k: 'newIn',
            kind: 'folder',
            name: 'Where they go',
            sub: 'Each gets a folder there. So does a thread without a project once something is built in it',
            def: '',
            ...plain,
            keep: true,
            words: 'folder directory location project create default path',
          },
        ],
      ],
      [
        'What they may do',
        [
          ...MAY,
          {
            k: 'offscreen',
            kind: 'switch',
            name: 'Keep their windows off my screen',
            sub: 'Apps and tests they start stay hidden while you work',
            def: true,
            app: 'mac',
            ...plain,
            words: 'full screen popup focus flash background',
          },
        ],
      ],
      [
        'Who is in the room',
        [
          {
            k: 'lineup',
            kind: 'people',
            name: 'People',
            sub: 'Everyone a new thread starts with',
            def: null,
            ...own,
            words: 'models agents effort reasoning default lineup',
          },
        ],
      ],
    ],
  ],
  [
    'alerts',
    'Notifications',
    'bell',
    [
      [
        'Tell me when',
        [
          yes('ring.done', 'Everyone has finished', '', { words: 'done complete' }),
          yes('ring.ask', 'Someone needs your yes', 'Before a step they may not take alone', {
            words: 'permission approval',
          }),
          yes('ring.question', 'Someone has a question', 'And cannot go on without you'),
          yes('ring.dm', 'Someone writes to you privately', ''),
          yes('ring.guest', 'A person you share a thread with writes', ''),
        ],
      ],
      [
        'When and how',
        [
          pick(
            'ring.when',
            'Only if',
            '',
            'away',
            [
              ['away', 'Huddl is not in front'],
              ['other', 'You are not in that thread'],
              ['always', 'Always'],
            ],
            { words: 'focus background' },
          ),
          no('quiet', 'Quiet hours', 'Nothing rings in this time', { words: 'do not disturb night' }),
          { k: 'quiet.from', kind: 'time', name: 'From', def: '22:00', needs: 'quiet' },
          { k: 'quiet.to', kind: 'time', name: 'Until', def: '08:00', needs: 'quiet' },
          yes('quiet.but', 'Still ring when they wait for you', 'A yes or an answer they cannot go on without', {
            needs: 'quiet',
          }),
          {
            k: 'pause',
            kind: 'pause',
            name: 'Pause all of it',
            sub: 'Then it starts again by itself',
            def: '0',
            words: 'mute snooze',
          },
          yes('ring.sound', 'Sound', 'The usual sound of your computer'),
          yes('ring.words', 'Show what it says', 'Off, it only says that there is something', {
            words: 'privacy preview',
          }),
          yes('ring.badge', 'Number on the Dock icon', 'How many threads wait for you', {
            app: true,
            words: 'badge count',
          }),
        ],
      ],
    ],
  ],
  ['keys', 'Shortcuts', 'keyboard', []],
  [
    'tidy',
    'Tidying up',
    'archive',
    [
      [
        'By itself',
        [
          pick(
            'tidy',
            'Archive threads nobody used for',
            'Pinned ones, ones at work and ones that wait for you stay',
            0,
            [
              [0, 'Never'],
              [7, 'A week'],
              [14, 'Two weeks'],
              [30, 'A month'],
              [90, 'Three months'],
            ],
            { ...plain, words: 'cleanup old auto' },
          ),
          pick(
            'roomDays',
            'Put away rooms nobody used for',
            'Rooms they opened inside a thread',
            2,
            [
              [1, 'A day'],
              [2, 'Two days'],
              [7, 'A week'],
              [0, 'Never'],
            ],
            { ...plain, words: 'cleanup old auto' },
          ),
          {
            k: 'naming',
            kind: 'switch',
            name: 'Name threads for me',
            sub: 'After your first message. Off, they stay New thread until you name them',
            def: true,
            ...plain,
            words: 'title automatic',
          },
        ],
      ],
    ],
  ],
];
export const OPTIONS = PAGES.flatMap(([page, title, , groups]) =>
    groups.flatMap(([group, l]) => l.map(o => Object.assign(o, { page, pageName: title, group }))),
  ),
  option = k => BY.get(k);
const BY = new Map(OPTIONS.map(o => [o.k, o]));
export const DEFAULTS = Object.fromEntries(
  OPTIONS.filter(o => o.at === 'server' && o.def !== null && !o.k.includes('.')).map(o => [o.k, o.def]),
); // what the server starts with

/* ---------- what a value may be ---------- */
const FONT = /^[\p{L}\p{N} ._'-]{1,60}$/u,
  TIME = /^([01]\d|2[0-3]):[0-5]\d$/,
  NAMED = ['theme', 'blue', 'violet', 'green', 'amber', 'rose', 'plain'];
// The value if it fits, or undefined. What the server keeps as numbers and yes or no stays that.
export function clean(k, v) {
  const o = option(k);
  if (!o || v === null || v === undefined) return;
  if (o.check) return o.check(v) ? v : undefined;
  if (o.kind === 'switch')
    return o.at ? (typeof v === 'boolean' ? v : undefined) : v === 'on' || v === 'off' ? v : undefined;
  if (['pick', 'theme', 'art'].includes(o.kind)) return o.of.length ? o.of.find(([x]) => x === v)?.[0] : undefined;
  if (o.kind === 'step') return /^\d{1,2}$/.test(v) && +v >= o.min && +v <= o.max ? String(+v) : undefined;
  if (o.kind === 'slide') return /^\d{1,3}$/.test(v) && +v <= 100 ? String(+v) : undefined;
  if (o.kind === 'accent') return NAMED.includes(v) ? v : /^#[\da-f]{6}$/i.test(v) ? v.toLowerCase() : undefined;
  if (o.kind === 'mono') return v === '' || (typeof v === 'string' && FONT.test(v)) ? v : undefined;
  if (o.kind === 'folder') return typeof v === 'string' && v.length < 400 && !/[\n\0]/.test(v) ? v : undefined;
  if (o.kind === 'time') return TIME.test(v) ? v : undefined;
  if (o.kind === 'tabs') return typeof v === 'string' && /^(-?[a-z]{1,20}(,|$)){0,30}$/.test(v) ? v : undefined;
  if (o.kind === 'pause') return /^\d{1,15}$/.test(v) ? String(v) : undefined;
}
// Tabs of the panel in the order chosen. Ones that came later go last, and at least one always shows.
export function tabsFrom(v, names) {
  const said = String(v ?? '')
      .split(',')
      .filter(Boolean)
      .map(x => ({ name: x.replace('-', ''), on: x[0] !== '-' }))
      .filter((x, i, l) => names.includes(x.name) && l.findIndex(y => y.name === x.name) === i),
    all = [...said, ...names.filter(n => !said.some(x => x.name === n)).map(name => ({ name, on: true }))];
  if (all.length && !all.some(x => x.on)) all[0].on = true;
  return all;
}

/* ---------- colours ---------- */
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)),
  hex = c => `#${c.map(x => Math.round(x).toString(16).padStart(2, '0')).join('')}`,
  light = h => {
    const [r, g, b] = rgb(h).map(x => ((x /= 255) <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
export const contrast = (a, b) => {
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
// A colour of your own is made darker or lighter until it can be read on the page behind it.
export function legible(h, back, least = 4.5) {
  const to = light(back) > 0.4 ? [0, 0, 0] : [255, 255, 255],
    c = rgb(h);
  for (let i = 0; i <= 20; i++) {
    const x = hex(c.map((v, k) => v + ((to[k] - v) * i) / 20));
    if (contrast(x, back) >= least) return x;
  }
  return hex(to);
}

// The same on the glass of a theme, with enough to spare for whatever the artwork does behind it.
export const fitted = (h, t, night) => legible(h, t[night ? 'dark' : 'light'].side, night ? 8.9 : 7.8);

/* ---------- when something may ring ---------- */
const mins = t => {
  const [h, m] = t.split(':');
  return +h * 60 + +m;
};
export function quietAt(from, to, at) {
  const n = at.getHours() * 60 + at.getMinutes(),
    a = mins(from),
    b = mins(to);
  return a === b ? false : a < b ? n >= a && n < b : n >= a || n < b;
}
// get: reads a setting. front: Huddl is the window in front. here: that thread is the open one.
export function rings(kind, get, { at = new Date(), front = false, here = false } = {}) {
  if (get(`ring.${kind}`) !== 'on' || +get('pause') > +at) return false;
  if (
    get('quiet') === 'on' &&
    quietAt(get('quiet.from'), get('quiet.to'), at) &&
    !(get('quiet.but') === 'on' && ['ask', 'question'].includes(kind))
  )
    return false;
  const when = get('ring.when');
  return when === 'always' || !front || (when === 'other' && !here);
}

/* ---------- finding one ---------- */
export function search(q, l = OPTIONS) {
  const w = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!w.length) return [];
  const rank = o => {
    const name = o.name.toLowerCase(),
      rest =
        `${o.sub ?? ''} ${o.words ?? ''} ${o.pageName} ${o.group} ${(o.of ?? []).map(x => x[1]).join(' ')}`.toLowerCase();
    let n = 0;
    for (const x of w) {
      if (name.startsWith(x)) n += 0;
      else if (name.includes(` ${x}`)) n += 1;
      else if (name.includes(x)) n += 2;
      else if (rest.includes(x)) n += 5;
      else return -1;
    }
    return n;
  };
  return l
    .map((o, i) => [rank(o), i, o])
    .filter(x => x[0] >= 0)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .map(x => x[2]);
}

/* ---------- taking them along ---------- */
// What agents may do, and words they would read, never come out of a file: whoever hands you one must not decide that.
const STAYS = o => o.keep || ['words', 'pause', 'widths'].includes(o.kind);
export const moves = OPTIONS.filter(o => !STAYS(o));
const person = s =>
  s &&
  typeof s.name === 'string' &&
  s.name.trim() &&
  /^[a-z]{1,20}$/.test(s.provider) &&
  typeof s.model === 'string' &&
  s.model.length <= 120
    ? {
        name: s.name.replace('@', '').trim().slice(0, 24),
        provider: s.provider,
        model: s.model,
        ...(/^[a-z]{0,10}$/.test(s.effort) ? { effort: s.effort } : {}),
        ...(s.fast === true ? { fast: true } : {}),
        ...(Number.isInteger(s.color) && s.color >= 0 && s.color < 8 ? { color: s.color } : {}),
      }
    : null;
export function pack(get, keys, at = new Date()) {
  const set = {};
  for (const o of moves) {
    const v = get(o.k);
    if (o.k === 'lineup') set.lineup = (v ?? []).map(person).filter(Boolean);
    else if (v !== undefined && v !== o.def) set[o.k] = v;
  }
  return { huddl: 'settings', version: 1, saved: at.toISOString(), settings: set, shortcuts: keys };
}
// Reads such a file. Whatever is not known or does not fit is left out and counted.
export function unpack(text) {
  let d;
  try {
    d = JSON.parse(text);
  } catch {
    throw new Error('That is not a file with Huddl settings.');
  }
  if (d?.huddl !== 'settings' || !d.settings || typeof d.settings !== 'object')
    throw new Error('That is not a file with Huddl settings.');
  const set = {};
  let left = 0;
  for (const [k, v] of Object.entries(d.settings).slice(0, 500)) {
    const o = option(k);
    if (!o || STAYS(o)) {
      left++;
      continue;
    }
    if (k === 'lineup') {
      const l = (Array.isArray(v) ? v : []).slice(0, 12).map(person).filter(Boolean);
      if (l.length) set.lineup = l;
      else left++;
      continue;
    }
    const c = o.of && !o.of.length ? (['string', 'number'].includes(typeof v) ? v : undefined) : clean(k, v);
    if (c === undefined) left++;
    else set[k] = c;
  }
  return {
    set,
    keys: d.shortcuts && typeof d.shortcuts === 'object' && !Array.isArray(d.shortcuts) ? d.shortcuts : {},
    left,
  };
}
