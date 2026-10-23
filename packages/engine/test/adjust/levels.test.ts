import { describe, expect, it } from 'vitest';
import {
  clipRange,
  isNeutralLevels,
  type LevelsSettings,
  levelOf,
  levelsBounds,
  lumaLevel,
} from '../../src/adjust/levels';

const MANUAL: LevelsSettings = {
  auto: false,
  perChannel: true,
  clip: 0.5,
  black: 0,
  white: 255,
  gamma: 1,
  outputBlack: 0,
  outputWhite: 255,
};

describe('Levels', () => {
  it('reads a gray as its own luma level', () => {
    for (let v = 0; v < 256; v++) expect(lumaLevel(v, v, v)).toBe(v);
    expect(lumaLevel(255, 0, 0)).toBe(54);
  });

  it('changes nothing at its defaults', () => {
    const bounds = levelsBounds(MANUAL, null, 1);
    expect(isNeutralLevels(bounds, MANUAL)).toBe(true);
    for (let v = 0; v < 256; v++) expect(levelOf(v, bounds[0], MANUAL)).toBe(v);
  });

  it('clips past its input points, as Photoshop does', () => {
    const settings = { ...MANUAL, black: 20, white: 200, outputBlack: 10 };
    const [bounds] = levelsBounds(settings, null, 1);
    expect(levelOf(5, bounds, settings)).toBe(10);
    expect(levelOf(240, bounds, settings)).toBe(255);
    expect(levelOf(110, bounds, settings)).toBeCloseTo(10 + 245 * 0.5, 6);
  });

  it('finds the points that clip a share of the pixels', () => {
    const histogram = new Uint32Array(256);
    histogram[10] = 5;
    histogram[30] = 90;
    histogram[240] = 5;
    expect(clipRange(histogram, 100, 4)).toEqual([10, 240]);
    // Everything left is one level: nothing to stretch.
    expect(clipRange(histogram, 100, 6)).toEqual([0, 255]);
    histogram[200] = 90;
    expect(clipRange(histogram, 190, 3)).toEqual([30, 200]);
  });
});
