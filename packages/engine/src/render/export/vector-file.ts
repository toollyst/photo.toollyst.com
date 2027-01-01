import type { SpotInks } from '../../color/spots';
import { artboardPieces, type Piece } from '../../core/pixels/pieces';
import type { Size } from '../../core/types';
import { type DrawnPart, drawPart } from '../../vector/drawing';
import { vectorPlan } from '../../vector/plan';
import { reading } from '../cache';
import { drawOnClear, pixelsAt } from '../pipeline';
import { inkJobs, inksIn } from '../press/ink-jobs';
import {
  type DrawSteps,
  type InkPicture,
  inkedSteps,
  inkPictures,
} from '../press/ink-pictures';
import type { StepJob } from '../protocol';
import { type CutPicture, cutPictureOf } from '../screen/drawn';
import type { PhotoState, Work } from '../state';
import { type BasePicture, basePicture } from './base-picture';

/*
 * Worker only. The photo's last run as a vector file, whatever its format:
 * the plan (`vectorPlan`) says where the picture at the bottom ends and
 * which parts above it stay vectors, each kind says what it draws
 * (`drawPart`, from its spec's `vector`), and a `VectorWriter` writes each
 * in its format. SVG (`export/svg.ts`) and vector PDF
 * (`export/vector-pdf.ts`) are writers over this loop; another vector
 * format is another writer.
 */

/**
 * One vector format: what each part of the plan becomes, and the file.
 * Its pictures come in 8 bits, read once whichever engine drew them
 * (`basePicture`, `cutPictureOf`, and the GPU engine's
 * `basePictureOfPicture`, `cutPictureOfPicture`).
 */
export type VectorWriter<Mark, File = Blob> = {
  /** The picture under every part, at full size (`image`). */
  base(base: BasePicture, image: Size): Promise<Mark>;
  /**
   * Steps drawn on a clear picture the size of the file, cut to where they
   * draw; null when they draw nothing.
   */
  picture(cut: CutPicture | null): Promise<Mark>;
  /**
   * The inks of their own in what is drawn, when the format keeps them
   * apart: a picture of theirs comes with none of it, each ink's amounts
   * (`InkPicture`) after it.
   */
  inks?: SpotInks;
  /** An ink in a picture, over what is under it. */
  ink?(picture: InkPicture): Promise<Mark>;
  /** What goes over all of it. */
  over?(photo: PhotoState): Promise<Mark[]>;
  /**
   * A vector part, drawn: its layers' marks (outlines traced through a
   * `VectorTracer`, with their fills, strokes and shadows), each layer's
   * opacity, a board's opacity, and a mask (clip path or layers).
   */
  vectors(part: DrawnPart, image: Size): Mark;
  /**
   * Whether the format says a drawn part as vectors; when not (PDF has no
   * blurred shadows), the part goes in as a picture. Every part, when left
   * out.
   */
  writes?(part: DrawnPart): boolean;
  /**
   * The file, with the marks from the bottom up, showing `pages`: the
   * design's artboards, or the whole picture as one page.
   */
  file(image: Size, marks: Mark[], pages: readonly Piece[]): File;
};

/**
 * The pages a vector file shows: the artboards of the last run, or the
 * whole picture.
 */
async function pagesOf(
  photo: PhotoState,
  work: Work,
  image: Size,
): Promise<Piece[]> {
  const { settings } = await pixelsAt(photo, photo.jobs.length - 1, work);
  return settings.artboards?.length
    ? artboardPieces(settings.artboards)
    : [{ x: 0, y: 0, ...image }];
}

/** The photo's last run, at full size, written by `writer`. */
export async function writeVectorFile<Mark, File>(
  photo: PhotoState,
  writer: VectorWriter<Mark, File>,
): Promise<File> {
  const work: Work = { live: () => !photo.dropped, status: () => {} };
  const plan = vectorPlan(photo.jobs);
  const base = await pixelsAt(photo, plan.base, work);
  return reading([base.bitmap], async () => {
    const image = { width: base.bitmap.width, height: base.bitmap.height };
    /**
     * What steps draw, as the writer keeps a picture; the inks of their own
     * in it after it, and none of them in it, when it keeps those apart.
     */
    const apart = async (
      jobs: StepJob[],
      draw: DrawSteps,
      place: (bitmap: ImageBitmap) => Promise<Mark>,
    ): Promise<Mark[]> => {
      const { inks, ink } = writer;
      if (!inks || !ink || !inksIn(jobs, inks).length) {
        return [await draw(jobs, place)];
      }
      const made = [await draw(inkJobs(jobs, inks, null), place)];
      for (const each of await inkPictures(jobs, inks, draw)) {
        made.push(await ink(each));
      }
      return made;
    };
    /** Steps `start`–`end` (one step or a whole board) on a clear picture. */
    const picture = (start: number, end: number) =>
      apart(
        photo.jobs.slice(start, end + 1),
        async (jobs, use) => {
          // What they lie on: the last run's pixels just under them.
          const under = await pixelsAt(photo, start - 1, work);
          const drawn = await reading([under.bitmap], () =>
            drawOnClear(jobs, under.bitmap, work, 1),
          );
          try {
            return await use(drawn);
          } finally {
            drawn.close();
          }
        },
        (drawn) => writer.picture(cutPictureOf(drawn)),
      );
    /** The picture under every part. */
    const bottom = async () => {
      const place = (bitmap: ImageBitmap) =>
        writer.base(basePicture(bitmap, photo.sourceType), image);
      const inked =
        writer.inks && (await inkedSteps(photo, plan.base, writer.inks, work));
      return inked
        ? apart(inked.jobs, inked.draw, place)
        : [await place(base.bitmap)];
    };
    // Under an opaque fill over everything, no picture shows.
    const marks: Mark[] = plan.covered ? [] : await bottom();
    for (const part of plan.parts) {
      if (part.type === 'picture') {
        marks.push(...(await picture(part.start, part.end)));
        continue;
      }
      // What a layer loads to draw (text's outlines) may fail, or the
      // format may not say what it draws: a picture.
      const drawn = await drawPart(part, image);
      marks.push(
        ...(drawn && (writer.writes?.(drawn) ?? true)
          ? [writer.vectors(drawn, image)]
          : part.type === 'vector'
            ? await picture(part.index, part.index)
            : await picture(part.start, part.end)),
      );
    }
    if (writer.over) marks.push(...(await writer.over(photo)));
    return writer.file(image, marks, await pagesOf(photo, work, image));
  });
}
