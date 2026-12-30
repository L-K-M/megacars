import { expect, it } from 'vitest';
import { DEFAULT_TUNING } from '../config/tuning.ts';
import { getTrack } from '../track/builder.ts';
import { GREEN_VALLEY } from '../track/defs/greenValley.ts';
import { Btn, neutralInput } from './input.ts';
import { stepWorld } from './step.ts';
import { createWorld, respawnCar, standings } from './world.ts';

it('keeps completed laps in the standings after a manual reset', () => {
  const track = getTrack(GREEN_VALLEY);
  const world = createWorld(track, 2, 1, { laps: 3 });
  const [leader, trailer] = world.cars;
  // The leader is a lap ahead but a little behind the other car on the road.
  respawnCar(leader, track, 40);
  respawnCar(trailer, track, 60);
  leader.lap = 2;
  trailer.lap = 1;
  leader.nextCp = trailer.nextCp = 1;
  leader.raceDist = track.length + leader.trackS;
  trailer.raceDist = trailer.trackS;
  expect(standings(world)).toEqual([0, 1]);

  stepWorld(world, track, [{ ...neutralInput(), buttons: Btn.Reset }], [DEFAULT_TUNING]);

  expect(leader.lap).toBe(2);
  expect(leader.nextCp).toBe(1);
  expect(leader.raceDist).toBeCloseTo(track.length + leader.trackS);
  expect(leader.place).toBe(1);
  expect(standings(world)).toEqual([0, 1]);
});
