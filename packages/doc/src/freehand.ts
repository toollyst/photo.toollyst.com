import {
  boxToImage,
  type CurvaturePoint,
  cleanOutline,
  combinePaths,
  curvaturePath,
  mapPoint,
  type Outline,
  openEnds,
  outlineStroke,
  type PathData,
  type PathEnd,
  type PathPoint,
  type PathXY,
  type PenPoint,
  penReading,
  penSamplesAlong,
  polylineOf,
  pressedStroke,
  recognizeShape,
  type Size,
  shaperScribble,
  simplifyPath,
} from '@photo/engine';

import type { PhotoDocument, Step } from './document';
import { type Edit, withoutSteps } from './edit';
import { guarded } from './flow-reads';
import type { Flow, PhotoPorts } from './flows';
import { addLayer } from './layers';
import { replaceWithPieces } from './path-ops';
import { erasePaths, extendPath, pathStepOf } from './path-points';
import { fillShows, propsOf, replaceWithPath, shapeOutlines } from './paths';
import { placePath } from './place';
import { PATH_TOOL, SHAPE_TOOL } from './read';

/*
 * Illustrator's freehand tools, drawn into editable paths: the Pencil (a
 * hand-drawn line fitted to a few smooth curves, closed when it ends where
 * it began), the Curvature tool (a smooth path through the points
 * clicked), the Shaper (a rough drawing made the shape it means), the Blob Brush (a painted stroke that becomes a filled shape,
 * one with the shapes of its color it touches) and the Eraser (a stroke
 * taken out of the filled shapes it crosses). The curves are paper.js's
 * work in the window (its port `paper`); the points come in 0–1 units of
 * the picture, sizes in % of its shorter side.
 */

/** A hand-drawn line: its points, 0–1 of the picture, in the order drawn. */
export type Freehand = { points: readonly PathXY[] };

export type PencilInput = {
  /**
   * The points, 0–1 of the picture, in the order drawn; with what the pen
   * said there, kept along the path for a brush to vary by.
   */
  points: readonly PenPoint[];
  color: string;
  /** The line's width, % of the picture's shorter side. */
  width: number;
  /** 0 keeps close to the hand, 100 makes it smoothest (Illustrator's Fidelity). */
  smooth?: number;
  /** Closed when it ends this near where it began (% of the shorter side); 0 never. */
  closeWithin?: number;
  /** A closed line filled with this color too. */
  fill?: string | null;
  /** The open end of a path layer the line carries on, as the pen does: it goes into that path, drawn as it is. */
  from?: { stepId: string; subpath: number; end: PathEnd } | null;
};

export type CurvatureInput = {
  /** The points clicked, 0–1 of the picture; one given twice in a row is a corner. */
  points: readonly CurvaturePoint[];
  color: string;
  /** The line's width, % of the picture's shorter side. */
  width: number;
  /** Closed or open; by default closed when it ends where it began (within 2% of the shorter side). */
  closed?: boolean;
  /** A closed path filled with this color too. */
  fill?: string | null;
};

export type ShaperInput = Freehand & {
  /** The outline's color (a line's). */
  color: string;
  /** The outline's width, % of the picture's shorter side (0.5). */
  width?: number;
  /** A closed shape filled with this color too. */
  fill?: string | null;
};

export type BlobInput = {
  /** The points, 0–1 of the picture, in the order drawn; how hard a pen pressed there makes it as thick. */
  points: readonly PenPoint[];
  color: string;
  /** The brush's size, % of the picture's shorter side. */
  size: number;
  /** Joined with the filled shapes of the same color it touches (true). */
  merge?: boolean;
  /** How much smoother than the hand it is, 0–100 (0). */
  smooth?: number;
};

export type EraseInput = Freehand & {
  /** The eraser's size, % of the picture's shorter side. */
  size: number;
  /** The layers it works on; all that show when left out. */
  ids?: readonly string[] | null;
};

const shortOf = (frame: Size) => Math.min(frame.width, frame.height);

