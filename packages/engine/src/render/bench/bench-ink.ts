import { colorProfile, type Intent, type ProfileSpec } from '../../color/icc';
import { readIcc, writeIcc } from '../../color/icc-file';
import { CMYK_DEFAULT, cmykProfile } from '../../color/ink';
import {
  RGB_SPACES,
  type RgbSpaceId,
  rgbProfile,
  SRGB_CURVE,
  srgbProfile,
} from '../../color/profiles';
import {
  type ColorSettings,
  pressProfile,
  resolveColor,
} from '../../color/settings';
import { pcsMapping } from '../../color/transform';
import {
  extendedCurve,
  fromWorkingSpace,
  workingSpaceProgram,
} from '../../color/working-space';
import {
  inverse,
  type Mat3,
  toLinear,
  transform,
} from '../../core/color/color-space';
import { gpuConvertProfile } from '../../layers/convert-profile/gpu';
import { programPicture } from '../gpu/color-program';
import { gpuDevice } from '../gpu/device';
import { inkLevelsOf, inkPictureOf, shownInkPicture } from '../gpu/paint/ink';
import { closePicture, floatsOf, pictureOfFloats } from '../gpu/picture';
import { NO_SETTINGS } from '../state';

/*
 * Worker only. ICC conversions on the GPU against the CPU's color engine
 * (`color/`), on random colors (not 8-bit levels), in sRGB, past it
 * (−0.3 to 1.3: P3 and ProPhoto colors, light brighter than white) and far
 * past it (−0.5 to 4.5, G2): `bench.ts`'s `parityPart('ink')`.
 * - The separation (`inkPictureOf`): the press's ink against the exact
 *   transform from the profiles, the pixel taken as it is into the press.
 * - The separation in 8-bit levels (`inkLevelsOf`): each byte the exact
 *   ink's floor or ceiling (dithered).
 * - Ink shown (`shownInkPicture`): random ink through the press's
 *   profile into the working space against the exact transform, unclipped.
 * - Convert to Profile (`gpuConvertProfile`) against the color engine's
 *   own float conversion out of the working space (`fromWorkingSpace`).
 * - A file's RGB profile made of tables into the working space
 *   (`workingSpaceProgram`) against its exact conversion, unclipped.
 * Each the largest difference in levels of 255 (`… max …`), how many
 * values came out NaN or infinite (`… nonfinite …`), and how long it took
 * at the size given (`… ms …`).
 */

const SRGB = extendedCurve(SRGB_CURVE);
const SRGB_PRIMARIES = rgbProfile('srgb').spec.shaper?.primaries ?? [];
const SRGB_MATRIX = [0, 1, 2].flatMap((row) =>
  SRGB_PRIMARIES.map((p) => p[row]),
) as unknown as Mat3;
const PCS_TO_SRGB = inverse(SRGB_MATRIX);

const xyzOfWorking = (rgb: number[]) =>
  transform(SRGB_MATRIX, rgb.map(SRGB.decode));
const workingOfXyz = (xyz: number[]) =>
  transform(PCS_TO_SRGB, xyz).map(SRGB.encode);

const SETTINGS: Record<string, ColorSettings> = {
  default: {},
  perceptual: { intent: 'perceptual', blackPoint: false },
  absolute: { intent: 'absolute', cmyk: { blackGeneration: 'heavy' } },
};

const OWN_PROFILE = writeIcc({
  ...cmykProfile({ ...CMYK_DEFAULT, blackGeneration: 'light' }).spec,
  name: 'Light black',
});

