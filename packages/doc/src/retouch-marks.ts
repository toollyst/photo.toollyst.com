import {
  isFlatPlane,
  layerKindOf,
  modelLooks,
  type PixelBox,
  type PlaneEdges,
  type Rect,
  SEARCH,
  type Size,
  type Stroke,
  strokeBounds,
  textureLooks,
} from '@photo/engine';

import type { Step } from './document';
import { holesOf } from './holes';
import { stepLayers } from './step-layers';

/*
 * Where a retouching layer changes the picture, and what of the picture it
 * reads for that, in boxes of its pixels, told from the document alone. Two
 * strokes may change places without the picture changing when neither is on
 * the other nor reads where it is; where they aren't, the later one belongs
 * over the earlier (`retouch-place.ts`). A box may be larger than what it is
 * of: that costs a layer more, never what was done.
 */

export type Marks = {
  painted: readonly PixelBox[];
  reads: readonly PixelBox[];
  /** It is worked out again whatever changes under it. */
  always?: true;
};

export const boxesMeet = (a: PixelBox, b: PixelBox): boolean =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

export const anyMeet = (
  some: readonly PixelBox[],
  others: readonly PixelBox[],
): boolean => some.some((a) => others.some((b) => boxesMeet(a, b)));

/** A box in 0–1 of the frame as pixels of it. */
export const inPixels = (box: Rect, { width, height }: Size): PixelBox => ({
  x: box.x * width,
  y: box.y * height,
  width: box.width * width,
  height: box.height * height,
});

/** Everything, for what reads who knows where. */
const wholeOf = ({ width, height }: Size): PixelBox => ({
  x: 0,
  y: 0,
  width,
  height,
});

/** What a stroke of `kind` changes and reads. */
export function strokeMarks(
  kind: string,
  stroke: Stroke,
  frame: Size,
  plane?: PlaneEdges,
): Marks {
  const { width, height } = frame;
  const box = strokeBounds(stroke, width, height);
  const painted = [box];
  if (kind === 'dodge') return { painted, reads: painted };
  const { from, points, fromTransform } = stroke;
  if (from) {
    if (fromTransform || (plane && !isFlatPlane(plane))) {
      return { painted, reads: [wholeOf(frame)] };
    }
    const by = {
      x: (from.x - points[0]) * width,
      y: (from.y - points[1]) * height,
    };
    return {
      painted,
      reads: [{ ...box, x: box.x + by.x, y: box.y + by.y }],
    };
  }
  // It looks for a place round it.
  const brush = (stroke.size / 100) * Math.min(width, height);
  return { painted, reads: [padded(box, Math.ceil(brush * SEARCH))] };
}

export const padded = (box: PixelBox, by: number): PixelBox => ({
  x: box.x - by,
  y: box.y - by,
  width: box.width + 2 * by,
  height: box.height + 2 * by,
});

/** What the model looks at to fill a hole whose box is `box`, a pixel more each way for how the engine rounds. */
export const looksFrom = (box: PixelBox, { width, height }: Size): PixelBox =>
  padded(modelLooks(box, width, height), 1);

/** What a retouching layer changes and reads; null for any other layer. */
export function marksOf(step: Step, frame: Size): Marks | null {
  const kind = layerKindOf(step.toolId);
  const props = stepLayers(step)?.[0]?.props;
  if (!kind || !props) return null;
  const plane = props.planeTop
    ? { top: props.planeTop, bottom: props.planeBottom }
    : undefined;
  if (kind === 'inpaint') {
    const holes = holesOf(step, frame);
    const painted = holes.map(({ box }) => box);
    if (props.fill === 'model') {
      return { painted, reads: painted.map((box) => looksFrom(box, frame)) };
    }
    return {
      painted,
      reads: painted.map((box) => textureLooks(box, Number(props.around) || 2)),
      always: true,
    };
  }
  if (kind === 'patch') {
    const painted = holesOf(step, frame).map(({ box }) => box);
    if (plane && !isFlatPlane(plane as PlaneEdges)) {
      return { painted, reads: [wholeOf(frame)] };
    }
    const short = Math.min(frame.width, frame.height) / 100;
    const [dx, dy] = [Number(props.byX) * short, Number(props.byY) * short];
    const away = painted.map((box) => ({
      ...box,
      x: box.x + dx,
      y: box.y + dy,
    }));
    return props.mode === 'patch'
      ? { painted, reads: away }
      : { painted: [...painted, ...away], reads: painted };
  }
  if (!Array.isArray(props.strokes)) return null;
  const each = (props.strokes as Stroke[])
    .filter(({ erase }) => !erase)
    .map((stroke) =>
      strokeMarks(kind, stroke, frame, plane as PlaneEdges | undefined),
    );
  return {
    painted: each.flatMap(({ painted }) => painted),
    reads: each.flatMap(({ reads }) => reads),
  };
}
