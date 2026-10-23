import { type StrokeGeometry, strokeLoops } from './stroke-outline';
import type { PathData, PathPoint, PathXY, Subpath } from './vector-path';

/*
 * Combining filled outlines, as Illustrator's Pathfinder does: exactly, on
 * the curves themselves, with paper.js. The library is big, so the app loads
 * it from a CDN when someone first combines shapes and hands it in here;
 * tests hand in the copy from node_modules.
 */

/** Unite: one shape of all. Subtract: the bottom one less the ones in front. Intersect: what all share. Exclude: what only one covers. */
export const PATH_OPS = ['unite', 'subtract', 'intersect', 'exclude'] as const;

export type PathOp = (typeof PATH_OPS)[number];

/** A filled outline: closed subpaths, holes by its fill rule. */
export type Outline = { path: PathData; fillRule: 'nonzero' | 'evenodd' };

type PaperXY = { x: number; y: number };
type PaperSegment = { point: PaperXY; handleIn: PaperXY; handleOut: PaperXY };
type BooleanOptions = { insert: false };
/** What of a paper.js path item is used here. */
type PaperItem = {
  className: string;
  children?: PaperItem[];
  segments?: PaperSegment[];
  closed?: boolean;
  /** Signed: holes count against. */
  area: number;
  interiorPoint: PaperXY;
  contains(point: PaperXY): boolean;
  getIntersections(other: PaperItem): { point: PaperXY }[];
  unite(other: PaperItem, options: BooleanOptions): PaperItem;
  subtract(other: PaperItem, options: BooleanOptions): PaperItem;
  intersect(other: PaperItem, options: BooleanOptions): PaperItem;
  exclude(other: PaperItem, options: BooleanOptions): PaperItem;
};
type PaperPath = PaperItem & {
  closed: boolean;
  segments: PaperSegment[];
  flatten(flatness: number): void;
  simplify(tolerance: number): boolean;
  smooth(options: { type: 'continuous' }): void;
};
type PaperScope = {
  activate(): void;
  Project: new () => unknown;
  Path: new (options: {
    segments: number[][][];
    closed: boolean;
    fillRule?: string;
    insert: false;
  }) => PaperPath;
  CompoundPath: new (options: {
    children: PaperItem[];
    fillRule: string;
    insert: false;
  }) => PaperItem;
};

/** What of paper.js (its default export) is used here. */
export type Paper = { PaperScope: new () => PaperScope };

const scopes = new WeakMap<Paper, PaperScope>();

/** A scope of our own with a project, which paper's paths need to exist. */
function scopeOf(paper: Paper): PaperScope {
  let scope = scopes.get(paper);
  if (!scope) {
    scope = new paper.PaperScope();
    scope.activate();
    new scope.Project();
    scopes.set(paper, scope);
  }
  scope.activate();
  return scope;
}

const relative = (handle: PathXY | null | undefined, point: PathXY) =>
  handle ? [handle.x - point.x, handle.y - point.y] : [0, 0];

/**
 * Whether a subpath, closed, goes round anything: two points or more, or
 * one with a handle (a curve looping from it back to itself).
 */
const goesRound = (points: PathPoint[]) =>
  points.length > 1 ||
  points.some((point) =>
    [point.in, point.out].some(
      (handle) => handle && (handle.x !== point.x || handle.y !== point.y),
    ),
  );

function toPaper(scope: PaperScope, { path, fillRule }: Outline): PaperItem {
  return new scope.CompoundPath({
    // Filled, every subpath closes, as the canvas fills an open one.
    children: path
      .filter((subpath) => goesRound(subpath.points))
      .map(
        ({ points }) =>
          new scope.Path({
            segments: points.map((point) => [
              [point.x, point.y],
              relative(point.in, point),
              relative(point.out, point),
            ]),
            closed: true,
            // Each its own too: paper's booleans reduce a compound path of
            // one child to the child, which keeps only its own fill rule.
            fillRule,
            insert: false,
          }),
      ),
    fillRule,
    insert: false,
  });
}

