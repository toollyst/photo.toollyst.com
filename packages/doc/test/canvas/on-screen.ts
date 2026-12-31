import { applyHomography, lensPlaces, NO_LENS, valuesOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import {
  canvasMap,
  LENS_TOOL,
  type PhotoDocument,
  setToolProp,
  settle,
} from '../../src';

/* Where places of a photo as opened are on the photo as it is seen. */

export const SIZE = { width: 1200, height: 800 };
export const PROFILE = {
  name: 'Barrel',
  distortion: [0, -0.05, 0, 0.01],
  red: [1, 0, 0],
  blue: [1, 0, 0],
  vignetting: [0, 0, 0],
};

export const set = (
  photo: PhotoDocument,
  toolId: string,
  values: Record<string, unknown>,
): PhotoDocument => {
  let now = photo;
  for (const [key, value] of Object.entries(values)) {
    const edit = setToolProp(now, {
      toolId,
      path: `layer.${key}`,
      value,
      others: [],
    });
    if (edit) now = settle(now, edit);
  }
  return now;
};

type XY = { x: number; y: number };

/** Where a place of the photo as opened is on the photo as seen, in pixels: through the lens, then the canvas. */
export function onScreen(photo: PhotoDocument, at: XY): XY {
  const lens = photo.steps.find(({ toolId }) => toolId === LENS_TOOL);
  const tool = getTool(LENS_TOOL);
  const settings =
    lens && tool ? { ...NO_LENS, ...valuesOf(tool, lens) } : NO_LENS;
  const { x, y } = lensPlaces(SIZE, settings as typeof NO_LENS).to(at);
  const rest = photo.steps.filter((step) => step !== lens);
  const made = canvasMap(photo, rest, SIZE);
  if (!made) throw new Error('not known');
  const [u, v] = applyHomography(made.map, x * SIZE.width, y * SIZE.height);
  return { x: u, y: v };
}

export const sizeOf = (photo: PhotoDocument) => {
  const made = canvasMap(
    photo,
    photo.steps.filter(({ toolId }) => toolId !== LENS_TOOL),
    SIZE,
  );
  if (!made) throw new Error('not known');
  return made.size;
};
