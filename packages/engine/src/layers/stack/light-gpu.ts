import type { RawDevelop } from '../../core/color/raw-develop';
import type { Size } from '../../core/types';
import type { BandKernel } from '../../render/gpu/bands';
import type { OtherPhoto } from '../../render/gpu/other-photo';
import { keepDrawing, keptDrawing } from '../../render/gpu/paint/kept-drawings';
import { WGSL_COLOR } from '../../render/gpu/pass';
import { closePicture, floatsOf, type Picture } from '../../render/gpu/picture';
import { sizedPicture } from '../../render/gpu/resample-filter';
import type { CameraShot } from '../../schema';
import type { Warp } from '../../stack/align';
import { ROW_FLOATS } from '../../stack/band-rows';
import {
  APART,
  DARK,
  DARK_LEFT,
  LEAST_WEIGHT,
  type LightPlan,
  type LightShot,
  lightPlan,
  PAST,
} from '../../stack/light';
import { cameraPicture, rawSize, rawWhiteOf } from '../raw/gpu';
import { SHOT_AT } from './shot-at';

/*
 * Worker only. Merge photos' "HDR (keeps the light)" on the GPU
 * (`stack/light.ts` says how it merges): the shots opened from camera RAW
 * files read from the camera's data, the light of each measured on small
 * copies, and the passes that add a shot to the light so far
 * (`lightAdded`) and give it out (`lightOut`).
 */

/** The mode's name. */
export const LIGHT = 'light';

/** Which shot a pass adds: the first, the reference, or another. */
type Added = 'first' | 'reference' | 'other';

/**
 * A shot (the last input, its own table with its numbers after its rows)
 * lined up added to the light so far (in0) beside the reference (in1), or
 * the first of them alone (`lightAdded`).
 */
export function lightOf(added: Added): BandKernel {
  const first = added === 'first';
  const reference = added === 'reference';
  const at = first ? 0 : 2;
  const start = /* wgsl */ `
  if (shot.a > 0.5) { return vec4f(lit, max(known, ${LEAST_WEIGHT})); }
  return vec4f(0.0);`;
  const further = /* wgsl */ `
  let sum = load(in0, band.inputs[0], x, y);
  if (shot.a <= 0.5) { return sum; }
  if (sum.a == 0.0) { return vec4f(lit, max(known, ${LEAST_WEIGHT})); }
  let its_encoded = load(in1, band.inputs[1], x, y).rgb;
  let its = light(its_encoded);
  let its_white = numbers(6);
  var t = trust;
  if (!camera) { t *= ends(${PAST[0]}, ${PAST[1]}, sum.rgb / (gains * white${reference ? ' * numbers(17)' : ''})); }
  var share = weight * t / (weight * t + sum.a);
  if (number(13) > 0.5) {
    let rounding = max(its, vec3f(0.0)) * (${(2.4 * 0.5) / 255} / (max(its_encoded, vec3f(0.0)) + 0.055)) + 0.00015;
    let apart = (${reference ? 'sum.rgb' : 'lit'} - its) / (${APART.toFixed(4)} * rounding);
    let agrees = exp(-min(apart * apart, vec3f(80.0)));
    ${
      reference
        ? 'share = t * (1.0 - (1.0 - weight / (weight + sum.a)) * agrees);'
        : `share *= 1.0 - trusted(its / its_white, number(16) < 0.5, number(14), number(15))
      * ends(${PAST[0]}, ${PAST[1]}, lit / (its_white * numbers(17))) * (1.0 - agrees);`
    }
  }
  return vec4f(sum.rgb + (lit - sum.rgb) * share, sum.a + known);`;
  return {
    name: `stack light ${added}`,
    inputs: at + 1,
    output: 4,
    table: true,
    code: /* wgsl */ `
${WGSL_COLOR}
${SHOT_AT}
fn number(i: i32) -> f32 {
  return table[band.size.y * ${ROW_FLOATS} + i];
}
fn numbers(i: i32) -> vec3f {
  return vec3f(number(i), number(i + 1), number(i + 2));
}
fn light(c: vec3f) -> vec3f {
  return vec3f(linear_of(c.r), linear_of(c.g), linear_of(c.b));
}
fn most(c: vec3f) -> f32 {
  return max(c.r, max(c.g, c.b));
}
fn ends(start: f32, end: f32, v: vec3f) -> vec3f {
  return vec3f(1.0) - smoothstep(vec3f(start), vec3f(end), v);
}
fn trusted(shares: vec3f, camera: bool, start: f32, end: f32) -> vec3f {
  return ends(start, end, select(shares, vec3f(most(shares)), camera));
}
fn pixel(x: i32, y: i32) -> vec4f {
  let shot = shot_at(in${at}, band.inputs[${at}], 0, x, y);
  let own = light(shot.rgb);
  let gains = numbers(0);
  let white = numbers(3);
  let lit = own * gains;
  let camera = number(12) < 0.5;
  let trust = trusted(own / white, camera, number(10), number(11));
  let weight = number(9) * max(${DARK_LEFT}, smoothstep(${DARK[0]}, ${DARK[1]}, most(own / white)));
  let known = select(weight, weight * trust.r, camera);
${first ? start : further}
}
`,
  };
}

