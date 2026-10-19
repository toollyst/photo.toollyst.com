import type { Fill } from '../core/paint-geometry';
import { MITER_LIMIT } from '../core/stroke-style';
import type { Placement, Size } from '../core/types';
import type { PathData } from '../core/vector-path';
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

/** An outline drawn along a mark, as the canvas strokes it. */
export type VectorStroke = {
  color: string;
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
};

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
   * at all, before anything loads. Always, when left out.
   */
  can?(props: Record<string, unknown>): boolean;
  /**
   * Loads what `draw` needs that the props alone don't say (text: its
   * letters' outlines, from the font's files). Null when it can't be had:
   * the layer then goes in as a picture.
   */
  load?(props: Record<string, unknown>, image: Size): Promise<unknown | null>;
  /** What the layer draws in an image `image` pixels big; `loaded` is `load`'s. */
  draw(
    props: Record<string, unknown>,
    image: Size,
    loaded?: unknown,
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
