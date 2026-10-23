import { describe, expect, it } from 'vitest';
import {
  type ColorGrading,
  colorGrading,
  gradeRanges,
  gradeWeights,
} from '../../src/adjust/color-grading';
import { layerSchema } from '../../src/layers/define';
import { bandsAt, isNeutralMixer } from '../../src/layers/mixer/bands';
import { mixer } from '../../src/layers/mixer/spec';
import { normalizeProps } from '../../src/schema';

/* What the GPU engine's color passes read, shared with the 8-bit ones. */

const mixerProps = (values: Record<string, number>) =>
  normalizeProps(layerSchema(mixer), values) as Parameters<typeof bandsAt>[0];

describe('the color adjustments’ numbers', () => {
  it('color mixer: each band’s own settings at its center, blended between', () => {
    const props = mixerProps({ blueSaturation: -90, purpleSaturation: 80 });
    expect(isNeutralMixer(props)).toBe(false);
    expect(isNeutralMixer(mixerProps({}))).toBe(true);
    expect(bandsAt(props, 240).saturate).toBeCloseTo(-0.9, 9);
    expect(bandsAt(props, 270).saturate).toBeCloseTo(0.8, 9);
    expect(bandsAt(props, 255).saturate).toBeCloseTo(-0.05, 9);
    // Round the wheel: 360 is red again.
    const red = mixerProps({ redHue: 50 });
    expect(bandsAt(red, 360).turn).toBeCloseTo(bandsAt(red, 0).turn, 9);
  });

  it('color grading: the 8-bit pixels are its ranges, rounded', () => {
    const grade = (hue: number, saturation: number, luminance: number) => ({
      hue,
      saturation,
      luminance,
    });
    const grading: ColorGrading = {
      shadows: grade(200, 60, -20),
      midtones: grade(40, 30, 10),
      highlights: grade(50, 40, 15),
      global: grade(300, 10, 0),
      blending: 40,
      balance: 25,
    };
    const ranges = gradeRanges(grading);
    const [r, g, b] = [90, 140, 60];
    const data = Uint8ClampedArray.of(r, g, b, 255);
    colorGrading(data, grading);
    const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    const w = gradeWeights(l, grading.blending, grading.balance);
    const weights = [w.shadows, w.midtones, w.highlights, 1];
    const room = Math.min(1, 4 * l * (1 - l) + 0.2);
    [r, g, b].forEach((v, c) => {
      let out = v / 255;
      ranges.forEach((range, k) => {
        out += (range.tint[c] * room + range.light) * weights[k];
      });
      expect(Math.abs(data[c] - out * 255)).toBeLessThanOrEqual(0.5 + 1e-9);
    });
  });
});
