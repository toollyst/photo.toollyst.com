import { tintOffsets } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import {
  DISC,
  hueAt,
  hueColor,
  spotOf,
  spotOfTint,
  tintAt,
} from '../src/shared/lib/wheel';

describe('a color’s place on the wheel', () => {
  test('is its hue round it and its strength out from the middle, there and back', () => {
    for (let hue = 0; hue < 360; hue += 13) {
      for (const saturation of [1, 20, 57, 100]) {
        const tint = { hue, saturation };
        const back = tintAt(spotOfTint(tint), { hue: 5, saturation: 5 });
        // A step of the strength is under a degree's width near the middle.
        expect(back.saturation).toBe(saturation);
        expect(back.hue).toBe(hue);
      }
    }
    expect(spotOfTint({ hue: 90, saturation: 100 }).y).toBeCloseTo(DISC, 6);
  });

  test('past the edge is the strongest; in the middle the hue stays', () => {
    const was = { hue: 210, saturation: 40 };
    expect(tintAt(spotOf(30, 2), was)).toEqual({ hue: 30, saturation: 100 });
    expect(tintAt({ x: 0, y: 0 }, was)).toEqual({ hue: 210, saturation: 0 });
    expect(hueAt({ x: 1, y: -0.000001 }, 90)).toBe(0);
  });

  test('one of the two alone moves when the other is kept', () => {
    const was = { hue: 90, saturation: 40 };
    const to = spotOf(120, DISC);
    expect(tintAt(to, was, 'saturation')).toEqual({ hue: 120, saturation: 40 });
    // As far as it is along the hue kept, none on its other side.
    expect(tintAt(to, was, 'hue')).toEqual({
      hue: 90,
      saturation: Math.round(Math.cos(Math.PI / 6) * 100),
    });
    expect(tintAt(spotOf(270, DISC), was, 'hue').saturation).toBe(0);
  });
});

test('the wheel’s pure colors, straight between each six, have the hue the engine tints with', () => {
  const hueOf = ([r, g, b]: readonly number[]) => {
    const max = Math.max(r, g, b);
    const range = max - Math.min(r, g, b);
    const sixth =
      max === r
        ? (g - b) / range
        : max === g
          ? (b - r) / range + 2
          : (r - g) / range + 4;
    return (sixth * 60 + 360) % 360;
  };
  for (let hue = 0; hue < 360; hue += 7) {
    expect(hueOf(tintOffsets(hue))).toBeCloseTo(hue, 6);
  }
  expect([0, 60, 120, 180, 240, 300, 360].map(hueColor)).toEqual([
    '#e61a1a',
    '#e6e61a',
    '#1ae61a',
    '#1ae6e6',
    '#1a1ae6',
    '#e61ae6',
    '#e61a1a',
  ]);
});
