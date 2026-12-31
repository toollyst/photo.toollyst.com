import { boxMean } from '../core/pixels/box-blur';

/*
 * Where a face's skin has small marks, to heal them one by one: each stands
 * out in how much light it takes, round, on skin that is even about it. What
 * takes green and hardly any red is blood under the skin (a pimple, a sore);
 * what takes red as well is pigment (a mole, a freckle), which is the
 * person's own and stays unless it is asked for. When in doubt it is left:
 * a mark missed is one more press, an eyelash healed is a face changed.
 * Pure, on a grid of the face.
 */

/** Pimples and sores, or moles and freckles. */
export type BlemishKind = 'sore' | 'mole';

/** A mark: its middle and its width in cells of the grid, how far it stands out (0 and up), what it is, and whether it is as small as a freckle. */
export type Blemish = {
  x: number;
  y: number;
  size: number;
  strength: number;
  kind: BlemishKind;
  fine: boolean;
  /** How sure it is no grain and no part of something busy: 1 and up. */
  sure: number;
};

/** The marks looked for, from the smallest: their blur's reach, as a share of the face's size. */
const SCALES = [0.0035, 0.0055, 0.0085, 0.013];
/** What is round a mark is read this many times as far. */
const ROUND = 2.6;
/** How far a mark's edge is, in its blur's reach. */
const EDGE = 1.5;
/** The least a mark stands out at the highest sensitivity, and at the lowest: in natural logs of light. */
const FAINT = 0.025;
const CLEAR = 0.15;
/** How much more than what is about it a mark stands out. */
const ABOVE = 3;
/** And than the grain of the picture and the pores do, in their usual spread: of so many places one stands out by four by chance. */
const GRAIN = 4.5;
/** How much of the two above is enough, at the highest sensitivity and at the lowest. */
const UNSURE = 0.65;
const SURE = 1.6;
/** How much less a mark falls off one way than the other: a crease does hardly at all along it. */
const LONG = 0.4;
/** What a mark takes of red, for what it takes of green: over this it is pigment. */
const PIGMENT = 0.4;
/** Drawn or worn, not grown: a mark that takes this much more than the skin round it is no pimple. */
const WORN = 0.75;
/** So many marks of one's own, and more of them than not, are freckles. */
const FRECKLES = 12;
/** Skin is about the color of the rest of the face: what is this far from it (natural logs of green to red) is something in front of it. */
const OTHER = 0.45;
/** Red this near its end (0–1) says nothing of what takes it: such a mark is left. */
const BLOWN = 0.96;

/** What was taken of the light that leaves so much, 0–255. */
const TAKES = Float32Array.from(
  { length: 256 },
  (_, level) => -Math.log((level + 4) / 259),
);

const DIRECTIONS = Array.from({ length: 8 }, (_, i) => {
  const turn = (i * Math.PI) / 4;
  return [Math.cos(turn), Math.sin(turn)] as const;
});

/** How sure a mark must be, at a sensitivity 0–100. */
const surenessOf = (sensitivity: number) =>
  SURE + ((UNSURE - SURE) * Math.min(100, Math.max(0, sensitivity))) / 100;

/** The usual color of the skin: how much more it takes of green than of red. */
function middleOf(green: Float32Array, red: Float32Array, mask: Float32Array) {
  const some: number[] = [];
  const every = Math.max(1, Math.floor(green.length / 20_000));
  for (let i = 0; i < green.length; i += every) {
    if (mask[i]) some.push(green[i] - red[i]);
  }
  some.sort((a, b) => a - b);
  return some[some.length >> 1] ?? 0;
}

/** How far these usually are from 0, in Gaussian terms, whatever a few of them are. */
function spreadOf(values: Float32Array, mask: Float32Array): number {
  const some: number[] = [];
  const every = Math.max(1, Math.floor(values.length / 20_000));
  for (let i = 0; i < values.length; i += every) {
    if (mask[i]) some.push(Math.abs(values[i]));
  }
  some.sort((a, b) => a - b);
  return 1.4826 * (some[some.length >> 1] ?? 0);
}

/** How far a mark must stand out, at a sensitivity 0–100. */
export const blemishStep = (sensitivity: number) =>
  CLEAR * (FAINT / CLEAR) ** (Math.min(100, Math.max(0, sensitivity)) / 100);

/** How far the two boxes reach that stand for a Gaussian of `sigma`. */
const reachOf = (sigma: number) =>
  Math.max(1, Math.round((Math.sqrt(6 * sigma * sigma + 1) - 1) / 2));

/** How much of what is round each cell is skin. */
function skinRound(
  mask: Float32Array,
  width: number,
  height: number,
  sigma: number,
) {
  const of = mask.slice();
  for (let pass = 0; pass < 2; pass++) {
    boxMean(of, width, height, reachOf(sigma));
  }
  return of;
}

