import { FREEFORM_SIDE, freeformField } from '../core/paint/freeform-gradient';
import {
  type Fill,
  type GradientStop,
  type PatternArtwork,
  paintStops,
} from '../core/paint/paint-geometry';
import { type PatternTiling, tilingRepeat } from '../core/paint/pattern-tiling';
import { paintSmooth } from '../core/paint/smooth-gradient';
import { gradientPlane, planeAt } from '../core/paint/vector-gradient';
import { MITER_LIMIT } from '../core/path/stroke-style';
import { type PathData, tracePath } from '../core/path/vector-path';
import type { Affine } from '../core/place/affine';
import { createCanvas, drawnFinely } from '../render/canvas';
import type { Box } from '../render/drawing';
import { builtInTile, patternPaint } from '../render/pattern';
import { paintBrush } from '../render/strokes/brush-paint';
import type { EntryPaint } from './appearance';
import { fillBox, isSmall, MANY_MARKS, strokeBox } from './mark-box';
import {
  isPlainMix,
  markRuns,
  type VectorMark,
  type VectorMix,
  type VectorStroke,
  type VectorTracer,
} from './vector';

/*
 * Filled and outlined artwork (shapes, paths) painted on a canvas, as
 * `core/paint-geometry` works it out (SVG draws the same from there).
 */

type Ctx = OffscreenCanvasRenderingContext2D;

/** `#rrggbb` at `alpha`, as a canvas reads it. */
const rgba = (color: string, alpha: number) => {
  const [r, g, b] = [1, 3, 5].map((at) =>
    Number.parseInt(color.slice(at, at + 2), 16),
  );
  return `rgba(${r},${g},${b},${Math.round(alpha * 1000) / 1000})`;
};

/**
 * A gradient through its colors, in order along it (0–1). A canvas mixes
 * them unpremultiplied, so a clear stop takes its neighbour's color (as SVG
 * and PDF do): fading to clear does not go dark on the way.
 */
export function withStops(
  gradient: CanvasGradient,
  stops: readonly GradientStop[],
) {
  for (const each of paintStops(stops)) {
    gradient.addColorStop(
      each.at,
      each.alpha === 1 ? each.color : rgba(each.color, each.alpha),
    );
  }
  return gradient;
}

/** Where a repeat of a pattern fill starts: its place, moved by its shift of the repeat drawn as `tile`. */
export function patternStart(
  fill: Extract<Fill, { type: 'pattern' }>,
  tile: { width: number; height: number },
) {
  const { x, y, shift } = fill;
  if (!shift) return { x, y };
  const side = fill.art ? tile.width : fill.side;
  return {
    x: x + shift.x * side,
    y: y + (shift.y * side * tile.height) / tile.width,
  };
}

/** Fills the current path with `fill`, by `rule`. */
export function fillWith(
  ctx: Ctx,
  fill: Fill,
  rule: CanvasFillRule = 'nonzero',
) {
  if (fill.type === 'none') return;
  if (fill.type === 'freeform') {
    fillFreeform(ctx, fill, rule);
    return;
  }
  ctx.save();
  if (fill.type === 'color') ctx.fillStyle = fill.color;
  else if (fill.type === 'pattern') {
    const tile = fill.art
      ? fill.artwork && fill.tiling
        ? artTile(fill.artwork, fill.tiling, fill.side, fill.background)
        : null
      : builtInTile(fill.name, fill.side, fill.color, fill.background);
    // Its artwork missing: nothing to repeat.
    if (!tile) {
      ctx.restore();
      return;
    }
    const paint = patternPaint(ctx, tile, {
      side: fill.art ? tile.width : fill.side,
      angle: fill.angle,
      origin: patternStart(fill, tile),
    });
    if (!paint) {
      ctx.restore();
      return;
    }
    ctx.fillStyle = paint;
  } else if (fill.type === 'linear') {
    ctx.fillStyle = withStops(
      ctx.createLinearGradient(fill.x1, fill.y1, fill.x2, fill.y2),
      fill.stops,
    );
  } else if (fill.type !== 'radial') {
    const paint = placedPaint(ctx, fill);
    if (paint) ctx.fillStyle = paint;
  } else {
    // A circle of radius 1 stretched to the ellipse: the path, traced
    // already, stays where it is while the fill is scaled.
    ctx.translate(fill.cx ?? 0, fill.cy ?? 0);
    ctx.scale(Math.max(fill.rx, 1e-3), Math.max(fill.ry, 1e-3));
    ctx.fillStyle = withStops(
      ctx.createRadialGradient(fill.fx ?? 0, fill.fy ?? 0, 0, 0, 0, 1),
      fill.stops,
    );
  }
  ctx.fill(rule);
  ctx.restore();
}