const hasHandle = (handle: PaperXY) =>
  Math.abs(handle.x) > 1e-9 || Math.abs(handle.y) > 1e-9;

function fromPaper(item: PaperItem): PathData {
  const paths = item.children ?? [item];
  return paths.flatMap((path) => {
    const segments = path.segments ?? [];
    // One segment is a loop when closed and curved; else a dot.
    const loop =
      segments.length === 1 &&
      path.closed !== false &&
      (hasHandle(segments[0].handleIn) || hasHandle(segments[0].handleOut));
    if (segments.length < 2 && !loop) return [];
    const points = segments.map(({ point, handleIn, handleOut }): PathPoint => {
      const at = { x: point.x, y: point.y };
      return {
        ...at,
        ...(hasHandle(handleIn)
          ? { in: { x: at.x + handleIn.x, y: at.y + handleIn.y } }
          : {}),
        ...(hasHandle(handleOut)
          ? { out: { x: at.x + handleOut.x, y: at.y + handleOut.y } }
          : {}),
      };
    });
    return [{ closed: path.closed !== false, points }];
  });
}

/**
 * Outlines combined into one, bottom first: `subtract` takes the ones above
 * away from the bottom one, the others fold over all of them. The outlines
 * are in any one set of units, best pixels (paper's tolerances are
 * absolute); the result is in the same units, its holes left as holes under
 * either fill rule. Empty when nothing is left.
 */
export function combinePaths(
  paper: Paper,
  op: PathOp,
  outlines: Outline[],
): PathData {
  if (!outlines.length) return [];
  const scope = scopeOf(paper);
  const [first, ...rest] = outlines.map((outline) => toPaper(scope, outline));
  const options: BooleanOptions = { insert: false };
  let result = first;
  for (const next of rest) result = result[op](next, options);
  return fromPaper(result);
}

/* ---------- strokes, offsets, simplifying, smoothing ---------- */

const NONE: BooleanOptions = { insert: false };

/** One subpath as a paper path, open or closed as asked. */
function paperPath(scope: PaperScope, points: PathPoint[], closed: boolean) {
  return new scope.Path({
    segments: points.map((point) => [
      [point.x, point.y],
      relative(point.in, point),
      relative(point.out, point),
    ]),
    closed,
    insert: false,
  });
}

const nothing = (scope: PaperScope) =>
  new scope.CompoundPath({ children: [], fillRule: 'nonzero', insert: false });

/** An outline made tidy: where it crosses itself, one outline by its fill rule. */
const tidy = (scope: PaperScope, outline: Outline) =>
  toPaper(scope, outline).unite(nothing(scope), NONE);

/**
 * Groups of loops (`strokeLoops`), each filled nonzero on its own, as one
 * item covering all they cover: each group tidied and turned clockwise, so
 * that together, summed, they fill nonzero what any one does.
 */
function covering(scope: PaperScope, groups: PathData[]): PaperItem {
  let items = groups.map((group) =>
    tidy(scope, { path: group, fillRule: 'nonzero' }),
  );
  if (!items.length) return nothing(scope);
  // Two at a time, in rounds: each union stays small, as paper does best.
  while (items.length > 1) {
    const next: PaperItem[] = [];
    for (let i = 0; i < items.length; i += 2) {
      const pair = items[i + 1];
      next.push(pair ? items[i].unite(pair, NONE) : items[i]);
    }
    items = next;
  }
  return items[0];
}

/**
 * A stroke's loops (`strokeLoops`) as one tidy outline: where they cross
 * themselves (a tight curve's inside) and each other (dashes, crossing
 * lines) they come together, so it fills the same by either rule.
 */
export function cleanOutline(paper: Paper, groups: PathData[]): PathData {
  if (!groups.length) return [];
  return fromPaper(covering(scopeOf(paper), groups));
}

/** A stroke and where it sits on a closed edge, as `VectorStroke` has them. */
export type OutlinedStroke = StrokeGeometry & {
  align?: 'center' | 'inside' | 'outside';
};

