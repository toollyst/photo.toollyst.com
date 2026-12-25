import {
  type Area,
  type AreaModify,
  type AreaShape,
  type EdgeStroke,
  editRequest,
  type FieldPin,
  type FreeformPoint,
  fitAspect,
  getLayerSpec,
  type Line,
  type LivePaintMark,
  layerSchema,
  mapPath,
  materialize,
  movesPicture,
  type PathData,
  type PathXY,
  type Placement,
  type PropSpec,
  parseAspect,
  pixelRect,
  type Rect,
  reframeMatrix,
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
import {
  BOARD_TOOL,
  groupChain,
  isStepOn,
  RAW_TOOL,
  stepZone,
  zoneSpans,
} from './read';
import { stepLayers } from './step-layers';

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
    case 'colorPoints': {
      if (!spec.whole) return value;
      const scale = lengthScale(how, 'short');
      return (value as FreeformPoint[]).map((each) => ({
        ...each,
        ...point(how, each.x, each.y),
        spread: round(each.spread * scale),
      }));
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
 * canvas's corner. A smart object's box keeps its pixels by `outer` (the
 * picture it is drawn into), the part it maps by `how` (what is on it).
 */
export function reframeStep(
  step: Step,
  how: Reframe,
  outer: Reframe = how,
): Step {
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
    const schema = layerSchema(spec);
    // A smart object's transform and the part of it it maps both keep
    // their pixels; untouched, the whole picture grows with the canvas.
    const kept = new Set<string>();
    for (const [key, prop] of Object.entries(schema)) {
      if (prop.type !== 'transform' || !prop.frame || !prop.source) continue;
      kept.add(key).add(prop.source);
      const placement = props[key] as Placement;
      const source = props[prop.source] as Rect;
      if (!movesPicture(placement, source)) continue;
      set(`${layer.id}.${key}`, box(outer, placement));
      set(`${layer.id}.${prop.source}`, box(how, source));
    }
    for (const [key, prop] of Object.entries(schema)) {
      if (kept.has(key)) continue;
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
function reframeStrokes<Each extends Pick<Stroke, 'size' | 'points' | 'from'>>(
  strokes: Each[],
  how: Reframe,
): Each[] {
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

/** Pixels that are whole ones but for how numbers are kept. */
const tidy = (pixels: number) => {
  const whole = Math.round(pixels);
  return Math.abs(pixels - whole) < 1e-6 ? whole : pixels;
};

/**
 * A selection's box on its pixels, not rounded: its edges are pixels' own,
 * and a share cut short falls between them. One on whole pixels stays on
 * them: the crop gone, it is the very numbers it was.
 */
const pixelBox = ({ from, to, at }: Reframe, value: Rect): Rect => ({
  x: (tidy(value.x * from.width) + at.x) / to.width,
  y: (tidy(value.y * from.height) + at.y) / to.height,
  width: tidy(value.width * from.width) / to.width,
  height: tidy(value.height * from.height) / to.height,
});

/**
 * Where a selection was pressed, on its pixel: as closely as it is kept, so
 * the crop gone it is the very pixel it was.
 */
const pressed = (
  { from, to, at }: Reframe,
  { x, y }: { x: number; y: number },
) => {
  const close = (n: number) => Math.round(n * 1e9) / 1e9;
  return {
    x: close((x * from.width + at.x) / to.width),
    y: close((y * from.height + at.y) / to.height),
  };
};

/** A selection's shape after the canvas changes size around it, on its pixels. */
function reframeShape(shape: AreaShape, how: Reframe): AreaShape {
  switch (shape.kind) {
    case 'rect':
    case 'ellipse':
      return { ...shape, rect: pixelBox(how, shape.rect) };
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
    case 'people':
      return shape.box ? { ...shape, box: pixelBox(how, shape.box) } : shape;
    case 'object':
      if (shape.at) {
        return {
          ...shape,
          at: pressed(how, shape.at),
          rect: pixelBox(how, shape.rect),
        };
      }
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
      return { ...shape, ...pressed(how, shape) };
    case 'area':
      return { ...shape, area: reframeArea(shape.area, how) };
    case 'moved': {
      // The same move in the new picture's units: through the old, moved, back.
      const sx = how.from.width / how.to.width;
      const sy = how.from.height / how.to.height;
      const matrix = reframeMatrix(shape.matrix, [
        sx,
        0,
        0,
        sy,
        how.at.x / how.to.width,
        how.at.y / how.to.height,
      ]).map(round) as typeof shape.matrix;
      return { ...shape, area: reframeArea(shape.area, how), matrix };
    }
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
 * The selected area after the canvas changes size around it: its shapes,
 * soft edge and the boxes changes are made within keep their pixels (a subject or a layer's shape follows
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
    ...(area.modify
      ? { modify: area.modify.map((change) => reframeChange(change, how)) }
      : {}),
  };
}

/** Where the corner an edge was first refined from lies then; nothing once it is the picture's own. */
function cornerIn(how: Reframe, now = { x: 0, y: 0 }) {
  const { x, y } = pixelBox(how, { ...now, width: 0, height: 0 });
  return x || y ? { corner: { x, y } } : {};
}

/** A change of a selection after the canvas changes size round it: its lengths, strokes and box as many pixels as they were. */
function reframeChange(change: AreaModify, how: Reframe): AreaModify {
  const scale = lengthScale(how, 'short');
  const length = (share: number) => round(share * scale);
  const within = change.within ? { within: pixelBox(how, change.within) } : {};
  switch (change.kind) {
    case 'expand':
    case 'contract':
    case 'border':
    case 'smooth':
      return { ...change, amount: length(change.amount), ...within };
    case 'refine':
      return { ...change, radius: length(change.radius), ...within };
    case 'edge': {
      const { corner, ...edge } = change;
      return {
        ...edge,
        specks: length(edge.specks),
        even: length(edge.even),
        radius: length(edge.radius),
        move: length(edge.move),
        ...cornerIn(how, corner),
        ...(edge.strokes
          ? {
              strokes: reframeStrokes<EdgeStroke & { from?: undefined }>(
                edge.strokes,
                how,
              ),
            }
          : {}),
        ...within,
      };
    }
    default:
      return { ...change, ...within };
  }
}

/** Same size, top left kept: nothing moves. */
const unchanged = ({ from, to, at }: Reframe) =>
  from.width === to.width &&
  from.height === to.height &&
  at.x === 0 &&
  at.y === 0;

/**
 * How a smart object's own canvas (its `source`, and what is on it) moves
 * when the canvas changes size: by whole pixels into the new picture when
 * it would be left partly outside (a crop past the spot its label was laid
 * out in, which would leave it nothing to show), else not at all. Its box
 * stays: what it shows is the same. Null for a layer nothing transforms.
 */
function canvasMove(step: Step, how: Reframe): Reframe | null {
  const tool = getTool(step.toolId);
  if (!tool) return null;
  const { placement, source } = valuesOf(tool, step);
  const area = source as Rect | undefined;
  if (!area || !placement || !movesPicture(placement as Placement, area)) {
    return null;
  }
  const along = (
    start: number,
    size: number,
    from: number,
    to: number,
    at: number,
  ) => {
    const width = size * from;
    const was = start * from + at;
    if (width > to) return 0;
    return Math.round(Math.min(Math.max(was, 0), to - width) - was);
  };
  const x = along(area.x, area.width, how.from.width, how.to.width, how.at.x);
  const y = along(
    area.y,
    area.height,
    how.from.height,
    how.to.height,
    how.at.y,
  );
  return { ...how, at: { x: how.at.x + x, y: how.at.y + y } };
}

/**
 * The photo's steps after its canvas changes size around its layers: the
 * layers (`reframeStep`); canvas and export steps stay as they are. What
 * is on a smart object moves with its canvas (`canvasMove`).
 */
export function reframeSteps(photo: PhotoDocument, how: Reframe): Step[] {
  if (unchanged(how)) return photo.steps;
  const [start, end] = zoneSpans(photo).layer;
  const moves = new Map<string, Reframe>();
  for (const step of photo.steps.slice(start, end)) {
    if (step.toolId !== BOARD_TOOL || !step.groupId) continue;
    const move = canvasMove(step, how);
    if (move) moves.set(step.groupId, move);
  }
  return photo.steps.map((step, index) => {
    if (index < start || index >= end) return step;
    // The outermost smart object it is on, or is.
    const chain = groupChain(photo.groups, step.groupId);
    for (let i = chain.length - 1; i >= 0; i--) {
      const move = moves.get(chain[i]);
      if (!move) continue;
      const own = step.toolId === BOARD_TOOL && step.groupId === chain[i];
      return reframeStep(step, move, own ? how : move);
    }
    return reframeStep(step, how);
  });
}

/**
 * Whether a step only makes the whole picture larger or smaller, so a
 * share of it is the same share after: an upscale, or a resize that
 * neither cuts nor pads.
 */
const onlyScales = (step: Step) =>
  step.toolId === 'layer:upscale' ||
  (step.toolId === 'layer:resize' &&
    (stepLayers(step) ?? []).every(
      ({ props }) => props.mode !== 'exact' || props.fill === 'stretch',
    ));

/**
 * Where the picture the layers draw on is on the photo, in its pixels,
 * when crops alone change the canvas (`source` is the photo's size), or
 * crops and then sizes (`onlyScales`: what is on it keeps its share of
 * the crop's picture); null when another canvas step does (a turn, a
 * border, a crop after a size …).
 */
export function cropFrame(
  photo: PhotoDocument,
  source: Size,
): { x: number; y: number; width: number; height: number } | null {
  const tool = getTool(CROP_TOOL);
  if (!tool) return null;
  const [start, end] = zoneSpans(photo).canvas;
  let frame = { x: 0, y: 0, width: source.width, height: source.height };
  let sized = false;
  for (const step of photo.steps.slice(start, end)) {
    // Camera RAW and the photo's lens leave its size and its corners.
    if (!isStepOn(photo, step) || step.toolId === RAW_TOOL) continue;
    if (step.photoSide) continue;
    if (onlyScales(step)) {
      sized = true;
      continue;
    }
    if (sized || step.toolId !== CROP_TOOL) return null;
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
 * Whether a layer of the photo has a place on the picture (a box, a
 * stroke, a mask), so it would be somewhere else on it were the picture
 * cut or padded under it: one `reframeStep` would move.
 */
export const hasPlacedLayers = (photo: Pick<PhotoDocument, 'steps'>): boolean =>
  photo.steps.some(
    (step) =>
      stepZone(step) === 'layer' && reframeStep(step, SOME_REFRAME) !== step,
  );

/** The canvas a little smaller on each side, to see what would move. */
const SOME_REFRAME: Reframe = {
  from: { width: 1000, height: 1000 },
  to: { width: 800, height: 900 },
  at: { x: -70, y: -30 },
  anchored: 'follow',
};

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
  const how = cropReframe(before, after, source);
  return how ? reframeSteps(after, how) : after.steps;
}

/** How the canvas moves when only crops change it; null when they are the same, or another canvas step is on. */
function cropReframe(
  before: PhotoDocument,
  after: PhotoDocument,
  source: Size,
): Reframe | null {
  const from = cropFrame(before, source);
  const to = cropFrame(after, source);
  if (!from || !to) return null;
  const how: Reframe = {
    from: { width: from.width, height: from.height },
    to: { width: to.width, height: to.height },
    at: { x: from.x - to.x, y: from.y - to.y },
    anchored: 'follow',
  };
  return unchanged(how) ? null : how;
}

/**
 * The document an edit leaves (`settle`), its layers and its selection
 * kept on the photo's pixels when the edit changes the crops
 * (`keepLayersOnCrop`; `source` is the photo's size). A selection the edit
 * sets is where it says; an edit already `placed` stays as it is.
 */
export function settleOn(
  photo: PhotoDocument,
  edit: Edit<unknown>,
  source: Size,
): PhotoDocument {
  const settled = settle(photo, edit);
  const how = edit.placed ? null : cropReframe(photo, settled, source);
  if (!how) return settled;
  const { area } = settled;
  return {
    ...settled,
    steps: reframeSteps(settled, how),
    ...(area && edit.area === undefined
      ? { area: reframeArea(area, how) }
      : {}),
  };
}
