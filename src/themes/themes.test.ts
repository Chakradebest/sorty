import { describe, expect, it } from 'vitest';
import { contrast, fromOklch, mix, type Rgb } from './color';
import { lookOf, themes } from './themes';
import { colorsOf, meanings } from './tokens';

it('converts colors correctly', () => {
  expect(fromOklch(1, 0, 0)).toEqual([255, 255, 255]);
  // Reference values for pure sRGB red and blue.
  expect(fromOklch(0.62796, 0.25768, 29.234)).toEqual([255, 0, 0]);
  expect(fromOklch(0.45201, 0.31321, 264.052)).toEqual([0, 0, 255]);
});

it('offers distinct themes', () => {
  expect(themes).toHaveLength(25);
  expect(new Set(themes.map(({ id }) => id)).size).toBe(25);
});

describe.each(themes.map((theme) => [theme.name, theme] as const))('%s', (_, theme) => {
  it.each(['light', 'dark'] as const)('is readable in %s mode', (mode) => {
    const colors = colorsOf(theme, mode);
    const get = (role: string): Rgb => {
      const color = colors[role];
      if (!color) throw new Error(`No ${role}`);
      return color;
    };
    for (const background of ['canvas', 'surface', 'raised']) {
      for (const role of ['text', 'text-2', 'text-3', 'accent']) {
        const ratio = contrast(get(role), get(background));
        expect(ratio, `${role} on ${background}`).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(get('control-line'), get(background))).toBeGreaterThanOrEqual(3);
      for (const meaning of meanings[mode]) {
        const ratio = contrast(meaning, get(background));
        expect(ratio, `${meaning} on ${background}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    if (lookOf(theme).highContrast) {
      for (const role of ['text', 'text-2', 'text-3', 'accent']) {
        const ratio = contrast(get(role), get('canvas'));
        expect(ratio, `${role} at high contrast`).toBeGreaterThanOrEqual(7);
      }
    }
    expect(contrast(get('on-accent'), get('accent'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(get('on-primary'), get('primary'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(get('on-primary'), get('primary-hover'))).toBeGreaterThanOrEqual(4.5);
    // Glass, over the brightest and darkest things there are.
    const [clear, frosted] = mode === 'dark' ? [0.72, 0.82] : [0.74, 0.84];
    for (const behind of [[0, 0, 0] as const, [255, 255, 255] as const]) {
      const clearGlass = mix(get('glass-tint'), behind, clear);
      expect(contrast(get('text'), clearGlass)).toBeGreaterThanOrEqual(4.5);
      const droplet = mix([255, 255, 255], clearGlass, mode === 'dark' ? 0.12 : 0.5);
      expect(contrast(get('text'), droplet)).toBeGreaterThanOrEqual(4.5);
      for (const meaning of meanings[mode]) {
        expect(contrast(meaning, clearGlass), `${meaning} on glass`).toBeGreaterThanOrEqual(3);
      }
      const frostedGlass = mix(get('glass-tint'), behind, frosted);
      expect(contrast(get('text-2'), frostedGlass)).toBeGreaterThanOrEqual(4.5);
    }
    // With glass everywhere, the photo's colors reach behind the content.
    for (const photo of [[0, 0, 0] as const, [255, 255, 255] as const]) {
      const content = mix(
        get('surface'),
        mix(photo, get('canvas'), mode === 'dark' ? 0.22 : 0.35),
        0.72,
      );
      for (const role of ['text', 'text-2', 'text-3']) {
        const ratio = contrast(get(role), content);
        expect(ratio, `${role} over a photo's colors`).toBeGreaterThanOrEqual(4.5);
      }
      // Panes over that, such as the sidebar.
      const pane = mix(get('glass-tint'), content, mode === 'dark' ? 0.35 : 0.3);
      expect(contrast(get('text-2'), pane)).toBeGreaterThanOrEqual(4.5);
    }
    // The window's frame lets some wallpaper through; Mica keeps that near the theme's own tone.
    const mica: Rgb = mode === 'dark' ? [32, 32, 32] : [243, 243, 243];
    expect(contrast(get('text-2'), mix(get('canvas'), mica, 0.72))).toBeGreaterThanOrEqual(4.5);
  });
});
