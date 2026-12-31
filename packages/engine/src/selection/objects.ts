import {
  type NamedBox,
  OBJECT_TAKES,
  type ObjectTake,
} from '../core/area/area';
import { modelView } from '../core/model-view';
import { FULL_RECT } from '../core/place/geometry';
import type { Rect, Size, Stroke } from '../core/types';
import { markStroke, type SpreadStroke } from './spread/strokes';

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

/*
 * The model answers how likely a cell is the thing, not how much of it is:
 * well inside one it says 90 to 99%, by its pattern of cells. Read as it
 * is, a thing taken out let 3% of what is behind it through, in dots. So
 * what is likely enough is all of it, and what isn't, none; between them
 * is its edge. Measured on 80 photos with their true cutouts
 * (docs/build/items/S-29.md): the edge is nearer to the true one too.
 */
const NONE = 0.25;
const ALL = 0.75;

/** How much of a cell is the thing, 0–1, by the model's logit. */
const shareOf = (logit: number) =>
  Math.min(1, Math.max(0, (1 / (1 + Math.exp(-logit)) - NONE) / (ALL - NONE)));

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

/** A thing looked at with others is this much smaller at the most, in what the model sees, than alone. */
const SHARED = 2;

/**
 * Where the model looks for each of many things: those near one another in
 * one view, for a look is the slow part (on a processor, 13 seconds) and
 * finding each in it is not. A thing is no more than `SHARED` times smaller
 * there than in a view of its own: measured on 45 things with their true
 * outlines, it is found as well (docs/build/items/A-05.md).
 */
export function objectViews(boxes: readonly Rect[], size: Size): Rect[] {
  const { width, height } = size;
  const own = boxes.map((box) => objectView(box, size));
  const side = (view: Rect) =>
    Math.max(view.width * width, view.height * height);
  const views: Rect[] = [];
  const left = new Set(boxes.keys());
  // The largest first: what lies about it is seen with it.
  const order = [...left].sort((a, b) => side(own[b]) - side(own[a]));
  for (const first of order) {
    if (!left.delete(first)) continue;
    let [all, view, least] = [boxes[first], own[first], side(own[first])];
    const together = [first];
    const away = (i: number) =>
      Math.hypot(
        (boxes[i].x - boxes[first].x) * width,
        (boxes[i].y - boxes[first].y) * height,
      );
    for (const i of [...left].sort((a, b) => away(a) - away(b))) {
      const both = around(all, boxes[i]);
      const longer = Math.max(both.width * width, both.height * height, 1);
      // As much room round them as the largest alone has.
      const room = (CONTEXT * longest(boxes[first], size)) / longer;
      const seen = modelView(both, size, { room, whole: WHOLE });
      const smallest = Math.min(least, side(own[i]));
      if (side(seen) > SHARED * smallest) continue;
      [all, view, least] = [both, seen, smallest];
      together.push(i);
      left.delete(i);
    }
    for (const i of together) views[i] = view;
  }
  return views;
}

/** The things of a name on the picture, each with where the model looks for it: by all of them, so one left out changes nothing for the rest. */
export function thingsSeen(
  boxes: readonly NamedBox[],
  size: Size,
): { box: Rect; off: boolean; view: Rect }[] {
  const things = boxes.flatMap(({ off, x, y, width, height }) => {
    const left = Math.max(0, x);
    const top = Math.max(0, y);
    const box = {
      x: left,
      y: top,
      width: Math.min(1, x + width) - left,
      height: Math.min(1, y + height) - top,
    };
    return box.width > 0 && box.height > 0 ? [{ box, off: !!off }] : [];
  });
  const views = objectViews(
    things.map(({ box }) => box),
    size,
  );
  return things.map((thing, i) => ({ ...thing, view: views[i] }));
}

const longest = (box: Rect, { width, height }: Size) =>
  Math.max(box.width * width, box.height * height);

/** The box round two. */
function around(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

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
 * as shares of its cells, 0–1, nothing kept outside the box (in the same
 * units, with a little room).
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
      out[at] = shareOf(logits[at]);
    }
  }
  return out;
}

/** Where the model looks for the thing at a point: the whole picture, once for every point. */
export const pointView = (size: Size): Rect => objectView(FULL_RECT, size);

/**
 * What the model says is at a point: its three masks, a byte a cell (how
 * much of it is the thing), on a `width` × `height` grid over `view` (what it looked at, 0–1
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
  /** How sure the model is of each, 0–1; one kept before this was told has none. */
  scores?: number[];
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
        const value = 255 * shareOf(logits[k * cells + at]);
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
    scores: found.map(({ score }) => score),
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

/** Points along a stroke brushed over a thing: more tell the model no more, and lead it astray. */
const ALONG = 3;
/** Strokes of the other kind that are told of, the last ones. */
const OTHERS = 8;

