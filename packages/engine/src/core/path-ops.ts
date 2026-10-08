import type { PathData, PathPoint, PathXY } from './vector-path';

/*
 * Combining filled outlines, as Illustrator's Pathfinder does: exactly, on
 * the curves themselves, with paper.js. The library is big, so the app loads
 * it from a CDN when someone first combines shapes and hands it in here;
 * tests hand in the copy from node_modules.
 */

/** Unite: one shape of all. Subtract: the bottom one less the ones in front. Intersect: what all share. Exclude: what only one covers. */
export type PathOp = 'unite' | 'subtract' | 'intersect' | 'exclude';

export const PATH_OPS: readonly PathOp[] = [
  'unite',
  'subtract',
  'intersect',
  'exclude',
];

/** A filled outline: closed subpaths, holes by its fill rule. */
export type Outline = { path: PathData; fillRule: 'nonzero' | 'evenodd' };

type PaperXY = { x: number; y: number };
type PaperSegment = { point: PaperXY; handleIn: PaperXY; handleOut: PaperXY };
type PaperPath = { closed: boolean; segments: PaperSegment[] };
type BooleanOptions = { insert: false };
/** What of a paper.js path item is used here. */
type PaperItem = {
  className: string;
  children?: PaperItem[];
  segments?: PaperSegment[];
  closed?: boolean;
  unite(other: PaperItem, options: BooleanOptions): PaperItem;
  subtract(other: PaperItem, options: BooleanOptions): PaperItem;
  intersect(other: PaperItem, options: BooleanOptions): PaperItem;
  exclude(other: PaperItem, options: BooleanOptions): PaperItem;
};
type PaperScope = {
  activate(): void;
  Project: new () => unknown;
  Path: new (options: {
    segments: number[][][];
    closed: boolean;
    insert: false;
  }) => PaperPath;
  CompoundPath: new (options: {
    children: PaperPath[];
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

function toPaper(scope: PaperScope, { path, fillRule }: Outline): PaperItem {
  return new scope.CompoundPath({
    // Filled, every subpath closes, as the canvas fills an open one.
    children: path
      .filter((subpath) => subpath.points.length > 1)
      .map(
        ({ points }) =>
          new scope.Path({
            segments: points.map((point) => [
              [point.x, point.y],
              relative(point.in, point),
              relative(point.out, point),
            ]),
            closed: true,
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
    if (segments.length < 2) return [];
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
