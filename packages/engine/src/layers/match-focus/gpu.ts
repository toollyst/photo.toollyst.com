import {
  FOCUS_FAINT,
  focusArea,
  focusMove,
  focusSpread,
} from '../../filters/composite';
import { boxBlurPicture } from '../../render/gpu/blur';
import { drawnBoxOf } from '../../render/gpu/bounds';
import { edgeBlurOf } from '../../render/gpu/edge-blur';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import {
  closePicture,
  type Picture,
  type PictureBox,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { sizedPicture } from '../../render/gpu/resample-filter';
import type { matchFocus } from './spec';

/*
 * Worker only. Match Focus on the GPU (`render.ts`, `filters/composite.ts`):
 * how blurred both pictures' edges are is read from their unrounded
 * floats round what the layer holds (`edgeBlurOf`), and the layer blurred
 * by the difference, premultiplied, by the same box blurs, over its box
 * and as far as the blur reaches.
 */

const PREMULTIPLY: PixelPass = {
  name: 'focus premultiply',
  values: [],
  code: 'fn pixel(c: vec4f) -> vec4f { return vec4f(c.rgb * c.a, c.a); }',
};

/** The blur over the box (`x`, `y`, `w`, `h`), the input elsewhere. */
const FOCUSED: PixelPass = {
  name: 'focus blurred',
  values: ['x', 'y', 'w', 'h', 'faint'],
  pictures: ['blurred'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let p = vec2f(here);
  if (p.x < values.x || p.y < values.y ||
      p.x >= values.x + values.w || p.y >= values.y + values.h) {
    return color;
  }
  let b = textureLoad(blurred, here, 0);
  if (b.a < values.faint) { return vec4f(color.rgb, 0.0); }
  return vec4f(b.rgb / b.a, b.a);
}
`,
};

/** `focusBlur` on the GPU: what matching `input` to `background` (its size) blurs by, σ in pixels, read in `area`. */
export async function focusSigmaOf(
  device: GPUDevice,
  input: Picture,
  background: Picture,
  area: PictureBox,
  amount: number,
): Promise<number> {
  const theirs = await edgeBlurOf(device, background, area, false);
  if (theirs === null) return 0;
  const mine = await edgeBlurOf(device, input, area, true);
  return focusMove(mine, theirs, amount);
}

/** Off a layer there is no background to match: the input as it is. */
export const gpuMatchFocus: GpuRenderer<typeof matchFocus.props> = async (
  input,
  props,
  { device, under },
) => {
  const amount = props.amount / 100;
  if (!under || amount <= 0) return input;
  const { width, height } = input;
  const drawn = await drawnBoxOf(device, input);
  if (!drawn) return input;
  const box = {
    left: drawn.x,
    top: drawn.y,
    right: drawn.x + drawn.width - 1,
    bottom: drawn.y + drawn.height - 1,
  };
  const area = focusArea(box, width, height);
  const background = sizedPicture(device, under, width, height);
  let sigma: number;
  try {
    sigma = await focusSigmaOf(device, input, background, area, amount);
  } finally {
    if (background !== under) closePicture(device, background);
  }
  if (!sigma) return input;
  const spread = focusSpread(sigma);
  const x = Math.max(0, box.left - spread);
  const y = Math.max(0, box.top - spread);
  const colors = runPixelPass(device, PREMULTIPLY, input, {});
  const blurred = boxBlurPicture(device, colors, sigma);
  if (blurred !== colors) closePicture(device, colors);
  const out = runPixelPass(
    device,
    FOCUSED,
    input,
    {
      x,
      y,
      w: Math.min(width, box.right + spread + 1) - x,
      h: Math.min(height, box.bottom + spread + 1) - y,
      faint: FOCUS_FAINT,
    },
    { pictures: { blurred } },
  );
  closePicture(device, blurred);
  return out;
};