/** The mean of what is round each cell, of skin alone (`of`: `skinRound`). */
function smooth(
  values: Float32Array,
  mask: Float32Array,
  of: Float32Array,
  width: number,
  height: number,
  sigma: number,
) {
  const sum = new Float32Array(values.length);
  for (let i = 0; i < sum.length; i++) sum[i] = values[i] * mask[i];
  for (let pass = 0; pass < 2; pass++) {
    boxMean(sum, width, height, reachOf(sigma));
  }
  for (let i = 0; i < sum.length; i++) {
    sum[i] = of[i] > 0.02 ? sum[i] / of[i] : 0;
  }
  return sum;
}

/** The same at one cell: two boxes over each other weigh as a tent does. */
function smoothAt(
  values: Float32Array,
  mask: Float32Array,
  width: number,
  height: number,
  sigma: number,
  x: number,
  y: number,
) {
  const reach = 2 * reachOf(sigma);
  let sum = 0;
  let of = 0;
  for (let dy = -reach; dy <= reach; dy++) {
    const row = Math.min(height - 1, Math.max(0, y + dy)) * width;
    const down = reach + 1 - Math.abs(dy);
    for (let dx = -reach; dx <= reach; dx++) {
      const at = row + Math.min(width - 1, Math.max(0, x + dx));
      const weight = down * (reach + 1 - Math.abs(dx)) * mask[at];
      sum += values[at] * weight;
      of += weight;
    }
  }
  return of ? sum / of : 0;
}

/**
 * Those of a face's marks that stand out enough at a sensitivity 0–100. On
 * a face of freckles the small ones among them are too, whatever light is
 * on them.
 */
export function blemishesAt<B extends Blemish>(
  marks: readonly B[],
  sensitivity: number,
): B[] {
  const step = blemishStep(sensitivity);
  const least = surenessOf(sensitivity);
  const seen = marks.filter(
    ({ strength, sure }) => strength >= step && sure >= least,
  );
  const own = seen.filter(({ kind }) => kind === 'mole').length;
  if (own < FRECKLES || own <= seen.length - own) return seen;
  return seen.map((mark) =>
    mark.fine ? { ...mark, kind: 'mole' as const } : mark,
  );
}

/** The skin on a grid: how much light it takes of green and of red, where it is (0 or 1), and where a mark may be. */
type Plane = {
  width: number;
  height: number;
  skin: Float32Array;
  mask: Float32Array;
  green: Float32Array;
  red: Float32Array;
};

/** Values on a grid `by` times as coarse, each cell the mean of its skin. */
function coarser(
  values: Float32Array,
  skin: Float32Array,
  width: number,
  height: number,
  by: number,
) {
  const across = Math.ceil(width / by);
  const down = Math.ceil(height / by);
  const sum = new Float32Array(across * down);
  const of = new Float32Array(across * down);
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / by) * across;
    for (let x = 0; x < width; x++) {
      const at = y * width + x;
      if (!skin[at]) continue;
      const to = row + Math.floor(x / by);
      sum[to] += values[at];
      of[to] += 1;
    }
  }
  for (let i = 0; i < sum.length; i++) if (of[i]) sum[i] /= of[i];
  for (let i = 0; i < of.length; i++) of[i] = of[i] ? 1 : 0;
  return { values: sum, skin: of, width: across, height: down };
}

/** The plane at half its size: what is large needs no more. */
function halved({ width, height, skin, mask, green, red }: Plane): Plane {
  const half = (values: Float32Array) =>
    coarser(values, skin, width, height, 2);
  const its = half(green);
  return {
    width: its.width,
    height: its.height,
    skin: its.skin,
    mask: half(mask).values,
    green: its.values,
    red: half(red).values,
  };
}

/** How much coarser what is far round a mark is read. */
const FAR = 4;