/**
 * A stroke of `path` (pixels) as filled outlines, as Illustrator's Outline
 * Stroke makes them: its dashes, corners and ends; inside or outside a
 * closed path's fill (`fillRule`) when it sits there; with `arrows` (closed
 * outlines, nonzero) joined on. One tidy outline; empty when it draws
 * nothing.
 */
export function outlineStroke(
  paper: Paper,
  path: PathData,
  stroke: OutlinedStroke,
  {
    fillRule = 'nonzero',
    arrows = [],
  }: { fillRule?: 'nonzero' | 'evenodd'; arrows?: PathData } = {},
): PathData {
  const scope = scopeOf(paper);
  const aligned =
    stroke.align === 'inside' || stroke.align === 'outside'
      ? stroke.align
      : null;
  const loops = strokeLoops(path, {
    ...stroke,
    width: aligned ? stroke.width * 2 : stroke.width,
  });
  let result = covering(scope, loops);
  if (aligned) {
    const fill = toPaper(scope, { path, fillRule });
    result =
      aligned === 'inside'
        ? result.intersect(fill, NONE)
        : result.subtract(fill, NONE);
  }
  if (arrows.length) {
    result = result.unite(
      toPaper(scope, { path: arrows, fillRule: 'nonzero' }),
      NONE,
    );
  }
  return fromPaper(result);
}

/** How an offset's corners turn: as a stroke's joins. */
export type OffsetJoin = 'miter' | 'round' | 'bevel';

/**
 * An outline (pixels) grown by `distance` pixels all round, or shrunk by a
 * negative one, as Illustrator's Offset Path does: its corners sharp (up to
 * `miterLimit` times the distance), round or beveled. Open subpaths grow
 * into a band around them (their ends as the corners are). Empty when
 * nothing is left.
 */
export function offsetPath(
  paper: Paper,
  outline: Outline,
  distance: number,
  {
    join = 'miter',
    miterLimit = 4,
  }: { join?: OffsetJoin; miterLimit?: number } = {},
): PathData {
  const scope = scopeOf(paper);
  const closed = outline.path.filter((subpath) => subpath.closed);
  const open = outline.path.filter((subpath) => !subpath.closed);
  const width = Math.abs(distance) * 2;
  if (!(width > 0)) return outline.path;
  const band = (path: PathData, cap: StrokeGeometry['cap']) =>
    covering(scope, strokeLoops(path, { width, join, miterLimit, cap }));
  let result: PaperItem | null = null;
  if (closed.length) {
    const fill = toPaper(scope, { path: closed, fillRule: outline.fillRule });
    const edge = band(closed, 'butt');
    result = distance > 0 ? fill.unite(edge, NONE) : fill.subtract(edge, NONE);
  }
  if (open.length && distance > 0) {
    const around = band(
      open,
      join === 'round' ? 'round' : join === 'miter' ? 'square' : 'butt',
    );
    result = result ? result.unite(around, NONE) : around;
  }
  return result ? fromPaper(result) : [];
}

/** Whether a point turns a corner: its ways in and out apart by more than `angle` degrees. */
function isCorner(subpath: Subpath, index: number, angle: number) {
  const { points, closed } = subpath;
  const count = points.length;
  const at = points[index];
  const before =
    index > 0 ? points[index - 1] : closed ? points[count - 1] : undefined;
  const after =
    index < count - 1 ? points[index + 1] : closed ? points[0] : undefined;
  if (!before || !after) return true;
  const from = at.in ?? before.out ?? before;
  const to = at.out ?? after.in ?? after;
  const a = Math.atan2(at.y - from.y, at.x - from.x);
  const b = Math.atan2(to.y - at.y, to.x - at.x);
  let turn = Math.abs(b - a);
  if (turn > Math.PI) turn = Math.PI * 2 - turn;
  return (turn * 180) / Math.PI > angle;
}

/** A paper path's segments as our points (handles absolute). */
const pointsOf = (path: PaperPath) => fromPaper(path)[0]?.points ?? [];

