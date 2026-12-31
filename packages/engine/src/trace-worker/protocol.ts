import type { PathData } from '../core/path/vector-path';
import type { MaskBytes, PixelBytes } from '../render/protocol';
import type { TraceSettings } from '../trace/settings';
import type { TracedPicture } from '../trace/trace';

/*
 * Messages of the trace worker: the thread Image Trace runs on,
 * apart from the render worker, so a trace of minutes holds up no photo,
 * and apart from the window, which ends it (terminates it) when the trace
 * is stopped. The window starts it on first use (`render/tracer.ts`) and
 * hands it the picture, or the mask, the render worker drew.
 */

/** The window asks the trace worker. */
export type TraceWorkerRequest =
  /** A picture (its bytes handed over) traced: replies with its shapes. */
  | { type: 'trace'; id: number; picture: PixelBytes; settings: TraceSettings }
  /** A mask (its bytes handed over): replies with its edge as a path. */
  | { type: 'outline'; id: number; mask: MaskBytes }
  /**
   * For tests: the next trace first holds this thread `ms`, as a trace of
   * minutes does, and says `holding` when it starts.
   */
  | { type: 'hold'; ms: number };

/** What the trace worker replies with. */
export type TraceWorkerValue = TracedPicture | PathData;

/** The trace worker tells the window. */
export type TraceWorkerMessage =
  /** What a trace is doing now, before its reply. */
  | { type: 'progress'; id: number; message: string }
  | { type: 'reply'; id: number; value?: TraceWorkerValue; error?: string }
  /** A test's hold started. */
  | { type: 'holding' };
