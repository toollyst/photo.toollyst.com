import { boxBlur } from '../core/pixels/box-blur';
import { features, type Gray, matchFeatures } from './features';
import { applyH, ransac } from './homography';

/*
 * What a run of shots was taken for, so that the right merge is offered
 * first: they look at places beside each other (a panorama), at one place
 * at several exposures (a bracket), at several focus distances (a focus
 * stack), or at one place again and again. Judged on small copies. Pure.
 */

export type ShotsKind = 'panorama' | 'hdr' | 'focus' | 'stack';

/** A shot's small copy, and how much light it was given, in stops, when its file says. */
export type JudgedShot = { gray: Gray; stops: number | null };

/** What shots were taken for, and how light each is over all of it (0–1, as it looks). */
export type ShotsRead = { kind: ShotsKind; light: number[] };

/** Shots whose middles lie this far apart, in shares of their longer side, look at places beside each other. */
const BESIDE = 0.12;
/** Or this far from the first to the last, a little at a time. */
const ALONG = 0.3;
/** Exposures this many stops apart, from first to last, are a bracket. */
const BRACKET = 0.6;
/** The same told by how light the pictures are, which a cloud changes too. */
const LIGHTER = 1;
/** Places this many times sharper in one shot than in another were focused on. */
const SHARPER = 2;
/** Focus moved when it did so in this share of what has any detail. */
const FOCUSED = 0.15;
/** The most pairs looked at: the kind shows in a few. */
const PAIRS = 6;

const median = (values: number[]) =>
  values.sort((a, b) => a - b)[values.length >> 1];

/** Where `a`'s middle lies from `b`'s, in shares of the longer side; null when nothing is found in both. */
function apart(a: Gray, b: Gray, seed: number): [number, number] | null {
  const fit = ransac(matchFeatures(features(a), features(b)), 'homography', {
    least: 12,
    seed,
  });
  if (!fit) return null;
  const [x, y] = applyH(fit.h, a.width / 2, a.height / 2);
  const long = Math.max(b.width, b.height);
  return [(x - b.width / 2) / long, (y - b.height / 2) / long];
}

/** How sharp a shot is in each of `side` × `side` parts of it, over how much contrast it has there. */
function sharpness({ data, width, height }: Gray, side: number): Float64Array {
  const out = new Float64Array(side * side);
  const soft = Float32Array.from(data);
  boxBlur(soft, width, height, 4, 1);
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      let fine = 0;
      let broad = 0;
      let mean = 0;
      let count = 0;
      const x0 = Math.max(1, Math.floor((i * width) / side));
      const x1 = Math.min(width - 1, Math.floor(((i + 1) * width) / side));
      const y0 = Math.max(1, Math.floor((j * height) / side));
      const y1 = Math.min(height - 1, Math.floor(((j + 1) * height) / side));
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const p = y * width + x;
          fine += Math.abs(
            4 * data[p] -
              data[p - 1] -
              data[p + 1] -
              data[p - width] -
              data[p + width],
          );
          broad += soft[p] * soft[p];
          mean += soft[p];
          count++;
        }
      }
      mean /= count;
      const spread = Math.sqrt(Math.max(0, broad / count - mean * mean));
      // Plain places are sharp nowhere: they say nothing.
      out[j * side + i] = spread < 0.02 ? 0 : fine / count / spread;
    }
  }
  return out;
}

/** How light a copy is, all of it together. */
export function lightOf({ data }: Gray): number {
  let sum = 0;
  for (const v of data) sum += v;
  return sum / data.length;
}

export function kindOf(shots: JudgedShot[]): ShotsKind {
  const count = shots.length;
  if (count < 2) return 'stack';
  const step = Math.max(1, Math.floor((count - 1) / PAIRS));
  const moves: [number, number][] = [];
  for (let k = 0; k + 1 < count; k += step) {
    const move = apart(shots[k].gray, shots[k + 1].gray, k + 1);
    if (move !== null) moves.push(move);
  }
  if (moves.length) {
    const far = median(moves.map(([x, y]) => Math.hypot(x, y)));
    const all = [0, 1].map(
      (c) =>
        (moves.reduce((sum, move) => sum + move[c], 0) / moves.length) *
        (count - 1),
    );
    if (far > BESIDE || Math.hypot(all[0], all[1]) > ALONG) return 'panorama';
  }
  const spread = (values: number[]) =>
    Math.max(...values) - Math.min(...values);
  const said = shots.flatMap(({ stops }) => (stops === null ? [] : [stops]));
  if (said.length === count) {
    if (spread(said) >= BRACKET) return 'hdr';
  } else {
    const light = shots.map(({ gray }) =>
      Math.log2(Math.max(1e-3, lightOf(gray)) ** 2.2),
    );
    if (spread(light) >= LIGHTER) return 'hdr';
  }
  const side = 8;
  const sharp = shots.map(({ gray }) => sharpness(gray, side));
  const ratios: number[] = [];
  const bests = new Set<number>();
  for (let p = 0; p < side * side; p++) {
    let best = 0;
    let most = 0;
    let least = Number.POSITIVE_INFINITY;
    sharp.forEach((cells, k) => {
      if (cells[p] > most) {
        most = cells[p];
        best = k;
      }
      if (cells[p] > 0 && cells[p] < least) least = cells[p];
    });
    if (!most || !Number.isFinite(least)) continue;
    ratios.push(most / least);
    if (most / least > SHARPER) bests.add(best);
  }
  // Shaken in one shot, a scene is sharper everywhere in the others: focus moves.
  const focused = ratios.filter((ratio) => ratio > SHARPER).length;
  return focused > ratios.length * FOCUSED && bests.size > 1
    ? 'focus'
    : 'stack';
}

/** What shots, in the order they were taken, were taken for, and how light each is. */
export const readShots = (shots: JudgedShot[]): ShotsRead => ({
  kind: kindOf(shots),
  light: shots.map(({ gray }) => lightOf(gray)),
});
