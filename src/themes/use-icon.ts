import { useSyncExternalStore } from 'react';
import { api } from '@/ipc/client';

// Shown in the title bar and chosen in Settings, so both share it.
let current = 'sorty';
const listeners = new Set<() => void>();

function show(icon: string): void {
  current = icon;
  for (const listener of listeners) listener();
}

export function loadIcon(): void {
  void api.getIcon().then(show, () => {});
}

export function chooseIcon(icon: string): void {
  show(icon);
  void api.setIcon(icon);
}

export function useIcon(): string {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}
