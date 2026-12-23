import { contrast, css, fromOklch, mix, type Rgb } from './color';
import { lookOf, type Theme } from './themes';

export type Mode = 'light' | 'dark';

/** Lightness of every role. The same in all themes, so they are equally readable. */
const steps = {
  light: {
    canvas: 0.955,
    surface: 0.99,
    raised: 0.998,
    text: 0.22,
    'text-2': 0.43,
    'text-3': 0.48,
    'control-line': 0.56,
    accent: 0.5,
    glass: 0.99,
  },
  dark: {
    canvas: 0.215,
    surface: 0.275,
    raised: 0.315,
    text: 0.965,
    'text-2': 0.79,
    'text-3': 0.715,
    'control-line': 0.62,
    accent: 0.78,
    glass: 0.2,
  },
} as const;

/** Keep, Later and Trash: the same in every theme. tokens.css defines them for the page. */
export const meanings: Record<Mode, readonly Rgb[]> = {
  light: [
    [23, 105, 57],
    [133, 86, 0],
    [180, 42, 36],
  ],
  dark: [
    [92, 203, 139],
    [226, 176, 74],
    [255, 138, 128],
  ],
};

/** For groups that ask for high contrast. */
const strong = {
  light: { text: 0.16, 'text-2': 0.34, 'text-3': 0.38, 'control-line': 0.5 },
  dark: { text: 0.985, 'text-2': 0.88, 'text-3': 0.84, 'control-line': 0.72 },
} as const;

/** Corners in pixels, as in tokens.css. */
const corners = { small: 4, control: 6, panel: 8, card: 12 } as const;

const grays = ['canvas', 'surface', 'raised', 'text', 'text-2', 'text-3', 'control-line'] as const;

/** A theme's own colors. Everything else comes from tokens.css. */
export function colorsOf(theme: Theme, mode: Mode): Record<string, Rgb> {
  const dark = mode === 'dark';
  const [grayHue, grayChroma] = theme.gray;
  const [hue, chroma] = theme.accent;
  const step = { ...steps[mode], ...(lookOf(theme).highContrast && strong[mode]) };
  const colors: Record<string, Rgb> = {};
  for (const role of grays) {
    const isSurface = role === 'canvas' || role === 'surface' || role === 'raised';
    const lightness = step[role] - (dark && isSurface ? (theme.deeper ?? 0) : 0);
    // Paper stays nearly white; dark surfaces and text carry more of the tint.
    const amount = !dark && role !== 'canvas' && isSurface ? 0.35 : 1;
    colors[role] = fromOklch(lightness, grayChroma * amount, grayHue);
  }
  const frame = theme.frame?.[mode];
  if (frame) colors.canvas = fromOklch(...frame);
  const accentLightness = theme.accentLightness?.[dark ? 1 : 0] ?? step.accent;
  const accent = fromOklch(accentLightness, chroma, hue);
  const ink = fromOklch(dark ? 0.965 : 0.22, grayChroma, grayHue);
  const onInk = fromOklch(dark ? 0.2 : 0.995, grayChroma * 0.5, grayHue);
  colors.accent = accent;
  colors['on-accent'] = readableOn(accent, theme);
  colors.primary = theme.inkButtons ? ink : accent;
  colors['on-primary'] = theme.inkButtons ? onInk : readableOn(accent, theme);
  // Toward the surface, and away from the button's own text.
  const hovered = theme.inkButtons ? 0.88 : 0.9;
  colors['primary-hover'] = mix(colors.primary, dark ? [255, 255, 255] : [0, 0, 0], hovered);
  if (theme.inkButtons) colors['primary-hover'] = mix(ink, onInk, hovered);
  colors['glass-tint'] = fromOklch(
    step.glass - (dark ? (theme.deeper ?? 0) / 2 : 0),
    grayChroma,
    grayHue,
  );
  return colors;
}

function readableOn(background: Rgb, theme: Theme): Rgb {
  const light = fromOklch(0.995, 0, 0);
  const dark = fromOklch(0.19, theme.gray[1], theme.gray[0]);
  return contrast(light, background) >= contrast(dark, background) ? light : dark;
}

/** The style sheet for a theme, in both modes: glass can need either. */
export function styleSheet(theme: Theme): string {
  const block = (mode: Mode) => {
    const colors = colorsOf(theme, mode);
    const { accent, canvas, 'glass-tint': glass } = colors;
    const lines = Object.entries(colors).map(([role, color]) => `--${role}: ${css(color)};`);
    if (accent) lines.push(`--selected: ${css(accent, mode === 'dark' ? 0.2 : 0.13)};`);
    // Over Mica, so the wallpaper still shows through the window's frame.
    if (canvas) lines.push(`--chrome: ${css(canvas, 0.72)};`);
    if (glass) lines.push(`--glass-tint: ${glass.map(Math.round).join(' ')};`);
    return lines.join('');
  };
  return `:root{${shapeOf(theme)}}:root,[data-theme="light"]{${block('light')}}[data-theme="dark"]{${block('dark')}${theme.alwaysDark ? '--ambient-photo: 0.1;' : ''}}`;
}

function shapeOf(theme: Theme): string {
  const look = lookOf(theme);
  const lines = Object.entries(corners).map(
    ([name, radius]) => `--radius-${name}: ${Math.round(radius * look.corners)}px;`,
  );
  // Everything is sized in rem. A percentage keeps Windows' own text scaling.
  lines.push(`font-size: ${look.size * 100}%;`);
  if (look.titles) {
    lines.push(`--font-display: "${look.titles}", "Segoe UI Variable Display", sans-serif;`);
  }
  if (theme.alwaysDark) lines.push('--ambient-wash: 0;');
  if (look.dots) {
    lines.push('--progress-mask: radial-gradient(circle, #000 1.5px, #0000 2px) 0 0 / 6px 4px;');
  }
  return lines.join('');
}
