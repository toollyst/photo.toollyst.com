import {
  applyAffine,
  FULL_RECT,
  fitAspect,
  parseAspect,
  pixelRect,
  type Rect,
  type Size,
  sameData,
  straightenedSize,
  turnedSize,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import type { PhotoDocument, SetFrame, Step } from '../document';
import { CROP_TOOL, TURN_TOOL } from '../photo/photo-side';
import { isStepOn, zoneSpans } from '../read';
import { sizeAfter } from './canvas-change';
import {
  boundsOf,
  type CanvasTurn,
  close,
  turnIn,
  turnLinear,
} from './canvas-turn';
import { NOT_TURNED, type Turn } from './turn';

/*
 * A crop's frame when the photo under it is turned: it keeps the pixels it
 * kept. Turned by quarters or mirrored, the frame goes with the photo; for
 * a tilt it stays upright, as large as it was and round the same place,
 * smaller where the tilted photo ends. What it was set to, and at what
 * tilt, is kept on the step (`Step.frame`), so each tilt is worked out from
 * that: put level again it is that frame, however far it leaned between.
 */

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

/** How the photo is turned under its crop. */
type Under = { turn: Turn; edges: string };

/** The least of itself a frame is left when its middle comes near the photo's edge. */
const LEAST = 0.1;

/** The photo's crop, the last there is, what turns the photo right under it, and what is under both. */
function cropOver(photo: Steps) {
  const [start, end] = zoneSpans(photo).canvas;
  const on = photo.steps
    .slice(start, end)
    .filter((step) => isStepOn(photo, step));
  const at = on.findLastIndex(({ toolId }) => toolId === CROP_TOOL);
  if (at < 0) return null;
  const turns = on[at - 1]?.toolId === TURN_TOOL;
  return {
    crop: on[at],
    turn: turns ? on[at - 1] : null,
    below: on.slice(0, turns ? at - 1 : at),
  };
}

function underOf(step: Step | null): Under {
  const tool = getTool(TURN_TOOL);
  if (!step || !tool) return { turn: NOT_TURNED, edges: 'crop' };
  const { rotate, flipH, flipV, angle, edges } = valuesOf(tool, step);
  return {
    turn: {
      rotate: Number(rotate),
      flipH: !!flipH,
      flipV: !!flipV,
      angle: Number(angle),
    },
    edges: String(edges),
  };
}

/** The quarters and mirrors of a turn, as canvas a b c d on pixels. */
function quarters({ rotate, flipH, flipV }: Turn) {
  const [a, b, c, d] = turnLinear({ mirror: false, degrees: rotate });
  const [x, y] = [flipH ? -1 : 1, flipV ? -1 : 1];
  return [a * x, b * x, c * y, d * y] as const;
}

/** `4:5` for 5:4; any other word as it is. */
export const swappedAspect = (aspect: string): string => {
  const [width, height] = aspect.split(':');
  return height ? `${height}:${width}` : aspect;
};

/** The frame a crop keeps of a `size` picture, 0–1 of it: its area, shrunk to its ratio. */
export const shownFrame = (area: Rect, aspect: string, size: Size): Rect =>
  fitAspect(area, parseAspect(aspect), size);

/**
 * A frame set at one tilt, at another: its middle over the same place of
 * the photo (`size`, before the tilt), as large, and smaller by its own
 * ratio where that goes past what the tilt leaves of the photo.
 */
function atTilt(
  { area, angle, edges }: SetFrame,
  to: { angle: number; edges: string },
  size: Size,
): Rect {
  const was = straightened(size, angle, edges);
  const is = straightened(size, to.angle, to.edges);
  const [width, height] = [area.width * was.width, area.height * was.height];
  const linear = turnLinear({ mirror: false, degrees: to.angle - angle });
  const [cx, cy] = applyAffine(
    [...linear, 0, 0],
    (area.x + area.width / 2 - 0.5) * was.width,
    (area.y + area.height / 2 - 0.5) * was.height,
  );
  const [halfW, halfH] = [is.width / 2, is.height / 2];
  const least = Math.min(LEAST, halfW / width, halfH / height);
  // Its middle, as near where it was as leaves something of it.
  const near = (at: number, half: number, side: number) => {
    const most = half - (side * least) / 2;
    return Math.min(most, Math.max(-most, at));
  };
  const [x, y] = [near(cx, halfW, width), near(cy, halfH, height)];
  const part = Math.min(
    1,
    (2 * (halfW - Math.abs(x))) / width,
    (2 * (halfH - Math.abs(y))) / height,
  );
  const next = {
    x: (x + halfW - (width * part) / 2) / is.width,
    y: (y + halfH - (height * part) / 2) / is.height,
    width: (width * part) / is.width,
    height: (height * part) / is.height,
  };
  // Within the photo to the last digit: rounded in, never out.
  const left = Math.max(0, close(next.x));
  const top = Math.max(0, close(next.y));
  return {
    x: left,
    y: top,
    width: Math.min(1 - left, close(next.width)),
    height: Math.min(1 - top, close(next.height)),
  };
}

const straightened = (size: Size, angle: number, edges: string): Size =>
  angle ? straightenedSize(size, angle, edges) : size;

const valuesIn = ({ values }: Step) => ({
  area: values.area as Rect,
  aspect: String(values.aspect ?? 'free'),
});

/** A frame (0–1) once the picture it is on is turned by quarters or mirrored. */
function turnedRect(area: Rect, by: CanvasTurn): Rect {
  const made = boundsOf({ ...area, x: area.x - 0.5, y: area.y - 0.5 }, [
    ...turnLinear(by),
    0,
    0,
  ]);
  return {
    x: close(made.x + 0.5),
    y: close(made.y + 0.5),
    width: close(made.width),
    height: close(made.height),
  };
}

const turnedSet = (
  { area, angle, edges }: SetFrame,
  by: CanvasTurn,
): SetFrame => ({
  area: turnedRect(area, by),
  angle: by.mirror ? 0 - angle : angle,
  edges,
});

/** The whole pixels a frame leaves of a picture. */
const pixelsOf = (area: Rect, aspect: string, size: Size) =>
  pixelRect(shownFrame(area, aspect, size), size);

/**
 * A crop's frame turned by quarters or mirrored with its picture (`size`
 * before), leaving the very pixels it left: where its sides fall between
 * two, they are rounded another way once turned, so it is moved by less
 * than one, round the middle of those.
 */
function turnedFrame(
  { area, aspect }: { area: Rect; aspect: string },
  size: Size,
  by: CanvasTurn,
): Rect {
  const lies = by.degrees % 180 !== 0;
  const to = lies ? { width: size.height, height: size.width } : size;
  const held = lies ? swappedAspect(aspect) : aspect;
  const next = turnedRect(area, by);
  const { x, y, width, height } = pixelsOf(area, aspect, size);
  const left = turnedRect(
    {
      x: x / size.width,
      y: y / size.height,
      width: width / size.width,
      height: height / size.height,
    },
    by,
  );
  const wanted = {
    x: Math.round(left.x * to.width),
    y: Math.round(left.y * to.height),
    width: lies ? height : width,
    height: lies ? width : height,
  };
  if (sameData(pixelsOf(next, held, to), wanted)) return next;
  const shown = shownFrame(next, held, to);
  return {
    x: (wanted.x + wanted.width / 2) / to.width - shown.width / 2,
    y: (wanted.y + wanted.height / 2) / to.height - shown.height / 2,
    width: shown.width,
    height: shown.height,
  };
}

/** What a crop keeps, as it was set. */
const setOf = (step: Step) => [
  step.values.area ?? null,
  String(step.values.aspect ?? 'free'),
];

/** The crop with another frame, `frame` what it was set to when that isn't it. */
function withFrame(step: Step, values: Step['values'], frame?: SetFrame): Step {
  const { frame: _was, ...rest } = step;
  return {
    ...rest,
    values: { ...step.values, ...values },
    ...(frame ? { frame } : {}),
  };
}

/**
 * The steps `after` an edit of `before`, its crop's frame kept on what it
 * was on when the edit turned the photo under it. A frame the edit set
 * itself is where it says, and is what was set from then on. `source` is
 * the photo's size.
 */
export function keepFrame(before: Steps, after: Steps, source: Size): Step[] {
  const { steps } = after;
  const is = cropOver(after);
  const was = cropOver(before);
  if (!is || !was || is.crop.id !== was.crop.id) return steps;
  const put = (crop: Step) =>
    steps.map((step) => (step === is.crop ? crop : step));
  if (!sameData(setOf(is.crop), setOf(was.crop))) {
    // Set anew; one put back with what it was set to keeps that.
    return is.crop.frame && is.crop.frame === was.crop.frame
      ? put(withFrame(is.crop, {}))
      : steps;
  }
  const [from, to] = [underOf(was.turn), underOf(is.turn)];
  if (sameData(from, to)) return steps;
  const taken = sizeAfter(before, was.below, source);
  if (!taken || !sameData(taken, sizeAfter(after, is.below, source))) {
    return steps;
  }
  const { area: kept, aspect } = valuesIn(is.crop);
  const area = kept ?? FULL_RECT;
  const lying = turnedSize(taken, from.turn.rotate);
  const upright = turnedSize(taken, to.turn.rotate);
  const level = straightened(lying, from.turn.angle, from.edges);
  // The quarters first: the frame turns whole, whatever tilt it was set at.
  const [a, b, c, d] = quarters(from.turn);
  const [e, f, g, h] = quarters(to.turn);
  const by = turnIn([
    e * a + g * c,
    f * a + h * c,
    e * b + g * d,
    f * b + h * d,
  ]);
  if (!by) return steps;
  const held = by.degrees % 180 ? swappedAspect(aspect) : aspect;
  const { angle } = to.turn;
  const seen = by.mirror ? 0 - from.turn.angle : from.turn.angle;
  if (angle === seen && (from.edges === to.edges || !angle)) {
    // It leans as it did: what it left is what is left, to the pixel.
    const next = {
      area: turnedFrame({ area, aspect }, level, by),
      aspect: held,
    };
    const was = is.crop.frame;
    return put(withFrame(is.crop, next, was && turnedSet(was, by)));
  }
  const set: SetFrame = is.crop.frame ?? {
    area: shownFrame(area, aspect, level),
    angle: from.turn.angle,
    edges: from.edges,
  };
  const turned = turnedSet(set, by);
  const back = turned.angle === angle && (turned.edges === to.edges || !angle);
  return put(
    withFrame(
      is.crop,
      {
        area: back
          ? turned.area
          : atTilt(turned, { angle, edges: to.edges }, upright),
        aspect: held,
      },
      back ? undefined : turned,
    ),
  );
}
