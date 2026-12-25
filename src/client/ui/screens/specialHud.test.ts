import { afterEach, expect, it, vi } from 'vitest';
import { ShotKind } from '../../../shared/sim/weapons.ts';
import type { World } from '../../../shared/sim/world.ts';
import { drawLockWarning } from './specialHud.ts';

vi.mock('../font.ts', () => ({ drawText: vi.fn() }));

afterEach(() => vi.unstubAllGlobals());

it('draws the lock arrow as whole pixels in every direction and blink state', () => {
  function canvas() {
    const pixels: [number, number][] = [];
    const ctx = {
      fillStyle: '',
      fillRect(x: number, y: number, w: number, h: number) {
        if (w !== 1 || h !== 1) throw new Error('expected a single arrow pixel');
        pixels.push([x, y]);
      },
    };
    return { width: 0, height: 0, getContext: () => ctx, pixels };
  }
  vi.stubGlobal('document', { createElement: canvas });
  const drawImage = vi.fn();
  const hud = { fillRect() {}, drawImage } as unknown as CanvasRenderingContext2D;
  const world = {
    tick: 0,
    cars: [{ x: 0, z: 0 }],
    shots: [{ kind: ShotKind.Homing, target: 0, x: 0, z: -1 }],
  } as unknown as World;
  for (const tick of [0, 4]) {
    world.tick = tick;
    for (let i = 0; i < 32; i++) {
      const a = (i * Math.PI) / 16;
      drawImage.mockClear();
      drawLockWarning(hud, 0, 640, 360, world, 0, -a);
      expect(drawImage).toHaveBeenCalledOnce();
      const [image, x, y] = drawImage.mock.calls[0]!;
      const tile = image as ReturnType<typeof canvas>;
      expect(tile.getContext().fillStyle).toBe(tick ? '#ffb347' : '#ff4a2a');
      expect(x + tile.width / 2).toBe(Math.round(320 + 108 * Math.sin(a)));
      expect(y + tile.height / 2).toBe(Math.round(180 - 108 * Math.cos(a)));
      // The tip projects farther forward than the flat tail extends back.
      const along = tile.pixels.map(([u, v]) =>
        (u + 0.5 - tile.width / 2) * Math.sin(a) - (v + 0.5 - tile.height / 2) * Math.cos(a));
      expect(Math.max(...along)).toBeGreaterThan(7);
      expect(Math.min(...along)).toBeGreaterThanOrEqual(-4.01);
      expect(tile.pixels.every(([u, v]) => Number.isInteger(u) && Number.isInteger(v)
        && u > 0 && u < tile.width - 1 && v > 0 && v < tile.height - 1)).toBe(true);
    }
  }
});
