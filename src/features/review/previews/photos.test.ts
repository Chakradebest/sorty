import { expect, it } from 'vitest';
import type { ReviewFile } from '@/ipc/generated/ReviewFile';
import { fitScale, isPhoto } from './photos';

const room = { width: 1600, height: 1000 };

it('reduces photos to the window, by whichever side is too long', () => {
  expect(fitScale({ width: 6400, height: 1000 }, room)).toBe(0.25);
  expect(fitScale({ width: 1600, height: 4000 }, room)).toBe(0.25);
});

it('never enlarges', () => {
  expect(fitScale({ width: 100, height: 100 }, room)).toBe(1);
});

it('leaves formats that may move or scale to the browser', () => {
  const named = (name: string) => isPhoto({ name, kind: 'image' } as ReviewFile);
  expect(['a.JPG', 'a.jpeg', 'a.png', 'a.bmp'].map(named)).toEqual([true, true, true, true]);
  expect(['a.gif', 'a.webp', 'a.avif', 'a.svg', 'a.ico'].some(named)).toBe(false);
});