/** The points in pixels of the picture, repeats left out. */
function pixelsOf(points: readonly PathXY[], frame: Size): PathXY[] {
  const made: PathXY[] = [];
  for (const point of points) {
    const at = { x: point.x * frame.width, y: point.y * frame.height };
    const last = made[made.length - 1];
    if (!last || Math.hypot(at.x - last.x, at.y - last.y) > 0.25) made.push(at);
  }
  return made;
}

/** A path's values for a new path layer: it in its own box, of the picture. */
const placedValues = (path: PathData, frame: Size) => placePath(path, frame);

/** How far a line may leave the hand, in pixels, by its smoothness (0–100). */
const toleranceOf = (smooth: number, short: number) =>
  0.5 + (Math.min(100, Math.max(0, smooth)) / 100) * 0.02 * short;

/** A path carried on from one of its ends by a line drawn there: the end stays where it is, coming in as it did. */
function carriedOn(
  photo: PhotoDocument,
  { stepId, subpath, end }: NonNullable<PencilInput['from']>,
  line: readonly PathPoint[],
  frame: Size,
): Edit<string> | null {
  const own = pathStepOf(photo, stepId);
  const at =
    own &&
    openEnds(own.path).find(
      (each) => each.subpath === subpath && each.end === end,
    )?.point;
  if (!own || !at) return null;
  const placed = mapPoint(at, (p) => boxToImage(p, own.placement, frame));
  const [first, ...rest] = line;
  const into = end === 'end' ? placed.in : placed.out;
  return extendPath(
    photo,
    stepId,
    {
      subpath,
      end,
      points: [
        {
          x: placed.x,
          y: placed.y,
          ...(into ? { in: into } : {}),
          ...(first.out ? { out: first.out } : {}),
        },
        ...rest,
      ],
    },
    frame,
  );
}

/**
 * The Pencil: a hand-drawn line fitted to smooth curves within a tolerance
 * the smoothness sets, a new path layer outlined in the color (and filled,
 * closed); or more of the path it is drawn on from (`from`). The path's id
 * is the result.
 */
export async function pencilFlow(
  photo: PhotoDocument,
  input: PencilInput,
  ports: Pick<PhotoPorts, 'frame' | 'paper'>,
): Promise<Flow<string>> {
  const { frame } = ports;
  const points = pixelsOf(input.points, frame);
  if (points.length < 2) return { problem: 'nothing' };
  const short = shortOf(frame);
  const [first, last] = [points[0], points[points.length - 1]];
  const within = ((input.closeWithin ?? 2) / 100) * short;
  const closed =
    points.length > 2 &&
    within > 0 &&
    Math.hypot(last.x - first.x, last.y - first.y) <= within;
  const drawn = closed ? points.slice(0, -1) : points;
  const paper = await ports.paper();
  const path = simplifyPath(paper, [{ closed, points: drawn }], {
    tolerance: toleranceOf(input.smooth ?? 50, short),
    corner: 70,
  });
  if (!path.length || path[0].points.length < 2) return { problem: 'empty' };
  const pen = penSamplesAlong(
    input.points.map((point) => ({
      ...point,
      x: point.x * frame.width,
      y: point.y * frame.height,
    })),
  );
  const values = {
    ...placedValues(path, frame),
    fill: closed && input.fill ? input.fill : 'transparent',
    stroke: input.color,
    strokeWidth: Math.max(0.05, input.width),
    cap: 'round',
    join: 'round',
    ...(pen.length ? { brushPen: pen } : {}),
  };
  const { from } = input;
  if (from && !closed) {
    const share = ({ x, y }: PathXY) => ({
      x: x / frame.width,
      y: y / frame.height,
    });
    const line = path[0].points.map((point) => mapPoint(point, share));
    return guarded(photo, { steps: [from.stepId] }, (now) =>
      carriedOn(now, from, line, frame),
    );
  }
  // Drawn in pixels of the canvas as it was.
  return guarded(photo, {}, (now, others) =>
    addLayer(now, { toolId: PATH_TOOL, values, name: 'Pencil' }, others),
  );
}

