import {
  ART_BRUSHES,
  boxToImage,
  brushOf,
  knife,
  layerKindOf,
  layerStrokeOutline,
  mapPath,
  NOISE_FILL_KEYS,
  type OffsetJoin,
  offsetPath,
  PATTERN_FILL_KEYS,
  type PathData,
  type PathfinderOp,
  type PathXY,
  pathfinder,
  RADIAL_FILL_KEYS,
  type Size,
  shapeBuilder,
  simplifyPath,
  smoothPath,
} from '@photo/engine';
import type { PhotoDocument, Step } from '../document';
import { chained, type Edit, replaceStep, withoutSteps } from '../edit';
import { guarded } from '../flow-reads';
import type { Flow, PhotoPorts } from '../flows';
import { placePath } from '../layers/place';
import { PATH_TOOL } from '../read';
import { pathFits } from '../text/text-path';
import { fillsOnly } from './appearance';
import { expandAppearance, isBanded, NO_LIVE_EFFECTS } from './live-effects';
import {
  fillShows,
  outlineOf,
  pathValues,
  propsOf,
  shapeOutlines,
} from './paths';

/*
 * Illustrator's Object › Path and the rest of its Pathfinder, on shapes and
 * paths: a stroke into filled outlines (Outline Stroke), an outline grown
 * or shrunk (Offset Path), fewer points (Simplify), every point smooth
 * (Smooth), and Divide, Trim, Merge, Crop, Minus Back and Outline. The
 * curves are paper.js's work, in the window (its port `paper`); these read
 * the outlines out and put the made ones in, as Combine shapes does.
 */

const stepOf = (photo: PhotoDocument, id: string) =>
  photo.steps.find((step) => step.id === id);

/** A shape or path that draws an outline: a line always, others with a width. */
export function isStrokedStep(step: Step | undefined): step is Step {
  const props = step ? propsOf(step) : null;
  if (!props) return false;
  return props.shape === 'line' || Number(props.strokeWidth) > 0;
}

/** A made path's values: as `from` is painted, in `path`'s place (pixels of `frame`). */
function madeValues(
  props: Record<string, unknown>,
  path: PathData,
  frame: Size,
  paint: Record<string, unknown> = {},
) {
  const placed = placePath(path, frame);
  return {
    ...pathValues(props, placed.path, placed.placement),
    fillRule: 'evenodd',
    ...paint,
  };
}

/** No outline: what a filled piece is when Pathfinder takes strokes away. */
const NO_STROKE = { strokeWidth: 0 };

/* ---------- Outline Stroke ---------- */

/**
 * A shape's or path's outline as a path of its own (`outline`, pixels of
 * `frame`), filled in the outline's color: right above it when it fills
 * or has an appearance (it keeps them, without its own outline), in its
 * place when it has neither. The made path has no appearance of its own.
 * One undo; the result is the new path's id.
 */
export function outlineStrokeEdit(
  photo: PhotoDocument,
  stepId: string,
  outline: PathData,
  frame: Size,
): Edit<string> | null {
  const step = stepOf(photo, stepId);
  const props = step && isStrokedStep(step) ? propsOf(step) : null;
  if (!step || !props || !outline.length || !pathFits(outline)) return null;
  const values = madeValues(props, outline, frame, {
    fillStyle: 'solid',
    fill: props.stroke,
    fillStops: [],
    // A gradient within the outline fills it the same way.
    ...(props.strokeGradient === 'within' && {
      fillStyle: 'gradient',
      fillEnd: props.strokeGradientEnd,
      fillStops: props.strokeGradientStops ?? [],
      fillAngle: props.strokeGradientAngle ?? 0,
    }),
    strokeGradient: 'none',
    fillRule: 'nonzero',
    ...NO_STROKE,
    appearance: [],
    // The outline drawn already bends with its effects and envelope.
    ...NO_LIVE_EFFECTS,
  });
  const made = replaceStep(step, PATH_TOOL, values);
  const kept =
    fillShows(props) ||
    (Array.isArray(props.appearance) && props.appearance.length > 0);
  const steps = photo.steps.flatMap((each) => {
    if (each.id !== stepId) return [each];
    if (!kept) return [made];
    return [{ ...each, values: { ...each.values, ...NO_STROKE } }, made];
  });
  return {
    label: 'Outline stroke',
    steps,
    selection: { kind: 'step', stepId: made.id },
    result: made.id,
  };
}

