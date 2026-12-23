export type SwipeAction = 'keep' | 'later' | 'skip';

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Share of the card's width, or of its height for Skip. */
const DISTANCE = 0.28;
const DISTANCE_UP = 0.22;
/** Pixels per second. A flick this fast counts even over a short distance. */
const FLICK = 600;
/** Below this, a movement is a click that wobbled. */
const NOTICEABLE = 24;

export interface Swipe {
  readonly action: SwipeAction;
  /** Releasing now would do it. */
  readonly commits: boolean;
}

export function readSwipe(
  offset: Point,
  velocity: Point,
  size: { width: number; height: number },
): Swipe | null {
  const sideways = Math.abs(offset.x) >= Math.abs(offset.y);
  const distance = sideways ? Math.abs(offset.x) : -offset.y;
  if (distance < NOTICEABLE) return null;
  const direction = Math.sign(offset.x);
  const speed = sideways ? velocity.x * direction : -velocity.y;
  const needed = sideways ? size.width * DISTANCE : size.height * DISTANCE_UP;
  return {
    action: sideways ? (direction > 0 ? 'keep' : 'later') : 'skip',
    // Pulling back at the end cancels, however far the card has gone.
    commits: speed > -FLICK && (distance >= needed || speed >= FLICK),
  };
}
