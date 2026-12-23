import { useSyncExternalStore } from 'react';

/** Windows narrower than this, in rem, show one thing at a time. */
const NARROW = 65;

const listeners = new Set<() => void>();
let narrow = false;

/**
 * Notes whether the window is narrow for the size of its text, for `narrow:` in class
 * names. A media query can't tell: it ignores the text size that a theme sets.
 */
export function measureWidth(): void {
  const root = document.documentElement;
  narrow = innerWidth <= NARROW * Number.parseFloat(getComputedStyle(root).fontSize);
  root.dataset.narrow = String(narrow);
  for (const listener of listeners) listener();
}

export function useNarrow(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => narrow,
  );
}
