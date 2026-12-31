import type { Affine } from '../../core/place/affine';
import type { Size, Stroke } from '../../core/types';
import type { RenderContext } from '../../layers/define';
import {
  copiedThrough,
  type FromPhoto,
  isShift,
  type Lay,
  landsFrom,
  layOf,
} from '../../retouch/copied-through';
import {
  CLEAR,
  clipBox,
  type PixelBox,
  type Pixels,
} from '../../retouch/pixels';
import {
  isFlatPlane,
  type PlaneEdges,
  planeSources,
  readAt,
  sourcesBox,
} from '../../retouch/plane';
import { strokeBounds, strokeShift } from '../../retouch/strokes';
import { createCanvas } from '../canvas';
import { paintStrokes } from '../mask/mask-shapes';
import { reachesPast, readPast } from '../screen/past-edges';
import { pictureKey, settingsKey, strokeKeys } from './stroke-cache';
import { keepCanvas, resumedCanvas } from './stroke-canvas';

/*
 * Worker only. How the retouching layers paint: stroke by stroke onto a
 * clear canvas the engine puts over the layer's input. Each stroke reads
 * the picture as the strokes before it left it (what it reads, then what
 * was painted so far), so strokes build on each other as on paper, and
 * paints its result through its own soft brush. What the earlier strokes
 * painted is kept (`retouching`): a new stroke paints only itself.
 */

/** What retouching reads: the input, or on a layer with `all`, everything under it too. */
export function samplePicture(
  input: ImageBitmap,
  sample: string,
  context: RenderContext,
): CanvasImageSource {
  if (sample !== 'all' || !context.under) return input;
  const [canvas, ctx] = createCanvas(input.width, input.height);
  ctx.drawImage(context.under, 0, 0);
  ctx.drawImage(input, 0, 0);
  return canvas;
}

