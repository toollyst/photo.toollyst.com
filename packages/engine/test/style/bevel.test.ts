import { describe, expect, it } from 'vitest';

import type { Alpha } from '../../src/style/alpha';
import { type BevelStyle, bevelMasks, satinMask } from '../../src/style/bevel';

const S = 60;

/** A square from 15 to 45 on a 60 × 60 picture. */
function square(): Alpha {
  const data = new Uint8ClampedArray(S * S);
  for (let y = 15; y < 45; y++) {
    for (let x = 15; x < 45; x++) data[y * S + x] = 255;
  }
  return { data, width: S, height: S };
}

const at = (alpha: Alpha, x: number, y: number) => alpha.data[y * S + x];

const BEVEL: BevelStyle = {
  kind: 'inner',
  technique: 'smooth',
  depth: 100,
  down: false,
  size: 10,
  soften: 0,
  angle: 90,
  altitude: 30,
  highlightColor: '#ffffff',
  highlightOpacity: 75,
  shadowColor: '#000000',
  shadowOpacity: 75,
  highlightBlend: 'screen',
  shadowBlend: 'multiply',
  contour: 'linear',
  gloss: 'linear',
};

// unit: 0.6 px per % on a 60 px side, so a size of 10 is 6 px.
const UNIT = 0.6;

describe('bevel & emboss', () => {
  it('an inner bevel lights the top edge and shades the bottom, inside only', () => {
    for (const technique of ['smooth', 'chisel'] as const) {
      const { highlight, shadow } = bevelMasks(
        square(),
        { ...BEVEL, technique },
        UNIT,
      );
      expect(at(highlight, 30, 17), technique).toBeGreaterThan(60);
      expect(at(shadow, 30, 42), technique).toBeGreaterThan(60);
      expect(at(highlight, 30, 30), technique).toBe(0);
      expect(at(shadow, 30, 30), technique).toBe(0);
      expect(at(highlight, 30, 12), technique).toBe(0);
    }
  });

  it('down swaps the light and shade; outer shows outside only', () => {
    const down = bevelMasks(square(), { ...BEVEL, down: true }, UNIT);
    expect(at(down.shadow, 30, 17)).toBeGreaterThan(60);
    const outer = bevelMasks(square(), { ...BEVEL, kind: 'outer' }, UNIT);
    expect(at(outer.highlight, 30, 30) + at(outer.shadow, 30, 30)).toBe(0);
    expect(
      at(outer.shadow, 30, 12) + at(outer.highlight, 30, 12),
    ).toBeGreaterThan(30);
  });

  it('emboss shows both sides of the edge', () => {
    const { highlight, shadow } = bevelMasks(
      square(),
      { ...BEVEL, kind: 'emboss' },
      UNIT,
    );
    expect(at(highlight, 30, 16) + at(shadow, 30, 16)).toBeGreaterThan(30);
    expect(at(highlight, 30, 13) + at(shadow, 30, 13)).toBeGreaterThan(30);
  });
});

describe('satin', () => {
  it('sheens inside the shape and never outside', () => {
    const mask = satinMask(
      square(),
      {
        color: '#000000',
        opacity: 50,
        blend: 'multiply',
        angle: 19,
        distance: 8,
        size: 10,
        invert: false,
      },
      UNIT,
    );
    expect(Math.max(...mask.data)).toBeGreaterThan(40);
    expect(at(mask, 5, 5)).toBe(0);
  });
});