/** Display P3 bent a little, kept in a 9³ color table of PCS XYZ: a file's RGB profile made of tables. */
function tableProfile(): ProfileSpec {
  const p3 = RGB_SPACES['display-p3'];
  const primaries = p3.shaper?.primaries ?? [];
  const top = 65535 / 32768;
  const grid = 9;
  const data = new Float32Array(grid ** 3 * 3);
  let k = 0;
  for (let r = 0; r < grid; r++)
    for (let g = 0; g < grid; g++)
      for (let b = 0; b < grid; b++) {
        const light = [r, g, b].map((v) => toLinear(v / (grid - 1)) ** 1.1);
        for (let row = 0; row < 3; row++) {
          let xyz = 0;
          for (let i = 0; i < 3; i++) xyz += primaries[i][row] * light[i];
          data[k++] = xyz / top;
        }
      }
  return {
    ...p3,
    name: 'P3 bent, as a table',
    shaper: undefined,
    tables: {
      A2B0: {
        direction: 'AToB',
        clut: { grid: [grid, grid, grid], outputs: 3, data },
        pcsCoding: 'v4',
      },
    },
  };
}

const CONVERSIONS: [RgbSpaceId, Intent][] = [
  ['adobe-rgb', 'relative'],
  ['prophoto-rgb', 'perceptual'],
  ['display-p3', 'absolute'],
];

/** The same random numbers every run, `size` a pixel then an opaque alpha: from `low`, `span` wide. */
function randoms(count: number, low: number, span: number, seed: number) {
  const data = new Float32Array(count * 4);
  let s = seed;
  for (let i = 0; i < data.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    data[i] = i % 4 === 3 ? 1 : low + (s / 2 ** 32) * span;
  }
  return data;
}

const RANGES: [string, number, number][] = [
  ['in sRGB', 0, 1],
  ['past sRGB', -0.3, 1.6],
  ['far past', -0.5, 5],
];

/** The largest difference in levels, and the values not finite. */
function apart(got: Float32Array, want: (p: number) => number[], n: number) {
  let most = 0;
  let nonfinite = 0;
  for (let p = 0; p < got.length / 4; p++) {
    const w = want(p);
    for (let c = 0; c < n; c++) {
      const v = got[p * 4 + c];
      if (!Number.isFinite(v)) nonfinite++;
      else most = Math.max(most, Math.abs(v - w[c]) * 255);
    }
  }
  return { most, nonfinite };
}

