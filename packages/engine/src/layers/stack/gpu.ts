import {
  closePicture,
  floatsOf,
  type Picture,
  pictureOfFloats,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { sizedPicture } from '../../render/gpu/resample-filter';
import { pictureOfPlane, planeOfPicture } from '../../render/gpu/tiles';
import { memoryBudget } from '../../render/memory-budget';
import { scratchFree, spilling } from '../../render/spill-work';
import { alignAffine, IDENTITY, warpLayer } from '../../stack/align';
import { stackWork } from '../../stack/budget';
import {
  exposureFusion,
  focusStack,
  grayOf,
  type StackMode,
  stackPixels,
} from '../../stack/merge';
import type { Layer } from '../../stack/pyramid';
import {
  mergeSpilled,
  type SpilledShot,
  warpSpilled,
} from '../../stack/spilled';
import { ALIGN_SIDE, scaled } from './align-size';
import type { stack } from './spec';

/*
 * Worker only. Stacking photos on the GPU engine (`render.ts`): each photo
 * read from its unrounded floats, at this photo's size as the 8-bit
 * layer's canvas draws it (Photoshop's bicubic), lined up on small copies
 * and merged on the CPU (`stack/`: affine alignment, exposure fusion,
 * focus stacking, mean and median: solvers over every photo at once), in
 * floats, light past white kept. At this photo's size (one texture
 * holds it, and so each photo sized to it); what the merge holds meanwhile
 * is weighed against the engine's memory budget first (`stack/budget.ts`):
 * within it, in memory; past it, a band at a time with the rest on the
 * disk's scratch (`stack/spilled.ts`, the same pixels).
 */

/** `picture` as RGB floats at `width` × `height`. */
async function layerOf(
  device: GPUDevice,
  picture: Picture,
  width: number,
  height: number,
): Promise<Layer> {
  const sized = sizedPicture(device, picture, width, height);
  const floats = await floatsOf(device, sized);
  if (sized !== picture) closePicture(device, sized);
  const data = new Float32Array(width * height * 3);
  for (let p = 0; p < width * height; p++) {
    data[p * 3] = floats[p * 4];
    data[p * 3 + 1] = floats[p * 4 + 1];
    data[p * 3 + 2] = floats[p * 4 + 2];
  }
  return { width, height, channels: 3, data };
}

export const gpuStack: GpuRenderer<typeof stack.props> = async (
  input,
  props,
  { device, photo, status },
) => {
  const { width, height } = input;
  const others = props.photos
    .map((id) => photo(id))
    .filter((shot): shot is Picture => shot !== null);
  if (!others.length) return input;
  // At this photo's size, never shrunk; past the memory budget, a band at
  // a time on the disk's scratch, and said so before any photo is read
  // when the disk has no room.
  const { spill } = stackWork(
    { width, height },
    others.length + 1,
    String(props.mode),
    memoryBudget(),
    scratchFree(),
  );
  status('Merging photos…');
  const small = Math.min(1, ALIGN_SIDE / Math.max(width, height));
  const sw = Math.max(8, Math.round(width * small));
  const sh = Math.max(8, Math.round(height * small));
  const reference = props.align
    ? grayOf(await layerOf(device, input, sw, sh))
    : null;
  /** The warp that lines `other` up with this photo, found on small copies. */
  const warpOf = async (other: Picture) => {
    const warp = alignAffine(
      reference as Float32Array,
      grayOf(await layerOf(device, other, sw, sh)),
      sw,
      sh,
    );
    return warp === IDENTITY ? warp : scaled(warp, width / sw);
  };
  if (spill) {
    return spilling('Merging these photos', input, spill, async (pool) => {
      const side = device.limits.maxTextureDimension2D;
      const planeOf = (picture: Picture) =>
        planeOfPicture(device, picture, width, height, pool, {
          side,
          channels: 3,
        });
      const shots: SpilledShot[] = [
        { image: await planeOf(input), covered: null },
      ];
      for (const other of others) {
        const image = await planeOf(other);
        if (!reference) {
          shots.push({ image, covered: null });
          continue;
        }
        shots.push(await warpSpilled(image, await warpOf(other), pool));
        image.close();
      }
      const merged = await mergeSpilled(shots, String(props.mode), pool);
      for (const { image, covered } of shots) {
        image.close();
        covered?.close();
      }
      return pictureOfPlane(device, merged, pool);
    });
  }
  const images = [await layerOf(device, input, width, height)];
  const covered: Uint8Array[] = [new Uint8Array(width * height).fill(1)];
  for (const other of others) {
    const image = await layerOf(device, other, width, height);
    if (!reference) {
      images.push(image);
      covered.push(covered[0]);
      continue;
    }
    // The warp is found on copies of the same size, so it scales up whole.
    const lined = warpLayer(image, await warpOf(other));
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
  const out = new Float32Array(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    out[p * 4] = merged.data[p * 3];
    out[p * 4 + 1] = merged.data[p * 3 + 1];
    out[p * 4 + 2] = merged.data[p * 3 + 2];
    out[p * 4 + 3] = 1;
  }
  return pictureOfFloats(device, width, height, out);
};
