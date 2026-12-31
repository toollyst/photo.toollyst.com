import { describe, expect, it } from 'vitest';
import { strokeDabs } from '../../src/brush/dabs';
import { normalizeStroke, STROKE_SIZE } from '../../src/core/path/stroke';
import { brushPixels } from '../../src/retouch/strokes';

/** The largest picture Photoshop keeps (PSB): 300,000 px a side. */
const LARGEST = 300_000;

const dot = (size: number) =>
  normalizeStroke({ points: [0.5, 0.5], size, erase: false });

describe('brush size', () => {
  it('goes under a pixel on the largest picture, as Photoshop’s 1 px brush', () => {
    const smallest = dot(0);
    expect(smallest?.size).toBe(STROKE_SIZE.min);
    if (!smallest) throw new Error('no stroke');
    expect(brushPixels(smallest, LARGEST, LARGEST)).toBeLessThanOrEqual(1);
    // 24 MP: 4000 px on the shorter side, where 0.1% was the floor (4 px).
    expect(brushPixels(smallest, 6000, 4000)).toBeLessThanOrEqual(1);
    const [first] = strokeDabs(smallest, LARGEST, LARGEST);
    expect(first?.size).toBeLessThanOrEqual(1);
  });

  it('reaches 5000 px on any picture shorter than that, as Photoshop’s largest brush', () => {
    const largest = dot(Number.MAX_SAFE_INTEGER);
    expect(largest?.size).toBe(STROKE_SIZE.max);
    if (!largest) throw new Error('no stroke');
    for (const side of [1, 2, 100, 1000, 4000, 4999]) {
      expect(brushPixels(largest, side * 2, side)).toBeGreaterThanOrEqual(5000);
    }
    // 5000 px on 24 MP is 125% of the shorter side.
    expect(dot(125)?.size).toBe(125);
  });

  it('keeps the sizes stored documents have', () => {
    for (const size of [0.1, 0.5, 2, 8, 40, 100]) {
      expect(dot(size)?.size).toBe(size);
    }
    expect(dot(0.0003)?.size).toBe(0.0003);
  });
});

describe('what a retouching stroke keeps', () => {
  const kept = (more: Record<string, unknown>) =>
    normalizeStroke({ points: [0.5, 0.5], size: 2, erase: false, ...more });

  it('is which place it found, only of a place', () => {
    const from = { x: 0.2, y: 0.3 };
    expect(kept({ from, found: 2 })).toMatchObject({ from, found: 2 });
    expect(kept({ found: 2 })).not.toHaveProperty('found');
    expect(kept({ from, found: 0 })).not.toHaveProperty('found');
  });

  it('is what it does to which tones', () => {
    expect(kept({ tone: 'burn', range: 'shadows', cover: 15 })).toMatchObject({
      tone: 'burn',
      range: 'shadows',
      cover: 15,
    });
    expect(kept({ tone: 'sharpen', range: 'all' })).toEqual(kept({}));
  });
});