/** An open run flattened, then fitted with as few curves as stay within `tolerance` (paper's simplify). */
function fitted(scope: PaperScope, points: PathPoint[], tolerance: number) {
  const path = paperPath(scope, points, false);
  path.flatten(tolerance / 4);
  // Paper's error is the squared distance to the points it fits.
  path.simplify(tolerance * tolerance);
  return pointsOf(path);
}

/**
 * A closed run with no corners, fitted: as an open run from its first
 * point round to it again (paper's own closed fit strays at the seam,
 * 0.16 too), the seam then made smooth, its handles in one line.
 */
function fittedRound(
  scope: PaperScope,
  points: PathPoint[],
  tolerance: number,
) {
  const made = fitted(scope, [...points, points[0]], tolerance);
  const end = made.pop();
  const seam = made[0];
  if (!end || !seam) return made;
  const before = end.in ?? end;
  const after = seam.out ?? seam;
  const way = { x: after.x - before.x, y: after.y - before.y };
  const length = Math.hypot(way.x, way.y);
  if (!(length > 0)) return made;
  const along = (handle: PathXY | null | undefined, sign: number) => {
    const reach = handle ? Math.hypot(handle.x - seam.x, handle.y - seam.y) : 0;
    return {
      x: seam.x + (sign * way.x * reach) / length,
      y: seam.y + (sign * way.y * reach) / length,
    };
  };
  made[0] = {
    ...seam,
    ...(end.in ? { in: along(end.in, -1) } : {}),
    ...(seam.out ? { out: along(seam.out, 1) } : {}),
  };
  return made;
}

/** A point without its handle on one side. */
const without = (point: PathPoint, side: 'in' | 'out'): PathPoint => {
  const { [side]: _gone, ...kept } = point;
  return kept;
};

/** How far a subpath reaches across, its handles too: the longer side of its bounds. */
function sizeOf({ points }: Subpath): number {
  const all = points.flatMap((point) =>
    [point, point.in, point.out].filter((at): at is PathXY => !!at),
  );
  const xs = all.map(({ x }) => x);
  const ys = all.map(({ y }) => y);
  return Math.max(
    Math.max(...xs) - Math.min(...xs),
    Math.max(...ys) - Math.min(...ys),
  );
}

/**
 * The finest a subpath is fitted, a millionth of its size: finer than
 * anyone sees at any size, and few enough points to flatten it into.
 */
const FINEST = 1e-6;

/** One subpath simplified (see `simplifyPath`). */
function simplifySubpath(
  scope: PaperScope,
  subpath: Subpath,
  asked: number,
  corner: number,
): Subpath {
  const { points, closed } = subpath;
  if (points.length < 3) return subpath;
  const size = sizeOf(subpath);
  if (!(size > 0) || !Number.isFinite(size)) return subpath;
  const tolerance = Math.max(asked, size * FINEST);
  const corners = points
    .map((_, index) => index)
    .filter((index) => isCorner(subpath, index, corner));
  if (!corners.length) {
    return {
      closed,
      points: closed
        ? fittedRound(scope, points, tolerance)
        : fitted(scope, points, tolerance),
    };
  }
  // Runs from corner to corner (round past the end of a closed one); an
  // open one's ends are corners already.
  const out: PathPoint[] = [];
  for (let r = 0; r < corners.length; r++) {
    const from = corners[r];
    const last = r + 1 === corners.length;
    if (last && !closed) break;
    const to = last ? corners[0] + points.length : corners[r + 1];
    const run = Array.from(
      { length: to - from + 1 },
      (_, i) => points[(from + i) % points.length],
    );
    // A corner keeps its handle on the other side to itself.
    run[0] = without(run[0], 'in');
    run[run.length - 1] = without(run[run.length - 1], 'out');
    const made = fitted(scope, run, tolerance);
    if (!out.length) out.push(...made);
    else {
      // The run starts where the last ended: one point, its handles both sides.
      const joint = out[out.length - 1];
      const [first, ...rest] = made;
      if (first?.out) joint.out = first.out;
      out.push(...rest);
    }
  }
  if (closed && out.length > 1) {
    // Round to the first corner again: the last point is the first.
    const end = out.pop() as PathPoint;
    out[0] = end.in ? { ...out[0], in: end.in } : without(out[0], 'in');
  }
  return { closed, points: out };
}

