import {
  type Affine,
  type Area,
  type AreaModify,
  type AreaShape,
  isAreaKept,
  type PathData,
  pathExtent,
  type Rect,
  type Size,
  type Stroke,
} from '@photo/engine';
import { boundsOf } from '../canvas/canvas-turn';
import { type PictureAspect, placedItem, showsThrough } from '../canvas/layout';
import type { PhotoDocument, Step } from '../document';
import { isThing } from '../layers/draws';
import { turnedBounds, unionOf } from '../layers/transform';
import { WHOLE } from '../mask/mask-pixels';
import {
  BOARD_TOOL,
  groupChain,
  groupSteps,
  isStepOn,
  ownStepOf,
} from '../read';
import { stepLayers } from '../step-layers';
import { drawnArea, layersDrawn } from './area-drawn';

/*
 * Where things are, told from the document alone, before anything is drawn:
 * the box round a selection, and the box round what of a layer shows, with
 * its masks. Never smaller than it is: where the document doesn't say (a
 * mask a model finds, a gradient, what a layer is clipped by), it is all of
 * the picture. In 0–1 units of the picture.
 */

type Layers = Pick<PhotoDocument, 'steps' | 'groups'>;

/** Where two boxes meet; null where they don't. */
export function meetOf(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  return right > x && bottom > y
    ? { x, y, width: right - x, height: bottom - y }
    : null;
}

/** A box grown each side by a share (%) of the picture's shorter side; less than 0 leaves it. */
function grown(box: Rect, by: number, frame: Size): Rect {
  const reach = (Math.max(0, by) * Math.min(frame.width, frame.height)) / 100;
  const [x, y] = [reach / frame.width, reach / frame.height];
  return {
    x: box.x - x,
    y: box.y - y,
    width: box.width + 2 * x,
    height: box.height + 2 * y,
  };
}

/** A soft edge fades to nothing seen (a byte or so) this many times its feather out. */
const FADES = 1.1;

/** The box round what brush strokes paint; null when they only erase. */
function strokesBox(
  strokes: readonly Pick<Stroke, 'points' | 'size' | 'erase'>[],
  frame: Size,
): Rect | null {
  return unionOf(
    strokes.flatMap(({ points, size, erase }) => {
      if (erase || points.length < 2) return [];
      let [left, top, right, bottom] = [
        Number.POSITIVE_INFINITY,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
      ];
      for (let i = 0; i + 1 < points.length; i += 2) {
        left = Math.min(left, points[i]);
        right = Math.max(right, points[i]);
        top = Math.min(top, points[i + 1]);
        bottom = Math.max(bottom, points[i + 1]);
      }
      const line = {
        x: left,
        y: top,
        width: right - left,
        height: bottom - top,
      };
      return [grown(line, size / 2, frame)];
    }),
  );
}

function shapeBox(shape: AreaShape, frame: Size): Rect | null {
  switch (shape.kind) {
    case 'rect':
    case 'ellipse':
    case 'radial':
      return shape.rect;
    case 'lasso':
      return pathExtent(shape.path);
    case 'paint':
      return strokesBox(shape.strokes, frame);
    case 'pixels':
      return shape.bounds ?? WHOLE;
    case 'area':
      return partsBox(shape.area, frame);
    case 'moved': {
      const box = partsBox(shape.area, frame);
      return box && boundsOf(box, shape.matrix as Affine);
    }
    default:
      return WHOLE;
  }
}

/** How far a change takes a selection out, in % of the shorter side. */
function reachOf(change: AreaModify): number {
  switch (change.kind) {
    case 'expand':
    case 'border':
      return change.amount;
    case 'edge':
      return change.move;
    default:
      return 0;
  }
}