/**
 * Outline stroke: a shape's or path's outline into a filled path. Its id
 * is the result. An outline a brush draws with artwork (scatter, art,
 * pattern) is its artwork's paths in their paint, as Expand Appearance
 * makes them; the top one's id is the result.
 */
export async function outlineStrokeFlow(
  photo: PhotoDocument,
  stepId: string,
  ports: Pick<PhotoPorts, 'frame' | 'paper'>,
): Promise<Flow<string>> {
  const step = stepOf(photo, stepId);
  const props = step && isStrokedStep(step) ? propsOf(step) : null;
  const kind = step ? layerKindOf(step.toolId) : null;
  if (!props || !kind) return { problem: 'nothing' };
  const { frame } = ports;
  if (ART_BRUSHES.includes(brushOf(props)) || isBanded(step)) {
    const expanded = (now: PhotoDocument): Edit<string> | null => {
      const edit = expandAppearance(now, stepId, frame);
      return edit
        ? {
            ...edit,
            label: 'Outline stroke',
            result: edit.result[edit.result.length - 1],
          }
        : null;
    };
    return expanded(photo)
      ? { make: expanded, assets: [] }
      : { problem: 'empty' };
  }
  const outline = layerStrokeOutline(await ports.paper(), kind, props, frame);
  if (!outline?.length) return { problem: 'empty' };
  if (!pathFits(outline)) return { problem: 'too-long' };
  return guarded(photo, { steps: [stepId] }, (now) =>
    outlineStrokeEdit(now, stepId, outline, frame),
  );
}

/* ---------- Offset Path ---------- */

/** How Offset Path grows or shrinks an outline. */
export type OffsetSettings = {
  /** How far, in % of the picture's shorter side; less than 0 shrinks. */
  distance: number;
  join?: OffsetJoin;
  /** How far a sharp corner may reach, in distances, before it is cut off. */
  miterLimit?: number;
};

/** A shape's or path's outline, in pixels of `frame`. */
function frameOutline(step: Step, frame: Size) {
  const outline = outlineOf(step, frame);
  if (!outline) return null;
  return {
    props: outline.props,
    fillRule: outline.fillRule,
    path: mapPath(outline.path, (point) => {
      const at = boxToImage(point, outline.box, frame);
      return { x: at.x * frame.width, y: at.y * frame.height };
    }),
  };
}

/**
 * The grown or shrunk outline (`path`, pixels of `frame`) as a path right
 * under the shape it came from, painted as it is. One undo; the result is
 * the new path's id.
 */
export function offsetEdit(
  photo: PhotoDocument,
  stepId: string,
  path: PathData,
  frame: Size,
): Edit<string> | null {
  const step = stepOf(photo, stepId);
  const props = step ? propsOf(step) : null;
  if (!step || !props || !path.length || !pathFits(path)) return null;
  const values = madeValues(
    props,
    path,
    frame,
    // An open line's band is its outline only.
    fillShows(props) ? {} : { fill: 'transparent', fillStyle: 'solid' },
  );
  const made = replaceStep(step, PATH_TOOL, values);
  return {
    label: 'Offset path',
    steps: photo.steps.flatMap((each) =>
      each.id === stepId ? [made, each] : [each],
    ),
    selection: { kind: 'step', stepId: made.id },
    result: made.id,
  };
}

/** Offset path: a shape or path grown or shrunk, as a new path under it. Its id is the result. */
export async function offsetFlow(
  photo: PhotoDocument,
  stepId: string,
  { distance, join = 'miter', miterLimit = 4 }: OffsetSettings,
  ports: Pick<PhotoPorts, 'frame' | 'paper'>,
): Promise<Flow<string>> {
  const step = stepOf(photo, stepId);
  const { frame } = ports;
  const outline = step ? frameOutline(step, frame) : null;
  if (!outline || !distance) return { problem: 'nothing' };
  const pixels = (distance / 100) * Math.min(frame.width, frame.height);
  const path = offsetPath(
    await ports.paper(),
    { path: outline.path, fillRule: outline.fillRule },
    pixels,
    { join, miterLimit },
  );
  if (!path.length) return { problem: 'empty' };
  if (!pathFits(path)) return { problem: 'too-long' };
  return guarded(photo, { steps: [stepId] }, (now) =>
    offsetEdit(now, stepId, path, frame),
  );
}

