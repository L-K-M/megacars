import { describe, expect, it, vi } from 'vitest';
import type { NavState } from '../input/nav.ts';
import { Menu } from './menu.ts';

vi.mock('./font.ts', () => ({
  drawText: vi.fn(),
  textWidth: (s: string, scale: number) => (s.length * 6 - 1) * scale,
  LINE_H: 9,
}));

describe('phone menu hit testing', () => {
  it.each([551, 340])('keeps all choices reachable on a %i pixel canvas', (width) => {
    const ctx = { canvas: { width }, fillRect: vi.fn() } as unknown as CanvasRenderingContext2D;
    const select = vi.fn();
    const menu = new Menu(Array.from({ length: 11 }, (_, i) => ({
      label: () => 'TIME TRIAL & RECORDS', select: () => select(i),
    })));
    menu.minRowHeight = 33; // 44 points at 3x with a 4x UI grid
    const draw = () => menu.draw(ctx, width / 2, 90, 1, 0, true, 230);
    const tap = (index: number) => {
      const r = menu.hitRects.find((r) => r.item === index)!;
      expect(r.h).toBeGreaterThanOrEqual(33);
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(width);
      expect(r.y + r.h).toBeLessThanOrEqual(230);
      menu.handle({ click: true, pointerX: r.x + r.w / 2, pointerY: r.y + r.h / 2 } as NavState);
      draw();
    };
    draw();
    for (let i = 0; i < menu.items.length; i++) {
      if (!menu.hitRects.some((r) => r.item === i)) tap(-2);
      tap(i);
      expect(select).toHaveBeenLastCalledWith(i);
    }
    tap(-1);
    expect(menu.index).toBeLessThan(10);
  });
});
