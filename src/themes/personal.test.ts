import { expect, it } from 'vitest';
import { contrast, fromOklch, toOklch } from './color';
import { isColor, noOwnColors, parseColor, personalize } from './personal';
import { themes } from './themes';
import { colorsOf, meanings } from './tokens';

it('reads colors back as they were written', () => {
  for (const [lightness, chroma, hue] of [
    [0.6, 0.15, 30],
    [0.4, 0.1, 260],
    [0.8, 0.12, 145],
  ] as const) {
    const [l, c, h] = toOklch(fromOklch(lightness, chroma, hue));
    expect(l).toBeCloseTo(lightness, 1);
    expect(c).toBeCloseTo(chroma, 1);
    expect(Math.abs(h - hue)).toBeLessThan(3);
  }
  expect(isColor('#12ab9F')).toBe(true);
  expect(isColor('red')).toBe(false);
});

it('stays readable whatever someone picks, in every theme', () => {
  const picks = ['#ffffff', '#000000', '#ffff00', '#ff0000', '#00ff66', '#1a1aff', '#ff66cc'];
  for (const theme of themes) {
    for (const main of [null, ...picks]) {
      for (const accent of picks) {
        const own = personalize(theme, { main, accent, folders: null });
        for (const mode of theme.alwaysDark ? (['dark'] as const) : (['light', 'dark'] as const)) {
          const colors = colorsOf(own, mode);
          const at = `${theme.name}, ${main} and ${accent}, ${mode}`;
          for (const background of ['canvas', 'surface', 'raised']) {
            const behind = colors[background];
            if (!behind) throw new Error(`No ${background}`);
            for (const role of ['text', 'text-2', 'accent']) {
              const color = colors[role];
              if (!color) throw new Error(`No ${role}`);
              expect(contrast(color, behind), `${role} on ${background}: ${at}`).toBeGreaterThan(
                4.5,
              );
            }
            for (const meaning of meanings[mode]) {
              expect(contrast(meaning, behind), `${background}: ${at}`).toBeGreaterThan(4.4);
            }
          }
        }
      }
    }
  }
});

it('keeps the theme where nothing was chosen', () => {
  const [theme] = themes;
  if (!theme) throw new Error('No theme');
  expect(personalize(theme, noOwnColors)).toEqual(theme);
  expect(parseColor('#0a10ff')).toEqual([10, 16, 255]);
});
