/**
 * The color themes, designed for the people who will live with them. A group sets
 * how things are shaped and how large the text is; a theme sets the color. What
 * Keep, Later and Trash look like never changes, because those colors mean something.
 */
type HueAndChroma = readonly [hue: number, chroma: number];
type Lch = readonly [lightness: number, chroma: number, hue: number];

export interface Theme {
  readonly id: string;
  readonly name: string;
  /** Tint of the grays. */
  readonly gray: HueAndChroma;
  readonly accent: HueAndChroma;
  /** For accents that only look like themselves darker or lighter than usual. */
  readonly accentLightness?: readonly [light: number, dark: number];
  /** Color of the window around the content, where the theme has one of its own. */
  readonly frame?: { readonly light: Lch; readonly dark: Lch };
  /** Main buttons are ink, which leaves the accent for what is selected. */
  readonly inkButtons?: boolean;
  /** Dark surfaces are this much darker than usual. */
  readonly deeper?: number;
  /** Has no light version, whatever Windows is set to. */
  readonly alwaysDark?: boolean;
  readonly look?: Partial<Look>;
}

/** Everything about a theme that isn't color. */
export interface Look {
  /** Corner radius, compared with the standard one. */
  readonly corners: number;
  /** Size of text and spacing, compared with the standard one. */
  readonly size: number;
  /** Secondary text reaches 7:1, for eyes that need it. */
  readonly highContrast: boolean;
  /** Font of titles. */
  readonly titles: string | null;
  /** Progress as a row of dots. */
  readonly dots: boolean;
}

export interface ThemeGroup {
  readonly name: string;
  readonly about: string;
  readonly look: Look;
  readonly themes: readonly Theme[];
}

const standard: Look = {
  corners: 1,
  size: 1,
  highContrast: false,
  titles: null,
  dots: false,
};

