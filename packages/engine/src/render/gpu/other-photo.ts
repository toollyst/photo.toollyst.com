import type {
  Box,
  PlaneReader,
  SpillPool,
} from '../../core/pixels/spill-plane';
import { type Grid, gridOfPlane } from './bands';
import { floatsOf, type Picture } from './picture';

/*
 * Worker only. Another photo a layer reads (an image layer's picture,
 * Merge photos' and Panorama's shots, a PDF's pages …), as the engine
 * keeps it: on the GPU, or on the disk's scratch past the memory budget
 * (`render/cache.ts`). One handle for every layer that reads one
 * (`GpuContext.photo`): a layer that needs it whole asks for its picture
 * (read back when it is on the disk); one that works a band at a time
 * reads only the rows it needs, so 80 shots of 24 MP are never all put up
 * at once.
 */

export type OtherPhoto = {
  readonly width: number;
  readonly height: number;
  /**
   * All of it on the GPU (read back first when it is on the scratch),
   * kept until the step is done or `letGo` says so. Read it, never close
   * it.
   */
  picture(): Promise<Picture>;
  /**
   * Rows `top`–`bottom` (not including it), RGBA floats, row by row:
   * read off the GPU, or only those rows off the scratch. A copy, the
   * caller's.
   */
  rows(top: number, bottom: number): Promise<Float32Array>;
  /**
   * Its picture where it is on the GPU now, held till `done`: for one
   * pass over some of its rows, with nothing read back or put up. Null
   * where it is on the scratch.
   */
  onGpu(): Promise<{ picture: Picture; done(): void } | null>;
  /** Done with its picture before the step is: the engine may let it go (to the scratch). */
  letGo(): void;
};

/** `picture` as another photo, kept by whoever made it: for benches and tests. */
export function otherOfPicture(
  device: GPUDevice,
  picture: Picture,
): OtherPhoto {
  return {
    width: picture.width,
    height: picture.height,
    picture: async () => picture,
    rows: (top, bottom) =>
      floatsOf(device, picture, {
        x: 0,
        y: top,
        width: picture.width,
        height: bottom - top,
      }),
    onGpu: async () => ({ picture, done: () => {} }),
    letGo: () => {},
  };
}

/** Photo `id`'s picture (`photo`: the context's), or null when there is none or it is not open. */
export async function pictureOfPhoto(
  photo: (photoId: string) => OtherPhoto | null,
  id: string | undefined,
): Promise<Picture | null> {
  const other = id ? photo(id) : null;
  return other ? other.picture() : null;
}

/**
 * Another photo read a part at a time as a plane of `pool` is
 * (`render/gpu/bands.ts`'s spilled passes): each part only its rows,
 * from wherever the engine keeps it, counted in the pool until given back.
 */
function planeOfPhoto(other: OtherPhoto, pool: SpillPool): PlaneReader {
  const { width, height } = other;
  return {
    width,
    height,
    channels: 4,
    async read(box: Box = { x: 0, y: 0, width, height }) {
      const bytes = box.width * box.height * 16;
      await pool.take(bytes);
      try {
        const rows = await other.rows(box.y, box.y + box.height);
        if (box.x === 0 && box.width === width) return rows;
        const part = new Float32Array(box.width * box.height * 4);
        for (let y = 0; y < box.height; y++) {
          const from = (y * width + box.x) * 4;
          part.set(
            rows.subarray(from, from + box.width * 4),
            y * box.width * 4,
          );
        }
        return part;
      } catch (error) {
        pool.done(bytes);
        throw error;
      }
    },
  };
}

/**
 * Another photo as a grid of a pass made a band at a time: bound as it is
 * where the engine has it on the GPU, only while a band reads it (held to
 * the end, 80 shots would be); its rows read and put up where it is on the
 * scratch. The same pixels either way.
 */
export const gridOfPhoto = (other: OtherPhoto, pool: SpillPool): Grid => ({
  ...gridOfPlane(planeOfPhoto(other, pool)),
  async onGpu() {
    const there = await other.onGpu();
    return there && { texture: there.picture.texture, done: there.done };
  },
});
