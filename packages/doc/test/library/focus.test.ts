import { describe, expect, it } from 'vitest';

import { type FileFocus, focusNow } from '../../src';
import { add, EMPTY } from '../fixtures';

const FOCUS: FileFocus = {
  places: [{ x: 0.75, y: 0.25, width: 0.1, height: 0.2 }],
  sure: true,
  size: { width: 6000, height: 4000 },
};

const now = (
  toolId: string,
  values: Record<string, string | number | boolean | object>,
) =>
  focusNow(add(EMPTY, toolId, { values: values as never }), FOCUS).map(
    (place) =>
      Object.fromEntries(
        Object.entries(place).map(([key, n]) => [
          key,
          Math.round(n * 1000) / 1000,
        ]),
      ),
  );

describe('where the camera focused, in the photo as it is now', () => {
  it('is as the file says with nothing done, or only its color', () => {
    expect(focusNow(EMPTY, FOCUS)).toEqual(FOCUS.places);
    expect(now('layer:adjust', { brightness: 20 })).toEqual(FOCUS.places);
  });

  it('goes with a crop, and is gone once it is cropped out', () => {
    // The right half.
    const crop = (x: number) => ({
      area: { x, y: 0, width: 0.5, height: 1 },
    });
    expect(now('layer:crop', crop(0.5))).toEqual([
      { x: 0.5, y: 0.25, width: 0.2, height: 0.2 },
    ]);
    expect(now('layer:crop', crop(0))).toEqual([]);
  });

  it('turns and mirrors with the photo, its sides too', () => {
    expect(now('layer:transform', { rotate: 90 })).toEqual([
      { x: 0.75, y: 0.75, width: 0.2, height: 0.1 },
    ]);
    expect(now('layer:transform', { flipH: true })).toEqual([
      { x: 0.25, y: 0.25, width: 0.1, height: 0.2 },
    ]);
  });

  it('goes with a lens undone, and not where only drawing tells', () => {
    const [{ x, y }] = now('layer:lens-correction', { distortion: 40 });
    expect(Math.hypot(x - 0.75, y - 0.25)).toBeGreaterThan(0.005);
    expect(Math.hypot(x - 0.75, y - 0.25)).toBeLessThan(0.1);
    expect(now('layer:lens-correction', { upright: 'auto' })).toEqual([]);
  });

  it('isn’t told of a picture another program cropped', () => {
    expect(focusNow(EMPTY, FOCUS, { width: 4000, height: 4000 })).toEqual([]);
    expect(focusNow(EMPTY, FOCUS, { width: 1500, height: 1001 })).toEqual(
      FOCUS.places,
    );
  });
});
