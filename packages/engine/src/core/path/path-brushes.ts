import { seededRandom } from '../../render/random';
import { type PathWalk, polylineOf, walkLine } from './path-walk';
import { type Pen, penStroke } from './variable-stroke';
import type { PathData, PathPoint, PathXY, Subpath } from './vector-path';

/*
 * Illustrator's brushes on a path's stroke, as plain math in pixels:
 * a calligraphic nib swept along it (an oval whose width depends on which
 * way the path runs), copies of an artwork scattered along it, one
 * artwork bent along its whole length, and tiles repeated along it with
 * corner, start and end tiles. What draws the artwork (vectors bent point
 * by point, or a picture through a mesh) is the caller's: these say where
 * it lands. Random values come from a seed, so a preview and the full
 * size draw the same.
 */

export const PATH_BRUSHES = [
  'none',
  'calligraphic',
  'scatter',
  'art',
  'pattern',
  'bristle',
] as const;
export type PathBrush = (typeof PATH_BRUSHES)[number];

/** Brushes that draw another layer's artwork along the path. */
export const ART_BRUSHES: readonly PathBrush[] = ['scatter', 'art', 'pattern'];

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/**
 * Random values that ease along a line (0–1), in −1…1: `knots` evenly
 * spaced, smooth between, the same for the same seed.
 */
export function easedNoise(seed: number, knots = 8): (t: number) => number {
  const random = seededRandom(seed);
  const values = Array.from({ length: knots + 1 }, () => random() * 2 - 1);
  return (t) => {
    const x = clamp(t, 0, 1) * knots;
    const i = Math.min(knots - 1, Math.floor(x));
    const f = x - i;
    const eased = f * f * (3 - 2 * f);
    return values[i] + (values[i + 1] - values[i]) * eased;
  };
}

/* ---------- Calligraphic ---------- */

/** An oval nib, as Illustrator's calligraphic brush has it. */
export type Nib = {
  /** Across its long side, in pixels. */
  size: number;
  /** Its long side's angle, in degrees counterclockwise from across. */
  angle: number;
  /** Its short side as a share of its long side (0–1). */
  roundness: number;
  /** How far its angle strays, either way (degrees); 0 is fixed. */
  angleVary: number;
  /** How far its roundness strays, either way (0–1). */
  roundnessVary: number;
  /** How far its size strays, either way (a share of it, 0–1). */
  sizeVary: number;
  seed: number;
  /** The share of its size at each place (a width profile); 1 when left out. */
  share?: (t: number) => number;
  /**
   * What its angle, roundness and size stray by in place of chance (−1–1
   * along the line, 0–1): the pen's pressure, tilt… (`penReading`).
   */
  by?: {
    angle?: (t: number) => number;
    roundness?: (t: number) => number;
    size?: (t: number) => number;
  };
};

/**
 * The nib as a pen: the point of its oval's edge facing `angle`. What
 * varies eases along each part of the path, from the seed.
 */
export function nibPen(nib: Nib): Pen {
  const noises = new Map<number, ((t: number) => number)[]>();
  const noiseOf = (part: number) => {
    let found = noises.get(part);
    if (!found) {
      const seed = nib.seed * 7919 + part * 104729;
      found = [easedNoise(seed), easedNoise(seed + 1), easedNoise(seed + 2)];
      noises.set(part, found);
    }
    return found;
  };
  return (t, angle, part) => {
    const [angleRandom, roundRandom, sizeRandom] = noiseOf(part);
    const angleNoise = nib.by?.angle ?? angleRandom;
    const roundNoise = nib.by?.roundness ?? roundRandom;
    const sizeNoise = nib.by?.size ?? sizeRandom;
    const size =
      nib.size *
      Math.max(0, 1 + nib.sizeVary * sizeNoise(t)) *
      Math.max(0, nib.share?.(t) ?? 1);
    const round = clamp(
      nib.roundness + nib.roundnessVary * roundNoise(t),
      0.01,
      1,
    );
    // Counterclockwise on the page is the other way with y down.
    const phi = -((nib.angle + nib.angleVary * angleNoise(t)) * Math.PI) / 180;
    const a = size / 2;
    const b = (size * round) / 2;
    const c = Math.cos(angle - phi);
    const s = Math.sin(angle - phi);
    const k = Math.hypot(a * c, b * s);
    if (k < 1e-9) return { x: 0, y: 0 };
    // The point of the oval whose outward normal is (c, s), in its own turn.
    const px = (a * a * c) / k;
    const py = (b * b * s) / k;
    const cos = Math.cos(phi);
    const sin = Math.sin(phi);
    return { x: px * cos - py * sin, y: px * sin + py * cos };
  };
}

