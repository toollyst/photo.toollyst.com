import { LikeTrail, type PixelBox } from '../core/area/auto-mask';
import type { Pixels } from '../core/color/palette';
import type { Size, Stroke } from '../core/types';
import { paintStrokes } from '../render/mask/mask-shapes';
import {
  autoStrokeBox,
  drawWeighed,
  layWeighed,
} from '../render/models/auto-mask';
import type { EdgeView } from '../selection/edge';

/*
 * Selection worker only. A mask as a view shows it with what is painted on
 * it since, while the hand paints: all but the last stroke is kept painted,
 * and one that reaches only like colors (`Stroke.autoMask`) looks again
 * only at where the brush came since.
 */

type Context = OffscreenCanvasRenderingContext2D;

/** A canvas that is read each time it is drawn on. */
function contextOf(width: number, height: number): Context {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas is not available.');
  return context;
}

/** Pixels each way of the squares of a view's picture made at a time. */
const TILE = 128;
/** How far past the view the picture is looked at, for a brush whose middle is beside it. */
const PAST = 256;

/** What of a picture a view shows and a little beside it, a square of it made once it is looked at. */
class SeenPixels implements Pixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
  /** Where the view's corner is on it. */
  readonly past: { x: number; y: number };
  private readonly made: Uint8Array;
  private readonly across: number;

  constructor(
    private readonly picture: Pixels,
    private readonly size: Size,
    private readonly view: EdgeView,
  ) {
    this.past = { x: PAST, y: PAST };
    this.width = view.width + 2 * PAST;
    this.height = view.height + 2 * PAST;
    this.data = new Uint8ClampedArray(this.width * this.height * 4);
    this.across = Math.ceil(this.width / TILE);
    this.made = new Uint8Array(this.across * Math.ceil(this.height / TILE));
  }

  /** Makes a part of it. */
  ready({ x, y, width, height }: PixelBox) {
    const right = Math.min(this.width, x + width);
    const bottom = Math.min(this.height, y + height);
    for (let j = Math.floor(Math.max(0, y) / TILE); j * TILE < bottom; j++) {
      for (let i = Math.floor(Math.max(0, x) / TILE); i * TILE < right; i++) {
        const at = j * this.across + i;
        if (this.made[at]) continue;
        this.made[at] = 1;
        this.make(i * TILE, j * TILE);
      }
    }
  }

  private make(left: number, top: number) {
    const { picture, size, view, past, width, data } = this;
    const right = Math.min(width, left + TILE);
    const bottom = Math.min(this.height, top + TILE);
    // Pixels of the picture to one of the view's: up to two each way are looked at.
    const kx = picture.width / (size.width * view.scaleX);
    const ky = picture.height / (size.height * view.scaleY);
    const looked = kx > 1.5 || ky > 1.5 ? 2 : 1;
    const along = (
      from: number,
      to: number,
      start: number,
      k: number,
      long: number,
    ) => {
      const at = new Int32Array((to - from) * looked);
      for (let i = 0; i < at.length; i++) {
        const seen = from + (i + 0.5) / looked - start;
        at[i] = Math.min(long - 1, Math.max(0, Math.floor(seen * k)));
      }
      return at;
    };
    const across = along(left, right, past.x + view.left, kx, picture.width);
    const down = along(top, bottom, past.y + view.top, ky, picture.height);
    const share = 1 / (looked * looked);
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        let red = 0;
        let green = 0;
        let blue = 0;
        let alpha = 0;
        for (let j = 0; j < looked; j++) {
          const row = down[(y - top) * looked + j] * picture.width;
          for (let i = 0; i < looked; i++) {
            const at = (row + across[(x - left) * looked + i]) * 4;
            red += picture.data[at];
            green += picture.data[at + 1];
            blue += picture.data[at + 2];
            alpha += picture.data[at + 3];
          }
        }
        const to = (y * width + x) * 4;
        data[to] = red * share;
        data[to + 1] = green * share;
        data[to + 2] = blue * share;
        data[to + 3] = alpha * share;
      }
    }
  }
}

type Following = {
  /** Which stroke it is, whatever is added to its end. */
  stroke: string;
  points: readonly number[];
  trail: LikeTrail;
};

/** What makes strokes the same but for how far they go. */
const kindOf = (stroke: Stroke) =>
  JSON.stringify([
    stroke.size,
    stroke.soft,
    stroke.autoMask,
    stroke.autoMaskUnder,
    stroke.sampleOnce,
    stroke.contiguous,
  ]);

/** Whether two points are the same, one of them rounded as a photo keeps it. */
const isNear = (a: number, b: number) => Math.abs(a - b) < 2e-4;

/** Whether a stroke of some points is one of others gone on with. */
const goesOn = (from: readonly number[], to: readonly number[]) =>
  from.length <= to.length &&
  [0, 1, from.length - 2, from.length - 1].every((i) => isNear(from[i], to[i]));