/**
 * A gradient the canvas has no paint for, as a pattern of its pixels where
 * they land: worked out for each as the GPU engine does (`planeAt`).
 */
function placedPaint(
  ctx: Ctx,
  fill: Extract<Fill, { type: 'angle' | 'diamond' }>,
): CanvasPattern | null {
  const now = ctx.getTransform();
  const plane = gradientPlane(fill, [now.a, now.b, now.c, now.d, now.e, now.f]);
  if (!plane) return null;
  const { width, height } = ctx.canvas;
  const [canvas, context] = createCanvas(width, height);
  const pixels = context.createImageData(width, height);
  paintSmooth(
    pixels.data,
    width,
    height,
    (x, y) => planeAt(plane, x, y) ?? 0,
    fill.stops,
  );
  context.putImageData(pixels, 0, 0);
  const paint = ctx.createPattern(canvas, 'no-repeat');
  paint?.setTransform(now.inverse());
  return paint;
}

/** Fills the current path with a freeform gradient: its colors worked out small, stretched over the box. */
export function fillFreeform(
  ctx: Ctx,
  fill: Extract<Fill, { type: 'freeform' }>,
  rule: CanvasFillRule,
) {
  const k = Math.min(1, FREEFORM_SIDE / Math.max(fill.width, fill.height, 1));
  const width = Math.max(1, Math.round(fill.width * k));
  const height = Math.max(1, Math.round(fill.height * k));
  const [canvas, context] = createCanvas(width, height);
  context.putImageData(
    new ImageData(freeformField(fill.points, width, height), width, height),
    0,
    0,
  );
  ctx.save();
  ctx.clip(rule);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    canvas,
    -fill.width / 2,
    -fill.height / 2,
    fill.width,
    fill.height,
  );
  ctx.restore();
}

/**
 * The repeat of a pattern of artwork, `side` pixels the artwork's width,
 * over `background`: the artwork (its outlines, or its picture) at each
 * place the tiling puts it (`core/paint/pattern-tiling.ts`).
 */
export function artTile(
  artwork: PatternArtwork,
  tiling: PatternTiling,
  side: number,
  background: string,
): OffscreenCanvas | null {
  const { bounds } = artwork;
  if (bounds.width <= 0 || bounds.height <= 0) return null;
  const k = side / bounds.width;
  const w = side;
  const h = bounds.height * k;
  const repeat = tilingRepeat(tiling, w, h);
  const width = Math.max(1, Math.round(repeat.width));
  const height = Math.max(1, Math.round(repeat.height));
  const [canvas, context] = createCanvas(width, height);
  if (background !== 'transparent') {
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);
  }
  // The repeat is whole pixels: the places stretch with it.
  const sx = width / repeat.width;
  const sy = height / repeat.height;
  for (const at of repeat.at) {
    context.save();
    context.scale(sx, sy);
    context.translate(at.x, at.y);
    context.scale(k, k);
    context.translate(-bounds.x, -bounds.y);
    if (artwork.marks) {
      for (const each of artwork.marks as readonly ArtworkMark[]) {
        context.save();
        context.globalAlpha = each.opacity;
        paintMark(context, {
          trace: (to) => tracePath(to, each.path, (point) => point),
          fill: each.fill,
          fillRule: each.fillRule,
          ...(each.stroke ? { stroke: each.stroke } : {}),
        });
        context.restore();
      }
    } else if (artwork.picture) {
      context.drawImage(
        artwork.picture,
        bounds.x,
        bounds.y,
        bounds.width,
        bounds.height,
      );
    }
    context.restore();
  }
  return canvas;
}

/** One outline of a pattern's artwork, as `layers/brushes`' `ArtMark` is. */
type ArtworkMark = {
  path: PathData;
  fill: Fill;
  fillRule: 'nonzero' | 'evenodd';
  stroke?: VectorStroke;
  opacity: number;
};

/** Sets how a stroke `width` pixels wide draws: its color, dashes, ends and corners. */
export function strokeStyle(ctx: Ctx, stroke: VectorStroke, width: number) {
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = width;
  ctx.setLineDash(stroke.dashes ?? []);
  ctx.lineCap = stroke.cap ?? 'butt';
  ctx.lineJoin = stroke.join ?? 'miter';
  ctx.miterLimit = stroke.miterLimit ?? MITER_LIMIT;
}

