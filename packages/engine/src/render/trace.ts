import { traceInput, withoutFill } from '../trace/input';
import type { TraceSettings } from '../trace/settings';
import { loadVtracer } from '../trace/vtracer';
import { underOf } from './bake';
import { reading } from './cache';
import { createCanvas } from './canvas';
import { drawOnClear } from './pipeline';
import type { TraceJob } from './protocol';
import type { PhotoState, Work } from './state';

/*
 * Worker only. Image Trace (the `trace` request): the picture a trace looks
 * at (what shows, or one layer alone), at its own size (Illustrator traces
 * the picture, no smaller copy), traced by VTracer into an SVG file's text
 * (what it is given: `trace/input.ts`). The editor reads it as layers (doc
 * `traceFlow`). A large picture takes a while: `status` says what it is
 * doing.
 */

/** The picture traced into an SVG file's text, in the picture's pixels. */
export async function traceSvg(
  photo: PhotoState,
  job: TraceJob,
  settings: TraceSettings,
  status: (message: string) => void = () => {},
): Promise<string> {
  // First, so a tracer that can't load fails before anything is drawn.
  const vtracer = await loadVtracer();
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
        status('Finding the colors…');
        const input = traceInput(
          new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
          settings,
        );
        status('Tracing the shapes…');
        const svg = vtracer.vectorize(input.rgba, width, height, input.options);
        return input.drop ? withoutFill(svg, input.drop) : svg;
      } finally {
        alone?.close();
      }
    });
  } finally {
    if (base.owned) base.node.bitmap.close();
  }
}
