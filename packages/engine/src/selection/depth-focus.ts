import type { Rect } from '../core/types';
import { type DepthMap, NO_DEPTH } from './depth';

/*
 * What a blur by depth keeps in focus, told from the depth alone: where a
 * person pressed, what is in a box they drew, or, with nothing said, the
 * nearest thing toward the picture's middle. Counted over what shows: the
 * map is read where the photo's crops and turns put it (`depthOn`), so who
 * was cropped off is never what it is focused on, and reach and fade are
 * shares of the depth that shows, or a close crop's background would hardly
 * be blurred. No subject is looked for. Plain arithmetic.
 */

/** What is in focus, on the photo's own scale (0 its nearest, 100 its farthest): `range` either side of `focus`, all blurred `fade` past that. */
export type DepthFocus = { focus: number; range: number; fade: number };

/** The nearest and the farthest that show, a hundredth of the picture left out at each end. */
export type DepthSpan = { near: number; far: number };

/** The least that is in focus either side, and how much further all is blurred: of the depth that shows, %. */
const LEAST = 15;
const FADE = 30;
/** The share of the picture at each end left out of its span. */
const ENDS = 0.01;
/** Of the nearer part, the depths left out at each end: a few cells are off. */
const EDGES = 0.05;
const BINS = 64;
/** How wide the picture's middle weighs, a share of its sides. */
const MIDDLE = 0.3;

const hundredths = (value: number) => Math.round(value * 100) / 100;

/** The value `share` of the way up sorted ones. */
const partOf = (sorted: Float32Array, share: number) => {
  const at = share * (sorted.length - 1);
  const low = Math.floor(at);
  const high = Math.min(sorted.length - 1, low + 1);
  return sorted[low] + (sorted[high] - sorted[low]) * (at - low);
};

const shown = (data: Float32Array) =>
  data.filter((depth) => depth !== NO_DEPTH).sort();

/** From how near to how far what shows is; all of the scale when there is next to nothing between them. */
export function spanOf({ data }: Pick<DepthMap, 'data'>): DepthSpan {
  const sorted = shown(data);
  if (!sorted.length) return { near: 0, far: 100 };
  const near = partOf(sorted, ENDS);
  const far = partOf(sorted, 1 - ENDS);
  return far - near < 0.5 ? { near: 0, far: 100 } : { near, far };
}

/** The depth that parts what is weighed best in two, the nearer and the farther (Otsu). */
function parted(depths: Float32Array, weights: Float32Array): number {
  const bins = new Float64Array(BINS);
  let all = 0;
  for (let i = 0; i < depths.length; i++) {
    const at = Math.min(BINS - 1, Math.floor((depths[i] / 100) * BINS));
    bins[at] += weights[i];
    all += weights[i];
  }
  const middle = (bin: number) => ((bin + 0.5) / BINS) * 100;
  let mean = 0;
  for (let k = 0; k < BINS; k++) mean += (bins[k] / all) * middle(k);
  let [under, sum, best, at] = [0, 0, -1, 0];
  for (let k = 0; k < BINS - 1; k++) {
    under += bins[k] / all;
    sum += (bins[k] / all) * middle(k);
    const apart =
      (mean * under - sum) ** 2 / Math.max(1e-9, under * (1 - under));
    if (apart > best) [best, at] = [apart, middle(k)];
  }
  return at;
}

/**
 * What to focus on when a person hasn't said, or what is in the box they
 * drew (0–1 of the picture): of the depths there, those toward its middle
 * weighing more, the nearer part, between two of its depths. What shows
 * between a thing's parts is the farther one, and isn't in it.
 */
export function focusIn(map: DepthMap, box?: Rect): DepthFocus {
  const { near, far } = spanOf(map);
  const scale = (far - near) / 100;
  const { x, y, width, height } = box ?? { x: 0, y: 0, width: 1, height: 1 };
  const depths: number[] = [];
  const weights: number[] = [];
  const left = Math.max(0, Math.floor(x * map.width));
  const top = Math.max(0, Math.floor(y * map.height));
  const right = Math.min(
    map.width,
    Math.max(left + 1, Math.ceil((x + width) * map.width)),
  );
  const bottom = Math.min(
    map.height,
    Math.max(top + 1, Math.ceil((y + height) * map.height)),
  );
  for (let row = top; row < bottom; row++) {
    const down = (row + 0.5) / map.height;
    const v = (down - y - height / 2) / (height || 1);
    for (let column = left; column < right; column++) {
      const depth = map.data[row * map.width + column];
      if (depth === NO_DEPTH) continue;
      const across = (column + 0.5) / map.width;
      const u = (across - x - width / 2) / (width || 1);
      depths.push(Math.min(100, Math.max(0, (depth - near) / scale)));
      weights.push(Math.exp(-(u * u + v * v) / (2 * MIDDLE * MIDDLE)));
    }
  }
  if (!depths.length)
    return { focus: near, range: LEAST * scale, fade: FADE * scale };
  const all = Float32Array.from(depths);
  const sorted = Float32Array.from(all).sort();
  const isOne =
    !!box && partOf(sorted, 1 - EDGES) - partOf(sorted, EDGES) <= 2 * LEAST;
  const to = isOne ? 100 : parted(all, Float32Array.from(weights));
  // The bin's middle is what it was parted at: its own depths are in it.
  const nearer = sorted.filter((depth) => depth <= to);
  const from = partOf(nearer.length ? nearer : sorted, EDGES);
  const until = partOf(nearer.length ? nearer : sorted, 1 - EDGES);
  return {
    focus: hundredths(near + ((from + until) / 2) * scale),
    range: hundredths(Math.max(LEAST, (until - from) / 2) * scale),
    fade: hundredths(FADE * scale),
  };
}

/** The depth at a place (0–1): the middle one of the cells round it; null where nothing of the photo is. */
export function depthNear(
  { width, height, data }: DepthMap,
  { x, y }: { x: number; y: number },
): number | null {
  const column = Math.min(width - 1, Math.max(0, Math.floor(x * width)));
  const row = Math.min(height - 1, Math.max(0, Math.floor(y * height)));
  const round: number[] = [];
  for (let j = Math.max(0, row - 1); j <= Math.min(height - 1, row + 1); j++) {
    for (
      let i = Math.max(0, column - 1);
      i <= Math.min(width - 1, column + 1);
      i++
    ) {
      const depth = data[j * width + i];
      if (depth !== NO_DEPTH) round.push(depth);
    }
  }
  return round.length ? partOf(Float32Array.from(round).sort(), 0.5) : null;
}

/** Room round a depth pressed on, of what shows (%): its cells aren't all as deep. */
const ROOM = 2;

/**
 * The focus put on a depth, its reach as it was; or, `widen`, reaching from
 * what was in focus to that depth too.
 */
export function focusAt(
  map: DepthMap,
  now: DepthFocus,
  depth: number,
  widen = false,
): DepthFocus {
  const { near, far } = spanOf(map);
  const room = ((far - near) / 100) * ROOM;
  if (!widen) {
    return {
      ...now,
      focus: hundredths(depth),
      range: hundredths(Math.max(room, now.range)),
    };
  }
  const from = Math.max(0, Math.min(now.focus - now.range, depth - room));
  const to = Math.min(100, Math.max(now.focus + now.range, depth + room));
  return {
    ...now,
    focus: hundredths((from + to) / 2),
    range: hundredths((to - from) / 2),
  };
}