/**
 * The Curvature tool: a smooth path through the points clicked (a point
 * given twice is a corner), a new path layer outlined in the color (and
 * filled, closed). Worked out in pixels, so a wide picture's curves are
 * round. The path's id is the result.
 */
export async function curvatureFlow(
  _photo: PhotoDocument,
  input: CurvatureInput,
  ports: Pick<PhotoPorts, 'frame'>,
): Promise<Flow<string>> {
  const { frame } = ports;
  const points = input.points.map((point) => ({
    ...point,
    x: point.x * frame.width,
    y: point.y * frame.height,
  }));
  if (points.length < 2) return { problem: 'nothing' };
  const [first, last] = [points[0], points[points.length - 1]];
  const near =
    points.length > 2 &&
    Math.hypot(last.x - first.x, last.y - first.y) <= 0.02 * shortOf(frame);
  const closed = input.closed ?? near;
  const path = curvaturePath(
    closed && near ? points.slice(0, -1) : points,
    closed,
  );
  if (path.points.length < 2) return { problem: 'empty' };
  const values = {
    ...placedValues([path], frame),
    fill: path.closed && input.fill ? input.fill : 'transparent',
    stroke: input.color,
    strokeWidth: Math.max(0.05, input.width),
  };
  return {
    make: (now, others) =>
      addLayer(now, { toolId: PATH_TOOL, values, name: 'Curvature' }, others),
    assets: [],
  };
}

/** A line's box: as long as it, thin, about its middle; turned its way. */
function lineBox(from: PathXY, to: PathXY, frame: Size) {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const thin = shortOf(frame) * 0.01;
  const turn = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
  return {
    x: ((from.x + to.x) / 2 - length / 2) / frame.width,
    y: ((from.y + to.y) / 2 - thin / 2) / frame.height,
    width: length / frame.width,
    height: thin / frame.height,
    rotation: Math.round(turn * 10) / 10,
  };
}

const SHAPER_NAMES = {
  line: 'Line',
  rect: 'Rectangle',
  ellipse: 'Ellipse',
  polygon: 'Polygon',
  triangle: 'Triangle',
} as const;

/**
 * Illustrator's Shaper: a rough drawing recognized as the shape it means
 * (a line, rectangle, ellipse, regular polygon or triangle), drawn true
 * as a new shape layer (a triangle, a path) outlined in the color: one
 * that stays editable as the shape it is. A drawing that is no shape is a
 * scribble over the filled shapes and paths it is in (`shaperScribble`):
 * within one region it takes it away, across regions it makes them one,
 * in their places as paths. The ids made or changed are the result.
 */
export async function shaperFlow(
  photo: PhotoDocument,
  input: ShaperInput,
  ports: Pick<PhotoPorts, 'frame' | 'paper'>,
): Promise<Flow<string[]>> {
  const { frame } = ports;
  const points = pixelsOf(input.points, frame);
  if (points.length < 2) return { problem: 'nothing' };
  const shape = recognizeShape(points);
  if (!shape) return scribbleFlow(photo, points, ports);
  const outline = {
    stroke: input.color,
    strokeWidth: Math.max(0.05, input.width ?? 0.5),
  };
  const fill = input.fill ?? 'transparent';
  let choice: { toolId: string; values: Record<string, unknown> };
  if (shape.kind === 'line') {
    choice = {
      toolId: SHAPE_TOOL,
      values: {
        shape: 'line',
        placement: lineBox(shape.from, shape.to, frame),
        ...outline,
      },
    };
  } else if (shape.kind === 'triangle') {
    choice = {
      toolId: PATH_TOOL,
      values: {
        ...placedValues([{ closed: true, points: shape.points }], frame),
        fill,
        ...outline,
      },
    };
  } else {
    const { cx, cy, width, height, rotation } = shape;
    choice = {
      toolId: SHAPE_TOOL,
      values: {
        shape: shape.kind,
        ...(shape.sides ? { points: shape.sides } : {}),
        placement: {
          x: (cx - width / 2) / frame.width,
          y: (cy - height / 2) / frame.height,
          width: width / frame.width,
          height: height / frame.height,
          rotation,
        },
        fill,
        ...outline,
      },
    };
  }
  const name = SHAPER_NAMES[shape.kind];
  return {
    make: (now, others) => {
      const made = addLayer(now, { ...choice, name }, others);
      return made && { ...made, result: [made.result] };
    },
    assets: [],
  };
}

