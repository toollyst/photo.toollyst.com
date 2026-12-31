import { layerSize, type Size } from '@photo/engine';

import type { PhotoDocument, Step } from '../document';
import { isStepOn, zoneSpans } from '../read';
import { stepLayers } from '../step-layers';

/*
 * The canvas the layers draw on, worked out from the document rather than
 * read off the last picture drawn: that lags an edit until the worker has
 * drawn it, and while a large photo is previewed it is the preview's
 * estimate. Edits that write pixels (a canvas size, pages, marks) read
 * this (RT-184).
 */

/**
 * The size of the picture the layers draw on, in pixels of the photo at
 * full size: `source` (the photo as the worker opens it) through every
 * canvas step that is on, each sized from its values as its renderer
 * sizes it (`layerSize`: crops, resizes, turns and tilts, Canvas size,
 * borders, perspective crops, content-aware scale, upscales, collages).
 * A step only drawing sizes (Trim, Center subject, Panorama, a joined
 * collage) takes `drawn`'s size for it: the window's full-size, current
 * result, when it has one. Null when it has none: wait for the photo to
 * be drawn, then ask again.
 */
export function layerCanvas(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  source: Size,
  drawn: (step: Step) => Size | null = () => null,
): Size | null {
  const [start, end] = zoneSpans(photo).canvas;
  let size: Size = { width: source.width, height: source.height };
  for (let i = start; i < end; i++) {
    const step = photo.steps[i];
    if (!isStepOn(photo, step)) continue;
    // A step of no known tool draws nothing: the worker hands its input on.
    const layers = stepLayers(step) ?? [];
    let next: Size | null = size;
    for (const layer of layers) {
      next = layerSize(layer, next);
      if (!next) break;
    }
    if (!next) next = drawn(step);
    if (!next) return null;
    size = next;
  }
  return size;
}
