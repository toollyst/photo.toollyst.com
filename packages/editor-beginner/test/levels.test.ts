import { describe, expect, test } from 'vitest';

import {
  autoLevels,
  gammaAt,
  type LevelKey,
  type Levels,
  midtonesAt,
  whiteOf,
  withinLevels,
} from '../src/shared/lib/levels';
import { splitWithin } from '../src/shared/lib/splits';

const levels = (more: Partial<Levels> = {}): Levels => ({
  black: 0,
  white: 255,
  gamma: 1,
  outputBlack: 0,
  outputWhite: 255,
  ...more,
});
const put = (from: Levels, key: LevelKey, to: number) =>
  withinLevels(from, key, to);

describe('the levels’ handles', () => {
  test('black stops a level under white, and white a level over black', () => {
    const now = levels({ black: 100, white: 120 });
    expect(put(now, 'black', 119)).toBe(119);
    expect(put(now, 'black', 200)).toBe(119);
    expect(put(now, 'white', 101)).toBe(101);
    expect(put(now, 'white', 30)).toBe(101);
    // The ends the layer itself has.
    expect(put(levels(), 'black', 254)).toBe(250);
    expect(put(levels(), 'white', 0)).toBe(5);
    expect(put(levels(), 'black', -8)).toBe(0);
    expect(put(now, 'black', 60.4)).toBe(60);
  });

  test('the output’s two may pass each other: that turns the tones over', () => {
    const now = levels({ outputBlack: 40, outputWhite: 90 });
    expect(put(now, 'outputBlack', 200)).toBe(200);
    expect(put(now, 'outputWhite', 10)).toBe(10);
    expect(put(now, 'outputWhite', 300)).toBe(255);
  });

  test('white set under black by an agent stands where the engine counts it', () => {
    const crossed = levels({ black: 200, white: 90 });
    expect(whiteOf(crossed)).toBe(201);
    expect(put(crossed, 'black', 150)).toBe(150);
    expect(put(crossed, 'black', 240)).toBe(200);
  });

  test('the midtones’ handle is over the tone that becomes middle gray', () => {
    expect(midtonesAt(levels())).toBeCloseTo(127.5);
    const now = levels({ black: 50, white: 150, gamma: 2 });
    // ((x − 50) / 100) ^ (1 / 2) = 0.5
    expect(midtonesAt(now)).toBeCloseTo(75);
    expect(gammaAt(now, 75)).toBeCloseTo(2);
    expect(gammaAt(now, 100)).toBeCloseTo(1);
    // Past either end it stays within what the layer takes.
    expect(gammaAt(now, 0)).toBe(9.99);
    expect(gammaAt(now, 400)).toBe(0.1);
  });

  test('Auto leaves half a percent of the pixels past each end, within the layer’s own', () => {
    const luma = new Uint32Array(256);
    luma[3] = 4;
    luma[40] = 496;
    luma[200] = 496;
    luma[230] = 4;
    expect(autoLevels(luma, 1000)).toEqual({ black: 40, white: 200 });
    const bright = new Uint32Array(256);
    bright[252] = 500;
    bright[254] = 500;
    expect(autoLevels(bright, 1000)).toEqual({ black: 250, white: 254 });
  });
});

describe('where the curve’s ranges part', () => {
  test('each stays a step clear of its neighbors', () => {
    expect(splitWithin([25, 50, 75], 1, 60)).toBe(60);
    expect(splitWithin([25, 50, 75], 1, 90)).toBe(74);
    expect(splitWithin([25, 50, 75], 1, 10)).toBe(26);
    expect(splitWithin([25, 50, 75], 0, 2)).toBe(10);
    expect(splitWithin([25, 50, 75], 2, 99.6)).toBe(90);
    // Two an agent left in one place part again as either is moved.
    expect(splitWithin([20, 20, 75], 0, 40)).toBe(19);
    expect(splitWithin([20, 20, 75], 1, 5)).toBe(21);
  });
});
