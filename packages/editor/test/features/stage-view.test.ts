import { describe, expect, it } from 'vitest';

import {
  onPixels,
  outToPixels,
  pixelAt,
  pixelsFrom,
} from '../../src/features/compare-view/lib/pixels';
import {
  boxOf,
  FIT_VIEW,
  fitted,
  flipped,
  nextZoom,
  panBy,
  SLACK,
  scaleOf,
  screenZoom,
  turnOf,
  turnTo,
  ZOOM_LEVELS,
  zoomAt,
} from '../../src/features/compare-view/lib/view';
import { flatPoint } from '../../src/shared/lib/stage-turn';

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

/** Dense screens, a laptop's, a phone's, and a browser's own zoom of 90 % and 110 %. */
const RATIOS = [1, 1.25, 1.5, 1.7647, 2, 2.625, 3, 3.5, 0.9, 1.100000023841858];

describe('the zoom, in pixels of the screen', () => {
  it('is 100 % where a pixel of the photo is one of the screen, on any', () => {
    for (const ratio of RATIOS) {
      // 1 ÷ 1.7647 × 1.7647 is a hair less than 1.
      expect(screenZoom(1 / ratio, ratio)).toBe(1);
      expect(screenZoom(1000 / ratio / 1000, ratio)).toBe(1);
    }
    expect(screenZoom(1, 2)).toBe(2);
    expect(screenZoom(0.37, 1)).toBe(0.37);
    expect(screenZoom(0.9995, 1)).toBe(0.9995);
  });

  it.each(RATIOS)(
    'goes through every level up and down at %f pixels to a CSS pixel',
    (ratio) => {
      const steps = (from: number, by: 1 | -1) => {
        const zooms = [from];
        for (;;) {
          const zoom = zooms[zooms.length - 1];
          const next = nextZoom(zoom, by);
          if (next === zoom) return zooms;
          // Kept in CSS pixels, as the view is, and read back.
          zooms.push(screenZoom(next / ratio, ratio));
        }
      };
      const least = ZOOM_LEVELS[0];
      const most = ZOOM_LEVELS[ZOOM_LEVELS.length - 1];
      expect(steps(least, 1)).toEqual(ZOOM_LEVELS);
      expect(steps(most, -1)).toEqual([...ZOOM_LEVELS].reverse());
      expect([least, most]).toEqual([0.02, 128]);
    },
  );

  it.each(RATIOS)(
    'ends at 2 % and 12,800 % of the screen at %f pixels to a CSS pixel',
    (ratio) => {
      const at = (zoom: number) =>
        screenZoom(
          zoomAt(FIT_VIEW, zoom, area, image, undefined, ratio).zoom ?? 0,
          ratio,
        );
      expect(at(1e6)).toBe(128);
      expect(at(1e-6)).toBe(0.02);
      expect(at(1 / ratio)).toBe(1);
    },
  );

  it('stays as it is when the picture is moved, past the end of another screen too', () => {
    // 12,800 % on a screen of 1 is 25,600 % on one of 2: it doesn't jump.
    const view = { zoom: 128, center: { x: 0.5, y: 0.5 } };
    expect(panBy(view, 10, 0, area, image).zoom).toBe(128);
  });
});

