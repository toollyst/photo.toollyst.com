import type { Bristle } from '../core/brush/bristle';
import type { CanvasBlend } from '../core/color/blend-modes';
import type { Fill } from '../core/paint/paint-geometry';
import type { AlongMap, BrushColorize } from '../core/path/path-brushes';
import { MITER_LIMIT } from '../core/path/stroke-style';
import type { PathData } from '../core/path/vector-path';
import type { SolidShape } from '../core/solid/picture';
import type { Placement, Size } from '../core/types';
import type { BrushArt, BrushArtLookup } from './brushes';
import type { ShapeTracer } from './shape/geometry';

/*
 * What a layer kind declares to be written as vectors, in any vector format
 * (SVG today): the outlines it draws, each with its paint, traced through
 * the same calls the canvas takes. A kind says it once, in its folder
 * (`vector` on its spec); the plan (`vector/plan.ts`) and every format's
 * writer read it from there. Plain data and pure tracing: specs are shared
 * by the main thread and the worker.
 */

/** What a canvas path, `Path2D` and each format's path writer all take. */
export type VectorTracer = ShapeTracer & {
  bezierCurveTo(
    cx1: number,
    cy1: number,
    cx2: number,
    cy2: number,
    x: number,
    y: number,
  ): void;
};

/** A gradient, as a fill or a stroke paints it. */
export type VectorGradient = Extract<Fill, { type: 'linear' | 'radial' }>;

/** An outline drawn along a mark, as the canvas strokes it. */
export type VectorStroke = {
  color: string;
  /** Painted with this gradient across the mark, not `color`. */
  gradient?: VectorGradient;
  /** How wide it shows, in pixels. */
  width: number;
  /** Dash and gap lengths, in pixels; none for a solid line. */
  dashes?: number[];
  /** Its corners; sharp (miter) when left out. */
  join?: 'round' | 'bevel' | 'miter';
  /** How far a sharp corner may reach, in widths (`MITER_LIMIT` when left out). */
  miterLimit?: number;
  /** Its ends; flat (butt) when left out. */
  cap?: 'round' | 'square';
  /**
   * On a closed mark: all inside its fill, or all outside it (drawn twice
   * as wide, the other half hidden); over the edge when left out.
   */
  align?: 'inside' | 'outside';
};

/** A shadow under a mark, in canvas terms (`shadowBlur`, offsets in pixels). */
export type VectorShadow = {
  offsetX: number;
  offsetY: number;
  blur: number;
  color: string;
  alpha: number;
};

/** One outline a layer draws, filled and stroked. */
export type VectorMark = {
  trace(to: VectorTracer): void;
  fill: Fill;
  /** How a filled mark with holes fills; nonzero when left out. */
  fillRule?: 'nonzero' | 'evenodd';
  stroke?: VectorStroke;
  shadow?: VectorShadow;
  /**
   * This filled mark is the outline itself (a width that changes along the
   * line), as Outline stroke takes it.
   */
  outline?: true;
  /** The arrowheads on the outlined mark before it, in its color. */
  arrowheads?: true;
  /** Drawn by a brush from its artwork (Expand Appearance keeps it as a path). */
  brushed?: true;
  /**
   * A band of a gradient along or across the outline, or an arrowhead in
   * its color (Expand Appearance and Outline stroke keep each as a path).
   */
  banded?: true;
  /**
   * What only the canvas paints: a bristle brush's paint, artwork that is a
   * picture, a 3D object. A vector file can't say it, so a layer with one
   * is a picture there (its kind's `can`), or says it another way (`said`);
   * the mark traces nothing.
   */
  painted?: Painting;
  /** What `painted` is in outlines, for what draws no pixels (`saidMarks`). */
  said?: () => VectorMark[];
  /**
   * How it mixes with the marks under it (one entry of an appearance). The
   * marks of one entry share one mix: a run of them is laid on as one.
   */
  mix?: VectorMix;
  /** Drawn only inside this outline (even-odd): artwork mapped on a 3D front. */
  clip?: (to: VectorTracer) => void;
};

/** A 3D object, lit pixel by pixel (`core/solid`), around its box's middle. */
export type SolidPainting = SolidShape & {
  type: 'solid';
  /** Artwork laid on its front (a revolve: round it), and on a side of it. */
  front: LaidArt | null;
  side: LaidArt | null;
};

/** Artwork on a surface: how large its pixels land, and where its middle does, flat. */
export type LaidArt = { art: BrushArt; share: number; x: number; y: number };

/** What only the canvas paints (`VectorMark.painted`). */
export type Painting = BrushPainting | SolidPainting;

