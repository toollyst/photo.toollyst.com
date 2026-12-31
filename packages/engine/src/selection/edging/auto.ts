import type { Area, AreaShape } from '../../core/area/area';
import type { Affine } from '../../core/place/affine';
import type { Rect, Size } from '../../core/types';
import { objectView, objectViews, pointView } from '../objects';

/*
 * How far a selection's edge is looked round by itself (the Auto button, an
 * agent's `refine` with no values): as far as the edge can be off, which
 * whatever selected it says. A model answers in cells, stretched over what
 * it looked at; what is drawn, painted or picked by color is right to
 * within a hair.
 */

/** Cells across what each model looks at, on its longer side. */
const CELLS: Partial<Record<AreaShape['kind'], number>> = {
  people: 256,
  object: 256,
  named: 256,
  sky: 320,
  depth: 518,
  subject: 1024,
};
/** An edge is up to a cell off either way, and as much again tells which. */
const TIMES = 2;
/**
 * How many a side a speck is smaller than: a square of two by two is no
 * speck, and made as large as the picture its corners go round, so what is
 * in by half is 3.61 cells of it, not four.
 */
const SPECK = 1.9;
/** The radius of what no model found, in % of the shorter side. */
const DRAWN = 0.5;

/** How much a map of 0–1 units makes of a length. */
const scaleOf = ([a, b, c, d]: Affine) => Math.sqrt(Math.abs(a * d - b * c));

/** Pixels a side of the cells a shape is told by; null when it isn't. */
function cellOf(shape: AreaShape, size: Size): number | null {
  const cells = CELLS[shape.kind];
  if (!cells) return null;
  const across = (view: Rect) =>
    Math.max(view.width * size.width, view.height * size.height) / cells;
  if (shape.kind === 'object') {
    return across(shape.at ? pointView(size) : objectView(shape.rect, size));
  }
  if (shape.kind === 'named') {
    return Math.max(0, ...objectViews(shape.boxes, size).map(across));
  }
  return Math.max(size.width, size.height) / cells;
}

/** The largest cell anything of an area is told by, and whether all of it is told by some. */
function cellsOf(area: Area, size: Size): { cell: number; all: boolean } {
  let [cell, all] = [0, true];
  const see = (each: { cell: number; all: boolean }) => {
    cell = Math.max(cell, each.cell);
    all &&= each.all;
  };
  for (const { shape } of area.parts) {
    switch (shape.kind) {
      case 'area':
        see(cellsOf(shape.area, size));
        break;
      case 'moved': {
        const inner = cellsOf(shape.area, size);
        see({ ...inner, cell: inner.cell * scaleOf(shape.matrix) });
        break;
      }
      case 'calc':
        see(cellsOf(shape.source, size));
        see(cellsOf(shape.onto, size));
        break;
      default: {
        // Kept as the pixels it was found as, it is as coarse as what found it.
        const by = shape.kind === 'pixels' ? (shape.found ?? shape) : shape;
        if (by.kind === 'area') {
          see(cellsOf(by.area, size));
          break;
        }
        const own = cellOf(by, size);
        see({ cell: own ?? 0, all: own !== null });
      }
    }
  }
  return { cell, all };
}

/**
 * The radius a selection's edge is found again in, and how small a speck of
 * it goes, both in % of the shorter side: two of the coarsest cells it was
 * found in, and as good as two. Specks only where all of it is a model's: a small thing drawn
 * or picked is meant.
 */
export function autoEdge(
  area: Area,
  size: Size,
): { radius: number; specks: number } {
  const { cell, all } = cellsOf(area, size);
  const short = Math.min(size.width, size.height);
  const own = (100 * cell) / short;
  const least = 100 / short;
  return {
    radius: Math.max(least, cell ? TIMES * own : DRAWN),
    specks: cell && all ? SPECK * own : 0,
  };
}