/**
 * A path (pixels) with fewer points, as Illustrator's Simplify: each run
 * between corners (points turning more than `corner` degrees) refitted with
 * as few curves as stay within `tolerance` pixels of it (at least a
 * millionth of the subpath's size); the corners stay put.
 */
export function simplifyPath(
  paper: Paper,
  path: PathData,
  { tolerance, corner = 30 }: { tolerance: number; corner?: number },
): PathData {
  const scope = scopeOf(paper);
  return path.map((subpath) =>
    simplifySubpath(scope, subpath, tolerance, corner),
  );
}

/**
 * A path (pixels) made smooth through every point it has, as paper's
 * continuous smoothing does: each point's handles in one line, the curves
 * flowing on from one to the next.
 */
export function smoothPath(paper: Paper, path: PathData): PathData {
  const scope = scopeOf(paper);
  return path.map((subpath) => {
    if (subpath.points.length < 2) return subpath;
    const made = paperPath(scope, subpath.points, subpath.closed);
    made.smooth({ type: 'continuous' });
    return { closed: subpath.closed, points: pointsOf(made) };
  });
}

/* ---------- the rest of the Pathfinder ---------- */

/**
 * How big a piece float noise can make out of `outlines`, in square pixels:
 * a sliver about as wide as 2¹² steps of a double at their coordinates
 * (2⁻⁴⁰ of the furthest of them from the origin) and as long as their
 * bounds go round. Anything bigger is a piece of the shapes, however small
 * they are or however far out they sit.
 */
function noiseArea(outlines: Outline[]): number {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const { path } of outlines) {
    for (const { points } of path) {
      for (const point of points) {
        for (const at of [point, point.in, point.out]) {
          if (!at || !Number.isFinite(at.x) || !Number.isFinite(at.y)) continue;
          const { x, y } = at;
          left = Math.min(left, x);
          top = Math.min(top, y);
          right = Math.max(right, x);
          bottom = Math.max(bottom, y);
        }
      }
    }
  }
  if (!(right >= left && bottom >= top)) return 0;
  const furthest = Math.max(
    Math.abs(left),
    Math.abs(top),
    Math.abs(right),
    Math.abs(bottom),
  );
  return furthest * 2 ** -40 * 2 * (right - left + bottom - top);
}

/**
 * Pathfinder's ways that make pieces: Divide (every face, each in the color
 * of the one on top there), Trim (what shows of each), Merge (Trim, then
 * the same colors as one), Crop (what shows of those behind, inside the one
 * in front), Minus back (the one in front less all behind it), Outline
 * (Divide's faces, as outlines).
 */
export const PATHFINDER_OPS = [
  'divide',
  'trim',
  'merge',
  'crop',
  'minus_back',
  'outline',
] as const;

export type PathfinderOp = (typeof PATHFINDER_OPS)[number];

/** A piece Pathfinder made: its outline, and which of the shapes it comes from. */
export type PathPiece = { path: PathData; from: number };

/** A compound path's separate parts, each outside with its holes. */
function islands(scope: PaperScope, item: PaperItem): PaperItem[] {
  const children = item.children ?? [item];
  if (children.length < 2) return [item];
  const biggest = children.reduce((a, b) =>
    Math.abs(b.area) > Math.abs(a.area) ? b : a,
  );
  const outsides = children.filter(
    (child) => Math.sign(child.area) === Math.sign(biggest.area),
  );
  const holes = children.filter((child) => !outsides.includes(child));
  const of = new Map<PaperItem, PaperItem[]>(
    outsides.map((outside) => [outside, []]),
  );
  for (const hole of holes) {
    const point = hole.interiorPoint;
    const around = outsides
      .filter((outside) => outside.contains(point))
      .sort((a, b) => Math.abs(a.area) - Math.abs(b.area))[0];
    if (around) of.get(around)?.push(hole);
  }
  return outsides.map(
    (outside) =>
      new scope.CompoundPath({
        children: [outside, ...(of.get(outside) ?? [])],
        fillRule: 'nonzero',
        insert: false,
      }),
  );
}