function partsBox(area: Area, frame: Size): Rect | null {
  if (area.invert || area.shown) return WHOLE;
  let box: Rect | null = null;
  for (const { op, shape } of area.parts) {
    // What is taken away is still in the box.
    if (op === 'subtract') continue;
    const own = shapeBox(shape, frame);
    if (op === 'intersect') box = box && own && meetOf(box, own);
    else box = unionOf([box, own].filter((each) => each !== null));
  }
  if (!box) return null;
  let made: Rect = box;
  for (const change of area.modify ?? []) {
    made = grown(made, reachOf(change), frame);
    if (change.kind === 'edge' && change.strokes?.length) {
      const painted = strokesBox(
        change.strokes.map((stroke) => ({ ...stroke, erase: false })),
        frame,
      );
      if (painted) made = unionOf([made, painted]) ?? made;
    }
  }
  return grown(made, area.feather * FADES, frame);
}

/** The same as `areaBox`, off the picture too: where a crop left it. */
export function wholeAreaBox(as: Area, frame: Size): Rect | null | undefined {
  const area = drawnArea(as);
  if (!area) return null;
  return isAreaKept(area) ? partsBox(area, frame) : undefined;
}

/**
 * The box round all a selection covers on a picture `frame` big, soft edge
 * and all: null when none of it is on the picture; undefined for one that
 * looks at the picture, where only its drawing tells.
 */
export function areaBox(as: Area, frame: Size): Rect | null | undefined {
  const box = wholeAreaBox(as, frame);
  return box && meetOf(box, WHOLE);
}

/** The box a mask (a layer's props) lets show; all of the picture where the document doesn't say. */
function maskBox(props: Readonly<Record<string, unknown>>, frame: Size): Rect {
  if (props.maskInvert || Number(props.maskDensity ?? 100) < 100) return WHOLE;
  const soft = (box: Rect) =>
    grown(box, (Number(props.maskFeather) || 0) * FADES, frame);
  switch (props.mask) {
    case 'rect':
    case 'ellipse':
      return soft(props.maskArea as Rect);
    case 'path':
      return soft(pathExtent(props.maskPath as PathData));
    case 'brush':
      return soft(strokesBox(props.maskStrokes as Stroke[], frame) ?? EMPTY);
    case 'pixels':
      return soft(props.maskBounds as Rect);
    case 'area': {
      const area = props.maskSelection as Area | null;
      const box = area && areaBox(area, frame);
      return box === undefined ? WHOLE : soft(box ?? EMPTY);
    }
    default:
      return WHOLE;
  }
}

const EMPTY: Rect = { x: 0, y: 0, width: 0, height: 0 };

/** The box round what one thing draws, whatever hides of it. */
function drawnBox(
  photo: Layers,
  step: Step,
  frame: Size,
  pictureAspect?: PictureAspect,
): Rect | null {
  const placed = placedItem(photo, step, frame, pictureAspect);
  if (placed) return turnedBounds(placed.box, frame);
  const [layer] = stepLayers(step) ?? [];
  return layer?.kind === 'paint' && !showsThrough(photo, step)
    ? strokesBox(layer.props.strokes as Stroke[], frame)
    : WHOLE;
}

const propsOf = (step: Step | undefined) => {
  const [layer] = (step && layersDrawn(step)) ?? [];
  return layer?.props;
};

/**
 * The box round what shows of a layer (a step, or a layer's own step for all
 * that is on it): what it draws, through its mask and those of the layers it
 * is on. Null when nothing of it is on the picture.
 */
export function shownBox(
  photo: Layers,
  step: Step,
  frame: Size,
  pictureAspect?: PictureAspect,
): Rect | null {
  const boards = groupChain(photo.groups, step.groupId);
  const [own] = boards;
  const things =
    step.toolId === BOARD_TOOL && own
      ? groupSteps(photo, own).filter(
          (each) => isThing(photo, each) && isStepOn(photo, each, own),
        )
      : [step];
  const drawn = unionOf(
    things.flatMap((each) => {
      const box = drawnBox(photo, each, frame, pictureAspect);
      const props = propsOf(each);
      // On a layer that moves what is on it, its mask is of that picture.
      const seen =
        box && props && !showsThrough(photo, each)
          ? meetOf(box, maskBox(props, frame))
          : box;
      return seen ? [seen] : [];
    }),
  );
  let box = drawn && meetOf(drawn, WHOLE);
  for (const id of boards) {
    const props = propsOf(ownStepOf(photo, id));
    if (box && props) box = meetOf(box, maskBox(props, frame));
  }
  return box;
}
