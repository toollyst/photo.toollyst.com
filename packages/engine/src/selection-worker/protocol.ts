import type { AreaDraw, KnownEdge, PaintedEdge } from '../render/protocol';
import type { PaintedAnswer, PaintJob } from '../selection/answers';
import type { EdgeView, MaskLevels } from '../selection/edge';
import type { PhotoNoise } from '../selection/edging/noise';
import type { SeenAt } from '../selection/edging/seen-at';
import type { SpreadStroke } from '../selection/spread/strokes';
import type { EdgePaintJob, EdgeShown } from './edging';
import type { SpreadPaint } from './rubbing';
import type { WireAsk } from './wires';

/*
 * Messages of the selection workers: the same code twice
 * (`render/mask/selections.ts`). One only draws the line round a selection
 * (marching ants) on the stage's own canvases, from masks it keeps; the
 * other works out what takes a while (an outline's mask, a mask's levels,
 * the way along an edge) and paints what a press would select, so the line
 * never stops for it. The window hands a mask from one to the other and
 * says when the selection or the view changes; nothing of a frame is its
 * work.
 */

/** The window asks a selection worker. */
export type SelectionWorkerRequest =
  /** An area no pixel tells of (`isAreaAlone`), drawn as a mask `width` × `height`: its levels. */
  | {
      type: 'outline';
      id: number;
      area: AreaDraw;
      width: number;
      height: number;
      /** An edge kept that this is the whole mask of. */
      edge?: number;
      /** Who asks again and again: a later one of the same leaves the one before. */
      of?: string;
    }
  /** What is asked for so is not wanted any more: work on its edge stops where it is. */
  | { type: 'leave'; of: string }
  /** The levels of a mask drawn elsewhere, a byte a pixel (handed over). */
  | {
      type: 'levels';
      id: number;
      mask: Uint8Array;
      width: number;
      height: number;
      /** An edge kept that this is the whole mask of. */
      edge?: number;
    }
  /** What an edge is refined on and what is painted on it, or what is new of them, kept by a number of its own (handed over). */
  | { type: 'edge-keep'; id: number; edge: number; said: PaintedEdge }
  /** The same of an area no pixel tells of, drawn here: a `PaintedEdge` without its bytes. */
  | {
      type: 'edge-outline';
      id: number;
      edge: number;
      area: AreaDraw;
      width: number;
      height: number;
      known?: KnownEdge;
    }
  /** The part of the picture an edge is found again in; or, of another than the one that shows, all its pixels (handed over). */
  | {
      type: 'edge-picture';
      edge: number;
      at: SeenAt | null;
      /** For views whose pixels are halved that often (`EdgeShown`). */
      times?: number;
      bitmap: ImageBitmap | null;
      data?: Uint8ClampedArray;
    }
  /** How much of the picture an edge is found again in is only noise. */
  | { type: 'edge-noise'; edge: number; noise: PhotoNoise }
  /** The mask an edge was before its hair was found, a byte a pixel; handed over. */
  | { type: 'edge-bare'; edge: number; mask: Uint8Array }
  /** The part of the picture that shows, to paint views from that change its colors; handed over. */
  | {
      type: 'edge-cloth';
      edge: number;
      at: SeenAt;
      times: number;
      bitmap: ImageBitmap;
    }
  | { type: 'edge-forget'; edge: number }
  /** The line round an edge as a view shows it: levels of a mask of the screen's own pixels. */
  | {
      type: 'edge-line';
      id: number;
      edge: number;
      shown: EdgeShown;
      view: EdgeView;
      /** In pieces, as the hand stands still: left where it is once that goes on (`edge-leave`). */
      rested?: boolean;
    }
  /** A view of an edge, painted on canvas `on` of a painted surface, and small on its third: `shown` once it is there. */
  | {
      type: 'edge-paint';
      surface: number;
      turn: number;
      on: number;
      edge: number;
      job: EdgePaintJob;
      rested?: boolean;
    }
  /** Has what a view of an edge is painted from worked out before one is wanted, in pieces too. */
  | { type: 'edge-ready'; id: number; edge: number; job: EdgePaintJob }
  /** What was asked for in pieces, by its `id` or `turn`, isn't wanted any more. */
  | { type: 'edge-leave'; id: number }
  /** A part of a photo's picture to find ways along its edges in, kept by a number of its own (handed over): its strongest edge. */
  | { type: 'part'; id: number; part: number; bitmap: ImageBitmap }
  | { type: 'forget-part'; part: number }
  /** A stretch of the way along an edge of a kept part. */
  | { type: 'wire'; id: number; part: number; ask: WireAsk }
  /** A mask to draw lines of and to ask of, by a number of its own (handed over). */
  | { type: 'keep'; mask: number; levels: MaskLevels }
  | { type: 'let-go'; mask: number }
  /** Whether the pixel at x, y is in a kept mask. */
  | { type: 'inside'; id: number; mask: number; x: number; y: number }
  /** Two canvases over the photo, one shown while the other is drawn (handed over). */
  | { type: 'canvases'; surface: number; canvases: OffscreenCanvas[] }
  | { type: 'close'; surface: number }
  /**
   * The line round a kept mask, for a view, on canvas `on`: `shown` once it
   * is there. It marches from then on, unless it is to stand (`march`).
   */
  | {
      type: 'show';
      surface: number;
      turn: number;
      on: number;
      mask: number;
      view: EdgeView;
      /** The screen's pixels to a CSS one: how long its dashes are. */
      ratio: number;
    }
  /** What a photo's picture said of itself, to paint from, by a number of its own (handed over). */
  | { type: 'keep-answer'; answer: number; said: PaintedAnswer }
  | { type: 'forget-answer'; answer: number }
  /** What a kept answer says is at a point (0–1): which person, how far. */
  | { type: 'told'; id: number; answer: number; x: number; y: number }
  /** Has ready what a stroke that begins there is found by (`Paint`, `spread`), in pieces, unless it is asked of another place meanwhile. */
  | { type: 'spread-ready'; answer: number; stroke: SpreadStroke }
  /** What a stroke let go of takes (`Laid`, handed over; null, nothing), as it was painted under the hand. */
  | { type: 'spread-laid'; id: number; answer: number; what: SpreadPaint }
  /** Two canvases over the photo to paint on, in turn (handed over). */
  | { type: 'paint-canvases'; surface: number; canvases: OffscreenCanvas[] }
  | { type: 'paint-close'; surface: number }
  /** What a press would select, painted for a view on canvas `on`: `shown` once it is there. */
  | {
      type: 'paint';
      surface: number;
      turn: number;
      on: number;
      answer: number;
      job: PaintJob;
    }
  /** Whether what is shown marches; still, it stays as it is and nothing is drawn. */
  | { type: 'march'; surface: number; on: boolean };

/** A selection worker tells the window. */
export type SelectionWorkerMessage =
  | { type: 'reply'; id: number; value?: unknown; error?: string }
  /** `drawn`: false when the mask, or the answer, was let go before its turn, and nothing was. */
  | { type: 'shown'; surface: number; turn: number; drawn: boolean }
  /** Bytes the edges kept take now, with what was worked out of them, and the strokes rubbed over a picture. */
  | { type: 'edges-hold'; bytes: number };