/* ---------- Simplify and Smooth ---------- */

/**
 * A shape's or path's points changed (`path`, 0–1 units of its box) in the
 * same box: a path keeps its layer; a shape becomes a path that draws them.
 * One undo; the result is the path's id.
 */
export function reshapedPath(
  photo: PhotoDocument,
  stepId: string,
  path: PathData,
  label: string,
): Edit<string> | null {
  const step = stepOf(photo, stepId);
  const outline = step ? outlineOf(step, { width: 1, height: 1 }) : null;
  if (!step || !outline || !path.length || !pathFits(path)) return null;
  const made =
    step.toolId === PATH_TOOL
      ? { ...step, values: { ...step.values, path } }
      : replaceStep(step, PATH_TOOL, {
          ...pathValues(outline.props, path, outline.box),
          // A line draws at least a hairline; the path only its outline.
          ...(outline.props.shape === 'line'
            ? {
                strokeWidth: Math.max(
                  Number(outline.props.strokeWidth) || 0,
                  0.1,
                ),
              }
            : {}),
        });
  return {
    label,
    steps: photo.steps.map((each) => (each.id === stepId ? made : each)),
    selection: { kind: 'step', stepId: made.id },
    result: made.id,
  };
}

/** A shape's or path's points in pixels of its box (unturned), and back. */
function inBoxPixels(
  step: Step,
  frame: Size,
  change: (path: PathData) => PathData,
): PathData | null {
  const outline = outlineOf(step, frame);
  if (!outline) return null;
  const w = outline.box.width * frame.width || 1;
  const h = outline.box.height * frame.height || 1;
  const pixels = mapPath(outline.path, ({ x, y }) => ({ x: x * w, y: y * h }));
  return mapPath(change(pixels), ({ x, y }) => ({ x: x / w, y: y / h }));
}

/** How Simplify refits a path. */
export type SimplifySettings = {
  /** How far it may stray, in % of the picture's shorter side. */
  tolerance: number;
  /** Points turning more than this (degrees) stay corners. */
  corner?: number;
};

/** Simplify: a shape's or path's points, fewer, within the tolerance. The path's id is the result. */
export async function simplifyFlow(
  photo: PhotoDocument,
  stepId: string,
  { tolerance, corner = 30 }: SimplifySettings,
  ports: Pick<PhotoPorts, 'frame' | 'paper'>,
): Promise<Flow<string>> {
  const step = stepOf(photo, stepId);
  if (!step || !outlineOf(step, ports.frame)) return { problem: 'nothing' };
  const paper = await ports.paper();
  const { frame } = ports;
  const pixels = (tolerance / 100) * Math.min(frame.width, frame.height);
  const path = inBoxPixels(step, frame, (each) =>
    simplifyPath(paper, each, { tolerance: pixels, corner }),
  );
  if (!path?.length) return { problem: 'empty' };
  return guarded(photo, { steps: [stepId] }, (now) =>
    reshapedPath(now, stepId, path, 'Simplify path'),
  );
}

/** Smooth: a shape or path made smooth through every point. The path's id is the result. */
export async function smoothFlow(
  photo: PhotoDocument,
  stepId: string,
  ports: Pick<PhotoPorts, 'frame' | 'paper'>,
): Promise<Flow<string>> {
  const step = stepOf(photo, stepId);
  if (!step || !outlineOf(step, ports.frame)) return { problem: 'nothing' };
  const paper = await ports.paper();
  const path = inBoxPixels(step, ports.frame, (each) =>
    smoothPath(paper, each),
  );
  if (!path?.length) return { problem: 'empty' };
  return guarded(photo, { steps: [stepId] }, (now) =>
    reshapedPath(now, stepId, path, 'Smooth path'),
  );
}

