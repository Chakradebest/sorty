import { useSyncExternalStore } from 'react';
import type { GroupBy } from '@/ipc/generated/GroupBy';
import type { SortBy } from '@/ipc/generated/SortBy';
import { isColor, noOwnColors, type OwnColors, personalize } from '@/themes/personal';
import { type Theme as ColorTheme, defaultTheme, findTheme, themes } from '@/themes/themes';
import { isLight } from './edition';
import { recall, remember } from './memory';

/**
 * These settings can be read without waiting for the backend, so they apply before the
 * first paint. See lib/memory.ts for how they last.
 */
export const modes = ['system', 'light', 'dark'] as const;
export type Theme = (typeof modes)[number];

/** What floating buttons and menus are made of. */
export const surfaces = ['glass', 'frosted', 'solid'] as const;
/** How much shows through the glass. Labels stay readable in all of them. */
export const clarities = ['clear', 'balanced', 'tinted'] as const;
export type Clarity = (typeof clarities)[number];
/** Shape of the bar with Keep, Later and the rest. */
export const bars = ['floating', 'icons', 'docked'] as const;
/**
 * What is behind everything when the app is glass: colors of the photo and theme, the
 * desktop's wallpaper bent by the glass, or whatever really is there.
 */
export const backdrops = ['colors', 'wallpaper', 'live'] as const;
export const sidebars = ['full', 'rail'] as const;

/** How a folder opens: one file at a time, or as a list. */
export const folderViews = ['review', 'list'] as const;
export const sorts: readonly SortBy[] = ['modified', 'created', 'name', 'size', 'type'];
export const groupings: readonly GroupBy[] = [
  'none',
  'kind',
  'type',
  'date',
  'size',
  'name',
  'folder',
  'status',
];
/** Order of the folders in the sidebar. */
export const folderOrders = ['added', 'name', 'size', 'left'] as const;

/** What the glass is like. All are shares from 0 to 100, but the angle is in degrees. */
export interface GlassLook {
  readonly angle: number;
  readonly light: number;
  readonly refraction: number;
  readonly depth: number;
  readonly dispersion: number;
  readonly frost: number;
  readonly splay: number;
}

/** What can have a frost of its own. */
export const glassParts = [
  'sidebar',
  'bar',
  'pockets',
  'details',
  'menus',
  'dialogs',
  'messages',
  'controls',
  'window',
] as const;
export type GlassPart = (typeof glassParts)[number];
type Frosts = Readonly<Partial<Record<GlassPart, number>>>;

export const defaultGlass: GlassLook = {
  angle: 140,
  light: 80,
  refraction: 75,
  depth: 55,
  dispersion: 35,
  frost: 10,
  splay: 25,
};

export interface Preferences {
  readonly theme: Theme;
  /** One of src/themes/themes.ts. */
  readonly palette: string;
  readonly transparency: boolean;
  readonly surface: (typeof surfaces)[number];
  readonly clarity: Clarity;
  readonly glass: GlassLook;
  /** Frost of single parts, where it differs from the one in `glass`. */
  readonly frosts: Frosts;
  readonly backdrop: (typeof backdrops)[number];
  /** How little the glass is tinted over the desktop, from 0 to 100. */
  readonly seeThrough: number;
  readonly bar: (typeof bars)[number];
  readonly sidebar: (typeof sidebars)[number];
  /** Files fly into their buttons, runs are counted, and finishing is celebrated. */
  readonly playful: boolean;
  readonly sounds: boolean;
  /** Drops and chimes for pressing, sliding and switching. */
  readonly glassSounds: boolean;
  /** From 0 to 100. */
  readonly soundVolume: number;
  /** Someone's own colors over those of the theme. */
  readonly colors: OwnColors;
  /** Colors of single folders, by path. */
  readonly folderColors: Readonly<Record<string, string>>;
  /** Ask before each file goes to the Recycle Bin. */
  readonly confirmTrash: boolean;
  readonly showDetails: boolean;
  readonly folderView: (typeof folderViews)[number];
  /** Going through a folder also covers the files in the folders inside it. */
  readonly insideFolders: boolean;
  readonly listSort: SortBy;
  readonly listDescending: boolean;
  readonly listGroup: GroupBy;
  readonly folderOrder: (typeof folderOrders)[number];
}

export interface Appearance {
  readonly theme: 'light' | 'dark';
  readonly transparency: 'on' | 'off';
}

const STORAGE_KEY = 'sorty.appearance';
const defaults: Preferences = {
  theme: 'system',
  palette: defaultTheme,
  transparency: true,
  surface: 'glass',
  clarity: 'clear',
  glass: defaultGlass,
  frosts: {},
  backdrop: 'colors',
  seeThrough: 50,
  bar: 'floating',
  sidebar: 'full',
  playful: true,
  sounds: false,
  glassSounds: false,
  soundVolume: 60,
  colors: noOwnColors,
  folderColors: {},
  confirmTrash: false,
  showDetails: true,
  folderView: 'review',
  insideFolders: true,
  listSort: 'modified',
  listDescending: true,
  listGroup: 'none',
  folderOrder: 'added',
};
const listeners = new Set<() => void>();
let current = forEdition(parsePreferences(recall(STORAGE_KEY)));