/** The marks of one size on a plane, in its cells. */
function marksOf(
  { width, height, skin, mask, green, red }: Plane,
  {
    sigma,
    step,
    tone,
    fine,
  }: { sigma: number; step: number; tone: number; fine: boolean },
): (Blemish & { reach: number })[] {
  const count = width * height;
  const found: (Blemish & { reach: number })[] = [];
  const wide = sigma * ROUND;
  const near = smooth(
    green,
    skin,
    skinRound(skin, width, height, sigma),
    width,
    height,
    sigma,
  );
  const round = smooth(
    green,
    skin,
    skinRound(skin, width, height, wide),
    width,
    height,
    wide,
  );
  const stands = new Float32Array(count);
  const busy = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    stands[i] = skin[i] ? near[i] - round[i] : 0;
    busy[i] = Math.abs(stands[i]);
  }
  const grain = GRAIN * spreadOf(stands, skin);
  const least = Math.max(step, UNSURE * grain);
  const far4 = coarser(busy, skin, width, height, FAR);
  const about = smooth(
    far4.values,
    far4.skin,
    skinRound(far4.skin, far4.width, far4.height, (sigma * 7) / FAR),
    far4.width,
    far4.height,
    (sigma * 7) / FAR,
  );
  const aboutAt = (x: number, y: number) =>
    about[Math.floor(y / FAR) * far4.width + Math.floor(x / FAR)];
  const r = Math.max(1, Math.round(sigma));
  const far = sigma * 2.4;
  const room = Math.ceil(far) + 1;
  for (let y = room; y < height - room; y++) {
    for (let x = room; x < width - room; x++) {
      const at = y * width + x;
      const here = stands[at];
      if (here < least || mask[at] < 0.5) continue;
      const above = aboutAt(x, y) * ABOVE;
      if (here < above * UNSURE) continue;
      let top = true;
      for (let dy = -r; dy <= r && top; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (stands[at + dy * width + dx] > here) {
            top = false;
            break;
          }
        }
      }
      if (!top) continue;
      const bend = (by: number) =>
        2 * here - stands[at + by * r] - stands[at - by * r];
      const [xx, yy] = [bend(1), bend(width)];
      const xy = (bend(width + 1) - bend(width - 1)) / 4;
      const mean = (xx + yy) / 2;
      const apart = Math.hypot((xx - yy) / 2, xy);
      if (mean - apart < LONG * (mean + apart)) continue;
      // Round: whichever way, it is over a little farther on. A hair, a
      // wrinkle and the edge of a shadow go on.
      const round8 = DIRECTIONS.map(
        ([dx, dy]) =>
          stands[Math.round(y + dy * far) * width + Math.round(x + dx * far)] /
          here,
      );
      if (round8.some((on) => on > 0.6)) continue;
      if ([0, 1, 2, 3].some((i) => Math.min(round8[i], round8[i + 4]) > 0.28)) {
        continue;
      }
      const roundRed = smoothAt(red, skin, width, height, wide, x, y);
      if (Math.abs(round[at] - roundRed - tone) > OTHER) continue;
      const nearRed = smoothAt(red, skin, width, height, sigma, x, y);
      const takesRed = (nearRed - roundRed) / here;
      const own =
        takesRed > PIGMENT || here > WORN || roundRed < -Math.log(BLOWN);
      found.push({
        x,
        y,
        size: sigma * EDGE * 2,
        strength: here,
        kind: own ? 'mole' : 'sore',
        fine,
        sure: here / Math.max(grain, above, 1e-6),
        reach: sigma * EDGE,
      });
    }
  }
  return found;
}

/**
 * All marks of a face, however faint (`blemishesAt`), the most standing out first: `data` its picture on
 * the grid (RGBA), `mask` where it is skin (0–1), `face` its size in cells.
 */
export function findBlemishes(
  data: Uint8ClampedArray,
  {
    width,
    height,
    mask,
    face,
  }: { width: number; height: number; mask: Float32Array; face: number },
): Blemish[] {
  const count = width * height;
  const skin = new Float32Array(count);
  const green = new Float32Array(count);
  const red = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    skin[i] = mask[i] > 0 ? 1 : 0;
    red[i] = TAKES[data[i * 4]];
    green[i] = TAKES[data[i * 4 + 1]];
  }
  const step = blemishStep(100);
  const tone = middleOf(green, red, skin);
  const whole: Plane = { width, height, skin, mask, green, red };
  const half = halved(whole);
  const found = SCALES.flatMap((scale) => {
    const sigma = scale * face;
    if (sigma < 0.7) return [];
    const fine = scale < SCALES[2];
    if (fine || sigma < 4) return marksOf(whole, { sigma, step, tone, fine });
    return marksOf(half, { sigma: sigma / 2, step, tone, fine }).map(
      (mark) => ({
        ...mark,
        x: 2 * mark.x + 0.5,
        y: 2 * mark.y + 0.5,
        size: 2 * mark.size,
        reach: 2 * mark.reach,
      }),
    );
  });
  // One mark is seen at several sizes: the one it stands out most at.
  found.sort((a, b) => b.strength - a.strength);
  const kept: typeof found = [];
  for (const each of found) {
    const taken = kept.some(
      (other) =>
        Math.hypot(other.x - each.x, other.y - each.y) <
        Math.max(other.reach, each.reach) * 1.3,
    );
    if (!taken) kept.push(each);
  }
  return kept.map(({ reach: _, ...mark }) => mark);
}
