import { describe, expect, it } from 'vitest';

import { decontaminate } from '../../../src/selection/decontaminate';
import type { EdgeView } from '../../../src/selection/edge';
import {
  clothAt,
  paintCleaned,
  viewOfPart,
} from '../../../src/selection/edging/fringe';
import { finish } from '../../../src/selection/edging/plane';
import { seenWhole } from '../../../src/selection/edging/views';

const SIZE = { width: 4800, height: 3200 };
/** The scene's own units: the picture is twice as large. */
const BY = 2;

/** Dark hair round a dark disc on green, blended as a camera would, and its true mask; softer to the left. */
function hair() {
  const { width, height } = SIZE;
  const rgba = new Uint8ClampedArray(width * height * 4);
  const mask = new Uint8Array(width * height);
  let seed = 11;
  for (let y = 0, p = 0; y < height; y++) {
    for (let x = 0; x < width; x++, p++) {
      const [dx, dy] = [x / BY - 1200, y / BY - 800];
      const away = Math.hypot(dx, dy);
      const turn = Math.atan2(dy, dx);
      const strand = Math.max(0, Math.cos(turn * 140 + away * 0.02)) ** 3;
      const body = Math.min(1, Math.max(0, (500 - away) / (dx < 0 ? 60 : 3)));
      const out = away < 620 ? strand * (1 - (away - 480) / 140) : 0;
      const share = Math.min(1, Math.max(body, out, 0));
      mask[p] = share * 255 + 0.5;
      seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
      const grain = (seed >> 16) % 12;
      const inside = [70 + grain, 45 + grain, 30 + (turn > 0 ? 40 : 0)];
      const ground = [60 + grain, 170 + grain, 60];
      for (let c = 0; c < 3; c++) {
        rgba[p * 4 + c] = inside[c] * share + ground[c] * (1 - share);
      }
      rgba[p * 4 + 3] = 255;
    }
  }
  return { rgba, mask };
}

const view = (left: number, top: number, scale: number): EdgeView => ({
  width: 800,
  height: 560,
  left,
  top,
  scaleX: scale,
  scaleY: scale,
  line: 2,
});

describe('a view on white or black with the old color gone', () => {
  const { rgba, mask } = hair();
  const clean = rgba.slice();
  decontaminate(clean, mask, SIZE.width, SIZE.height, 100);

  it.each([
    ['the hair at the right', -3200, -1200],
    ['the soft side', -1100, -1200],
    ['the top', -2000, -300],
  ])(
    'is at 100%% what the layer will be on it, to 2 levels, to 3 under a hand: %s',
    (_, left, top) => {
      for (const [as, roughly] of [
        ['white', false],
        ['black', false],
        ['white', true],
      ] as const) {
        const at = view(left, top, 1);
        const cloth = clothAt(SIZE, at);
        expect(cloth.of).toEqual(SIZE);
        const { box } = cloth;
        const data = new Uint8ClampedArray(box.width * box.height * 4);
        for (let y = 0; y < box.height; y++) {
          const from = ((box.y + y) * SIZE.width + box.x) * 4;
          data.set(
            rgba.subarray(from, from + box.width * 4),
            y * box.width * 4,
          );
        }
        const paint = finish(
          paintCleaned(
            seenWhole(mask, SIZE, viewOfPart(cloth, SIZE)),
            { ...cloth, data },
            SIZE,
            at,
            as,
            100,
          ),
        );
        const ground = as === 'white' ? 255 : 0;
        let most = 0;
        let changed = 0;
        for (let y = 0, o = 0; y < at.height; y++) {
          for (let x = 0; x < at.width; x++, o += 4) {
            const p = (y - top) * SIZE.width + x - left;
            const share = mask[p] / 255;
            const over = paint[o + 3] / 255;
            for (let c = 0; c < 3; c++) {
              const shown = rgba[p * 4 + c] * (1 - over) + paint[o + c] * over;
              const will = clean[p * 4 + c] * share + ground * (1 - share);
              const plain = rgba[p * 4 + c] * share + ground * (1 - share);
              most = Math.max(most, Math.abs(shown - will));
              changed = Math.max(changed, Math.abs(plain - will));
            }
          }
        }
        expect(changed).toBeGreaterThan(12);
        expect(most).toBeLessThanOrEqual(roughly ? 3 : 2);
      }
    },
  );

  it('fitted, covers nothing of what is wholly selected and all of what is not', () => {
    const at = view(100, 13, 0.125);
    const cloth = clothAt(SIZE, at);
    const { box, of } = cloth;
    const data = new Uint8ClampedArray(box.width * box.height * 4).fill(255);
    const paint = finish(
      paintCleaned(
        seenWhole(mask, SIZE, viewOfPart(cloth, SIZE)),
        { ...cloth, data },
        SIZE,
        at,
        'black',
        50,
      ),
    );
    expect(of).toEqual({ width: 600, height: 400 });
    const alphaAt = (x: number, y: number) =>
      paint[
        (Math.round(y * 0.25 + 13) * 800 + Math.round(x * 0.25 + 100)) * 4 + 3
      ];
    expect(alphaAt(1200, 800)).toBe(0);
    expect(alphaAt(200, 200)).toBe(255);
    // Past the picture it goes on as its edge is: the stage cuts it.
    expect(paint[(200 * 800 + 20) * 4 + 3]).toBe(255);
  });
});
