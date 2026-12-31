import {
  getLayerSpec,
  layerIs,
  materialize,
  type PerspectiveGrid,
  type PerspectivePlane,
  type Placement,
  perspectiveGridOf,
  perspectivePreset,
  planeQuad,
  type Size,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import type { PhotoDocument, Step } from '../document';
import { chained, type Edit } from '../edit';
import { editStepProps } from '../edits';
import { placedBox } from '../layers/align';
import { bentBox, distortStep, pictureBox } from '../photo/distort';
import { BOARD_TOOL, isStepLocked } from '../read';
import { drawnAspect, drawnPlacement, type PictureAspect } from './layout';

/*
 * Illustrator's Perspective Grid as edits: the grid set (one-, two- or
 * three-point, its vanishing points, near corner and cell; kept in the
 * document's layout, in canvas pixels) and layers put on its planes. On a
 * plane a layer is drawn in perspective and stays what it was: a picture
 * by its corners (Photoshop's Distort), a shape, path or text by a
 * perspective envelope (`warp: 'perspective'`, the four corners in its
 * `warpMesh`), each still editable. Release takes the perspective off.
 * The geometry is the engine's (`core/place/perspective-grid.ts`). One undo each.
 */

/** A grid as asked: a ready one (`points`), or its parts changed. */
export type PerspectiveChange = Partial<PerspectiveGrid> & {
  visible?: boolean;
};

/**
 * The perspective grid set: the one there changed by `change`, or a ready
 * one of `change.points` for a canvas `canvas` big when there is none or
 * it has another number of points. Null `change` takes it away. Changes
 * close together are one undo, as a drag is.
 */
export function setPerspectiveGrid(
  photo: PhotoDocument,
  change: PerspectiveChange | null,
  canvas: Size,
): Edit<true> | null {
  const layout = photo.layout ?? {};
  const { perspective: now, ...rest } = layout;
  let next: (PerspectiveGrid & { visible: boolean }) | undefined;
  if (change) {
    const points = change.points ?? now?.points ?? 2;
    const start: PerspectiveGrid =
      now && now.points === points ? now : perspectivePreset(points, canvas);
    const { visible, ...parts } = change;
    const grid = perspectiveGridOf({ ...start, ...parts, points });
    if (!grid) return null;
    next = { ...grid, visible: visible ?? now?.visible ?? true };
  }
  if (JSON.stringify(next) === JSON.stringify(now)) return null;
  return {
    label: next ? 'Perspective grid' : 'Remove perspective grid',
    steps: photo.steps,
    selection: photo.selection,
    layout: next ? { ...rest, perspective: next } : rest,
    key: 'perspective-grid',
    result: true,
  };
}

/**
 * Where a layer goes on a plane: its box in the plane's cells, `x` across
 * (rightward on the canvas) and `y` up the wall or away on the floor, its
 * bottom left corner there. Left out, the size is the layer's own (as at
 * the grid's near corner), keeping its shape; `depth` slides the plane
 * along the axis it doesn't hold (a wall back, the floor up), in cells.
 */
export type PlanePlacement = {
  id: string;
  plane: PerspectivePlane;
  x: number;
  y: number;
  width?: number;
  height?: number;
  depth?: number;
};

/** Content corners as a mirror sends them: which quad corner each one lands on. */
const MIRRORED: Record<string, number[]> = {
  '': [0, 1, 2, 3],
  x: [1, 0, 3, 2],
  y: [3, 2, 1, 0],
  xy: [2, 3, 0, 1],
};
const mirroredAs = (box: Placement | null) =>
  MIRRORED[`${box?.flipX ? 'x' : ''}${box?.flipY ? 'y' : ''}`];

/** Whether a step's first layer takes a perspective envelope now (a shape, path or text in lines). */
function envelopes(layer: { kind: string; props: Record<string, unknown> }) {
  const warp = getLayerSpec(layer.kind)?.props.warp as
    | {
        options?: readonly { value: string }[];
        visible?: (values: Record<string, unknown>) => boolean;
      }
    | undefined;
  return (
    !!warp?.options?.some((option) => option.value === 'perspective') &&
    (warp.visible?.(layer.props) ?? true)
  );
}

/** Whether a step is put in perspective by its picture's corners. */
const bends = (step: Step, kind: string) =>
  step.toolId === BOARD_TOOL || layerIs(kind, 'picture');

/** The step's box and first layer, and the size it draws at in pixels. */
function measured(
  photo: PhotoDocument,
  step: Step,
  frame: Size,
  cell: number,
  pictureAspect?: PictureAspect,
) {
  const tool = getTool(step.toolId);
  const [first] = tool ? materialize(tool, step) : [];
  // A layer of several things, as the one picture it bends as.
  if (first && step.toolId === BOARD_TOOL) {
    const box = bentBox(photo, step.id, frame);
    if (!box) return null;
    return {
      first,
      path: `${first.id}.placement`,
      box,
      size: {
        width: box.width * frame.width,
        height: box.height * frame.height,
      },
    };
  }
  const handles = first ? getLayerSpec(first.kind)?.handles : undefined;
  if (!first || handles?.type !== 'transform') return null;
  const placed = placedBox(step);
  let size: Size;
  if (placed) {
    const drawn = drawnPlacement(step, placed.box, frame, pictureAspect);
    size = {
      width: drawn.width * frame.width,
      height: drawn.height * frame.height,
    };
  } else {
    // Text at a set spot: a cell high, as wide as its letters.
    const aspect = drawnAspect(first, pictureAspect) || 1;
    size = { width: cell * aspect, height: cell };
  }
  return {
    first,
    path: placed?.path ?? `${first.id}.${handles.prop}`,
    box: placed?.box ?? null,
    size,
  };
}

/**
 * Layers put on the perspective grid's planes (Illustrator's Perspective
 * Selection tool dragging artwork onto a plane), all in one undo: each
 * drawn in perspective at its place. Pictures take corners; shapes, paths
 * and text a perspective envelope, their box the quad's bounds, turned and
 * slanted no more (a mirror stays). `frame` is the canvas in pixels.
 * Null when there is no grid or none could go on; else the ids put on.
 */
export function attachToPlane(
  photo: PhotoDocument,
  items: readonly PlanePlacement[],
  frame: Size,
  pictureAspect?: PictureAspect,
): Edit<string[]> | null {
  const grid = photo.layout?.perspective;
  if (!grid || !items.length) return null;
  const done: string[] = [];
  const makers = items.map((item) => (now: PhotoDocument) => {
    const step = now.steps.find((each) => each.id === item.id);
    if (!step || isStepLocked(now, step)) return null;
    const found = measured(now, step, frame, grid.cell, pictureAspect);
    if (!found) return null;
    const { first, size } = found;
    const ratio = size.height / (size.width || 1);
    const width =
      item.width ??
      (item.height !== undefined
        ? item.height / ratio
        : size.width / grid.cell);
    const height = item.height ?? width * ratio;
    if (!(width > 0 && height > 0)) return null;
    const quad = planeQuad(
      grid,
      item.plane,
      { x: item.x, y: item.y, width, height },
      item.depth ?? 0,
    );
    if (!quad) return null;
    let made: Edit<unknown> | null = null;
    if (bends(step, first.kind)) {
      // Mirrored, its own top left is another corner of the quad.
      const points = mirroredAs(found.box).flatMap((i) => [
        quad[i * 2] / frame.width,
        quad[i * 2 + 1] / frame.height,
      ]);
      const aspect = drawnAspect(first, pictureAspect);
      made = distortStep(now, step.id, points, frame, aspect || undefined);
    } else if (envelopes(first)) {
      made = enveloped(now, step, found, quad, frame);
    }
    if (made) done.push(step.id);
    return made;
  });
  const edit = chained(photo, makers);
  if (!edit || !done.length) return null;
  return { ...edit, label: 'Attach to perspective', result: done };
}

/** A shape, path or text on a quad of the canvas (pixels) by a perspective envelope. */
function enveloped(
  photo: PhotoDocument,
  step: Step,
  found: NonNullable<ReturnType<typeof measured>>,
  quad: number[],
  frame: Size,
): Edit | null {
  const { first, path, box } = found;
  const xs = quad.filter((_, i) => i % 2 === 0);
  const ys = quad.filter((_, i) => i % 2 === 1);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const bounds: Placement = {
    x: left / frame.width,
    y: top / frame.height,
    width: (Math.max(...xs) - left) / frame.width,
    height: (Math.max(...ys) - top) / frame.height,
    rotation: 0,
  };
  if (!(bounds.width > 0 && bounds.height > 0)) return null;
  // Text keeps its shape in the box: the envelope is of what it fills.
  const drawn = drawnPlacement(step, bounds, frame);
  const corners = [0, 1, 2, 3].map((i): [number, number] => [
    (quad[i * 2] / frame.width - drawn.x) / drawn.width,
    (quad[i * 2 + 1] / frame.height - drawn.y) / drawn.height,
  ]);
  const [tl, tr, br, bl] = mirroredAs(box).map((i) => corners[i]);
  const id = first.id;
  return editStepProps(photo, step.id, [
    [path, bounds],
    [`${id}.warp`, 'perspective'],
    [
      `${id}.warpMesh`,
      { columns: 2, rows: 2, points: [...tl, ...tr, ...bl, ...br] },
    ],
    ...(first.props.position !== undefined && first.props.position !== 'free'
      ? [[`${id}.position`, 'free'] as [string, unknown]]
      : []),
  ]);
}

/**
 * Layers taken off the grid (Illustrator's Release with Perspective): a
 * picture loses its corners, a shape, path or text its perspective
 * envelope, each left flat in the box it had. One undo; null when none
 * was in perspective.
 */
export function releasePerspective(
  photo: PhotoDocument,
  ids: readonly string[],
  frame: Size,
): Edit<string[]> | null {
  const done: string[] = [];
  const edit = chained(
    photo,
    ids.map((id) => (now: PhotoDocument) => {
      const step = now.steps.find((each) => each.id === id);
      if (!step || isStepLocked(now, step)) return null;
      const tool = getTool(step.toolId);
      const [first] = tool ? materialize(tool, step) : [];
      if (!first) return null;
      let made: Edit | null = null;
      if (bends(step, first.kind)) {
        made = pictureBox(now, id)?.corners
          ? distortStep(now, id, null, frame)
          : null;
      } else if (first.props.warp === 'perspective') {
        made = editStepProps(now, id, [[`${first.id}.warp`, 'none']]);
      }
      if (made) done.push(id);
      return made;
    }),
  );
  if (!edit || !done.length) return null;
  return { ...edit, label: 'Release with perspective', result: done };
}
