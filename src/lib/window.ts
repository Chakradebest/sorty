import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useEffect, useState } from 'react';

/** The native window, or null when the interface runs in a browser or a test. */
export const appWindow = isTauri() ? getCurrentWindow() : null;

export function useMaximized(): boolean {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!appWindow) return;
    const update = () => void appWindow?.isMaximized().then(setMaximized);
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  return maximized;
}

export interface MaximizeButtonState {
  readonly hovered: boolean;
  readonly pressed: boolean;
}

/**
 * Windows takes the pointer over the maximize button so it can offer Snap
 * Layouts. The backend sends the hover and press states back.
 */
export function useMaximizeButtonState(): MaximizeButtonState {
  const [state, setState] = useState<MaximizeButtonState>({ hovered: false, pressed: false });

  useEffect(() => {
    if (!appWindow) return;
    const listening = appWindow.listen<MaximizeButtonState>('maximize-button', (event) =>
      setState(event.payload),
    );
    return () => void listening.then((stop) => stop());
  }, []);

  return state;
}

export function useWindowFocused(): boolean {
  const [focused, setFocused] = useState(() => document.hasFocus());

  useEffect(() => {
    const focus = () => setFocused(true);
    const blur = () => setFocused(false);
    window.addEventListener('focus', focus);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('focus', focus);
      window.removeEventListener('blur', blur);
    };
  }, []);

  return focused;
}
