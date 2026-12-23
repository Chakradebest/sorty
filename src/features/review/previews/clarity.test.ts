import { expect, it } from 'vitest';
import { contrast, mix } from '@/themes/color';
import { themes } from '@/themes/themes';
import { colorsOf } from '@/themes/tokens';
import { DROPLET, extentOf, FULL_TINT, tintFor } from './clarity';

const calm = { light: { darkest: 190, brightest: 255 }, dark: { darkest: 0, brightest: 60 } };

it.each(themes.map((theme) => [theme.name, theme] as const))('keeps %s readable', (_, theme) => {
  for (const tone of ['light', 'dark'] as const) {
    const colors = colorsOf(theme, tone);
    const { text, 'glass-tint': tint } = colors;
    if (!text || !tint) throw new Error('A color is missing');
    for (const extent of [calm[tone], { darkest: 70, brightest: 190 }]) {
      const opacity = tintFor(theme, tone, extent);
      // The full tint is safe over anything; themes.test.ts checks that.
      if (opacity === FULL_TINT[tone]) continue;
      for (const gray of [extent.darkest, extent.brightest]) {
        const glass = mix(tint, [gray, gray, gray], opacity);
        expect(contrast(text, glass)).toBeGreaterThanOrEqual(4.5);
        const droplet = mix([255, 255, 255], glass, DROPLET[tone]);
        expect(contrast(text, droplet)).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(tintFor(theme, tone, calm[tone])).toBeLessThan(0.5);
    expect(tintFor(theme, tone, { darkest: 0, brightest: 255 })).toBeGreaterThan(0.6);
  }
});

it('finds the darkest and brightest parts but not a stray pixel', () => {
  const pixels = new Uint8ClampedArray(4000).fill(100);
  pixels.fill(255, 0, 4);
  expect(extentOf(pixels)).toEqual({ darkest: 90, brightest: 110 });
  pixels.fill(255, 0, 400);
  expect(extentOf(pixels).brightest).toBe(255);
});
