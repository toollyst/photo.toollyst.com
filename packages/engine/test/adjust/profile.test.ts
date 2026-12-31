import { describe, expect, it } from 'vitest';

import {
  applyProfile,
  lookOf,
  PROFILES,
  profileColor,
  profileTable,
} from '../../src/adjust/profile';
import {
  LINEAR_OF_BYTE,
  oklabOf,
  toLinear,
  toSrgb,
} from '../../src/core/color/color-space';

const chromaOf = ([r, g, b]: readonly number[]) => {
  const lab = [0, 0, 0];
  oklabOf(LINEAR_OF_BYTE[r], LINEAR_OF_BYTE[g], LINEAR_OF_BYTE[b], lab);
  return Math.hypot(lab[1], lab[2]);
};
const lightOf = ([r, g, b]: readonly number[]) => {
  const lab = [0, 0, 0];
  oklabOf(LINEAR_OF_BYTE[r], LINEAR_OF_BYTE[g], LINEAR_OF_BYTE[b], lab);
  return lab[0];
};

const GRASS = [70, 140, 50];
const SKY = [80, 140, 220];
const SKIN = [225, 170, 140];
const SHADOW = [40, 40, 40];
const LIGHT = [210, 210, 210];

describe('profiles', () => {
  it('leaves the photo as it is in Standard and at no amount', () => {
    expect(profileTable('standard', 100)).toBeNull();
    expect(profileTable('vivid', 0)).toBeNull();
    const data = Uint8ClampedArray.from([...GRASS, 255]);
    expect(applyProfile(data, 'standard', 100)).toBe(false);
    expect([...data.slice(0, 3)]).toEqual(GRASS);
  });

  it('keeps white white and black black in every profile', () => {
    for (const profile of PROFILES) {
      for (const amount of [100, 200]) {
        expect(profileColor(profile, amount, [255, 255, 255])).toEqual([
          255, 255, 255,
        ]);
        expect(profileColor(profile, amount, [0, 0, 0])).toEqual([0, 0, 0]);
      }
    }
  });

  it('makes Vivid more colorful and firmer than the photo', () => {
    const grass = profileColor('vivid', 100, GRASS);
    expect(chromaOf(grass)).toBeGreaterThan(chromaOf(GRASS) * 1.1);
    // Firmer: shadows darker, lights lighter.
    expect(lightOf(profileColor('vivid', 100, SHADOW))).toBeLessThan(
      lightOf(SHADOW),
    );
    expect(lightOf(profileColor('vivid', 100, LIGHT))).toBeGreaterThan(
      lightOf(LIGHT),
    );
  });

  it('makes Neutral flatter and calmer', () => {
    expect(lightOf(profileColor('neutral', 100, SHADOW))).toBeGreaterThan(
      lightOf(SHADOW),
    );
    expect(chromaOf(profileColor('neutral', 100, SKY))).toBeLessThan(
      chromaOf(SKY),
    );
  });

  it('greens greens and blues skies in Landscapes, calms skin in Portraits', () => {
    expect(chromaOf(profileColor('landscape', 100, GRASS))).toBeGreaterThan(
      chromaOf(profileColor('vivid', 0, GRASS)) * 1.15,
    );
    expect(chromaOf(profileColor('landscape', 100, SKY))).toBeGreaterThan(
      chromaOf(SKY) * 1.1,
    );
    expect(chromaOf(profileColor('portrait', 100, SKIN))).toBeLessThan(
      chromaOf(SKIN),
    );
  });

  it('turns Monochrome gray, warm colors lighter than blues of the same light', () => {
    const [r, g, b] = profileColor('monochrome', 100, SKIN);
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(1);
    // Half the amount keeps half the color.
    const half = profileColor('monochrome', 50, SKY);
    expect(chromaOf(half)).toBeGreaterThan(0.02);
    expect(chromaOf(half)).toBeLessThan(chromaOf(SKY));
    const warm = lightOf(profileColor('monochrome', 100, [200, 120, 80]));
    const blue = lightOf(profileColor('monochrome', 100, [90, 130, 220]));
    expect(warm - lightOf([200, 120, 80])).toBeGreaterThan(
      blue - lightOf([90, 130, 220]),
    );
  });

  it('does more at a higher amount', () => {
    const at = (amount: number) =>
      chromaOf(profileColor('vivid', amount, GRASS));
    expect(at(50)).toBeLessThan(at(100));
    expect(at(100)).toBeLessThan(at(200));
  });

  it('matches its table: the table is the same look on a grid', () => {
    const data = Uint8ClampedArray.from([...SKY, 255, ...SKIN, 255]);
    applyProfile(data, 'landscape', 100);
    const exact = [
      ...profileColor('landscape', 100, SKY),
      ...profileColor('landscape', 100, SKIN),
    ];
    const got = [...data.slice(0, 3), ...data.slice(4, 7)];
    for (let i = 0; i < 6; i++) {
      expect(Math.abs(got[i] - exact[i])).toBeLessThanOrEqual(3);
    }
  });

  it('keeps its own function in floats, never rounded to bytes', () => {
    // A smooth formula: the GPU works it out for each pixel, the 8-bit
    // table holds it exactly at its points (the user, 2026-10-23).
    for (const profile of PROFILES) {
      const table = profileTable(profile, 140);
      const look = lookOf(profile, 140);
      if (!table || !look) continue;
      const last = table.size - 1;
      let worst = 0;
      for (let i = 0; i < table.size ** 3; i++) {
        const rgb = [i % table.size, Math.floor(i / table.size) % table.size]
          .concat(Math.floor(i / table.size ** 2))
          .map((v) => toLinear(v / last));
        const want = look(rgb[0], rgb[1], rgb[2]).map(toSrgb);
        for (let c = 0; c < 3; c++) {
          worst = Math.max(worst, Math.abs(table.data[i * 3 + c] - want[c]));
        }
      }
      // A float32's rounding, far under a level of 65535.
      expect(worst, profile).toBeLessThan(1e-6);
    }
  });
});
