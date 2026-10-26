import { alignOnFiles } from '../../render/files';
import {
  type Grid,
  gridOfPicture,
  gridOfPlane,
  rowsInMemory,
  rowsSpilled,
} from '../../render/gpu/bands';
import {
  closePicture,
  floatsOf,
  newPicture,
  type Picture,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { sizedPicture } from '../../render/gpu/resample-filter';
import { planeOfPicture } from '../../render/gpu/tiles';
import { memoryBudget } from '../../render/memory-budget';
import { scratchFree, spilling } from '../../render/spill-work';
import type { Warp } from '../../stack/align';
import { stackWork } from '../../stack/budget';
import { ALIGN_SIDE, scaled } from './align-size';
import { type GpuShot, mergeOn } from './merge-gpu';
import type { stack } from './spec';

/*
 * Worker only. Stacking photos on the GPU engine (`render.ts`): each photo
 * at this photo's size as the 8-bit layer's canvas draws it (Photoshop's
 * bicubic), lined up by an affine warp found on small copies on the CPU
 * (`stack/align.ts`: a photo a file worker, all at once, while the GPU
 * sizes the photos), then lined up and merged on the GPU (`merge-gpu.ts`:
 * exposure fusion, focus stacking, median, mean, lighten, darken), in
 * floats, light past white kept. At this photo's size (one texture holds
 * it, and so each photo sized to it); what the merge holds meanwhile is
 * weighed against the engine's memory budget first (`stack/budget.ts`):
 * within it, whole on the GPU; past it, a band at a time with the rest on
 * the disk's scratch (`render/gpu/bands.ts`: the same passes, the same
 * pixels).
 */

/** Gray floats of `picture` at `width` × `height` (`grayOf`). */
async function grayAt(
  device: GPUDevice,
  picture: Picture,
  width: number,
  height: number,
): Promise<Float32Array> {
  const sized = sizedPicture(device, picture, width, height);
  const floats = await floatsOf(device, sized);
  if (sized !== picture) closePicture(device, sized);
  const gray = new Float32Array(width * height);
  for (let p = 0; p < gray.length; p++) {
    gray[p] =
      0.299 * floats[p * 4] +
      0.587 * floats[p * 4 + 1] +
      0.114 * floats[p * 4 + 2];
  }
  return gray;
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
  const mode = String(props.mode);
  // At this photo's size, never shrunk; past the memory budget, a band at
  // a time on the disk's scratch, and said so before any photo is read
  // when the disk has no room.
  const { spill } = stackWork(
    { width, height },
    others.length + 1,
    mode,
    memoryBudget(),
    scratchFree(),
  );
  status('Merging photos…');
  const small = Math.min(1, ALIGN_SIDE / Math.max(width, height));
  const sw = Math.max(8, Math.round(width * small));
  const sh = Math.max(8, Math.round(height * small));
  // The warps that line the others up with this photo, found on small
  // copies (none: as it is), every photo at once on the file workers
  // while the GPU sizes the photos; found on copies of the same size, so
  // each scales up whole.
  const warps: Promise<(Warp | null)[]> = props.align
    ? Promise.all([input, ...others].map((p) => grayAt(device, p, sw, sh)))
        .then(([reference, ...grays]) => alignOnFiles(reference, grays, sw, sh))
        .then((found) => found.map((warp) => warp && scaled(warp, width / sw)))
    : Promise.resolve(others.map(() => null));
  // Waited on below; a failure is told there, never unheard.
  warps.catch(() => {});
  const output = newPicture(device, width, height);
  try {
    if (spill) {
      await spilling('Merging these photos', input, spill, async (pool) => {
        const rows = rowsSpilled(device, pool);
        const side = device.limits.maxTextureDimension2D;
        const shots: GpuShot[] = [{ image: gridOfPicture(input), warp: null }];
        const planes: Grid[] = [];
        try {
          for (const other of others) {
            // A shot of another size is sized in parts, into the pool.
            let image = gridOfPicture(other);
            if (other.width !== width || other.height !== height) {
              image = gridOfPlane(
                await planeOfPicture(device, other, width, height, pool, {
                  side,
                }),
              );
              planes.push(image);
            }
            shots.push({ image, warp: null });
          }
          (await warps).forEach((warp, i) => {
            shots[i + 1].warp = warp;
          });
          await mergeOn(rows, shots, mode, gridOfPicture(output));
        } finally {
          for (const { plane } of planes) plane?.close();
        }
      });
      return output;
    }
    const sized: Picture[] = [];
    try {
      const shots: GpuShot[] = [{ image: gridOfPicture(input), warp: null }];
      for (const other of others) {
        const image = sizedPicture(device, other, width, height);
        if (image !== other) sized.push(image);
        shots.push({ image: gridOfPicture(image), warp: null });
      }
      (await warps).forEach((warp, i) => {
        shots[i + 1].warp = warp;
      });
      await mergeOn(rowsInMemory(device), shots, mode, gridOfPicture(output));
    } finally {
      for (const picture of sized) closePicture(device, picture);
    }
    return output;
  } catch (error) {
    closePicture(device, output);
    throw error;
  }
};
