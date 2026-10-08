import type { Size } from '../../core/types';
import { type SvgPart, svgPlan } from '../../svg/plan';
import { reading } from '../cache';
import { drawOnClear, pixelsAt } from '../pipeline';
import type { PhotoState, Work } from '../state';

/*
 * Worker only. The photo's last run as a vector file, whatever its format:
 * the plan (`svgPlan`) says where the picture at the bottom ends and which
 * parts above it stay vectors; a `VectorWriter` writes each in its format.
 * The SVG download is one writer (`export/svg.ts`); another vector format
 * is another writer over the same loop.
 */

export type VectorPart = Exclude<SvgPart, { type: 'picture' }>;

/** One vector format: what each part of the plan becomes, and the file. */
export type VectorWriter<Mark> = {
  /** The picture under every part, at full size. */
  base(bitmap: ImageBitmap, sourceType: string): Promise<Mark>;
  /** Steps drawn on a clear picture the size of the file (see `cropToDrawn`). */
  picture(bitmap: ImageBitmap): Promise<Mark>;
  /** A vector part; null when it goes in as a picture after all. */
  vectors(part: VectorPart, image: Size): Promise<Mark | null>;
  /** The file, with the marks from the bottom up. */
  file(image: Size, marks: Mark[]): Blob;
};

/** The photo's last run, at full size, written by `writer`. */
export async function writeVectorFile<Mark>(
  photo: PhotoState,
  writer: VectorWriter<Mark>,
): Promise<Blob> {
  const work: Work = { live: () => !photo.dropped, status: () => {} };
  const plan = svgPlan(photo.jobs);
  const base = await pixelsAt(photo, plan.base, work);
  return reading([base.bitmap], async () => {
    const image = { width: base.bitmap.width, height: base.bitmap.height };
    /** Steps `start`–`end` (one step or a whole board) on a clear picture. */
    const picture = async (start: number, end: number) => {
      const jobs = photo.jobs.slice(start, end + 1);
      const drawn = await drawOnClear(jobs, image, work, 1);
      try {
        return await writer.picture(drawn);
      } finally {
        drawn.close();
      }
    };
    const marks = [await writer.base(base.bitmap, photo.sourceType)];
    for (const part of plan.parts) {
      if (part.type === 'picture') {
        marks.push(await picture(part.start, part.end));
        continue;
      }
      const vectors = await writer.vectors(part, image);
      marks.push(
        vectors ??
          (part.type === 'vector'
            ? await picture(part.index, part.index)
            : await picture(part.start, part.end)),
      );
    }
    return writer.file(image, marks);
  });
}
