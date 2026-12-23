import { contrast, fromOklch, type Rgb, toOklch } from './color';
import type { Theme } from './themes';

/** Colors someone chose over those of their theme, as `#rrggbb`. Null keeps the theme's. */
export interface OwnColors {
  readonly main: string | null;
  readonly accent: string | null;
  readonly folders: string | null;
}

/** Colors that go with any theme. */
export const swatches: readonly { color: string; name: string }[] = [
  { color: '#e5484d', name: 'Red' },
  { color: '#f2762e', name: 'Orange' },
  { color: '#e5a50a', name: 'Yellow' },
  { color: '#2f9e5b', name: 'Green' },
  { color: '#0f9b9b', name: 'Teal' },
  { color: '#2f7fe0', name: 'Blue' },
  { color: '#7c5ce0', name: 'Violet' },
  { color: '#d6489a', name: 'Pink' },
  { color: '#8a6d5a', name: 'Brown' },
];

/** Where the picker for any color starts. */
export const suggestedColor = '#2f7fe0';

export const noOwnColors: OwnColors = { main: null, accent: null, folders: null };

export const isColor = (text: unknown): text is string =>
  typeof text === 'string' && /^#[0-9a-f]{6}$/i.test(text);

export function parseColor(hex: string): Rgb {
  const channel = (at: number) => Number.parseInt(hex.slice(at, at + 2), 16);
  return [channel(1), channel(3), channel(5)];
}

/** Lightness of the window around the content, light enough or dark enough for its text. */
const FRAME = { light: 0.915, dark: 0.21 } as const;
const MOST_FRAME = { light: 0.085, dark: 0.05 } as const;

/**
 * A theme with someone's own colors in it. Hue and strength are theirs; how light or
 * dark a color is gives way where text would otherwise be hard to read.
 */
export function personalize(theme: Theme, own: OwnColors): Theme {
  let result = theme;
  if (own.main) {
    const [, chroma, hue] = toOklch(parseColor(own.main));
    result = {
      ...result,
      gray: [hue, Math.min(chroma * 0.12, 0.016)],
      // A black theme stays black, and only its grays take the color.
      ...(!theme.alwaysDark && {
        frame: {
          light: [FRAME.light, Math.min(chroma * 0.55, MOST_FRAME.light), hue],
          dark: [FRAME.dark, Math.min(chroma * 0.32, MOST_FRAME.dark), hue],
        },
      }),
    };
  }
  if (own.accent) {
    const [lightness, chroma, hue] = toOklch(parseColor(own.accent));
    result = {
      ...result,
      accent: [hue, chroma],
      accentLightness: [
        readable(lightness, chroma, hue, result, 'light'),
        readable(lightness, chroma, hue, result, 'dark'),
      ],
    };
  }
  return result;
}

/** The nearest lightness that can be read as text on everything behind it. */
function readable(
  lightness: number,
  chroma: number,
  hue: number,
  { frame, deeper = 0 }: Theme,
  mode: 'light' | 'dark',
): number {
  const isDark = mode === 'dark';
  const own = frame?.[mode];
  const canvas = own ? fromOklch(...own) : fromOklch(isDark ? 0.215 - deeper : 0.955, 0, 0);
  const raised = fromOklch(isDark ? 0.315 - deeper : 0.998, 0, 0);
  let now = isDark ? Math.max(lightness, 0.6) : Math.min(lightness, 0.62);
  const fits = () => {
    const color = fromOklch(now, chroma, hue);
    // A little more than needed, because the real backgrounds are tinted.
    return contrast(color, canvas) >= 4.65 && contrast(color, raised) >= 4.65;
  };
  while (!fits() && now > 0.2 && now < 0.97) now += isDark ? 0.01 : -0.01;
  return now;
}
