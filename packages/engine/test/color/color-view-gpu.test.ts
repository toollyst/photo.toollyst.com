import { describe, expect, test } from 'vitest';

import { writeIcc } from '../../src/color/icc-file';
import { cmykProfile } from '../../src/color/ink';
import { pressAsset } from '../../src/color/press';
import { rgbProfile, SRGB_CURVE, srgbProfile } from '../../src/color/profiles';
import {
  type ColorSettings,
  GAMUT_LIMIT,
  pressProfile,
  resolveColor,
} from '../../src/color/settings';
import { colorTransform, pcsMapping } from '../../src/color/transform';
import { colorViewProgram, viewedColor } from '../../src/color/view';
import { extendedCurve } from '../../src/color/working-space';
import {
  labOfXyz,
  type Mat3,
  transform,
} from '../../src/core/color/color-space';

/*
 * The proof and the gamut warning as the GPU engine shows them, against
 * the exact transforms worked out here from the profiles (the user,
 * 2026-10-23): the proof within a level of 255 everywhere and far less
 * almost everywhere; the gamut warning's edge crisp, each pixel gray or
 * as it is exactly as its own distance from what prints says, but for a
 * hair's band at the limit. Many random colors, not only grid points.
 */

/** The GPU engine's proof and warning, as the CPU mirrors its math. */
const pressOf = (file: Uint8Array) => pressAsset(file).press;

const onGpu = (settings: ColorSettings, show: 'colors' | 'gamut') => {
  const view = colorViewProgram({ show, settings });
  if (!view) throw new Error('no program');
  return (r: number, g: number, b: number) => viewedColor(view, [r, g, b]);
};

const SRGB = extendedCurve(SRGB_CURVE);
const SRGB_PRIMARIES = rgbProfile('srgb').spec.shaper?.primaries ?? [];
const SRGB_MATRIX = [0, 1, 2].flatMap((row) =>
  SRGB_PRIMARIES.map((p) => p[row]),
) as unknown as Mat3;

/**
 * A working-space color (extended sRGB: any number, the curve mirrored
 * below 0 and carried on above 1) as PCS XYZ, unclipped: what the pixel
 * is, P3 and ProPhoto colors and light brighter than white included.
 */
const xyzOfWorking = (rgb: number[]) =>
  transform(SRGB_MATRIX, rgb.map(SRGB.decode));

/** The exact proof, and how far each color is from what prints (ΔE). */
function exact(settings: ColorSettings) {
  const resolved = resolveColor(settings);
  const screen = srgbProfile();
  const press = pressProfile(settings);
  const there = { intent: resolved.intent, blackPoint: resolved.blackPoint };
  const map = pcsMapping(screen, press, there);
  const toPress = (rgb: number[]) => {
    const xyz = xyzOfWorking(rgb);
    return press.fromPcs(there.intent)(
      map ? xyz.map((v, i) => v * map.scale[i] + map.offset[i]) : xyz,
    );
  };
  const back = colorTransform(press, screen, {
    intent: resolved.proof.paper ? 'absolute' : 'relative',
    blackPoint: !resolved.proof.ink,
  });
  return {
    proof: (rgb: number[]) => back(toPress(rgb)),
    distance: (rgb: number[]) => {
      const xyz = xyzOfWorking(rgb);
      const a = labOfXyz(xyz);
      const ink = press.fromPcs('relative')(xyz);
      const b = labOfXyz(press.toPcs('relative')(ink));
      return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    },
  };
}

/**
 * The same random colors every run: in sRGB, or past it (each channel
 * from −0.3 to 1.3, as a P3 or ProPhoto color or light brighter than
 * white comes into the working space).
 */
function colors(count: number, seed: number, past = false): number[][] {
  let s = seed;
  const next = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const v = s / 2 ** 32;
    return past ? v * 1.6 - 0.3 : v;
  };
  return Array.from({ length: count }, () => [next(), next(), next()]);
}

// An inkjet's RGB profile and a printer's CMYK one, as files hand them over.
const inkjet = pressOf(
  writeIcc({
    ...rgbProfile('adobe-rgb').spec,
    deviceClass: 'prtr',
    name: 'Glossy paper',
  }),
);
const printer = pressOf(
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

/** Each color set: in sRGB, and past it (RT-123: never clipped to sRGB first). */
const RANGES = [
  ['in sRGB', false],
  ['past sRGB', true],
] as const;

describe('the proof on the GPU', () => {
  for (const [name, settings] of Object.entries(SETTINGS)) {
    for (const [range, past] of RANGES) {
      test(`is within a level of the exact proof, ${range}: ${name}`, () => {
        const gpu = onGpu(settings, 'colors');
        const { proof } = exact(settings);
        const errors = colors(COUNT, 7, past).map(([r, g, b]) => {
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
  }
});

/** How far from the limit (ΔE) a color may be and still go either way, for float rounding. */
const BAND = 0.01;

const clipped = (rgb: number[]) => rgb.map((v) => Math.min(1, Math.max(0, v)));

describe('the gamut warning on the GPU', () => {
  for (const [name, settings] of Object.entries(SETTINGS)) {
    for (const [range, past] of RANGES) {
      test(`marks exactly what is out of gamut, crisp, ${range}: ${name}`, () => {
        const gpu = onGpu(settings, 'gamut');
        const { distance } = exact(settings);
        let wrong = 0;
        let marked = 0;
        /** Out of gamut, though the color clipped to sRGB would print. */
        let hidden = 0;
        for (const [r, g, b] of colors(COUNT, 11, past)) {
          const d = distance([r, g, b]);
          if (Math.abs(d - GAMUT_LIMIT) <= BAND) continue;
          const want = d >= GAMUT_LIMIT ? [0.5, 0.5, 0.5] : [r, g, b];
          if (d >= GAMUT_LIMIT) marked++;
          if (d >= GAMUT_LIMIT && distance(clipped([r, g, b])) < GAMUT_LIMIT) {
            hidden++;
          }
          const got = gpu(r, g, b);
          if (want.some((v, c) => Math.abs(got[c] - v) > 1e-5)) wrong++;
        }
        expect(wrong, `of ${marked} out of gamut`).toBe(0);
        // A CMYK press has many colors it cannot print.
        if (!name.includes('RGB')) expect(marked).toBeGreaterThan(COUNT / 20);
        // Past sRGB, some only show as what they are, never clipped.
        if (past && !name.includes('RGB')) expect(hidden).toBeGreaterThan(0);
      });
    }
  }
});
