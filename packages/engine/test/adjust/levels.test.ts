import { describe, expect, it } from 'vitest';
import {
  clipRange,
  isNeutralLevels,
  type LevelsSettings,
  levelOf,
  levelsBounds,
  lumaLevel,
} from '../../src/adjust/levels';
import { COLORS, finite } from './past-white';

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

  it('goes on past its input points, where Photoshop’s 8 bits clip (RT-127)', () => {
    const settings = { ...MANUAL, black: 20, white: 200, outputBlack: 10 };
    const [bounds] = levelsBounds(settings, null, 1);
    expect(levelOf(5, bounds, settings)).toBeCloseTo(10 - (245 * 15) / 180, 9);
    expect(levelOf(240, bounds, settings)).toBeCloseTo(
      10 + (245 * 220) / 180,
      9,
    );
    expect(levelOf(110, bounds, settings)).toBeCloseTo(10 + 245 * 0.5, 6);
  });

  it('takes each channel through its own first, then all of them', () => {
    const settings: LevelsSettings = {
      ...MANUAL,
      black: 20,
      redBlack: 100,
      redOutputWhite: 200,
      blueGamma: 2,
    };
    const [bounds] = levelsBounds(settings, null, 1);
    const all = (v: number) => ((v - 20) * 255) / 235;
    expect(levelOf(177.5, bounds, settings, 0)).toBeCloseTo(all(100), 9);
    expect(levelOf(177.5, bounds, settings, 1)).toBeCloseTo(all(177.5), 9);
    expect(levelOf(63.75, bounds, settings, 2)).toBeCloseTo(all(127.5), 9);
    expect(isNeutralLevels([[0, 255]], { ...MANUAL, blueGamma: 2 })).toBe(
      false,
    );
    // The automatic ones are found for each channel: no other on top.
    expect(levelOf(177.5, bounds, { ...settings, auto: true }, 0)).toBeCloseTo(
      all(177.5),
      9,
    );
  });

  it('stops at its points, as Photoshop’s 8 bits do, where it is to hold', () => {
    const settings = {
      ...MANUAL,
      black: 20,
      white: 200,
      outputBlack: 10,
      outputWhite: 230,
      hold: true,
    };
    const [bounds] = levelsBounds(settings, null, 1);
    expect(levelOf(5, bounds, settings)).toBe(10);
    expect(levelOf(240, bounds, settings)).toBe(230);
    expect(isNeutralLevels([[0, 255]], { ...MANUAL, hold: true })).toBe(false);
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

describe('Levels past black and white (RT-127)', () => {
  /** A 0–1 value (or past it) through levels set in 0–255. */
  const level = (v: number, settings: Partial<LevelsSettings>) => {
    const all = { ...MANUAL, ...settings };
    return levelOf(v * 255, [all.black, all.white], all) / 255;
  };

  it('carries on past the white point, so up and down again gives the highlights back', () => {
    for (const v of [0.5, 1, 1.4, 2.5, 4]) {
      const up = level(v, { white: 200 });
      expect(up).toBeCloseTo((v * 255) / 200, 9);
      expect(level(up, { outputWhite: 200 })).toBeCloseTo(v, 9);
    }
  });

  it('keeps going below the black point too', () => {
    const settings = { black: 20, white: 200, outputBlack: 10 };
    expect(level(0, settings)).toBeLessThan(level(5 / 255, settings));
    expect(level(-0.5, settings)).toBeLessThan(level(0, settings));
  });

  it('bends the midtones by the gamma, mirrored below black and straight on past white', () => {
    // Odd round black: what is below black bends as what is above it.
    expect(level(-0.3, { gamma: 2 })).toBeCloseTo(-level(0.3, { gamma: 2 }), 9);
    // Past white the line it is on at white: slope 1/gamma.
    expect(level(3, { gamma: 2 })).toBeCloseTo(1 + 0.5 * 2, 9);
    for (const v of [-0.7, -0.01, 0.2, 0.9, 1.6, 3.5]) {
      const back = level(level(v, { gamma: 2 }), { gamma: 0.5 });
      expect(back).toBeCloseTo(v, 9);
    }
    for (const gamma of [0.1, 0.5, 1.7, 9.99]) {
      for (const color of COLORS) {
        expect(finite(color.map((v) => level(v, { gamma })))).toBe(true);
      }
    }
  });
});
