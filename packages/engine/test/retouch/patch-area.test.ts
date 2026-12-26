import { describe, expect, it } from 'vitest';

import {
  type AreaIn,
  alphaIn,
  areaIn,
  filledBox,
  landedBox,
  middleOf,
  type PatchSettings,
  patchPlan,
} from '../../src/retouch/patch-area';
import { FLAT_PLANE } from '../../src/retouch/plane';

/* Where a patch's area goes: moved, larger, turned and mirrored; and what of the picture it leaves to fill. */

const [W, H] = [200, 100];
const how = (values: Partial<PatchSettings>): PatchSettings => ({
  mode: 'move',
  byX: 0,
  byY: 0,
  planeTop: FLAT_PLANE.top,
  planeBottom: FLAT_PLANE.bottom,
  ...values,
});

/** An L of 20 × 10, its foot at the lower right, its top left at (`x`, `y`). */
function ell(x: number, y: number): AreaIn<Uint8Array> {
  const alpha = new Uint8Array(W * H);
  const solid = (left: number, top: number, w: number, h: number) => {
    for (let j = top; j < top + h; j++) {
      alpha.fill(255, j * W + left, j * W + left + w);
    }
  };
  solid(x, y, 4, 10);
  solid(x, y + 6, 20, 4);
  const area = areaIn(alpha, W, H);
  if (!area) throw new Error('nothing there');
  return area;
}

const whole = { x: 0, y: 0, width: W, height: H };
/** The landed area over the whole picture. */
const landing = (area: AreaIn<Uint8Array>, settings: PatchSettings) => {
  const { landing } = patchPlan(area, W, H, settings);
  return landing ? alphaIn(landing, whole) : new Uint8Array(W * H);
};
const count = (alpha: Uint8Array) => alpha.reduce((sum, a) => sum + a / 255, 0);
const at = (alpha: Uint8Array, x: number, y: number) => alpha[y * W + x];

describe('where a patch lands', () => {
  it('is held in the box round it, off the picture as well', () => {
    const area = ell(30, 40);
    expect(area.box).toEqual({ x: 30, y: 40, width: 20, height: 10 });
    const off: AreaIn<Uint8Array> = { ...area, box: { ...area.box, x: -12 } };
    // Moved in by 30: all of it, though some lay past the picture's edge.
    const shown = landing(off, how({ byX: 30 }));
    expect(count(shown)).toBe(count(alphaIn(area, whole)));
    expect(at(shown, 18, 40)).toBe(255);
    // Moved off the picture, it is nowhere.
    expect(patchPlan(area, W, H, how({ byX: 400 })).landing).toBeNull();
  });

  it('mirrored and turned by quarters at its own size is the very same pixels', () => {
    const area = ell(60, 40);
    const size = count(alphaIn(area, whole));
    for (const turn of [0, 90, 180, -90]) {
      for (const [scaleX, scaleY] of [
        [100, 100],
        [-100, 100],
        [100, -100],
      ]) {
        const shown = landing(area, how({ byX: 20, turn, scaleX, scaleY }));
        expect(new Set(shown)).toEqual(new Set([0, 255]));
        expect(count(shown)).toBe(size);
      }
    }
    // Mirrored left to right, its foot goes to the lower left.
    const mirrored = landing(area, how({ scaleX: -100 }));
    const middle = middleOf(area)?.[0] ?? 0;
    expect(at(mirrored, Math.round(middle - 9), 47)).toBe(255);
    expect(at(mirrored, Math.round(middle - 9), 41)).toBe(0);
  });

  it('covers as much more as it is larger, about its middle', () => {
    const area = ell(60, 40);
    const size = count(alphaIn(area, whole));
    const twice = landing(area, how({ scaleX: 200, scaleY: 200, turn: 20 }));
    expect(count(twice) / size).toBeCloseTo(4, 1);
    const on = areaIn(twice, W, H);
    const [was, is] = [middleOf(area), on && middleOf(on)];
    expect(is?.[0]).toBeCloseTo(was?.[0] ?? 0, 0);
    expect(is?.[1]).toBeCloseTo(was?.[1] ?? 0, 0);
    // No larger than nothing, it is nowhere, and where it was is told still.
    const none = patchPlan(area, W, H, how({ scaleX: 0, scaleY: 0 }));
    expect(none.landing).toBeNull();
    expect(filledBox(area, { width: W, height: H })).not.toBeNull();
  });

  it('meets the picture two pixels round it', () => {
    const { landing } = patchPlan(ell(60, 40), W, H, how({ byX: 10 }));
    expect(landedBox(landing, W, H)?.box).toEqual({
      x: 68,
      y: 38,
      width: 24,
      height: 14,
    });
    expect(landedBox(null, W, H)).toBeNull();
  });
});

describe('what is left where it was', () => {
  it('is the area, and as much more as is asked, fading out over the last half of it', () => {
    const area = ell(60, 40);
    const plain = filledBox(area, { width: W, height: H });
    expect(plain && count(plain.shown)).toBe(count(alphaIn(area, whole)));
    const more = filledBox(area, { width: W, height: H }, 8);
    if (!more) throw new Error('nothing to fill');
    const shown = alphaIn({ alpha: more.shown, box: more.box }, whole);
    const row = 44;
    expect(at(shown, 57, row)).toBe(255);
    expect(at(shown, 54, row)).toBeGreaterThan(20);
    expect(at(shown, 54, row)).toBeLessThan(200);
    expect(at(shown, 51, row)).toBe(0);
    // What is filled is what shows.
    const hole = alphaIn({ alpha: more.hole, box: more.box }, whole);
    expect([...hole].every((on, i) => !!on === shown[i] > 4)).toBe(true);
  });

  it('doesn’t ask where it goes, and refuses more than half the picture', () => {
    const all = areaIn(new Uint8Array(W * H).fill(255), W, H);
    if (!all) throw new Error('nothing there');
    expect(() => filledBox(all, { width: W, height: H })).toThrow(/half/);
  });
});