/** The light version has no glass and no effects to turn on. */
function forEdition(preferences: Preferences): Preferences {
  if (!isLight) return preferences;
  return { ...preferences, surface: 'solid', playful: false, sounds: false, glassSounds: false };
}

export function parsePreferences(stored: string | null): Preferences {
  if (stored === null) return defaults;
  try {
    const value: unknown = JSON.parse(stored);
    if (typeof value !== 'object' || value === null) return defaults;
    const saved = value as Record<string, unknown>;
    const flag = (
      name:
        | 'transparency'
        | 'playful'
        | 'sounds'
        | 'glassSounds'
        | 'confirmTrash'
        | 'showDetails'
        | 'insideFolders'
        | 'listDescending',
    ) => {
      const stored = saved[name];
      return typeof stored === 'boolean' ? stored : defaults[name];
    };
    return {
      theme: modes.find((known) => known === saved.theme) ?? defaults.theme,
      palette: themes.some(({ id }) => id === saved.palette)
        ? String(saved.palette)
        : defaults.palette,
      transparency: flag('transparency'),
      surface: surfaces.find((known) => known === saved.surface) ?? defaults.surface,
      clarity: clarities.find((known) => known === saved.clarity) ?? defaults.clarity,
      glass: parseGlass(saved.glass),
      frosts: parseFrosts(saved.frosts),
      backdrop: backdrops.find((known) => known === saved.backdrop) ?? defaults.backdrop,
      seeThrough: share(saved.seeThrough, defaults.seeThrough),
      bar: bars.find((known) => known === saved.bar) ?? defaults.bar,
      sidebar: sidebars.find((known) => known === saved.sidebar) ?? defaults.sidebar,
      playful: flag('playful'),
      sounds: flag('sounds'),
      glassSounds: flag('glassSounds'),
      soundVolume: share(saved.soundVolume, defaults.soundVolume),
      colors: parseColors(saved.colors),
      folderColors: Object.fromEntries(
        Object.entries(Object(saved.folderColors)).filter((entry): entry is [string, string] =>
          isColor(entry[1]),
        ),
      ),
      confirmTrash: flag('confirmTrash'),
      showDetails: flag('showDetails'),
      folderView: folderViews.find((known) => known === saved.folderView) ?? defaults.folderView,
      insideFolders: flag('insideFolders'),
      listSort: sorts.find((known) => known === saved.listSort) ?? defaults.listSort,
      listDescending: flag('listDescending'),
      listGroup: groupings.find((known) => known === saved.listGroup) ?? defaults.listGroup,
      folderOrder:
        folderOrders.find((known) => known === saved.folderOrder) ?? defaults.folderOrder,
    };
  } catch {
    return defaults;
  }
}

function share(value: unknown, otherwise: number): number {
  return typeof value === 'number' && value >= 0 && value <= 100 ? value : otherwise;
}

function parseColors(saved: unknown): OwnColors {
  const known = Object(saved) as Record<string, unknown>;
  const read = (name: keyof OwnColors) => (isColor(known[name]) ? known[name] : null);
  return { main: read('main'), accent: read('accent'), folders: read('folders') };
}

function parseFrosts(saved: unknown): Frosts {
  const known = Object(saved) as Record<string, unknown>;
  const valid = glassParts.filter((part) => share(known[part], -1) >= 0);
  return Object.fromEntries(valid.map((part) => [part, known[part]]));
}

/** How frosted one part is, from 0 to 100. */
export function frostOf({ glass, frosts }: Pick<Preferences, 'glass' | 'frosts'>, part: GlassPart) {
  return frosts[part] ?? glass.frost;
}

function parseGlass(saved: unknown): GlassLook {
  if (typeof saved !== 'object' || saved === null) return defaultGlass;
  const known = saved as Record<string, unknown>;
  const read = (name: keyof GlassLook, most = 100) => {
    const value = known[name];
    const isValid = typeof value === 'number' && value >= 0 && value <= most;
    return isValid ? value : defaultGlass[name];
  };
  return {
    angle: read('angle', 360),
    light: read('light'),
    refraction: read('refraction'),
    depth: read('depth'),
    dispersion: read('dispersion'),
    frost: read('frost'),
    splay: read('splay'),
  };
}

/** Combines Sorty's settings with what Windows asks for. */
export function resolveAppearance(
  preferences: Pick<Preferences, 'theme' | 'transparency'>,
  system: { dark: boolean; reducedTransparency: boolean },
): Appearance {
  const systemTheme = system.dark ? 'dark' : 'light';
  return {
    theme: preferences.theme === 'system' ? systemTheme : preferences.theme,
    transparency: preferences.transparency && !system.reducedTransparency ? 'on' : 'off',
  };
}

export function getPreferences(): Preferences {
  return current;
}

export function setPreferences(change: Partial<Preferences>): void {
  current = forEdition({ ...current, ...change });
  remember(STORAGE_KEY, JSON.stringify(current));
  for (const listener of listeners) listener();
}

export function subscribeToPreferences(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePreferences(): Preferences {
  return useSyncExternalStore(subscribeToPreferences, getPreferences);
}

/** The chosen theme with the user's own colors in it. */
export function currentTheme(): ColorTheme {
  return personalize(findTheme(current.palette), current.colors);
}