/* ---------- the rest of the Pathfinder ---------- */

const PIECE_LABELS: Record<PathfinderOp, string> = {
  divide: 'Divide shapes',
  trim: 'Trim shapes',
  merge: 'Merge shapes',
  crop: 'Crop shapes',
  minus_back: 'Minus back',
  outline: 'Outline shapes',
};

/** A made piece: its outline (pixels of `frame`) and the step whose paint it takes. */
export type MadePiece = { path: PathData; from: string };

/** How a piece is painted, from the one it takes its color from. */
function pieceValues(
  op: PathfinderOp,
  props: Record<string, unknown>,
): Record<string, unknown> {
  switch (op) {
    case 'trim':
    case 'merge':
    case 'crop':
      // As Illustrator does: these take the outlines away, its
      // appearance's more strokes too.
      return { ...NO_STROKE, appearance: fillsOnly(props.appearance) };
    case 'outline':
      // Its edges, in its fill's color, and no fill.
      return {
        fillStyle: 'solid',
        fill: 'transparent',
        stroke: props.fill === 'transparent' ? props.stroke : props.fill,
        strokeWidth: 0.1,
        dash: 'solid',
        strokeAlign: 'center',
        appearance: [],
      };
    default:
      return {};
  }
}

/**
 * Pathfinder's pieces (`pieces`, pixels of `frame`) in place of `stepIds`:
 * where the bottom one was, each painted as the one it takes its color
 * from (see `pieceValues`), the others gone, and a layer left with nothing
 * on it gone too. One undo; the result is the pieces' ids, bottom first.
 */
export function replaceWithPieces(
  photo: PhotoDocument,
  {
    stepIds,
    pieces,
    frame,
    op,
    label = PIECE_LABELS[op],
  }: {
    stepIds: readonly string[];
    pieces: readonly MadePiece[];
    frame: Size;
    op: PathfinderOp;
    /** The undo's name, when not the op's. */
    label?: string;
  },
): Edit<string[]> | null {
  const replaced = photo.steps.filter((step) => stepIds.includes(step.id));
  const bottom = replaced[0];
  if (!bottom || !pieces.length) return null;
  const made: Step[] = [];
  for (const piece of pieces) {
    const from = stepOf(photo, piece.from);
    const props = from ? propsOf(from) : null;
    const drawn = piece.path.filter((subpath) => subpath.points.length > 1);
    if (!from || !props || !drawn.length || !pathFits(drawn)) return null;
    const { groupId: _own, ...step } = replaceStep(
      from,
      PATH_TOOL,
      madeValues(props, drawn, frame, pieceValues(op, props)),
    );
    made.push({
      ...step,
      enabled: true,
      ...(bottom.groupId ? { groupId: bottom.groupId } : {}),
    });
  }
  const steps = withoutSteps(
    {
      ...photo,
      steps: photo.steps.flatMap((step) =>
        step.id === bottom.id ? made : [step],
      ),
    },
    replaced.slice(1).map((step) => step.id),
  );
  const top = made[made.length - 1];
  return {
    label,
    steps,
    selection: { kind: 'step', stepId: top.id },
    result: made.map((step) => step.id),
  };
}

/** Which fill a shape or path has: the same key, the same fill (Merge). */
function fillKey(step: Step | undefined) {
  const props = step ? propsOf(step) : null;
  if (!props) return '';
  return JSON.stringify([
    ...[
      'fillStyle',
      'fill',
      'fillEnd',
      'fillStops',
      'fillAngle',
      ...RADIAL_FILL_KEYS,
      ...NOISE_FILL_KEYS,
      ...PATTERN_FILL_KEYS,
    ].map((key) => props[key] ?? null),
    // Its appearance's more fills count too.
    fillsOnly(props.appearance),
  ]);
}

/**
 * The rest of the Pathfinder (`op`): two or more filled shapes and paths
 * among `ids` into pieces in the bottom one's place, each painted as the
 * shape it comes from. The pieces' ids are the result, bottom first.
 */
