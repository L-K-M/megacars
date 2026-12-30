import { describe, expect, it } from 'vitest';
import { DEFAULT_TUNING } from '../config/tuning.ts';
import { AI_SKILL } from './roster.ts';
import { createRaceWorld } from './raceSetup.ts';
import {
  aiLoadout, AMMO_MAX, averageLevel, buy, CAR_MODELS, CAR_ORDER, defaultLoadout, modelOf, newProfile, nextCar, POINTS, priceOf, raceResults, REPAIR_PRICE, settle, START_MONEY, TOW_FEE, tuningFor,
  UPGRADE_PRICES, type Loadout,
} from './shop.ts';
import { stepWorld } from '../sim/step.ts';
import { RacePhase } from '../sim/world.ts';
import type { RaceSpec } from '../net/protocol.ts';

function aiRace(track: string, loadouts: (Loadout | undefined)[], weapons = true): RaceSpec {
  return {
    id: 1, track, laps: 1, seed: 11, countdownTicks: 1, weapons,
    entrants: loadouts.map((loadout, i) => ({ name: `C${i}`, color: '#fff', playerId: -1, skill: AI_SKILL[1], loadout })),
  };
}

function run(spec: RaceSpec) {
  const r = createRaceWorld(spec);
  while (r.world.race.phase !== RacePhase.Finished && r.world.tick < 60 * 60 * 6) stepWorld(r.world, r.track, [], r.tunings);
  return r;
}