/** The Shaper's scribble (`points` in pixels) over the shapes it is in. */
async function scribbleFlow(
  photo: PhotoDocument,
  points: PathXY[],
  ports: Pick<PhotoPorts, 'frame' | 'paper'>,
): Promise<Flow<string[]>> {
  const { frame } = ports;
  const { stepIds, outlines } = shapeOutlines(
    photo,
    photo.steps.map((step) => step.id),
    frame,
  );
  if (!stepIds.length) return { problem: 'empty' };
  const made = shaperScribble(await ports.paper(), outlines, points);
  if (!made) return { problem: 'empty' };
  const used = made.used.map((index) => stepIds[index]);
  const pieces = made.pieces.map(({ path, from }) => ({
    path,
    from: stepIds[from],
  }));
  return guarded(photo, { steps: used }, (now): Edit<string[]> | null =>
    pieces.length
      ? replaceWithPieces(now, {
          stepIds: used,
          pieces,
          frame,
          op: 'divide',
          label: 'Shaper',
        })
      : {
          label: 'Shaper',
          steps: withoutSteps(now, used),
          selection: now.selection,
          result: [],
        },
  );
}

/** How hard a pen pressed along a line, 0–1 by the share of its length; null when it said nothing. */
function pressedAlong(points: readonly PenPoint[], frame: Size) {
  const samples = penSamplesAlong(
    points.map((point) => ({
      ...point,
      x: point.x * frame.width,
      y: point.y * frame.height,
    })),
  );
  const reading = penReading(samples, 'pressure');
  return reading && ((t: number) => (reading(t) + 1) / 2);
}

/** `strokeOutline`, or as thick at each place as the pen pressed there. */
function blobOutline(
  paper: Awaited<ReturnType<PhotoPorts['paper']>>,
  line: PathData,
  width: number,
  pressed: ((t: number) => number) | null,
): PathData {
  if (!pressed) {
    return outlineStroke(paper, line, { width, cap: 'round', join: 'round' });
  }
  const { xs, ys, sums } = polylineOf(line[0]) ?? { xs: [], ys: [], sums: [] };
  const long = sums.at(-1) || 1;
  const places = xs.length
    ? xs.map((x, i) => ({
        x,
        y: ys[i],
        r: (width / 2) * pressed(sums[i] / long),
      }))
    : line[0].points.map(({ x, y }) => ({ x, y, r: (width / 2) * pressed(0) }));
  // As fine as is seen: a hundredth of its thickness, half a pixel at least.
  const fine = Math.max(0.5, width / 100);
  const outline = cleanOutline(paper, [pressedStroke(places, fine)]);
  return simplifyPath(paper, outline, { tolerance: fine, corner: 60 });
}

/** A painted stroke's outline (pixels): round ends and corners. */
function strokeOutline(
  paper: Awaited<ReturnType<PhotoPorts['paper']>>,
  points: PathXY[],
  width: number,
): PathData {
  return outlineStroke(paper, [{ closed: false, points }], {
    width,
    cap: 'round',
    join: 'round',
  });
}

