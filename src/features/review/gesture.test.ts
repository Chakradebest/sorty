import { describe, expect, it } from 'vitest';
import { readSwipe } from './gesture';

const size = { width: 1000, height: 600 };
const still = { x: 0, y: 0 };

describe('readSwipe', () => {
  it.each([
    ['right', { x: 300, y: 20 }, 'keep'],
    ['left', { x: -300, y: -20 }, 'later'],
    ['up', { x: 30, y: -150 }, 'skip'],
  ] as const)('a long drag %s commits', (_, offset, action) => {
    expect(readSwipe(offset, still, size)).toEqual({ action, commits: true });
  });

  it('a short drag shows what it would do, without doing it', () => {
    expect(readSwipe({ x: 100, y: 0 }, still, size)).toEqual({ action: 'keep', commits: false });
  });

  it('a quick flick is enough', () => {
    expect(readSwipe({ x: -60, y: 0 }, { x: -900, y: 0 }, size)?.commits).toBe(true);
    expect(readSwipe({ x: 0, y: -60 }, { x: 0, y: -900 }, size)?.commits).toBe(true);
  });

  it('pulling back cancels, even from far out', () => {
    expect(readSwipe({ x: 500, y: 0 }, { x: -900, y: 0 }, size)?.commits).toBe(false);
  });

  it('down and tiny movements mean nothing', () => {
    expect(readSwipe({ x: 10, y: 300 }, { x: 0, y: 2000 }, size)).toBeNull();
    expect(readSwipe({ x: 10, y: 5 }, { x: 5000, y: 0 }, size)).toBeNull();
  });
});
