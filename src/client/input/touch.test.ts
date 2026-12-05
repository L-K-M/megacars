// Touch controls on hybrid devices: (pointer: coarse) alone would leave
// touchscreen laptops and Windows/Linux tablets without touch controls, so
// the first touch or pen pointer event turns them on too. Mouse, keyboard
// and gamepad behaviour is unchanged.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { Surface } from '../../shared/config/surfaces.ts';
import { Btn } from '../../shared/sim/input.ts';
import { TouchControls } from './touch.ts';

/** The bits of an HTMLCanvasElement that TouchControls uses. */
class FakeCanvas {
  readonly listeners = new Map<string, ((e: Record<string, unknown>) => void)[]>();
  addEventListener(type: string, fn: (e: Record<string, unknown>) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  setPointerCapture(): void {}
  fire(type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel', e: { pointerId: number; pointerType: string; clientX: number; clientY: number }): void {
    for (const fn of this.listeners.get(type) ?? []) fn({ preventDefault: () => {}, ...e });
  }
}

/** A device: `coarse` = a phone (touch is the primary pointer). */
function makeControls(coarse: boolean, steerMode: TouchControls['steerMode'] = 'point'): { c: TouchControls; canvas: FakeCanvas } {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: coarse && q === '(pointer: coarse)' }));
  // A touchscreen laptop reports a fine primary pointer but a touchscreen.
  vi.stubGlobal('navigator', { maxTouchPoints: 10 });
  const canvas = new FakeCanvas();
  const c = new TouchControls(canvas as unknown as HTMLCanvasElement, (x, y) => [x, y]);
  c.steerMode = steerMode;
  if (steerMode === 'sides') c.gasMode = 'always';
  c.setVisible(true);
  c.arrange(360, 200);
  return { c, canvas };
}

describe('touch controls', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('a coarse-pointer device gets them straight away', () => {
    expect(makeControls(true).c.enabled).toBe(true);
  });

  it('a fine-pointer device (hybrid) starts without them', () => {
    expect(makeControls(false).c.enabled).toBe(false);
  });

  it('a mouse does not turn them on', () => {
    const { c, canvas } = makeControls(false);
    canvas.fire('pointerdown', { pointerId: 1, pointerType: 'mouse', clientX: 30, clientY: 100 });
    canvas.fire('pointerup', { pointerId: 1, pointerType: 'mouse', clientX: 30, clientY: 100 });
    expect(c.enabled).toBe(false);
  });

  it('the first touch turns them on and drives the car', () => {
    const { c, canvas } = makeControls(false);
    expect(c.enabled).toBe(false);
    canvas.fire('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 30, clientY: 150 });
    expect(c.enabled).toBe(true);
    // The left thumb steers (and gasses) once the controls are visible.
    expect(c.throttle).toBe(1);
    canvas.fire('pointerup', { pointerId: 2, pointerType: 'touch', clientX: 30, clientY: 150 });
    expect(c.throttle).toBe(0);
    expect(c.enabled).toBe(true);
  });

  it('a pen turns them on too', () => {
    const { c, canvas } = makeControls(false);
    canvas.fire('pointerdown', { pointerId: 3, pointerType: 'pen', clientX: 30, clientY: 150 });
    expect(c.enabled).toBe(true);
  });

  it('steers on the Android screen halves and keeps accelerating after a finger lifts', () => {
    const { c, canvas } = makeControls(true, 'sides');
    const finger = { pointerId: 1, pointerType: 'touch', clientX: 120, clientY: 45 };
    expect(c.throttle).toBe(1);
    expect(c.analog).toBe(false);

    canvas.fire('pointerdown', finger);
    c.tick(1 / 60);
    expect(c.steer).toBe(-1);
    // Cross into the right half over the drift button without activating it.
    canvas.fire('pointermove', { ...finger, clientX: 319, clientY: 160 });
    c.tick(1 / 60);
    expect(c.steer).toBe(1);
    expect(c.buttons).toBe(0);
    canvas.fire('pointercancel', finger);
    c.tick(1 / 60);
    expect(c.steer).toBe(0);
    expect(c.throttle).toBe(1);
    expect(c.autoGasFor({ slip: 1, sliding: 1, surfRear: Surface.Asphalt }, false)).toBe(1);
  });

  it('honours the Android race buttons and gives hidden weapon controls back to steering', () => {
    const { c, canvas } = makeControls(true, 'sides');
    const finger = { pointerId: 1, pointerType: 'touch' };
    const brake = { ...finger, clientX: 264, clientY: 169 };
    canvas.fire('pointerdown', brake);
    expect(c.brake).toBe(1);
    expect(c.throttle).toBe(0);
    canvas.fire('pointerup', brake);
    expect(c.throttle).toBe(1);

    const turbo = { ...finger, clientX: 231, clientY: 136 };
    canvas.fire('pointerdown', turbo);
    expect(c.buttons).toBe(Btn.Turbo);
    canvas.fire('pointerup', turbo);
    c.arrange(360, 200, false);
    canvas.fire('pointerdown', turbo);
    c.tick(1 / 60);
    expect(c.buttons).toBe(0);
    expect(c.steer).toBe(1);
    c.setVisible(false);
    c.tick(1 / 60);
    expect(c.steer).toBe(0);
    expect(c.throttle).toBe(0);
  });
});
