import { describe, expect, test } from 'vitest';

import {
  type Geometry,
  placedView,
  roundOf,
  styleOf,
} from '../src/widgets/beginner-stage/lib/over-place';

/*
 * Where a canvas over the picture goes: on the pixels of the screen the
 * picture's own is on, wherever between them the stage laid it out.
 */

type Box = Geometry['picture'];

const size = { width: 1200, height: 800 };
const stage = { left: 0, top: 48, width: 960, height: 700 };
const RATIOS = [1, 1.25, 1.5, 1.75, 2, 2.625, 3];

/** A picture `zoom` CSS px to one of its own, at a place of the screen. */
const at = (left: number, top: number, zoom: number) => ({
  left,
  top,
  width: size.width * zoom,
  height: size.height * zoom,
});

describe('a canvas over the picture', () => {
  test.each(RATIOS)(
    'at %f pixels of the screen to a CSS px begins and ends with it on whole ones',
    (ratio) => {
      for (const off of [0, 0.03, 0.3125, 0.5, 0.97]) {
        for (const zoom of [0.6111, 0.7371]) {
          const picture = at(20 + off, 60 + off, zoom);
          const view = placedView({ picture, stage, ratio }, size);
          if (!view) throw new Error('no view');
          const { edge, place } = view;
          // As far past it on every side, in whole pixels of both kinds.
          expect(Number.isInteger(place.room)).toBe(true);
          expect(place.room).toBeGreaterThanOrEqual(2);
          const past = place.room * ratio;
          expect(past).toBeCloseTo(Math.round(past), 6);
          expect(place).toMatchObject({ left: 0, top: 0, width: 1, height: 1 });
          expect(edge.left).toBeCloseTo(past, 6);
          expect(edge.top).toBeCloseTo(past, 6);
          // As many as the picture is put on.
          const put = (start: number, long: number) =>
            Math.round((start + long) * ratio) - Math.round(start * ratio);
          const wide = put(picture.left, picture.width);
          const high = put(picture.top, picture.height);
          expect([edge.width, edge.height]).toEqual([
            wide + 2 * past,
            high + 2 * past,
          ]);
          expect(size.width * edge.scaleX).toBeCloseTo(wide, 6);
          expect(size.height * edge.scaleY).toBeCloseTo(high, 6);
        }
      }
    },
  );

  test('moved by whole pixels of the screen, all of it on the stage, it is drawn the same', () => {
    const drawn = [0.2, 0.7, 7.2].map(
      (by) =>
        placedView(
          { picture: at(20 + by, 60 + by, 0.7), stage, ratio: 2 },
          size,
        )?.edge,
    );
    expect(drawn[1]).toEqual(drawn[0]);
    expect(drawn[2]).toEqual(drawn[0]);
  });

  test('a pixel of the picture to one of the screen stays that, some of it off the stage', () => {
    for (const left of [-300.4, -300.5, -300.61, 100.4, 100.61]) {
      const view = placedView(
        { picture: at(left, -40.3, 1), stage, ratio: 1 },
        size,
      );
      if (!view) throw new Error('no view');
      const { edge, place } = view;
      expect(edge.scaleX).toBeGreaterThanOrEqual(1);
      expect(edge.scaleX).toBeLessThan(1.001);
      const cut = Math.max(0, -left);
      expect(edge.left).toBeCloseTo(2 - cut * edge.scaleX, 6);
      expect(place.left * size.width).toBeCloseTo(cut, 6);
      // To its right edge, or the stage's.
      const shown = Math.min(size.width, stage.width - left) - cut;
      expect(place.width * size.width).toBeCloseTo(shown, 6);
      expect(edge.left + size.width * edge.scaleX).toBeGreaterThanOrEqual(
        edge.width - 2 - 1e-6,
      );
    }
  });

  test('begun right between two pixels, it is as many as the browser puts it on', () => {
    // Read as a float, 99.5 of the screen's pixels is a hair less.
    const [ratio, left] = [1.25, Math.fround(99.5 / 1.25)];
    expect(left * ratio).toBeLessThan(99.5);
    const picture = { left, top: 60, width: 400.2 / ratio, height: 100 };
    const view = placedView({ picture, stage, ratio }, size);
    // From 100, the later of two as near, to 500.
    expect(view && view.edge.width - 2 * view.place.room * ratio).toBe(400);
  });

  test('with none of it on the stage there is none', () => {
    const picture = at(1000, 60, 0.7);
    expect(placedView({ picture, stage, ratio: 2 }, size)).toBeNull();
  });

  test('its place is of the picture’s box, so it is rounded as that is', () => {
    const all = { left: 0, top: 0, width: 1, height: 1, room: 2 };
    const { left, width } = styleOf(all);
    expect(left).toBe('calc(0% + -2px)');
    expect(width).toMatch(/^calc\(100% \+ 4\.0\d+px\)$/);
  });
});

describe('what is round a canvas over the picture', () => {
  /** Its corners on the screen, in CSS px: all round, then the canvas's. */
  const cornersOf = (path: string, { left, top, width, height }: Box) => {
    const all = [...path.matchAll(/calc\((\S+)% \+ (\S+)px\)/g)].map(
      ([, share, px], i) =>
        i % 2
          ? top + (Number(share) / 100) * height + Number(px)
          : left + (Number(share) / 100) * width + Number(px),
    );
    expect(all).toHaveLength(20);
    const sides = (of: number[]) => {
      const xs = of.filter((_, i) => i % 2 === 0);
      const ys = of.filter((_, i) => i % 2);
      return {
        left: Math.min(...xs),
        top: Math.min(...ys),
        right: Math.max(...xs),
        bottom: Math.max(...ys),
      };
    };
    return { round: sides(all.slice(0, 10)), hole: sides(all.slice(10)) };
  };

  test.each(RATIOS)(
    'ends on the pixel where that begins, at %f pixels of the screen to a CSS px',
    (ratio) => {
      // A page is laid out by 1/64 of the screen's pixels, and read as floats.
      const laid = (at: number) =>
        Math.fround(Math.floor(at * ratio * 64 + 1e-6) / 64 / ratio);
      for (const off of [0, 0.03, 0.3125, 0.4, 0.5, 0.97]) {
        const picture = at(laid(off - 300.3), laid(off - 200.7), 1.11);
        const over = {
          left: laid(off - 2),
          top: laid(off + 61.2),
          right: laid(off + 712.6),
          bottom: laid(off + 480.9),
        };
        const { round, hole } = cornersOf(
          roundOf(over, picture, ratio),
          picture,
        );
        for (const side of ['left', 'top', 'right', 'bottom'] as const) {
          // The browser puts the canvas's edges on the nearest.
          const put = Math.floor(over[side] * ratio + 0.501);
          expect(hole[side] * ratio).toBeCloseTo(put, 2);
        }
        // Past the picture all round: its own last pixels are not cut in two.
        expect(round.left).toBeLessThan(picture.left - 1);
        expect(round.top).toBeLessThan(picture.top - 1);
        expect(round.right).toBeGreaterThan(picture.left + picture.width + 1);
        expect(round.bottom).toBeGreaterThan(picture.top + picture.height + 1);
      }
    },
  );
});
