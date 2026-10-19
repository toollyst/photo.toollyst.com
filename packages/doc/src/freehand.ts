import {
  combinePaths,
  type Outline,
  outlineStroke,
  type PathData,
  type PathXY,
  type Size,
  simplifyPath,
} from '@photo/engine';

import type { PhotoDocument } from './document';
import { type Edit, withoutSteps } from './edit';
import type { Flow, PhotoPorts } from './flows';
import { addLayer } from './layers';
import { propsOf, replaceWithPath, shapeOutlines } from './paths';
import { placePath } from './place';
import { PATH_TOOL } from './read';

/*
 * Illustrator's freehand tools, drawn into editable paths: the Pencil (a
 * hand-drawn line fitted to a few smooth curves, closed when it ends where
 * it began), the Blob Brush (a painted stroke that becomes a filled shape,
 * one with the shapes of its color it touches) and the Eraser (a stroke
 * taken out of the filled shapes it crosses). The curves are paper.js's
 * work in the window (its port `paper`); the points come in 0–1 units of
 * the picture, sizes in % of its shorter side.
 */

/** A hand-drawn line: its points, 0–1 of the picture, in the order drawn. */
export type Freehand = { points: readonly PathXY[] };

export type PencilInput = Freehand & {
  color: string;
  /** The line's width, % of the picture's shorter side. */
  width: number;
  /** 0 keeps close to the hand, 100 makes it smoothest (Illustrator's Fidelity). */
  smooth?: number;
  /** Closed when it ends this near where it began (% of the shorter side); 0 never. */
  closeWithin?: number;
  /** A closed line filled with this color too. */
  fill?: string | null;
};

export type BlobInput = Freehand & {
  color: string;
  /** The brush's size, % of the picture's shorter side. */
  size: number;
  /** Joined with the filled shapes of the same color it touches (true). */
  merge?: boolean;
};

export type EraseInput = Freehand & {
  /** The eraser's size, % of the picture's shorter side. */
  size: number;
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

/**
 * The Pencil: a hand-drawn line fitted to smooth curves within a tolerance
 * the smoothness sets, a new path layer outlined in the color (and filled,
 * closed). The path's id is the result.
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
  const smooth = Math.min(100, Math.max(0, input.smooth ?? 50));
  const tolerance = 0.5 + (smooth / 100) * 0.02 * short;
  const paper = await ports.paper();
  const path = simplifyPath(paper, [{ closed, points: drawn }], {
    tolerance,
    corner: 70,
  });
  if (!path.length || path[0].points.length < 2) return { problem: 'empty' };
  const values = {
    ...placedValues(path, frame),
    fill: closed && input.fill ? input.fill : 'transparent',
    stroke: input.color,
    strokeWidth: Math.max(0.05, input.width),
    cap: 'round',
    join: 'round',
  };
  return {
    make: (now, others) =>
      addLayer(now, { toolId: PATH_TOOL, values, name: 'Pencil' }, others),
    assets: [],
  };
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
      !props ||
      props.fillStyle !== 'solid' ||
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
  const blob: Outline = {
    path: strokeOutline(paper, points, width),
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
    return {
      make: (now) =>
        replaceWithPath(now, { stepIds, path, frame, op: 'unite' }),
      assets: [],
    };
  }
  const values = {
    ...placedValues(blob.path, frame),
    fillStyle: 'solid',
    fill: input.color,
    strokeWidth: 0,
    fillRule: 'nonzero',
  };
  return {
    make: (now, others) =>
      addLayer(now, { toolId: PATH_TOOL, values, name: 'Blob' }, others),
    assets: [],
  };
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
  const { frame } = ports;
  const points = pixelsOf(input.points, frame);
  if (!points.length) return { problem: 'nothing' };
  const paper = await ports.paper();
  const width = (Math.max(0.05, input.size) / 100) * shortOf(frame);
  const eraser: Outline = {
    path: strokeOutline(paper, points, width),
    fillRule: 'nonzero',
  };
  const ids = photo.steps.map((step) => step.id);
  const { stepIds, outlines } = shapeOutlines(photo, ids, frame);
  const cut = stepIds.flatMap((id, index) =>
    overlaps(paper, outlines[index], eraser)
      ? [
          {
            id,
            path: combinePaths(paper, 'subtract', [outlines[index], eraser]),
          },
        ]
      : [],
  );
  if (!cut.length) return { problem: 'empty' };
  return {
    make: (now): Edit<string[]> | null => {
      let steps = now.steps;
      const changed: string[] = [];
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
        changed.push(made.result);
      }
      return {
        label: 'Erase',
        steps,
        selection: now.selection,
        result: changed,
      };
    },
    assets: [],
  };
}
