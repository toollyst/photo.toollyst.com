import { rgbOfHex } from '../../core/color/color-space';
import { colorizeRgb } from '../../core/path/path-brushes';
import { stainPixels, stainRgb } from '../../core/path/symbols';
import type { BrushPainting } from '../../layers/vector';
import { createCanvas } from '../canvas';
import { layMapped, pictureLevels } from '../distort';

/*
 * Worker only. What a brush paints that no vector file can say
 * (`VectorMark.painted`), on the canvas in its marks' place: a bristle
 * brush's bristles, each a thin line whose paint thins along it, and
 * artwork that is a picture, moved whole for each scattered copy and bent
 * through a mesh along each stretch of an art or a pattern brush.
 */

type Ctx = OffscreenCanvasRenderingContext2D;

/** Bristles are painted in runs of this many steps, each at its own paint. */
const RUN = 6;

/** A bristle brush's lines, each run of steps at its paint. */
function paintBristles(
  ctx: Ctx,
  painting: Extract<BrushPainting, { type: 'bristles' }>,
) {
  ctx.save();
  ctx.strokeStyle = painting.color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const { points, width, alpha } of painting.lines) {
    ctx.lineWidth = Math.max(0.35, width);
    for (let i = 0; i < points.length - 1; i += RUN) {
      const end = Math.min(points.length - 1, i + RUN);
      let paint = 0;
      for (let k = i; k <= end; k++) paint += alpha[k];
      ctx.globalAlpha = paint / (end - i + 1);
      ctx.beginPath();
      ctx.moveTo(points[i].x, points[i].y);
      for (let k = i + 1; k <= end; k++) ctx.lineTo(points[k].x, points[k].y);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** A picture recolored as a brush colorizes its artwork; itself when not. */
function colorized(painting: Extract<BrushPainting, { type: 'picture' }>) {
  const { picture, colorize, stain } = painting;
  if (colorize === 'none' && !stain) return picture;
  const tint = stain ? rgbOfHex(stain.color) : null;
  const [canvas, context] = createCanvas(picture.width, picture.height);
  context.drawImage(picture, 0, 0);
  const pixels = context.getImageData(0, 0, picture.width, picture.height);
  const { data } = pixels;
  if (colorize === 'none') {
    // Stained alone (a symbol's copies): no key color is needed.
    if (tint && stain) stainPixels(data, tint, stain.amount / 100);
    context.putImageData(pixels, 0, 0);
    return canvas;
  }
  // Its key color: the average of what shows.
  const sum = [0, 0, 0];
  let weight = 0;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    sum[0] += data[i] * a;
    sum[1] += data[i + 1] * a;
    sum[2] += data[i + 2] * a;
    weight += a;
  }
  const key = sum.map((c) => (weight ? c / weight : 0)) as [
    number,
    number,
    number,
  ];
  const stroke = rgbOfHex(painting.stroke);
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const colored = colorizeRgb(
      [data[i], data[i + 1], data[i + 2]],
      colorize,
      stroke,
      key,
    );
    const [r, g, b] =
      tint && stain ? stainRgb(colored, tint, stain.amount / 100) : colored;
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}

/** Artwork that is a picture, at every place the brush lays it. */
function paintPictures(
  ctx: Ctx,
  painting: Extract<BrushPainting, { type: 'picture' }>,
) {
  const source = colorized(painting);
  const { width, height } = source;
  if (!width || !height) return;
  let levels: ReturnType<typeof pictureLevels> | null = null;
  const m = ctx.getTransform();
  ctx.save();
  if (painting.opacity !== undefined) ctx.globalAlpha *= painting.opacity;
  for (const { map, rigid } of painting.places) {
    if (rigid) {
      // Moved whole: where its corners land says it.
      const o = map(0, -0.5);
      const x = map(1, -0.5);
      const y = map(0, 0.5);
      ctx.save();
      ctx.transform(
        (x.x - o.x) / width,
        (x.y - o.y) / width,
        (y.x - o.x) / height,
        (y.y - o.y) / height,
        o.x,
        o.y,
      );
      ctx.drawImage(source, 0, 0);
      ctx.restore();
      continue;
    }
    levels ??= pictureLevels(source);
    layMapped(ctx, levels, (s, t) => {
      const p = map(s, t - 0.5);
      return [m.a * p.x + m.c * p.y + m.e, m.b * p.x + m.d * p.y + m.f];
    });
  }
  ctx.restore();
}

/** A brush's painting on the canvas, in its marks' place (`ctx`'s transform). */
export function paintBrush(ctx: Ctx, painting: BrushPainting) {
  if (painting.type === 'bristles') paintBristles(ctx, painting);
  else paintPictures(ctx, painting);
}
