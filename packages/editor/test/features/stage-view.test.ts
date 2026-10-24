import { describe, expect, it } from 'vitest';

import {
  boxOf,
  FIT_VIEW,
  nextZoom,
  panBy,
  SLACK,
  zoomAt,
} from '../../src/features/compare-view/lib/view';

const area = { left: 24, top: 24, width: 800, height: 600 };
const image = { width: 1600, height: 1200 };

describe('the stage view', () => {
  it('fits without upscaling, in the middle', () => {
    expect(boxOf(FIT_VIEW, area, image)).toEqual({
      left: 24,
      top: 24,
      width: 800,
      height: 600,
    });
    expect(boxOf(FIT_VIEW, area, { width: 400, height: 300 })).toEqual({
      left: 224,
      top: 174,
      width: 400,
      height: 300,
    });
  });

  it('zooms toward a point, which stays under it', () => {
    const at = { x: 224, y: 174 };
    const view = zoomAt(FIT_VIEW, 2, area, image, at);
    const box = boxOf(view, area, image);
    expect(box.width).toBe(3200);
    // The picture's point under the pointer (¼ across, ¼ down) is still there.
    expect(box.left + 0.25 * box.width).toBeCloseTo(at.x);
    expect(box.top + 0.25 * box.height).toBeCloseTo(at.y);
  });

  it('pans a zoomed picture, and keeps it on the stage', () => {
    const view = zoomAt(FIT_VIEW, 1, area, image);
    const moved = panBy(view, 100, -50, area, image);
    const before = boxOf(view, area, image);
    const after = boxOf(moved, area, image);
    expect(after.left - before.left).toBeCloseTo(100);
    expect(after.top - before.top).toBeCloseTo(-50);
    // Far past an edge: its middle stays on the picture.
    const far = panBy(view, 1e6, 0, area, image);
    expect(far.center.x).toBe(0);
  });

  it('moves a fitted picture a little, and it stays fitted', () => {
    const moved = panBy(FIT_VIEW, 40, -30, area, image);
    expect(moved.zoom).toBeNull();
    expect(boxOf(moved, area, image)).toEqual({
      left: 64,
      top: -6,
      width: 800,
      height: 600,
    });
    // Only as far as the slack, and a pull past it is not stored up.
    const far = panBy(FIT_VIEW, 0, -1e6, area, image);
    expect(boxOf(far, area, image).top).toBe(24 - SLACK);
    expect(boxOf(panBy(far, 0, 10, area, image), area, image).top).toBe(
      34 - SLACK,
    );
    // A small picture too, about its place in the middle.
    const small = { width: 400, height: 300 };
    expect(boxOf(panBy(FIT_VIEW, 1e6, 0, area, small), area, small).left).toBe(
      224 + SLACK,
    );
    // A small stage: a quarter of its room at most.
    const narrow = { left: 0, top: 0, width: 200, height: 160 };
    expect(
      boxOf(panBy(FIT_VIEW, 0, 1e6, narrow, image), narrow, image),
    ).toEqual({ left: 0, top: 5 + 40, width: 200, height: 150 });
  });

  it('refits a moved picture when the stage changes size, still moved', () => {
    const moved = panBy(FIT_VIEW, 0, -30, area, image);
    const larger = { left: 24, top: 24, width: 1600, height: 1200 };
    const box = boxOf(moved, larger, image);
    expect(box.width).toBe(1600);
    // The same part of it is in the middle, now twice the size.
    expect(box.top).toBeCloseTo(24 - 30 * 2);
  });

  it('zooms in from a moved fit about what is in the middle', () => {
    const moved = panBy(FIT_VIEW, 0, -60, area, image);
    const zoomed = zoomAt(moved, 1, area, image);
    const before = boxOf(moved, area, image);
    const after = boxOf(zoomed, area, image);
    // The picture's point in the middle of the area stays there.
    const middle = area.top + area.height / 2;
    expect((middle - after.top) / after.height).toBeCloseTo(
      (middle - before.top) / before.height,
    );
  });

  it('steps through the levels', () => {
    expect(nextZoom(1, 1)).toBe(1.5);
    expect(nextZoom(1, -1)).toBe(0.6667);
    expect(nextZoom(0.7, 1)).toBe(1);
    // On past 3,200% to Photoshop's 12,800%, and no further.
    expect(nextZoom(32, 1)).toBe(48);
    expect(nextZoom(128, 1)).toBe(128);
  });
});
