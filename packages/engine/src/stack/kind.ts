import { boxBlur } from '../core/pixels/box-blur';
import { type Feature, features, type Gray, matchFeatures } from './features';
import { applyH, ransac } from './homography';

/*
 * What a run of shots was taken for, so that the right merge is offered
 * first: they look at places beside each other (a panorama), at one place
 * at several exposures (a bracket), at several places each so (an HDR
 * panorama), at several focus distances (a focus stack), or at one place
 * again and again. Judged on small copies. Pure.
 */

export type ShotsKind = 'panorama' | 'hdr' | 'hdr-panorama' | 'focus' | 'stack';

/** A shot's small copy, and how much light it was given, in stops, when its file says. */
export type JudgedShot = { gray: Gray; stops: number | null };

/** What shots were taken for, how light each is over all of it (0–1, as it looks), and which of them are brackets of places beside each other, when they are. */
export type ShotsRead = {
  kind: ShotsKind;
  light: number[];
  brackets: number[][] | null;
};

/** Shots whose middles lie this far apart, in shares of their longer side, look at places beside each other. */
const BESIDE = 0.12;
/** Or this far from the first to the last, a little at a time. */
const ALONG = 0.3;
/** Exposures this many stops apart, from first to last, are a bracket. */
const BRACKET = 0.6;
/** The same told by how light the pictures are, which a cloud changes too. */
const LIGHTER = 1;
/** Shots of one place in a run of brackets move no further than this between them, in shares of the longer side. */
const STILL = 0.05;
/** A bracket's steps are the same at every place, within this many stops; told by how light the pictures are, within the second. */
const SAME_STEP = 0.4;
const SAME_LIGHT = 0.8;
/** Places this many times sharper in one shot than in another were focused on. */
const SHARPER = 2;
/** Focus moved when it did so in this share of what has any detail. */
const FOCUSED = 0.15;
/** The most pairs looked at: the kind shows in a few. */
const PAIRS = 6;

const median = (values: number[]) =>
  values.sort((a, b) => a - b)[values.length >> 1];

/** Where `a`'s middle lies from `b`'s, in shares of the longer side; null when nothing is found in both. */
function apart(
  a: Gray,
  b: Gray,
  seed: number,
  pointsOf: (gray: Gray) => Feature[] = features,
): [number, number] | null {
  const fit = ransac(matchFeatures(pointsOf(a), pointsOf(b)), 'homography', {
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

const spread = (values: number[]) => Math.max(...values) - Math.min(...values);

/** How much light each shot was given, in stops: as the files say, or as it looks where one doesn't. */
function stopsOf(shots: readonly JudgedShot[]): {
  stops: number[];
  isSaid: boolean;
} {
  const said = shots.flatMap(({ stops }) => (stops === null ? [] : [stops]));
  return said.length === shots.length
    ? { stops: said, isSaid: true }
    : {
        stops: shots.map(({ gray }) =>
          Math.log2(Math.max(1e-3, lightOf(gray)) ** 2.2),
        ),
        isSaid: false,
      };
}

/** The shots in runs of `size`, when each run steps through the same exposures. */
function byStep(
  stops: readonly number[],
  size: number,
  within: number,
): number[][] | null {
  const runs: number[][] = [];
  for (let from = 0; from < stops.length; from += size) {
    runs.push(Array.from({ length: size }, (_, k) => from + k));
  }
  const isSame = runs.every((run) =>
    run.every(
      (at, k) =>
        Math.abs(stops[at] - stops[run[0]] - (stops[k] - stops[0])) <= within,
    ),
  );
  return isSame ? runs : null;
}

/**
 * The shots, in the order they were taken, in brackets of places beside
 * each other: runs that step through the same exposures, or, where a shot
 * of one is missing, runs between which the camera turned. Null when they
 * aren't that.
 */
export function bracketsOf(shots: readonly JudgedShot[]): number[][] | null {
  const count = shots.length;
  if (count < 4) return null;
  const { stops, isSaid } = stopsOf(shots);
  const least = isSaid ? BRACKET : LIGHTER;
  if (spread(stops) < least) return null;
  const points = new Map<Gray, Feature[]>();
  const pointsOf = (gray: Gray) => {
    const known = points.get(gray) ?? features(gray);
    points.set(gray, known);
    return known;
  };
  /** How far the camera turned between two shots; null where nothing is found in both. */
  const turned = (i: number, j: number) => {
    const move = apart(shots[i].gray, shots[j].gray, j, pointsOf);
    return move && Math.hypot(...move);
  };
  const isBracket = (run: readonly number[]) =>
    spread(run.map((at) => stops[at])) >= least;
  /** As far from the run before as a panorama's shots are, by the two most alike in light. */
  const isBeside = (a: readonly number[], b: readonly number[]) => {
    let best = [a[0], b[0]];
    const gap = ([i, j]: number[]) => Math.abs(stops[i] - stops[j]);
    for (const i of a)
      for (const j of b) if (gap([i, j]) < gap(best)) best = [i, j];
    const move = turned(best[0], best[1]);
    return move !== null && move > STILL;
  };
  const areBeside = (runs: readonly number[][]) =>
    runs.length > 1 &&
    runs.every((run, k) => k === 0 || isBeside(runs[k - 1], run));
  for (let size = 2; size <= count / 2; size++) {
    if (count % size) continue;
    const runs = byStep(stops, size, isSaid ? SAME_STEP : SAME_LIGHT);
    if (runs?.every(isBracket) && areBeside(runs)) return runs;
  }
  const runs: number[][] = [[0]];
  for (let k = 1; k < count; k++) {
    const move = turned(k - 1, k);
    // Nothing found in both: too far in light, at one place.
    if (move === null || move <= STILL) runs[runs.length - 1].push(k);
    else runs.push([k]);
  }
  return runs.filter(isBracket).length > 1 && areBeside(runs) ? runs : null;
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
    const most = median(moves.map(([x, y]) => Math.hypot(x, y)));
    const all = [0, 1].map(
      (c) =>
        (moves.reduce((sum, move) => sum + move[c], 0) / moves.length) *
        (count - 1),
    );
    if (most > BESIDE || Math.hypot(all[0], all[1]) > ALONG) return 'panorama';
  }
  const { stops, isSaid } = stopsOf(shots);
  if (spread(stops) >= (isSaid ? BRACKET : LIGHTER)) return 'hdr';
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
export function readShots(shots: JudgedShot[]): ShotsRead {
  const brackets = bracketsOf(shots);
  return {
    kind: brackets ? 'hdr-panorama' : kindOf(shots),
    light: shots.map(({ gray }) => lightOf(gray)),
    brackets,
  };
}
