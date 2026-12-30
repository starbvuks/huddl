// The themes: plain colours for every part, and how much of the artwork behind the window comes through the panes. No page in here, so the tests measure with the same numbers.
// Each has a dark side, a light side or both. Everything is a solid colour first. The glass only changes what a few big surfaces are painted with, so without it nothing is lost.
const dark = o => ({
    line: 'rgb(255 255 255 / .075)',
    line2: 'rgb(255 255 255 / .13)',
    fill: 'rgb(255 255 255 / .05)',
    fill2: 'rgb(255 255 255 / .085)',
    bad: '#ff9d8f',
    ...o,
  }),
  light = o => ({
    line: 'rgb(0 0 0 / .075)',
    line2: 'rgb(0 0 0 / .13)',
    fill: 'rgb(0 0 0 / .035)',
    fill2: 'rgb(0 0 0 / .06)',
    bad: '#96241a',
    ...o,
  });
// The same in every theme: what was added and taken away, a warning, and the words of code. blue: the pair for who cannot tell red from green.
export const INK = {
  dark: {
    plus: '#8ad8a4',
    minus: '#ff9d8f',
    plusBlue: '#8fc4fa',
    minusBlue: '#f5b46a',
    warn: '#efc46d',
    key: '#cdb2ff',
    str: '#9adcae',
    num: '#f4bd8a',
    com: '#b2b2bb',
    fn: '#9cc1ff',
    type: '#86d9e5',
    prop: '#f4b29c',
  },
  light: {
    plus: '#175c33',
    minus: '#92231a',
    plusBlue: '#1a4f8f',
    minusBlue: '#7d4200',
    warn: '#6e4a00',
    key: '#5f27b8',
    str: '#175c33',
    num: '#7f3f00',
    com: '#505059',
    fn: '#1c4aa6',
    type: '#0a5564',
    prop: '#86300f',
  },
};
export const THEMES = [
  {
    id: 'eclipse',
    name: 'Eclipse',
    calm: 0.25,
    dark: dark({
      bg: '#0b0a0e',
      side: '#100f14',
      card: '#141318',
      pop: '#1b1a20',
      text: '#f3f1f4',
      dim: '#bab6be',
      faint: '#a7a3ac',
      accent: '#f3d25c',
    }),
  },
  {
    id: 'crosslight',
    name: 'Crosslight',
    dark: dark({
      bg: '#080c15',
      side: '#0c111c',
      card: '#101622',
      pop: '#171e2c',
      text: '#eff4fb',
      dim: '#b0bccd',
      faint: '#a0adc0',
      accent: '#7ab8ff',
    }),
  },
  {
    id: 'ember',
    name: 'Ember',
    dark: dark({
      bg: '#0d0a0b',
      side: '#131010',
      card: '#171314',
      pop: '#1f1a1b',
      text: '#f7f1ef',
      dim: '#c0b4b1',
      faint: '#aa9d9a',
      accent: '#f7a159',
    }),
  },
  {
    id: 'undertow',
    name: 'Undertow',
    dark: dark({
      bg: '#0a0910',
      side: '#0f0d16',
      card: '#14121b',
      pop: '#1c1925',
      text: '#f3f1f7',
      dim: '#b9b4c5',
      faint: '#a49fb1',
      accent: '#ff8ba0',
    }),
  },
  {
    id: 'glasshouse',
    name: 'Glasshouse',
    dark: dark({
      bg: '#08110d',
      side: '#0c1712',
      card: '#101c16',
      pop: '#17251e',
      text: '#eef6f1',
      dim: '#aebfb5',
      faint: '#9eb0a5',
      accent: '#86dfb1',
    }),
    light: light({
      bg: '#f8fbf8',
      side: '#eff5f0',
      card: '#ffffff',
      pop: '#ffffff',
      text: '#18231c',
      dim: '#4c5a51',
      faint: '#536158',
      accent: '#1b673b',
    }),
  },
  {
    id: 'fjord',
    name: 'Fjord',
    dark: dark({
      bg: '#071113',
      side: '#0b181a',
      card: '#0f1d20',
      pop: '#16272a',
      text: '#edf5f5',
      dim: '#abbfc1',
      faint: '#96abae',
      accent: '#d3e08f',
    }),
    light: light({
      bg: '#f7fbfb',
      side: '#ecf4f4',
      card: '#ffffff',
      pop: '#ffffff',
      text: '#142325',
      dim: '#3f5255',
      faint: '#4a5d60',
      accent: '#0c6159',
    }),
  },
  {
    id: 'lagoon',
    name: 'Lagoon',
    dark: dark({
      bg: '#07121a',
      side: '#0b1922',
      card: '#0f1e28',
      pop: '#162833',
      text: '#ecf5f8',
      dim: '#aabec8',
      faint: '#95aab5',
      accent: '#69d8e2',
    }),
    light: light({
      bg: '#f7fcfc',
      side: '#ebf6f6',
      card: '#ffffff',
      pop: '#ffffff',
      text: '#11232c',
      dim: '#3d525d',
      faint: '#475b66',
      accent: '#0954a5',
    }),
  },
  {
    id: 'opal',
    name: 'Opal',
    light: light({
      bg: '#fbfcff',
      side: '#f2f5fd',
      card: '#ffffff',
      pop: '#ffffff',
      text: '#1b2030',
      dim: '#474e61',
      faint: '#576072',
      accent: '#3a4fbe',
    }),
  },
  {
    id: 'quicksilver',
    name: 'Quicksilver',
    calm: 0.4,
    light: light({
      bg: '#fcfafd',
      side: '#f5f1f7',
      card: '#ffffff',
      pop: '#ffffff',
      text: '#221a2b',
      dim: '#4e4458',
      faint: '#594f64',
      accent: '#5f33b2',
    }),
  },
  {
    id: 'lido',
    name: 'Lido',
    calm: 0.45,
    light: light({
      bg: '#fefcf6',
      side: '#f8f4e8',
      card: '#fffefb',
      pop: '#fffefb',
      text: '#25211a',
      dim: '#4f493d',
      faint: '#5b5548',
      accent: '#8f350a',
      bad: '#a3123c',
    }),
  },
];
// The sixteen colours of the terminal. They have to be readable on every theme's background.
export const ANSI = {
  dark: {
    black: '#3a3a3a',
    red: '#ee8576',
    green: '#8ccf8a',
    yellow: '#e2c178',
    blue: '#83b3f7',
    magenta: '#cfa1ee',
    cyan: '#7fccd0',
    white: '#d6d6d6',
    brightBlack: '#7a7a7a',
    brightRed: '#f5a79b',
    brightGreen: '#aee0ac',
    brightYellow: '#efd69c',
    brightBlue: '#a9cbfa',
    brightMagenta: '#dfc0f5',
    brightCyan: '#a5dde0',
    brightWhite: '#ffffff',
  },
  light: {
    black: '#262626',
    red: '#b3362a',
    green: '#2c7a3a',
    yellow: '#8f6400',
    blue: '#2458c5',
    magenta: '#8a3fb0',
    cyan: '#1c7480',
    white: '#6b6b6b',
    brightBlack: '#8a8a8a',
    brightRed: '#c9493c',
    brightGreen: '#3a8f49',
    brightYellow: '#a67500',
    brightBlue: '#3a6fe0',
    brightMagenta: '#a055c6',
    brightCyan: '#2a8996',
    brightWhite: '#262626',
  },
};
export const themeOf = id => THEMES.find(t => t.id === id),
  sidesOf = t => ['light', 'dark'].filter(k => t?.[k]);
