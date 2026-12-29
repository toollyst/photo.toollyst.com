import {
  fromPaper,
  islands,
  NONE,
  noiseArea,
  type Outline,
  type Paper,
  type PaperItem,
  type PaperScope,
  type PathPiece,
  paperPath,
  scopeOf,
  tidy,
} from './path-ops';
import type { PathData, PathXY } from './vector-path';

/*
 * Building shapes out of overlapping ones, as Illustrator's Shape Builder:
 * the regions they make where they overlap, and those put together or taken
 * away. The regions are worked out once, an outline at a time (a hand's tool
 * lets the screen go on in between); what a person drags through then needs
 * no more of it. Only the shapes a touched region is in change: the others
 * stay what they are.
 */

/** A piece of the picture the same outlines cover. */
export type ShapeRegion = {
  path: PathData;
  /** The outlines that cover it, by their place, bottom first: it shows the last. */
  of: readonly number[];
};

type Made = { item: PaperItem; of: number[] };

/**
 * The regions of outlines (pixels, bottom first), every one apart from the
 * others. Stops after each outline, for whoever wants to rest between.
 */
export function* shapeRegions(
  paper: Paper,
  outlines: readonly Outline[],
): Generator<void, ShapeRegion[]> {
  const least = noiseArea(outlines);
  const shows = ({ item }: Made) => Math.abs(item.area) >= least;
  let made: Made[] = [];
  let before: PaperItem[] = [];
  for (const [index, outline] of outlines.entries()) {
    const scope = scopeOf(paper);
    const own = tidy(scope, outline);
    // What its box doesn't touch, it doesn't cut.
    const near = (item: PaperItem) => own.bounds.intersects(item.bounds);
    made = made.flatMap((piece): Made[] =>
      near(piece.item)
        ? [
            { item: piece.item.subtract(own, NONE), of: piece.of },
            { item: piece.item.intersect(own, NONE), of: [...piece.of, index] },
          ].filter(shows)
        : [piece],
    );
    let alone = own;
    for (const each of before.filter(near)) {
      alone = alone.subtract(each, NONE);
    }
    made.push(...[{ item: alone, of: [index] }].filter(shows));
    before = [...before, own];
    yield;
  }
  const scope = scopeOf(paper);
  return made
    .flatMap(({ item, of }) =>
      islands(scope, item).map((each) => ({ item: each, of })),
    )
    .filter(shows)
    .map(({ item, of }) => ({ path: fromPaper(item), of }))
    .filter(({ path }) => path.length > 0);
}

/** A generator run to its end at once. */
export function atOnce<T>(steps: Generator<void, T>): T {
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
  }
}

const itemOf = (scope: PaperScope, { path }: ShapeRegion) =>
  tidy(scope, { path, fillRule: 'nonzero' });

/**
 * Where along the line from `a` to `b` (0 to 1) it may go from one region
 * into another: its ends and where it crosses an edge of one.
 */
function stopsOn(scope: PaperScope, items: PaperItem[], a: PathXY, b: PathXY) {
  const stops = [0, 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  if (!(length > 0)) return stops;
  const line = paperPath(scope, [a, b], false);
  for (const item of items) {
    for (const { point } of line.getIntersections(item)) {
      stops.push(((point.x - a.x) * dx + (point.y - a.y) * dy) / length);
    }
  }
  return stops.sort((x, y) => x - y);
}

/**
 * The regions each of `lines` passes through, by their place, each once, in
 * the order it comes to them; a point alone is a line of one.
 */
export function regionsOnLines(
  paper: Paper,
  regions: readonly ShapeRegion[],
  lines: readonly PathXY[][],
): number[][] {
  const scope = scopeOf(paper);
  const items = regions.map((region) => itemOf(scope, region));
  const at = (point: PathXY) => items.findIndex((item) => item.contains(point));
  return lines.map((line) => {
    const hits = line.slice(0, 1).map(at);
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1];
      const b = line[i];
      const along = (t: number) =>
        at({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      const stops = stopsOn(scope, items, a, b);
      // Between two stops the line is in one region or none: ask midway.
      for (let k = 1; k < stops.length; k++) {
        hits.push(along((stops[k - 1] + stops[k]) / 2), along(stops[k]));
      }
    }
    return [...new Set(hits.filter((hit) => hit >= 0))];
  });
}

/** Regions by their place: each group of `join` becomes one, those in `take` go. */
export type RegionWork = {
  join?: readonly (readonly number[])[];
  take?: readonly number[];
};

/** What building made of the outlines. */
export type BuiltShapes = {
  /** Outlines (by their place) that lost a part: what is left of each, null when nothing is. */
  changed: { from: number; path: PathData | null }[];
  /** Regions put together: painted as the outline that shows in the first of them. */
  made: PathPiece[];
};

/**
 * Regions put together or taken away. Each shape a touched region is in
 * loses that part; the others are not in the answer: they stay as they are.
 * A region taken is in no group, and one in two groups is the first's.
 * Stops as `shapeRegions` does.
 */
export function* buildShapes(
  paper: Paper,
  outlines: readonly Outline[],
  regions: readonly ShapeRegion[],
  { join = [], take = [] }: RegionWork,
): Generator<void, BuiltShapes> {
  const used = new Set(take);
  const groups = [
    [...take],
    ...join.map((group) =>
      group.filter((hit) => {
        const first = !used.has(hit);
        used.add(hit);
        return first;
      }),
    ),
  ];
  const made: PathPiece[] = [];
  /** Each group in one, and all there is to take out of the shapes. */
  const gone: PaperItem[] = [];
  for (const [index, group] of groups.entries()) {
    let all: PaperItem | null = null;
    for (const hit of group) {
      const item = itemOf(scopeOf(paper), regions[hit]);
      all = all ? all.unite(item, NONE) : item;
      yield;
    }
    if (!all) continue;
    gone.push(all);
    const from = regions[group[0]].of.at(-1);
    if (index && from !== undefined) made.push({ path: fromPaper(all), from });
  }
  const least = noiseArea(outlines);
  const touched = [
    ...new Set([...used].flatMap((hit) => regions[hit].of)),
  ].sort((a, b) => a - b);
  const changed: BuiltShapes['changed'] = [];
  for (const from of touched) {
    const scope = scopeOf(paper);
    let left = tidy(scope, outlines[from]);
    for (const item of gone) left = left.subtract(item, NONE);
    const path = islands(scope, left)
      .filter((item) => Math.abs(item.area) >= least)
      .flatMap(fromPaper);
    changed.push({ from, path: path.length ? path : null });
    yield;
  }
  return { changed, made };
}
