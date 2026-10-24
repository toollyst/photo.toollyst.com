import { combinePaths, type PathData, type Size } from '@photo/engine';

import type { PhotoDocument, Step } from './document';
import { chained, type Edit, withoutSteps } from './edit';
import { guarded } from './flow-reads';
import type { Flow, PhotoPorts } from './flows';
import { addGuides } from './guides';
import { replaceWithPieces } from './path-ops';
import { isCombinable, outlineOf, propsOf, shapeOutlines } from './paths';
import { isStepLocked, isStepOn, PATH_TOOL, SHAPE_TOOL } from './read';
import { turnedBounds } from './transform';

/*
 * The rest of Illustrator's Object › Path menu, on whole layers: Split
 * Into Grid (a shape or path into a grid of rectangles painted as it was),
 * Clean Up (stray points, unpainted objects and empty text taken away)
 * and Divide Objects Below (a shape or path cutting the filled ones under
 * it, and going). The point edits (Add Anchor Points, Average) are with
 * the others in path-points.
 */

const TEXT_TOOL = 'layer:text';

/** How Split Into Grid cuts each one. */
export type GridSplit = {
  rows: number;
  columns: number;
  /** Between rows, and between columns: pixels of the picture (0). */
  gutter?: number;
  /** Guides at the cells' edges too (Add Guides; false). */
  guides?: boolean;
};

/** The most rows, or columns, Split Into Grid makes. */
export const MOST_GRID_CELLS = 50;

/** A rectangle in pixels, as a closed path. */
const rectangle = (x: number, y: number, width: number, height: number) => [
  {
    closed: true,
    points: [
      { x, y },
      { x: x + width, y },
      { x: x + width, y: y + height },
      { x, y: y + height },
    ],
  },
];

/**
 * Illustrator's Split Into Grid: each shape or path among `ids` (shown,
 * unlocked) in place of rows × columns rectangles filling its upright
 * bounds, `gutter` apart, each painted as it was; with `guides`, guides at
 * their edges. One undo; the rectangles' ids. Null when there is none, or
 * the gutters leave no room.
 */
export function splitIntoGrid(
  photo: PhotoDocument,
  ids: readonly string[],
  { rows, columns, gutter = 0, guides = false }: GridSplit,
  frame: Size,
): Edit<string[]> | null {
  const down = Math.min(MOST_GRID_CELLS, Math.max(1, Math.round(rows)));
  const across = Math.min(MOST_GRID_CELLS, Math.max(1, Math.round(columns)));
  const gap = Math.max(0, gutter);
  const cut = photo.steps.flatMap((step) => {
    if (!ids.includes(step.id) || isStepLocked(photo, step)) return [];
    if (!isStepOn(photo, step)) return [];
    const outline = outlineOf(step, frame);
    if (!outline) return [];
    const bounds = turnedBounds(outline.box, frame);
    const x = bounds.x * frame.width;
    const y = bounds.y * frame.height;
    const width = (bounds.width * frame.width - gap * (across - 1)) / across;
    const height = (bounds.height * frame.height - gap * (down - 1)) / down;
    if (!(width > 0.5 && height > 0.5)) return [];
    const cells: PathData[] = [];
    for (let row = 0; row < down; row++) {
      for (let column = 0; column < across; column++) {
        cells.push(
          rectangle(
            x + column * (width + gap),
            y + row * (height + gap),
            width,
            height,
          ),
        );
      }
    }
    return [{ stepId: step.id, cells, x, y, width, height }];
  });
  if (!cut.length) return null;
  const made: string[] = [];
  const edit = chained(photo, [
    ...cut.map(({ stepId, cells }) => (now: PhotoDocument) => {
      const replaced = replaceWithPieces(now, {
        stepIds: [stepId],
        pieces: cells.map((path) => ({ path, from: stepId })),
        frame,
        op: 'divide',
      });
      if (replaced) made.push(...replaced.result);
      return replaced;
    }),
    (now: PhotoDocument) =>
      guides
        ? addGuides(
            now,
            cut.flatMap(({ x, y, width, height }) => [
              ...Array.from({ length: across }, (_, i) => [
                { axis: 'x' as const, at: x + i * (width + gap) },
                { axis: 'x' as const, at: x + i * (width + gap) + width },
              ]).flat(),
              ...Array.from({ length: down }, (_, i) => [
                { axis: 'y' as const, at: y + i * (height + gap) },
                { axis: 'y' as const, at: y + i * (height + gap) + height },
              ]).flat(),
            ]),
          )
        : null,
  ]);
  return edit && { ...edit, label: 'Split into grid', result: made };
}

/** What Clean Up takes away (all three when left out). */
export type CleanUpParts = {
  /** Paths of a single point, and single points in a path. */
  strayPoints?: boolean;
  /** Shapes and paths with no fill and no outline. */
  unpainted?: boolean;
  /** Text layers with no letters. */
  emptyText?: boolean;
};

