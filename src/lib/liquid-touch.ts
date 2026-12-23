import { animate } from 'motion/react';
import { playGlass } from './glass-sounds';

/** How far a control follows the pointer that holds it, and the most it stretches. */
const FOLLOWS = 0.14;
const FARTHEST = 9;
const STRETCH = 0.012;

const springBack = { type: 'spring', stiffness: 420, damping: 13, mass: 0.7 } as const;

/** Gives way less and less, like something elastic. */
const soften = (distance: number) =>
  Math.sign(distance) * FARTHEST * (1 - Math.exp((-Math.abs(distance) * FOLLOWS) / FARTHEST));

/**
 * Makes everything marked `data-liquid` behave like a drop of glass: it swells when
 * pressed, lights up from the pointer, stretches after it, and springs back. One set
 * of listeners serves every control. The look is in global.css.
 */
export function startLiquidTouch(): void {
  let held: { element: HTMLElement; x: number; y: number } | null = null;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const isOn = () => document.documentElement.dataset.surface === 'glass' && !still.matches;

  const light = (element: HTMLElement, event: PointerEvent) => {
    const box = element.getBoundingClientRect();
    element.style.setProperty('--at-x', `${event.clientX - box.left}px`);
    element.style.setProperty('--at-y', `${event.clientY - box.top}px`);
  };

  const letGo = () => {
    if (!held) return;
    const { element } = held;
    held = null;
    element.dataset.held = 'false';
    const from = {
      x: Number(element.dataset.pullX ?? 0),
      y: Number(element.dataset.pullY ?? 0),
    };
    animate(1, 0, {
      ...springBack,
      onUpdate: (share) => {
        // Pressed again meanwhile: the new press decides.
        if (element.dataset.held !== 'true') pull(element, from.x * share, from.y * share, share);
      },
      onComplete: () => {
        if (element.dataset.held !== 'true') element.style.removeProperty('transform');
      },
    });
  };

  addEventListener(
    'pointerdown',
    (event) => {
      if (event.button !== 0 || !isOn()) return;
      const element = (event.target as Element | null)?.closest<HTMLElement>('[data-liquid]');
      if (!element || element.matches(':disabled')) return;
      held = { element, x: event.clientX, y: event.clientY };
      element.dataset.held = 'true';
      element.dataset.pullX = '0';
      element.dataset.pullY = '0';
      light(element, event);
      playGlass('press', 1 - event.clientY / innerHeight);
      animate(0, 1, {
        type: 'spring',
        stiffness: 700,
        damping: 26,
        onUpdate: (share) => {
          if (held?.element !== element) return;
          pull(element, Number(element.dataset.pullX), Number(element.dataset.pullY), share);
        },
      });
    },
    { capture: true, passive: true },
  );
  addEventListener(
    'pointermove',
    (event) => {
      if (!held) return;
      const { element, x, y } = held;
      light(element, event);
      const pullX = soften(event.clientX - x);
      const pullY = soften(event.clientY - y);
      element.dataset.pullX = String(pullX);
      element.dataset.pullY = String(pullY);
      pull(element, pullX, pullY, 1);
    },
    { capture: true, passive: true },
  );
  for (const type of ['pointerup', 'pointercancel', 'blur'] as const) {
    addEventListener(type, letGo, { capture: true, passive: true });
  }
}

/** Moves a control a little and stretches it in that direction. */
function pull(element: HTMLElement, x: number, y: number, pressed: number): void {
  // Small things swell more, so that all seem equally soft.
  const swell = 1 + pressed * Math.min(0.09, 5 / Math.max(element.offsetWidth, 40));
  const wide = swell + (Math.abs(x) - Math.abs(y)) * STRETCH;
  const tall = swell + (Math.abs(y) - Math.abs(x)) * STRETCH;
  element.style.transform = `translate(${x}px, ${y}px) scale(${wide}, ${tall})`;
}
