import { testedBoxesOf } from '../../render/gpu/bounds';
import { rgbaOf } from '../../render/gpu/color';
import { framedPicture } from '../../render/gpu/frame';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { gpuFill, holeOnGpu } from '../../render/gpu/patch-match';
import {
  closePicture,
  floatsOf,
  type LevelReadout,
  levelsBy,
  type Picture,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { mappedPicture } from '../../render/gpu/resample';
import { straightenedSize, tiltMap, type transform, turnedSize } from './spec';

/*
 * Worker only. Rotate, flip and straighten on the GPU (`render.ts`):
 * quarter turns and flips move whole pixels; a tilt draws the picture
 * turned through `resample.ts`'s mesh, read bicubically as a canvas's
 * high-quality drawing reads it, over the background or with its corners
 * filled from the picture by the GPU's content-aware fill, in floats.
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
const WGSL_OUTSIDE = `fn outside(a: f32) -> bool { return a < ${OUTSIDE}; }`;

const WHITE: PixelPass = {
  name: 'white',
  values: [],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  return vec4f(1.0);
}
`,
};

/** A white sheet's tilt read as where to fill: where it doesn't reach. */
const WGSL_HOLE = `${WGSL_OUTSIDE}
fn hole(c: vec4f) -> bool { return outside(c.a); }`;

/** The box round where a white sheet's tilt doesn't reach. */
const HOLE_BOX = {
  name: 'transform hole box',
  code: `${WGSL_HOLE}
fn test(c: vec4f, at: vec2u) -> u32 { return select(0u, 2u, hole(c)); }`,
};

/** Where to fill read off the GPU, for the bench: 1 where the sheet doesn't reach. */
const HOLE: LevelReadout = {
  name: 'transform hole',
  code: /* wgsl */ `
${WGSL_HOLE}
fn levels(c: vec4f, p: vec2u) -> vec4u {
  return vec4u(select(0u, 1u, hole(c)), 0u, 0u, 0u);
}
`,
};

/** The filled picture made opaque in the hole (where `sheet` doesn't reach), as Fill Edges makes it. */
const OPAQUE: PixelPass = {
  name: 'transform fill opaque',
  values: [],
  pictures: ['sheet'],
  code: /* wgsl */ `
${WGSL_OUTSIDE}
fn pixel(color: vec4f) -> vec4f {
  return vec4f(color.rgb, select(color.a, 1.0, outside(textureLoad(sheet, here, 0).a)));
}
`,
};

/** The seed of the corners' fill: the transform has none to give. */
const FILL_SEED = 1;

/**
 * The tilted picture and a white sheet turned the same way into the
 * straightened size: where the sheet doesn't reach is filled. Both
 * pictures are the caller's.
 */
function tiltOf(device: GPUDevice, input: Picture, degrees: number) {
  const size = straightenedSize(input, degrees, 'fill');
  const grown = tilted(device, input, degrees, size);
  const white = runPixelPass(device, WHITE, input, {});
  const sheet = tilted(device, white, degrees, size);
  closePicture(device, white);
  return { grown, sheet, size };
}

/**
 * The tilted picture grown with its corners filled from it, where a plain
 * white sheet turned the same way doesn't reach (`render.ts`'s `filled`):
 * the content-aware fill of the whole picture, on the GPU (the parallel
 * fill, `render/gpu/patch-match.ts`; the 8-bit layer runs the sequential
 * one), from its floats, and opaque there.
 */
async function filled(
  device: GPUDevice,
  input: Picture,
  degrees: number,
): Promise<Picture> {
  const { grown, sheet, size } = tiltOf(device, input, degrees);
  const box = (await testedBoxesOf(device, sheet, HOLE_BOX)).sure;
  if (!box) {
    closePicture(device, sheet);
    return grown;
  }
  // The fill writes the hole's box into `grown` and gives that box.
  const hole = holeOnGpu(device, sheet, box, WGSL_HOLE);
  const part = gpuFill(
    device,
    grown,
    box,
    hole,
    undefined,
    { x: 0, y: 0, width: size.width, height: size.height },
    FILL_SEED,
  );
  hole.destroy();
  closePicture(device, part);
  const out = runPixelPass(device, OPAQUE, grown, {}, { pictures: { sheet } });
  closePicture(device, grown);
  closePicture(device, sheet);
  return out;
}

/**
 * The tilted picture that Fill fills its corners of (`filled`), in floats,
 * and where it fills: the bench gives them to the exact fill (the
 * parallel fill's reference on the CPU), which is new content made from
 * those very floats; null when the layer fills nothing.
 */
export async function fillOf(
  device: GPUDevice,
  input: Picture,
  props: Parameters<GpuRenderer<typeof transform.props>>[1],
): Promise<{ floats: Float32Array; hole: Uint8Array; seed: number } | null> {
  if (!props.angle || props.edges !== 'fill') return null;
  const turn = turned(
    device,
    input,
    Number(props.rotate),
    props.flipH,
    props.flipV,
  );
  const { grown, sheet, size } = tiltOf(device, turn, props.angle);
  const bytes = await levelsBy(device, sheet, HOLE);
  const hole = new Uint8Array(size.width * size.height);
  for (let p = 0; p < hole.length; p++) hole[p] = bytes[p * 4];
  const floats = await floatsOf(device, grown);
  closePicture(device, grown);
  closePicture(device, sheet);
  if (turn !== input) closePicture(device, turn);
  return { floats, hole, seed: FILL_SEED };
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
