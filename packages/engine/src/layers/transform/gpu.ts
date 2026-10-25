import { rgbaOf } from '../../render/gpu/color';
import { framedPicture } from '../../render/gpu/frame';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import {
  closePicture,
  floatsOf,
  levelsOf,
  type Picture,
  pictureOfFloats,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { mappedPicture } from '../../render/gpu/resample';
import { fillEdges } from '../../stack/fill-edges';
import { straightenedSize, tiltMap, type transform, turnedSize } from './spec';

/*
 * Worker only. Rotate, flip and straighten on the GPU (`render.ts`):
 * quarter turns and flips move whole pixels; a tilt draws the picture
 * turned through `resample.ts`'s mesh, read bicubically as a canvas's
 * high-quality drawing reads it, over the background or with its corners
 * filled from the picture (the fill found on the 8-bit picture, as it is
 * new content; the rest stays in floats).
 */

/** A quarter turn or flip: each pixel from the one it lands on, whole. */
const TURN: PixelPass = {
  name: 'turn',
  values: ['cos', 'sin', 'fx', 'fy'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let source = vec2f(textureDimensions(input));
  let p = vec2f(here) + 0.5 - vec2f(textureDimensions(output)) / 2.0;
  let back = vec2f(values.cos * p.x + values.sin * p.y, -values.sin * p.x + values.cos * p.y);
  let q = vec2f(values.fx, values.fy) * back + source / 2.0;
  let at = clamp(vec2i(floor(q)), vec2i(0), vec2i(source) - 1);
  return textureLoad(input, vec2u(at), 0);
}
`,
};

function turned(
  device: GPUDevice,
  input: Picture,
  degrees: number,
  flipH: boolean,
  flipV: boolean,
): Picture {
  if (!degrees && !flipH && !flipV) return input;
  const theta = (degrees * Math.PI) / 180;
  return runPixelPass(
    device,
    TURN,
    input,
    {
      cos: Math.round(Math.cos(theta)),
      sin: Math.round(Math.sin(theta)),
      fx: flipH ? -1 : 1,
      fy: flipV ? -1 : 1,
    },
    turnedSize(input, degrees),
  );
}

/** `input` turned `degrees` round its middle into the middle of a `size` canvas, clear around it. */
function tilted(
  device: GPUDevice,
  input: Picture,
  degrees: number,
  size: { width: number; height: number },
): Picture {
  return mappedPicture(
    device,
    input,
    tiltMap(input, degrees, size),
    size,
    null,
    'bicubic',
  );
}

/** Alpha under which a corner pixel is outside the picture, to fill. */
const OUTSIDE = 250 / 255;

const WHITE: PixelPass = {
  name: 'white',
  values: [],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  return vec4f(1.0);
}
`,
};

/**
 * The tilted picture grown with its corners filled from it, where a plain
 * white sheet turned the same way doesn't reach (`render.ts`'s `filled`).
 */
async function filled(
  device: GPUDevice,
  input: Picture,
  degrees: number,
): Promise<Picture> {
  const size = straightenedSize(input, degrees, 'fill');
  const grown = tilted(device, input, degrees, size);
  const white = runPixelPass(device, WHITE, input, {});
  const sheet = tilted(device, white, degrees, size);
  closePicture(device, white);
  const reach = await floatsOf(device, sheet);
  closePicture(device, sheet);
  const { width, height } = size;
  const hole = new Uint8Array(width * height);
  for (let p = 0; p < hole.length; p++) {
    hole[p] = reach[p * 4 + 3] < OUTSIDE ? 1 : 0;
  }
  const floats = await floatsOf(device, grown);
  closePicture(device, grown);
  // Its levels as `levelsOf` reads them: clipped and rounded.
  const bytes = new Uint8ClampedArray(floats.length);
  for (let i = 0; i < floats.length; i++) bytes[i] = floats[i] * 255;
  const fill = fillEdges({ width, height, data: bytes }, hole).data;
  for (let p = 0; p < hole.length; p++) {
    if (!hole[p]) continue;
    for (let c = 0; c < 4; c++) floats[p * 4 + c] = fill[p * 4 + c] / 255;
  }
  return pictureOfFloats(device, width, height, floats);
}

/**
 * The tilted picture in 8 bits that Fill finds its corners on (`filled`):
 * the bench gives it to the exact fill, which is new content made from
 * those bytes; null when the layer fills nothing.
 */
export async function fillBytesOf(
  device: GPUDevice,
  input: Picture,
  props: Parameters<GpuRenderer<typeof transform.props>>[1],
): Promise<Uint8ClampedArray | null> {
  if (!props.angle || props.edges !== 'fill') return null;
  const turn = turned(
    device,
    input,
    Number(props.rotate),
    props.flipH,
    props.flipV,
  );
  const size = straightenedSize(turn, props.angle, 'fill');
  const grown = tilted(device, turn, props.angle, size);
  const bytes = await levelsOf(device, grown);
  closePicture(device, grown);
  if (turn !== input) closePicture(device, turn);
  return bytes;
}

export const gpuTransform: GpuRenderer<typeof transform.props> = async (
  input,
  props,
  { device, status },
) => {
  const turn = turned(
    device,
    input,
    Number(props.rotate),
    props.flipH,
    props.flipV,
  );
  if (!props.angle) return turn;
  let out: Picture;
  if (props.edges === 'fill') {
    status('Filling the corners…');
    out = await filled(device, turn, props.angle);
  } else {
    const size = straightenedSize(turn, props.angle, props.edges);
    out = tilted(device, turn, props.angle, size);
    if (props.edges === 'expand') {
      const background = rgbaOf(props.background);
      if (background[3] > 0) {
        const over = framedPicture(device, out, size, {
          at: { x: 0, y: 0 },
          background,
        });
        closePicture(device, out);
        out = over;
      }
    }
  }
  if (turn !== input) closePicture(device, turn);
  return out;
};
