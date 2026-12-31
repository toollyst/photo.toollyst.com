import { layStrokeOnFloats, type Painted, paintedStroke } from '../brush/paint';
import { CELL_NUMBERS } from '../core/cell-pages';
import type { BlendMode } from '../core/color/blend-modes';
import type { Pixels } from '../core/color/palette';
import { freeformAt } from '../core/paint/freeform-gradient';
import { paintAt } from '../core/paint/paint-geometry';
import { patternTile } from '../core/paint/pattern';
import { planeAt } from '../core/paint/vector-gradient';
import { boxBlur } from '../core/pixels/box-blur';
import type { Affine } from '../core/place/affine';
import type { BrushBlend, Stroke } from '../core/types';
import {
  type Box,
  type Coverage,
  CoverCanvas,
  type Drawing,
  type DrawPaint,
  type DrawSink,
  movedTo,
  rgbaOfColor,
} from './drawing';
import { exactMapped } from './exact';
import { drawFacePages, type Face } from './face-pages';
import { meshOf } from './gpu/resample';
import { exactPattern, over } from './style-exact';

/*
 * Worker only. A drawing layer's things laid on exactly, in floats on the
 * CPU (`drawing.ts`): the same coverage the canvas draws, its paint worked
 * out by the same pure functions (`planeAt` and `paintAt`, `freeformAt`, a canvas
 * pattern's reading, three box blurs, `layStrokeOnFloats`), laid on
 * straight, source-over. What the GPU's drawing (`gpu/paint/drawing.ts`) must
 * give; the parity checks measure it against this. Slow; for checks only.
 */

/** Straight RGBA floats, 0–1 and past, `width` × `height`. */
type Floats = Float32Array;

/**
 * A canvas pixel's straight color (0–1) as the GPU takes it up
 * (`copyExternalImageToTexture`): the premultiplied byte the canvas holds
 * divided by its alpha byte, unrounded. `getImageData` gives the straight
 * byte rounded from it (`straight`); with `alpha` at most 255 that
 * rounding moves it under half a level, so multiplying back and rounding
 * finds the held byte again. Read as the straight byte instead, a
 * see-through pixel is up to half a level × its alpha off.
 */
export function straightAsHeld(straight: number, alpha: number): number {
  if (alpha <= 0) return 0;
  return Math.round((straight * alpha) / 255) / alpha;
}

/** A repeated paint's tile, straight RGBA bytes. */
function tileOf(
  paint: Extract<DrawPaint, { type: 'pattern' | 'built-in' }>,
): Pixels {
  if (paint.type === 'built-in') {
    const { name, side, color, background } = paint.tile;
    return patternTile(name, side, color, background);
  }
  return pixelsOf(paint.tile);
}

