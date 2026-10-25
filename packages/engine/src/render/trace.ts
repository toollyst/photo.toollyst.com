import { underOf } from './bake';
import { reading } from './cache';
import { createCanvas } from './canvas';
import { drawOnClear } from './pipeline';
import type { PixelBytes, TraceJob } from './protocol';
import type { PhotoState, Work } from './state';

/*
 * Worker only. Image Trace's picture (the `trace-picture` request): what a
 * trace looks at (what shows, or one layer alone), at its own size
 * (Illustrator traces the picture, no smaller copy), as straight RGBA
 * bytes. The trace worker traces them (`trace-worker/`), apart from this
 * worker, so a trace of minutes holds up no photo; the window hands them
 * over (`tracer.ts`). `status` says what it is doing.
 */

/** The picture a trace looks at, as its RGBA bytes, in the picture's pixels. */
export async function tracePicture(
  photo: PhotoState,
  job: TraceJob,
  status: (message: string) => void = () => {},
): Promise<PixelBytes> {
  const work: Work = { live: () => !photo.dropped, status };
  const base = await underOf(photo, job.under, work);
  try {
    const picture = base.node.bitmap;
    return await reading([picture], async () => {
      const alone = job.jobs
        ? await drawOnClear(job.jobs, picture, work, 1)
        : null;
      try {
        const source = alone ?? picture;
        const [, context] = createCanvas(source.width, source.height);
        const { width, height } = context.canvas;
        context.drawImage(source, 0, 0);
        const { data } = context.getImageData(0, 0, width, height);
        return { width, height, data };
      } finally {
        alone?.close();
      }
    });
  } finally {
    if (base.owned) base.node.bitmap.close();
  }
}
