import { type MagneticOptions, magneticPath } from '@photo/engine';

import { type AreaChange, selectArea } from './area';
import type { PhotoDocument } from './document';
import type { Flow, PhotoPorts } from './flows';
import { sliceRender } from './slices';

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
  change?: AreaChange;
};

/**
 * The Magnetic Lasso's selection: nothing when fewer than three points are
 * given or `from` is no layer.
 */
export async function magneticLassoFlow(
  photo: PhotoDocument,
  { points, width = 1, contrast = 10, from, change }: MagneticLassoInput,
  ports: Pick<PhotoPorts, 'pixels'>,
): Promise<Flow<true>> {
  if (points.length < 3) return { problem: 'nothing' };
  if (
    from &&
    !photo.groups[from] &&
    !photo.steps.some((step) => step.id === from)
  ) {
    return { problem: 'nothing' };
  }
  const drawn = await ports.pixels(
    sliceRender(photo, from ? { alone: from } : {}),
    MAGNETIC_SIDE,
  );
  const options: MagneticOptions = {
    width: (Math.max(0.1, width) / 100) * Math.min(drawn.width, drawn.height),
    contrast,
  };
  const outline = magneticPath(
    drawn.data,
    drawn.width,
    drawn.height,
    points.map((point) => ({
      x: point.x * drawn.width - 0.5,
      y: point.y * drawn.height - 0.5,
    })),
    options,
  );
  if (outline.length < 3) return { problem: 'empty' };
  const path = [
    {
      closed: true,
      points: outline.map((point) => ({
        x: (point.x + 0.5) / drawn.width,
        y: (point.y + 0.5) / drawn.height,
      })),
    },
  ];
  return {
    make: (now) => selectArea(now, { kind: 'lasso', path }, change),
    assets: [],
  };
}