/** Points at even steps of a stroke's length, from end to end; its middle for one. */
function pointsAlong(points: readonly number[], count: number): Point[] {
  const at = (i: number): Point => ({ x: points[i * 2], y: points[i * 2 + 1] });
  const last = points.length / 2 - 1;
  const far = [0];
  for (let i = 1; i <= last; i++) {
    far.push(
      far[i - 1] + Math.hypot(at(i).x - at(i - 1).x, at(i).y - at(i - 1).y),
    );
  }
  if (!far[last]) return [at(0)];
  return Array.from({ length: count }, (_, k) => {
    const to = far[last] * (count > 1 ? k / (count - 1) : 0.5);
    const i = Math.max(
      1,
      far.findIndex((each) => each >= to),
    );
    const t = (to - far[i - 1]) / (far[i] - far[i - 1] || 1);
    const [from, on] = [at(i - 1), at(i)];
    return { x: from.x + (on.x - from.x) * t, y: from.y + (on.y - from.y) * t };
  });
}

/**
 * What the model is asked for the thing under the last of `strokes`: points
 * along it, and the middle of those before it that did the other thing,
 * which it is not (`not`). In 0–1 units of the picture.
 */
export function strokeAsk(strokes: readonly SpreadStroke[]): {
  is: Point[];
  not: Point[];
} {
  const stroke = strokes[strokes.length - 1];
  return {
    is: pointsAlong(stroke.points, ALONG),
    not: strokes
      .filter(({ erase }) => !erase !== !stroke.erase)
      .slice(-OTHERS)
      .flatMap(({ points }) => pointsAlong(points, 1)),
  };
}

/** A stroke on the grid of an answer. */
function strokeOnGrid(
  stroke: SpreadStroke,
  { width, height, view }: ObjectAnswers,
  size: Size,
  into: Uint8Array,
) {
  const wide = view.width * size.width;
  const high = view.height * size.height;
  const points = stroke.points.map((value, i) =>
    i % 2 ? (value - view.y) / view.height : (value - view.x) / view.width,
  );
  const share = Math.min(size.width, size.height) / Math.min(wide, high);
  markStroke(
    { points, size: stroke.size * share },
    { width, height },
    1,
    { left: 0, top: 0, right: width, bottom: height },
    into,
  );
}

/**
 * The thing under the last of `strokes`, of the model's three answers about
 * it (`strokeAsk`): the one that covers most of the stroke and least of
 * those that did the other thing, as sure as the model is of it; of some
 * about as good the largest, and to take away the smallest. That leaves
 * something of what was brushed in before, or, where nothing was, half of
 * what is selected (`selected`, on the answer's grid): a bag painted away
 * takes no one with it. Null when none is right: only what was painted then.
 */
export function underStroke(
  answers: ObjectAnswers,
  strokes: readonly SpreadStroke[],
  size: Size,
  selected: Uint8Array | null,
): Uint8ClampedArray | null {
  const { masks, width, height, scores } = answers;
  const stroke = strokes[strokes.length - 1];
  const painted = new Uint8Array(width * height);
  strokeOnGrid(stroke, answers, size, painted);
  // Those that did the other thing, each and all of them.
  const others = strokes
    .filter(({ erase }) => !erase !== !stroke.erase)
    .map((each) => {
      const grid = new Uint8Array(width * height);
      strokeOnGrid(each, answers, size, grid);
      return grid;
    });
  const against = new Uint8Array(width * height);
  for (const each of others) {
    for (let i = 0; i < each.length; i++) against[i] |= each[i];
  }
  const share = (mask: Uint8ClampedArray, of: Uint8Array) => {
    let [both, all] = [0, 0];
    for (let i = 0; i < of.length; i++) {
      if (!of[i]) continue;
      all++;
      if (mask[i] >= 128) both++;
    }
    return all ? both / all : 0;
  };
  /** Whether taking it away leaves nothing of what is there. */
  const takesAll = (mask: Uint8ClampedArray) =>
    others.length
      ? others.every((each) => share(mask, each) >= 0.5)
      : !!selected && share(mask, selected) >= 0.5;
  const fits = masks.map((mask, k) =>
    stroke.erase && takesAll(mask)
      ? Number.NEGATIVE_INFINITY
      : share(mask, painted) - share(mask, against) + (scores?.[k] ?? 0),
  );
  const best = Math.max(...fits);
  if (best === Number.NEGATIVE_INFINITY) return null;
  const near = fits.map((fit) => best - fit <= NEAR + 1e-3);
  // The smallest is first.
  return masks[stroke.erase ? near.indexOf(true) : near.lastIndexOf(true)];
}

/** Which cells of an answer's grid are selected on a mask (a byte a pixel) of the picture: 1 each. */
export function maskOnGrid(
  mask: Uint8Array,
  size: Size,
  { width, height, view }: ObjectAnswers,
): Uint8Array {
  const grid = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const v = Math.floor(
      (view.y + ((y + 0.5) / height) * view.height) * size.height,
    );
    if (v < 0 || v >= size.height) continue;
    for (let x = 0; x < width; x++) {
      const u = Math.floor(
        (view.x + ((x + 0.5) / width) * view.width) * size.width,
      );
      if (u < 0 || u >= size.width) continue;
      if (mask[v * size.width + u] >= 128) grid[y * width + x] = 1;
    }
  }
  return grid;
}
