import { describe, expect, test } from 'vitest';

import {
  placedView,
  roundOf,
  styleOf,
} from '../src/widgets/beginner-stage/lib/over-place';

/*
 * Where a canvas over the picture goes: on the pixels of the screen the
 * picture's own is on, wherever between them the stage laid it out.
 */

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

  test('with none of it on the stage there is none', () => {
    const picture = at(1000, 60, 0.7);
    expect(placedView({ picture, stage, ratio: 2 }, size)).toBeNull();
  });

  test('its place is of the picture’s box, so it is rounded as that is', () => {
    const all = { left: 0, top: 0, width: 1, height: 1, room: 2 };
    const { left, width } = styleOf(all);
    expect(left).toBe('calc(0% + -2px)');
    expect(width).toMatch(/^calc\(100% \+ 4\.0\d+px\)$/);
    // What is round it goes a px into it.
    expect(roundOf(all)).toContain('calc(0% + -1px) calc(100% + 1px)');
  });
});
