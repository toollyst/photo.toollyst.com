import { describe, expect, it } from 'vitest';

import {
  fromPixels,
  parseLength,
  toPixels,
} from '../../../src/core/graph/units';

describe('units', () => {
  it('turns print units into pixels at a resolution, and back', () => {
    expect(toPixels(1, 'in', 300)).toBe(300);
    expect(toPixels(210, 'mm', 300)).toBeCloseTo(2480.3, 1);
    expect(toPixels(2.54, 'cm', 100)).toBeCloseTo(100, 6);
    expect(toPixels(72, 'pt', 144)).toBeCloseTo(144, 6);
    expect(toPixels(6, 'pc')).toBeCloseTo(72, 6);
    expect(toPixels(50, '%', 72, 800)).toBe(400);
    expect(toPixels(50, '%')).toBe(null);
    expect(fromPixels(2480.315, 'mm', 300)).toBeCloseTo(210, 2);
    expect(fromPixels(400, '%', 72, 800)).toBe(50);
  });

  it('reads lengths as people write them', () => {
    expect(parseLength('210mm', 300)).toBeCloseTo(2480.3, 1);
    expect(parseLength(' 2 in ', 150)).toBe(300);
    expect(parseLength('300')).toBe(300);
    expect(parseLength(12)).toBe(12);
    expect(parseLength('25%', 72, 1000)).toBe(250);
    expect(parseLength('wide')).toBe(null);
  });
});