/**
 * `path` drawn with an oval nib: filled pieces (nonzero) whose width at
 * each place is the nib's across the way the path runs, the nib's oval at
 * the open ends and around the corners.
 */
export const calligraphicStroke = (path: PathData, nib: Nib): PathData =>
  penStroke(path, nibPen(nib), 'round');

/* ---------- Artwork along a path ---------- */

/**
 * Where artwork lands along a line: `u` 0–1 along the artwork (its left
 * to its right), `v` −0.5–0.5 across it (its top to its bottom), to
 * pixels. Running left to right, the artwork lands upright.
 */
export type AlongMap = (u: number, v: number) => PathXY;

/** How artwork lies along a line. */
export type Along = {
  /** How wide it lands across the line, in pixels: its height lands this tall. */
  width: number;
  /** The share of that width at each place (0–1 along the part); 1 when left out. */
  share?: (t: number) => number;
  /** Mirrored end to end. */
  flipAlong?: boolean;
  /** Mirrored top to bottom. */
  flipAcross?: boolean;
  /**
   * Corners and tight bends eased, so the artwork turns smoothly around
   * them and its inside does not fold over itself; when not, it follows
   * every turn at once.
   */
  adjust?: boolean;
};

/**
 * A map along `walk`: `place(u, v)` pixels along it (`v` the place across,
 * as flipped), across it as `o` has it. Past an open walk's ends it goes on
 * straight.
 */
function alongMap(
  walk: PathWalk,
  place: (u: number, v: number) => number,
  o: Along,
): AlongMap {
  // The way the line runs, from a chord this long around the place.
  const reach = o.adjust ? Math.max(1, o.width / 2) : 1;
  return (u0, v0) => {
    const u = o.flipAlong ? 1 - u0 : u0;
    const v = o.flipAcross ? -v0 : v0;
    const d = place(u, v);
    const at = walk.at(d);
    const a = walk.at(d - reach);
    const b = walk.at(d + reach);
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    const size = Math.hypot(dx, dy);
    if (size < 1e-9) {
      dx = Math.cos(at.angle);
      dy = Math.sin(at.angle);
    } else {
      dx /= size;
      dy /= size;
    }
    const share = o.share ? o.share(clamp(d / walk.length, 0, 1)) : 1;
    const across = v * o.width * Math.max(0, share);
    // A quarter turn from the way it runs: down when it runs right.
    return { x: at.x - dy * across, y: at.y + dx * across };
  };
}

/** Each part of `path` with a length, as a walk. */
function walks(path: PathData): PathWalk[] {
  return path.flatMap((subpath) => {
    const line = polylineOf(subpath);
    return line ? [walkLine(line)] : [];
  });
}

export const ART_FITS = ['stretch', 'proportional', 'guides'] as const;
export type ArtFit = (typeof ART_FITS)[number];

/**
 * One artwork along each part of `path` (Illustrator's art brush): `aspect`
 * is its width over its height. `stretch` fits it to the whole length;
 * `proportional` keeps its shape (shorter or longer than the line, going
 * on straight past an end); `guides` keeps its shape before `guides[0]`
 * and after `guides[1]` (0–1 across the artwork as it lands) and stretches
 * what is between them.
 */
export function artMaps(
  path: PathData,
  o: Along & { aspect: number; fit: ArtFit; guides?: [number, number] },
): AlongMap[] {
  const natural = Math.max(1e-6, o.aspect) * o.width;
  return walks(path).map((walk) => {
    const length = walk.length;
    let place = (u: number) => u * length;
    if (o.fit === 'proportional') place = (u) => u * natural;
    else if (o.fit === 'guides') {
      const [g0, g1] = [...(o.guides ?? [0, 1])]
        .map((g) => clamp(g, 0, 1))
        .sort((a, b) => a - b);
      const head = g0 * natural;
      const tail = (1 - g1) * natural;
      const middle = length - head - tail;
      if (middle >= 0) {
        place = (u) =>
          u < g0
            ? (u / (g0 || 1)) * head
            : u > g1
              ? length - ((1 - u) / (1 - g1 || 1)) * tail
              : head + ((u - g0) / (g1 - g0 || 1)) * middle;
      }
    }
    return alongMap(walk, place, o);
  });
}

