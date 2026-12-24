import { useSyncExternalStore } from 'react';
import { recall, remember } from '@/lib/memory';

/** Decisions made without a long pause in between. */
export interface Run {
  readonly length: number;
  /** Longest run on this PC. */
  readonly best: number;
  /** Longest run since Sorty was opened. */
  readonly longest: number;
}

/** Long enough to look at a photo properly; a run is no reason to hurry. */
const PAUSE = 8000;
const STORAGE_KEY = 'sorty.best-run';

const saved = Number(recall(STORAGE_KEY));
let current: Run = { length: 0, best: Number.isSafeInteger(saved) ? saved : 0, longest: 0 };
let ending: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function update(next: Run): void {
  current = next;
  for (const listener of listeners) listener();
}

/** Every decision counts the same, so there is nothing to gain from trashing. */
export function extendRun(): Run {
  clearTimeout(ending);
  ending = setTimeout(endRun, PAUSE);
  const length = current.length + 1;
  const best = Math.max(current.best, length);
  if (best > current.best) remember(STORAGE_KEY, String(best));
  update({ length, best, longest: Math.max(current.longest, length) });
  return current;
}

/** Undoing takes one decision back and is never punished by ending the run. */
export function shortenRun(): void {
  update({ ...current, length: Math.max(current.length - 1, 0) });
}

export function endRun(): void {
  clearTimeout(ending);
  update({ ...current, length: 0 });
}

export function getRun(): Run {
  return current;
}

export function useRun(): Run {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, getRun);
}
