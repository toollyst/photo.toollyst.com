import {
  type Affine,
  type Area,
  type AreaShape,
  applyAffine,
  applyHomography,
  changeLooks,
  type EdgeStroke,
  editRequest,
  getLayerSpec,
  invertAffine,
  invertHomography,
  isAreaKept,
  isDistorted,
  isOfPhoto,
  isOwnArea,
  type LayerData,
  type Line,
  layerIs,
  mapArea,
  mapPath,
  nearestPlace,
  type PathData,
  type PathXY,
  type Placement,
  pictureMap,
  placementAffine,
  type Rect,
  type Size,
  type Stroke,
  sameData,
  shapePath,
  squareToQuad,
  warpPoint,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { drawnAs } from '../area/area-drawn';
import { mapAsked } from '../area/found-shape';
import type { Step } from '../document';
import { stepLayers } from '../step-layers';
import { moveLeaningMask } from './leaning-mask';
import { maskPixels } from './mask-pixels';

/*
 * Photoshop's linked masks: a mask drawn over the whole picture (a frame,
 * a gradient's points, brush strokes, a vector mask) goes with its layer
 * when the layer is moved, scaled, turned, mirrored or slanted, so it
 * still shows the same part of what the layer draws; so do kept pixels,
 * and the shapes of a live area. A mask of what is in the picture (the
 * subject, a color, a clip) is of the picture, and stays.
 */

/**
 * A map of 0–1 points of the picture. One that bends it isn't the same
 * everywhere: `middle` is the place that tells how what is one shape goes.
 */
export type PointMap = ((x: number, y: number) => [number, number]) & {
  middle?: readonly [number, number];
};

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

const WHOLE_PART: Rect = { x: 0, y: 0, width: 1, height: 1 };

/** How far apart the points a bend is told by are: a small part of the picture. */
const NEAR = 1e-3;

/** The map near a place, as canvas a b c d e f in 0–1 units. */
function affineNear(map: PointMap, [x, y]: readonly [number, number]): Affine {
  const [lx, ly] = map(x - NEAR, y);
  const [rx, ry] = map(x + NEAR, y);
  const [tx, ty] = map(x, y - NEAR);
  const [bx, by] = map(x, y + NEAR);
  const [ox, oy] = map(x, y);
  const [a, b] = [(rx - lx) / (2 * NEAR), (ry - ly) / (2 * NEAR)];
  const [c, d] = [(bx - tx) / (2 * NEAR), (by - ty) / (2 * NEAR)];
  return [a, b, c, d, ox - a * x - c * y, oy - b * x - d * y];
}

/** How much lengths grow under the map: the root of its area's change, near a place where it bends. */
function lengthScale(map: PointMap, at = map.middle) {
  if (map.middle && at) {
    const [a, b, c, d] = affineNear(map, at);
    return Math.sqrt(Math.abs(a * d - b * c));
  }
  const [ox, oy] = map(0, 0);
  const [ax, ay] = map(1, 0);
  const [bx, by] = map(0, 1);
  return Math.sqrt(Math.abs((ax - ox) * (by - oy) - (ay - oy) * (bx - ox)));
}

/**
 * Where a picture's point is and where it goes: what `from` draws at a point
 * of the picture, `to` draws at the other. Either may be in perspective or
 * bent by a mesh. A point off the picture goes as its nearest edge does.
 * `parts`: the parts of the picture that fill each, when not the same one.
 * Null when one of the boxes is flat.
 */
export function bentMove(
  from: Placement,
  to: Placement,
  frame: Size,
  [was, now]: readonly [Rect, Rect] = [WHOLE_PART, WHOLE_PART],
): PointMap | null {
  const back = invertAffine(placementAffine(from, frame));
  const quad = from.corners ? squareToQuad(from.corners) : null;
  const flat = quad ? invertHomography(quad) : null;
  if (!back || (from.corners && !flat)) return null;
  const { warp } = from;
  const go = pictureMap(to, frame);
  const forth = (s: number, t: number): [number, number] => {
    const [x, y] = go(s, t);
    return [x / frame.width, y / frame.height];
  };
  const on = (n: number) => Math.min(1, Math.max(0, n));
  // Past its edge a picture goes on as it was going there.
  const reach = (s: number, t: number): [number, number] => {
    const [cs, ct] = [on(s), on(t)];
    if (cs === s && ct === t) return forth(s, t);
    const [ox, oy] = forth(cs, ct);
    const hs = cs > 0.5 ? -NEAR : NEAR;
    const ht = ct > 0.5 ? -NEAR : NEAR;
    const [ax, ay] = forth(cs + hs, ct);
    const [bx, by] = forth(cs, ct + ht);
    const [ds, dt] = [(s - cs) / hs, (t - ct) / ht];
    return [
      ox + (ax - ox) * ds + (bx - ox) * dt,
      oy + (ay - oy) * ds + (by - oy) * dt,
    ];
  };
  const place = (u: number, v: number): [number, number] => {
    if (!warp) return [u, v];
    const { s, t } = nearestPlace(warp, u, v);
    // What is left between it and the point, in the mesh's own steps there.
    const [x, y] = warpPoint(warp, s, t);
    if (Math.hypot(x - u, y - v) < 1e-6) return [s, t];
    const hs = s > 0.5 ? -NEAR : NEAR;
    const ht = t > 0.5 ? -NEAR : NEAR;
    const [ax, ay] = warpPoint(warp, s + hs, t);
    const [bx, by] = warpPoint(warp, s, t + ht);
    const [a, b] = [(ax - x) / hs, (ay - y) / hs];
    const [c, d] = [(bx - x) / ht, (by - y) / ht];
    const det = a * d - b * c;
    if (Math.abs(det) < 1e-9) return [s, t];
    return [
      s + (d * (u - x) - c * (v - y)) / det,
      t + (a * (v - y) - b * (u - x)) / det,
    ];
  };
  const map = (x: number, y: number): [number, number] => {
    let [u, v] = applyAffine(back, x * frame.width, y * frame.height);
    if (flat) [u, v] = applyHomography(flat, u, v);
    const [s, t] = place(u, v);
    return reach(
      (was.x + s * was.width - now.x) / now.width,
      (was.y + t * was.height - now.y) / now.height,
    );
  };
  const [mx, my] = pictureMap(from, frame)(0.5, 0.5);
  return Object.assign(map, {
    middle: [mx / frame.width, my / frame.height] as const,
  });
}

/** Where what is on a picture goes when its box goes from `from` to `to`, bent or not, and the part of it that fills them (`parts`). */
export const placedMove = (
  from: Placement,
  to: Placement,
  frame: Size = SQUARE,
  parts?: readonly [Rect, Rect],
): PointMap | null =>
  isDistorted(from) || isDistorted(to) || (parts && !sameData(...parts))
    ? bentMove(from, to, frame, parts)
    : boxMove(from, to, frame);

/** Whether the map keeps a rect a rect: no turn but quarter turns, no slant. */
function keepsRects(map: PointMap) {
  if (map.middle) return false;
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
  if (map.middle) return affineNear(map, map.middle);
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

/** Points of a stroke further apart than this have more between them before it is bent, in shares of the picture. */
const STEP = 0.01;

/** The same stroke with points close together, what a pen said at each with them. */
function dense(stroke: Stroke): Stroke {
  const { points, pressure, tilt } = stroke;
  const count = points.length / 2;
  const out: { points: number[]; pressure: number[]; tilt: number[] } = {
    points: [],
    pressure: [],
    tilt: [],
  };
  for (let i = 0; i < count; i++) {
    const last = i === count - 1;
    const [x, y] = [points[i * 2], points[i * 2 + 1]];
    const n = last
      ? 1
      : Math.max(
          1,
          Math.ceil(
            Math.hypot(points[i * 2 + 2] - x, points[i * 2 + 3] - y) / STEP,
          ),
        );
    for (let k = 0; k < n; k++) {
      const at = (list: number[], each: number, of: number) => {
        const from = list[i * each + of];
        const to = last ? from : list[(i + 1) * each + of];
        return from + ((to - from) * k) / n;
      };
      out.points.push(at(points, 2, 0), at(points, 2, 1));
      if (pressure) out.pressure.push(at(pressure, 1, 0));
      if (tilt) out.tilt.push(at(tilt, 2, 0), at(tilt, 2, 1));
    }
  }
  return {
    ...stroke,
    points: out.points,
    ...(pressure ? { pressure: out.pressure } : {}),
    ...(tilt ? { tilt: out.tilt } : {}),
  };
}

function mapStrokes(strokes: Stroke[], map: PointMap): Stroke[] {
  const same = map.middle ? 1 : lengthScale(map);
  return strokes.map((each) => {
    const stroke = map.middle ? dense(each) : each;
    const half = 2 * Math.floor(stroke.points.length / 4);
    const grow = map.middle
      ? lengthScale(map, [stroke.points[half], stroke.points[half + 1]])
      : same;
    const points: number[] = [];
    for (let i = 0; i + 1 < stroke.points.length; i += 2) {
      const [x, y] = map(stroke.points[i], stroke.points[i + 1]);
      points.push(...(map.middle ? [round(x), round(y)] : [x, y]));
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

/** How a mask goes with its layer: the map, and whether what is of the photo under it goes too. */
type Going = {
  by: Affine;
  map: PointMap;
  all: boolean;
  /** Moved by itself: what is found in the picture goes too, as it was found where it was. */
  alone?: true;
};

/** A shape of a mask moved by a map of 0–1 of the picture, whatever it is told by. */
export function shapeMoved(shape: AreaShape, by: Affine): AreaShape {
  const map: PointMap = (x, y) => {
    const [u, v] = applyAffine(by, x, y);
    return [round(u), round(v)];
  };
  return movedShape(shape, { by, map, all: true, alone: true }) ?? shape;
}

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
      // An edge found in the picture is found where it was.
      const looks = going.alone && shape.area.modify?.some(changeLooks);
      const area = looks ? null : movedArea(shape.area, going);
      if (!area && going.alone) break;
      if (!area) return null;
      // Some of it went and some stayed: what was drawn of it is of neither.
      return isOwnArea(shape.area, all)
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
  return isAreaKept(alone) || going.alone
    ? (mapArea(alone, by)?.parts[0].shape ?? null)
    : null;
}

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
    ...(strokes && isOwnArea(area, going.all)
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
  // Let go of its layer, it stays where it is.
  if (props.maskStays) return [];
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
  const [a, b, c, d] = affineOf(map);
  const [tx, ty] = [
    (a * x) / width + (c * y) / height,
    (b * x) / width + (d * y) / height,
  ];
  return [
    ...moved,
    ['byX', round((100 * tx * width) / short)],
    ['byY', round((100 * ty * height) / short)],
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
  /** The step with something else changed, that keeps its masks: they go on it. */
  onto = step,
): Step {
  const tool = getTool(step.toolId);
  if (!tool) return onto;
  let next = onto;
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
  // Read from the step as it was: what it was made of is known already.
  return map
    ? withMovedMasks(step, map, frame, new Set([layerId]), false, placed)
    : placed;
}
