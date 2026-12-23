import { expect, it } from 'vitest';
import { tonesOf } from './tone';

it('judges the top and bottom separately', () => {
  const [width, height] = [4, 10];
  const pixels = new Uint8ClampedArray(width * height * 4).fill(255);
  pixels.fill(20, 0, pixels.length / 2);
  expect(tonesOf(pixels, width, height)).toEqual({ top: 'dark', bottom: 'light' });
});
