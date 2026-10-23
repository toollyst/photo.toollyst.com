import { describe, expect, test } from 'vitest';

import type { Intent } from '../../src/color/icc';
import { cmykProfile } from '../../src/color/ink';
import { type RgbSpaceId, rgbProfile } from '../../src/color/profiles';
import { colorProgram, runProgram } from '../../src/color/program';
import { colorTransform } from '../../src/color/transform';

/*
 * A color program takes the steps `colorTransform` takes: the same
 * curves (a power, ICC's parametric ones, tables), matrices, color tables
 * and intents, so the GPU that runs it converts as the CPU does.
 */

const COLORS = [
  [0, 0, 0],
  [1, 1, 1],
  [0.5, 0.5, 0.5],
  [0.9, 0.1, 0.05],
  [0.02, 0.7, 0.3],
  [0.2, 0.3, 0.95],
  [0.003, 0.002, 0.04],
  [0.99, 0.95, 0.2],
];

const CASES: [RgbSpaceId, RgbSpaceId | 'cmyk', Intent, boolean][] = [
  ['srgb', 'adobe-rgb', 'perceptual', false],
  ['display-p3', 'prophoto-rgb', 'absolute', false],
  ['prophoto-rgb', 'srgb', 'relative', true],
  ['srgb', 'cmyk', 'relative', true],
  ['adobe-rgb', 'cmyk', 'absolute', false],
  ['srgb', 'cmyk', 'saturation', false],
];

describe('a color program', () => {
  for (const [from, to, intent, blackPoint] of CASES) {
    test(`converts ${from} to ${to}, ${intent}${blackPoint ? ' with black point compensation' : ''}, as colorTransform does`, () => {
      const source = rgbProfile(from);
      const target = to === 'cmyk' ? cmykProfile() : rgbProfile(to);
      const options = { intent, blackPoint };
      const convert = colorTransform(source, target, options);
      const program = colorProgram(target.channels, (steps) =>
        steps.convert(source, target, options),
      );
      for (const [r, g, b] of COLORS) {
        const want = convert([r, g, b]);
        const got = runProgram(program, r, g, b, [0, 0, 0, 0]);
        for (let c = 0; c < target.channels; c++) {
          // The program keeps its numbers as float32.
          expect(Math.abs(got[c] - want[c])).toBeLessThan(2e-6);
        }
      }
    });
  }
});