/**
 * Strokes the path `trace` draws (the current path already), as `stroke`
 * says. Inside or outside a closed one: twice as wide on a canvas of its
 * own, cut to its fill or its fill taken out, then laid on. Cut by how
 * much of each pixel the fill covers, never clipped: a canvas drawn on
 * the CPU clips a path's edge hard.
 */
export function strokeWith(
  ctx: Ctx,
  stroke: VectorStroke,
  trace: (to: VectorTracer) => void,
  rule: CanvasFillRule = 'nonzero',
) {
  ctx.save();
  if (!stroke.align) {
    strokeStyle(ctx, stroke, stroke.width);
    ctx.stroke();
  } else {
    const [layer, own] = createCanvas(ctx.canvas.width, ctx.canvas.height);
    own.setTransform(ctx.getTransform());
    own.beginPath();
    trace(own);
    strokeStyle(own, stroke, stroke.width * 2);
    own.stroke();
    own.globalCompositeOperation =
      stroke.align === 'inside' ? 'destination-in' : 'destination-out';
    own.fill(rule);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(layer, 0, 0);
  }
  ctx.restore();
}

/** What a canvas of its own takes from the one it is laid on: its text settings. */
const TEXT_STATE = [
  'font',
  'textAlign',
  'textBaseline',
  'direction',
  'letterSpacing',
  'wordSpacing',
  'fontKerning',
  'fontStretch',
  'fontVariantCaps',
  'textRendering',
] as const;

/**
 * What `draw` draws (in `ctx`'s place), laid on as one: on a canvas of its
 * own, moved by the mix, painted over with `paint` where it drew (its
 * colors then don't count, only how much shows), and laid on at the mix's
 * opacity and blend. Straight on `ctx` when neither changes anything.
 */