/* ---------- Scatter ---------- */

/** A copy of the artwork, scattered: its middle, its turn and its size. */
export type ScatterCopy = {
  x: number;
  y: number;
  /** Radians, as the canvas turns (y down). */
  angle: number;
  /** A share of the copies' size as set. */
  scale: number;
};

/** How copies scatter along a path (Illustrator's scatter brush). */
export type Scatter = {
  /** The copies' height, in pixels. */
  size: number;
  /** How far their size strays, either way (a share of it, 0–1). */
  sizeVary: number;
  /** From one copy to the next, a share of the size. */
  spacing: number;
  spacingVary: number;
  /** How far off the path, across it, a share of the size (below 0 the other side). */
  scatter: number;
  scatterVary: number;
  /** Their turn, degrees counterclockwise. */
  rotation: number;
  rotationVary: number;
  /** The turn counts from the way the path runs, not the page. */
  toPath: boolean;
  seed: number;
};

/**
 * Where copies of the artwork go along each part of `path`: all of them,
 * however long the path (Illustrator has no count), never closer than a
 * pixel.
 */
export function scatterCopies(path: PathData, o: Scatter): ScatterCopy[] {
  const random = seededRandom(o.seed);
  const pick = () => random() * 2 - 1;
  const copies: ScatterCopy[] = [];
  const size = Math.max(0, o.size);
  if (!(size > 0)) return copies;
  for (const walk of walks(path)) {
    const end = walk.closed ? walk.length - 1e-6 : walk.length + 1e-6;
    for (let d = 0; d <= end; ) {
      // Always four draws a copy, so one value never shifts the others.
      const [sizeR, scatterR, turnR, spaceR] = [pick(), pick(), pick(), pick()];
      const at = walk.at(d);
      const off = (o.scatter + o.scatterVary * scatterR) * size;
      const turn =
        -((o.rotation + o.rotationVary * turnR) * Math.PI) / 180 +
        (o.toPath ? at.angle : 0);
      copies.push({
        x: at.x - Math.sin(at.angle) * off,
        y: at.y + Math.cos(at.angle) * off,
        angle: turn,
        scale: Math.max(0.01, 1 + o.sizeVary * sizeR),
      });
      const step = (o.spacing + o.spacingVary * spaceR) * size;
      d += Math.max(1, step, size * 0.05);
    }
  }
  return copies;
}

/* ---------- Pattern ---------- */

export const PATTERN_TILES = [
  'side',
  'outer',
  'inner',
  'start',
  'end',
] as const;
export type PatternTile = (typeof PATTERN_TILES)[number];

export const TILE_FITS = ['stretch', 'space'] as const;
export type TileFit = (typeof TILE_FITS)[number];

/**
 * Illustrator's automatic corners, made of the side tile where no corner
 * tile is given: one side tile folded around the corner (centered), side
 * tiles meeting at it (between), cut on the corner's bisector as a mitred
 * frame (sliced), or running past it over each other (overlap).
 */
export const AUTO_CORNERS = [
  'auto-centered',
  'auto-between',
  'auto-sliced',
  'auto-overlap',
] as const;
export type AutoCorner = (typeof AUTO_CORNERS)[number];

export const isAutoCorner = (value: unknown): value is AutoCorner =>
  AUTO_CORNERS.includes(value as AutoCorner);

/** A tile of a pattern brush where it lands: bent along the line, or a corner. */
export type PlacedTile = { tile: PatternTile; map: AlongMap; rigid: boolean };

/** How tiles go along a path (Illustrator's pattern brush). */
export type PatternLayout = Along & {
  /** Each tile's width over its height; null for a tile not given. */
  aspects: Partial<Record<PatternTile, number | null>>;
  /** Room between side tiles, a share of a side tile's length. */
  spacing: number;
  /** Side tiles stretched to fit a stretch whole, or room added between them. */
  fit: TileFit;
  /** Corners with no tile of their own, made of the side tile. */
  auto?: Partial<Record<'outer' | 'inner', AutoCorner>>;
};

