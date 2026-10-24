import { describe, expect, it } from 'vitest';

import {
  type InkShift,
  SELECTIVE_COLORS,
  type SelectiveColor,
  selectiveColorOf,
  selectiveShifts,
} from '../../src/adjust/selective-color';
import { COLORS, finite } from './past-white';

/*
 * Selective Color in floats, as the GPU works it out, on colors past 0–1
 * (RT-132): no channel pushed below black, removing an ink never lowers
 * its channel, and light past white stays past white.
 */

const NONE: InkShift = { cyan: 0, magenta: 0, yellow: 0, black: 0 };
const INKS = ['cyan', 'magenta', 'yellow'] as const;

const shifted = (
  color: readonly number[],
  shifts: Partial<Record<SelectiveColor, Partial<InkShift>>>,
  relative: boolean,
) =>
  selectiveColorOf(
    color,
    selectiveShifts({
      colors: Object.fromEntries(
        Object.entries(shifts).map(([k, v]) => [k, { ...NONE, ...v }]),
      ),
      relative,
    }),
    relative,
  );

/** The same shift for every color. */
const everywhere = (shift: Partial<InkShift>) =>
  Object.fromEntries(SELECTIVE_COLORS.map((color) => [color, shift]));

describe('Selective Color past white (RT-132)', () => {
  it('changes a color within 0–1 as it did', () => {
    const out = shifted(
      [0.8, 0.4, 0.3],
      { reds: { cyan: 40, black: 20 } },
      true,
    );
    // Reds weigh 0.4 here; relative ink is what each channel lacks of white.
    const k = 0.2;
    const expected = [0.8, 0.4, 0.3].map((v, c) => {
      const ink = c === 0 ? 0.4 : 0;
      const change = Math.max(
        -v,
        Math.min(1 - v, ((-1 - ink) * k - ink) * (1 - v)),
      );
      return v + change * 0.4;
    });
    out.forEach((v, c) => {
      expect(v).toBeCloseTo(expected[c], 12);
    });
  });

  it('takes no ink away from light past white, so removing cyan never lowers red', () => {
    expect(shifted([3, 3, 3], { whites: { cyan: -50 } }, true)[0]).toBe(3);
    for (const relative of [true, false]) {
      for (const [channel, ink] of INKS.entries()) {
        for (const color of COLORS) {
          const out = shifted(color, everywhere({ [ink]: -60 }), relative);
          expect(out[channel]).toBeGreaterThanOrEqual(color[channel] - 1e-12);
        }
      }
    }
  });

  it('takes as much of the light past white as of white, so it stays past white', () => {
    // Half of white's red, and half of three times white's.
    expect(shifted([3, 3, 3], { whites: { cyan: 50 } }, false)).toEqual([
      1.5, 3, 3,
    ]);
    expect(shifted([1, 1, 1], { whites: { cyan: 50 } }, false)[0]).toBeCloseTo(
      0.5,
      12,
    );
  });

  it('never pushes a channel below black, however many colors a pixel holds', () => {
    const all = everywhere({
      cyan: 100,
      magenta: 100,
      yellow: 100,
      black: 100,
    });
    for (const relative of [true, false]) {
      for (const color of COLORS) {
        const out = shifted(color, all, relative);
        expect(finite(out)).toBe(true);
        out.forEach((v, c) => {
          expect(v).toBeGreaterThanOrEqual(Math.min(0, color[c]) - 1e-12);
        });
      }
    }
  });
});
