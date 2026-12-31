import {
  type MagneticOptions,
  magneticPath,
  simplifyPath,
} from '@photo/engine';
import { sliceRender } from '../canvas/slice-files';
import type { PhotoDocument } from '../document';
import { guarded } from '../flow-reads';
import type { Flow, PhotoPorts } from '../flows';
import { aloneJobs } from '../jobs';
import { addLayer } from '../layers/layers';
import { placePath } from '../layers/place';
import { PATH_TOOL } from '../read';
import { type AreaChange, selectArea } from './area';

/*
 * Photoshop's Magnetic Lasso: the points a person clicks around something,
 * each joined to the next along the strongest edges near the line between
 * them (the engine's `magneticPath`), the last back to the first; the
 * outline is selected as a lasso, so it stays a shape to change. The edges
 * are those of what shows (or of one layer alone, `from`), drawn apart
 * from the photo.
 */

/** The long side, in pixels, of the copy the edges are found on. */
export const MAGNETIC_SIDE = 1024;

export type MagneticLassoInput = {
  /** The points clicked, 0–1 of the picture, in order; three at least. */
  points: { x: number; y: number }[];
  /** How far from the line between two points an edge pulls, % of the picture's shorter side; 1 when none. */
  width?: number;
  /** 1–100: edges fainter than this % of the strongest don't pull; 10 when none. */
  contrast?: number;
  /** The layer (or board) whose edges are followed alone; what shows when none. */
  from?: string;
  /** Its edge not smoothed: each pixel all in or all out. */
  antialias?: false;
  change?: AreaChange;
};

/**
 * The line along the strongest edges through the points clicked (0–1 of
 * the picture), back to the first when `closed`: its points, 0–1. Null
 * when there are too few points or `from` is no layer; empty when the
 * line comes to nothing.
 */
async function edgeLine(
  photo: PhotoDocument,
  {
    points,
    width = 1,
    contrast = 10,
    from,
  }: Omit<MagneticLassoInput, 'change' | 'antialias'>,
  ports: Pick<PhotoPorts, 'pixels'>,
  closed: boolean,
): Promise<{ x: number; y: number }[] | null> {
  if (points.length < (closed ? 3 : 2)) return null;
  if (
    from &&
    !photo.groups[from] &&
    !photo.steps.some((step) => step.id === from)
  ) {
    return null;
  }
  const drawn = await ports.pixels(
    sliceRender(photo, from ? { alone: from } : {}),
    MAGNETIC_SIDE,
  );
  const options: MagneticOptions = {
    width: (Math.max(0.1, width) / 100) * Math.min(drawn.width, drawn.height),
    contrast,
    closed,
  };
  return magneticPath(
    drawn.data,
    drawn.width,
    drawn.height,
    points.map((point) => ({
      x: point.x * drawn.width - 0.5,
      y: point.y * drawn.height - 0.5,
    })),
    options,
  ).map((point) => ({
    x: (point.x + 0.5) / drawn.width,
    y: (point.y + 0.5) / drawn.height,
  }));
}

/**
 * What the edges were found on, for the guard: the layer alone (`from`) as
 * it was; of what shows, only its frame, as Image Trace (what shows may
 * change meanwhile).
 */
const edgesRead = (from: string | undefined) => ({
  also: (now: PhotoDocument) => (from ? aloneJobs(now, from) : null),
});

/**
 * The Magnetic Lasso's selection: nothing when fewer than three points are
 * given or `from` is no layer.
 */
export async function magneticLassoFlow(
  photo: PhotoDocument,
  { change, antialias, ...input }: MagneticLassoInput,
  ports: Pick<PhotoPorts, 'pixels'>,
): Promise<Flow<true>> {
  const outline = await edgeLine(photo, input, ports, true);
  if (!outline) return { problem: 'nothing' };
  if (outline.length < 3) return { problem: 'empty' };
  const path = [{ closed: true, points: outline }];
  return guarded(photo, edgesRead(input.from), (now) =>
    selectArea(
      now,
      { kind: 'lasso', path, ...(antialias === false ? { antialias } : {}) },
      change,
    ),
  );
}

export type MagneticPenInput = Omit<
  MagneticLassoInput,
  'change' | 'antialias'
> & {
  /** Its outline's color and width (% of the picture's shorter side). */
  color: string;
  stroke: number;
  /** Its fill, when it closes; none when left out. */
  fill?: string;
  /** Back to the first point (true), or open from the first to the last. */
  closed?: boolean;
  /** How closely its curves keep to the edges, pixels of the picture: Photoshop's Curve Fit, 2 when none. */
  curveFit?: number;
};

/**
 * Photoshop's Freeform Pen with Magnetic on: the points clicked joined
 * along the strongest edges between them, as the Magnetic Lasso finds
 * them, the line fitted to smooth curves (paper.js, within `curveFit`)
 * and made a new path layer, outlined (and filled, closed) to edit as any
 * path. Its id is the result.
 */
export async function magneticPenFlow(
  photo: PhotoDocument,
  {
    color,
    stroke,
    fill,
    closed = true,
    curveFit = 2,
    ...input
  }: MagneticPenInput,
  ports: Pick<PhotoPorts, 'pixels' | 'frame' | 'paper'>,
): Promise<Flow<string>> {
  const line = await edgeLine(photo, input, ports, closed);
  if (!line) return { problem: 'nothing' };
  if (line.length < 2) return { problem: 'empty' };
  const { frame } = ports;
  const paper = await ports.paper();
  const path = simplifyPath(
    paper,
    [
      {
        closed,
        points: line.map((point) => ({
          x: point.x * frame.width,
          y: point.y * frame.height,
        })),
      },
    ],
    { tolerance: Math.min(10, Math.max(0.5, curveFit)), corner: 70 },
  );
  if (!path.length || path[0].points.length < 2) return { problem: 'empty' };
  const values = {
    ...placePath(path, frame),
    fill: closed && fill ? fill : 'transparent',
    stroke: color,
    strokeWidth: Math.max(0.05, stroke),
  };
  return guarded(photo, edgesRead(input.from), (now, others) =>
    addLayer(now, { toolId: PATH_TOOL, values, name: 'Magnetic pen' }, others),
  );
}
