// What was erased, moved or copied, told apart from the rest of the photo
// so that it is judged by what it is to be like (S-47): a thing moved, by
// how its edge was where it came from; a hole that was filled, by the photo
// round it. Read off pictures of the photo with and without them, so what a
// model found and what it drew are told as they came out. Pure functions
// over RGBA bytes, all of them one size.

import {
  type PhotoDocument,
  type Step,
  stepLayers,
  stepZone,
} from '@photo/doc';
import type { Pixels, Rect, Size } from '@photo/engine';

import {
  BLOCK,
  type Lifted,
  type QualityRegion,
  regionsOf,
  type Way,
} from './quality';

/** Whether a step fills a hole, or moves or copies a thing: the picture there is new, and meant to be. */
const isMended = (step: Step): boolean => {
  if (step.enabled === false) return false;
  const [layer] = stepLayers(step) ?? [];
  return (
    layer?.kind === 'inpaint' ||
    (layer?.kind === 'patch' && layer.props.mode !== 'patch')
  );
};

export type Mended = {
  /** The photo with all of it, and nothing that lies over it. */
  with: PhotoDocument;
  /** The same with none of it. */
  without: PhotoDocument;
  /** For each thing moved or copied: the photo with it alone, where it was left as it is. */
  landed: { document: PhotoDocument; way: Way }[];
};

/** The documents that tell what was filled and moved; null when nothing was. */
export function mendedOf(document: PhotoDocument): Mended | null {
  const { steps } = document;
  const last = steps.findLastIndex(isMended);
  if (last < 0) return null;
  const only = (keeps: (step: Step) => Step | null): PhotoDocument => ({
    ...document,
    steps: steps.map((step, i) => {
      const laidOver = i > last && stepZone(step) === 'layer';
      const kept = laidOver ? null : isMended(step) ? keeps(step) : step;
      return kept ?? { ...step, enabled: false };
    }),
  });
  return {
    with: only((step) => step),
    without: only(() => null),
    landed: steps.flatMap((step) => {
      const [layer] = isMended(step) ? (stepLayers(step) ?? []) : [];
      if (layer?.kind !== 'patch') return [];
      const alone = {
        ...step,
        values: { ...step.values, mode: 'extend' },
      };
      return [
        {
          document: only((each) => (each === step ? alone : null)),
          way: layer.props as unknown as Way,
        },
      ];
    }),
  };
}

/** Levels two renders of the same thing may differ by. */
const SAME = 1;

/** Where two pictures differ (1). */
export function changedIn(a: Pixels, b: Pixels): Uint8Array {
  const out = new Uint8Array(a.width * a.height);
  for (let p = 0; p < out.length; p++) {
    for (let c = p * 4; c < p * 4 + 4; c++) {
      if (Math.abs(a.data[c] - b.data[c]) > SAME) out[p] = 1;
    }
  }
  return out;
}

/** `under` with `over` where `there` says. */
export function laidWhere(
  under: Pixels,
  over: Pixels,
  there: Uint8Array,
): Pixels {
  const data = new Uint8ClampedArray(under.data);
  for (let p = 0; p < there.length; p++) {
    if (there[p]) data.set(over.data.subarray(p * 4, p * 4 + 4), p * 4);
  }
  return { ...under, data };
}

/** Nothing moved yet from a photo. */
export const liftedOff = (photo: Pixels): Lifted => ({
  photo,
  from: new Int32Array(photo.width * photo.height).fill(-1),
  ways: [],
  by: new Uint16Array(photo.width * photo.height),
});

/**
 * With one more thing moved or copied, where it `landed` (1): the pixel
 * each came from; -1 where that is off the photo. Over those before it.
 */
