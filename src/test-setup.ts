/** jsdom has no layout, so it lacks what depends on one. */
class NoResize implements ResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

if (typeof window !== 'undefined') {
  // The words differ between systems; the tests expect those of Windows.
  Object.defineProperty(navigator, 'userAgent', { value: 'Windows' });
  window.ResizeObserver ??= NoResize;
  // Without reduced motion, effects would call animations that jsdom doesn't have.
  window.matchMedia ??= (media) =>
    Object.assign(new EventTarget(), {
      matches: media.includes('prefers-reduced-motion: reduce'),
      media,
    }) as MediaQueryList;
}