export async function parityInk(
  width: number,
  height: number,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const count = width * height;
  const out: Record<string, number> = {};
  const context = {
    ...NO_SETTINGS,
    device,
    scale: 1,
    status() {},
    photo: () => null,
    under: null,
  };
  const timed = async <T>(name: string, run: () => T | Promise<T>) => {
    await device.queue.onSubmittedWorkDone();
    const start = performance.now();
    const made = await run();
    await device.queue.onSubmittedWorkDone();
    out[`${name} ms`] = Math.round(performance.now() - start);
    return made;
  };

  for (const [range, low, span] of RANGES) {
    const data = randoms(count, low, span, 3);
    const input = pictureOfFloats(device, width, height, data);
    const rgbAt = (p: number) => [
      data[p * 4],
      data[p * 4 + 1],
      data[p * 4 + 2],
    ];

    for (const [setting, settings] of Object.entries(SETTINGS)) {
      const name = `${setting} ${range}`;
      const { intent, blackPoint } = resolveColor(settings);
      const press = pressProfile(settings);
      const map = pcsMapping(srgbProfile(), press, { intent, blackPoint });
      const exact = (rgb: number[]) => {
        const xyz = xyzOfWorking(rgb);
        return press.fromPcs(intent)(
          map ? xyz.map((v, i) => v * map.scale[i] + map.offset[i]) : xyz,
        );
      };
      const wants = Array.from({ length: count }, (_, p) => exact(rgbAt(p)));
      const ink = await timed(`ink ${name}`, () =>
        inkPictureOf(device, input, settings),
      );
      const floats = await floatsOf(device, ink);
      closePicture(device, ink);
      const ofInk = apart(floats, (p) => wants[p], 4);
      out[`ink max ${name}`] = ofInk.most;
      out[`ink nonfinite ${name}`] = ofInk.nonfinite;
      // In 8-bit levels: each the exact ink's floor or ceiling.
      const levels = await inkLevelsOf(device, input, settings);
      let most = 0;
      for (let p = 0; p < count; p++) {
        for (let c = 0; c < 4; c++) {
          most = Math.max(
            most,
            Math.abs(levels.ink[p * 4 + c] - wants[p][c] * 255),
          );
        }
      }
      out[`ink 8-bit max ${name}`] = most;
    }

    for (const [space, intent] of CONVERSIONS) {
      const name = `${space} ${intent} ${range}`;
      const props = { space, intent, blackPoint: true };
      const converted = await timed(`convert ${name}`, () =>
        gpuConvertProfile(input, props, context),
      );
      const floats = await floatsOf(device, converted);
      if (converted !== input) closePicture(device, converted);
      // The color engine's own float conversion out of the working space.
      const want = fromWorkingSpace(
        { width, height, data, bits: 32 },
        RGB_SPACES[space],
      ).data;
      const ofConvert = apart(
        floats,
        (p) => [want[p * 4], want[p * 4 + 1], want[p * 4 + 2]],
        3,
      );
      out[`convert max ${name}`] = ofConvert.most;
      out[`convert nonfinite ${name}`] = ofConvert.nonfinite;
    }
    closePicture(device, input);
  }

  // Ink shown: random ink (0–1 each of the four, as files hold it) through each profile.
  const inks = randoms(count, 0, 1, 11);
  const black = randoms(count, 0, 1, 17);
  for (let p = 0; p < count; p++) inks[p * 4 + 3] = black[p * 4];
  const inkPicture = pictureOfFloats(device, width, height, inks);
  for (const [name, icc] of [
    ['the default press', undefined],
    ['a printer’s own profile', OWN_PROFILE],
  ] as const) {
    const profile = icc ? colorProfile(readIcc(icc)) : cmykProfile();
    const ways = { intent: 'relative', blackPoint: true } as const;
    const map = pcsMapping(profile, srgbProfile(), ways);
    const toPcs = profile.toPcs('relative');
    const shown = await timed(`shown ${name}`, () =>
      shownInkPicture(device, inkPicture, null, icc),
    );
    const floats = await floatsOf(device, shown);
    closePicture(device, shown);
    const ofShown = apart(
      floats,
      (p) => {
        const xyz = toPcs(inks.subarray(p * 4, p * 4 + 4));
        return workingOfXyz(
          map ? xyz.map((v, i) => v * map.scale[i] + map.offset[i]) : xyz,
        );
      },
      3,
    );
    out[`shown max ${name}`] = ofShown.most;
    out[`shown nonfinite ${name}`] = ofShown.nonfinite;
    let below = 0;
    for (let p = 0; p < count; p++) {
      if (floats[p * 4] < 0 || floats[p * 4 + 1] < 0 || floats[p * 4 + 2] < 0)
        below++;
    }
    // Colors the press prints past sRGB, kept (not cut to its edge).
    out[`shown past sRGB ${name}`] = below;
  }
  closePicture(device, inkPicture);

  // A file's table profile: random device values (0–1, as a file holds them).
  const spec = tableProfile();
  const program = workingSpaceProgram(spec);
  if (!program) throw new Error('A table profile has a program.');
  const device01 = randoms(count, 0, 1, 23);
  const opened = pictureOfFloats(device, width, height, device01);
  const inWorking = await timed('opened', () =>
    programPicture(device, opened, program),
  );
  const floats = await floatsOf(device, inWorking);
  closePicture(device, inWorking);
  closePicture(device, opened);
  const toPcs = colorProfile(spec).toPcs('relative');
  const ofOpened = apart(
    floats,
    (p) => workingOfXyz(toPcs(device01.subarray(p * 4, p * 4 + 3))),
    3,
  );
  out['opened max table profile'] = ofOpened.most;
  out['opened nonfinite table profile'] = ofOpened.nonfinite;
  return out;
}
