import { useSyncExternalStore } from 'react';
import { subscribeToPreferences } from './preferences';

const reduced = '(prefers-reduced-transparency: reduce)';

/** True while everything is liquid glass; lib/appearance.ts decides. */
export function useGlass(): boolean {
  return useSyncExternalStore(
    (listener) => {
      const stop = subscribeToPreferences(listener);
      const media = matchMedia(reduced);
      media.addEventListener('change', listener);
      return () => {
        stop();
        media.removeEventListener('change', listener);
      };
    },
    () => document.documentElement.dataset.surface === 'glass',
  );
}
