// Illustrator's line tools as edits: the Arc Segment, Spiral, Rectangular
// Grid and Polar Grid tools each draw a new path layer, its points worked
// out in the picture's pixels (so a wide picture's arcs and rings are
// round) by the engine's `core/path/line-tools.ts`.

import {
  type ArcOptions,
  arcPath,
  type GridOptions,
  gridPath,
  type PathData,
  type PolarGridOptions,
  polarGridPath,
  type Size,
  type SpiralOptions,
  spiralPath,
} from '@photo/engine';

import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { addLayer } from '../layers/layers';
import { placePath } from '../layers/place';
import { withinRange } from '../prop-range';
import { PATH_TOOL } from '../read';

type XY = { x: number; y: number };
type Box = { x: number; y: number; width: number; height: number };

/** How the lines look: outline color, width (% of the shorter side), fill of what closes. */
type LineLook = { color?: string; width?: number; fill?: string };

/** A tool and where it is dragged, in 0–1 of the picture. */
export type LineToolInput = LineLook &
  (
    | ({ tool: 'arc'; from: XY; to: XY } & ArcOptions)
    | ({ tool: 'spiral'; center: XY; start: XY } & SpiralOptions)
    | ({ tool: 'grid'; box: Box } & GridOptions)
    | ({ tool: 'polar-grid'; box: Box } & PolarGridOptions)
  );

const NAMES: Record<LineToolInput['tool'], string> = {
  arc: 'Arc segment',
  spiral: 'Spiral',
  grid: 'Rectangular grid',
  'polar-grid': 'Polar grid',
};

/** The tool's path in the picture's pixels, as it is drawn; null when it is no size. */
export function linesPath(input: LineToolInput, frame: Size): PathData | null {
  const px = (point: XY) => ({
    x: point.x * frame.width,
    y: point.y * frame.height,
  });
  const box = (b: Box) => ({
    x: b.x * frame.width,
    y: b.y * frame.height,
    width: b.width * frame.width,
    height: b.height * frame.height,
  });
  switch (input.tool) {
    case 'arc': {
      const [from, to] = [px(input.from), px(input.to)];
      return from.x === to.x || from.y === to.y
        ? null
        : [arcPath(from, to, input)];
    }
    case 'spiral': {
      const [center, start] = [px(input.center), px(input.start)];
      return center.x === start.x && center.y === start.y
        ? null
        : [spiralPath(center, start, input)];
    }
    case 'grid':
    case 'polar-grid': {
      const b = box(input.box);
      if (!(b.width > 0 && b.height > 0)) return null;
      return input.tool === 'grid'
        ? gridPath(b, input)
        : polarGridPath(b, input);
    }
  }
}

/**
 * Draws with one of Illustrator's line tools: a new path layer outlined in
 * the color (black when none), what closes filled when a fill is given,
 * on the chosen layer as anything added is. The path's id is the result;
 * null when it is dragged no size.
 */
export function drawLines(
  photo: PhotoDocument,
  input: LineToolInput,
  frame: Size,
  others: string[] = [],
): Edit<string> | null {
  const path = linesPath(input, frame);
  if (!path) return null;
  const values = {
    ...placePath(path, frame),
    fill: input.fill ?? 'transparent',
    stroke: input.color ?? '#000000',
    strokeWidth: withinRange('path', 'strokeWidth', input.width ?? 0.3),
  };
  return addLayer(
    photo,
    { toolId: PATH_TOOL, values, name: NAMES[input.tool] },
    others,
  );
}