/** What goes on a corner: its tile, a side tile made into one, or nothing. */
type CornerMode = 'tile' | 'none' | AutoCorner;

/** A turn sharper than this at a point is a corner the corner tiles go on. */
const CORNER = (30 * Math.PI) / 180;

const direction = (from: PathXY, to: PathXY) => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const size = Math.hypot(dx, dy);
  return size < 1e-9 ? null : { x: dx / size, y: dy / size };
};

/** The way the path comes into point `i` and leaves it. */
function tangents(subpath: Subpath, i: number) {
  const { points, closed } = subpath;
  const n = points.length;
  const point = points[i];
  const prev = closed || i > 0 ? points[(i - 1 + n) % n] : null;
  const next = closed || i < n - 1 ? points[(i + 1) % n] : null;
  const into = prev
    ? (direction(point.in ?? prev.out ?? prev, point) ?? direction(prev, point))
    : null;
  const out = next
    ? (direction(point, point.out ?? next.in ?? next) ?? direction(point, next))
    : null;
  return { into, out };
}

/** A turn's angle (radians, y down), from one way to another. */
const turnOf = (a: PathXY, b: PathXY) =>
  Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y);

/** The points from `from` to `to` (around a closed one) as an open part. */
function stretchOf(subpath: Subpath, from: number, to: number): Subpath {
  const { points } = subpath;
  const n = points.length;
  const picked: PathPoint[] = [];
  for (let i = from; ; i = (i + 1) % n) {
    picked.push(points[i]);
    if (i === to && picked.length > 1) break;
    if (picked.length > n + 1) break;
  }
  const last = picked.length - 1;
  return {
    closed: false,
    points: picked.map(({ in: inner, out, ...point }, i) => ({
      ...point,
      ...(i > 0 && inner ? { in: inner } : {}),
      ...(i < last && out ? { out } : {}),
    })),
  };
}

/**
 * Where a pattern brush's tiles go along `path`: side tiles along each
 * stretch between corners, an outer or inner corner tile on each corner
 * (when given: the side tiles then stop half a width short of it) or one
 * of the side tile made automatically (`auto`), and on an open part its
 * start and end tiles. Every tile, however long the path, none shorter
 * than a pixel along it.
 */
