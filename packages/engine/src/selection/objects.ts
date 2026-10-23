import type { Rect, Size, Stroke } from '../core/types';

/*
 * Select Objects around a promptable model (SAM): where it looks (a square
 * of the picture round the box), what it is asked (a box, points along the
 * strokes brushed over the thing) and what is kept of its answer (the most
 * likely of its masks, inside the box). Plain arithmetic, no canvas.
 */

/** Points taken along the strokes, at most. */
const MAX_POINTS = 16;
/** Room round the box the mask may keep, as a share of what the model saw. */
const ROOM = 0.01;
/** Room round the box the model sees, a share of the box's longer side each side. */
const CONTEXT = 0.25;
/** A view taking this share of the picture's longer side or more is the whole picture. */
const WHOLE = 0.6;

type Point = { x: number; y: number };

/**
 * Where the model looks for the thing in `box` (0–1 of a `size` picture):
 * a square of the picture's pixels round the box with room round it, inside
 * the picture where it fits, centered on it where it doesn't; the whole
 * picture, centered in a square, when that would take most of it. The
 * model's input is square: a picture squeezed into it is stretched (a long
 * one into a strip a few of its cells high, its mask then smeared across
 * rows), and a thing small in it is seen in few cells. In 0–1 units of the
 * picture; it may reach past its edges, where there is nothing.
 */
export function objectView(box: Rect, { width, height }: Size): Rect {
  const long = Math.max(width, height);
  const asked = Math.max(box.width * width, box.height * height, 1);
  const whole = asked * (1 + 2 * CONTEXT) >= long * WHOLE;
  const side = whole ? long : asked * (1 + 2 * CONTEXT);
  const along = (start: number, length: number) =>
    whole || side >= length
      ? (length - side) / 2
      : Math.min(length - side, Math.max(0, start));
  const x = along((box.x + box.width / 2) * width - side / 2, width);
  const y = along((box.y + box.height / 2) * height - side / 2, height);
  return {
    x: x / width,
    y: y / height,
    width: side / width,
    height: side / height,
  };
}

/** A box (0–1 of the picture) in 0–1 units of the `view` of it. */
export function inView(box: Rect, view: Rect): Rect {
  return {
    x: (box.x - view.x) / view.width,
    y: (box.y - view.y) / view.height,
    width: box.width / view.width,
    height: box.height / view.height,
  };
}

/** A point (0–1 of the picture) in 0–1 units of the `view` of it. */
export const pointInView = ({ x, y }: Point, view: Rect): Point => ({
  x: (x - view.x) / view.width,
  y: (y - view.y) / view.height,
});

/** Points (0–1) spread evenly along brush strokes, at most MAX_POINTS. */
export function strokePoints(strokes: readonly Stroke[] = []): Point[] {
  const all: Point[] = [];
  for (const { points } of strokes) {
    for (let i = 0; i + 1 < points.length; i += 2) {
      all.push({ x: points[i], y: points[i + 1] });
    }
  }
  if (all.length <= MAX_POINTS) return all;
  return Array.from(
    { length: MAX_POINTS },
    (_, i) => all[Math.round((i * (all.length - 1)) / (MAX_POINTS - 1))],
  );
}

/** Which of the model's masks to keep: the one it scores best. */
export function bestMask(scores: ArrayLike<number>): number {
  let best = 0;
  for (let i = 1; i < scores.length; i++) {
    if (scores[i] > scores[best]) best = i;
  }
  return best;
}

/**
 * The model's logits for one mask (`width` × `height`, over what it saw)
 * as likelihoods 0–1, nothing kept outside the box (in the same units,
 * with a little room).
 */
export function maskInBox(
  logits: Float32Array,
  width: number,
  height: number,
  box: Rect,
): Float32Array {
  const left = Math.floor((box.x - ROOM) * width);
  const right = Math.ceil((box.x + box.width + ROOM) * width);
  const top = Math.floor((box.y - ROOM) * height);
  const bottom = Math.ceil((box.y + box.height + ROOM) * height);
  const out = new Float32Array(width * height);
  for (let y = Math.max(0, top); y < Math.min(height, bottom); y++) {
    for (let x = Math.max(0, left); x < Math.min(width, right); x++) {
      const at = y * width + x;
      out[at] = 1 / (1 + Math.exp(-logits[at]));
    }
  }
  return out;
}
