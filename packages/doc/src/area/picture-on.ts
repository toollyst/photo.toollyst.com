import type { Affine, Size } from '@photo/engine';

import { canvasChange } from '../canvas/canvas-change';
import { pixelMap } from '../canvas/reframe';
import type { PhotoDocument, Step } from '../document';
import { layerCanvas } from '../layers/layer-canvas';

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

/** Where a picture lies on another: from its pixels to the other's (canvas a b c d e f), and how large each is. */
export type PictureOn = { map: Affine; from: Size; to: Size };

/**
 * Where a picture drawn of the photo as `was` lies on the photo as `is`:
 * cropped, turned or straightened another way, it is a part of it, or more
 * than it. Null when the documents don't tell (one is trimmed, the other
 * not). `source` and `drawn` as in `layerCanvas`.
 */
export function pictureOn(
  was: Steps,
  is: Steps,
  source: Size,
  drawn?: (step: Step) => Size | null,
): PictureOn | null {
  const how = canvasChange(was, is, source);
  if (how === 'lost') return null;
  if (how) return { map: pixelMap(how), from: how.from, to: how.to };
  const size = layerCanvas(is, source, drawn);
  return size && { map: [1, 0, 0, 1, 0, 0], from: size, to: size };
}
