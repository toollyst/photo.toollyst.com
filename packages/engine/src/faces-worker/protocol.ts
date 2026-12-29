import type { LivePaintGraph } from '../core/live-paint';
import type { LivePaintDrawing } from '../layers/live-paint/graph';

/*
 * Messages of the faces worker: the thread the faces and edges of a large
 * line drawing are worked out on (`livePaintGraph`, seconds of hundreds of
 * lines), apart from the window and the render worker. The window starts it
 * for one drawing and ends it with the answer, or before it when the
 * drawing is another by then.
 */

export type FacesWorkerRequest = LivePaintDrawing;

/** Its faces and edges, or why there are none. */
export type FacesWorkerMessage = { graph: LivePaintGraph } | { error: string };
