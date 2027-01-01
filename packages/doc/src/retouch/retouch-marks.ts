import {
  copiedThrough,
  isFlatPlane,
  landsFrom,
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
import { holesOf, unionBox } from '../area/holes';
import type { Step } from '../document';
import { stepLayers } from '../step-layers';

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

/** What a stroke of `kind` changes and reads. `elsewhere`: what it copies is another photo's. */
export function strokeMarks(
  kind: string,
  stroke: Stroke,
  frame: Size,
  plane?: PlaneEdges,
  elsewhere = false,
): Marks {
  const { width, height } = frame;
  const box = strokeBounds(stroke, width, height);
  const painted = [box];
  if (kind === 'dodge' || kind === 'liquify' || kind === 'rub') {
    return { painted, reads: painted };
  }
  const { from, points, fromTransform } = stroke;
  if (from) {
    // A healing one meets the color round it.
    if (elsewhere) return { painted, reads: kind === 'heal' ? [box] : [] };
    if (plane && !isFlatPlane(plane)) {
      return { painted, reads: [wholeOf(frame)] };
    }
    if (fromTransform) {
      const go = copiedThrough(stroke, frame);
      const lands = go && landsFrom(box, go, frame);
      return { painted, reads: lands ? [lands] : [] };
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

/** Whether what a copying layer's strokes copy is another photo's. */
export const copiesElsewhere = ({ photos }: Record<string, unknown>) =>
  Array.isArray(photos) && photos.length > 0;

export const padded = (box: PixelBox, by: number): PixelBox => ({
  x: box.x - by,
  y: box.y - by,
  width: box.width + 2 * by,
  height: box.height + 2 * by,
});

/** What the model looks at to fill a hole whose box is `box`, a pixel more each way for how the engine rounds. */
export const looksFrom = (box: PixelBox, { width, height }: Size): PixelBox =>
  padded(modelLooks(box, width, height), 1);

/** What is lifted made larger (%, below 0 mirrored) and turned (°, clockwise). */
export type Turned = { scaleX: number; scaleY: number; turn: number };

/**
 * The box round where what is in `box` lands, `by` (% of the shorter side)
 * away, made larger and turned about its middle: anywhere in the box, as
 * that is weighed by what is in it.
 */
export function landsOn(
  box: PixelBox,
  by: { x: number; y: number },
  { scaleX = 100, scaleY = 100, turn = 0 }: Partial<Turned>,
  frame: Size,
): PixelBox {
  const short = Math.min(frame.width, frame.height) / 100;
  const [dx, dy] = [by.x * short, by.y * short];
  if (scaleX === 100 && scaleY === 100 && turn % 360 === 0) {
    return { ...box, x: box.x + dx, y: box.y + dy };
  }
  const angle = (turn * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const corners = [
    [box.x, box.y],
    [box.x + box.width, box.y],
    [box.x, box.y + box.height],
    [box.x + box.width, box.y + box.height],
  ];
  const lands = corners.flatMap(([x, y]) =>
    corners.map(([mx, my]) => {
      const [ax, ay] = [((x - mx) * scaleX) / 100, ((y - my) * scaleY) / 100];
      return [mx + dx + cos * ax - sin * ay, my + dy + sin * ax + cos * ay];
    }),
  );
  const [xs, ys] = [0, 1].map((k) => lands.map((at) => at[k]));
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** What lifting what is in `box` and putting it down `there` changes and reads: where it was too when it is filled (`leaves`), `spare` (% of the shorter side) more round it. */
export function liftMarks(
  box: PixelBox,
  there: PixelBox,
  leaves: boolean,
  spare: number,
  frame: Size,
): Marks {
  if (!leaves) return { painted: [there], reads: [box] };
  const hole = padded(
    box,
    (spare * Math.min(frame.width, frame.height)) / 100 + 1,
  );
  return { painted: [hole, there], reads: [looksFrom(hole, frame)] };
}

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
    const boxes = holesOf(step, frame).map(({ box }) => box);
    // What is lifted turns about the middle of all of it.
    const painted =
      props.mode === 'patch' || !boxes.length ? boxes : [unionBox(boxes)];
    if (plane && !isFlatPlane(plane as PlaneEdges)) {
      return { painted, reads: [wholeOf(frame)] };
    }
    const by = { x: Number(props.byX), y: Number(props.byY) };
    const lifts = props.mode !== 'patch';
    const as = lifts
      ? {
          scaleX: Number(props.scaleX),
          scaleY: Number(props.scaleY),
          turn: Number(props.turn),
        }
      : {};
    const each = painted.map((box) => {
      const there = landsOn(box, by, as, frame);
      return lifts
        ? liftMarks(
            box,
            there,
            props.mode === 'move',
            Number(props.spare),
            frame,
          )
        : { painted: [box], reads: [there] };
    });
    return {
      painted: each.flatMap((marks) => marks.painted),
      reads: each.flatMap((marks) => marks.reads),
    };
  }
  // What is moved is moved all over.
  if (kind === 'puppet' || kind === 'perspective-warp') {
    return { painted: [wholeOf(frame)], reads: [wholeOf(frame)] };
  }
  if (!Array.isArray(props.strokes)) return null;
  const each = (props.strokes as Stroke[])
    .filter(({ erase }) => !erase)
    .map((stroke) =>
      strokeMarks(
        kind,
        stroke,
        frame,
        plane as PlaneEdges | undefined,
        copiesElsewhere(props),
      ),
    );
  return {
    painted: each.flatMap(({ painted }) => painted),
    reads: each.flatMap(({ reads }) => reads),
  };
}