export async function pathfinderFlow(
  photo: PhotoDocument,
  ids: readonly string[],
  op: PathfinderOp,
  ports: Pick<PhotoPorts, 'frame' | 'paper'>,
): Promise<Flow<string[]>> {
  const { frame } = ports;
  const { stepIds, outlines } = shapeOutlines(photo, ids, frame);
  if (stepIds.length < 2) return { problem: 'too-few', count: stepIds.length };
  const pieces = pathfinder(await ports.paper(), op, outlines, {
    keys: stepIds.map((id) => fillKey(stepOf(photo, id))),
  });
  if (!pieces.length) return { problem: 'empty' };
  const made = pieces.map(({ path, from }) => ({
    path,
    from: stepIds[from],
  }));
  return guarded(photo, { steps: stepIds }, (now) =>
    replaceWithPieces(now, { stepIds, pieces: made, frame, op }),
  );
}

/**
 * Illustrator's Shape Builder over the filled shapes and paths among `ids`:
 * divided where they overlap, the regions each `merge` stroke touches made
 * one, the regions `erase` points are in taken away (points in 0–1 of the
 * picture). The pieces take the bottom one's place, painted as the shapes
 * they come from. The pieces' ids are the result.
 */
export async function shapeBuilderFlow(
  photo: PhotoDocument,
  ids: readonly string[],
  { merge = [], erase = [] }: { merge?: PathXY[][]; erase?: PathXY[] },
  ports: Pick<PhotoPorts, 'frame' | 'paper'>,
): Promise<Flow<string[]>> {
  const { frame } = ports;
  const { stepIds, outlines } = shapeOutlines(photo, ids, frame);
  if (stepIds.length < 2) return { problem: 'too-few', count: stepIds.length };
  const px = (point: PathXY) => ({
    x: point.x * frame.width,
    y: point.y * frame.height,
  });
  const pieces = shapeBuilder(await ports.paper(), outlines, {
    merge: merge.map((stroke) => stroke.map(px)),
    erase: erase.map(px),
  });
  if (!pieces.length) return { problem: 'empty' };
  const made = pieces.map(({ path, from }) => ({ path, from: stepIds[from] }));
  return guarded(photo, { steps: stepIds }, (now) =>
    replaceWithPieces(now, {
      stepIds,
      pieces: made,
      frame,
      op: 'divide',
      label: 'Shape builder',
    }),
  );
}

/**
 * Illustrator's Knife: the filled shapes and paths `ids` (all shown and
 * unlocked ones when null) cut along `line` (0–1 of the picture), each into
 * its pieces where it was, painted as it was. One undo; the result is the
 * pieces' ids. `nothing` when the line cuts none through.
 */
export async function knifeFlow(
  photo: PhotoDocument,
  ids: readonly string[] | null,
  line: readonly PathXY[],
  ports: Pick<PhotoPorts, 'frame' | 'paper'>,
): Promise<Flow<string[]>> {
  const { frame } = ports;
  const { stepIds, outlines } = shapeOutlines(
    photo,
    ids ?? photo.steps.map((step) => step.id),
    frame,
  );
  if (!stepIds.length || line.length < 2) return { problem: 'nothing' };
  const cuts = knife(
    await ports.paper(),
    outlines,
    line.map((point) => ({
      x: point.x * frame.width,
      y: point.y * frame.height,
    })),
  );
  const cut = stepIds.flatMap((stepId, i) =>
    cuts[i].length > 1 ? [{ stepId, pieces: cuts[i] }] : [],
  );
  if (!cut.length) return { problem: 'nothing' };
  return guarded(photo, { steps: cut.map(({ stepId }) => stepId) }, (now) => {
    const made: string[] = [];
    const edit = chained(
      now,
      cut.map(({ stepId, pieces }) => (current: PhotoDocument) => {
        const replaced = replaceWithPieces(current, {
          stepIds: [stepId],
          pieces: pieces.map((path) => ({ path, from: stepId })),
          frame,
          op: 'divide',
        });
        if (replaced) made.push(...replaced.result);
        return replaced;
      }),
    );
    return edit && { ...edit, label: 'Knife', result: made };
  });
}
