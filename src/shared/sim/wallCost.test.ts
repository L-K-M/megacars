// Over-fast corner entry and wall grinding must cost pace, progressively and
// recoverably, so that lifting or braking for a tight corner and getting off
// the barrier pays. Scripted inputs through the real world step, so every
// number here comes from the physics every racer drives with.

import { describe, expect, it } from 'vitest';
import { DT } from '../config/constants.ts';
import { DEFAULT_TUNING } from '../config/tuning.ts';
import { DEG, headingOf, wrapAngle } from '../math/angle.ts';
import { AiMode } from '../ai/driver.ts';
import { runSegment } from '../ai/benchmark.ts';
import { buildTrack, sampleIndexAt } from '../track/builder.ts';
import { BENCH_TIGHT } from '../track/defs/bench.ts';
import type { Track } from '../track/types.ts';
import { createCar, type CarState } from './car.ts';
import { collideCarWithWalls, WALL_COST } from './collision.ts';
import { Ev, makeEventBuffer } from './events.ts';
import { neutralInput, type CarInput } from './input.ts';
import { stepWorld } from './step.ts';
import { createWorld, respawnCar } from './world.ts';

const track = buildTrack(BENCH_TIGHT);

// Corner 0 of BENCH_TIGHT starts 236 m after the start line and is 22 m long.
const CORNER_START = 236;
const CORNER_END = CORNER_START + 22;
const SECTOR = { s0: 136, s1: CORNER_END + 100 };
const START_SPEED = 45;

/** Share of time the flat-out attempt must lose to a disciplined one. */
const DISCIPLINE_MARGIN = 1.1;

/** The right-hand barrier along the start straight (x 291..332). */
const WALL_Z = 9.5;
const WALL_X = 300;

const events = makeEventBuffer();

/** A car on the start straight, nose along the wall, touching it. */
function carOnWall(): CarState {
  return createCar(0, WALL_X, WALL_Z - DEFAULT_TUNING.circleR + 0.05, Math.PI / 2);
}

/**
 * One tick of grinding: the tyres keep pushing the car into the wall, as they
 * do whenever the nose points at it. Returns the speed along the wall it lost.
 */
function grindTick(car: CarState, along: number, into = 0.5): number {
  car.z = WALL_Z - DEFAULT_TUNING.circleR + 0.05;
  car.vx = along;
  car.vz = into;
  collideCarWithWalls(car, DEFAULT_TUNING, track.walls, events);
  return along - car.vx;
}

/** Share of the speed along the wall the first contact with it leaves. */
function keptOnFirstContact(speed: number, angleDeg: number): number {
  const car = carOnWall();
  const along = speed * Math.cos(angleDeg * DEG);
  car.vx = along;
  car.vz = speed * Math.sin(angleDeg * DEG);
  collideCarWithWalls(car, DEFAULT_TUNING, track.walls, events);
  return car.vx / along;
}

describe('wall contact cost', () => {
  it('a brush keeps its speed, a hard hit loses a growing share of it', () => {
    const brush = keptOnFirstContact(40, 4);
    const hit = keptOnFirstContact(40, 12);
    const crash = keptOnFirstContact(40, 25);
    expect(brush).toBeGreaterThan(0.99);
    expect(hit).toBeLessThan(brush);
    expect(crash).toBeLessThan(hit - 0.1);
  });

  it('staying on the barrier costs more the longer it lasts', () => {
    const car = carOnWall();
    const losses: number[] = [];
    for (let i = 0; i < 20; i++) losses.push(grindTick(car, 30));
    const early = losses.slice(0, 5).reduce((a, b) => a + b, 0) / 5;
    const late = losses.slice(15).reduce((a, b) => a + b, 0) / 5;
    expect(car.scrape).toBe(WALL_COST.scrapeFull);
    expect(late).toBeGreaterThan(early * 2);
    // The first ticks are cheap enough that a touch barely matters.
    expect(losses[0]).toBeLessThan(WALL_COST.scrapeDecel * DT * 0.5);
  });

  it('the scrape meter cools when the car is clear, and a later touch starts cheap again', () => {
    const car = carOnWall();
    const first: number[] = [];
    for (let i = 0; i < 20; i++) first.push(grindTick(car, 30));
    // Clear of the wall, in the middle of the road.
    car.z = 0;
    for (let i = 0; i < WALL_COST.scrapeFull / WALL_COST.scrapeCool; i++) collideCarWithWalls(car, DEFAULT_TUNING, track.walls, events);
    expect(car.scrape).toBe(0);
    // The first grind left the car turning; a driver who has got going again has not.
    car.angVel = 0;
    car.heading = Math.PI / 2;
    const again: number[] = [];
    for (let i = 0; i < 5; i++) again.push(grindTick(car, 30));
    expect(again).toEqual(first.slice(0, 5));
  });

  it('a respawn starts cold', () => {
    const car = carOnWall();
    for (let i = 0; i < 20; i++) grindTick(car, 30);
    respawnCar(car, track, 100);
    expect(car.scrape).toBe(0);
  });
});

interface Attempt {
  time: number;
  minSpeed: number;
  exitSpeed: number;
  wallHits: number;
  /** Ticks spent touching the barrier. */
  contactTicks: number;
}

