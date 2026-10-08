import { describe, expect, it } from 'vitest';

import {
  boxOf,
  FIT_VIEW,
  nextZoom,
  panBy,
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
    // A picture that fits stays in the middle.
    expect(panBy(FIT_VIEW, 100, 0, area, image).zoom).toBe(0.5);
    expect(boxOf(panBy(FIT_VIEW, 100, 0, area, image), area, image).left).toBe(
      24,
    );
  });

  it('steps through the levels', () => {
    expect(nextZoom(1, 1)).toBe(1.5);
    expect(nextZoom(1, -1)).toBe(0.6667);
    expect(nextZoom(0.7, 1)).toBe(1);
    expect(nextZoom(32, 1)).toBe(32);
  });
});
