import { describe, expect, it } from 'vitest';

import { EYES, matrixOf } from '../src/features/seen-as/model/eyes';

describe('colors by eyes without one kind of cones', () => {
  it('leave grays as they are: each row adds up to one', () => {
    for (const rows of Object.values(EYES))
      for (const row of rows) {
        expect(row.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 4);
      }
  });

  it('are an SVG matrix of four rows of five', () => {
    expect(matrixOf('protan').split(' ')).toHaveLength(20);
    expect(matrixOf('protan').split(' ').slice(15)).toEqual([
      '0',
      '0',
      '0',
      '1',
      '0',
    ]);
  });
});
