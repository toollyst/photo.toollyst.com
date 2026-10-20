import { traceInput, withoutFill } from '../trace/input';
import { TRACE_SIDE, type TraceSettings } from '../trace/settings';
import { loadVtracer } from '../trace/vtracer';
import { underOf } from './bake';
import { reading } from './cache';
import { createCanvas } from './canvas';
import { drawOnClear } from './pipeline';
import type { TraceJob } from './protocol';
import type { PhotoState, Work } from './state';

/*
 * Worker only. Image Trace (the `trace` request): the picture a trace looks
 * at (what shows, or one layer alone), drawn on a copy at most TRACE_SIDE
 * long, traced by VTracer into an SVG file's text (what it is given:
 * `trace/input.ts`). The editor reads it as layers (doc `traceFlow`).
 */

/** The picture traced into an SVG file's text, in pixels of the copy traced. */
export async function traceSvg(
  photo: PhotoState,
  job: TraceJob,
  settings: TraceSettings,
): Promise<string> {
  // First, so a tracer that can't load fails before anything is drawn.
  const vtracer = await loadVtracer();
  const work: Work = { live: () => !photo.dropped, status: () => {} };
  const base = await underOf(photo, job.under, work);
  try {
    const picture = base.node.bitmap;
    return await reading([picture], async () => {
      const alone = job.jobs
        ? await drawOnClear(job.jobs, picture, work, 1)
        : null;
      try {
        const source = alone ?? picture;
        const scale = Math.min(
          1,
          TRACE_SIDE / Math.max(source.width, source.height),
        );
        const [, context] = createCanvas(
          source.width * scale,
          source.height * scale,
        );
        const { width, height } = context.canvas;
        context.imageSmoothingQuality = 'high';
        context.drawImage(source, 0, 0, width, height);
        const { data } = context.getImageData(0, 0, width, height);
        const input = traceInput(
          new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
          settings,
        );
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