export class MaskView {
  /** The mask with all of the strokes but the last on it. */
  private readonly context: Context;
  /** Those that are on it. */
  private readonly laid: string[] = [];
  private seen: { of: Pixels; pixels: SeenPixels } | null = null;
  private following: Following | null = null;

  constructor(
    /** The mask as it was drawn last, a byte a pixel of the view. */
    private readonly mask: Uint8ClampedArray,
    private readonly size: Size,
    private readonly view: EdgeView,
  ) {
    this.context = contextOf(view.width, view.height);
    this.clear();
  }

  private clear() {
    const { width, height } = this.view;
    const pixels = new ImageData(width, height);
    const { mask } = this;
    for (let i = 0; i < mask.length; i++) pixels.data[i * 4 + 3] = mask[i];
    this.context.putImageData(pixels, 0, 0);
    this.laid.length = 0;
  }

  /** The mask with strokes on it, in turn; `look`: the picture that those with an auto mask look at, null while it isn't there. */
  painted(strokes: readonly Stroke[], look: Pixels | null): Uint8ClampedArray {
    const last = strokes.at(-1);
    if (!last) return this.mask;
    const names = strokes.map((stroke) =>
      JSON.stringify([stroke, stroke.autoMask !== undefined && !look]),
    );
    const { laid } = this;
    if (
      laid.length >= names.length ||
      laid.some((name, i) => name !== names[i])
    ) {
      this.clear();
    }
    for (let i = laid.length; i < strokes.length - 1; i++) {
      this.lay(this.context, strokes[i], look);
      laid.push(names[i]);
    }
    const { width, height } = this.view;
    const context = contextOf(width, height);
    context.drawImage(this.context.canvas, 0, 0);
    this.lay(context, last, look);
    const { data } = context.getImageData(0, 0, width, height);
    const mask = new Uint8ClampedArray(width * height);
    for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3];
    return mask;
  }

  private lay(context: Context, stroke: Stroke, look: Pixels | null) {
    const { view, size } = this;
    const wide = size.width * view.scaleX;
    const high = size.height * view.scaleY;
    if (stroke.autoMask === undefined || !look) {
      context.save();
      context.translate(view.left, view.top);
      paintStrokes(context, [stroke], wide, high, { boxed: true });
      context.restore();
      return;
    }
    const corner = { x: view.left, y: view.top };
    const part = autoStrokeBox(stroke, wide, high, corner, view);
    if (!part) return;
    const { box, reach } = part;
    const { past } = this.pixelsOf(look);
    const trail = this.follow(stroke, look, box, reach);
    const own = contextOf(box.width, box.height);
    own.translate(corner.x - box.x, corner.y - box.y);
    const kept = (x: number, y: number) =>
      trail.at(x + box.x + past.x, y + box.y + past.y);
    drawWeighed(own, box, stroke, wide, high, kept, true);
    layWeighed(context, own.canvas, box, stroke);
  }

  private pixelsOf(look: Pixels): SeenPixels {
    if (this.seen?.of !== look) {
      const pixels = new SeenPixels(look, this.size, this.view);
      this.seen = { of: look, pixels };
      this.following = null;
    }
    return this.seen.pixels;
  }

  /** How much of each pixel a stroke keeps, gone on with from where it was. */
  private follow(
    stroke: Stroke,
    look: Pixels,
    box: PixelBox,
    reach: number,
  ): LikeTrail {
    const pixels = this.pixelsOf(look);
    const { size, view } = this;
    const { width, height, past } = pixels;
    const name = kindOf(stroke);
    const { points } = stroke;
    let { following } = this;
    if (following?.stroke !== name || !goesOn(following.points, points)) {
      const all = { x: 0, y: 0, width, height };
      const trail = new LikeTrail(pixels, all, reach, {
        tolerance: stroke.autoMask ?? 0,
        once: stroke.sampleOnce,
        contiguous: stroke.contiguous,
      });
      following = { stroke: name, points: [], trail };
      this.following = following;
    }
    if (following.points.length === points.length) return following.trail;
    const at = points.map((n, i) =>
      i % 2
        ? n * size.height * view.scaleY + view.top + past.y
        : n * size.width * view.scaleX + view.left + past.x,
    );
    const on = {
      x: box.x + past.x,
      y: box.y + past.y,
      width: box.width,
      height: box.height,
    };
    // Where the brush came since, and where it began.
    const from = Math.max(0, following.points.length - 4);
    const since = (axis: number) =>
      at.filter((_, i) => i >= from && i % 2 === axis);
    const [xs, ys] = [since(0), since(1)];
    const left = Math.floor(Math.min(...xs) - reach) - 2;
    const top = Math.floor(Math.min(...ys) - reach) - 2;
    pixels.ready({
      x: left,
      y: top,
      width: Math.ceil(Math.max(...xs) + reach) + 3 - left,
      height: Math.ceil(Math.max(...ys) + reach) + 3 - top,
    });
    if (stroke.sampleOnce) pixels.ready(on);
    following.trail.next(at, on);
    following.points = points;
    return following.trail;
  }
}
