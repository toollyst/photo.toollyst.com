import {
  FLOAT_TRIM,
  floatTrimBelow,
  type TrimBox,
  type TrimBy,
  trimBoxOfFloats,
  trimmedTo,
} from '../../core/pixels/trim';
import {
  drawnBoxOf,
  type PixelTest,
  testedBoxesOf,
} from '../../render/gpu/bounds';
import { framedPicture } from '../../render/gpu/frame';
import { floatsOf, type Picture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { trim } from './spec';

/*
 * Worker only. Trim on the GPU (`render.ts`): the same box, found as on
 * the picture's own floats (`trimBoxOfFloats`): within half a level of
 * 255 is the same, so a resample's float noise is never kept. The GPU
 * finds the box of what is kept and only it is read back: clear is
 * decided exactly in float32 (`floatTrimBelow`); a color off by exactly
 * the float32 nearest the tolerance might be either, and when such a
 * pixel lies past what surely is kept, the picture is read back and
 * decided on the CPU.
 */

/**
 * What a corner's color keeps: a pixel (clear when its alpha is at most
 * `values.y`, as `trimBoxOfFloats` clears it) off the corner's (at
 * `values.z`, `values.w`) by more than `values.x` (the tolerance in
 * float32) in any channel; one off by exactly that, rounded, might be.
 */
const OFF_CORNER: PixelTest = {
  name: 'trim: off the corner',
  code: /* wgsl */ `
fn shown(c: vec4f) -> vec4f {
  return select(c, vec4f(0.0), c.a <= values.y);
}
fn test(c: vec4f, at: vec2u) -> u32 {
  let corner = shown(textureLoad(input, vec2u(u32(values.z), u32(values.w)), 0));
  let off = abs(shown(c) - corner);
  if (any(off > vec4f(values.x))) { return 2u; }
  if (any(off == vec4f(values.x))) { return 1u; }
  return 0u;
}
`,
};

const contains = (outer: TrimBox, inner: TrimBox) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

/** The box of what `by` keeps of `input` (`trimBox`'s kept pixels), found on the GPU when it can decide. */
async function keptBoxOf(
  device: GPUDevice,
  input: Picture,
  by: TrimBy,
): Promise<TrimBox | null | 'unsure'> {
  const clear = floatTrimBelow();
  if (by === 'clear') return drawnBoxOf(device, input, clear);
  const corner =
    by === 'top-left' ? [0, 0] : [input.width - 1, input.height - 1];
  const { sure, maybe } = await testedBoxesOf(device, input, OFF_CORNER, [
    Math.fround(FLOAT_TRIM),
    clear,
    ...corner,
  ]);
  if (maybe && !(sure && contains(sure, maybe))) return 'unsure';
  return sure;
}

export const gpuTrim: GpuRenderer<typeof trim.props> = async (
  input,
  props,
  { device },
) => {
  const { width, height } = input;
  const by = props.by as TrimBy;
  const kept = await keptBoxOf(device, input, by);
  const box =
    kept === 'unsure'
      ? trimBoxOfFloats(await floatsOf(device, input), width, height, by, props)
      : trimmedTo(kept, width, height, props);
  if (!box) return input;
  return framedPicture(device, input, box, { at: { x: -box.x, y: -box.y } });
};