/** Whether a shape or path paints nothing: no fill, no outline, no more of its appearance. */
function unpaintedStep(step: Step) {
  const props = propsOf(step);
  if (!props) return false;
  const filled = props.fillStyle !== 'solid' || props.fill !== 'transparent';
  const stroked =
    props.stroke !== 'transparent' && Number(props.strokeWidth) > 0;
  const more = Array.isArray(props.appearance) && props.appearance.length > 0;
  return !filled && !stroked && !more;
}

/**
 * Illustrator's Clean Up: stray points (a path of one point goes, a
 * point alone in a path is taken out of it), shapes and paths that paint
 * nothing, and text with no letters, among the unlocked layers. One undo;
 * the ids taken away or changed. Null when there is nothing to clean.
 */
export function cleanUp(
  photo: PhotoDocument,
  { strayPoints = true, unpainted = true, emptyText = true }: CleanUpParts = {},
): Edit<string[]> | null {
  const gone: string[] = [];
  const kept = new Map<string, PathData>();
  for (const step of photo.steps) {
    if (isStepLocked(photo, step)) continue;
    if (strayPoints && step.toolId === PATH_TOOL) {
      const path = (step.values.path ?? []) as PathData;
      const drawn = path.filter((subpath) => subpath.points.length > 1);
      if (!drawn.length) {
        gone.push(step.id);
        continue;
      }
      if (drawn.length < path.length) kept.set(step.id, drawn);
    }
    if (
      unpainted &&
      (step.toolId === PATH_TOOL || step.toolId === SHAPE_TOOL) &&
      unpaintedStep(step)
    ) {
      gone.push(step.id);
      continue;
    }
    if (
      emptyText &&
      step.toolId === TEXT_TOOL &&
      !String(step.values.text ?? '').trim()
    ) {
      gone.push(step.id);
    }
  }
  if (!gone.length && !kept.size) return null;
  const steps = photo.steps.map((step) => {
    const path = kept.get(step.id);
    return path ? { ...step, values: { ...step.values, path } } : step;
  });
  const left = withoutSteps({ ...photo, steps }, gone);
  const selected =
    photo.selection.kind === 'step' &&
    left.some((step) =>
      photo.selection.kind === 'step'
        ? step.id === photo.selection.stepId
        : false,
    );
  return {
    label: 'Clean up',
    steps: left,
    selection: selected ? photo.selection : { kind: 'source' },
    result: [...gone, ...kept.keys()],
  };
}

/**
 * Illustrator's Divide Objects Below: the shape or path `cutterId` cuts
 * every filled shape and path under it that it crosses (shown, unlocked)
 * into the part inside it and the part outside, each painted as it was,
 * and goes. One undo; the pieces' ids.
 */
export async function divideBelowFlow(
  photo: PhotoDocument,
  cutterId: string,
  ports: Pick<PhotoPorts, 'frame' | 'paper'>,
): Promise<Flow<string[]>> {
  const { frame } = ports;
  const at = photo.steps.findIndex((step) => step.id === cutterId);
  const cutter = photo.steps[at];
  const { outlines: cutting } = shapeOutlines(photo, [cutterId], frame);
  if (!cutter || !isCombinable(cutter) || !cutting.length) {
    return { problem: 'nothing' };
  }
  const below = shapeOutlines(
    photo,
    photo.steps.slice(0, at).map((step) => step.id),
    frame,
  );
  const paper = await ports.paper();
  const cuts = below.stepIds.flatMap((stepId, i) => {
    const outline = below.outlines[i];
    const inside = combinePaths(paper, 'intersect', [outline, cutting[0]]);
    const outside = combinePaths(paper, 'subtract', [outline, cutting[0]]);
    const drawn = (path: PathData) =>
      path.some((subpath) => subpath.points.length > 2);
    return drawn(inside) && drawn(outside)
      ? [{ stepId, pieces: [outside, inside] }]
      : [];
  });
  if (!cuts.length) return { problem: 'nothing' };
  return guarded(
    photo,
    { steps: [cutterId, ...cuts.map(({ stepId }) => stepId)] },
    (now) => {
      const made: string[] = [];
      const edit = chained(now, [
        ...cuts.map(({ stepId, pieces }) => (current: PhotoDocument) => {
          const replaced = replaceWithPieces(current, {
            stepIds: [stepId],
            pieces: pieces.map((path) => ({ path, from: stepId })),
            frame,
            op: 'divide',
          });
          if (replaced) made.push(...replaced.result);
          return replaced;
        }),
        (current: PhotoDocument) => ({
          label: '',
          steps: withoutSteps(current, [cutterId]),
          selection: current.selection,
          result: undefined,
        }),
      ]);
      return edit && { ...edit, label: 'Divide objects below', result: made };
    },
  );
}
