/** A spring worked out in advance, so a whole movement can be handed over at once. */
export interface Travel {
  readonly from: number;
  readonly to: number;
  /** At the start, in pixels per second. */
  readonly velocity: number;
}

const STIFFNESS = 260;
const DAMPING = 25;
const slows = DAMPING / 2;
const swings = Math.sqrt(STIFFNESS - slows ** 2);

/** Place and velocity after some seconds. */
export function travelAt({ from, to, velocity }: Travel, seconds: number) {
  const away = from - to;
  const turn = (velocity + slows * away) / swings;
  const fades = Math.exp(-slows * seconds);
  const [cos, sin] = [Math.cos(swings * seconds), Math.sin(swings * seconds)];
  const place = fades * (away * cos + turn * sin);
  return {
    place: to + place,
    velocity: fades * swings * (turn * cos - away * sin) - slows * place,
  };
}

/** Seconds until it can no longer be seen moving. */
export function travelTime(travel: Travel): number {
  const reach = Math.abs(travel.from - travel.to) + Math.abs(travel.velocity) / swings;
  return Math.min(Math.max(Math.log(Math.max(reach, 1) / 0.25) / slows, 0.18), 1);
}
