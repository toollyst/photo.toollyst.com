import type { EyesLaid, PartOf } from '../layers/face/open-eyes';
import type { Pixels } from '../retouch/pixels';

/*
 * Messages of the eyes worker: the thread the open eyes of one picture are
 * made ready on for a face of another, apart from the window and the render
 * worker. The window starts it for one face and ends it with the answer.
 */

/** Where the eyes go, the pixels there, and those they come from. */
export type EyesRequest = { laid: EyesLaid; own: PartOf; theirs: PartOf };

/** The eyes' pixels where they go, and how far from it the edge is, in levels. */
export type EyesMade = { pixels: Pixels; edge: number };

export type EyesMessage = { made: EyesMade } | { error: string };
