import { useEffect, useRef } from 'react';

export interface ShortcutHandlers {
  keep: () => void;
  later: () => void;
  skip: () => void;
  trash: () => void;
  move: () => void;
  rename: () => void;
  undo: () => void;
  redo: () => void;
  details: () => void;
  help: () => void;
  /** Moves to the folder with that number, from 1. Returns false if there is none. */
  pocket: (number: number) => boolean;
  /** Moves to where files like this usually go. Returns false without a suggestion. */
  suggested: () => boolean;
  /** Returns false if there is nothing to play. */
  play: () => boolean;
}

const plain: Readonly<Record<string, Exclude<keyof ShortcutHandlers, 'pocket'>>> = {
  ArrowRight: 'keep',
  k: 'keep',
  ArrowLeft: 'later',
  l: 'later',
  ArrowUp: 'skip',
  s: 'skip',
  Delete: 'trash',
  m: 'move',
  F2: 'rename',
  i: 'details',
  '?': 'help',
  ' ': 'play',
  Enter: 'suggested',
};
/** Number keys are pockets; the rest are single actions. */
type Shortcut = Exclude<keyof ShortcutHandlers, 'pocket'> | number;

const withControl: Readonly<Record<string, Exclude<keyof ShortcutHandlers, 'pocket'>>> = {
  z: 'undo',
  y: 'redo',
};

/** Finds the action for a key press, or null if the key belongs to something else. */
export function readShortcut(event: KeyboardEvent): Shortcut | null {
  // Holding a key must never go through file after file.
  if (event.defaultPrevented || event.repeat || event.altKey || event.metaKey) return null;
  const target = event.target instanceof Element ? event.target : null;
  if (
    target?.closest(
      'input, textarea, [role=dialog], [role=alertdialog], [role=menu], [role=listbox]',
    )
  ) {
    return null;
  }
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (event.ctrlKey) {
    if (event.shiftKey) return key === 'z' ? 'redo' : null;
    return withControl[key] ?? null;
  }
  // A focused player or document scrolls and seeks with these.
  if (target?.closest('[data-own-input]') && (key.startsWith('Arrow') || key === ' ')) return null;
  // Space presses the focused button, as everywhere in Windows.
  if ((key === ' ' || key === 'Enter') && target?.closest('button')) return null;
  if (/^[1-9]$/.test(key)) return Number(key);
  return plain[key] ?? null;
}

export function useShortcuts(handlers: ShortcutHandlers, enabled: boolean): void {
  const latest = useRef(handlers);
  latest.current = handlers;

  useEffect(() => {
    if (!enabled) return;
    const listen = (event: KeyboardEvent) => {
      const action = readShortcut(event);
      if (action === null) return;
      const { current } = latest;
      const result = typeof action === 'number' ? current.pocket(action) : current[action]();
      if (result !== false) event.preventDefault();
    };
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, [enabled]);
}