export function patternTiles(path: PathData, o: PatternLayout): PlacedTile[] {
  const tiles: PlacedTile[] = [];
  const width = o.width;
  if (!(width > 0)) return tiles;
  const aspect = (tile: PatternTile) => {
    const value = o.aspects[tile];
    return typeof value === 'number' && value > 0 ? value : null;
  };
  const push = (tile: PlacedTile) => {
    tiles.push(tile);
  };
  const side = aspect('side');
  for (const subpath of path) {
    const n = subpath.points.length;
    if (n < 2) continue;
    // Running right the artwork's top is up: turning down (y down, a turn
    // above 0) leaves its top outside, an outer corner.
    const cornerTile = (turn: number): 'outer' | 'inner' =>
      turn > 0 !== !!o.flipAcross ? 'outer' : 'inner';
    const modeOf = (turn: number): CornerMode => {
      const tile = cornerTile(turn);
      if (aspect(tile)) return 'tile';
      const auto = o.auto?.[tile];
      return auto && side ? auto : 'none';
    };
    // Its corners, and which way each turns.
    type Corner = {
      index: number;
      turn: number;
      into: PathXY;
      out: PathXY;
      mode: CornerMode;
    };
    const corners: Corner[] = [];
    for (let i = 0; i < n; i++) {
      if (!subpath.closed && (i === 0 || i === n - 1)) continue;
      const { into, out } = tangents(subpath, i);
      if (!into || !out) continue;
      const turn = turnOf(into, out);
      if (Math.abs(turn) > CORNER) {
        corners.push({ index: i, turn, into, out, mode: modeOf(turn) });
      }
    }
    const parts: { part: Subpath; start: Corner | null; end: Corner | null }[] =
      [];
    if (!corners.length) {
      parts.push({ part: subpath, start: null, end: null });
    } else if (subpath.closed) {
      corners.forEach((corner, k) => {
        const next = corners[(k + 1) % corners.length];
        parts.push({
          part: stretchOf(subpath, corner.index, next.index),
          start: corner,
          end: next,
        });
      });
    } else {
      const bounds = [0, ...corners.map((corner) => corner.index), n - 1];
      for (let k = 0; k < bounds.length - 1; k++) {
        parts.push({
          part: stretchOf(subpath, bounds[k], bounds[k + 1]),
          start: k > 0 ? corners[k - 1] : null,
          end: k < corners.length ? corners[k] : null,
        });
      }
    }
    const sideLength = side ? side * width : 0;
    // How far each row of a sliced end moves (`v` across, as flipped): on
    // the corner's bisector, the inside of the turn shorter.
    const slant = (corner: Corner | null) =>
      corner?.mode === 'auto-sliced'
        ? Math.tan(Math.max(-1.4, Math.min(1.4, corner.turn / 2))) * width
        : 0;
    const walksOf = new Map<Subpath, PathWalk>();
    parts.forEach(({ part, start, end }, k) => {
      const line = polylineOf(part);
      if (!line) return;
      const walk = walkLine(line);
      walksOf.set(part, walk);
      const length = walk.length;
      let from = 0;
      let to = length;
      const half = width / 2;
      const ends = (corner: Corner | null) => {
        switch (corner?.mode) {
          case 'tile':
            return half;
          case 'auto-centered':
            return sideLength / 2;
          case 'auto-overlap':
            return -half;
          default:
            return 0;
        }
      };
      from += ends(start);
      to -= ends(end);
      const open = !subpath.closed;
      const startAspect = open && k === 0 ? aspect('start') : null;
      const endAspect = open && k === parts.length - 1 ? aspect('end') : null;
      const lay = (
        tile: PatternTile,
        a: number,
        b: number,
        slants: [number, number] = [0, 0],
      ) =>
        push({
          tile,
          rigid: false,
          map: alongMap(
            walk,
            (u, v) => {
              const first = a + v * slants[0];
              const last = b - v * slants[1];
              return first + u * (last - first);
            },
            o,
          ),
        });
      if (startAspect) {
        const size = Math.min(startAspect * width, to - from);
        lay('start', from, from + size);
        from += size;
      }
      if (endAspect) {
        const size = Math.min(endAspect * width, to - from);
        lay('end', to - size, to);
        to -= size;
      }
      const room = to - from;
      if (!side || room <= 1e-6) return;
      const tile = side * width;
      const gap = Math.max(0, o.spacing) * tile;
      let count: number;
      let size: number;
      let space: number;
      // Every tile the room takes, but none less than a pixel apart: past
      // that they would lie on one another and show nothing more.
      const most = Math.max(1, Math.floor(room));
      if (o.fit === 'stretch') {
        count = Math.min(most, Math.max(1, Math.round(room / (tile + gap))));
        const k = room / (count * (tile + gap));
        size = tile * k;
        space = gap * k;
      } else {
        count = Math.min(
          most,
          Math.max(1, Math.floor((room + gap) / (tile + gap))),
        );
        size = Math.min(tile, room / count);
        space = (room - count * size) / count;
      }
      // Tiles meeting at a corner (between, sliced) take no room there.
      const flush = (corner: Corner | null) =>
        corner?.mode === 'auto-between' || corner?.mode === 'auto-sliced';
      const lead = flush(start) ? 0 : 0.5;
      const trail = flush(end) ? 0 : 0.5;
      const units = count - 1 + lead + trail;
      const between = units > 0 ? (count * space) / units : 0;
      for (let j = 0; j < count; j++) {
        const a = from + lead * between + j * (size + between);
        lay('side', a, a + size, [
          j === 0 ? slant(start) : 0,
          j === count - 1 ? slant(end) : 0,
        ]);
      }
    });
    // A side tile centered on a corner, folded on its bisector: each row
    // runs along the way in to the bisector and on along the way out.
    const centered = (corner: Corner) => {
      const into = parts.find((each) => each.end === corner);
      const out = parts.find((each) => each.start === corner);
      const inWalk = into && walksOf.get(into.part);
      const outWalk = out && walksOf.get(out.part);
      if (!inWalk || !outWalk || !side) return;
      const w = sideLength;
      const k = Math.tan(Math.max(-1.4, Math.min(1.4, corner.turn / 2)));
      const inMap = alongMap(inWalk, (u) => u, o);
      const outMap = alongMap(outWalk, (u) => u, o);
      push({
        tile: 'side',
        rigid: false,
        map: (u0, v0) => {
          const u = o.flipAlong ? 1 - u0 : u0;
          const v = o.flipAcross ? -v0 : v0;
          const fold = v * width * k;
          const row = w - 2 * fold;
          const p = u * row;
          const before = w / 2 - fold;
          // The maps flip again: hand them what they will flip back.
          const across = o.flipAcross ? -v : v;
          const back = (d: number) => (o.flipAlong ? 1 - d : d);
          return p < before
            ? inMap(back(inWalk.length - w / 2 + p), across)
            : outMap(back(p - before + fold), across);
        },
      });
    };
    // The corner tiles on the corners, square to the way the line comes
    // in: on a right angle, just where the two sides' bands cross.
    for (const corner of corners) {
      if (corner.mode === 'auto-centered') {
        centered(corner);
        continue;
      }
      if (corner.mode !== 'tile') continue;
      const tile = cornerTile(corner.turn);
      const tileAspect = aspect(tile);
      if (!tileAspect) continue;
      const at = subpath.points[corner.index];
      const angle = Math.atan2(corner.into.y, corner.into.x);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const w = tileAspect * width;
      push({
        tile,
        rigid: true,
        map: (u0, v0) => {
          const x = ((o.flipAlong ? 1 - u0 : u0) - 0.5) * w;
          const y = (o.flipAcross ? -v0 : v0) * width;
          return { x: at.x + x * cos - y * sin, y: at.y + x * sin + y * cos };
        },
      });
    }
  }
  return tiles;
}

