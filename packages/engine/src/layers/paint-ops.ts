import { freeformSources } from '../core/paint/freeform-gradient';
import { type Fill, paintStopValues } from '../core/paint/paint-geometry';
import { patternSize } from '../core/paint/pattern';
import { gradientPlane } from '../core/paint/vector-gradient';
import {
  type Affine,
  affineStretch,
  invertAffine,
  multiplyAffine,
  translateAffine,
} from '../core/place/affine';
import { placementLinear } from '../core/place/placement';
import type { Placement, Size } from '../core/types';
import { BENT_LEAST } from '../render/distort';
import {
  boxAround,
  type CoverCanvas,
  type DrawPaint,
  type DrawSink,
  opaqueStyle,
  rgbaOfColor,
} from '../render/drawing';
import type { Face } from '../render/face-pages';
import { paintBrush } from '../render/strokes/brush-paint';
import { patternPlace } from '../style/paint';
import { artTile, strokeStyle } from './paint';
import { PathRecorder } from './shape/to-path';
import {
  type BrushPainting,
  markRuns,
  strokeReach,
  type VectorGradient,
  type VectorMark,
  type VectorStroke,
  type VectorTracer,
} from './vector';

/*
 * Worker only. A layer's vector marks (`VectorMark`, a shape's, a path's,
 * an appearance's) said to a `DrawSink`, as `layers/paint.ts`'s
 * `paintMarks` paints them on a canvas: each fill and outline's coverage
 * drawn by the same canvas calls, its paint (color, gradient, pattern,
 * freeform gradient) handed over to be worked out in floats where each
 * pixel is; an entry's run laid on as one at its opacity and blend. A
 * brush's picture is pixels already, laid on as the canvas draws it.
 */

type Ctx = OffscreenCanvasRenderingContext2D;

/** A box's place as a canvas transform (`placeContext`): its middle the origin, mirrored, slanted, turned. */
export function placeTransform(placement: Placement, image: Size): Affine {
  const [a, b, c, d] = placementLinear(placement);
  return [
    a,
    b,
    c,
    d,
    (placement.x + placement.width / 2) * image.width,
    (placement.y + placement.height / 2) * image.height,
  ];
}

/** The points a trace runs through, its curves' handles too: what bounds it. */
function tracedPoints(trace: (to: VectorTracer) => void) {
  const recorder = new PathRecorder();
  trace(recorder);
  const points: { x: number; y: number }[] = [];
  for (const subpath of recorder.subpaths) {
    for (const point of subpath.points) {
      points.push(point);
      if (point.in) points.push(point.in);
      if (point.out) points.push(point.out);
    }
  }
  return points;
}

/** A gradient's paint, drawn through `transform`; null where the canvas paints nothing. */
export function gradientPaint(
  gradient: VectorGradient,
  transform: Affine,
): DrawPaint | null {
  const plane = gradientPlane(gradient, transform);
  if (!plane) return null;
  return { type: 'gradient', plane, stops: paintStopValues(gradient.stops) };
}

/** A pattern fill's paint, drawn through `transform`, as `fillWith` repeats it; null without a tile. */
function patternPaint(
  fill: Extract<Fill, { type: 'pattern' }>,
  transform: Affine,
): DrawPaint | null {
  const back = invertAffine(transform);
  if (!back) return null;
  /** A pixel's place on a tile `width` pixels wide, `side` pixels a repeat in the mark's place. */
  const placeOf = (side: number, width: number) => {
    const at = patternPlace(side, fill.angle, { x: fill.x, y: fill.y }, width);
    const [a, b, c, d, e, f] = multiplyAffine(
      [at.a, at.b, at.c, at.d, at.e, at.f],
      back,
    );
    return { a, b, c, d, e, f };
  };
  if (!fill.art) {
    const { name, side, color, background } = fill;
    return {
      type: 'built-in',
      tile: { name, side, color, background },
      place: placeOf(side, patternSize(side)),
    };
  }
  const tile =
    fill.artwork && fill.tiling
      ? artTile(fill.artwork, fill.tiling, fill.side, fill.background)
      : null;
  if (!tile) return null;
  return { type: 'pattern', tile, place: placeOf(tile.width, tile.width) };
}

