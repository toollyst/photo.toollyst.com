import type { PathData, Size } from '@photo/engine';
import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { addLayer } from '../layers/layers';
import { placePath } from '../layers/place';
import { withinRange } from '../prop-range';
import { PATH_TOOL } from '../read';
import { canvasSize } from './artboards';
import { drawnBounds } from './fit-canvas';

/*
 * Illustrator's Object › Create Trim Marks: thin lines outside the
 * corners of what is selected (or of everything drawn) showing where to
 * cut, as one path layer on top, so they print with the rest and can be
 * moved or changed as any path. Japanese marks (Illustrator's "Use
 * Japanese Crop Marks") are doubled at the bleed, with a cross at the
 * middle of each side.
 */

/** How the marks are drawn; lengths in pixels of the picture. */
export type TrimMarks = {
  /** Each mark's length (a quarter inch at the document's resolution). */
  length?: number;
  /** From the corner to where a mark starts (a twelfth of an inch). */
  offset?: number;
  /** The line's width (0.3 pt). */
  width?: number;
  /** #rrggbb (black). */
  color?: string;
  /** Doubled at the bleed, crosses at the sides' middles. */
  japanese?: boolean;
  /** Japanese marks: the bleed (the document's, else 3 mm). */
  bleed?: number;
};

const PPI = 96;

type XY = { x: number; y: number };
const line = (...points: XY[]) => ({ closed: false, points });

/** The marks' lengths where none is said, for the document's resolution. */
export function trimMarksOf(photo: PhotoDocument): Required<TrimMarks> {
  const inch = photo.layout?.ppi ?? PPI;
  return {
    length: inch / 4,
    offset: inch / 12,
    width: (0.3 / 72) * inch,
    color: '#000000',
    japanese: false,
    bleed: photo.layout?.bleed ?? (3 / 25.4) * inch,
  };
}

/** The marks round the art of `ids`, or everything drawn: lines in the canvas's pixels. Null when nothing is drawn there. */
export function trimMarksPath(
  photo: PhotoDocument,
  drawnFrame: Size,
  ids: readonly string[] | undefined,
  marks: TrimMarks = {},
): PathData | null {
  // The canvas the layers draw on, as the document says (`fit-canvas.ts`).
  const frame = canvasSize(photo, drawnFrame);
  const bounds = drawnBounds(photo, frame, ids?.length ? ids : undefined);
  if (!bounds) return null;
  const usual = trimMarksOf(photo);
  const length = Math.max(1, marks.length ?? usual.length);
  const offset = Math.max(0, marks.offset ?? usual.offset);
  const bleed = Math.max(0, marks.bleed ?? usual.bleed);
  const { left, top, right, bottom } = bounds;
  const path: PathData = [];
  // Each corner, its marks pointing away along x (sx) and y (sy).
  for (const [x, y, sx, sy] of [
    [left, top, -1, -1],
    [right, top, 1, -1],
    [right, bottom, 1, 1],
    [left, bottom, -1, 1],
  ] as const) {
    if (!marks.japanese) {
      path.push(
        line({ x: x + sx * offset, y }, { x: x + sx * (offset + length), y }),
        line({ x, y: y + sy * offset }, { x, y: y + sy * (offset + length) }),
      );
      continue;
    }
    const bx = x + sx * bleed;
    const by = y + sy * bleed;
    // The trim lines start past the bleed; the bleed's an L at its corner.
    path.push(
      line({ x: bx, y }, { x: bx + sx * length, y }),
      line({ x, y: by }, { x, y: by + sy * length }),
      line(
        { x: bx + sx * length, y: by },
        { x: bx, y: by },
        { x: bx, y: by + sy * length },
      ),
    );
  }
  if (marks.japanese) {
    const middleX = (left + right) / 2;
    const middleY = (top + bottom) / 2;
    const half = length / 2;
    for (const [x, y, sx, sy] of [
      [middleX, top, 0, -1],
      [right, middleY, 1, 0],
      [middleX, bottom, 0, 1],
      [left, middleY, -1, 0],
    ] as const) {
      const near = bleed;
      const far = bleed + length;
      // Out from the side, and across it in the middle of that.
      path.push(
        line(
          { x: x + sx * near, y: y + sy * near },
          { x: x + sx * far, y: y + sy * far },
        ),
        line(
          {
            x: x + sx * (near + half) - sy * half,
            y: y + sy * (near + half) - sx * half,
          },
          {
            x: x + sx * (near + half) + sy * half,
            y: y + sy * (near + half) + sx * half,
          },
        ),
      );
    }
  }
  return path;
}

/**
 * Illustrator's Create Trim Marks round the art of `ids` (layers or
 * boards), or everything drawn when none: a path layer of the marks on
 * top. One undo; the new step. Null when nothing is drawn there.
 */
export function createTrimMarks(
  photo: PhotoDocument,
  drawnFrame: Size,
  ids: readonly string[] | undefined,
  marks: TrimMarks = {},
  others: string[] = [],
): Edit<string> | null {
  const frame = canvasSize(photo, drawnFrame);
  const path = trimMarksPath(photo, drawnFrame, ids, marks);
  if (!path) return null;
  const width = Math.max(0.05, marks.width ?? trimMarksOf(photo).width);
  const short = Math.min(frame.width, frame.height);
  return addLayer(
    // On top of everything, whatever is selected.
    { ...photo, selection: { kind: 'output' } },
    {
      toolId: PATH_TOOL,
      name: 'Trim marks',
      values: {
        ...placePath(path, frame),
        fill: 'transparent',
        stroke: marks.color ?? '#000000',
        strokeWidth: withinRange('path', 'strokeWidth', (width / short) * 100),
        cap: 'butt',
      },
    },
    others,
  );
}
