import { rgbProfile, SRGB_CURVE, srgbProfile } from '../../color/profiles';
import {
  type ColorSettings,
  GAMUT_LIMIT,
  pressProfile,
  resolveColor,
} from '../../color/settings';
import { colorTransform, pcsMapping } from '../../color/transform';
import { colorViewAsset, WARNING_GRAY } from '../../color/view';
import { extendedCurve } from '../../color/working-space';
import { labOfXyz, type Mat3, transform } from '../../core/color/color-space';
import { gpuLut } from '../../layers/lut/gpu';
import { setAsset } from '../assets';
import { gpuDevice } from '../gpu/device';
import { closePicture, floatsOf, pictureOfFloats } from '../gpu/picture';
import { NO_SETTINGS } from '../state';

/*
 * Worker only. The proof and the gamut warning on the GPU (the LUT layer's
 * color views) against the exact transforms worked out here from the
 * profiles, on random colors (not 8-bit levels), in sRGB and past it: `bench.ts`'s
 * `parityPart('color-view')`. The proof's largest and 99th-percentile
 * difference in levels of 255, the warning's pixels that went the wrong
 * way though more than `BAND` ΔE from the limit, and how long each takes
 * at the size given.
 */

/** How far from the limit (ΔE) a pixel may go either way, for float rounding. */
const BAND = 0.01;

const SETTINGS: Record<string, ColorSettings> = {
  default: {},
  paper: { proof: { paper: true } },
  perceptual: { intent: 'perceptual', blackPoint: false },
};

const SRGB = extendedCurve(SRGB_CURVE);
const SRGB_PRIMARIES = rgbProfile('srgb').spec.shaper?.primaries ?? [];
const SRGB_MATRIX = [0, 1, 2].flatMap((row) =>
  SRGB_PRIMARIES.map((p) => p[row]),
) as unknown as Mat3;

/** A working-space color (extended sRGB, any number) as PCS XYZ, unclipped. */
const xyzOfWorking = (rgb: number[]) =>
  transform(SRGB_MATRIX, rgb.map(SRGB.decode));

function exactOf(settings: ColorSettings) {
  const resolved = resolveColor(settings);
  const screen = srgbProfile();
  const press = pressProfile(settings);
  const there = { intent: resolved.intent, blackPoint: resolved.blackPoint };
  const map = pcsMapping(screen, press, there);
  const back = colorTransform(press, screen, {
    intent: resolved.proof.paper ? 'absolute' : 'relative',
    blackPoint: !resolved.proof.ink,
  });
  return {
    proof: (rgb: number[]) => {
      const xyz = xyzOfWorking(rgb);
      return back(
        press.fromPcs(there.intent)(
          map ? xyz.map((v, i) => v * map.scale[i] + map.offset[i]) : xyz,
        ),
      );
    },
    distance: (rgb: number[]) => {
      const xyz = xyzOfWorking(rgb);
      const a = labOfXyz(xyz);
      const ink = press.fromPcs('relative')(xyz);
      const b = labOfXyz(press.toPcs('relative')(ink));
      return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    },
  };
}

/** Random colors in sRGB, or past it (−0.3 to 1.3 a channel: P3, ProPhoto, brighter than white). */
function randomColors(count: number, past: boolean): Float32Array {
  const data = new Float32Array(count * 4);
  let seed = 3;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const v = seed / 2 ** 32;
    data[i] = i % 4 === 3 ? 1 : past ? v * 1.6 - 0.3 : v;
  }
  return data;
}

export async function parityColorView(
  width: number,
  height: number,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const count = width * height;
  const context = {
    ...NO_SETTINGS,
    device,
    scale: 1,
    status() {},
    photo: () => null,
    under: null,
  };
  const out: Record<string, number> = {};
  for (const past of [false, true]) {
    // Past sRGB (RT-123): the pixel goes into the press as it is.
    const data = randomColors(count, past);
    const input = pictureOfFloats(device, width, height, data);
    for (const [setting, settings] of Object.entries(SETTINGS)) {
      const name = past ? `${setting} past sRGB` : setting;
      const exact = exactOf(settings);
      for (const show of ['colors', 'gamut'] as const) {
        const { id, blob } = colorViewAsset(settings, show);
        setAsset(id, blob);
        const lut = { lut: { name: show, asset: id } };
        // Once to put the program up, then timed.
        closePicture(device, await gpuLut(input, lut, context));
        await device.queue.onSubmittedWorkDone();
        const start = performance.now();
        const picture = await gpuLut(input, lut, context);
        await device.queue.onSubmittedWorkDone();
        out[`${show} ms ${name}`] = Math.round(performance.now() - start);
        const got = await floatsOf(device, picture);
        closePicture(device, picture);
        setAsset(id, null);
        const errors: number[] = [];
        let wrong = 0;
        for (let p = 0; p < count; p++) {
          const rgb = [data[p * 4], data[p * 4 + 1], data[p * 4 + 2]];
          const shown = [got[p * 4], got[p * 4 + 1], got[p * 4 + 2]];
          if (show === 'colors') {
            const want = exact.proof(rgb);
            errors.push(
              Math.max(...want.map((v, c) => Math.abs(shown[c] - v))) * 255,
            );
            continue;
          }
          const d = exact.distance(rgb);
          if (Math.abs(d - GAMUT_LIMIT) <= BAND) continue;
          const want =
            d >= GAMUT_LIMIT ? [WARNING_GRAY, WARNING_GRAY, WARNING_GRAY] : rgb;
          if (want.some((v, c) => Math.abs(shown[c] - v) > 1e-6)) wrong++;
        }
        if (show === 'colors') {
          errors.sort((a, b) => a - b);
          out[`proof max ${name}`] = errors[count - 1];
          out[`proof p99 ${name}`] = errors[Math.floor(count * 0.99)];
        } else {
          out[`gamut wrong ${name}`] = wrong;
        }
      }
    }
    closePicture(device, input);
  }
  return out;
}
