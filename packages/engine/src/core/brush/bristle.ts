import { seededRandom } from '../../render/random';
import { easedNoise } from '../path/path-brushes';
import { polylineOf, walkLine } from '../path/path-walk';
import type { PathData, PathXY } from '../path/vector-path';

/*
 * Illustrator's bristle brush along a path, as plain math in pixels: the
 * brush's bristles, each a thin line beside the path, spread across the
 * brush's shape, drawn together toward a pointed tip, wobbling as much as
 * the brush is soft, its paint thinning out along the stroke. Random
 * values come from a seed and every length is a share of the brush's
 * width, so a preview and the full size paint the same. Painting the
 * lines is the canvas's (a picture: no vector file says paint).
 */

export const BRISTLE_SHAPES = [
  'round-point',
  'flat-point',
  'round-blunt',
  'flat-blunt',
  'round-curve',
  'flat-curve',
  'round-angle',
  'flat-angle',
  'flat-fan',
] as const;
export type BristleShape = (typeof BRISTLE_SHAPES)[number];

export type BristleBrush = {
  /** How wide the brush is, in pixels. */
  width: number;
  shape: BristleShape;
  /** How long the bristles are: 0.25–3, 1 as made. */
  length: number;
  /** How many bristles there are, 0–1. */
  density: number;
  /** How thick each bristle is, 0–1. */
  thickness: number;
  /** How much paint each carries, 0–1: less is see-through and runs out. */
  paint: number;
  /** How stiff the bristles are, 0–1: soft ones wobble and splay. */
  stiffness: number;
  seed: number;
};

/** One bristle's line: its points, its width (pixels) and its paint at each point (0–1). */
export type Bristle = { points: PathXY[]; width: number; alpha: number[] };

/** The fewest and most bristles a brush has. */
const FEWEST = 6;
const MOST = 64;

/** How far a flat brush reaches across a line running at `angle`: a share of its width. */
function flatReach(angle: number) {
  // A flat brush is a thin oval held at 45°: wide across some ways, thin along.
  const a = 0.5;
  const b = 0.1;
  const tilt = angle + Math.PI / 4;
  return (2 * Math.hypot(a * Math.sin(tilt), b * Math.cos(tilt))) / (2 * a);
}

/**
 * How spread the bristles are at `x` pixels from the nearer end (Infinity
 * on a closed line), the tip `tip` pixels long, for the bristle `across`
 * (−0.5–0.5) on a brush of `shape`: 0 all at the middle, 1 as wide as set.
 */
function spreadAt(shape: BristleShape, x: number, tip: number, across: number) {
  const tipShape = shape.split('-')[1];
  const f = Math.min(1, x / Math.max(1e-6, tip));
  switch (tipShape) {
    case 'point':
      return f * f * (3 - 2 * f);
    case 'curve':
      return Math.sqrt(f);
    case 'angle': {
      // One side reaches further than the other.
      const g = Math.min(
        1,
        x / Math.max(1e-6, tip * (0.3 + (across + 0.5) * 1.4)),
      );
      return Math.sqrt(g);
    }
    case 'fan':
      return 1.3;
    default:
      return 1;
  }
}

/** The bristle lines a bristle brush paints along `path`. */
export function bristleLines(path: PathData, brush: BristleBrush): Bristle[] {
  const width = brush.width;
  if (!(width > 0)) return [];
  const random = seededRandom(brush.seed);
  const count = Math.round(
    FEWEST + Math.min(1, Math.max(0, brush.density)) * (MOST - FEWEST),
  );
  const flat = brush.shape.startsWith('flat');
  const soft = 1 - Math.min(1, Math.max(0, brush.stiffness));
  const paint = Math.min(1, Math.max(0, brush.paint));
  const tip = width * Math.max(0.25, brush.length) * 0.6;
  const step = Math.max(0.75, width / 6);
  // Each bristle's own values: eight draws each, in order, whatever is used.
  const bristles = Array.from({ length: count }, (_, j) => {
    const r = Array.from({ length: 8 }, () => random());
    const across = flat
      ? (j + 0.5) / count - 0.5 + (r[0] - 0.5) / count
      : (r[0] + r[1] - 1) / 2;
    return {
      across,
      wobble: easedNoise(brush.seed * 31 + j * 17 + 1, 6),
      alpha: paint * (0.55 + 0.45 * r[2]),
      runsOut: (1 - paint) * r[3],
      width:
        width *
        (0.012 + Math.max(0, brush.thickness) * 0.05) *
        (0.7 + 0.6 * r[4]),
      trimStart: r[5] * soft * 0.35,
      trimEnd: r[6] * (0.15 + soft * 0.35),
    };
  });
  const lines: Bristle[] = [];
  for (const subpath of path) {
    const line = polylineOf(subpath);
    if (!line) continue;
    const walk = walkLine(line);
    const length = walk.length;
    const steps = Math.max(1, Math.ceil(length / step));
    const places = Array.from({ length: steps + 1 }, (_, i) => {
      const d = (i / steps) * length;
      const at = walk.at(d);
      const a = walk.at(d - step);
      const b = walk.at(d + step);
      const angle =
        Math.hypot(b.x - a.x, b.y - a.y) > 1e-9
          ? Math.atan2(b.y - a.y, b.x - a.x)
          : at.angle;
      const fromEnd = walk.closed ? Infinity : Math.min(d, length - d);
      return { at, angle, d, fromEnd, reach: flat ? flatReach(angle) : 1 };
    });
    for (const bristle of bristles) {
      const points: PathXY[] = [];
      const alpha: number[] = [];
      const first = walk.closed ? 0 : bristle.trimStart * tip;
      const last = walk.closed ? length : length - bristle.trimEnd * tip;
      for (const place of places) {
        if (place.d < first - 1e-6 || place.d > last + 1e-6) continue;
        const t = place.d / length;
        const spread =
          spreadAt(brush.shape, place.fromEnd, tip, bristle.across) *
          place.reach;
        const off =
          (bristle.across * spread + bristle.wobble(t) * soft * 0.12) * width;
        points.push({
          x: place.at.x - Math.sin(place.angle) * off,
          y: place.at.y + Math.cos(place.angle) * off,
        });
        alpha.push(bristle.alpha * (1 - bristle.runsOut * t));
      }
      if (points.length > 1)
        lines.push({ points, width: bristle.width, alpha });
    }
  }
  return lines;
}
