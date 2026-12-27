import {
  type Affine,
  type Area,
  type AreaShape,
  applyAffine,
  type EdgeStroke,
  editRequest,
  getLayerSpec,
  invertAffine,
  isAreaKept,
  type LayerData,
  type Line,
  layerIs,
  mapArea,
  mapPath,
  type PathData,
  type PathXY,
  type Placement,
  placementAffine,
  type Rect,
  type Size,
  type Stroke,
  shapePath,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { drawnAs } from './area-drawn';
import type { Step } from './document';
import { mapAsked } from './found-shape';
import { moveLeaningMask } from './leaning-mask';
import { maskPixels } from './mask-pixels';
import { stepLayers } from './step-layers';

/*
 * Photoshop's linked masks: a mask drawn over the whole picture (a frame,
 * a gradient's points, brush strokes, a vector mask) goes with its layer
 * when the layer is moved, scaled, turned, mirrored or slanted, so it
 * still shows the same part of what the layer draws; so do kept pixels,
 * and the shapes of a live area. A mask of what is in the picture (the
 * subject, a color, a clip) is of the picture, and stays.
 */

/** A map of 0–1 points of the picture. */
type PointMap = (x: number, y: number) => [number, number];

const SQUARE: Size = { width: 1, height: 1 };
const round = (n: number) => Math.round(n * 1e6) / 1e6;

/**
 * The map of the picture taking what a box drew in `from` to where it
 * draws in `to`, in 0–1 units of a frame of `frame` pixels (its shape
 * matters only when the box turns or slants). Null when a box is flat.
 */
export function boxMove(
  from: Placement,
  to: Placement,
  frame: Size = SQUARE,
): PointMap | null {
  const back = invertAffine(placementAffine(from, frame));
  if (!back) return null;
  const forth = placementAffine(to, frame);
  return (x, y) => {
    const [u, v] = applyAffine(back, x * frame.width, y * frame.height);
    const [px, py] = applyAffine(forth, u, v);
    return [round(px / frame.width), round(py / frame.height)];
  };
}

/** How much lengths grow under the map: the root of its area's change. */
function lengthScale(map: PointMap) {
  const [ox, oy] = map(0, 0);
  const [ax, ay] = map(1, 0);
  const [bx, by] = map(0, 1);
  return Math.sqrt(Math.abs((ax - ox) * (by - oy) - (ay - oy) * (bx - ox)));
}

/** Whether the map keeps a rect a rect: no turn but quarter turns, no slant. */
function keepsRects(map: PointMap) {
  const [ox, oy] = map(0, 0);
  const [ax, ay] = map(1, 0);
  const [bx, by] = map(0, 1);
  const tiny = 1e-6;
  return (
    (Math.abs(ay - oy) < tiny && Math.abs(bx - ox) < tiny) ||
    (Math.abs(ax - ox) < tiny && Math.abs(by - oy) < tiny)
  );
}

function mapRect(rect: Rect, map: PointMap): Rect {
  const [x1, y1] = map(rect.x, rect.y);
  const [x2, y2] = map(rect.x + rect.width, rect.y + rect.height);
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    width: round(Math.abs(x2 - x1)),
    height: round(Math.abs(y2 - y1)),
  };
}

/** The map as canvas a b c d e f, in 0–1 units: read far apart, as what it says is rounded. */
const affineOf = (map: PointMap): Affine => {
  const far = 10_000;
  const [ox, oy] = map(0, 0);
  const [ax, ay] = map(far, 0);
  const [bx, by] = map(0, far);
  const by1 = (n: number) => n / far;
  return [by1(ax - ox), by1(ay - oy), by1(bx - ox), by1(by - oy), ox, oy];
};

const mapXY = (map: PointMap) => (p: PathXY) => {
  const [x, y] = map(p.x, p.y);
  return { x, y };
};

/** A frame's rectangle or ellipse as a path in 0–1 units of the picture. */
function framePath(
  kind: 'rect' | 'ellipse',
  rect: Rect,
  frame: Size,
): PathData {
  const outline = shapePath(
    { shape: kind, points: 5, depth: 50, radius: 0 },
    { width: rect.width * frame.width, height: rect.height * frame.height },
  );
  return mapPath(outline, ({ x, y }) => ({
    x: rect.x + x * rect.width,
    y: rect.y + y * rect.height,
  }));
}

function mapStrokes(strokes: Stroke[], map: PointMap): Stroke[] {
  const grow = lengthScale(map);
  return strokes.map((stroke) => {
    const points: number[] = [];
    for (let i = 0; i + 1 < stroke.points.length; i += 2) {
      points.push(...map(stroke.points[i], stroke.points[i + 1]));
    }
    return {
      ...stroke,
      size: round(stroke.size * grow),
      points,
      ...(stroke.from ? { from: mapXY(map)(stroke.from) } : {}),
    };
  });
}