/** A canvas's pixels, straight RGBA bytes. */
function pixelsOf(canvas: OffscreenCanvas): ImageData {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available.');
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

/** A bent picture's straight RGBA at each pixel of the part `cover` is: its mesh (`exactMapped`), from the pixels as the GPU takes them up. */
function bentAt(
  cover: Coverage,
  { picture, map, least }: Extract<DrawPaint, { type: 'bent' }>,
): (p: number) => ArrayLike<number> {
  const size = { width: cover.width, height: cover.height };
  const mesh = meshOf(movedTo(map, cover), size, least);
  if (!mesh) return () => [0, 0, 0, 0];
  const { data, width, height } = pixelsOf(picture);
  const flat = Float32Array.from(data, (byte, i) =>
    i % 4 === 3 ? byte / 255 : straightAsHeld(byte, data[i | 3]),
  );
  const bent = exactMapped(
    flat,
    width,
    height,
    mesh.points,
    mesh.cells,
    size,
    false,
  );
  return (p) => bent.subarray(p * 4, p * 4 + 4);
}

export class ExactDrawing implements DrawSink {
  private readonly drawn: Floats[];

  /** With `from`, drawing goes on over a copy of it (a paint layer's strokes so far). */
  constructor(
    readonly width: number,
    readonly height: number,
    from?: Floats,
  ) {
    this.drawn = [from ? from.slice() : new Float32Array(width * height * 4)];
  }

  private get top(): Floats {
    return this.drawn[this.drawn.length - 1];
  }

  /** The coverage's RGBA bytes, as the canvas holds them straight. */
  private bytesOf(cover: Coverage) {
    const context = cover.canvas.getContext('2d');
    if (!context) throw new Error('Canvas is not available.');
    return context.getImageData(0, 0, cover.width, cover.height).data;
  }

  /** How much of each pixel of the part the coverage covers (0–1), softened by `blur`. */
  private alphaOf(cover: Coverage, blur = 0): Float32Array {
    const bytes = this.bytesOf(cover);
    const alpha = new Float32Array(cover.width * cover.height);
    for (let p = 0; p < alpha.length; p++) alpha[p] = bytes[p * 4 + 3] / 255;
    boxBlur(alpha, cover.width, cover.height, blur, 1);
    return alpha;
  }

  /** The paint at each pixel of the part, straight RGBA, or a function for one. */
  private paintOf(
    cover: Coverage,
    paint: DrawPaint,
  ): (p: number) => ArrayLike<number> {
    if (paint.type === 'color') {
      const rgba = [...paint.rgba];
      return () => rgba;
    }
    if (paint.type === 'gradient') {
      const { plane, stops } = paint;
      return (p) => {
        const x = cover.x + (p % cover.width) + 0.5;
        const y = cover.y + Math.floor(p / cover.width) + 0.5;
        const t = planeAt(plane, x, y);
        return t === null ? [0, 0, 0, 0] : paintAt(stops, t);
      };
    }
    if (paint.type === 'freeform') {
      const { sources } = paint;
      const { a, b, c, d, e, f } = paint.place;
      return (p) => {
        const x = cover.x + (p % cover.width) + 0.5;
        const y = cover.y + Math.floor(p / cover.width) + 0.5;
        return freeformAt(sources, a * x + c * y + e, b * x + d * y + f);
      };
    }
    if (paint.type === 'bent') return bentAt(cover, paint);
    const { a, b, c, d, e, f } = paint.place;
    const read = exactPattern(cover.width, cover.height, tileOf(paint), {
      a,
      b,
      c,
      d,
      e: e + a * cover.x + c * cover.y,
      f: f + b * cover.x + d * cover.y,
    }).data;
    return (p) => [
      read[p * 4],
      read[p * 4 + 1],
      read[p * 4 + 2],
      read[p * 4 + 3],
    ];
  }

  /** `color(p)` laid over the part where `alpha` shows it, straight, source-over. */
  private lay(
    cover: Coverage,
    alpha: Float32Array,
    color: (p: number) => ArrayLike<number>,
  ) {
    const out = this.top;
    for (let p = 0; p < alpha.length; p++) {
      const s = color(p);
      const sa = s[3] * alpha[p];
      const x = cover.x + (p % cover.width);
      const y = cover.y + Math.floor(p / cover.width);
      if (x < 0 || y < 0 || x >= this.width || y >= this.height) continue;
      const at = (y * this.width + x) * 4;
      const da = out[at + 3];
      const a = sa + da * (1 - sa);
      if (a <= 0) {
        out.fill(0, at, at + 4);
        continue;
      }
      for (let k = 0; k < 3; k++) {
        out[at + k] = (s[k] * sa + out[at + k] * da * (1 - sa)) / a;
      }
      out[at + 3] = a;
    }
  }

  paint(cover: Coverage, paint: DrawPaint, blur = 0) {
    this.lay(cover, this.alphaOf(cover, blur), this.paintOf(cover, paint));
  }

  /** From the pages the GPU's drawing reads, each cell's coverage laid as `paint` lays one. */
  faces(faces: readonly Face[], transform: Affine) {
    const { width, height } = this;
    drawFacePages(faces, transform, { width, height }, (page) => {
      const bytes = this.bytesOf({ ...page, x: 0, y: 0 });
      for (let cell = page.from; cell < page.to; cell++) {
        const at = cell * CELL_NUMBERS;
        const [x, y, w, h, across, down, face] = page.cells.slice(at, at + 7);
        const alpha = new Float32Array(w * h);
        for (let p = 0; p < alpha.length; p++) {
          const q = (down + Math.floor(p / w)) * page.width + across + (p % w);
          alpha[p] = bytes[q * 4 + 3] / 255;
        }
        const color = rgbaOfColor(faces[face].color);
        this.lay(
          { canvas: page.canvas, x, y, width: w, height: h },
          alpha,
          () => color,
        );
      }
    });
    return true;
  }

  erase(cover: Coverage, blur = 0) {
    const alpha = this.alphaOf(cover, blur);
    const out = this.top;
    for (let p = 0; p < alpha.length; p++) {
      const x = cover.x + (p % cover.width);
      const y = cover.y + Math.floor(p / cover.width);
      if (x < 0 || y < 0 || x >= this.width || y >= this.height) continue;
      const at = (y * this.width + x) * 4;
      const left = out[at + 3] * (1 - alpha[p]);
      if (left <= 0) out.fill(0, at, at + 4);
      else out[at + 3] = left;
    }
  }

  picture(cover: Coverage) {
    const bytes = this.bytesOf(cover);
    const alpha = new Float32Array(cover.width * cover.height);
    for (let p = 0; p < alpha.length; p++) alpha[p] = bytes[p * 4 + 3] / 255;
    this.lay(cover, alpha, (p) => {
      const a = bytes[p * 4 + 3];
      return [
        straightAsHeld(bytes[p * 4], a),
        straightAsHeld(bytes[p * 4 + 1], a),
        straightAsHeld(bytes[p * 4 + 2], a),
        1,
      ];
    });
  }

  painted(painted: Painted, blend: BrushBlend, erase: boolean) {
    layStrokeOnFloats(this.top, this.width, painted, blend, erase);
  }

  stroke(stroke: Stroke, seed: number) {
    const painted = paintedStroke(stroke, this.width, this.height, seed);
    if (!painted) return;
    this.painted(painted, stroke.brush?.blend ?? 'normal', stroke.erase);
  }

  async read(box: Box): Promise<Float32Array> {
    const out = new Float32Array(box.width * box.height * 4);
    for (let y = 0; y < box.height; y++) {
      const at = ((box.y + y) * this.width + box.x) * 4;
      out.set(this.top.subarray(at, at + box.width * 4), y * box.width * 4);
    }
    return out;
  }

  write(box: Box, pixels: Float32Array) {
    for (let y = 0; y < box.height; y++) {
      const row = pixels.subarray(y * box.width * 4, (y + 1) * box.width * 4);
      this.top.set(row, ((box.y + y) * this.width + box.x) * 4);
    }
  }

  mapped(
    width: number,
    height: number,
    draw: Drawing,
    map: (s: number, t: number) => [number, number],
    least: number,
  ) {
    const size = { width: this.width, height: this.height };
    const flat = exactDrawn(width, height, draw);
    const mesh = meshOf(map, size, least);
    if (!mesh) return;
    const bent = exactMapped(
      flat,
      width,
      height,
      mesh.points,
      mesh.cells,
      size,
      false,
    );
    const under = this.drawn.pop() as Floats;
    this.drawn.push(
      over(
        { data: under, ...size },
        { data: bent, ...size },
        100,
        'source-over',
      ).data,
    );
  }

  group(opacity: number, blend: BlendMode, draw: () => void) {
    this.drawn.push(new Float32Array(this.width * this.height * 4));
    try {
      draw();
    } finally {
      const own = this.drawn.pop() as Floats;
      const under = this.drawn.pop() as Floats;
      const size = { width: this.width, height: this.height };
      this.drawn.push(
        over(
          { data: under, ...size },
          { data: own, ...size },
          opacity * 100,
          blend,
        ).data,
      );
    }
  }

  /** What is drawn: straight RGBA floats. */
  finish(): Floats {
    if (this.drawn.length !== 1) throw new Error('A group is still open.');
    return this.top;
  }
}

/** What `draw` draws, exactly: straight RGBA floats, `width` × `height`. */
export function exactDrawn(
  width: number,
  height: number,
  draw: Drawing,
): Floats {
  const sink = new ExactDrawing(width, height);
  draw(sink, new CoverCanvas(width, height));
  return sink.finish();
}