/**
 * A freeform gradient's paint, drawn through `transform`: each pixel's
 * middle taken back to the box (centred on 0, 0 in the mark's place) and
 * on to its pixels, where the field is worked out; null for no box.
 */
function freeformPaint(
  fill: Extract<Fill, { type: 'freeform' }>,
  transform: Affine,
): DrawPaint | null {
  const back = invertAffine(transform);
  if (!back || !(fill.width > 0) || !(fill.height > 0)) return null;
  const [a, b, c, d, e, f] = multiplyAffine(
    translateAffine(fill.width / 2, fill.height / 2),
    back,
  );
  return {
    type: 'freeform',
    sources: freeformSources(fill.points, fill.width, fill.height),
    place: { a, b, c, d, e, f },
  };
}

/** A fill's paint: what is painted where its coverage is, or null for none. */
function fillPaint(fill: Fill, transform: Affine): DrawPaint | null {
  switch (fill.type) {
    case 'color':
      return { type: 'color', rgba: rgbaOfColor(fill.color) };
    case 'linear':
    case 'radial':
      return gradientPaint(fill, transform);
    case 'pattern':
      return patternPaint(fill, transform);
    case 'freeform':
      return freeformPaint(fill, transform);
    default:
      return null;
  }
}

/**
 * The paint of artwork that is a picture bent once, in its own colors (a 3D
 * front's), drawn through `transform`: laid in floats inside the front
 * instead of bent on the CPU. Null for a brush's other pictures: a copy
 * moved whole, one of many, one recolored or thinned.
 */
function bentPaint(
  painting: BrushPainting,
  transform: Affine,
): DrawPaint | null {
  if (painting.type !== 'picture') return null;
  const { picture, places, colorize, stain, opacity } = painting;
  const [place, ...more] = places;
  if (!place || place.rigid || more.length) return null;
  if (colorize !== 'none' || stain || opacity !== undefined) return null;
  if (!(picture instanceof OffscreenCanvas)) return null;
  const [a, b, c, d, e, f] = transform;
  return {
    type: 'bent',
    picture,
    map: (s, t) => {
      const { x, y } = place.map(s, t - 0.5);
      return [a * x + c * y + e, b * x + d * y + f];
    },
    least: BENT_LEAST,
  };
}

/**
 * The part of the picture a picture's copies moved whole land on (a
 * symbol's), in pixels; null, all of it, for other artwork of a brush.
 */
function copiesBox(painting: BrushPainting, transform: Affine) {
  if (painting.type !== 'picture') return null;
  const { places } = painting;
  if (!places.every(({ rigid }) => rigid)) return null;
  const corners = places.flatMap(({ map }) => {
    // Where three land says the fourth, as `paintBrush` moves it.
    const o = map(0, -0.5);
    const x = map(1, -0.5);
    const y = map(0, 0.5);
    return [o, x, y, { x: x.x + y.x - o.x, y: x.y + y.y - o.y }];
  });
  return boxAround(corners, transform, 2);
}

/** A canvas style that draws a paint's coverage: a color's own (wholly opaque), else black. */
const coverStyle = (paint: DrawPaint, color?: string) =>
  paint.type === 'color' && color ? opaqueStyle(color) : '#000000';

/**
 * Draws a stroke's coverage on `ctx` (the mark's place): over the edge,
 * or (on a closed mark) inside its fill or outside it, twice as wide with
 * the other half taken away, as `strokeWith` draws it.
 */