// The side of a theme that shows: the one asked for, or the only one it has.
export const sideOf = (t, night) => (t?.[night ? 'dark' : 'light'] ? night : !!t?.dark);

// How solid each pane is, from subtle to full. 'edge' is the margin beside the text, 'gap' lies over the artwork between the panes.
const SOLID = {
  dark: {
    main: [0.965, 0.885],
    edge: [0.95, 0.8],
    side: [0.93, 0.78],
    pop: [0.96, 0.9],
    card: [0.05, 0.045],
    gap: [0.6, 0],
  },
  light: {
    main: [0.96, 0.86],
    edge: [0.94, 0.76],
    side: [0.9, 0.7],
    pop: [0.97, 0.92],
    card: [0.8, 0.62],
    gap: [0.6, 0],
  },
};
const nums = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)),
  over = (h, a) => `rgb(${nums(h).join(' ')} / ${+a.toFixed(3)})`;
// calm: how much of that a loud picture gives up.
export const solid = (night, strength, calm = 0) =>
  Object.fromEntries(
    Object.entries(SOLID[night ? 'dark' : 'light']).map(([k, [a, b]]) => {
      const v = a + (b - a) * Math.max(0, Math.min(1, strength / 100));
      return [k, ['main', 'edge', 'side'].includes(k) ? v + (1 - v) * calm : v];
    }),
  );
