import type { Clarity } from '@/lib/preferences';
import { contrast, mix, type Rgb } from '@/themes/color';
import type { Theme } from '@/themes/themes';
import { colorsOf, type Mode, meanings } from '@/themes/tokens';

/** Tint of glass when nothing is known about what lies beneath; as in tokens.css. */
export const FULL_TINT = { light: 0.74, dark: 0.72 } as const;
/** Opacity of the droplet's white; as in tokens.css. */
export const DROPLET = { light: 0.5, dark: 0.12 } as const;
/** Below this, detail beneath distracts from the labels even if they are readable. */
const LEAST = { clear: 0.16, balanced: 0.34, tinted: 1 } as const;
const STEP = 0.02;

/** Darkest and brightest gray, 0 to 255. */
export interface Extent {
  readonly darkest: number;
  readonly brightest: number;
}

/** The least tint that keeps labels at 4.5:1 and icons at 3:1 over all of an area. */
export function tintFor(
  theme: Theme,
  tone: Mode,
  { darkest, brightest }: Extent,
  clarity: Clarity = 'balanced',
): number {
  const { text, 'glass-tint': tint } = colorsOf(theme, tone);
  const full = FULL_TINT[tone];
  if (!text || !tint) return full;
  const extremes = [darkest, brightest].map((gray): Rgb => [gray, gray, gray]);
  const isReadable = (opacity: number) =>
    extremes.every((behind) => {
      const glass = mix(tint, behind, opacity);
      // The droplet under the pointer brightens the glass, which light text has to survive.
      const droplet = mix([255, 255, 255], glass, DROPLET[tone]);
      return (
        contrast(text, glass) >= 4.5 &&
        contrast(text, droplet) >= 4.5 &&
        meanings[tone].every((color) => contrast(color, glass) >= 3)
      );
    });
  for (let opacity: number = LEAST[clarity]; opacity < full; opacity += STEP) {
    if (isReadable(opacity)) return Math.round(opacity * 100) / 100;
  }
  return full;
}

/** Leaves out single stray pixels, then allows for what bending and saturation change. */
const STRAY = 0.002;
const MARGIN = 10;

export function extentOf(pixels: Uint8ClampedArray): Extent {
  const counts = new Uint32Array(256);
  for (let i = 0; i < pixels.length; i += 4) {
    const gray =
      0.2126 * (pixels[i] ?? 0) + 0.7152 * (pixels[i + 1] ?? 0) + 0.0722 * (pixels[i + 2] ?? 0);
    const at = Math.round(gray);
    counts[at] = (counts[at] ?? 0) + 1;
  }
  const allowed = (pixels.length / 4) * STRAY;
  const firstBeyond = (order: (i: number) => number) => {
    let passed = 0;
    for (let i = 0; i < 256; i++) {
      passed += counts[order(i)] ?? 0;
      if (passed > allowed) return order(i);
    }
    return order(255);
  };
  return {
    darkest: Math.max(0, firstBeyond((i) => i) - MARGIN),
    brightest: Math.min(255, firstBeyond((i) => 255 - i) + MARGIN),
  };
}

/** A pane needs less shadow to stand out from something plain than from something busy. */
export function shadeFor({ darkest, brightest }: Extent): number {
  return Math.min(1.2, 0.4 + (brightest - darkest) / 255);
}
