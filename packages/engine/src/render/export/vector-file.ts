import type { Size } from '../../core/types';
import { type DrawnPart, drawPart } from '../../vector/drawing';
import { vectorPlan } from '../../vector/plan';
import { reading } from '../cache';
import { drawOnClear, pixelsAt } from '../pipeline';
import type { PhotoState, Work } from '../state';

/*
 * Worker only. The photo's last run as a vector file, whatever its format:
 * the plan (`vectorPlan`) says where the picture at the bottom ends and
 * which parts above it stay vectors, each kind says what it draws
 * (`drawPart`, from its spec's `vector`), and a `VectorWriter` writes each
 * in its format. The SVG download is one writer (`export/svg.ts`); another
 * vector format is another writer over the same loop.
 */

/** One vector format: what each part of the plan becomes, and the file. */
export type VectorWriter<Mark> = {
  /** The picture under every part, at full size. */
  base(bitmap: ImageBitmap, sourceType: string): Promise<Mark>;
  /** Steps drawn on a clear picture the size of the file (see `cropToDrawn`). */
  picture(bitmap: ImageBitmap): Promise<Mark>;
  /**
   * A vector part, drawn: its layers' marks (outlines traced through a
   * `VectorTracer`, with their fills, strokes and shadows), each layer's
   * opacity, a board's opacity, and a mask (clip path or layers).
   */
  vectors(part: DrawnPart, image: Size): Mark;
  /** The file, with the marks from the bottom up. */
  file(image: Size, marks: Mark[]): Blob;
};

/** The photo's last run, at full size, written by `writer`. */
export async function writeVectorFile<Mark>(
  photo: PhotoState,
  writer: VectorWriter<Mark>,
): Promise<Blob> {
  const work: Work = { live: () => !photo.dropped, status: () => {} };
  const plan = vectorPlan(photo.jobs);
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
    const marks: Mark[] = [await writer.base(base.bitmap, photo.sourceType)];
    for (const part of plan.parts) {
      if (part.type === 'picture') {
        marks.push(await picture(part.start, part.end));
        continue;
      }
      // What a layer loads to draw (text's outlines) may fail: a picture.
      const drawn = await drawPart(part, image);
      marks.push(
        drawn
          ? writer.vectors(drawn, image)
          : part.type === 'vector'
            ? await picture(part.index, part.index)
            : await picture(part.start, part.end),
      );
    }
    return writer.file(image, marks);
  });
}
