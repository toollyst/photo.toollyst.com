import type { Plane } from '../../core/spill-plane';
import { alignerOnFiles } from '../../render/files';
import {
  gridOfPicture,
  gridOfPlane,
  rowsInMemory,
  rowsSpilled,
} from '../../render/gpu/bands';
import { type OtherPhoto, planeOfPhoto } from '../../render/gpu/other-photo';
import {
  closePicture,
  floatsOf,
  newPicture,
  type Picture,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import {
  type Sizer,
  sizedPicture,
  sizer,
} from '../../render/gpu/resample-filter';
import { planeOfPicture } from '../../render/gpu/tiles';
import { memoryBudget } from '../../render/memory-budget';
import { scratchFree, spilling } from '../../render/spill-work';
import type { Warp } from '../../stack/align';
import { stackWork } from '../../stack/budget';
import { ALIGN_SIDE, scaled } from './align-size';
import { type GpuShot, mergeOn, type ShotSizing } from './merge-gpu';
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
  { device, photo, status, progress },
) => {
  const { width, height } = input;
  const others = props.photos
    .map((id) => photo(id))
    .filter((shot): shot is OtherPhoto => shot !== null);
  if (!others.length) return input;
  const mode = String(props.mode);
  // At this photo's size, never shrunk; past the memory budget, a band at
  // a time on the disk's scratch, and said so before any photo is read
  // when the disk has no room.
  const { spill, kept } = stackWork(
    { width, height },
    [input, ...others],
    mode,
    memoryBudget(),
    scratchFree(),
  );
  status('Merging photos…');
  const small = Math.min(1, ALIGN_SIDE / Math.max(width, height));
  const sw = Math.max(8, Math.round(width * small));
  const sh = Math.max(8, Math.round(height * small));
  // The warps that line the others up with this photo, found on small
  // copies (none: as it is), each photo on a file worker as soon as its
  // copy is read off the GPU, while the GPU sizes the photos and merges
  // those already lined up; found on copies of the same size, so each
  // scales up whole.
  let warps: Promise<Warp | null>[] = others.map(async () => null);
  if (props.align) {
    const lineUp = grayAt(device, input, sw, sh).then((reference) =>
      alignerOnFiles(reference, sw, sh),
    );
    // Past the budget, one photo put up at a time to be made small.
    let turn: Promise<unknown> = Promise.resolve();
    const small = (other: OtherPhoto) => {
      const made = async () => {
        try {
          return await grayAt(device, await other.picture(), sw, sh);
        } finally {
          if (spill) other.letGo();
        }
      };
      if (!spill) return made();
      const mine = turn.then(made);
      turn = mine.catch(() => {});
      return mine;
    };
    warps = others.map(async (other) => {
      const [align, moving] = await Promise.all([lineUp, small(other)]);
      const warp = await align(moving);
      return warp && scaled(warp, width / sw);
    });
  }
  // Waited on in the merge; a failure is told there, never unheard.
  for (const warp of warps) warp.catch(() => {});
  // How far: each photo lined up (when they are), and each merged.
  const total = (props.align ? others.length : 0) + others.length + 1;
  let lined = 0;
  let merging = 0;
  const tell = () => progress?.(lined + merging, total);
  if (props.align) {
    for (const warp of warps) {
      warp.then(
        () => {
          lined++;
          tell();
        },
        () => {},
      );
    }
  }
  const merged = (done: number, of: number) => {
    merging = (done / of) * (others.length + 1);
    tell();
  };
  const output = newPicture(device, width, height);
  try {
    if (spill) {
      await spilling('Merging these photos', input, spill, async (pool) => {
        const rows = rowsSpilled(device, pool);
        const side = device.limits.maxTextureDimension2D;
        const shots: GpuShot[] = [{ image: gridOfPicture(input), warp: null }];
        const planes: Plane[] = [];
        try {
          for (const other of others) {
            // Read a band of rows at a time from where the engine keeps
            // it, never all put up; a shot of another size is put up
            // alone and sized in parts, into the pool.
            let image = gridOfPlane(planeOfPhoto(other, pool));
            if (other.width !== width || other.height !== height) {
              try {
                const plane = await planeOfPicture(
                  device,
                  await other.picture(),
                  width,
                  height,
                  pool,
                  { side },
                );
                planes.push(plane);
                image = gridOfPlane(plane);
              } finally {
                other.letGo();
              }
            }
            shots.push({ image, warp: warps[shots.length - 1] });
          }
          await mergeOn(rows, shots, mode, gridOfPicture(output), merged);
        } finally {
          for (const plane of planes) plane.close();
        }
      });
      return output;
    }
    const rows = rowsInMemory(device);
    const shots: GpuShot[] = [{ image: gridOfPicture(input), warp: null }];
    const sizers: Sizer[] = [];
    // Within the budget, every photo on the GPU at once.
    const pictures = await Promise.all(others.map((other) => other.picture()));
    for (const other of pictures) {
      const warp = warps[shots.length - 1];
      if (other.width === width && other.height === height) {
        shots.push({ image: gridOfPicture(other), warp });
        continue;
      }
      // Sized when it is used, and let go after: never every shot sized
      // at once.
      let bands: Sizer | null = null;
      const image: ShotSizing = {
        whole: () => ({
          ...gridOfPicture(sizedPicture(device, other, width, height)),
          owned: true,
        }),
        rows: (top, bottom) => {
          if (!bands) {
            bands = sizer(device, other, width, height);
            sizers.push(bands);
          }
          const part = bands.rows(top, bottom + 1);
          return {
            texture: part.texture,
            done: () => closePicture(device, part),
          };
        },
      };
      shots.push({ image, warp });
    }
    try {
      await mergeOn(rows, shots, mode, gridOfPicture(output), merged, kept);
    } finally {
      for (const bands of sizers) bands.close();
    }
    return output;
  } catch (error) {
    closePicture(device, output);
    throw error;
  }
};