/**
 * Outlines (pixels, bottom first) as Pathfinder's pieces (`op`), bottom
 * first, each with the index of the outline whose color it takes. For
 * Merge, `keys` say which have the same color (the same key). Divide,
 * Merge and Outline split pieces into their separate parts. Pieces smaller
 * than `minArea` square pixels are left out: by default the slivers float
 * noise makes (`noiseArea`).
 */
export function pathfinder(
  paper: Paper,
  op: PathfinderOp,
  outlines: Outline[],
  {
    keys = [],
    minArea = noiseArea(outlines),
  }: { keys?: string[]; minArea?: number } = {},
): PathPiece[] {
  const scope = scopeOf(paper);
  const items = outlines.map((outline) => tidy(scope, outline));
  const shows = (item: PaperItem) => Math.abs(item.area) >= minArea;
  type Made = { item: PaperItem; from: number };
  const out = (made: Made[], split = false): PathPiece[] =>
    made
      .flatMap(({ item, from }) =>
        (split ? islands(scope, item) : [item]).map((each) => ({
          item: each,
          from,
        })),
      )
      .filter(({ item }) => shows(item))
      .map(({ item, from }) => ({ path: fromPaper(item), from }))
      .filter(({ path }) => path.length > 0);
  /** What shows of each, those in front taken away. */
  const trimmed = (of: PaperItem[]): Made[] => {
    const made: Made[] = [];
    let above: PaperItem | null = null;
    for (let i = of.length - 1; i >= 0; i--) {
      made.unshift({
        item: above ? of[i].subtract(above, NONE) : of[i],
        from: i,
      });
      above = above ? above.unite(of[i], NONE) : of[i];
    }
    return made;
  };
  switch (op) {
    case 'divide':
    case 'outline': {
      let pieces: Made[] = [];
      let covered: PaperItem | null = null;
      items.forEach((item, index) => {
        const next: Made[] = [];
        for (const piece of pieces) {
          next.push({
            item: piece.item.subtract(item, NONE),
            from: piece.from,
          });
          next.push({ item: piece.item.intersect(item, NONE), from: index });
        }
        next.push({
          item: covered ? item.subtract(covered, NONE) : item,
          from: index,
        });
        pieces = next.filter(({ item: each }) => shows(each));
        covered = covered ? covered.unite(item, NONE) : item;
      });
      return out(pieces, true);
    }
    case 'trim':
      return out(trimmed(items));
    case 'merge': {
      const groups = new Map<string, Made>();
      for (const piece of trimmed(items)) {
        const key = keys[piece.from] ?? String(piece.from);
        const same = groups.get(key);
        groups.set(
          key,
          same
            ? { item: same.item.unite(piece.item, NONE), from: same.from }
            : piece,
        );
      }
      return out([...groups.values()], true);
    }
    case 'crop': {
      const front = items[items.length - 1];
      if (!front || items.length < 2) return [];
      return out(
        trimmed(items.slice(0, -1)).map(({ item, from }) => ({
          item: item.intersect(front, NONE),
          from,
        })),
      );
    }
    case 'minus_back': {
      const last = items.length - 1;
      if (last < 1) return [];
      let front = items[last];
      for (const behind of items.slice(0, -1)) {
        front = front.subtract(behind, NONE);
      }
      return out([{ item: front, from: last }]);
    }
  }
}

/** Where Shape Builder merges and takes away, in pixels of the outlines. */
export type ShapeBuild = {
  /** Each a stroke across regions: the regions it touches become one. */
  merge?: PathXY[][];
  /** Regions to take away, a point in each. */
  erase?: PathXY[];
};

