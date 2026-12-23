import { expect, it } from 'vitest';
import { travelAt, travelTime } from './spring';

const travel = { from: 100, to: 400, velocity: 250 };

it('starts as it was moving and ends at its goal', () => {
  expect(travelAt(travel, 0).place).toBeCloseTo(100);
  expect(travelAt(travel, 0).velocity).toBeCloseTo(250);
  expect(travelAt(travel, travelTime(travel)).place).toBeCloseTo(400, 0);
});

it('knows its own velocity', () => {
  const [before, after] = [travelAt(travel, 0.1999), travelAt(travel, 0.2001)];
  expect((after.place - before.place) / 0.0002).toBeCloseTo(travelAt(travel, 0.2).velocity, 0);
});
