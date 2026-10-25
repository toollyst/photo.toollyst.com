import { createCanvas } from '../../render/canvas';
import { alignAffine, IDENTITY, type Warp, warpLayer } from '../../stack/align';
import {
  exposureFusion,
  focusStack,
  grayOf,
  type StackMode,
  stackPixels,
} from '../../stack/merge';
import type { Layer } from '../../stack/pyramid';
import type { LayerRenderer } from '../define';
import type { stack } from './spec';

/** The long side photos are lined up at: plenty for a warp, quick to find. */
export const ALIGN_SIDE = 768;

/** A picture as RGB floats 0–1 at `width` × `height`. */
function floatsOf(
  picture: CanvasImageSource,
  width: number,
  height: number,
): Layer {
  const [, context] = createCanvas(width, height);
  context.drawImage(picture, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  const out = new Float32Array(width * height * 3);
  for (let p = 0; p < width * height; p++) {
    out[p * 3] = data[p * 4] / 255;
    out[p * 3 + 1] = data[p * 4 + 1] / 255;
    out[p * 3 + 2] = data[p * 4 + 2] / 255;
  }
  return { width, height, channels: 3, data: out };
}

/** A warp found at a small size, for the full size (`scale` times larger). */
export const scaled = (warp: Warp, scale: number): Warp => [
  warp[0],
  warp[1],
  warp[2],
  warp[3],
  warp[4] * scale,
  warp[5] * scale,
];

export const renderStack: LayerRenderer<typeof stack.props> = (
  input,
  props,
  context,
) => {
  const { width, height } = input;
  const others = props.photos
    .map((id) => context.photo(id))
    .filter((photo): photo is ImageBitmap => photo !== null);
  if (!others.length) return input;
  context.status('Merging photos…');
  const images = [floatsOf(input, width, height)];
  const covered: Uint8Array[] = [new Uint8Array(width * height).fill(1)];
  const small = Math.min(1, ALIGN_SIDE / Math.max(width, height));
  const sw = Math.max(8, Math.round(width * small));
  const sh = Math.max(8, Math.round(height * small));
  const reference = props.align ? grayOf(floatsOf(input, sw, sh)) : null;
  for (const other of others) {
    const image = floatsOf(other, width, height);
    if (!reference) {
      images.push(image);
      covered.push(covered[0]);
      continue;
    }
    // The warp is found on copies of the same size, so it scales up whole.
    const warp = alignAffine(
      reference,
      grayOf(floatsOf(other, sw, sh)),
      sw,
      sh,
    );
    const lined = warpLayer(
      image,
      warp === IDENTITY ? warp : scaled(warp, width / sw),
    );
    images.push(lined.image);
    covered.push(lined.covered);
  }
  const mode = String(props.mode);
  const merged =
    mode === 'hdr'
      ? exposureFusion(images, covered)
      : mode === 'focus'
        ? focusStack(images, covered)
        : stackPixels(images, mode as StackMode, covered);
  const [canvas, ctx] = createCanvas(width, height);
  const out = ctx.createImageData(width, height);
  for (let p = 0; p < width * height; p++) {
    out.data[p * 4] = merged.data[p * 3] * 255;
    out.data[p * 4 + 1] = merged.data[p * 3 + 1] * 255;
    out.data[p * 4 + 2] = merged.data[p * 3 + 2] * 255;
    out.data[p * 4 + 3] = 255;
  }
  ctx.putImageData(out, 0, 0);
  return canvas;
};