/** The outlines divided where they overlap: each region, and the outline it comes from. */
function regionsOf(paper: Paper, outlines: Outline[], minArea?: number) {
  const scope = scopeOf(paper);
  return pathfinder(paper, 'divide', outlines, { minArea }).map(
    ({ path, from }) => ({
      item: tidy(scope, { path, fillRule: 'nonzero' }),
      from,
      gone: false,
    }),
  );
}

type Region = ReturnType<typeof regionsOf>[number];

/**
 * Where along the line from `a` to `b` (0 to 1) it may go from one region
 * into another: its ends and where it crosses an edge of one.
 */
function stopsOn(scope: PaperScope, regions: Region[], a: PathXY, b: PathXY) {
  const stops = [0, 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  if (!(length > 0)) return stops;
  const line = paperPath(scope, [a, b], false);
  for (const { item, gone } of regions) {
    if (gone) continue;
    for (const { point } of line.getIntersections(item)) {
      stops.push(((point.x - a.x) * dx + (point.y - a.y) * dy) / length);
    }
  }
  return stops.sort((x, y) => x - y);
}

/**
 * The regions a line passes through, each once, in the order it touches
 * them: at its points, and between them wherever it crosses into one.
 */
function regionsOn(scope: PaperScope, regions: Region[], line: PathXY[]) {
  const at = (point: PathXY) =>
    regions.findIndex(({ item, gone }) => !gone && item.contains(point));
  const hits = line.slice(0, 1).map(at);
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1];
    const b = line[i];
    const along = (t: number) =>
      at({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    const stops = stopsOn(scope, regions, a, b);
    // Between two stops the line is in one region or none: ask midway.
    for (let k = 1; k < stops.length; k++) {
      hits.push(along((stops[k - 1] + stops[k]) / 2), along(stops[k]));
    }
  }
  return [...new Set(hits.filter((hit) => hit >= 0))];
}

/** The regions `hits` made one, as the first of them. */
function mergeRegions(regions: Region[], [first, ...rest]: number[]) {
  if (first === undefined) return;
  for (const hit of rest) {
    regions[first].item = regions[first].item.unite(regions[hit].item, NONE);
    regions[hit].gone = true;
  }
}

/** The regions left, as pieces. */
const regionPieces = (regions: Region[]): PathPiece[] =>
  regions
    .filter(({ gone }) => !gone)
    .map(({ item, from }) => ({ path: fromPaper(item), from }))
    .filter(({ path }) => path.length > 0);

/**
 * Illustrator's Shape Builder: the shapes divided where they overlap, the
 * regions each `merge` stroke touches made one (painted as the first it
 * touches), those `erase` points are in taken away, the rest kept.
 */
export function shapeBuilder(
  paper: Paper,
  outlines: Outline[],
  { merge = [], erase = [] }: ShapeBuild,
  { minArea }: { minArea?: number } = {},
): PathPiece[] {
  const scope = scopeOf(paper);
  const regions = regionsOf(paper, outlines, minArea);
  for (const point of erase) {
    const [hit] = regionsOn(scope, regions, [point]);
    if (hit !== undefined) regions[hit].gone = true;
  }
  for (const stroke of merge) {
    mergeRegions(regions, regionsOn(scope, regions, stroke));
  }
  return regionPieces(regions);
}

/**
 * Illustrator's Shaper scribbled over shapes (pixels, as the outlines): the
 * outlines it is in (`used`, their indexes) divided where they overlap; a
 * scribble within one region takes it away (a shape alone, or where shapes
 * overlap, punched out), one across regions makes them one, painted as the
 * one it began in. Null when it is in no outline.
 */
export function shaperScribble(
  paper: Paper,
  outlines: Outline[],
  scribble: PathXY[],
  { minArea }: { minArea?: number } = {},
): { used: number[]; pieces: PathPiece[] } | null {
  const scope = scopeOf(paper);
  const used = outlines.flatMap((outline, index) => {
    const item = toPaper(scope, outline);
    return scribble.some((point) => item.contains(point)) ? [index] : [];
  });
  if (!used.length) return null;
  const regions = regionsOf(
    paper,
    used.map((index) => outlines[index]),
    minArea,
  );
  const hits = regionsOn(scope, regions, scribble);
  if (!hits.length) return null;
  if (hits.length === 1) regions[hits[0]].gone = true;
  else mergeRegions(regions, hits);
  return {
    used,
    pieces: regionPieces(regions).map(({ path, from }) => ({
      path,
      from: used[from],
    })),
  };
}

/** How wide the Knife's cut is, in the outlines' units (pixels): too thin to see. */
const KNIFE_GAP = 0.02;

/** A thin band along a line, `gap` wide: one quad a segment, united. */
function band(
  scope: PaperScope,
  line: PathXY[],
  gap: number,
): PaperItem | null {
  let made: PaperItem | null = null;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1];
    const b = line[i];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length < 1e-9) continue;
    const dx = (b.x - a.x) / length;
    const dy = (b.y - a.y) / length;
    // Each a little longer than its segment, so the quads overlap at turns.
    const nx = (-dy * gap) / 2;
    const ny = (dx * gap) / 2;
    const from = { x: a.x - dx * gap, y: a.y - dy * gap };
    const to = { x: b.x + dx * gap, y: b.y + dy * gap };
    const quad = new scope.Path({
      segments: [
        [
          [from.x + nx, from.y + ny],
          [0, 0],
          [0, 0],
        ],
        [
          [to.x + nx, to.y + ny],
          [0, 0],
          [0, 0],
        ],
        [
          [to.x - nx, to.y - ny],
          [0, 0],
          [0, 0],
        ],
        [
          [from.x - nx, from.y - ny],
          [0, 0],
          [0, 0],
        ],
      ],
      closed: true,
      insert: false,
    });
    made = made ? made.unite(quad, NONE) : quad;
  }
  return made;
}

