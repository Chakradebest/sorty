import { useEffect, useSyncExternalStore } from 'react';
import { api } from '@/ipc/client';
import { usePreferences } from '@/lib/preferences';
import { isWindows } from '@/lib/system';
import { useGlass } from '@/lib/use-glass';
import { DesktopGlass } from './desktop-glass';
import { LiveGlass } from './live-glass';

/** Tiny pictures of what is on screen, stretched behind the whole window. */
let shown: readonly { id: number; url: string }[] = [];
let lastId = 0;
const listeners = new Set<() => void>();

function update(next: typeof shown): void {
  shown = next;
  for (const listener of listeners) listener();
}

/**
 * Lets the current photo's colors reach the edges of the window, so the glass above
 * has something to bend. Null goes back to the theme's own colors.
 */
export function setAmbient(picture: HTMLCanvasElement | null): void {
  if (document.documentElement.dataset.surface !== 'glass') return;
  if (!picture) {
    if (shown.length > 0) update([]);
    return;
  }
  lastId += 1;
  // The previous one stays beneath while the new one fades in.
  update([...shown.slice(-1), { id: lastId, url: picture.toDataURL() }]);
}

export function Ambient() {
  const layers = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => shown,
  );
  const { backdrop } = usePreferences();
  const isGlass = useGlass();
  const isLive = isGlass && isWindows && backdrop === 'live';
  // Also right at the start, in case the page was loaded anew while it was on.
  useEffect(() => {
    if (isWindows && !isLive) void api.setLiveGlass(null);
  }, [isLive]);
  return (
    <div aria-hidden className="ambient">
      {isGlass && isWindows && backdrop === 'wallpaper' && <DesktopGlass />}
      {isLive && <LiveGlass />}
      {layers.map(({ id, url }) => (
        <img key={id} src={url} alt="" />
      ))}
    </div>
  );
}