/** The light (in0) as it comes out, encoded and opaque (`lightOut`). */
export const LIGHT_OUT: BandKernel = {
  name: 'stack light out',
  inputs: 1,
  output: 4,
  code: /* wgsl */ `
${WGSL_COLOR}
fn pixel(x: i32, y: i32) -> vec4f {
  let c = load(in0, band.inputs[0], x, y).rgb;
  return vec4f(encoded_of(c.r), encoded_of(c.g), encoded_of(c.b), 1.0);
}
`,
};

/** A shot read from its RAW's camera data: a photo as the merge reads one, closed when it is done. */
export type CameraPhoto = OtherPhoto & { close(): void };

/**
 * The shots of `cameras` (by photo) as photos to merge, `scale` of their
 * size, developed one at a time when asked for, off the same `input`.
 * Null where the camera data is not there. A preview's are kept for the
 * next (a value dragged under the merge changes none of them): the whole
 * file's data is read and developed for each.
 */
export function cameraPhotos(
  device: GPUDevice,
  input: Picture,
  cameras: readonly CameraShot[],
  scale: number,
) {
  let turn: Promise<unknown> = Promise.resolve();
  return async (photo: string): Promise<CameraPhoto | null> => {
    const data = cameras.find((camera) => camera.photo === photo)?.data;
    const full = data ? await rawSize(data) : null;
    if (!data || !full) return null;
    const size: Size = {
      width: Math.max(1, Math.round(full.width * scale)),
      height: Math.max(1, Math.round(full.height * scale)),
    };
    const key =
      scale < 1 ? `camera ${data} ${size.width}x${size.height}` : null;
    const developed = async () => {
      const kept = key && keptDrawing(device, key);
      if (kept) return kept;
      const shot = await cameraPicture(device, input, data, size);
      if (key) keepDrawing(device, key, shot);
      return shot;
    };
    let made: Promise<Picture> | null = null;
    /** How many asked for it and have not let it go: read once to line it up and once to merge it. */
    let held = 0;
    const picture = () => {
      held++;
      if (!made) {
        made = turn.then(developed);
        turn = made.catch(() => {});
      }
      return made;
    };
    const close = () => {
      held = 0;
      made?.then(
        (each) => closePicture(device, each),
        () => {},
      );
      made = null;
    };
    return {
      ...size,
      picture,
      async rows(top, bottom) {
        const box = { x: 0, y: top, width: size.width, height: bottom - top };
        try {
          return await floatsOf(device, await picture(), box);
        } finally {
          if (--held <= 0) close();
        }
      },
      onGpu: async () => null,
      letGo() {
        if (--held <= 0) close();
      },
      close,
    };
  };
}

/** `picture`'s floats at `width` × `height`: a small copy to measure. */
export async function smallCopy(
  device: GPUDevice,
  picture: Picture,
  width: number,
  height: number,
): Promise<Float32Array> {
  const sized = sizedPicture(device, picture, width, height);
  try {
    return await floatsOf(device, sized);
  } finally {
    if (sized !== picture) closePicture(device, sized);
  }
}

/** A finished picture is clipped at white. */
const WHITE: LightShot['white'] = [1, 1, 1];

/**
 * How the shots are merged, from their small copies (`width` × `height`,
 * the reference's first) and warps at that size. `own` is the reference's
 * camera data and how it is developed, when it is a RAW's; `camera` which
 * of the others are.
 */
export async function lightMeasured(
  copies: Promise<Float32Array>[],
  warps: Promise<Warp | null>[],
  camera: boolean[],
  own: { data: string; develop?: RawDevelop } | undefined,
  width: number,
  height: number,
): Promise<LightPlan> {
  const white = own ? await rawWhiteOf(own.data, own.develop ?? {}) : WHITE;
  const data = await Promise.all(copies);
  const found = await Promise.all(warps);
  return lightPlan(
    data.map((each, k) => ({
      data: each,
      white: k ? WHITE : white,
      camera: k ? camera[k - 1] : !!own,
      warp: k ? found[k - 1] : null,
    })),
    width,
    height,
  );
}