/** The filled shapes and paths a blob of `color` joins: one solid fill, nothing else drawn. */
function blobbable(photo: PhotoDocument, frame: Size, color: string) {
  const ids = photo.steps.map((step) => step.id);
  const { stepIds, outlines } = shapeOutlines(photo, ids, frame);
  return stepIds.flatMap((id, index) => {
    const step = photo.steps.find((each) => each.id === id);
    const props = step ? propsOf(step) : null;
    if (
      props?.fillStyle !== 'solid' ||
      String(props.fill).toLowerCase() !== color.toLowerCase() ||
      Number(props.strokeWidth) > 0 ||
      (Array.isArray(props.appearance) && props.appearance.length > 0) ||
      (Array.isArray(props.effects) && props.effects.length > 0) ||
      (props.opacity ?? 100) !== 100 ||
      !['source-over', 'normal'].includes(String(props.blend ?? 'normal')) ||
      (props.mask ?? 'none') !== 'none'
    ) {
      return [];
    }
    return [{ id, outline: outlines[index] }];
  });
}

const overlaps = (
  paper: Awaited<ReturnType<PhotoPorts['paper']>>,
  a: Outline,
  b: Outline,
) => combinePaths(paper, 'intersect', [a, b]).length > 0;

/**
 * The Blob Brush: a painted stroke as a filled shape of the color, joined
 * with the filled shapes of that color it touches (in the bottom one's
 * place), or a new path layer. The path's id is the result.
 */
export async function blobBrushFlow(
  photo: PhotoDocument,
  input: BlobInput,
  ports: Pick<PhotoPorts, 'frame' | 'paper'>,
): Promise<Flow<string>> {
  const { frame } = ports;
  const points = pixelsOf(input.points, frame);
  if (!points.length) return { problem: 'nothing' };
  const paper = await ports.paper();
  const width = (Math.max(0.05, input.size) / 100) * shortOf(frame);
  const line =
    input.smooth && points.length > 2
      ? simplifyPath(paper, [{ closed: false, points }], {
          tolerance: toleranceOf(input.smooth, shortOf(frame)),
          corner: 70,
        })
      : [{ closed: false, points }];
  const blob: Outline = {
    path: blobOutline(paper, line, width, pressedAlong(input.points, frame)),
    fillRule: 'nonzero',
  };
  if (!blob.path.length) return { problem: 'empty' };
  const touched =
    input.merge === false
      ? []
      : blobbable(photo, frame, input.color).filter((each) =>
          overlaps(paper, each.outline, blob),
        );
  if (touched.length) {
    const path = combinePaths(paper, 'unite', [
      ...touched.map((each) => each.outline),
      blob,
    ]);
    if (!path.length) return { problem: 'empty' };
    const stepIds = touched.map((each) => each.id);
    return guarded(photo, { steps: stepIds }, (now) =>
      replaceWithPath(now, { stepIds, path, frame, op: 'unite' }),
    );
  }
  const values = {
    ...placedValues(blob.path, frame),
    fillStyle: 'solid',
    fill: input.color,
    strokeWidth: 0,
    fillRule: 'nonzero',
  };
  // Drawn in pixels of the canvas as it was.
  return guarded(photo, {}, (now, others) =>
    addLayer(now, { toolId: PATH_TOOL, values, name: 'Blob' }, others),
  );
}

/** The filled shapes and paths a stroke crosses, each with what it leaves of them. */
async function crossed(
  photo: PhotoDocument,
  { points: given, size }: EraseInput,
  ids: readonly string[],
  { frame, paper: load }: Pick<PhotoPorts, 'frame' | 'paper'>,
): Promise<{ id: string; path: PathData }[]> {
  const { stepIds, outlines } = shapeOutlines(photo, ids, frame);
  if (!stepIds.length) return [];
  const paper = await load();
  const width = (Math.max(0.05, size) / 100) * shortOf(frame);
  const eraser: Outline = {
    path: strokeOutline(paper, pixelsOf(given, frame), width),
    fillRule: 'nonzero',
  };
  return stepIds.flatMap((id, index) =>
    overlaps(paper, outlines[index], eraser)
      ? [
          {
            id,
            path: combinePaths(paper, 'subtract', [outlines[index], eraser]),
          },
        ]
      : [],
  );
}

/**
 * Each of them as what the stroke left, one with nothing left gone: the
 * steps then, and the path each became, by its id. Null when one is no
 * longer there.
 */