function strokeCover(
  ctx: Ctx,
  stroke: VectorStroke,
  trace: (to: VectorTracer) => void,
  rule: CanvasFillRule,
  style: string,
  clip: ((to: VectorTracer) => void) | undefined,
  /** Inside: the band left whole past the edge (the shape is taken away after). */
  unclipped = false,
) {
  if (stroke.align === 'outside') {
    ctx.beginPath();
    trace(ctx);
    strokeStyle(ctx, stroke, stroke.width * 2);
    ctx.strokeStyle = style;
    ctx.stroke();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fill(rule);
    if (clip) {
      // As the 8-bit engine lays its own canvas on through the clip.
      ctx.globalCompositeOperation = 'destination-in';
      ctx.beginPath();
      clip(ctx);
      ctx.fill('evenodd');
    }
    return;
  }
  clipTo(ctx, clip);
  ctx.beginPath();
  trace(ctx);
  strokeStyle(
    ctx,
    stroke,
    stroke.align === 'inside' ? stroke.width * 2 : stroke.width,
  );
  ctx.strokeStyle = style;
  ctx.stroke();
  if (stroke.align === 'inside' && !unclipped) {
    // Cut to the fill by how much of each pixel it covers, as
    // `strokeWith` does: a canvas drawn on the CPU clips an edge hard.
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fill(rule);
  }
}

/** Draws only inside `clip` (even-odd) from here on, when there is one. */
function clipTo(ctx: Ctx, clip: ((to: VectorTracer) => void) | undefined) {
  if (!clip) return;
  ctx.beginPath();
  clip(ctx);
  ctx.clip('evenodd');
}

/** One mark (`paintMark`): filled, then outlined, each its coverage and paint. */
function drawMark(
  sink: DrawSink,
  cover: CoverCanvas,
  mark: VectorMark,
  transform: Affine,
  clip?: (to: VectorTracer) => void,
) {
  if (mark.clip) {
    const { clip: inside, ...rest } = mark;
    drawMark(sink, cover, rest, transform, inside);
    return;
  }
  if (mark.painted) {
    const painting = mark.painted;
    // Artwork kept inside an outline (a 3D front's) is drawn there alone.
    const box = clip
      ? boxAround(tracedPoints(clip), transform, 2)
      : copiesBox(painting, transform);
    if (painting.type === 'bristles') {
      const drawn = cover.draw(box, transform, (ctx) => {
        clipTo(ctx, clip);
        paintBrush(ctx, { ...painting, color: opaqueStyle(painting.color) });
      });
      if (drawn) {
        sink.paint(drawn, { type: 'color', rgba: rgbaOfColor(painting.color) });
      }
      return;
    }
    const bent = clip && bentPaint(painting, transform);
    if (bent) {
      const drawn = cover.draw(box, transform, (ctx) => {
        ctx.beginPath();
        clip(ctx);
        ctx.fillStyle = '#000000';
        ctx.fill('evenodd');
      });
      if (drawn) sink.paint(drawn, bent);
      return;
    }
    const drawn = cover.draw(box, transform, (ctx) => {
      clipTo(ctx, clip);
      paintBrush(ctx, painting);
    });
    if (drawn) sink.picture(drawn);
    return;
  }
  const { fill, stroke } = mark;
  // An outline inside over a fill shares the fill's edge. Laid on one
  // after the other, each a part of the edge's pixels, the fill would
  // show past the outline there (and the edge grow more opaque than
  // the shape covers). So the two are drawn as one: the fill, the
  // outline's band whole past the edge over it, and then what is past
  // the edge taken away, as the shape covers each pixel.
  if (stroke?.align === 'inside' && fill.type !== 'none') {
    sink.group(1, 'source-over', () => {
      fillMark(sink, cover, mark, transform, clip);
      strokeMark(sink, cover, mark, stroke, transform, clip, true);
      const box = strokeBox(mark, stroke, transform);
      const outside = cover.draw(box, transform, (ctx) => {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
        ctx.restore();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath();
        mark.trace(ctx);
        ctx.fill(mark.fillRule ?? 'nonzero');
      });
      if (outside) sink.erase(outside);
    });
    return;
  }
  fillMark(sink, cover, mark, transform, clip);
  if (stroke) strokeMark(sink, cover, mark, stroke, transform, clip);
}

