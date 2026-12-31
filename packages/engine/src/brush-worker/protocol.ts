import type { Box } from '../brush/paint';
import type { Tip } from '../core/brush/brush-tip';
import type { Symmetry } from '../core/path/symmetry';
import type { Size, Stroke } from '../core/types';

/*
 * What the window and the brush worker say to each other: a stroke painted
 * while the hand draws it (`brush/live.ts`), by a thread of its own, and
 * laid over the stage's picture by the window. The window sends all of a
 * stroke's points each time, the next once the last came.
 */

export type BrushWorkerRequest =
  /** A tip that is a picture, before the first stroke painted with it. */
  | { type: 'tip'; assetId: string; tip: Tip }
  /** Another stroke, on a picture so many pixels large; `within`: the part of it that is seen. */
  | {
      type: 'begin';
      id: number;
      size: Size;
      within: Box;
      seed: number;
      /** It is painted again across these. */
      symmetry?: Symmetry;
      /** A mixer brush: what it picks up from besides what it lays (handed over, `within` of the picture), and whether it keeps what the last had on it. */
      mixer?: { under: ImageBitmap | null; dirty: boolean };
      /** It reaches only what is like the color under it (`Stroke.autoMask`): what it looks at, handed over, `within` of the picture. */
      like?: { under: ImageBitmap | null };
    }
  /** It as it is by now. */
  | { type: 'go'; id: number; stroke: Stroke }
  /** Nothing more is asked of it. */
  | { type: 'end'; id: number };

export type BrushWorkerMessage = {
  id: number;
  /** The paint there is now in some boxes, in place of what there was: none where none changed. Handed over. */
  drawn: { box: Box; picture: ImageBitmap }[];
  /** How long it took, in ms. */
  took: number;
};