function leftOf(
  now: PhotoDocument,
  cut: readonly { id: string; path: PathData }[],
  frame: Size,
): { steps: Step[]; became: Map<string, string> } | null {
  let steps = now.steps;
  const became = new Map<string, string>();
  for (const { id, path } of cut) {
    const next = { ...now, steps };
    if (!steps.some((step) => step.id === id)) return null;
    if (!path.length) {
      steps = withoutSteps(next, [id]);
      continue;
    }
    const made = replaceWithPath(next, {
      stepIds: [id],
      path,
      frame,
      op: 'subtract',
    });
    if (!made) return null;
    steps = made.steps;
    became.set(id, made.result);
  }
  return { steps, became };
}

/**
 * The Eraser on shapes: a stroke taken out of every filled shape and path
 * it crosses, each kept in its place as a path (a shape wholly erased
 * goes). One undo; the erased shapes' ids now are the result.
 */
export async function eraseShapesFlow(
  photo: PhotoDocument,
  input: EraseInput,
  ports: Pick<PhotoPorts, 'frame' | 'paper'>,
): Promise<Flow<string[]>> {
  if (!input.points.length) return { problem: 'nothing' };
  const ids = input.ids ?? photo.steps.map((step) => step.id);
  const cut = await crossed(photo, input, ids, ports);
  if (!cut.length) return { problem: 'empty' };
  return guarded(
    photo,
    { steps: cut.map(({ id }) => id) },
    (now): Edit<string[]> | null => {
      const left = leftOf(now, cut, ports.frame);
      return (
        left && {
          label: 'Erase',
          steps: left.steps,
          selection: now.selection,
          result: [...left.became.values()],
        }
      );
    },
  );
}

/** Whether a layer has an inside a stroke can be taken out of; a line without one is cut where it is crossed. */
const isFilled = (step: Step) => {
  const props = propsOf(step);
  return !!props && fillShows(props);
};

/**
 * One eraser for what is drawn, whatever it is: a stroke taken out of the
 * filled shapes and paths it crosses, as `eraseShapesFlow` does, and out of
 * the lines, which open or fall in pieces there, as `erasePaths` does. On
 * the layers `ids`, or on all that show. One undo; the ids of what was
 * erased are the result.
 */
export async function eraseDrawnFlow(
  photo: PhotoDocument,
  input: EraseInput,
  ports: Pick<PhotoPorts, 'frame' | 'paper'>,
): Promise<Flow<string[]>> {
  if (!input.points.length) return { problem: 'nothing' };
  const { frame } = ports;
  const wanted = input.ids ? new Set(input.ids) : null;
  const on = photo.steps.filter(({ id }) => !wanted || wanted.has(id));
  const filled = on.filter(isFilled).map(({ id }) => id);
  const lines = on.filter((step) => !isFilled(step)).map(({ id }) => id);
  const cut = await crossed(photo, input, filled, ports);
  const { points, size } = input;
  const cutLines = (now: PhotoDocument) =>
    erasePaths(now, { points, size, ids: lines }, frame);
  const touched = cutLines(photo)?.result ?? [];
  if (!cut.length && !touched.length) return { problem: 'empty' };
  return guarded(
    photo,
    { steps: [...cut.map(({ id }) => id), ...touched] },
    (now): Edit<string[]> | null => {
      const shapes = leftOf(now, cut, frame);
      if (!shapes) return null;
      const paths = cutLines({ ...now, steps: shapes.steps });
      const steps = paths?.steps ?? shapes.steps;
      const { selection } = now;
      const was = selection.kind === 'step' ? selection.stepId : null;
      const is = was && (shapes.became.get(was) ?? was);
      return {
        label: 'Erase',
        steps,
        // What was selected may be a path of its own now, or gone.
        selection: !is
          ? selection
          : steps.some(({ id }) => id === is)
            ? { kind: 'step', stepId: is }
            : { kind: 'source' },
        result: [...shapes.became.values(), ...(paths?.result ?? [])],
      };
    },
  );
}
