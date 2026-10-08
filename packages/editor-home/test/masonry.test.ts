import { describe, expect, it } from 'vitest';

import {
  cardHeight,
  columnWidth,
  GAP,
  lanesFor,
} from '../src/widgets/home-screen/lib/masonry';

describe('the masonry', () => {
  it('has the design’s four columns, fewer when narrow', () => {
    expect(lanesFor(1152)).toBe(4);
    expect(lanesFor(700)).toBe(3);
    expect(lanesFor(358)).toBe(2);
  });

  it('shares the width between columns and gaps', () => {
    expect(columnWidth(1152, 4)).toBe((1152 - 3 * GAP) / 4);
    expect(columnWidth(10, 4)).toBe(0);
  });

  it('keeps each picture’s shape, within reason', () => {
    expect(cardHeight(273, 4 / 5)).toBe(341);
    expect(cardHeight(273, 1)).toBe(273);
    expect(cardHeight(273, 10)).toBe(137);
    expect(cardHeight(273, 0.1)).toBe(546);
    expect(cardHeight(273, Number.NaN)).toBe(273);
  });
});
