import { describe, expect, test } from 'vitest';

import { colorProfile } from '../../src/color/icc';
import { readIcc, writeIcc } from '../../src/color/icc-file';
import { CMYK_DEFAULT, cmykProfile } from '../../src/color/ink';
import { pressAsset } from '../../src/color/press';
import { rgbProfile, SRGB_CURVE, srgbProfile } from '../../src/color/profiles';
import {
  colorProgram,
  runProgram,
  runProgramOn,
} from '../../src/color/program';
import {
  inkViewProgram,
  separatePixels,
  separationProgram,
} from '../../src/color/separation';
import {
  type ColorSettings,
  pressProfile,
  resolveColor,
} from '../../src/color/settings';
import { colorTransform, pcsMapping } from '../../src/color/transform';
import { extendedCurve } from '../../src/color/working-space';
import {
  inverse,
  type Mat3,
  transform,
} from '../../src/core/color/color-space';

/*
 * The press's ink on the GPU engine, as the CPU mirrors its program: the
 * separation (a working-space color, any number, to the press's CMYK) and
 * ink shown (CMYK through its profile into the working space, unclipped),
 * each worked out for the pixel from the profiles' own tables, against
 * the exact transforms worked out here from the profiles in doubles.
 * Within 1/4096 everywhere, in sRGB and past it: no 33³ table of results
 * read between its points (the 8-bit `separatePixels`), no 17³ × 17 one
 * (`inkToRgb`).
 */

const pressOf = (file: Uint8Array) => pressAsset(file).press;

const SRGB = extendedCurve(SRGB_CURVE);
const SRGB_PRIMARIES = rgbProfile('srgb').spec.shaper?.primaries ?? [];
const SRGB_MATRIX = [0, 1, 2].flatMap((row) =>
  SRGB_PRIMARIES.map((p) => p[row]),
) as unknown as Mat3;
const PCS_TO_SRGB = inverse(SRGB_MATRIX);

/** A working-space color (extended sRGB: any number) as PCS XYZ, unclipped. */
const xyzOfWorking = (rgb: number[]) =>
  transform(SRGB_MATRIX, rgb.map(SRGB.decode));
/** PCS XYZ as a working-space color, unclipped. */
const workingOfXyz = (xyz: number[]) =>
  transform(PCS_TO_SRGB, xyz).map(SRGB.encode);

/** The exact separation: the pixel as it is into the press, its intent and black point compensation. */
function exactInk(settings: ColorSettings) {
  const resolved = resolveColor(settings);
  const press = pressProfile(settings);
  const there = { intent: resolved.intent, blackPoint: resolved.blackPoint };
  const map = pcsMapping(srgbProfile(), press, there);
  return (rgb: number[]) => {
    const xyz = xyzOfWorking(rgb);
    return press.fromPcs(there.intent)(
      map ? xyz.map((v, i) => v * map.scale[i] + map.offset[i]) : xyz,
    );
  };
}

/** The same random numbers every run: 0–1, or −0.3 to 1.3 past it. */
function randoms(count: number, size: number, seed: number, past = false) {
  let s = seed;
  const next = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const v = s / 2 ** 32;
    return past ? v * 1.6 - 0.3 : v;
  };
  return Array.from({ length: count }, () =>
    Array.from({ length: size }, next),
  );
}

const printer = pressOf(
  writeIcc({ ...cmykProfile().spec, name: 'Coated press' }),
);
const inkjet = pressOf(
  writeIcc({
    ...rgbProfile('adobe-rgb').spec,
    deviceClass: 'prtr',
    name: 'Glossy paper',
  }),
);

const SETTINGS: Record<string, ColorSettings> = {
  'the default press': {},
  'perceptual, no black point compensation': {
    intent: 'perceptual',
    blackPoint: false,
  },
  'a printer’s CMYK profile, saturation': {
    press: printer,
    intent: 'saturation',
  },
  'absolute colorimetric, heavier black': {
    intent: 'absolute',
    cmyk: { blackGeneration: 'heavy' },
  },
};

const COUNT = 3000;
const LIMIT = 1 / 4096;

