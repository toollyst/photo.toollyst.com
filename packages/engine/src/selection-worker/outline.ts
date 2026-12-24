import { type AreaSources, areaCanvas } from '../render/area';
import { maskBytes } from '../render/mask-bytes';
import type { DrawOutline } from './serve';

/** What an area no pixel tells of never asks for. */
const none = () => {
  throw new Error('This selection looks at the photo.');
};
const NOTHING: AreaSources = { layer: none, under: none, status: () => {} };

/**
 * An area drawn from the picture's size alone (`isAreaAlone`) as a mask, a
 * byte a pixel: the very drawing the render worker makes of it.
 */
export const drawOutline: DrawOutline = async (area, size) =>
  // Of the picture, such an area reads its size and nothing else.
  maskBytes(await areaCanvas(area, size as ImageBitmap, NOTHING));