describe('where the picture falls between the screen’s pixels', () => {
  const ORIGINS = [
    { left: 0, top: 48 },
    { left: 12.3, top: 48.5 },
  ];

  it.each(RATIOS)(
    'is on whole ones, less than one from where it was, at %f to a CSS pixel',
    (ratio) => {
      for (const origin of ORIGINS) {
        for (const left of [-1019.5, -501.75, 129.5, 0.2, 77]) {
          const box = { left, top: -left / 3, width: 400, height: 300 };
          const put = onPixels(box, origin, ratio);
          for (const side of ['left', 'top'] as const) {
            const at = (origin[side] + put[side]) * ratio;
            expect(Math.abs(at - Math.round(at))).toBeLessThan(1e-6);
            expect(Math.abs(put[side] - box[side]) * ratio).toBeLessThan(0.51);
          }
          expect(put).toMatchObject({ width: 400, height: 300 });
        }
      }
    },
  );

  it.each(RATIOS)(
    'is drawn out to whole ones where a side of the stage cuts it, at %f',
    (ratio) => {
      for (const origin of ORIGINS) {
        const pane = { left: 480.25, top: 0, width: 472.5, height: 752.3 };
        const out = outToPixels(pane, origin, ratio);
        const ends = (box: typeof pane) => [
          box.left,
          box.top,
          box.left + box.width,
          box.top + box.height,
        ];
        const by = ends(out).map((end, i) => (end - ends(pane)[i]) * ratio);
        for (const [i, off] of by.entries()) {
          const outward = i < 2 ? -off : off;
          expect(outward).toBeGreaterThan(-0.002);
          expect(outward).toBeLessThan(1);
        }
        ends(out).forEach((end, i) => {
          const at = (end + (i % 2 ? origin.top : origin.left)) * ratio;
          expect(Math.abs(at - Math.round(at))).toBeLessThan(1e-6);
        });
      }
      // On one already it stays, read as a float a hair more or less.
      const whole = { left: 7 / ratio + 1e-9, top: 0, width: 5, height: 5 };
      expect(
        outToPixels(whole, { left: 0, top: 0 }, ratio).left * ratio,
      ).toBeCloseTo(7, 6);
    },
  );

  it('takes as many as between the two it begins and ends on', () => {
    // 746.67 px from 0.5: the browser puts it on 1 to 747.
    expect(pixelsFrom(0.5, 746.67, 1)).toBe(pixelAt(747.17, 1) - 1);
    expect(pixelsFrom(0.5, 746.67, 1)).toBe(746);
    expect(pixelsFrom(0.2, 0.1, 1)).toBe(1);
  });

  it('adds up small pushes, though each is less than half a pixel', () => {
    let view = zoomAt(FIT_VIEW, 1, area, image);
    const origin = { left: 0, top: 0 };
    const start = onPixels(boxOf(view, area, image), origin, 1);
    for (let i = 0; i < 40; i++) view = panBy(view, 0.3, -0.2, area, image);
    const end = onPixels(boxOf(view, area, image), origin, 1);
    expect(end.left - start.left).toBe(12);
    expect(end.top - start.top).toBe(-8);
  });

  it('fits what is turned, and pans it the way the hand goes', () => {
    const turned = turnTo(FIT_VIEW, 90, area, image);
    expect(turned.turn).toBe(90);
    // 1200 × 1600 as it is seen, in 800 × 600.
    expect(scaleOf(turned, area, image)).toBeCloseTo(600 / 1600);
    const zoomed = { ...turned, zoom: 1 };
    const before = boxOf(zoomed, area, image);
    const after = boxOf(panBy(zoomed, 40, 0, area, image), area, image);
    // To the right on the screen is up the picture turned clockwise.
    expect(after.left - before.left).toBeCloseTo(0);
    expect(after.top - before.top).toBeCloseTo(-40);
  });

  it('keeps the point under the fingers as it turns and as it zooms', () => {
    const middle = { x: 424, y: 324 };
    const at = { x: 300, y: 200 };
    const under = (view: Parameters<typeof boxOf>[0]) => {
      const box = boxOf(view, area, image);
      const flat = flatPoint(at, middle, turnOf(view));
      return [(flat.x - box.left) / box.width, (flat.y - box.top) / box.height];
    };
    const start = zoomAt(FIT_VIEW, 1, area, image);
    const turned = turnTo(start, 37, area, image, { at });
    const [x, y] = under(start);
    expect(under(turned)[0]).toBeCloseTo(x);
    expect(under(turned)[1]).toBeCloseTo(y);
    const mirrored = flipped(turned);
    const [a, b] = under(mirrored);
    const closer = zoomAt(mirrored, 2, area, image, at);
    expect(under(closer)[0]).toBeCloseTo(a);
    expect(under(closer)[1]).toBeCloseTo(b);
    expect(closer.flipped).toBe(true);
  });

  it('lands on a quarter turn, or goes by steps; fitted again, stays turned', () => {
    expect(turnTo(FIT_VIEW, 88, area, image).turn).toBe(90);
    expect(turnTo(FIT_VIEW, 88, area, image, { lands: false }).turn).toBe(88);
    expect(turnTo(FIT_VIEW, 40, area, image, { steps: 15 }).turn).toBe(45);
    const view = turnTo(zoomAt(FIT_VIEW, 1, area, image), 30, area, image);
    expect(fitted(view)).toEqual({ ...FIT_VIEW, turn: 30 });
    expect(flipped(flipped(view))).toEqual({ ...view, flipped: false });
  });
});
