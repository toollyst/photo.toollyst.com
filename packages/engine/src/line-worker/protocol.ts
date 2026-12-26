import type { Gathered } from '../filters/gather';
import type { Segment } from '../filters/straight-lines';

/*
 * Messages of the line worker: the thread the straight lines of a picture
 * are looked for on, up to a second or two of it, apart from the window and
 * from the render worker. The window starts it for one picture and ends it
 * with the answer.
 */

export type LinesWanted =
  /** How far the picture leans, by its clearest lines (`leanOf`). */
  | 'lean'
  /** Its long upright lines (`uprightLines`). */
  | 'uprights'
  /** What stands its uprights up, by how its edges gather (`gather`). */
  | 'upright'
  /** With what lies level laid level as well. */
  | 'square';

export type LinesFound = {
  lean: number | null;
  uprights: Segment[];
  upright: Gathered;
  square: Gathered;
};

/** The window hands it a picture. */
export type LineWorkerRequest = { picture: ImageBitmap; want: LinesWanted };

/** What was found of what was wanted, or why nothing could be. */
export type LineWorkerMessage =
  | { found: LinesFound[LinesWanted] }
  | { error: string };
