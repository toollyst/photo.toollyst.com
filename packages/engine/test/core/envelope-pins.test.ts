import { describe, expect, it } from 'vitest';

import { envelopeMap, pinsMap } from '../../src/core/place/envelope';
import { normalizeValue, prop } from '../../src/schema';

describe('Puppet Warp pins as an envelope', () => {
  it('leaves the box as it is when no pin moved', () => {
    expect(
      pinsMap([{ from: [0.2, 0.5], to: [0.2, 0.5] }], 'rigid', 1, 2),
    ).toBeNull();
  });

  it('takes each pin where it went, and bends the rest round them', () => {
    const map = envelopeMap(
      {
        pins: [
          { from: [0, 0.5], to: [0, 0.5] },
          { from: [1, 0.5], to: [1, 0] },
        ],
        mode: 'rigid',
      },
      2,
    );
    if (!map) throw new Error('no map');
    const [x, y] = map(1, 0.5);
    expect(x).toBeCloseTo(1);
    expect(y).toBeCloseTo(0);
    expect(map(0, 0.5)[1]).toBeCloseTo(0.5);
    // Halfway, it rises some of the way.
    const middle = map(0.5, 0.5)[1];
    expect(middle).toBeLessThan(0.5);
    expect(middle).toBeGreaterThan(0);
  });

  it('turns the box rigidly in its true proportions', () => {
    // A box twice as wide as high, its two ends' pins turned a quarter round
    // its middle: the ends now stand one above the other.
    const map = pinsMap(
      [
        { from: [0, 0.5], to: [0.5, 1.5] },
        { from: [1, 0.5], to: [0.5, -0.5] },
      ],
      'rigid',
      1,
      2,
    );
    if (!map) throw new Error('no map');
    // A point a quarter along goes half way up, as the box turns.
    const [x, y] = map(0.75, 0.5);
    expect(x).toBeCloseTo(0.5);
    expect(y).toBeCloseTo(0);
  });

  it('keeps pins far past a thin box, and a picture’s strokes where a crop leaves them', () => {
    const pins = [{ erase: false, size: 1, points: [1, 0.5, 1, -2.5] }];
    const inBox = prop.strokes({ label: 'Pins', default: [], inBox: true });
    const onPicture = prop.strokes({ label: 'Strokes', default: [] });
    expect(
      (normalizeValue(inBox, pins) as { points: number[] }[])[0].points,
    ).toEqual([1, 0.5, 1, -2.5]);
    expect(
      (normalizeValue(onPicture, pins) as { points: number[] }[])[0].points,
    ).toEqual([1, 0.5, 1, -2.5]);
  });
});
