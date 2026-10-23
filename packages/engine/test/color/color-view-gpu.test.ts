import { describe, expect, test } from 'vitest';

import { writeIcc } from '../../src/color/icc-file';
import { cmykProfile } from '../../src/color/ink';
import { pressProfileOf } from '../../src/color/press';
import { rgbProfile, srgbProfile } from '../../src/color/profiles';
import {
  type ColorSettings,
  GAMUT_LIMIT,
  pressProfile,
  resolveColor,
} from '../../src/color/settings';
import { colorTransform } from '../../src/color/transform';
import { colorViewProgram, viewedColor } from '../../src/color/view';
import { labOfXyz } from '../../src/core/color-space';

/*
 * The proof and the gamut warning as the GPU engine shows them, against
 * the exact transforms worked out here from the profiles (the user,
 * 2026-10-23): the proof within a level of 255 everywhere and far less
 * almost everywhere; the gamut warning's edge crisp, each pixel gray or
 * as it is exactly as its own distance from what prints says, but for a
 * hair's band at the limit. Many random colors, not only grid points.
 */

/** The GPU engine's proof and warning, as the CPU mirrors its math. */
const onGpu = (settings: ColorSettings, show: 'colors' | 'gamut') => {
  const view = colorViewProgram({ show, settings });
  return (r: number, g: number, b: number) => viewedColor(view, [r, g, b]);
};

/** The exact proof, and how far each color is from what prints (ΔE). */
function exact(settings: ColorSettings) {
  const resolved = resolveColor(settings);
  const screen = srgbProfile();
  const press = pressProfile(settings);
  const toPress = colorTransform(screen, press, {
    intent: resolved.intent,
    blackPoint: resolved.blackPoint,
  });
  const back = colorTransform(press, screen, {
    intent: resolved.proof.paper ? 'absolute' : 'relative',
    blackPoint: !resolved.proof.ink,
  });
  const there = colorTransform(screen, press, { intent: 'relative' });
  return {
    proof: (rgb: number[]) => back(toPress(rgb)),
    distance: (rgb: number[]) => {
      const a = labOfXyz(screen.toPcs('relative')(rgb));
      const b = labOfXyz(press.toPcs('relative')(there(rgb)));
      return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    },
  };
}

/** The same random colors every run. */
function colors(count: number, seed: number): number[][] {
  let s = seed;
  const next = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
  return Array.from({ length: count }, () => [next(), next(), next()]);
}

// An inkjet's RGB profile and a printer's CMYK one, as files hand them over.
const inkjet = pressProfileOf(
  writeIcc({
    ...rgbProfile('adobe-rgb').spec,
    deviceClass: 'prtr',
    name: 'Glossy paper',
  }),
);
const printer = pressProfileOf(
  writeIcc({ ...cmykProfile().spec, name: 'Coated press' }),
);

const SETTINGS: Record<string, ColorSettings> = {
  'the default press': {},
  'paper and ink simulated': { proof: { paper: true } },
  'perceptual, no black point compensation': {
    intent: 'perceptual',
    blackPoint: false,
  },
  'an inkjet’s RGB profile': { press: inkjet },
  'a printer’s CMYK profile': { press: printer, intent: 'saturation' },
};

const COUNT = 3000;

describe('the proof on the GPU', () => {
  for (const [name, settings] of Object.entries(SETTINGS)) {
    test(`is within a level of the exact proof: ${name}`, () => {
      const gpu = onGpu(settings, 'colors');
      const { proof } = exact(settings);
      const errors = colors(COUNT, 7).map(([r, g, b]) => {
        const want = proof([r, g, b]);
        const got = gpu(r, g, b);
        return Math.max(...want.map((v, c) => Math.abs(got[c] - v))) * 255;
      });
      errors.sort((a, b) => a - b);
      const max = errors[COUNT - 1];
      const p99 = errors[Math.floor(COUNT * 0.99)];
      expect(max, `p99 ${p99}`).toBeLessThanOrEqual(1);
      expect(p99, `max ${max}`).toBeLessThanOrEqual(0.05);
    });
  }
});

/** How far from the limit (ΔE) a color may be and still go either way, for float rounding. */
const BAND = 0.01;

describe('the gamut warning on the GPU', () => {
  for (const [name, settings] of Object.entries(SETTINGS)) {
    test(`marks exactly what is out of gamut, crisp: ${name}`, () => {
      const gpu = onGpu(settings, 'gamut');
      const { distance } = exact(settings);
      let wrong = 0;
      let marked = 0;
      for (const [r, g, b] of colors(COUNT, 11)) {
        const d = distance([r, g, b]);
        if (Math.abs(d - GAMUT_LIMIT) <= BAND) continue;
        const want = d >= GAMUT_LIMIT ? [0.5, 0.5, 0.5] : [r, g, b];
        if (d >= GAMUT_LIMIT) marked++;
        const got = gpu(r, g, b);
        if (want.some((v, c) => Math.abs(got[c] - v) > 1e-5)) wrong++;
      }
      expect(wrong, `of ${marked} out of gamut`).toBe(0);
      // A CMYK press has many colors it cannot print.
      if (!name.includes('RGB')) expect(marked).toBeGreaterThan(COUNT / 20);
    });
  }
});
