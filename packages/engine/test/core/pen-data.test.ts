import { describe, expect, it } from 'vitest';

import { calligraphicStroke } from '../../src/core/path-brushes';
import {
  MAX_PEN_SAMPLES,
  normalizePenSamples,
  penReading,
  penSamplesAlong,
} from '../../src/core/pen-data';
import type { PathData, PathXY } from '../../src/core/vector-path';

/** Whether a point is inside the pieces (nonzero). */
function covers(pieces: PathData, { x, y }: PathXY): boolean {
  let sum = 0;
  for (const { points } of pieces) {
    points.forEach((a, i) => {
      const b = points[(i + 1) % points.length];
      const side = (b.x - a.x) * (y - a.y) - (x - a.x) * (b.y - a.y);
      if (a.y <= y) {
        if (b.y > y && side > 0) sum++;
      } else if (b.y <= y && side < 0) sum--;
    });
  }
  return sum !== 0;
}

describe('what a pen said along a line', () => {
  it('keeps samples in order, each in its range, and no more than it may', () => {
    expect(
      normalizePenSamples([
        { at: 80, pressure: 2, bearing: 400 },
        { at: -5, tilt: 0.5 },
        { at: 50 },
        'no',
      ]),
    ).toEqual([
      { at: 0, tilt: 0.5 },
      { at: 80, pressure: 1, bearing: 180 },
    ]);
    const many = Array.from({ length: 1000 }, (_, i) => ({
      at: i / 10,
      pressure: 0.5,
    }));
    const kept = normalizePenSamples(many);
    expect(kept).toHaveLength(MAX_PEN_SAMPLES);
    expect(kept[0].at).toBe(0);
    expect(kept.at(-1)?.at).toBe(99.9);
  });

  it('reads as −1 to 1, straight between samples, held past the ends', () => {
    const samples = normalizePenSamples([
      { at: 20, pressure: 0 },
      { at: 80, pressure: 1, rotation: 90 },
    ]);
    const pressure = penReading(samples, 'pressure');
    expect(pressure?.(0)).toBe(-1);
    expect(pressure?.(0.5)).toBeCloseTo(0, 6);
    expect(pressure?.(1)).toBe(1);
    expect(penReading(samples, 'rotation')?.(0.3)).toBeCloseTo(0.5, 6);
    expect(penReading(samples, 'tilt')).toBeNull();
  });

  it('places each point drawn where it is along the line', () => {
    expect(
      penSamplesAlong([
        { x: 0, y: 0, pressure: 0.2 },
        { x: 30, y: 0, pressure: 0.5 },
        { x: 30, y: 10, pressure: 1 },
      ]),
    ).toEqual([
      { at: 0, pressure: 0.2 },
      { at: 75, pressure: 0.5 },
      { at: 100, pressure: 1 },
    ]);
    expect(
      penSamplesAlong([
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ]),
    ).toEqual([]);
  });

  it('makes a calligraphic nib thin where the pen was light, wide where hard', () => {
    const across: PathData = [
      {
        closed: false,
        points: [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
        ],
      },
    ];
    const pressure = penReading(
      normalizePenSamples([
        { at: 0, pressure: 0 },
        { at: 100, pressure: 1 },
      ]),
      'pressure',
    );
    // An upright nib 20 px tall, its size ±50% by pressure.
    const drawn = calligraphicStroke(across, {
      size: 20,
      angle: 90,
      roundness: 0.2,
      angleVary: 0,
      roundnessVary: 0,
      sizeVary: 0.5,
      seed: 1,
      by: { size: pressure ?? undefined },
    });
    // Light at the start: 10 px tall; hard at the end: 30 px tall.
    expect(covers(drawn, { x: 5, y: 4 })).toBe(true);
    expect(covers(drawn, { x: 5, y: 7 })).toBe(false);
    expect(covers(drawn, { x: 95, y: 13 })).toBe(true);
  });
});
