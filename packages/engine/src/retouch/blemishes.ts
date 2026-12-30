import { boxMean } from '../core/box-blur';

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
  const every = Math.max(1, Math.floor(green.length / 40_000));
  for (let i = 0; i < green.length; i += every) {
    if (mask[i]) some.push(green[i] - red[i]);
  }
  some.sort((a, b) => a - b);
  return some[some.length >> 1] ?? 0;
}

/** How far these usually are from 0, in Gaussian terms, whatever a few of them are. */
function spreadOf(values: Float32Array, mask: Float32Array): number {
  const some: number[] = [];
  const every = Math.max(1, Math.floor(values.length / 40_000));
  for (let i = 0; i < values.length; i += every) {
    if (mask[i]) some.push(Math.abs(values[i]));
  }
  some.sort((a, b) => a - b);
  return 1.4826 * (some[some.length >> 1] ?? 0);
}

/** How far a mark must stand out, at a sensitivity 0–100. */
export const blemishStep = (sensitivity: number) =>
  CLEAR * (FAINT / CLEAR) ** (Math.min(100, Math.max(0, sensitivity)) / 100);

/** The mean of what is round each cell, of skin alone: a Gaussian of `sigma` as two boxes. */
function smooth(
  values: Float32Array,
  mask: Float32Array,
  width: number,
  height: number,
  sigma: number,
) {
  const reach = Math.max(
    1,
    Math.round((Math.sqrt(6 * sigma * sigma + 1) - 1) / 2),
  );
  const sum = new Float32Array(values.length);
  const of = mask.slice();
  for (let i = 0; i < sum.length; i++) sum[i] = values[i] * mask[i];
  for (let pass = 0; pass < 2; pass++) {
    boxMean(sum, width, height, reach);
    boxMean(of, width, height, reach);
  }
  for (let i = 0; i < sum.length; i++) {
    sum[i] = of[i] > 0.02 ? sum[i] / of[i] : 0;
  }
  return sum;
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
    red[i] = -Math.log((data[i * 4] + 4) / 259);
    green[i] = -Math.log((data[i * 4 + 1] + 4) / 259);
  }
  const step = blemishStep(100);
  const tone = middleOf(green, red, skin);
  const found: (Blemish & { reach: number })[] = [];
  for (const scale of SCALES) {
    const sigma = scale * face;
    if (sigma < 0.7) continue;
    const near = smooth(green, skin, width, height, sigma);
    const round = smooth(green, skin, width, height, sigma * ROUND);
    const stands = new Float32Array(count);
    const busy = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      stands[i] = skin[i] ? near[i] - round[i] : 0;
      busy[i] = Math.abs(stands[i]);
    }
    const grain = GRAIN * spreadOf(stands, skin);
    const least = Math.max(step, UNSURE * grain);
    const about = smooth(busy, skin, width, height, sigma * 7);
    const nearRed = smooth(red, skin, width, height, sigma);
    const roundRed = smooth(red, skin, width, height, sigma * ROUND);
    const r = Math.max(1, Math.round(sigma));
    const far = sigma * 2.4;
    const room = Math.ceil(far) + 1;
    for (let y = room; y < height - room; y++) {
      for (let x = room; x < width - room; x++) {
        const at = y * width + x;
        const here = stands[at];
        if (here < least || mask[at] < 0.5) continue;
        const above = about[at] * ABOVE;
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
        if (Math.abs(round[at] - roundRed[at] - tone) > OTHER) continue;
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
            stands[
              Math.round(y + dy * far) * width + Math.round(x + dx * far)
            ] / here,
        );
        if (round8.some((on) => on > 0.6)) continue;
        if (
          [0, 1, 2, 3].some((i) => Math.min(round8[i], round8[i + 4]) > 0.28)
        ) {
          continue;
        }
        const takesRed = (nearRed[at] - roundRed[at]) / here;
        const own =
          takesRed > PIGMENT || here > WORN || roundRed[at] < -Math.log(BLOWN);
        found.push({
          x,
          y,
          size: sigma * EDGE * 2,
          strength: here,
          kind: own ? 'mole' : 'sore',
          fine: scale < SCALES[2],
          sure: here / Math.max(grain, above, 1e-6),
          reach: sigma * EDGE,
        });
      }
    }
  }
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