// Dark or light letters on the accent, whichever reads better.
const shine = h => {
    const [r, g, b] = nums(h).map(x => ((x /= 255) <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  },
  onto = h => (shine(h) > 0.22 ? '#0d0d10' : '#ffffff');

// Pictures are kept by the browser for good, so a change in how they are drawn counts this up.
const DRAWN = 2;
export const picture = (id, night) => part => `/art/${id}-${night ? 'dark' : 'light'}${part}.png?${DRAWN}`;
export const NAMES = [
  '--bg',
  '--side',
  '--card',
  '--pop',
  '--text',
  '--dim',
  '--faint',
  '--line',
  '--line-2',
  '--fill',
  '--fill-2',
  '--bad',
  '--solid',
  '--on-solid',
  '--plus',
  '--minus',
  '--warn',
  '--c-key',
  '--c-str',
  '--c-num',
  '--c-com',
  '--c-fn',
  '--c-type',
  '--c-prop',
  '--v-main',
  '--v-edge',
  '--v-side',
  '--v-pop',
  '--v-card',
  '--v-gap',
  '--near',
  '--far',
  '--grain',
];
// What goes on the page for one theme. Without glass only the solid colours, and with high contrast the lines and the small print are left to the rules for that.
export function wear(
  t,
  night,
  { strength = 70, glass = true, grain = true, high = false, blue = false, accent = '' } = {},
) {
  const c = t[night ? 'dark' : 'light'],
    v = solid(night, strength, t.calm),
    k = INK[night ? 'dark' : 'light'],
    a = accent || c.accent,
    art = picture(t.id, night);
  return {
    '--bg': c.bg,
    '--side': c.side,
    '--card': c.card,
    '--pop': c.pop,
    '--text': c.text,
    '--fill': c.fill,
    '--fill-2': c.fill2,
    '--bad': c.bad,
    '--solid': a,
    '--on-solid': onto(a),
    '--plus': blue ? k.plusBlue : k.plus,
    '--minus': blue ? k.minusBlue : k.minus,
    '--warn': k.warn,
    ...Object.fromEntries(['key', 'str', 'num', 'com', 'fn', 'type', 'prop'].map(n => [`--c-${n}`, k[n]])),
    ...(high ? {} : { '--dim': c.dim, '--faint': c.faint, '--line': c.line, '--line-2': c.line2 }),
    ...(glass
      ? {
          '--v-main': over(c.bg, v.main),
          '--v-edge': over(c.bg, v.edge),
          '--v-side': over(c.side, v.side),
          '--v-pop': over(c.pop, v.pop),
          '--v-card': over('#ffffff', v.card),
          '--v-gap': over(c.bg, v.gap),
          '--near': `url(${art('')})`,
          '--far': `url(${art('-far')})`,
          '--grain': grain ? `url(/art/grain.png?${DRAWN})` : 'none',
        }
      : {}),
  };
}
