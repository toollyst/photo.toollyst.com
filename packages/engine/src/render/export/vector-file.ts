import { artboardPieces, type Piece } from '../../core/pixels/pieces';
import type { Size } from '../../core/types';
import { type DrawnPart, drawPart } from '../../vector/drawing';
import { vectorPlan } from '../../vector/plan';
import { reading } from '../cache';
import { gpuDevice } from '../gpu/device';
import { sdrPicture } from '../gpu/gain-map';
import { closePicture, type Picture } from '../gpu/picture';
import { drawOnClear, pixelsAt } from '../pipeline';
import { type CutPicture, cutPictureOfPicture } from '../screen/drawn';
import { isHdr, type PhotoState, type Work } from '../state';
import { onDevice, pictureOf } from '../surface';
import { type BasePicture, basePictureOfPicture } from './base-picture';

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
  const device = await gpuDevice();
  const plan = vectorPlan(photo.jobs);
  const base = await pixelsAt(photo, plan.base, work);
  onDevice(base.surface, device);
  return reading([base.surface], async () => {
    const image = { width: base.surface.width, height: base.surface.height };
    /** A picture as a file of 8 bits shows it: an HDR photo's pressed in under white. */
    const shownIn = async <T>(
      picture: Picture,
      use: (shown: Picture) => Promise<T>,
    ) => {
      const shown = isHdr(photo) ? sdrPicture(device, picture) : picture;
      try {
        return await use(shown);
      } finally {
        if (shown !== picture) closePicture(device, shown);
      }
    };
    /** Steps `start`–`end` (one step or a whole board) on a clear picture. */
    const picture = async (start: number, end: number) => {
      const jobs = photo.jobs.slice(start, end + 1);
      // What they lie on: the last run's pixels just under them.
      const under = await pixelsAt(photo, start - 1, work);
      const drawn = await reading([under.surface], () =>
        drawOnClear(jobs, pictureOf(under.surface), work, 1),
      );
      try {
        return await shownIn(drawn, async (shown) =>
          writer.picture(await cutPictureOfPicture(device, shown)),
        );
      } finally {
        closePicture(device, drawn);
      }
    };
    // Under an opaque fill over everything, no picture shows.
    const marks: Mark[] = plan.covered
      ? []
      : [
          await writer.base(
            await shownIn(pictureOf(base.surface), (shown) =>
              basePictureOfPicture(device, shown, photo.sourceType),
            ),
            image,
          ),
        ];
    for (const part of plan.parts) {
      if (part.type === 'picture') {
        marks.push(await picture(part.start, part.end));
        continue;
      }
      // What a layer loads to draw (text's outlines) may fail, or the
      // format may not say what it draws: a picture.
      const drawn = await drawPart(part, image);
      marks.push(
        drawn && (writer.writes?.(drawn) ?? true)
          ? writer.vectors(drawn, image)
          : part.type === 'vector'
            ? await picture(part.index, part.index)
            : await picture(part.start, part.end),
      );
    }
    return writer.file(image, marks, await pagesOf(photo, work, image));
  });
}