const areaOf = (shape: AreaShape): Area => ({
  parts: [{ op: 'add', shape }],
  feather: 0,
  invert: false,
});

/** Whether kept pixels are of the photo under the layer, wherever they went since. */
function isOfPhoto(shape: AreaShape): boolean {
  if (shape.kind === 'pixels') return shape.stays === true;
  return (
    shape.kind === 'moved' &&
    shape.area.parts.some((part) => isOfPhoto(part.shape))
  );
}

/** How a mask goes with its layer: the map, and whether what is of the photo under it goes too. */
type Going = { by: Affine; map: PointMap; all: boolean };

/** Kept pixels with what was looked for moved by the map too. */
const askedAt = (shape: AreaShape, { by, map }: Going): AreaShape =>
  shape.kind === 'pixels' && shape.found
    ? {
        ...shape,
        found: mapAsked(shape.found, by, (each) => mapStrokes(each, map)),
      }
    : shape;

/** One shape of a mask moved with its layer; null when it stays where it is. */
function movedShape(shape: AreaShape, going: Going): AreaShape | null {
  const { by, map, all } = going;
  switch (shape.kind) {
    case 'paint':
      return { ...shape, strokes: mapStrokes(shape.strokes, map) };
    case 'linear': {
      const [x1, y1] = map(shape.line.x1, shape.line.y1);
      const [x2, y2] = map(shape.line.x2, shape.line.y2);
      return { ...shape, line: { x1, y1, x2, y2 } };
    }
    case 'radial':
      if (keepsRects(map)) return { ...shape, rect: mapRect(shape.rect, map) };
      break;
    case 'area': {
      const area = movedArea(shape.area, going);
      if (!area) return null;
      // Some of it went and some stayed: what was drawn of it is of neither.
      return goesWhole(shape.area, all)
        ? drawnAs(shape, area, (drawn) => movedShape(drawn, going) ?? drawn)
        : { ...shape, area };
    }
    case 'moved':
    case 'pixels':
      if (!all && isOfPhoto(shape)) return null;
  }
  const alone = areaOf(
    shape.kind === 'moved'
      ? {
          ...shape,
          area: {
            ...shape.area,
            parts: shape.area.parts.map((part) => ({
              ...part,
              shape: askedAt(part.shape, going),
            })),
          },
        }
      : askedAt(shape, going),
  );
  return isAreaKept(alone)
    ? (mapArea(alone, by)?.parts[0].shape ?? null)
    : null;
}

/** Whether every shape of an area goes with the layer. */
const goesWhole = (area: Area, all: boolean): boolean =>
  area.parts.every(({ shape }) =>
    shape.kind === 'area'
      ? goesWhole(shape.area, all)
      : (all || !isOfPhoto(shape)) && isAreaKept(areaOf(shape)),
  );

/**
 * A mask's area moved with its layer, part by part, so it is the same list
 * of parts after: what in it looks at nothing on the picture goes (what was
 * erased of the layer, its box); what is of the photo under it stays, and
 * what is found in the picture is found there again. What was painted on
 * its edge goes where all of it does. Null when nothing goes.
 */
function movedArea(area: Area, going: Going): Area | null {
  let any = false;
  const parts = area.parts.map((part) => {
    const shape = movedShape(part.shape, going);
    if (!shape) return part;
    any = true;
    return { ...part, shape };
  });
  if (!any) return null;
  const strokes = area.modify?.some(
    (change) => change.kind === 'edge' && change.strokes?.length,
  );
  return {
    ...area,
    parts,
    ...(strokes && goesWhole(area, going.all)
      ? {
          modify: area.modify?.map((change) =>
            change.kind === 'edge' && change.strokes
              ? { ...change, strokes: edgeStrokes(change.strokes, going.map) }
              : change,
          ),
        }
      : {}),
  };
}

/** Strokes painted on an edge, moved. */
const edgeStrokes = (strokes: EdgeStroke[], map: PointMap): EdgeStroke[] =>
  strokes.map(({ brush, size, points }) => {
    const [{ size: wide, points: at }] = mapStrokes(
      [{ erase: false, size, points }],
      map,
    );
    return { brush, size: wide, points: at };
  });

/**
 * The mask props of one layer (`props`, all of them) moved by `map`, as
 * changes by prop name: none when its mask is not drawn over the whole
 * picture. A frame turned or slanted becomes a vector mask of its shape.
 */
