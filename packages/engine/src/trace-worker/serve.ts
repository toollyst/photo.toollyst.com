import { readDxf } from '../dxf/read';
import { maskOutline } from '../trace/outline';
import { type SeenPicture, traceOf } from '../trace/trace';
import type { TraceWorkerMessage, TraceWorkerRequest } from './protocol';

/*
 * The trace worker's answers: a picture's bytes traced into shapes
 * (`trace/trace.ts`), a mask's edge as a path (`trace/outline.ts`), and a
 * DXF file as a drawing (`dxf/read.ts`).
 */

/** How long the last picture's colors are kept, in ms: one looked at with other settings is asked for again soon. */
const KEPT_MS = 30_000;

/** Answers the window's requests, telling it on `post`. */
export function serveTraces(
  post: (message: TraceWorkerMessage) => void,
): (request: TraceWorkerRequest) => void {
  /** A test's hold for the next trace, in ms. */
  let hold = 0;
  let last: SeenPicture | null = null;
  let forget: ReturnType<typeof setTimeout> | undefined;
  return (request) => {
    if (request.type === 'hold') {
      hold = request.ms;
      return;
    }
    const { id } = request;
    try {
      if (request.type === 'outline') {
        post({
          type: 'reply',
          id,
          value: maskOutline(request.mask, request.within),
        });
        return;
      }
      if (request.type === 'dxf') {
        post({ type: 'reply', id, value: readDxf(request.file.data) });
        return;
      }
      const { picture, settings } = request;
      if (hold) {
        const until = Date.now() + hold;
        hold = 0;
        post({ type: 'holding' });
        while (Date.now() < until) {
          // Holds the thread, as a trace of minutes does.
        }
      }
      clearTimeout(forget);
      const value = traceOf(picture, settings, {
        status: (message) => post({ type: 'progress', id, message }),
        last,
        keep: (seen) => {
          last = seen;
        },
      });
      forget = setTimeout(() => {
        last = null;
      }, KEPT_MS);
      post({ type: 'reply', id, value });
    } catch (error) {
      post({
        type: 'reply',
        id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };
}
