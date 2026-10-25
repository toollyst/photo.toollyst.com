import type { PixelBytes } from '../render/protocol';
import { traceInput, withoutFill } from '../trace/input';
import type { TraceSettings } from '../trace/settings';
import type { Vtracer } from '../trace/vtracer';
import type { TraceWorkerMessage, TraceWorkerRequest } from './protocol';

/*
 * The trace worker's answers: a picture's bytes traced by VTracer into an
 * SVG file's text (what it is given: `trace/input.ts`). The tracer loads
 * the first time (`load`): the worker gives the CDN's, the tests the copy
 * in node_modules.
 */

/** A picture traced into an SVG file's text, in its pixels. */
export function traceBytes(
  vtracer: Vtracer,
  { width, height, data }: PixelBytes,
  settings: TraceSettings,
  status: (message: string) => void = () => {},
): string {
  status('Finding the colors…');
  const input = traceInput(
    new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
    settings,
  );
  status('Tracing the shapes…');
  const svg = vtracer.vectorize(input.rgba, width, height, input.options);
  return input.drop ? withoutFill(svg, input.drop) : svg;
}

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** Answers the window's requests, telling it on `post`. */
export function serveTraces(
  post: (message: TraceWorkerMessage) => void,
  load: () => Promise<Vtracer>,
): (request: TraceWorkerRequest) => Promise<void> {
  /** A test's hold for the next trace, in ms. */
  let hold = 0;
  return async (request) => {
    if (request.type === 'hold') {
      hold = request.ms;
      return;
    }
    const { id, picture, settings } = request;
    try {
      // First, so a tracer that can't load fails before any work.
      const vtracer = await load();
      if (hold) {
        const until = Date.now() + hold;
        hold = 0;
        post({ type: 'holding' });
        while (Date.now() < until) {
          // Holds the thread, as a trace of minutes does.
        }
      }
      const value = traceBytes(vtracer, picture, settings, (said) =>
        post({ type: 'progress', id, message: said }),
      );
      post({ type: 'reply', id, value });
    } catch (error) {
      post({ type: 'reply', id, error: message(error) });
    }
  };
}