/* ---------- Colorization ---------- */

export const BRUSH_COLORIZE = [
  'none',
  'tints',
  'tints-shades',
  'hue-shift',
] as const;
export type BrushColorize = (typeof BRUSH_COLORIZE)[number];

type Rgb = [number, number, number];

function hslOf([r, g, b]: Rgb): Rgb {
  const x = Math.max(r, g, b) / 255;
  const y = Math.min(r, g, b) / 255;
  const l = (x + y) / 2;
  const d = x - y;
  if (d < 1e-9) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const [rr, gg, bb] = [r / 255, g / 255, b / 255];
  const h =
    x === rr
      ? ((gg - bb) / d + 6) % 6
      : x === gg
        ? (bb - rr) / d + 2
        : (rr - gg) / d + 4;
  return [h * 60, s, l];
}

function rgbOfHsl([h, s, l]: Rgb): Rgb {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hh = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hh % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    hh < 1
      ? [c, x, 0]
      : hh < 2
        ? [x, c, 0]
        : hh < 3
          ? [0, c, x]
          : hh < 4
            ? [0, x, c]
            : hh < 5
              ? [x, 0, c]
              : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

/**
 * An artwork's color (0–255 channels) as Illustrator's brush colorization
 * makes it from the stroke's color: `tints` black becomes the stroke color
 * and white stays white; `tints-shades` black stays black, the middle is
 * the stroke color, white stays white; `hue-shift` every hue turns by as
 * much as the artwork's key color (`key`) turns to the stroke's.
 */
export function colorizeRgb(
  rgb: Rgb,
  how: BrushColorize,
  stroke: Rgb,
  key: Rgb,
): Rgb {
  if (how === 'none') return rgb;
  if (how === 'hue-shift') {
    const [h, s, l] = hslOf(rgb);
    const turn = hslOf(stroke)[0] - hslOf(key)[0];
    return rgbOfHsl([h + turn, s, l]).map(Math.round) as Rgb;
  }
  const light = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
  const mix = (a: Rgb, b: Rgb, t: number) =>
    a.map((c, i) => Math.round(c + (b[i] - c) * t)) as Rgb;
  const white: Rgb = [255, 255, 255];
  if (how === 'tints') return mix(stroke, white, light);
  return light < 0.5
    ? mix([0, 0, 0], stroke, light * 2)
    : mix(stroke, white, (light - 0.5) * 2);
}
