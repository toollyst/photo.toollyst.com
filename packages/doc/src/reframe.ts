import {
  type Area,
  type AreaShape,
  editRequest,
  type FieldPin,
  fitAspect,
  getLayerSpec,
  type Line,
  type LivePaintMark,
  layerSchema,
  mapPath,
  materialize,
  type PathData,
  type PathXY,
  type Placement,
  type PropSpec,
  parseAspect,
  pixelRect,
  type Rect,
  type Size,
  type Stroke,
  scaleAppearance,
  scaleEffects,
  stableStringify,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from './document';
import { type Edit, settle } from './edit';
import { isStepOn, zoneSpans } from './read';

/**
 * The canvas changing size around what is on it (Canvas size, a new
 * artboard, later an AI expand): the picture the layers drew on (`from`,
 * in pixels) lands with its top left at `at` (pixels) on a picture of
 * `to`. Layers keep their places and sizes in pixels.
 */
export type Reframe = {
  from: Size;
  to: Size;
  at: { x: number; y: number };
  /**
   * Text in a fixed spot (a corner, the foot) stays in that spot of the new
   * picture, as a crop keeps a caption at its foot; else it stays where it
   * was, placed, as the canvas grows round it.
   */
  anchored?: 'follow';
};

const round = (n: number) => Math.round(n * 1e6) / 1e6;

const CROP_TOOL = 'layer:crop';
const shortSide = (size: Size) => Math.min(size.width, size.height);
const longSide = (size: Size) => Math.max(size.width, size.height);

/** A point in 0–1 units of the old picture, in 0–1 units of the new. */
function point(how: Reframe, x: number, y: number): { x: number; y: number } {
  return {
    x: round((x * how.from.width + how.at.x) / how.to.width),
    y: round((y * how.from.height + how.at.y) / how.to.height),
  };
}

/** A box in 0–1 units of the old picture, in 0–1 units of the new, with whatever else it holds. */
function box<B extends Rect>(how: Reframe, value: B): B {
  const { x, y } = point(how, value.x, value.y);
  return {
    ...value,
    x,
    y,
    width: round((value.width * how.from.width) / how.to.width),
    height: round((value.height * how.from.height) / how.to.height),
  };
}

/**
 * A transform of the whole picture after the canvas changes size: the
 * same move in pixels, so what it draws stays where it was. Its size in
 * 0–1 units stays (the picture it maps grew as the canvas did); an
 * untouched one stays the whole frame.
 */
function frameBox(how: Reframe, value: Placement): Placement {
  const shift = (
    old: number,
    size: number,
    from: number,
    to: number,
    at: number,
  ) => round((old * from) / to + (at / to) * (1 - size));
  return {
    ...value,
    x: shift(value.x, value.width, how.from.width, how.to.width, how.at.x),
    y: shift(value.y, value.height, how.from.height, how.to.height, how.at.y),
  };
}

/** How much a length given as a share of `side` grows (or shrinks) as a number. */
function lengthScale(how: Reframe, side: 'short' | 'long' | 'width') {
  const measure =
    side === 'short' ? shortSide : side === 'long' ? longSide : null;
  return measure
    ? measure(how.from) / measure(how.to)
    : how.from.width / how.to.width;
}

/**
 * A prop's value after the canvas changes size around it: places and
 * sizes in units of the picture (boxes, frames, points, strokes, vector
 * masks, lengths in % of a side) keep their pixels. Anything else (colors,
 * a path in its own box) stays.
 */
export function reframeValue(
  spec: PropSpec,
  value: unknown,
  how: Reframe,
): unknown {
  switch (spec.type) {
    case 'number':
      return spec.of && typeof value === 'number'
        ? round(value * lengthScale(how, spec.of))
        : value;
    case 'rect':
      return box(how, value as Rect);
    case 'transform':
      return spec.frame
        ? frameBox(how, value as Placement)
        : box(how, value as Rect);
    case 'line': {
      const line = value as Line;
      const start = point(how, line.x1, line.y1);
      const end = point(how, line.x2, line.y2);
      return { x1: start.x, y1: start.y, x2: end.x, y2: end.y };
    }
    case 'strokes':
      return spec.inBox ? value : reframeStrokes(value as Stroke[], how);
    case 'area':
      return value ? reframeArea(value as Area, how) : value;
    case 'appearance':
      // Widths and moves in % of the shorter side; a text's are of its size.
      return spec.of
        ? scaleAppearance(value, lengthScale(how, spec.of))
        : value;
    case 'effects':
      // Live effects' lengths are % of the shorter side.
      return scaleEffects(value, lengthScale(how, 'short'));
    case 'path':
      return spec.whole
        ? mapPath(value as PathData, (p: PathXY) => point(how, p.x, p.y))
        : value;
    case 'paints': {
      // Points in the layer's box; an edge's width in % of the shorter side.
      if (!spec.edges) return value;
      const scale = lengthScale(how, 'short');
      return (value as LivePaintMark[]).map((mark) =>
        mark.width === undefined
          ? mark
          : { ...mark, width: round(mark.width * scale) },
      );
    }
    case 'placements':
      return (value as Placement[]).map((each) => box(how, each));
    case 'pins':
      return (value as FieldPin[]).map((pin) => ({
        ...pin,
        ...point(how, pin.x, pin.y),
      }));
    case 'landmarks': {
      // x, y pairs in 0–1 of the picture, as a model found them.
      const points = value as number[];
      const moved: number[] = [];
      for (let i = 0; i + 1 < points.length; i += 2) {
        const p = point(how, points[i], points[i + 1]);
        moved.push(p.x, p.y);
      }
      return moved;
    }
    default:
      return value;
  }
}

/**
 * A step after the canvas changes size around it: every prop of its
 * layers the form shows (hidden ones are not in use), as `reframeValue`
 * says, written through the step's form where a field binds it. Text in a
 * fixed spot of the old canvas (a corner) becomes text placed where it
 * was, when it can be measured, so it stays rather than going to the new
 * canvas's corner.
 */
export function reframeStep(step: Step, how: Reframe): Step {
  const tool = getTool(step.toolId);
  if (!tool) return step;
  let request: Step = step;
  const set = (path: string, value: unknown) => {
    request = { ...request, ...editRequest(tool, request, path, value) };
  };
  for (const layer of materialize(tool, step)) {
    const spec = getLayerSpec(layer.kind);
    if (!spec) continue;
    const props = { ...layer.props };
    const handles = spec.handles;
    const anchor = handles?.type === 'transform' ? handles.anchor : undefined;
    if (handles?.type === 'transform' && anchor && !how.anchored) {
      const fixed = props[anchor.prop] !== anchor.free;
      const where = fixed ? anchor.box(props, how.from) : null;
      if (where) {
        props[anchor.prop] = anchor.free;
        props[handles.prop] = where;
        set(`${layer.id}.${anchor.prop}`, anchor.free);
        set(`${layer.id}.${handles.prop}`, where);
      }
    }
    for (const [key, prop] of Object.entries(layerSchema(spec))) {
      if (prop.visible && !prop.visible(props)) continue;
      const next = reframeValue(prop, props[key], how);
      if (stableStringify(next) !== stableStringify(props[key])) {
        set(`${layer.id}.${key}`, next);
      }
    }
  }
  return request;
}

/** Brush strokes (0–1 points, sizes in % of the shorter side) on their pixels. */
function reframeStrokes(strokes: Stroke[], how: Reframe): Stroke[] {
  const scale = lengthScale(how, 'short');
  return strokes.map((stroke) => {
    const points: number[] = [];
    for (let i = 0; i + 1 < stroke.points.length; i += 2) {
      const moved = point(how, stroke.points[i], stroke.points[i + 1]);
      points.push(moved.x, moved.y);
    }
    return {
      ...stroke,
      size: round(stroke.size * scale),
      points,
      ...(stroke.from
        ? { from: point(how, stroke.from.x, stroke.from.y) }
        : {}),
    };
  });
}

/** A selection's shape after the canvas changes size around it, on its pixels. */
function reframeShape(shape: AreaShape, how: Reframe): AreaShape {
  switch (shape.kind) {
    case 'rect':
    case 'ellipse':
      return { ...shape, rect: box(how, shape.rect) };
    case 'lasso':
      return {
        ...shape,
        path: mapPath(shape.path, (p: PathXY) => point(how, p.x, p.y)),
      };
    case 'radial':
      return { ...shape, rect: box(how, shape.rect) };
    case 'paint':
    case 'quick':
      return { ...shape, strokes: reframeStrokes(shape.strokes, how) };
    case 'object':
      return {
        ...shape,
        rect: box(how, shape.rect),
        ...(shape.strokes
          ? { strokes: reframeStrokes(shape.strokes, how) }
          : {}),
      };
    case 'linear': {
      const a = point(how, shape.line.x1, shape.line.y1);
      const b = point(how, shape.line.x2, shape.line.y2);
      return { ...shape, line: { x1: a.x, y1: a.y, x2: b.x, y2: b.y } };
    }
    case 'color':
      return { ...shape, ...point(how, shape.x, shape.y) };
    case 'area':
      return { ...shape, area: reframeArea(shape.area, how) };
    case 'calc':
      return {
        ...shape,
        source: reframeArea(shape.source, how),
        onto: reframeArea(shape.onto, how),
      };
    default:
      return shape;
  }
}

/**
 * The selected area after the canvas changes size around it: its shapes
 * and soft edge keep their pixels (a subject or a layer's shape follows
 * what it is of).
 */
export function reframeArea(area: Area, how: Reframe): Area {
  return {
    ...area,
    parts: area.parts.map((part) => ({
      ...part,
      shape: reframeShape(part.shape, how),
    })),
    feather: round(area.feather * lengthScale(how, 'short')),
  };
}

/** Same size, top left kept: nothing moves. */
const unchanged = ({ from, to, at }: Reframe) =>
  from.width === to.width &&
  from.height === to.height &&
  at.x === 0 &&
  at.y === 0;

/**
 * The photo's steps after its canvas changes size around its layers: the
 * layers (`reframeStep`); canvas and export steps stay as they are.
 */
export function reframeSteps(photo: PhotoDocument, how: Reframe): Step[] {
  if (unchanged(how)) return photo.steps;
  const [start, end] = zoneSpans(photo).layer;
  return photo.steps.map((step, index) =>
    index >= start && index < end ? reframeStep(step, how) : step,
  );
}

/**
 * Where the picture the layers draw on is on the photo, in its pixels,
 * when crops alone change the canvas (`source` is the photo's size); null
 * when another canvas step does (a resize, a turn …).
 */
export function cropFrame(
  photo: PhotoDocument,
  source: Size,
): { x: number; y: number; width: number; height: number } | null {
  const tool = getTool(CROP_TOOL);
  if (!tool) return null;
  const [start, end] = zoneSpans(photo).canvas;
  let frame = { x: 0, y: 0, width: source.width, height: source.height };
  for (const step of photo.steps.slice(start, end)) {
    if (!isStepOn(photo, step)) continue;
    if (step.toolId !== CROP_TOOL) return null;
    const { area, aspect } = valuesOf(tool, step);
    const size = { width: frame.width, height: frame.height };
    const kept = pixelRect(
      fitAspect(area as Rect, parseAspect(aspect), size),
      size,
    );
    frame = {
      x: frame.x + kept.x,
      y: frame.y + kept.y,
      width: kept.width,
      height: kept.height,
    };
  }
  return frame;
}

/**
 * The layers of `after` kept on the photo's pixels when its crops differ
 * from `before`'s, as Photoshop's layers stay put when the canvas is
 * cropped: a crop added, changed, hidden or taken away does not move or
 * squeeze what is on it. Text in a fixed spot follows the frame. The
 * steps as they are when the crops are the same, or when another canvas
 * step is on.
 */
export function keepLayersOnCrop(
  before: PhotoDocument,
  after: PhotoDocument,
  source: Size,
): Step[] {
  const from = cropFrame(before, source);
  const to = cropFrame(after, source);
  if (!from || !to) return after.steps;
  return reframeSteps(after, {
    from: { width: from.width, height: from.height },
    to: { width: to.width, height: to.height },
    at: { x: from.x - to.x, y: from.y - to.y },
    anchored: 'follow',
  });
}

/**
 * The document an edit leaves (`settle`), its layers kept on the photo's
 * pixels when the edit changes the crops (`keepLayersOnCrop`; `source` is
 * the photo's size). An edit already `placed` stays as it is.
 */
export function settleOn(
  photo: PhotoDocument,
  edit: Edit<unknown>,
  source: Size,
): PhotoDocument {
  const settled = settle(photo, edit);
  return edit.placed
    ? settled
    : { ...settled, steps: keepLayersOnCrop(photo, settled, source) };
}