describe('shop', () => {
  it('sells upgrades level by level until maxed', () => {
    const p = newProfile();
    p.money = 100_000;
    for (let lvl = 0; lvl < 3; lvl++) {
      expect(priceOf(p, 'engine')).toBe(UPGRADE_PRICES.engine[lvl]);
      expect(buy(p, 'engine')).toBeNull();
    }
    expect(p.engine).toBe(3);
    expect(buy(p, 'engine')).toBe('MAXED OUT');
    expect(p.money).toBe(100_000 - UPGRADE_PRICES.engine.reduce((a, b) => a + b, 0));
  });

  it('refuses what you cannot afford and caps ammo', () => {
    const p = newProfile();
    expect(buy(p, 'engine')).toBe('NOT ENOUGH MONEY');
    expect(p.money).toBe(START_MONEY);
    p.money = 100_000;
    while (buy(p, 'missiles') === null);
    expect(p.missiles).toBe(AMMO_MAX.missiles);
  });

  it('repairs as much as the money allows', () => {
    const p = newProfile();
    p.damage = 0.5;
    p.money = REPAIR_PRICE * 0.2;
    expect(buy(p, 'repair')).toBeNull();
    expect(p.damage).toBeCloseTo(0.3, 5);
    expect(p.money).toBe(0);
    expect(buy(p, 'repair')).toBe('NO MONEY');
  });

  it('never charges more than the remaining cash for a partial repair', () => {
    const p = { ...newProfile(), damage: 0.5, money: 55 };
    expect(buy(p, 'repair')).toBeNull();
    expect(p.money).toBe(0);
    expect(p.damage).toBeCloseTo(0.5 - 55 / REPAIR_PRICE, 3);
    expect(buy(p, 'repair')).toBe('NO MONEY');
  });

  it('quotes and charges the exact price at whole-dollar damage boundaries', () => {
    for (const [damage, price] of [[0.0175, 14], [0.0176, 15]] as const) {
      const p = { ...newProfile(), damage, money: 20 };
      expect(priceOf(p, 'repair')).toBe(price);
      expect(buy(p, 'repair')).toBeNull();
      expect(p.money).toBe(20 - price);
      expect(p.damage).toBe(0);
    }
  });

  it('sells better cars in order, keeping upgrades and leaving damage behind', () => {
    const p = newProfile();
    p.money = 20_000;
    p.engine = 1;
    p.damage = 0.4;
    expect(priceOf(p, 'car')).toBe(CAR_MODELS[1].price);
    expect(buy(p, 'car')).toBeNull();
    expect(p.car).toBe(1);
    expect(p.engine).toBe(1);
    expect(p.damage).toBe(0);
    // The next car is the Hawkmoth (index 3), then the Brute: the shop sells by price.
    expect(priceOf(p, 'car')).toBe(CAR_MODELS[3].price);
    expect(buy(p, 'car')).toBeNull();
    expect(p.car).toBe(3);
    expect(priceOf(p, 'car')).toBe(CAR_MODELS[2].price);
    expect(buy(p, 'car')).toBeNull();
    expect(p.car).toBe(2);
    expect(priceOf(p, 'car')).toBeNull();
    expect(buy(p, 'car')).toBe('MAXED OUT');
    expect(p.money).toBe(20_000 - 4000 - 6500 - 9000);
    const stock = tuningFor(DEFAULT_TUNING, defaultLoadout());
    const brute = tuningFor(DEFAULT_TUNING, { ...defaultLoadout(), car: 2 });
    expect(brute.accel0).toBeGreaterThan(stock.accel0);
    expect(brute.armour).toBeLessThan(stock.armour);
  });

  it('orders the cars by price without moving the saved indices', () => {
    expect(CAR_ORDER.map((i) => CAR_MODELS[i].name)).toEqual(['INTERCEPTOR', 'VIPER', 'HAWKMOTH', 'BRUTE']);
    expect(CAR_MODELS.map((m) => m.name)).toEqual(['INTERCEPTOR', 'VIPER', 'BRUTE', 'HAWKMOTH']);
    expect([0, 1, 3, 2].map((car) => nextCar(car))).toEqual([1, 3, 2, null]);
  });

  it('reads an unknown car index in an old or damaged save as the first car', () => {
    expect(nextCar(9)).toBe(1);
    expect(nextCar(-1)).toBe(1);
    expect(modelOf(9).name).toBe('INTERCEPTOR');
    expect(modelOf(undefined).name).toBe('INTERCEPTOR');
    expect(averageLevel([{ ...defaultLoadout(), car: 9 }])).toBe(0);
    const stock = tuningFor(DEFAULT_TUNING, defaultLoadout());
    expect(tuningFor(DEFAULT_TUNING, { ...defaultLoadout(), car: 9 })).toEqual(stock);
  });

  it('matches the computer cars to the people', () => {
    const maxed = { ...defaultLoadout(), engine: 3, tyres: 3, armour: 3 };
    expect([0, 1, 3, 2].map((car) => averageLevel([{ ...maxed, car }]))).toEqual([2.25, 2.625, 2.8125, 3]);
    // The share of each model, from evenly spread random numbers.
    const share = (level: number, difficulty: number) => {
      const n = [0, 0, 0, 0];
      for (let i = 0; i < 1000; i++) n[aiLoadout(level, difficulty, () => (i + 0.5) / 1000).car!]++;
      return n;
    };
    expect(share(0, 1)).toEqual([1000, 0, 0, 0]);
    expect(share(3, 3)).toEqual([0, 0, 1000, 0]);
    const middle = share(2, 1);
    expect(middle[0]).toBe(0);
    expect(middle[1]).toBeGreaterThan(300);
    expect(middle[3]).toBeGreaterThan(300);
    expect(middle[2]).toBeGreaterThan(0);
  });

  it('upgrades change the handling', () => {
    const t = tuningFor(DEFAULT_TUNING, { ...defaultLoadout(), engine: 3, tyres: 2, armour: 1 });
    expect(t.vTop).toBeGreaterThan(DEFAULT_TUNING.vTop);
    expect(t.accel0).toBeGreaterThan(DEFAULT_TUNING.accel0);
    expect(t.aGrip).toBeGreaterThan(DEFAULT_TUNING.aGrip);
    expect(t.armour).toBeLessThan(1);
  });

  it('a fully upgraded car beats stock ones, and everybody still finishes', () => {
    const top = { ...defaultLoadout(), engine: 3, tyres: 3, armour: 3 };
    // Car 0 starts at the front, so put the upgraded car at the back of the grid.
    const { world } = run(aiRace('greenvalley', [undefined, undefined, undefined, top], false));
    expect(world.race.finishOrder).toHaveLength(4);
    expect(world.race.finishOrder[0]).toBe(3);
  });

  it('pays out by place and bonus, and carries ammo and damage over', () => {
    const { world } = run(aiRace('dustbowl', [undefined, undefined, undefined, undefined, undefined, undefined]));
    const results = raceResults(world);
    expect(results.map((r) => r.points)).toEqual(POINTS.slice(0, 6));
    const r = results[0];
    const p = newProfile();
    settle(p, world, r);
    expect(p.money).toBe(START_MONEY + r.prize + r.bonus - r.tow);
    expect(p.points).toBe(10);
    expect(p.wins).toBe(1);
    expect(p.missiles).toBe(world.cars[r.car].missiles);
    expect(p.damage).toBeCloseTo(world.cars[r.car].damage, 3);
    // Somebody scored hits with the weapons.
    expect(results.some((x) => x.bonus > 0)).toBe(true);
  });

  it('charges a tow for every wreck, never below zero cash', () => {
    const { world } = run(aiRace('dustbowl', [undefined, undefined]));
    const r = raceResults(world)[1];
    world.cars[r.car].wrecks = 2;
    const [again] = raceResults(world).filter((x) => x.car === r.car);
    expect(again.tow).toBe(2 * TOW_FEE);
    const p = newProfile();
    p.money = 0;
    settle(p, world, { ...again, prize: 0, bonus: 0 });
    expect(p.money).toBe(0);
    expect(p.lastEarned).toBe(0);
  });
});