describe('the separation on the GPU', () => {
  for (const [name, settings] of Object.entries(SETTINGS)) {
    for (const past of [false, true]) {
      test(`is the exact ink within 1/4096, ${past ? 'past' : 'in'} sRGB: ${name}`, () => {
        const program = separationProgram(settings);
        const want = exactInk(settings);
        let most = 0;
        for (const rgb of randoms(COUNT, 3, 5, past)) {
          const got = runProgramOn(program, rgb, [0, 0, 0, 0]);
          const ink = want(rgb);
          for (let c = 0; c < 4; c++) {
            expect(Number.isFinite(got[c])).toBe(true);
            // Ink is 0–1, whatever comes in.
            expect(got[c]).toBeGreaterThanOrEqual(0);
            expect(got[c]).toBeLessThanOrEqual(1);
            most = Math.max(most, Math.abs(got[c] - ink[c]));
          }
        }
        expect(most).toBeLessThanOrEqual(LIMIT);
      });
    }
  }

  test('in sRGB is the separation the 8-bit engine bakes, without its table', () => {
    // On 8-bit levels, the 8-bit engine's table (33³, read between its
    // points) is within a level or so of the program; the program is the
    // conversion itself (`colorTransform`).
    const settings = SETTINGS['the default press'];
    const convert = colorTransform(srgbProfile(), pressProfile(settings), {
      intent: 'relative',
      blackPoint: true,
    });
    const program = separationProgram(settings);
    const levels = randoms(500, 3, 9).map((c) =>
      c.map((v) => Math.round(v * 255)),
    );
    const pixels = new Uint8ClampedArray(
      levels.flatMap(([r, g, b]) => [r, g, b, 255]),
    );
    const { ink } = separatePixels(pixels);
    let tableApart = 0;
    for (const [p, level] of levels.entries()) {
      const rgb = level.map((v) => v / 255);
      const got = runProgramOn(program, rgb, [0, 0, 0, 0]);
      const exact = convert(rgb);
      for (let c = 0; c < 4; c++) {
        expect(Math.abs(got[c] - exact[c])).toBeLessThanOrEqual(LIMIT);
        tableApart = Math.max(
          tableApart,
          Math.abs(ink[p * 4 + c] - exact[c] * 255),
        );
      }
    }
    // What the table costs: more than a rounding's half level.
    expect(tableApart).toBeGreaterThan(0.5);
  });

  test('an RGB printer prints no inks', () => {
    expect(() => separationProgram({ press: inkjet })).toThrow(/no inks/);
  });
});

describe('ink shown on the GPU', () => {
  const profiles = {
    'the default press': undefined,
    'a printer’s own profile': writeIcc({
      ...cmykProfile({ ...CMYK_DEFAULT, blackGeneration: 'light' }).spec,
      name: 'Light black',
    }),
  };
  for (const [name, icc] of Object.entries(profiles)) {
    test(`is the exact color within 1/4096, unclipped: ${name}`, () => {
      const program = inkViewProgram(icc);
      const profile = icc ? colorProfile(readIcc(icc)) : cmykProfile();
      const screen = srgbProfile();
      const ways = { intent: 'relative', blackPoint: true } as const;
      const map = pcsMapping(profile, screen, ways);
      const toPcs = profile.toPcs('relative');
      let most = 0;
      let below = 0;
      for (const ink of randoms(COUNT, 4, 13)) {
        const xyz = toPcs(ink);
        const want = workingOfXyz(
          map ? xyz.map((v, i) => v * map.scale[i] + map.offset[i]) : xyz,
        );
        const got = runProgramOn(program, ink);
        for (let c = 0; c < 3; c++) {
          expect(Number.isFinite(got[c])).toBe(true);
          most = Math.max(most, Math.abs(got[c] - want[c]));
          if (got[c] < 0) below++;
        }
      }
      expect(most).toBeLessThanOrEqual(LIMIT);
      // Some inks print colors outside sRGB: kept below 0, not cut.
      expect(below).toBeGreaterThan(0);
    });
  }

  test('full cyan stays outside sRGB, where the 8-bit view cuts it to 0', () => {
    const shown = runProgramOn(inkViewProgram(), [1, 0, 0, 0]);
    expect(shown[0]).toBeLessThan(-0.01);
  });

  test('ink with no profile of CMYK reads through the default press', () => {
    const rgbIcc = writeIcc(rgbProfile('adobe-rgb').spec);
    const own = inkViewProgram(rgbIcc);
    const press = inkViewProgram();
    expect([...own]).toEqual([...press]);
  });
});

describe('a working-space color through the PCS and back', () => {
  test('comes back as it was, past sRGB too', () => {
    const program = colorProgram(3, (steps) => {
      steps.fromWorkingSpace();
      steps.toWorkingSpace();
    });
    for (const rgb of randoms(1000, 3, 21, true)) {
      const got = runProgram(program, rgb[0], rgb[1], rgb[2]);
      for (let c = 0; c < 3; c++) {
        expect(Math.abs(got[c] - rgb[c])).toBeLessThan(1e-5);
      }
    }
  });
});