/** What a brush paints that only the canvas can. */
export type BrushPainting =
  | {
      type: 'bristles';
      color: string;
      lines: Bristle[];
    }
  | {
      type: 'picture';
      /** The artwork, cut to where it draws. */
      picture: CanvasImageSource & { width: number; height: number };
      /** Where each copy or tile of it lands: bent along the line, or moved whole. */
      places: { map: AlongMap; rigid: boolean }[];
      colorize: BrushColorize;
      /** The outline's color it is recolored from. */
      stroke: string;
      /** See-through, 0–1 (a symbol's screen); whole when left out. */
      opacity?: number;
      /** Stained toward a color by an amount (0–100), its light kept (a symbol's stain). */
      stain?: { color: string; amount: number };
    };

/** A drawing's marks for what draws no pixels: what only the canvas paints as outlines, where it has them. */
export const saidMarks = (marks: readonly VectorMark[]): VectorMark[] =>
  marks.flatMap((mark) => mark.said?.() ?? [mark]);

/**
 * A part of a drawing laid on as one: at `opacity` (0–1), by `blend`
 * (among the drawing's own marks: a layer is drawn on its own first),
 * moved `dx`, `dy` pixels along its box's axes.
 */
export type VectorMix = {
  opacity: number;
  blend: CanvasBlend;
  dx: number;
  dy: number;
};

/** Whether a mix changes nothing: whole, normal, in place. */
export const isPlainMix = (mix: VectorMix | undefined) =>
  !mix ||
  (mix.opacity >= 1 && mix.blend === 'source-over' && !mix.dx && !mix.dy);

/**
 * Marks in runs that are laid on as one: consecutive marks sharing a mix
 * that changes something; every other mark a run of its own (`mix` null).
 */
export function markRuns(
  marks: readonly VectorMark[],
): { mix: VectorMix | null; marks: VectorMark[] }[] {
  const runs: { mix: VectorMix | null; marks: VectorMark[] }[] = [];
  for (const mark of marks) {
    const mix = isPlainMix(mark.mix) ? null : (mark.mix as VectorMix);
    const last = runs[runs.length - 1];
    if (mix && last?.mix === mix) last.marks.push(mark);
    else runs.push({ mix, marks: [mark] });
  }
  return runs;
}

/** Whether any mark blends with the ones under it, not normally. */
export const blendsMarks = (marks: readonly VectorMark[]) =>
  marks.some((mark) => mark.mix && mark.mix.blend !== 'source-over');

/**
 * What a layer draws, from the bottom up. Marks are in pixels around the
 * middle of `place`'s box (mirrored, slanted and turned with it, see
 * `placementSvg`), or of the image when `place` is null.
 */
export type VectorDrawing = {
  place: { placement: Placement; cx: number; cy: number } | null;
  marks: VectorMark[];
};

/** A layer kind's way of being written as vectors. */
export type VectorLayer = {
  /**
   * Whether a layer with these props (every one filled in) can be vectors
   * at all, before anything loads; `isVector` says whether another layer it
   * draws (a brush's artwork, by id) is vectors. Always, when left out.
   */
  can?(
    props: Record<string, unknown>,
    isVector?: (id: string) => boolean,
  ): boolean;
  /**
   * Whether, with these props, it paints every pixel of the picture
   * opaquely (a color fill): nothing under it shows, so a vector file needs
   * no picture of it. Never, when left out.
   */
  covers?(props: Record<string, unknown>): boolean;
  /**
   * Loads what `draw` needs that the props alone don't say (text: its
   * letters' outlines, from the font's files). Null when it can't be had:
   * the layer then goes in as a picture.
   */
  load?(props: Record<string, unknown>, image: Size): Promise<unknown | null>;
  /**
   * What the layer draws in an image `image` pixels big; `loaded` is
   * `load`'s, `art` finds the other layers it draws (a brush's artwork).
   */
  draw(
    props: Record<string, unknown>,
    image: Size,
    loaded?: unknown,
    art?: BrushArtLookup,
  ): VectorDrawing;
};

/**
 * A layer kind's outline as one path, in 0–1 units of its box (`box` is the
 * box's size in pixels: round corners depend on its shape), and how it
 * fills. Convert to path and Combine shapes work on it.
 */
export type LayerOutline = (
  props: Record<string, unknown>,
  box: Size,
) => { path: PathData; fillRule: 'nonzero' | 'evenodd' };

/**
 * How far past its outline a stroke may reach when drawn inside or outside
 * (twice as wide): its sharp corners, its ends.
 */
export const strokeReach = (stroke: VectorStroke) =>
  stroke.width *
  Math.max(2, stroke.join === 'miter' ? (stroke.miterLimit ?? MITER_LIMIT) : 0);

/** Nothing inside: an outline only. */
export const NO_FILL: Fill = { type: 'none' };
