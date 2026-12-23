import { useEffect, useState } from 'react';
import { paneFrost } from '@/components/glass';
import { api } from '@/ipc/client';
import type { LiveGlassPane } from '@/ipc/generated/LiveGlassPane';
import { frostOf, usePreferences } from '@/lib/preferences';
import { DEPTH, DesktopGlass, DISPERSION, FROST, REACH } from './desktop-glass';

/** Their curved edge and how far it bends, in pixels at full strength. */
const PANE_EDGE = 26;
const PANE_REACH = 34;
/** Milliseconds between looks at where the panes are. */
const LOOKS = 100;

/** The large panes, which lie on the window like smaller sheets of glass. */
function findPanes(depth: number, refraction: number): LiveGlassPane[] {
  const panes = document.querySelectorAll<HTMLElement>('.liquid[data-panel="true"]');
  return [...panes].map((pane) => {
    const { left, top, right, bottom } = pane.getBoundingClientRect();
    const px = (value: number) => Math.round(value * devicePixelRatio);
    const frost = Number(pane.style.getPropertyValue('--frost'));
    return {
      area: [px(left), px(top), px(right), px(bottom)],
      radius: px(
        Math.min(Number.parseFloat(getComputedStyle(pane).borderTopLeftRadius), (bottom - top) / 2),
      ),
      frost: px(paneFrost(frost)),
      edge: px(Math.max(depth * PANE_EDGE, 1)),
      reach: px(refraction * PANE_REACH),
    };
  });
}

/**
 * What is really behind the window, bent by it. Rust draws it beneath the page, so
 * there is nothing to render here, unless Windows doesn't allow it: then the wallpaper
 * takes its place.
 */
export function LiveGlass() {
  const preferences = usePreferences();
  const { refraction, depth, dispersion, splay } = preferences.glass;
  const frost = frostOf(preferences, 'window');
  const [works, setWorks] = useState(true);
  const [ratio, setRatio] = useState(devicePixelRatio);

  useEffect(() => {
    const update = () => setRatio(devicePixelRatio);
    addEventListener('resize', update);
    return () => removeEventListener('resize', update);
  }, []);
  useEffect(() => {
    const look = {
      frost: (frost / 100) * FROST * ratio,
      reach: (refraction / 100) * REACH * ratio,
      edge: Math.max((depth / 100) * DEPTH, 2) * ratio,
      split: (dispersion / 100) * DISPERSION,
      splay: splay / 100,
    };
    let last = '';
    const show = () => {
      const panes = findPanes(depth / 100, refraction / 100);
      const next = JSON.stringify(panes);
      if (next === last) return;
      last = next;
      void api.setLiveGlass({ ...look, panes }).then(setWorks, () => setWorks(false));
    };
    show();
    const timer = setInterval(show, LOOKS);
    return () => clearInterval(timer);
  }, [frost, refraction, depth, dispersion, splay, ratio]);

  return works ? null : <DesktopGlass />;
}