/** Point the car at the racing line `look` metres ahead, like a driver would. */
function steerAlongLine(track: Track, car: CarState, inp: CarInput, look: number): void {
  let j = car.trackIdx;
  let acc = 0;
  while (acc < look) {
    const k = (j + 1) % track.n;
    acc += track.s[k] >= track.s[j] ? track.s[k] - track.s[j] : track.s[k] - track.s[j] + track.length;
    j = k;
  }
  const travel = Math.hypot(car.vx, car.vz) > 2 ? headingOf(car.vx, car.vz) : car.heading;
  const alpha = wrapAngle(headingOf(track.line.x[j] - car.x, track.line.z[j] - car.z) - travel);
  inp.steer = Math.max(-1, Math.min(1, alpha * 4));
}

/** Same start as ai/benchmark.ts runSegment: on the racing line, at speed, at s0. */
function startAt(s0: number, speed: number): { world: ReturnType<typeof createWorld>; car: CarState } {
  const world = createWorld(track, 1, 1);
  const car = world.cars[0];
  const i = sampleIndexAt(track, s0);
  const j = (i + 1) % track.n;
  const h = headingOf(track.line.x[j] - track.line.x[i], track.line.z[j] - track.line.z[i]);
  car.x = track.line.x[i];
  car.z = track.line.z[i];
  car.heading = h;
  car.vx = Math.sin(h) * speed;
  car.vz = -Math.cos(h) * speed;
  car.trackIdx = i;
  car.trackS = track.s[i];
  return { world, car };
}

/**
 * The bad attempt: never lifts, full lock from the start of the corner to its
 * end. The car runs wide into the barrier and stays on it.
 */
function flatOut(): Attempt {
  const { world, car } = startAt(SECTOR.s0, START_SPEED);
  const inp = neutralInput();
  const dir = track.curv[sampleIndexAt(track, CORNER_START + 5)] > 0 ? 1 : -1;
  let ticks = 0;
  let wallHits = 0;
  let contactTicks = 0;
  let minSpeed = Infinity;
  let travelled = 0;
  let lastS = car.trackS;
  while (travelled < SECTOR.s1 - SECTOR.s0 && ticks < 60 * 60) {
    inp.throttle = 1;
    inp.brake = 0;
    if (car.trackS >= CORNER_START && car.trackS <= CORNER_END) inp.steer = dir;
    else steerAlongLine(track, car, inp, 12);
    stepWorld(world, track, [inp], [DEFAULT_TUNING]);
    ticks++;
    const ds = car.trackS - lastS;
    travelled += ds < -track.length / 2 ? ds + track.length : ds;
    lastS = car.trackS;
    minSpeed = Math.min(minSpeed, Math.hypot(car.vx, car.vz));
    if (car.scrape > 0) contactTicks++;
    for (let e = 0; e < world.events.count; e++) if (world.events.list[e].kind === Ev.WallHit) wallHits++;
  }
  return { time: ticks * DT, minSpeed, exitSpeed: Math.hypot(car.vx, car.vz), wallHits, contactTicks };
}

/** Speed a coasting car has left 0.4 s after meeting the barrier at an angle. */
function speedAfterHit(angleDeg: number): number {
  const world = createWorld(track, 1, 1);
  const car = world.cars[0];
  const h = Math.PI / 2 + angleDeg * DEG;
  car.x = WALL_X - 5;
  car.z = WALL_Z - DEFAULT_TUNING.circleR - 0.5 - DEFAULT_TUNING.circleOffset * Math.sin(angleDeg * DEG);
  car.heading = h;
  car.vx = 40 * Math.sin(h);
  car.vz = -40 * Math.cos(h);
  for (let i = 0; i < 24; i++) stepWorld(world, track, [neutralInput()], [DEFAULT_TUNING]);
  return Math.hypot(car.vx, car.vz);
}

describe('tight corner: over-fast entry and wall grinding', () => {
  const bad = flatOut();
  // The game's own disciplined drivers: they brake for the corner and leave it clean.
  const grip = runSegment(BENCH_TIGHT, AiMode.Grip, SECTOR.s0, SECTOR.s1, START_SPEED);
  const drift = runSegment(BENCH_TIGHT, AiMode.Drift, SECTOR.s0, SECTOR.s1, START_SPEED);

  it('the flat-out attempt ends up grinding along the barrier', () => {
    expect(bad.wallHits).toBeGreaterThan(0);
    expect(bad.contactTicks).toBeGreaterThanOrEqual(30);
  });

  it('loses to braking and gripping through the corner', () => {
    console.log(`flat out ${bad.time.toFixed(2)} s (min ${bad.minSpeed.toFixed(1)} m/s, ${bad.wallHits} wall hits, ${bad.contactTicks} ticks on the wall)  grip ${grip.time.toFixed(2)} s  drift ${drift.time.toFixed(2)} s`);
    expect(grip.wallHits).toBe(0);
    expect(bad.time).toBeGreaterThanOrEqual(grip.time * DISCIPLINE_MARGIN);
  });

  it('loses to braking and drifting through the corner', () => {
    expect(drift.wallHits).toBe(0);
    expect(bad.time).toBeGreaterThanOrEqual(drift.time * DISCIPLINE_MARGIN);
  });

  it('the steeper the entry into the barrier, the more speed it costs', () => {
    const shallow = speedAfterHit(3);
    const mid = speedAfterHit(12);
    const steep = speedAfterHit(25);
    expect(mid).toBeLessThan(shallow);
    expect(steep).toBeLessThan(mid * 0.8);
  });
});
