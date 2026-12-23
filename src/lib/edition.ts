/**
 * Sorty Light is the same app without the show: solid surfaces, no effects, and
 * Windows' own picture of a PDF instead of a reader. `vite build --mode light`
 * makes this a constant, so what only the full version uses isn't even included.
 */
export const isLight = import.meta.env.MODE === 'light';
