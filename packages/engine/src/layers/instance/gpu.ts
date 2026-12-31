import {
  AROUND,
  copiedBox,
  slicedBox,
  slicedScale,
  uprightBox,
} from '../../core/area/copy-box';
import { placementBox } from '../../core/place/geometry';
import { nineSliceCells, nineSliceCuts } from '../../core/place/nine-slice';
import { isDistorted, isWholeFrame } from '../../core/place/placement';
import type { Placement, Rect, Size } from '../../core/types';
import { drawnBoxOf } from '../../render/gpu/bounds';
import { emptyPicture } from '../../render/gpu/empty';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture, type Picture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { placedPicture } from '../../render/gpu/resample';
import type { instance } from './spec';

/*
 * Worker only. An instance on the GPU (`render.ts`): the original drawn
 * alone (`GpuContext.layer`), placed in its box as a picture is
 * (`placedPicture`); with 9-slice guides first drawn at the placement's
 * size with its corners kept, every cell in one pass (`SLICED`). An
 * overlay.
 */

/**
 * Each pixel of the 9-sliced picture read from its cell of the original
 * (`core/place/nine-slice.ts`'s `slicedSource`, across and down), between its
 * pixels on premultiplied color; clear past the drawn part.
 */
const SLICED: PixelPass = {
  name: 'nine-slice',
  values: [
    'from0',
    'from1',
    'from2',
    'from3',
    'to0',
    'to1',
    'to2',
    'to3',
    'down_from0',
    'down_from1',
    'down_from2',
    'down_from3',
    'down_to0',
    'down_to1',
    'down_to2',
    'down_to3',
  ],
  code: /* wgsl */ `
fn source_of(x: f32, f: vec4f, t: vec4f) -> f32 {
  if (x < t.x || x >= t.w) { return -1.0e9; }
  if (x < t.y) { return f.x + (x - t.x) * (f.y - f.x) / (t.y - t.x); }
  if (x < t.z) { return f.y + (x - t.y) * (f.z - f.y) / (t.z - t.y); }
  return f.z + (x - t.z) * (f.w - f.z) / (t.w - t.z);
}
fn premultiplied_at(p: vec2i) -> vec4f {
  let c = load_at(input, p);
  return vec4f(c.rgb * c.a, c.a);
}
fn pixel(color: vec4f) -> vec4f {
  let x = source_of(
    f32(here.x) + 0.5,
    vec4f(values.from0, values.from1, values.from2, values.from3),
    vec4f(values.to0, values.to1, values.to2, values.to3),
  );
  let y = source_of(
    f32(here.y) + 0.5,
    vec4f(values.down_from0, values.down_from1, values.down_from2, values.down_from3),
    vec4f(values.down_to0, values.down_to1, values.down_to2, values.down_to3),
  );
  if (x < -1.0e8 || y < -1.0e8) { return vec4f(0.0); }
  let p = vec2f(x, y) - 0.5;
  let base = floor(p);
  let k = p - base;
  let i = vec2i(base);
  let top = mix(premultiplied_at(i), premultiplied_at(i + vec2i(1, 0)), k.x);
  let bottom = mix(premultiplied_at(i + vec2i(0, 1)), premultiplied_at(i + vec2i(1, 1)), k.x);
  let sum = mix(top, bottom, k.y);
  if (sum.a <= 0.0) { return vec4f(0.0); }
  return vec4f(sum.rgb / sum.a, sum.a);
}
`,
};

/**
 * What the original drew at `size` (the placement's), its 9-slice
 * `guides` keeping the corners' size (`render.ts`'s `sliced`): placed at
 * that size it scales no more. Null when no cell is left.
 */
export async function slicedPicture(
  device: GPUDevice,
  drawn: Picture,
  guides: Rect,
  size: { width: number; height: number },
): Promise<Picture | null> {
  const part = (await drawnBoxOf(device, drawn)) ?? {
    x: 0,
    y: 0,
    width: drawn.width,
    height: drawn.height,
  };
  // As a canvas of that size holds it: whole pixels, at least one.
  const width = Math.max(1, Math.round(Math.abs(size.width)));
  const height = Math.max(1, Math.round(Math.abs(size.height)));
  const scale = { x: width / drawn.width, y: height / drawn.height };
  if (!nineSliceCells(part, guides, scale).length) return null;
  const { across, down } = nineSliceCuts(part, guides, scale);
  const values: Record<string, number> = {};
  for (let k = 0; k < 4; k++) {
    values[`from${k}`] = across.from[k];
    values[`to${k}`] = across.to[k];
    values[`down_from${k}`] = down.from[k];
    values[`down_to${k}`] = down.to[k];
  }
  return runPixelPass(device, SLICED, drawn, values, { width, height });
}

/** `render.ts`'s `slicedCopy`. */
async function slicedCopy(
  device: GPUDevice,
  drawn: Picture,
  { placement, source, slices }: Copy,
  image: Size,
): Promise<Picture | null> {
  const upright = uprightBox(source, image, AROUND);
  if (!upright) return null;
  const picture = placedPicture(device, drawn, upright.box, upright.size);
  try {
    const part = await drawnBoxOf(device, picture);
    if (!part) return null;
    const scale = slicedScale(part, upright, placement, image);
    const made = await slicedPicture(device, picture, slices, {
      width: picture.width * scale.x,
      height: picture.height * scale.y,
    });
    if (!made) return null;
    const box = isDistorted(placement)
      ? placement
      : slicedBox(part, scale, upright, placement, image);
    const placed = box && placedPicture(device, made, box, image);
    closePicture(device, made);
    return placed;
  } finally {
    closePicture(device, picture);
  }
}

type Copy = { placement: Placement; source: Placement; slices: Rect };

/** `render.ts`'s `placedCopy`. */
function placedCopy(
  device: GPUDevice,
  drawn: Picture,
  copy: Copy,
  image: Size,
): Picture | null {
  const whole = copiedBox(copy.placement, copy.source, image);
  if (whole) return placedPicture(device, drawn, whole, image);
  const upright = uprightBox(copy.source, image);
  if (!upright) return null;
  const picture = placedPicture(device, drawn, upright.box, upright.size);
  const placed = placedPicture(device, picture, copy.placement, image);
  closePicture(device, picture);
  return placed;
}

export const gpuInstance: GpuRenderer<typeof instance.props> = async (
  input,
  props,
  { device, layer },
) => {
  if (!props.of) throw new Error('This instance draws no layer.');
  const drawn = layer ? await layer(props.of) : null;
  if (!drawn) throw new Error('The layer this instance draws is gone.');
  if (isWholeFrame(props.placement) && isWholeFrame(props.source)) return drawn;
  try {
    let made: Picture | null;
    if (!props.nineSlice) made = placedCopy(device, drawn, props, input);
    else if (isWholeFrame(props.source)) {
      const picture = await slicedPicture(
        device,
        drawn,
        props.slices,
        placementBox(props.placement, input),
      );
      made = picture && placedPicture(device, picture, props.placement, input);
      if (picture) closePicture(device, picture);
    } else made = await slicedCopy(device, drawn, props, input);
    return made ?? emptyPicture(device, input.width, input.height);
  } finally {
    closePicture(device, drawn);
  }
};