/**
 * Illustrator's Knife: each outline (pixels) cut along `line` (a drawn
 * line, the same units) into its separate pieces, each outside with its
 * holes. An outline the line doesn't cut through is one piece, as it was.
 * Pieces smaller than `minArea` square pixels are left out: by default
 * the slivers float noise makes of each outline (`noiseArea`).
 */
export function knife(
  paper: Paper,
  outlines: Outline[],
  line: PathXY[],
  { minArea }: { minArea?: number } = {},
): PathData[][] {
  const scope = scopeOf(paper);
  const cut = band(scope, line, KNIFE_GAP);
  return outlines.map((outline) => {
    const item = toPaper(scope, outline);
    if (!cut) return [outline.path];
    const least = minArea ?? noiseArea([outline]);
    const parts = islands(scope, item.subtract(cut, NONE)).filter(
      (part) => Math.abs(part.area) >= least,
    );
    if (parts.length < 2) return [outline.path];
    return parts.map(fromPaper).filter((path) => path.length > 0);
  });
}

/** Which of `outlines` (their indexes, bottom first) hold the point `at`. */
export function outlinesAt(
  paper: Paper,
  outlines: Outline[],
  at: PathXY,
): number[] {
  const scope = scopeOf(paper);
  return outlines.flatMap((outline, index) =>
    toPaper(scope, outline).contains(at) ? [index] : [],
  );
}

/**
 * Where `a` and `b` overlap, the part of it holding `at` (Illustrator's
 * Intertwine shows one there in front of the other), grown by `grow` so its
 * edge hides under the shapes' own. Null when `at` is in none of it.
 */
export function overlapAt(
  paper: Paper,
  a: Outline,
  b: Outline,
  at: PathXY,
  grow = 1,
): PathData | null {
  const scope = scopeOf(paper);
  const both = toPaper(scope, a).intersect(toPaper(scope, b), NONE);
  const part = islands(scope, both).find((each) => each.contains(at));
  if (!part) return null;
  const path = fromPaper(part);
  if (!path.length) return null;
  return grow > 0
    ? offsetPath(paper, { path, fillRule: 'nonzero' }, grow, { join: 'round' })
    : path;
}