export const themeGroups: readonly ThemeGroup[] = [
  {
    name: 'Everyday',
    about: 'Quiet, for anyone',
    look: standard,
    themes: [
      { id: 'fjord', name: 'Fjord', gray: [235, 0.014], accent: [232, 0.105] },
      {
        id: 'graphite',
        name: 'Graphite',
        gray: [265, 0.006],
        accent: [262, 0.17],
        inkButtons: true,
      },
      { id: 'clear-day', name: 'Clear Day', gray: [240, 0.004], accent: [250, 0.15] },
      {
        id: 'dots',
        name: 'Dot Matrix',
        gray: [0, 0],
        accent: [27, 0.2],
        frame: { light: [0.93, 0, 0], dark: [0.145, 0, 0] },
        inkButtons: true,
        deeper: 0.06,
        look: { titles: 'Bahnschrift', dots: true },
      },
      {
        // True black, which screens with pixels of their own light turn off entirely.
        id: 'blackout',
        name: 'Blackout',
        gray: [260, 0.004],
        accent: [235, 0.1],
        deeper: 0.215,
        alwaysDark: true,
      },
    ],
  },
  {
    name: 'Kids',
    about: 'Bright, round and a little larger',
    look: { ...standard, corners: 1.6, size: 1.0625 },
    themes: [
      {
        id: 'duck-pond',
        name: 'Duck Pond',
        gray: [235, 0.014],
        accent: [240, 0.14],
        frame: { light: [0.935, 0.095, 98], dark: [0.24, 0.04, 235] },
      },
      {
        id: 'treehouse',
        name: 'Treehouse',
        gray: [145, 0.014],
        accent: [148, 0.13],
        frame: { light: [0.915, 0.07, 138], dark: [0.23, 0.035, 150] },
      },
      {
        id: 'space-camp',
        name: 'Space Camp',
        gray: [268, 0.02],
        accent: [42, 0.15],
        frame: { light: [0.9, 0.05, 292], dark: [0.2, 0.065, 275] },
      },
      {
        id: 'gummy-bear',
        name: 'Gummy Bear',
        gray: [15, 0.012],
        accent: [18, 0.19],
        frame: { light: [0.91, 0.055, 20], dark: [0.23, 0.045, 12] },
      },
    ],
  },
  {
    name: 'Teens',
    about: 'Loud color in the frame, calm where you work',
    look: { ...standard, corners: 1.3 },
    themes: [
      {
        id: 'mixtape',
        name: 'Mixtape',
        gray: [300, 0.014],
        accent: [305, 0.17],
        frame: { light: [0.905, 0.12, 85], dark: [0.23, 0.05, 305] },
      },
      {
        id: 'sticker',
        name: 'Sticker Sheet',
        gray: [350, 0.01],
        accent: [355, 0.2],
        frame: { light: [0.93, 0.13, 118], dark: [0.22, 0.045, 352] },
      },
      {
        id: 'chrome',
        name: 'Liquid Chrome',
        gray: [265, 0.01],
        accent: [265, 0.03],
        accentLightness: [0.34, 0.9],
        frame: { light: [0.895, 0.012, 265], dark: [0.14, 0.008, 265] },
        deeper: 0.055,
      },
      {
        id: 'arcade',
        name: 'Arcade',
        gray: [285, 0.022],
        accent: [178, 0.14],
        accentLightness: [0.47, 0.86],
        frame: { light: [0.905, 0.05, 178], dark: [0.17, 0.06, 285] },
        deeper: 0.04,
      },
    ],
  },
  {
    name: 'Twenties',
    about: 'Warmer, with some character',
    look: standard,
    themes: [
      {
        id: 'vinyl',
        name: 'Vinyl',
        gray: [205, 0.012],
        accent: [33, 0.17],
        frame: { light: [0.905, 0.035, 205], dark: [0.225, 0.03, 210] },
      },
      {
        id: 'matcha',
        name: 'Matcha',
        gray: [120, 0.012],
        accent: [128, 0.1],
        frame: { light: [0.915, 0.05, 118], dark: [0.225, 0.025, 125] },
      },
      {
        id: 'fig',
        name: 'Fig',
        gray: [335, 0.014],
        accent: [345, 0.13],
        accentLightness: [0.44, 0.79],
        frame: { light: [0.915, 0.024, 335], dark: [0.22, 0.035, 330] },
      },
      {
        id: 'denim',
        name: 'Denim',
        gray: [255, 0.014],
        accent: [50, 0.12],
        accentLightness: [0.48, 0.79],
        frame: { light: [0.895, 0.045, 255], dark: [0.23, 0.05, 260] },
      },
    ],
  },
  {
    name: 'Work',
    about: 'Neutral and tighter, so files stand out',
    look: { ...standard, corners: 0.7 },
    themes: [
      {
        id: 'titanium',
        name: 'Titanium',
        gray: [75, 0.005],
        accent: [75, 0.012],
        accentLightness: [0.36, 0.86],
        frame: { light: [0.9, 0.006, 75], dark: [0.2, 0.004, 75] },
      },
      {
        id: 'ledger',
        name: 'Ledger',
        gray: [160, 0.008],
        accent: [158, 0.09],
        frame: { light: [0.925, 0.028, 155], dark: [0.205, 0.022, 160] },
        inkButtons: true,
      },
      {
        id: 'index-tab',
        name: 'Index Tab',
        gray: [255, 0.012],
        accent: [25, 0.17],
        frame: { light: [0.915, 0.02, 255], dark: [0.205, 0.025, 258] },
        inkButtons: true,
      },
      {
        // Amber rather than blue, which is easier on the eyes late in the evening.
        id: 'night-shift',
        name: 'Night Shift',
        gray: [65, 0.01],
        accent: [72, 0.12],
        frame: { light: [0.92, 0.025, 75], dark: [0.145, 0.012, 65] },
        deeper: 0.055,
      },
    ],
  },
  {
    name: 'Timeless',
    about: 'Larger text and stronger contrast',
    look: { ...standard, size: 1.125, highContrast: true, titles: 'Sitka Heading' },
    themes: [
      {
        id: 'library',
        name: 'Library',
        gray: [20, 0.01],
        accent: [18, 0.14],
        frame: { light: [0.935, 0.014, 35], dark: [0.2, 0.03, 18] },
        accentLightness: [0.38, 0.82],
      },
      {
        id: 'fountain-pen',
        name: 'Fountain Pen',
        gray: [165, 0.012],
        accent: [162, 0.075],
        frame: { light: [0.945, 0.028, 162], dark: [0.2, 0.025, 165] },
        accentLightness: [0.38, 0.82],
      },
      {
        id: 'harbor',
        name: 'Harbor',
        gray: [250, 0.014],
        accent: [252, 0.1],
        frame: { light: [0.94, 0.026, 250], dark: [0.2, 0.035, 252] },
        accentLightness: [0.38, 0.83],
      },
      {
        id: 'large-print',
        name: 'Large Print',
        gray: [0, 0],
        accent: [255, 0.16],
        accentLightness: [0.38, 0.83],
        frame: { light: [0.97, 0, 0], dark: [0.12, 0, 0] },
        inkButtons: true,
        deeper: 0.07,
        look: { size: 1.25, titles: null },
      },
    ],
  },
];

export const themes = themeGroups.flatMap((group) => group.themes);
export const defaultTheme = 'fjord';

export function findTheme(id: string): Theme {
  const theme = themes.find((candidate) => candidate.id === id) ?? themes[0];
  if (!theme) throw new Error('There has to be at least one theme');
  return theme;
}

export function lookOf(theme: Theme): Look {
  const group = themeGroups.find((candidate) => candidate.themes.includes(theme));
  return { ...(group?.look ?? standard), ...theme.look };
}