/** The part of the picture a mark's outline may reach, in pixels. */
function strokeBox(mark: VectorMark, stroke: VectorStroke, transform: Affine) {
  return boxAround(
    tracedPoints(mark.trace),
    transform,
    strokeReach(stroke) * affineStretch(transform) + 2,
  );
}

/** A mark's fill: its coverage and paint. */
function fillMark(
  sink: DrawSink,
  cover: CoverCanvas,
  mark: VectorMark,
  transform: Affine,
  clip: ((to: VectorTracer) => void) | undefined,
) {
  const rule = mark.fillRule ?? 'nonzero';
  const points = tracedPoints(mark.trace);
  const { fill } = mark;
  if (fill.type !== 'none') {
    const paint = fillPaint(fill, transform);
    const drawn = paint
      ? cover.draw(boxAround(points, transform, 2), transform, (ctx) => {
          clipTo(ctx, clip);
          ctx.beginPath();
          mark.trace(ctx);
          ctx.fillStyle = coverStyle(
            paint,
            fill.type === 'color' ? fill.color : undefined,
          );
          ctx.fill(rule);
        })
      : null;
    if (paint && drawn) sink.paint(drawn, paint);
  }
}

/** A mark's outline: its coverage (`strokeCover`, `unclipped` as it says) and paint. */
function strokeMark(
  sink: DrawSink,
  cover: CoverCanvas,
  mark: VectorMark,
  stroke: VectorStroke,
  transform: Affine,
  clip: ((to: VectorTracer) => void) | undefined,
  unclipped = false,
) {
  const paint = stroke.gradient
    ? gradientPaint(stroke.gradient, transform)
    : ({ type: 'color', rgba: rgbaOfColor(stroke.color) } as const);
  if (!paint) return;
  const style = stroke.gradient ? '#000000' : opaqueStyle(stroke.color);
  const rule = mark.fillRule ?? 'nonzero';
  const drawn = cover.draw(
    strokeBox(mark, stroke, transform),
    transform,
    (ctx) => strokeCover(ctx, stroke, mark.trace, rule, style, clip, unclipped),
  );
  if (drawn) sink.paint(drawn, paint);
}

/** The 3D faces `marks` begin with (`VectorMark.face`), as a sink takes them together. */
function facesOf(marks: readonly VectorMark[]): Face[] {
  const faces: Face[] = [];
  for (const { face, fill, stroke } of marks) {
    if (!face || fill.type !== 'color') break;
    faces.push({ loops: face, color: fill.color, hair: stroke?.width ?? 0 });
  }
  return faces;
}

/**
 * A layer's marks (in pixels of its place, drawn through `transform`) to
 * `sink`, bottom first, as `paintMarks` paints them: a 3D object's faces
 * together where the sink takes them so, a run of one appearance entry's
 * marks laid on as one, at its opacity and blend, moved.
 */
export function drawMarks(
  sink: DrawSink,
  cover: CoverCanvas,
  marks: readonly VectorMark[],
  transform: Affine,
) {
  const faces = facesOf(marks);
  const together = faces.length > 0 && sink.faces(faces, transform);
  const rest = together ? marks.slice(faces.length) : marks;
  for (const run of markRuns(rest)) {
    const { mix } = run;
    if (!mix) {
      for (const mark of run.marks) drawMark(sink, cover, mark, transform);
      continue;
    }
    const moved =
      mix.dx || mix.dy
        ? multiplyAffine(transform, translateAffine(mix.dx, mix.dy))
        : transform;
    sink.group(mix.opacity, mix.blend, () => {
      for (const mark of run.marks) drawMark(sink, cover, mark, moved);
    });
  }
}