export function withLanded(lifted: Lifted, landed: Uint8Array, way: Way) {
  const { width, height } = lifted.photo;
  const from = lifted.from.slice();
  const by = lifted.by.slice();
  const ways = [...lifted.ways, way];
  const next = { ...lifted, from, by, ways };
  let [sumX, sumY, count] = [0, 0, 0];
  for (let p = 0; p < landed.length; p++) {
    if (!landed[p]) continue;
    sumX += p % width;
    sumY += Math.floor(p / width);
    count++;
  }
  if (!count) return next;
  const short = Math.min(width, height) / 100;
  // It turns about its own middle, which went as far as it did.
  const [midX, midY] = [sumX / count, sumY / count];
  const angle = (way.turn * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  for (let p = 0; p < landed.length; p++) {
    if (!landed[p]) continue;
    const dx = (p % width) - midX;
    const dy = Math.floor(p / width) - midY;
    const x = Math.round(
      midX - way.byX * short + ((cos * dx + sin * dy) * 100) / way.scaleX,
    );
    const y = Math.round(
      midY - way.byY * short + ((cos * dy - sin * dx) * 100) / way.scaleY,
    );
    const isOn = x >= 0 && y >= 0 && x < width && y < height;
    from[p] = isOn ? y * width + x : -1;
    by[p] = ways.length - 1;
  }
  return next;
}

/** Blocks of the photo that show how it looks up close, and how much of each filled one they say. */
export type Closer = {
  /** What to read at the photo's own size, 0–1: filled places first. */
  areas: Rect[];
  /** For each filled place, its block. */
  blocks: number[];
  /** For each of them, what each block of the photo round it counts for: they add up to 1. */
  weights: Float32Array[];
  columns: number;
  rows: number;
};

/** The most blocks read of what was filled, and of the photo round it. */
const FILLED = 24;
const ROUND = 24;
/** How far from a filled block the photo round it is looked at, in blocks. */
const NEAR = 4;

/** Every so many of a list, so there are at most `most`. */
const spread = <T>(all: readonly T[], most: number): T[] => {
  const step = Math.max(1, all.length / most);
  const out: T[] = [];
  for (let at = 0; at < all.length; at += step) out.push(all[Math.floor(at)]);
  return out;
};

/**
 * Where to look closer at what was `filled` (1): blocks wholly in it, and
 * blocks near them with nothing `mended` in them. Null when it is too small
 * for a whole block, or there is no photo near it.
 */
export function closerAt(
  filled: Uint8Array,
  mended: Uint8Array,
  { width, height }: Size,
): Closer | null {
  const columns = Math.floor(width / BLOCK);
  const rows = Math.floor(height / BLOCK);
  const inside: number[] = [];
  const outside: number[] = [];
  for (let b = 0; b < columns * rows; b++) {
    const left = (b % columns) * BLOCK;
    const top = Math.floor(b / columns) * BLOCK;
    let [fill, mend] = [0, 0];
    for (let y = top; y < top + BLOCK; y++) {
      for (let x = left; x < left + BLOCK; x++) {
        fill += filled[y * width + x];
        mend += mended[y * width + x];
      }
    }
    if (fill === BLOCK * BLOCK) inside.push(b);
    else if (!mend) outside.push(b);
  }
  const far = (a: number, b: number) =>
    Math.hypot(
      (a % columns) - (b % columns),
      Math.floor(a / columns) - Math.floor(b / columns),
    );
  const blocks = spread(inside, FILLED);
  // The nearest to each, those near any of them as far as there is room.
  const round = spread(
    outside.filter((b) => inside.some((a) => far(a, b) <= NEAR)),
    ROUND,
  );
  if (!blocks.length || !round.length) return null;
  return {
    areas: [...blocks, ...round].map((b) => ({
      x: ((b % columns) * BLOCK) / width,
      y: (Math.floor(b / columns) * BLOCK) / height,
      width: BLOCK / width,
      height: BLOCK / height,
    })),
    blocks,
    weights: blocks.map((a) => {
      const each = Float32Array.from(round, (b) => 1 / far(a, b) ** 2);
      const all = each.reduce((sum, w) => sum + w, 0);
      return each.map((w) => w / all);
    }),
    columns,
    rows,
  };
}

/** How much each pixel's lightness stands out from its four, on average. */
function textureOf({ width, height, data }: Pixels): number {
  const light = (p: number) =>
    0.299 * data[p * 4] + 0.587 * data[p * 4 + 1] + 0.114 * data[p * 4 + 2];
  let sum = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      sum += Math.abs(
        4 * light(p) -
          light(p - 1) -
          light(p + 1) -
          light(p - width) -
          light(p + width),
      );
      count++;
    }
  }
  return count ? sum / count / 4 : 0;
}

/** The photo's texture (levels) below which a fill has none to lose. */
const FAINT = 1;
/** The least share of the texture round it a fill has before it is soft. */
const KEPT = 0.4;

/** Filled places softer up close than the photo round them, by what was read of `closerAt`'s areas: how much of that texture they have, in %. */
export function softFills(
  { blocks, weights, columns, rows }: Closer,
  read: readonly Pixels[],
  { width, height }: Size,
): QualityRegion[] {
  const textures = read.map(textureOf);
  const round = textures.slice(blocks.length);
  const soft = new Float32Array(columns * rows);
  blocks.forEach((block, i) => {
    const expected = weights[i].reduce((sum, w, k) => sum + w * round[k], 0);
    if (expected < FAINT || textures[i] >= expected * KEPT) return;
    // Never 0, which reads as not flagged.
    soft[block] = Math.max(1e-3, (textures[i] / expected) * 100);
  });
  return regionsOf(soft, columns, rows, width, height, 1);
}
