import { placementBox } from '../../core/geometry';
import { type Polyline, polylineOf } from '../../core/path-walk';
import type { Placement, Size } from '../../core/types';
import type { PathData } from '../../core/vector-path';
import { isOnPath, isVertical } from './layout';

/*
 * Illustrator's area type and threaded text: wrapped text whose lines run
 * inside a shape of its own (`areaPath`, in its box) rather than its whole
 * box, and on into more boxes (`frames`) when the first is full. Each line
 * gets a slot: where it starts, how long it may be and how far down,
 * in one of the frames. Pure geometry; the plan lays the letters in.
 */

/** A frame text runs in, as the plan sets its text: around (cx, cy), turned by `angle`. */
export type FlowFrame = {
  cx: number;
  cy: number;
  width: number;
  height: number;
  angle: number;
};

/** Where one line goes: in frame `frame`, from `x` for `width`, its top at `top` (the frame's own units, its middle at 0, 0). */
export type FlowSlot = {
  frame: number;
  x: number;
  top: number;
  width: number;
};

/** The most lines flowed text is laid out in. */
const MAX_SLOTS = 4000;

const pathOf = (value: unknown): PathData =>
  Array.isArray(value) ? (value as PathData) : [];

const framesOf = (value: unknown): Placement[] =>
  Array.isArray(value) ? (value as Placement[]) : [];

/**
 * Whether text flows: wrapped in a box of its own, horizontal, in a shape
 * of its own or on into more boxes.
 */
export const isFlowed = (props: Record<string, unknown>) =>
  props.repeat !== true &&
  props.position === 'free' &&
  props.fit === 'wrap' &&
  !isOnPath(props) &&
  !isVertical(props) &&
  (pathOf(props.areaPath).length > 0 || framesOf(props.frames).length > 0);

/** The frames text flows through in `image`: its own box, then the rest in order. */
export function flowFrames(
  props: Record<string, unknown>,
  image: Size,
): FlowFrame[] {
  return [props.placement as Placement, ...framesOf(props.frames)].map(
    (placement) => placementBox(placement, image),
  );
}

/**
 * Where a closed outline is crossed across, at height `y`: the stretches
 * inside it, left to right (even-odd, so a hole is outside).
 */
function insideAt(outlines: Polyline[], y: number): [number, number][] {
  const crossings: number[] = [];
  for (const { xs, ys } of outlines) {
    for (let i = 0; i < xs.length - 1; i++) {
      const [y0, y1] = [ys[i], ys[i + 1]];
      if (y0 === y1 || y < Math.min(y0, y1) || y >= Math.max(y0, y1)) continue;
      crossings.push(xs[i] + ((y - y0) / (y1 - y0)) * (xs[i + 1] - xs[i]));
    }
  }
  crossings.sort((a, b) => a - b);
  const stretches: [number, number][] = [];
  for (let i = 0; i + 1 < crossings.length; i += 2) {
    stretches.push([crossings[i], crossings[i + 1]]);
  }
  return stretches;
}

/** Where two lists of stretches overlap. */
function overlap(a: [number, number][], b: [number, number][]) {
  const out: [number, number][] = [];
  for (const [a0, a1] of a) {
    for (const [b0, b1] of b) {
      const left = Math.max(a0, b0);
      const right = Math.min(a1, b1);
      if (right > left) out.push([left, right]);
    }
  }
  return out;
}

/**
 * The widest stretch inside `outlines` all the way down a line from `top`
 * to `bottom`, `pad` in from its ends; null when there is none.
 */
export function spanInside(
  outlines: Polyline[],
  top: number,
  bottom: number,
  pad = 0,
): [number, number] | null {
  const nudge = (bottom - top) * 1e-3;
  const heights = [top + nudge, (top + bottom) / 2, bottom - nudge];
  let room = insideAt(outlines, heights[0]);
  for (const y of heights.slice(1)) room = overlap(room, insideAt(outlines, y));
  let best: [number, number] | null = null;
  for (const [left, right] of room) {
    const inner: [number, number] = [left + pad, right - pad];
    if (inner[1] <= inner[0]) continue;
    if (!best || inner[1] - inner[0] > best[1] - best[0]) best = inner;
  }
  return best;
}

/**
 * The slots lines flow into, top to bottom in each frame and frame after
 * frame: `pitch` apart, `pad` in from the frame's edges; in the first
 * frame, inside `area` (0–1 of its box) when there is one. A line too
 * short for `least` is passed over.
 */
export function flowSlots(
  frames: readonly FlowFrame[],
  area: PathData,
  { pitch, pad, least }: { pitch: number; pad: number; least: number },
): FlowSlot[] {
  const slots: FlowSlot[] = [];
  if (!(pitch > 0)) return slots;
  frames.forEach((frame, index) => {
    const { width, height } = frame;
    const outlines =
      index === 0 && area.length
        ? area.flatMap((subpath) => {
            const line = polylineOf({ ...subpath, closed: true }, (p) => ({
              x: (p.x - 0.5) * width,
              y: (p.y - 0.5) * height,
            }));
            return line ? [line] : [];
          })
        : null;
    for (
      let top = -height / 2 + pad;
      top + pitch <= height / 2 - pad + 1e-6 && slots.length < MAX_SLOTS;
      top += pitch
    ) {
      const span = outlines
        ? spanInside(outlines, top, top + pitch, pad)
        : ([-width / 2 + pad, width / 2 - pad] as [number, number]);
      if (!span || span[1] - span[0] < least) continue;
      slots.push({ frame: index, x: span[0], top, width: span[1] - span[0] });
    }
  });
  return slots;
}

/**
 * A point in frame `frame`'s own units in the first frame's (where the
 * plan sets the text), and how that frame is turned from the first.
 */
export function inFirstFrame(
  frames: readonly FlowFrame[],
  frame: number,
  x: number,
  y: number,
): { x: number; y: number; turn: number } {
  const [first] = frames;
  const own = frames[frame];
  if (frame === 0) return { x, y, turn: 0 };
  // Onto the picture, then into the first frame's turned units.
  const px = own.cx + x * Math.cos(own.angle) - y * Math.sin(own.angle);
  const py = own.cy + x * Math.sin(own.angle) + y * Math.cos(own.angle);
  const dx = px - first.cx;
  const dy = py - first.cy;
  return {
    x: dx * Math.cos(first.angle) + dy * Math.sin(first.angle),
    y: -dx * Math.sin(first.angle) + dy * Math.cos(first.angle),
    turn: own.angle - first.angle,
  };
}