export function movedMask(
  props: Record<string, unknown>,
  map: PointMap,
  frame: Size = SQUARE,
  /** What is of the photo under it goes too: it is of a thing that moves, whose picture the mask is on. */
  all = false,
): [prop: string, value: unknown][] {
  switch (props.mask) {
    case 'rect':
    case 'ellipse': {
      const rect = props.maskArea as Rect;
      if (keepsRects(map)) return [['maskArea', mapRect(rect, map)]];
      const path = framePath(props.mask, rect, frame);
      return [
        ['mask', 'path'],
        ['maskPath', mapPath(path, mapXY(map))],
      ];
    }
    case 'linear': {
      const line = props.maskLine as Line;
      const [x1, y1] = map(line.x1, line.y1);
      const [x2, y2] = map(line.x2, line.y2);
      return [['maskLine', { x1, y1, x2, y2 }]];
    }
    case 'brush':
      return [['maskStrokes', mapStrokes(props.maskStrokes as Stroke[], map)]];
    case 'path':
      return [['maskPath', mapPath(props.maskPath as PathData, mapXY(map))]];
    case 'area': {
      // A frame that leans with the photo is still the layer's own.
      const area = props.maskSelection as Area | null;
      const by = affineOf(map);
      const moved =
        area &&
        (moveLeaningMask(area, by) ?? movedArea(area, { by, map, all }));
      return moved ? [['maskSelection', moved]] : [];
    }
    case 'pixels': {
      const moved = movedArea(areaOf(maskPixels(props)), {
        by: affineOf(map),
        map,
        all,
      });
      return moved
        ? [
            ['mask', 'area'],
            ['maskSelection', moved],
          ]
        : [];
    }
    default:
      return [];
  }
}

/** The props that hold places on the picture a layer works on by hand: its strokes, its pins, its planes and where they went. */
const PLACES = ['strokes', 'samplingStrokes', 'pins', 'planes', 'warped'];

/**
 * What a retouching layer keeps of places on the picture besides its mask,
 * moved by `map`: its strokes and what they copy from, and how far a patch
 * brings its picture from. None for any other layer.
 */
function movedRetouch(
  { kind, props }: Pick<LayerData, 'kind' | 'props'>,
  map: PointMap,
  { width, height }: Size,
): [prop: string, value: unknown][] {
  if (!layerIs(kind, 'retouch') && !layerIs(kind, 'moves')) return [];
  const moved: [string, unknown][] = PLACES.flatMap((key) => {
    const strokes = props[key] as Stroke[] | undefined;
    return strokes?.length ? [[key, mapStrokes(strokes, map)]] : [];
  });
  if (kind !== 'patch') return moved;
  // In % of the shorter side, along the picture as it lies.
  const short = Math.min(width, height);
  const [x, y] = [props.byX, props.byY].map((n) => (Number(n) * short) / 100);
  const [ox, oy] = map(0, 0);
  const [tx, ty] = map(x / width, y / height);
  return [
    ...moved,
    ['byX', round((100 * (tx - ox) * width) / short)],
    ['byY', round((100 * (ty - oy) * height) / short)],
  ];
}

/**
 * `step` with each of its layers' masks over the whole picture moved by
 * `map` (`layerIds` only, when given), and what it retouches there: a layer
 * or a whole layer of items moved as one. The step as it is when none has
 * such a mask.
 */
export function withMovedMasks(
  step: Step,
  map: PointMap,
  frame: Size = SQUARE,
  layerIds?: ReadonlySet<string>,
  all = false,
): Step {
  const tool = getTool(step.toolId);
  if (!tool) return step;
  let next = step;
  for (const layer of stepLayers(step) ?? []) {
    if (layerIds && !layerIds.has(layer.id)) continue;
    if (!getLayerSpec(layer.kind)) continue;
    for (const [prop, value] of [
      ...movedMask(layer.props, map, frame, all),
      ...movedRetouch(layer, map, frame),
    ]) {
      next = {
        ...next,
        ...editRequest(tool, next, `${layer.id}.${prop}`, value),
      };
    }
  }
  return next;
}

/**
 * The box at `path` (a layer's transform, as `placedBox` names it) set to
 * `to`, its layer's whole-picture mask going with it from where the box
 * was, `from` (none moves when null).
 */
export function placeBox(
  step: Step,
  path: string,
  from: Placement | null,
  to: Placement,
  frame: Size = SQUARE,
): Step {
  const tool = getTool(step.toolId);
  if (!tool) return step;
  const placed = { ...step, ...editRequest(tool, step, path, to) };
  const map = from && boxMove(from, to, frame);
  const [layerId] = path.split('.');
  return map ? withMovedMasks(placed, map, frame, new Set([layerId])) : placed;
}