export function drawMixed(
  ctx: Ctx,
  mix: VectorMix | null | undefined,
  paint: Fill | null,
  draw: (to: Ctx) => void,
) {
  if (isPlainMix(mix ?? undefined) && !paint) {
    ctx.save();
    draw(ctx);
    ctx.restore();
    return;
  }
  const { width, height } = ctx.canvas;
  const [layer, own] = createCanvas(width, height);
  own.setTransform(ctx.getTransform());
  const state = own as unknown as Record<string, unknown>;
  for (const key of TEXT_STATE) {
    if (key in ctx)
      state[key] = (ctx as unknown as Record<string, unknown>)[key];
  }
  if (mix?.dx || mix?.dy) own.translate(mix.dx, mix.dy);
  own.save();
  draw(own);
  own.restore();
  if (paint) {
    own.globalCompositeOperation = 'source-in';
    own.save();
    own.setTransform(1, 0, 0, 1, 0, 0);
    own.beginPath();
    own.rect(0, 0, width, height);
    own.restore();
    fillWith(own, paint);
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (mix) {
    ctx.globalAlpha *= mix.opacity;
    ctx.globalCompositeOperation = mix.blend;
  }
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
}

/** Where `ctx` draws now: from its own space to its pixels. */
const placeOf = (ctx: Ctx): Affine => {
  const { a, b, c, d, e, f } = ctx.getTransform();
  return [a, b, c, d, e, f];
};

/** What `draw` draws in `box` of the canvas (pixels), in `ctx`'s place: finely when it is small (`isSmall`) and `fine`. */
function within(
  ctx: Ctx,
  boxIn: (transform: Affine) => Box | null,
  fine: boolean,
  draw: (to: Ctx) => void,
) {
  const [a, b, c, d, e, f] = placeOf(ctx);
  const box = fine ? boxIn([a, b, c, d, e, f]) : null;
  if (!isSmall(box)) {
    draw(ctx);
    return;
  }
  const x = Math.floor(box.x);
  const y = Math.floor(box.y);
  const drawn = drawnFinely(
    Math.ceil(box.x + box.width) - x,
    Math.ceil(box.y + box.height) - y,
    [a, b, c, d, e - x, f - y],
    draw,
  );
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(drawn, x, y);
  ctx.restore();
}

/** One mark of a layer's vectors (`VectorMark`) on the canvas: filled, then outlined. */
export function paintMark(ctx: Ctx, mark: VectorMark, fine = true) {
  if (mark.clip) {
    const { clip, ...rest } = mark;
    ctx.save();
    ctx.beginPath();
    clip(ctx);
    ctx.clip('evenodd');
    paintMark(ctx, rest, fine);
    ctx.restore();
    return;
  }
  if (mark.painted) {
    paintBrush(ctx, mark.painted);
    return;
  }
  const rule = mark.fillRule ?? 'nonzero';
  const { stroke } = mark;
  if (stroke?.align === 'inside' && mark.fill.type !== 'none') {
    paintInside(ctx, mark, stroke, rule, fine);
    return;
  }
  const filled = (to: Ctx, fill: (on: Ctx) => void) =>
    within(
      to,
      (at) => fillBox(mark, at),
      fine,
      (on) => {
        on.beginPath();
        mark.trace(on);
        fill(on);
      },
    );
  const outlined = (to: Ctx, how: VectorStroke) =>
    within(
      to,
      (at) => strokeBox(mark, how, at),
      fine,
      (on) => {
        on.beginPath();
        mark.trace(on);
        strokeWith(on, how, mark.trace, rule);
      },
    );
  const isPlain = mark.fill.type === 'color' || mark.fill.type === 'none';
  if (fine && !isPlain && isSmall(fillBox(mark, placeOf(ctx)))) {
    // Its edge finely, its paint each pixel's own.
    drawMixed(ctx, null, mark.fill, (to) => filled(to, (on) => on.fill(rule)));
  } else if (mark.fill.type !== 'none') {
    filled(ctx, (on) => fillWith(on, mark.fill, rule));
  }
  if (!stroke) return;
  if (!stroke.gradient) {
    outlined(ctx, stroke);
    return;
  }
  // A gradient outline: drawn solid, then painted over.
  const solid = { ...stroke, color: '#000000', gradient: undefined };
  drawMixed(ctx, null, stroke.gradient, (to) => outlined(to, solid));
}

/**
 * A filled mark outlined inside, drawn as one (as the GPU engine draws
 * it): the fill, the outline's band whole past the edge over it, then
 * what is past the edge taken away by how much of each pixel the shape
 * covers. Laid on one after the other, each a part of the edge's pixels,
 * the fill would show past the outline there.
 */
function paintInside(
  ctx: Ctx,
  mark: VectorMark,
  stroke: VectorStroke,
  rule: CanvasFillRule,
  fine: boolean,
) {
  const [layer, own] = createCanvas(ctx.canvas.width, ctx.canvas.height);
  own.setTransform(ctx.getTransform());
  const { align: _inside, ...band } = stroke;
  const whole = { ...mark, stroke: { ...band, width: stroke.width * 2 } };
  paintMark(own, whole, fine);
  own.globalCompositeOperation = 'destination-in';
  within(
    own,
    (at) => fillBox(mark, at),
    fine,
    (to) => {
      to.beginPath();
      mark.trace(to);
      to.fill(rule);
    },
  );
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
}

/**
 * A layer's marks on the canvas, bottom first: a run of one appearance
 * entry's marks laid on as one, at its opacity and blend. Small ones are
 * drawn finely, unless there are many, or this layer is one of `many`
 * drawn on the same canvas.
 */
export function paintMarks(
  ctx: Ctx,
  marks: readonly VectorMark[],
  many = false,
) {
  const fine = !many && marks.length <= MANY_MARKS;
  for (const run of markRuns(marks)) {
    if (!run.mix) {
      for (const mark of run.marks) paintMark(ctx, mark, fine);
      continue;
    }
    drawMixed(ctx, run.mix, null, (to) => {
      for (const mark of run.marks) paintMark(to, mark, fine);
    });
  }
}

/**
 * One appearance entry painted on a shape the canvas fills or strokes
 * whole (`shape`: text's letters): its color or gradient, its outline's
 * width, dashes, ends and corners, at its opacity and blend, moved.
 */
export function paintEntry(
  ctx: Ctx,
  entry: EntryPaint,
  shape: (to: Ctx, how: 'fill' | 'stroke') => void,
) {
  const paint = entry.fill ?? null;
  const gradient =
    paint && (paint.type === 'linear' || paint.type === 'radial')
      ? paint
      : (entry.stroke?.gradient ?? null);
  drawMixed(ctx, entry.mix, gradient, (to) => {
    if (entry.stroke) {
      strokeStyle(to, entry.stroke, entry.stroke.width);
      if (gradient) to.strokeStyle = '#000000';
      shape(to, 'stroke');
    } else if (paint?.type === 'color' || gradient) {
      to.fillStyle = paint?.type === 'color' ? paint.color : '#000000';
      shape(to, 'fill');
    }
  });
}
