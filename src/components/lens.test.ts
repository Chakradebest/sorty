import { expect, it } from 'vitest';
import { edgeProfile, lensMap } from './lens';

const shape = { width: 120, height: 60, radius: 30, edge: 15 };
const at = (x: number, y: number) => {
  const index = (y * shape.width + x) * 4;
  return [...lensMap(shape).slice(index, index + 2)] as [number, number];
};

it('bends most near the rim and not at all in the middle', () => {
  const profile = edgeProfile();
  expect(Math.max(...profile)).toBe(1);
  expect(profile.indexOf(1)).toBeLessThan(profile.length / 3);
  expect(profile.at(-1)).toBeLessThan(0.05);
  expect(at(60, 30)).toEqual([128, 128]);
});

it('pulls the view inward from every side, evenly', () => {
  const [left] = at(2, 30);
  const [right] = at(117, 30);
  expect(left).toBeGreaterThan(140);
  expect(left - 128).toBeCloseTo(128 - right, -0.5);
  expect(at(60, 2)[1]).toBeGreaterThan(140);
  expect(at(60, 57)[1]).toBeLessThan(116);
});

it('leaves everything outside the rounded corners alone', () => {
  expect(at(0, 0)).toEqual([128, 128]);
});