/** `pixels` drawn into a new canvas. */
export function canvasOf(pixels: Pixels): OffscreenCanvas {
  const [canvas, ctx] = createCanvas(pixels.width, pixels.height);
  const image = ctx.createImageData(pixels.width, pixels.height);
  image.data.set(pixels.data);
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** Where a canvas is not clear, as 1s. */
export function alphaOf(canvas: OffscreenCanvas, threshold = 0): Uint8Array {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available.');
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const inside = new Uint8Array(canvas.width * canvas.height);
  for (let i = 0; i < inside.length; i++) {
    inside[i] = data[i * 4 + 3] > threshold ? 1 : 0;
  }
  return inside;
}

/**
 * A stroke's brush over a `width` × `height` picture, in `box` of it, as
 * the alpha of a canvas the box's size. Both engines paint through it.
 */
export function strokeCoverage(
  stroke: Stroke,
  box: PixelBox,
  width: number,
  height: number,
): OffscreenCanvas {
  const [canvas, ctx] = createCanvas(box.width, box.height);
  ctx.translate(-box.x, -box.y);
  paintStrokes(
    ctx,
    [{ ...stroke, erase: false, color: '#000' }],
    width,
    height,
  );
  return canvas;
}

/** `was` (the pixels of `at`) as `go` lands it in `box`, larger or turned: as smooth as the canvas makes it at any size. */
export function landedIn(
  was: Pixels,
  at: { x: number; y: number },
  box: PixelBox,
  [a, b, c, d, e, f]: Readonly<Affine>,
): Pixels {
  const from = canvasOf(was);
  const [canvas, ctx] = createCanvas(box.width, box.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.setTransform(a, b, c, d, e - box.x, f - box.y);
  ctx.drawImage(from, at.x, at.y);
  const { data } = ctx.getImageData(0, 0, box.width, box.height);
  from.width = 0;
  canvas.width = 0;
  return { width: box.width, height: box.height, data };
}

export const moved = (box: PixelBox, by: { dx: number; dy: number }) => ({
  ...box,
  x: box.x + by.dx,
  y: box.y + by.dy,
});

const shortSide = ({ width, height }: Size) => Math.min(width, height);

/** Another photo as strokes on `picture` copy from it: `now` is how it lies on its canvas. */
function otherOf(
  other: ImageBitmap,
  picture: Size,
  { photoSize = 100, photoLay }: { photoSize?: number; photoLay?: string },
  now: Lay | null,
): Other {
  const was = layOf(photoLay);
  const size = was && now ? was.size : other;
  const scale = ((photoSize / 100) * shortSide(picture)) / shortSide(size);
  return {
    picture: other,
    size,
    // As many pixels, where it is as good as that.
    scale: Math.abs(scale - 1) < 1e-6 ? 1 : scale,
    was,
    now,
  };
}

/**
 * A retouching layer (`kind`, its spec's `schema`) painting `strokes`
 * over `input`: its canvas with the longest run of them already painted
 * on it (`stroke-canvas.ts`; every stroke reads the picture, so the
 * picture counts), the strokes left to paint, and `keep` to keep what it
 * holds once they are.
 */
export function retouching(
  kind: string,
  schema: Record<string, unknown>,
  props: Record<string, unknown> & {
    strokes: Stroke[];
    sample: string;
    photos?: readonly string[];
    photoSize?: number;
    photoLay?: string;
  },
  input: ImageBitmap,
  context: RenderContext,
) {
  const { width, height } = input;
  const [from] = props.photos ?? [];
  const other = from ? context.photo(from) : null;
  if (from && !other) {
    throw new Error('The photo these strokes were copied from can’t be found.');
  }
  const reads = [
    pictureKey(input),
    props.sample === 'all' ? pictureKey(context.under) : '',
    ...(from ? [pictureKey(other)] : []),
  ].join(' ');
  const keys = strokeKeys(
    `${kind} ${width}x${height} ${settingsKey(schema, props, 'strokes')} ${reads}`,
    props.strokes,
  );
  const start = resumedCanvas<null>(keys, width, height);
  const retouch = new Retouch(
    samplePicture(input, props.sample, context),
    width,
    height,
    start,
    context.uncropped,
    other && otherOf(other, input, props, context.photoLies?.(from) ?? null),
  );
  return {
    retouch,
    strokes: props.strokes.slice(start.done),
    keep: () => keepCanvas(keys, start.from, retouch.out, null),
  };
}

/** Another photo the strokes copy from, and its pixels. */
type Other = FromPhoto & { picture: ImageBitmap };

/** The canvas retouching paints on, and the picture it reads. */
export class Retouch {
  readonly out: OffscreenCanvas;
  private readonly ctx: OffscreenCanvasRenderingContext2D;

  /**
   * With `on`, it paints on that canvas (the strokes so far on it). With
   * `uncropped`, a source past the picture's edges is read from that. With
   * `other`, what is copied is that photo's.
   */
  constructor(
    private readonly picture: CanvasImageSource,
    readonly width: number,
    readonly height: number,
    on?: {
      canvas: OffscreenCanvas;
      context: OffscreenCanvasRenderingContext2D;
    },
    private readonly uncropped?: RenderContext['uncropped'],
    private readonly other?: Other | null,
  ) {
    [this.out, this.ctx] = on
      ? [on.canvas, on.context]
      : createCanvas(width, height);
  }

  /** The pixels a stroke can touch, `margin` more each way, inside the picture. */
  boxOf(stroke: Stroke, margin = 0): PixelBox | null {
    return clipBox(
      strokeBounds(stroke, this.width, this.height, margin),
      this.width,
      this.height,
    );
  }

  /** The picture as retouched so far, in `box`; clear past its edges. */
  read(box: PixelBox): Pixels {
    const [canvas, ctx] = createCanvas(box.width, box.height);
    ctx.drawImage(this.picture, -box.x, -box.y);
    ctx.drawImage(this.out, -box.x, -box.y);
    const { data } = ctx.getImageData(0, 0, box.width, box.height);
    canvas.width = 0;
    return { width: box.width, height: box.height, data };
  }

  /** `read`, and what lies past the picture's edges, when the uncropped photo tells. */
  private async readPast(box: PixelBox): Promise<Pixels> {
    const { width, height, uncropped } = this;
    if (!uncropped || !reachesPast(box, width, height)) return this.read(box);
    return readPast(
      box,
      width,
      height,
      (ctx) => {
        ctx.drawImage(this.picture, 0, 0);
        ctx.drawImage(this.out, 0, 0);
      },
      uncropped,
    );
  }

  /** Whether part of what a stroke copies to `hole` in `box` is gone: past the picture's edges, and nothing tells what was there. */
  sourceGone(stroke: Stroke, box: PixelBox, source: Pixels, hole: Uint8Array) {
    const shift = strokeShift(stroke, this.width, this.height);
    return (
      !!shift &&
      reachesPast(moved(box, shift), this.width, this.height) &&
      hole.some((inside, i) => inside && source.data[i * 4 + 3] < CLEAR)
    );
  }

  /** What of another photo lands in `box`, as `go` takes it there. */
  private copiedFrom({ picture }: Other, go: Affine, box: PixelBox): Pixels {
    const read = (from: PixelBox): Pixels => {
      const [canvas, ctx] = createCanvas(from.width, from.height);
      ctx.drawImage(picture, -from.x, -from.y);
      const { data } = ctx.getImageData(0, 0, from.width, from.height);
      canvas.width = 0;
      return { width: from.width, height: from.height, data };
    };
    if (isShift(go))
      return read({ ...box, x: box.x - go[4], y: box.y - go[5] });
    const from = landsFrom(box, go, picture);
    return from
      ? landedIn(read(from), from, box, go)
      : read({ ...box, x: -box.width, y: -box.height });
  }

  /**
   * What a copying stroke brings to `box`: the picture shifted by its
   * source's offset, made larger, turned and mirrored about its source
   * (Clone Source), or on a plane (Vanishing Point) read along it; from
   * another photo when the layer copies from one. Null for a stroke
   * without a source.
   */
  async copied(
    stroke: Stroke,
    box: PixelBox,
    plane: PlaneEdges,
  ): Promise<Pixels | null> {
    const { width, height, other } = this;
    if (other) {
      const go = copiedThrough(stroke, this, other);
      return go && this.copiedFrom(other, go, box);
    }
    if (isFlatPlane(plane)) {
      if (!stroke.fromTransform) {
        const shift = strokeShift(stroke, width, height);
        return shift ? this.readPast(moved(box, shift)) : null;
      }
      const go = copiedThrough(stroke, this);
      const from = go && landsFrom(box, go, this);
      return from ? landedIn(await this.readPast(from), from, box, go) : null;
    }
    const sources = planeSources(stroke, plane, box, width, height);
    if (!sources) return null;
    const from = sourcesBox(sources, width, height);
    if (!from) return null;
    return readAt(this.read(from), from, sources, box);
  }

  /** The stroke's brush in `box`, as the alpha of a canvas the box's size. */
  coverage(stroke: Stroke, box: PixelBox): OffscreenCanvas {
    return strokeCoverage(stroke, box, this.width, this.height);
  }

  /** Paints `pixels` (the box's size) through the brush. */
  paint(box: PixelBox, pixels: Pixels, coverage: OffscreenCanvas) {
    const patch = canvasOf(pixels);
    const ctx = patch.getContext('2d');
    if (!ctx) throw new Error('Canvas is not available.');
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(coverage, 0, 0);
    this.ctx.drawImage(patch, box.x, box.y);
  }

  /** Takes back what was painted under the brush. */
  erase(box: PixelBox, coverage: OffscreenCanvas) {
    this.ctx.globalCompositeOperation = 'destination-out';
    this.ctx.drawImage(coverage, box.x, box.y);
    this.ctx.globalCompositeOperation = 'source-over';
  }
}
