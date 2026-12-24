import { api } from '@/ipc/client';

declare global {
  interface Window {
    /** What the backend kept, put here before anything of the page runs. */
    __SORTY_MEMORY__?: Record<string, string>;
  }
}

/** All of them. The backend refuses others. */
const keys = ['sorty.appearance', 'sorty.habits', 'sorty.best-run'] as const;
type Key = (typeof keys)[number];

/** Newest value of each key that is being saved or waits for its turn. */
const waiting = new Map<Key, string>();

/** Saves one after the other, so an older value can never overwrite a newer one. */
async function save(key: Key, value: string): Promise<void> {
  const isBusy = waiting.has(key);
  waiting.set(key, value);
  if (isBusy) return;
  let saved: string | undefined;
  while (saved !== waiting.get(key)) {
    saved = waiting.get(key);
    // It is still in the web view, and the next change tries again.
    if (saved !== undefined) await api.remember(key, saved).catch(() => {});
  }
  waiting.delete(key);
}

/**
 * Keeps something for next time. The web view's own storage can be read at once, but
 * it is emptied without a word when its files are damaged. So the backend keeps
 * everything too, and what it has counts when Sorty starts.
 */
export function remember(key: Key, value: string): void {
  localStorage.setItem(key, value);
  void save(key, value);
}

export const recall = (key: Key): string | null => localStorage.getItem(key);

/** Puts back what the backend kept. Called once, before anything is read. */
export function restore(kept: Record<string, string> = window.__SORTY_MEMORY__ ?? {}): void {
  // The page can be loaded anew while Sorty runs. By then, its own storage is newer.
  if (sessionStorage.getItem('sorty.open') !== null) return;
  sessionStorage.setItem('sorty.open', 'yes');
  for (const key of keys) {
    const value = kept[key];
    const here = localStorage.getItem(key);
    if (value !== undefined) localStorage.setItem(key, value);
    // From a version that kept it only here.
    else if (here !== null) void save(key, here);
  }
}

restore();
