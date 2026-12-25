import { OBJECT_TAKES, type ObjectTake } from '../core/area';
import { FULL_RECT } from '../core/geometry';
import { modelView } from '../core/model-view';
import type { Rect, Size, Stroke } from '../core/types';

export { inView, pointInView } from '../core/model-view';

/*
 * Select Objects around a promptable model (SAM): where it looks (a square
 * of the picture round the box), what it is asked (a box, points along the
 * strokes brushed over the thing) and what is kept of its answer (the most
 * likely of its masks, inside the box). Asked by one point it looks at the
 * whole picture, and all three masks are kept: a shirt, who wears it, and
 * between are each what the hand may mean. Plain arithmetic, no canvas.
 */

/** Points taken along the strokes, at most. */
const MAX_POINTS = 16;
/** Room round the box the mask may keep, as a share of what the model saw. */
const ROOM = 0.01;
/** Room round the box the model sees, a share of the box's longer side each side. */
const CONTEXT = 0.25;
/** A view taking this share of the picture's longer side or more is the whole picture. */
const WHOLE = 0.6;
/** Answers this near the likeliest one's score are about as likely. */
const NEAR = 0.1;
/** Answers this much the same (their overlap over both) are one. */
const ALIKE = 0.95;

type Point = { x: number; y: number };

/**
 * Where the model looks for the thing in `box` (0–1 of a `size` picture):
 * a square of the picture's pixels round the box with room round it, inside
 * the picture where it fits, centered on it where it doesn't; the whole
 * picture, centered in a square, when that would take most of it
 * (`modelView`: SAM takes pictures padded to its square, never squeezed).
 * In 0–1 units of the picture; it may reach past its edges, where there is
 * nothing.
 */
export const objectView = (box: Rect, size: Size): Rect =>
  modelView(box, size, { room: CONTEXT, whole: WHOLE });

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

/** Where the model looks for the thing at a point: the whole picture, once for every point. */
export const pointView = (size: Size): Rect => objectView(FULL_RECT, size);

/**
 * What the model says is at a point: its three masks, a byte of likelihood
 * a cell, on a `width` × `height` grid over `view` (what it looked at, 0–1
 * of the picture; it may reach past its edges), the smallest first
 * (`OBJECT_TAKES`).
 */
export type ObjectAnswers = {
  width: number;
  height: number;
  view: Rect;
  masks: Uint8ClampedArray[];
  /** The box of each on the picture, 0–1; null where no cell is in it by half. */
  boxes: (Rect | null)[];
  /** The one it starts with: the largest of those about as likely as the likeliest. */
  first: ObjectTake;
  /** Those that differ, the smallest first: of answers about the same, one. */
  takes: ObjectTake[];
};

/** The decoder's `logits` (three masks one after another) and `scores` as answers. */
export function objectAnswers(
  logits: Float32Array,
  scores: ArrayLike<number>,
  width: number,
  height: number,
  view: Rect,
): ObjectAnswers {
  const cells = width * height;
  // The cells over the picture: past it there is nothing to select.
  const on = (at: number, start: number, length: number, count: number) =>
    start + ((at + 1) / count) * length > 1e-9 &&
    start + (at / count) * length < 1 - 1e-9;
  const columns = Array.from({ length: width }, (_, x) =>
    on(x, view.x, view.width, width),
  );
  const rows = Array.from({ length: height }, (_, y) =>
    on(y, view.y, view.height, height),
  );
  const found = OBJECT_TAKES.map((_, k) => {
    const mask = new Uint8ClampedArray(cells);
    let area = 0;
    let [left, top, right, bottom] = [width, height, -1, -1];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const at = y * width + x;
        const value = 255 / (1 + Math.exp(-logits[k * cells + at]));
        mask[at] = value;
        if (value < 127.5 || !columns[x] || !rows[y]) continue;
        area++;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = y;
      }
    }
    return {
      mask,
      area,
      score: scores[k],
      box: area
        ? cellsBox(left, top, right, bottom, width, height, view)
        : null,
    };
  }).sort((a, b) => a.area - b.area);

  const inside = (mask: Uint8ClampedArray, x: number, y: number) =>
    columns[x] && rows[y] && mask[y * width + x] >= 128;
  const alike = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
    let [both, either] = [0, 0];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const [p, q] = [inside(a, x, y), inside(b, x, y)];
        if (p && q) both++;
        if (p || q) either++;
      }
    }
    return !either || both / either >= ALIKE;
  };
  // Which each stands for: itself, or the smaller one it is about the same as.
  const stands: number[] = [];
  found.forEach(({ mask, area }, k) => {
    const last = stands[k - 1];
    stands.push(
      last !== undefined && area && alike(found[last].mask, mask) ? last : k,
    );
  });
  const best = Math.max(...found.map(({ score }) => score));
  let first = 0;
  found.forEach(({ score }, k) => {
    // Told apart to the thousandth: 0.8 − 0.7 is 0.1.
    if (best - score <= NEAR + 1e-3) first = k;
  });
  return {
    width,
    height,
    view,
    masks: found.map(({ mask }) => mask),
    boxes: found.map(({ box }) => box),
    first: OBJECT_TAKES[stands[first]],
    takes: OBJECT_TAKES.filter((_, k) => stands[k] === k && found[k].area > 0),
  };
}

/** The box of cells over `view`, 0–1 of the picture, on it. */
function cellsBox(
  left: number,
  top: number,
  right: number,
  bottom: number,
  width: number,
  height: number,
  view: Rect,
): Rect {
  const on = (value: number) =>
    Math.round(Math.min(1, Math.max(0, value)) * 1e6) / 1e6;
  const x = on(view.x + (left / width) * view.width);
  const y = on(view.y + (top / height) * view.height);
  return {
    x,
    y,
    width: on(view.x + ((right + 1) / width) * view.width - x),
    height: on(view.y + ((bottom + 1) / height) * view.height - y),
  };
}

/** One of the answers: the one asked for, or the one it starts with. */
export function answerOf(
  { masks, boxes, first }: ObjectAnswers,
  take: ObjectTake | undefined,
): { take: ObjectTake; mask: Uint8ClampedArray; box: Rect | null } {
  const taken = take ?? first;
  const k = OBJECT_TAKES.indexOf(taken);
  return { take: taken, mask: masks[k], box: boxes[k] };
}
