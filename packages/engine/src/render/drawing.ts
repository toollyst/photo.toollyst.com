import type { Painted } from '../brush/paint';
import type { BlendMode } from '../core/color/blend-modes';
import type { FreeformSources } from '../core/paint/freeform-gradient';
import { paintStopValues } from '../core/paint/paint-geometry';
import type { BuiltInTile } from '../core/paint/pattern';
import type { GradientPlane } from '../core/paint/vector-gradient';
import { boxSizesFor } from '../core/pixels/box-blur';
import type { Affine } from '../core/place/affine';
import type { BrushBlend, Stroke } from '../core/types';
import { createCanvas } from './canvas';
import type { Face } from './face-pages';

/*
 * Worker only. A drawing layer (a shape, a path, text, brush strokes) as
 * the GPU engine draws it: the shape of each thing drawn, how much of each
 * pixel it covers, is rasterised on a canvas, by the same canvas calls
 * the 8-bit engine makes (`layers/paint.ts`, `text/render.ts`); its paint
 * (a color, a gradient, a pattern, a freeform gradient, a picture bent)
 * and how it is laid on are worked out in floats. A layer's renderer says what it draws to a `DrawSink`, once:
 * the GPU's (`gpu/paint/drawing.ts`) lays it in floats on the GPU, the exact
 * one (`drawing-exact.ts`) in floats on the CPU, for the parity checks
 * (docs/high-bit-pipeline.md P5). Nothing the color touches is rounded to
 * 8 bits, so a gradient fill does not band.
 */

/**
 * How much of each pixel of a part of the picture something drawn covers:
 * the alpha of `canvas`'s `width` × `height` corner, landing on the
 * picture's (`x`, `y`). The canvas is shared: a sink reads it before the
 * next coverage is drawn.
 */
export type Coverage = {
  canvas: OffscreenCanvas;
  x: number;
  y: number;
  width: number;
  height: number;
};

/** Where a pixel's place (x, y) falls on a repeating tile: (a·x + c·y + e, b·x + d·y + f), in its pixels. */
export type TilePlace = {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
};

/** What something drawn is painted with, worked out where each pixel's middle is. */
export type DrawPaint =
  /** One straight color, RGBA 0–1. */
  | { type: 'color'; rgba: readonly number[] }
  /** A gradient's colors (`paintStopValues`) along its plane (`gradientPlane`). */
  | { type: 'gradient'; plane: GradientPlane; stops: Float32Array }
  /** A tile repeated, read between its texels as a canvas pattern is. */
  | { type: 'pattern'; tile: OffscreenCanvas; place: TilePlace }
  /** A built-in pattern's tile repeated, its colors as they are mixed: never on a canvas, which rounds a see-through one's. */
  | { type: 'built-in'; tile: BuiltInTile; place: TilePlace }
  /**
   * A freeform gradient's colors (`freeformAt`), worked out where each
   * pixel's middle falls in the box (`place`, to the box's pixels as
   * `sources` were worked out for).
   */
  | { type: 'freeform'; sources: FreeformSources; place: TilePlace }
  /**
   * A picture bent through `map` (0–1 of it, across and down, to the
   * picture's pixels) in a mesh of at least `least` cells a side, as
   * `render/distort.ts`'s `layMapped` bends it: artwork on a 3D front.
   */
  | {
      type: 'bent';
      picture: OffscreenCanvas;
      map: (s: number, t: number) => [number, number];
      least: number;
    };

/** `map`, to the pixels of a part of the picture (`box`) in place of the picture's. */
export const movedTo =
  (map: (s: number, t: number) => [number, number], box: Box) =>
  (s: number, t: number): [number, number] => {
    const [x, y] = map(s, t);
    return [x - box.x, y - box.y];
  };

/** What a drawing layer draws, in order, each over what is drawn so far. */
export interface DrawSink {
  /**
   * `paint` where `cover` covers, over what is drawn. With `blur`, the
   * coverage softened like a Gaussian with that sigma first (three box
   * blurs, as `blurPicture`): a soft edge, a shadow; `cover` then reaches
   * far enough past what it covers for the blur to fade out in it.
   */
  paint(cover: Coverage, paint: DrawPaint, blur?: number): void;
  /**
   * A 3D object's `faces`, each over the ones before it, drawn through
   * `transform` to the picture's pixels: many at once (`face-pages.ts`).
   * False when this sink lays them one by one: whoever draws them then
   * says each, its fill and its hair painted apart.
   */
  faces(faces: readonly Face[], transform: Affine): boolean;
  /** What is drawn taken away where `cover` covers (softened by `blur`, as `paint`). */
  erase(cover: Coverage, blur?: number): void;
  /**
   * The coverage canvas's own colors laid on: artwork that is a picture
   * already (a brush's picture), its 8 bits as they are.
   */
  picture(cover: Coverage): void;
  /** A brush stroke's own paint, premultiplied floats, put on by its blend or taking away (`layStroke`). */
  painted(painted: Painted, blend: BrushBlend, erase: boolean): void;
  /**
   * A brush stroke whose paint is its dabs alone (`dabsAlone`), stamped
   * as `paintedStroke` stamps them (`seed` their chances), put on by its
   * blend or taking away.
   */
  stroke(stroke: Stroke, seed: number): void;
  /** What is drawn so far over `box` (on the picture), straight floats: for a brush that reads the wet paint. */
  read(box: Box): Promise<Float32Array>;
  /** `pixels` (straight floats, `box`'s size) in place of what is drawn over `box`. */
  write(box: Box, pixels: Float32Array): void;
  /** What `draw` draws, on its own, laid on at `opacity` (0–1) by `blend`. */
  group(opacity: number, blend: BlendMode, draw: () => void): void;
  /**
   * What `draw` draws on a clear `width` × `height` picture of its own,
   * laid on through `map` (0–1 of it to the picture's pixels) in a mesh of
   * at least `least` cells a side, as a picture is bent
   * (`render/distort.ts`'s `drawMapped`): warped text.
   */
  mapped(
    width: number,
    height: number,
    draw: Drawing,
    map: (s: number, t: number) => [number, number],
    least: number,
  ): void;
}

