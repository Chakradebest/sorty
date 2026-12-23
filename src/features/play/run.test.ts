import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { endRun, extendRun, getRun, shortenRun } from './run';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  endRun();
  vi.useRealTimers();
});

it('counts decisions until a long pause, and remembers the best', () => {
  extendRun();
  vi.advanceTimersByTime(7000);
  expect(extendRun().length).toBe(2);
  vi.advanceTimersByTime(7000);
  expect(extendRun().length).toBe(3);
  vi.advanceTimersByTime(8001);
  expect(getRun()).toEqual({ length: 0, best: 3, longest: 3 });
  expect(localStorage.getItem('sorty.best-run')).toBe('3');
});

it('takes one back for an undo instead of ending the run', () => {
  extendRun();
  extendRun();
  shortenRun();
  expect(getRun().length).toBe(1);
  shortenRun();
  shortenRun();
  expect(getRun().length).toBe(0);
});
