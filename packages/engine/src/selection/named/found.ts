import type { Rect, Size } from '../../core/types';

/*
 * Things in a photo found by their name (docs/build/items/A-05.md): the
 * model says once what is at each of its places (a box, and what is in it
 * as numbers), and a name in the same numbers is held against all of them.
 * So the photo is looked at once, whatever is asked of it after. Plain math.
 */

/** What the model saw: `count` boxes, 0–1 of the picture, and what is in each. */
export type SeenThings = {
  count: number;
  /** x, y, width, height of each. */
  boxes: Float32Array;
  /** What is in each, `numbers` of them, of length 1. */
  looks: Float32Array;
  numbers: number;
  /** How a likeness becomes a score, for each: added, then times. */
  shift: Float32Array;
  scale: Float32Array;
};

/** A thing found: where, and how sure the model is, 0–1. */
export type NamedThing = { box: Rect; sure: number };

/** The least a thing is sure of to be told: under it, most are other things. */
const LEAST = 0.15;
/** And the least of how sure the surest one is. */
const OF_BEST = 0.5;
/** Two boxes over each other by this are one thing, the surer told. */
const SAME = 0.5;
/** A box with this many of the others in it, each by this much of itself, is of the heap they are in, not one of them. */
const HEAP = 3;
const INSIDE = 0.85;
/** All but as many as anybody would count. */
const MOST = 100;

const area = ({ width, height }: Rect) => width * height;

/** What two boxes both have. */
function shared(a: Rect, b: Rect): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return Math.max(0, width) * Math.max(0, height);
}

/** How much of two boxes together both have. */
export function overlap(a: Rect, b: Rect): number {
  const both = shared(a, b);
  return both && both / (area(a) + area(b) - both);
}

/** `numbers` made of length 1, in place, each `every` of them. */
export function toLengthOne(numbers: Float32Array, every = numbers.length) {
  for (let at = 0; at < numbers.length; at += every) {
    let sum = 0;
    for (let i = at; i < at + every; i++) sum += numbers[i] * numbers[i];
    const by = 1 / (Math.sqrt(sum) || 1);
    for (let i = at; i < at + every; i++) numbers[i] *= by;
  }
  return numbers;
}

/** The things a name (`word`, of length 1) is of, the surest first; none when there is none. */
export function thingsNamed(
  seen: SeenThings,
  word: Float32Array,
): NamedThing[] {
  const { count, boxes, looks, numbers, shift, scale } = seen;
  const sure = new Float32Array(count);
  let best = 0;
  for (let i = 0; i < count; i++) {
    let like = 0;
    for (let k = 0, at = i * numbers; k < numbers; k++) {
      like += looks[at + k] * word[k];
    }
    sure[i] = 1 / (1 + Math.exp(-(like + shift[i]) * scale[i]));
    if (sure[i] > best) best = sure[i];
  }
  const least = Math.max(LEAST, best * OF_BEST);
  const order = Array.from({ length: count }, (_, i) => i)
    .filter((i) => sure[i] >= least)
    .sort((a, b) => sure[b] - sure[a]);
  const found: NamedThing[] = [];
  for (const i of order) {
    const [x, y, width, height] = boxes.subarray(i * 4, i * 4 + 4);
    const box = { x, y, width, height };
    // Cut off by the picture's edge, nothing of it is left.
    if (!area(box)) continue;
    if (found.some((each) => overlap(each.box, box) >= SAME)) continue;
    found.push({ box, sure: sure[i] });
    if (found.length === MOST) break;
  }
  return found.filter(
    ({ box }) =>
      found.filter(
        (other) =>
          other.box !== box &&
          shared(other.box, box) >= INSIDE * area(other.box),
      ).length < HEAP,
  );
}

/**
 * What the model gave, as it is kept: boxes on the picture instead of on
 * the square it was shown (the picture at its top left, `size` its shape),
 * those of nothing much left out.
 */
export function seenThings(
  given: {
    /** Middle x, y, width, height, 0–1 of the square. */
    boxes: Float32Array;
    looks: Float32Array;
    shift: Float32Array;
    scale: Float32Array;
    /** How much of a thing at all each is. */
    thing: Float32Array;
  },
  size: Size,
  most = KEPT,
): SeenThings {
  const count = given.thing.length;
  const numbers = given.looks.length / count;
  const kept = Array.from({ length: count }, (_, i) => i)
    .sort((a, b) => given.thing[b] - given.thing[a])
    .slice(0, most)
    .sort((a, b) => a - b);
  const side = Math.max(size.width, size.height);
  const boxes = new Float32Array(kept.length * 4);
  const looks = new Float32Array(kept.length * numbers);
  const shift = new Float32Array(kept.length);
  const scale = new Float32Array(kept.length);
  kept.forEach((i, at) => {
    const [x, y, w, h] = given.boxes.subarray(i * 4, i * 4 + 4);
    const inside = (from: number, to: number, by: number) => [
      Math.min(1, Math.max(0, (from * side) / by)),
      Math.min(1, Math.max(0, (to * side) / by)),
    ];
    const [left, right] = inside(x - w / 2, x + w / 2, size.width);
    const [top, bottom] = inside(y - h / 2, y + h / 2, size.height);
    boxes.set([left, top, right - left, bottom - top], at * 4);
    looks.set(
      given.looks.subarray(i * numbers, (i + 1) * numbers),
      at * numbers,
    );
    shift[at] = given.shift[i];
    scale[at] = given.scale[i];
  });
  toLengthOne(looks, numbers);
  return { count: kept.length, boxes, looks, numbers, shift, scale };
}

/** The places kept of a picture: any more change nothing that is found (docs/build/items/A-05.md). */
const KEPT = 600;