/** What a drawing layer draws, said to a sink, its coverage drawn on the canvas it is given. */
export type Drawing = (sink: DrawSink, cover: CoverCanvas) => void;

/** A part of the picture in pixels. */
export type Box = { x: number; y: number; width: number; height: number };

/** A color setting (`#rrggbb`, `#rrggbbaa`, `transparent`) as straight RGBA, 0–1. */
export function rgbaOfColor(color: string): number[] {
  const [, r, g, b, a] = paintStopValues([{ at: 0, color }]);
  return [r, g, b, a];
}

/** The same color, wholly opaque, as a canvas style: coverage drawn in it is the color's own. */
export function opaqueStyle(color: string): string {
  const [r, g, b] = rgbaOfColor(color);
  return `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
}

/**
 * The canvas coverage is drawn on, for a `width` × `height` picture: one,
 * reused for each thing drawn, its corner the part being drawn.
 */
export class CoverCanvas {
  private canvas: OffscreenCanvas | null = null;
  private context: OffscreenCanvasRenderingContext2D | null = null;

  constructor(
    readonly width: number,
    readonly height: number,
  ) {}

  /**
   * What `draw` draws through `transform` (from its own space to the
   * picture's pixels, as a canvas transform), in the part `box` of the
   * picture (all of it when null), on a clear canvas; null when that
   * part is off the picture. With `reach`, as far as that past the
   * picture's edges too: what a blur draws in from beyond them. Read it
   * before the next one.
   */
  draw(
    box: Box | null,
    transform: Affine,
    draw: (context: OffscreenCanvasRenderingContext2D) => void,
    reach = 0,
  ): Coverage | null {
    const part = clipped(box, this.width, this.height, reach);
    if (!part) return null;
    const context = this.contextFor(part.width, part.height);
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, part.width, part.height);
    context.save();
    context.beginPath();
    const [a, b, c, d, e, f] = transform;
    context.setTransform(a, b, c, d, e - part.x, f - part.y);
    draw(context);
    context.restore();
    return { canvas: context.canvas as OffscreenCanvas, ...part };
  }

  private contextFor(width: number, height: number) {
    if (
      !this.context ||
      !this.canvas ||
      this.canvas.width < width ||
      this.canvas.height < height
    ) {
      const [canvas, context] = createCanvas(
        Math.max(width, this.canvas?.width ?? 0),
        Math.max(height, this.canvas?.height ?? 0),
      );
      this.canvas = canvas;
      this.context = context;
    }
    return this.context;
  }
}

/**
 * `box` (whole pixels out from it) cut to the picture, `reach` pixels
 * past its edges allowed; null when nothing is left.
 */
export function clipped(
  box: Box | null,
  width: number,
  height: number,
  reach = 0,
): Box | null {
  const r = Math.ceil(reach);
  const whole = { x: -r, y: -r, width: width + r * 2, height: height + r * 2 };
  if (!box) return whole;
  if (![box.x, box.y, box.width, box.height].every(Number.isFinite)) {
    return whole;
  }
  const x0 = Math.max(-r, Math.floor(box.x));
  const y0 = Math.max(-r, Math.floor(box.y));
  const x1 = Math.min(width + r, Math.ceil(box.x + box.width));
  const y1 = Math.min(height + r, Math.ceil(box.y + box.height));
  if (x1 <= x0 || y1 <= y0) return null;
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** The box round points through `transform`, `pad` pixels more each way; null with no points. */
export function boxAround(
  points: Iterable<{ x: number; y: number }>,
  transform: Affine,
  pad: number,
): Box | null {
  const [a, b, c, d, e, f] = transform;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const { x, y } of points) {
    const px = a * x + c * y + e;
    const py = b * x + d * y + f;
    if (px < x0) x0 = px;
    if (px > x1) x1 = px;
    if (py < y0) y0 = py;
    if (py > y1) y1 = py;
  }
  if (x0 > x1) return null;
  return {
    x: x0 - pad,
    y: y0 - pad,
    width: x1 - x0 + pad * 2,
    height: y1 - y0 + pad * 2,
  };
}

/** How far past what it covers a blur of `sigma` reaches (its three boxes' radii), in pixels, a pixel more. */
export const blurReach = (sigma: number) =>
  sigma < 0.3
    ? 0
    : boxSizesFor(sigma).reduce(
        (sum, size) => sum + Math.max(0, (size - 1) / 2),
        1,
      );
