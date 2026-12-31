import type { Size } from '@photo/engine';
import { describe, expect, it } from 'vitest';
import {
  PAPERS,
  paperLike,
  paperOf,
  ratioFrom,
  ratioText,
  swapped,
} from '../src/shared/lib/ratios';
import { handleRoom } from '../src/shared/lib/stage/handle-room';

describe('the shapes a photo is cropped to', () => {
  it('knows a paper whichever way it lies', () => {
    const [a4] = PAPERS;
    expect(paperOf(a4)?.id).toBe('a4');
    expect(paperOf(swapped(a4))?.id).toBe('a4');
    expect(paperOf({ width: 1, height: 1 })).toBeUndefined();
    expect(ratioText(paperLike(a4, { width: 3, height: 2 }))).toBe('297:210');
    expect(ratioText(paperLike(a4, null))).toBe('210:297');
  });

  it('reads what the layer keeps', () => {
    expect(ratioFrom('210:297')).toEqual({ width: 210, height: 297 });
    expect(ratioFrom('1.25:1')).toEqual({ width: 1.25, height: 1 });
    expect(ratioFrom('free')).toBeNull();
    expect(ratioFrom('0:3')).toBeNull();
  });
});

describe('the handles of a small frame', () => {
  const box = (x: number, y: number, width: number, height: number) => [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + height },
    { x, y: y + height },
  ];
  /** Where all of them are pressed: the corners, then the sides there are. */
  const places = (corners: ReturnType<typeof box>, photo?: Size) => {
    const { pushed, sides } = handleRoom(corners, 44, photo);
    const middle = (k: number) => {
      const [a, b] = [corners[k], corners[(k + 1) % 4]];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
    return [
      ...corners.map(({ x, y }, k) => ({
        x: x + pushed[k].x,
        y: y + pushed[k].y,
      })),
      ...sides.flatMap((by, k) =>
        by ? [{ x: middle(k).x + by.x, y: middle(k).y + by.y }] : [],
      ),
    ];
  };

  it('are where they are, with one on each side, while there is room', () => {
    const [corners, sides] = [box(0, 0, 200, 200), 4];
    const all = places(corners);
    expect(all).toHaveLength(4 + sides);
    expect(all.slice(0, 4)).toEqual(corners);
  });

  it('are the corners alone on a side shorter than three', () => {
    expect(handleRoom(box(0, 0, 300, 100), 44).sides.map((by) => !!by)).toEqual(
      [true, false, true, false],
    );
  });

  it('are never over each other, and all on the screen of a phone, wherever the frame is', () => {
    const photo = { width: 328, height: 219 };
    let looked = 0;
    for (const width of [0, 10, 40, 87, 88, 92, 131, 200, 328]) {
      for (const height of [0, 30, 88, 131, 160, 219]) {
        for (const at of [0, 0.3, 1]) {
          const corners = box(
            (photo.width - width) * at,
            (photo.height - height) * at,
            width,
            height,
          );
          const all = places(corners, photo);
          for (const [i, a] of all.entries()) {
            const far = Math.max(
              ...[a.x - photo.width, -a.x, a.y - photo.height, -a.y],
            );
            // 44 px wide, the photo 16 px from the edge.
            expect(far).toBeLessThanOrEqual(-6 + 1e-9);
            for (const b of all.slice(i + 1)) {
              expect(
                Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)),
                `${width} × ${height} at ${at}`,
              ).toBeGreaterThanOrEqual(44 - 1e-9);
            }
            looked++;
          }
        }
      }
    }
    expect(looked).toBeGreaterThan(600);
  });
});
